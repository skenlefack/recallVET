import 'api_service.dart';
import '../l10n/i18n.dart';

/// French message for a failed sign-in (the API answers in English, the network layer with exception text)
String loginErrorMessage(Map<String, dynamic> res) {
  final raw = '${res['message'] ?? ''}';
  final m = raw.toLowerCase();
  if (m.contains('invalid credentials')) return tr('E-mail ou mot de passe incorrect.');
  if (m.contains('locked')) {
    return tr('Compte bloqué pendant 15 minutes après 5 essais incorrects. Réessayez plus tard ou réinitialisez votre mot de passe sur le site.');
  }
  if (m.contains('not active')) return tr("Ce compte est désactivé. Contactez l'administrateur de votre clinique.");
  if (m.contains('too many')) return tr('Trop de tentatives de connexion. Patientez quelques minutes avant de réessayer.');
  if (m.contains('socket') || m.contains('timeout') || m.contains('clientexception') || m.contains('failed host lookup') || m.contains('connection')) {
    return tr('Impossible de joindre le serveur. Vérifiez votre connexion Internet et réessayez.');
  }
  final errors = res['errors'];
  if (errors is List && errors.isNotEmpty) return tr("Vérifiez l'e-mail et le mot de passe saisis.");
  return tr('Connexion impossible. Réessayez dans un instant.');
}

class AuthService {
  final ApiService _api = ApiService();

  bool get isAuthenticated => _api.isAuthenticated;

  Future<Map<String, dynamic>> login(String email, String password) async {
    final res = await _api.post('/auth/login', {
      'email': email,
      'password': password,
    });

    if (res['success'] == true && res['data'] != null) {
      final data = res['data'] as Map<String, dynamic>;
      final tenants = data['tenants'] as List? ?? [];
      final tenantId = tenants.isNotEmpty ? tenants[0]['id']?.toString() : null;

      await _api.saveTokens(
        data['token'],
        data['refreshToken'] ?? '',
        tenantId: tenantId,
      );

      return {
        'success': true,
        'user': data['user'],
        'tenants': tenants,
      };
    }

    return {
      'success': false,
      'message': loginErrorMessage(res),
    };
  }

  Future<void> logout() async {
    await _api.clearTokens();
    await _api.clearOfflineData();
  }

  Future<Map<String, dynamic>> getProfile() async {
    return _api.get('/account/profile');
  }
}
