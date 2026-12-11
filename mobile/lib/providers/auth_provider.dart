import 'package:flutter/material.dart';
import '../services/auth_service.dart';
import '../services/api_service.dart';
import '../services/push_service.dart';
import '../l10n/i18n.dart';

class AuthProvider extends ChangeNotifier {
  final AuthService _authService = AuthService();
  final ApiService _apiService = ApiService();

  Map<String, dynamic>? _user;
  List<dynamic> _tenants = [];
  bool _loading = true;
  String? _error;
  // What the member's role allows in the clinic (GET /v1/tenant/permissions); empty while unknown
  Map<String, dynamic> _permissions = {};

  Map<String, dynamic>? get user => _user;
  List<dynamic> get tenants => _tenants;
  bool get loading => _loading;
  bool get isAuthenticated => _apiService.isAuthenticated && _user != null;
  String? get error => _error;

  /// Whether the role allows [permission] (names of backend/middleware/permissions.js).
  /// Unknown permissions are allowed: the server still refuses what the role cannot do.
  bool can(String permission) => _permissions[permission] != false;

  @visibleForTesting
  set permissions(Map<String, dynamic> value) { _permissions = value; notifyListeners(); }

  Future<void> _loadPermissions() async {
    final res = await _apiService.get('/v1/tenant/permissions');
    if (res['success'] == true && res['data'] is Map && res['data']['permissions'] is Map) {
      _permissions = Map<String, dynamic>.from(res['data']['permissions']);
      notifyListeners();
    }
  }

  Future<void> init() async {
    await _apiService.loadTokens();
    if (_apiService.isAuthenticated) {
      await _loadProfile();
      if (_user != null) PushService().registerDevice();
    }
    _loading = false;
    notifyListeners();
  }

  /// Signs in. The login screen shows its own spinner: [loading] is only for the start-up check,
  /// toggling it here would replace the login screen and lose the error message.
  Future<bool> login(String email, String password) async {
    _error = null;
    final res = await _authService.login(email, password);

    if (res['success'] == true) {
      _user = res['user'];
      _tenants = res['tenants'] ?? [];
      notifyListeners();
      PushService().registerDevice();
      _loadPermissions();
      return true;
    }

    _error = res['message'] ?? tr('Connexion impossible. Réessayez.');
    return false;
  }

  Future<void> logout() async {
    await PushService().unregisterDevice();
    await _authService.logout();
    _user = null;
    _tenants = [];
    _permissions = {};
    notifyListeners();
  }

  Future<void> _loadProfile() async {
    final res = await _authService.getProfile();
    if (res['success'] == true) {
      _user = res['data'];
      // The profile has no clinics: the clinic name shown on the home screen comes from /auth/me
      final me = await _apiService.get('/auth/me');
      if (me['success'] == true && me['data'] is Map) _tenants = me['data']['tenants'] ?? [];
      await _loadPermissions();
    } else {
      await _authService.logout();
    }
  }
}
