import 'dart:io' show Platform;
import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart';
import 'api_service.dart';

/// Push notifications (Firebase Cloud Messaging).
///
/// Needs the native Firebase config: android/app/google-services.json and
/// ios/Runner/GoogleService-Info.plist (see mobile/README.md). Without it,
/// push is silently disabled and the app works normally.
class PushService {
  static final PushService _instance = PushService._internal();
  factory PushService() => _instance;
  PushService._internal();

  final ApiService _api = ApiService();
  bool _available = false;
  String? _token;

  Future<void> init() async {
    try {
      await Firebase.initializeApp();
      _available = true;
    } catch (e) {
      debugPrint('Push disabled (Firebase not configured): $e');
    }
  }

  /// Ask permission, then register this device's token for the logged-in user.
  Future<void> registerDevice() async {
    if (!_available) return;
    try {
      final messaging = FirebaseMessaging.instance;
      final settings = await messaging.requestPermission(alert: true, badge: true, sound: true);
      if (settings.authorizationStatus == AuthorizationStatus.denied) return;

      _token = await messaging.getToken();
      if (_token != null) await _sendToken(_token!);

      messaging.onTokenRefresh.listen((token) {
        _token = token;
        _sendToken(token);
      });
    } catch (e) {
      debugPrint('Push registration failed: $e');
    }
  }

  /// Stop sending pushes to this device (call before clearing the session).
  Future<void> unregisterDevice() async {
    if (!_available || _token == null) return;
    await _api.delete('/v1/notifications/device-token', data: {'token': _token});
    _token = null;
  }

  Future<void> _sendToken(String token) => _api.post('/v1/notifications/device-token', {
        'token': token,
        'platform': Platform.isIOS ? 'ios' : 'android',
      });
}
