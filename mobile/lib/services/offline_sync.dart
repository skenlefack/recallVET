import 'dart:async';
import 'dart:io';
import 'package:connectivity_plus/connectivity_plus.dart';
import 'package:flutter/widgets.dart';
import 'api_service.dart';
import 'refresh_bus.dart';

/// Sends what was recorded offline as soon as possible: at start-up, when the phone gets a
/// network back, and when the app comes back to the foreground. Started by the main shell.
class OfflineSync with WidgetsBindingObserver {
  StreamSubscription<List<ConnectivityResult>>? _sub;

  void start() {
    WidgetsBinding.instance.addObserver(this);
    // No connectivity plugin under `flutter test`
    if (!Platform.environment.containsKey('FLUTTER_TEST')) {
      _sub = Connectivity().onConnectivityChanged.listen((results) {
        if (results.any((r) => r != ConnectivityResult.none)) _sync();
      }, onError: (_) {});
    }
    ApiService().refreshPending().then((_) => _sync());
  }

  void stop() {
    WidgetsBinding.instance.removeObserver(this);
    _sub?.cancel();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) _sync();
  }

  Future<void> _sync() async {
    if (ApiService.pendingCount.value == 0) return;
    if (await ApiService().syncPending() > 0) RefreshBus.notify();
  }
}
