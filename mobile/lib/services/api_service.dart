import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';
import '../config/api_config.dart';
import '../l10n/i18n.dart';
import 'offline_store.dart';

class ApiService {
  static final ApiService _instance = ApiService._internal();
  factory ApiService() => _instance;
  ApiService._internal();

  String? _token;
  String? _refreshToken;
  String? _tenantId;

  // ── Offline mode ──
  // Every GET answer is kept on the phone and shown again when there is no network; the
  // creations made in the field (consultation, vaccination...) are queued and sent once the
  // network is back (syncPending, run on reconnection and at start-up).

  /// Where answers and queued writes are kept (in memory in tests).
  static OfflineStore offline = OfflineStore.sqlite();
  /// Writes waiting for the network.
  static final ValueNotifier<int> pendingCount = ValueNotifier<int>(0);
  /// The last request could not reach the server.
  static final ValueNotifier<bool> isOffline = ValueNotifier<bool>(false);
  /// Told when a write is queued (a snackbar of the app).
  static void Function(String message)? onQueued;
  /// Told when queued writes were sent.
  static void Function(int sent)? onSynced;

  // Writes that can wait for the network: records made at the bedside or on a farm.
  // Not invoices or payments (numbers and amounts are given by the server).
  static final _queueable = [
    RegExp(r'^POST /v1/clinic/(vaccinations|encounters|appointments|lab/requests|hospitalizations|surgeries)$'),
    RegExp(r'^POST /v1/clinic/lab/requests/\d+/results$'),
    RegExp(r'^PUT /v1/clinic/(encounters|animals|parties|hospitalizations|lab/requests|surgeries)/\d+$'),
  ];

  static bool canQueue(String method, String endpoint) => _queueable.any((re) => re.hasMatch('$method $endpoint'));

  String _cacheKey(String endpoint) => '${_tenantId ?? '-'}|$endpoint';

  /// Swallows storage failures: the offline mode must never break the online one.
  Future<T?> _safe<T>(Future<T> Function() f) async {
    try { return await f(); } catch (_) { return null; }
  }

  Future<void> refreshPending() async {
    final list = await _safe(() => offline.pending());
    if (list != null) pendingCount.value = list.length;
  }

  bool _syncing = false;

  /// Sends the queued writes, oldest first. Stops at the first network failure; a write the
  /// server refuses is kept with its error (shown in "En attente d'envoi") and retried
  /// automatically up to 3 times. Returns how many were sent.
  Future<int> syncPending({bool includeFailed = false}) async {
    if (_syncing || _token == null) return 0;
    _syncing = true;
    var sent = 0;
    try {
      for (final w in await offline.pending()) {
        if (!includeFailed && w.attempts >= 3) continue;
        final body = jsonEncode(w.body);
        final res = await _send(() => w.method == 'PUT'
            ? http.put(_uri(w.endpoint), headers: _headers, body: body)
            : http.post(_uri(w.endpoint), headers: _headers, body: body));
        if (res['_offline'] == true) break;
        if (res['success'] == true) {
          await offline.remove(w.id);
          sent++;
        } else {
          await offline.markFailed(w.id, (res['message'] ?? tr('Refusé par le serveur')).toString());
        }
      }
    } catch (_) {
      // storage unavailable: nothing to send
    } finally {
      _syncing = false;
      await refreshPending();
    }
    if (sent > 0) onSynced?.call(sent);
    return sent;
  }

  /// On sign-out: what was kept for this account leaves the phone.
  Future<void> clearOfflineData() async {
    await _safe(() => offline.clearAll());
    pendingCount.value = 0;
  }

  Future<void> loadTokens() async {
    final prefs = await SharedPreferences.getInstance();
    _token = prefs.getString('token');
    _refreshToken = prefs.getString('refreshToken');
    _tenantId = prefs.getString('tenantId');
  }

  Future<void> saveTokens(String token, String refreshToken, {String? tenantId}) async {
    final prefs = await SharedPreferences.getInstance();
    _token = token;
    _refreshToken = refreshToken;
    await prefs.setString('token', token);
    await prefs.setString('refreshToken', refreshToken);
    if (tenantId != null) {
      _tenantId = tenantId;
      await prefs.setString('tenantId', tenantId);
    }
  }

  Future<void> clearTokens() async {
    final prefs = await SharedPreferences.getInstance();
    _token = null;
    _refreshToken = null;
    _tenantId = null;
    await prefs.remove('token');
    await prefs.remove('refreshToken');
    await prefs.remove('tenantId');
  }

  bool get isAuthenticated => _token != null;
  String? get tenantId => _tenantId;

  Map<String, String> get _headers => {
    ...ApiConfig.defaultHeaders,
    if (_token != null) 'Authorization': 'Bearer $_token',
    if (_tenantId != null) 'X-Tenant-Id': _tenantId!,
  };

  Future<Map<String, dynamic>> get(String endpoint) async {
    final res = await _send(() => http.get(_uri(endpoint), headers: _headers));
    if (res.remove('_offline') == true) {
      isOffline.value = true;
      final cached = await _safe(() => offline.response(_cacheKey(endpoint)));
      if (cached != null) {
        final data = jsonDecode(cached.body) as Map<String, dynamic>;
        return {...data, 'offline': true, 'cachedAt': cached.savedAt.toIso8601String()};
      }
      return res;
    }
    if (isOffline.value) {
      isOffline.value = false;
      if (pendingCount.value > 0) unawaited(syncPending());
    }
    if (res['success'] == true && endpoint.startsWith('/v1/')) {
      unawaited(_safe(() => offline.saveResponse(_cacheKey(endpoint), jsonEncode(res))));
    }
    return res;
  }

  Future<Map<String, dynamic>> post(String endpoint, Map<String, dynamic> data) =>
      _write('POST', endpoint, data, () => http.post(_uri(endpoint), headers: _headers, body: jsonEncode(data)));

  Future<Map<String, dynamic>> put(String endpoint, Map<String, dynamic> data) =>
      _write('PUT', endpoint, data, () => http.put(_uri(endpoint), headers: _headers, body: jsonEncode(data)));

  Future<Map<String, dynamic>> _write(String method, String endpoint, Map<String, dynamic> data,
      Future<http.Response> Function() request) async {
    final res = await _send(request);
    if (res.remove('_offline') != true) return res;
    isOffline.value = true;
    if (!canQueue(method, endpoint)) return res;
    final queued = await _safe(() => offline.enqueue(method, endpoint, data).then((_) => true));
    if (queued != true) return res;
    await refreshPending();
    final message = tr('Pas de réseau : enregistré sur le téléphone, envoi automatique au retour de la connexion.');
    onQueued?.call(message);
    return {'success': true, 'queued': true, 'data': <String, dynamic>{}, 'message': message};
  }

  Future<Map<String, dynamic>> delete(String endpoint, {Map<String, dynamic>? data}) =>
      _send(() => http.delete(_uri(endpoint), headers: _headers, body: data == null ? null : jsonEncode(data)));

  /// Downloads a file (a PDF export): its bytes, or null with the server's message in [onError].
  Future<List<int>?> download(String endpoint, {void Function(String message)? onError}) async {
    try {
      var res = await http.get(_uri(endpoint), headers: _headers).timeout(ApiConfig.timeout);
      if (res.statusCode == 401 && await _refreshAccessToken()) {
        res = await http.get(_uri(endpoint), headers: _headers).timeout(ApiConfig.timeout);
      }
      if (res.statusCode == 200) return res.bodyBytes;
      onError?.call((_parseResponse(res)['message'] ?? tr('Erreur {code}', {'code': res.statusCode})).toString());
    } catch (e) {
      onError?.call(tr('Connexion impossible'));
    }
    return null;
  }

  Uri _uri(String endpoint) => Uri.parse('${ApiConfig.baseUrl}$endpoint');

  /// Sends a request; on 401 refreshes the access token once and replays it.
  /// The request is passed as a closure so the replay picks up the new token in [_headers].
  Future<Map<String, dynamic>> _send(Future<http.Response> Function() request) async {
    try {
      var res = await request().timeout(ApiConfig.timeout);
      if (res.statusCode == 401 && await _refreshAccessToken()) {
        res = await request().timeout(ApiConfig.timeout);
      }
      return _parseResponse(res);
    } on SocketException {
      return {'success': false, 'message': tr('Pas de connexion internet'), '_offline': true};
    } on http.ClientException {
      return {'success': false, 'message': tr('Pas de connexion internet'), '_offline': true};
    } on TimeoutException {
      // The server may have received it: a write is not queued (it could be recorded twice)
      return {'success': false, 'message': tr('Le serveur ne répond pas. Réessayez.')};
    } catch (e) {
      return {'success': false, 'message': e.toString()};
    }
  }

  // Refresh tokens are single-use (rotated by the backend): concurrent 401s must share one refresh call.
  Future<bool>? _pendingRefresh;

  Future<bool> _refreshAccessToken() {
    return _pendingRefresh ??= _doRefresh().whenComplete(() => _pendingRefresh = null);
  }

  Future<bool> _doRefresh() async {
    if (_refreshToken == null) return false;
    try {
      final res = await http.post(
        _uri('/auth/refresh'),
        headers: ApiConfig.defaultHeaders,
        body: jsonEncode({'refreshToken': _refreshToken}),
      ).timeout(ApiConfig.timeout);
      final body = _parseResponse(res);
      final data = body['data'] is Map ? body['data'] as Map<String, dynamic> : const <String, dynamic>{};
      if (body['success'] == true && data['token'] != null) {
        await saveTokens(data['token'] as String, (data['refreshToken'] as String?) ?? _refreshToken!);
        return true;
      }
      // The refresh token was rejected: the session is really over
      if (res.statusCode == 401 || res.statusCode == 403) await clearTokens();
    } catch (_) {
      // Network error: keep the tokens so the user is not logged out on a flaky connection
    }
    return false;
  }

  Map<String, dynamic> _parseResponse(http.Response res) {
    try {
      return jsonDecode(res.body) as Map<String, dynamic>;
    } catch (_) {
      return {'success': false, 'message': 'Invalid response'};
    }
  }
}
