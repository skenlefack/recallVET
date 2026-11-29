import 'package:flutter/foundation.dart';

/// Bumped after a create / update so that screens kept alive (bottom-navigation tabs) reload their data.
class RefreshBus {
  static final ValueNotifier<int> version = ValueNotifier<int>(0);
  static void notify() => version.value++;
}
