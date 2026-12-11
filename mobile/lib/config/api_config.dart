import '../l10n/i18n.dart';

class ApiConfig {
  // Change this to your production URL
  static const String baseUrl = 'https://api.recallvet.com/api';

  // For local development, use:
  // static const String baseUrl = 'http://10.0.2.2:5000/api'; // Android emulator
  // static const String baseUrl = 'http://localhost:5000/api'; // iOS simulator

  static const Duration timeout = Duration(seconds: 15);

  // Server messages in the app's language (backend/utils/messages.js; English for languages it lacks)
  static Map<String, String> get defaultHeaders => {
    'Content-Type': 'application/json',
    'Accept': 'application/json',
    'Accept-Language': appLanguage.value,
  };
}
