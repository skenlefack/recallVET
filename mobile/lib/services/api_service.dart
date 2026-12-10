import 'dart:convert';
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';
import '../config/api_config.dart';

class ApiService {
  static final ApiService _instance = ApiService._internal();
  factory ApiService() => _instance;
  ApiService._internal();

  String? _token;
  String? _refreshToken;
  String? _tenantId;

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

  Future<Map<String, dynamic>> get(String endpoint) =>
      _send(() => http.get(_uri(endpoint), headers: _headers));

  Future<Map<String, dynamic>> post(String endpoint, Map<String, dynamic> data) =>
      _send(() => http.post(_uri(endpoint), headers: _headers, body: jsonEncode(data)));

  Future<Map<String, dynamic>> put(String endpoint, Map<String, dynamic> data) =>
      _send(() => http.put(_uri(endpoint), headers: _headers, body: jsonEncode(data)));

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
      onError?.call((_parseResponse(res)['message'] ?? 'Erreur ${res.statusCode}').toString());
    } catch (e) {
      onError?.call('Connexion impossible');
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
