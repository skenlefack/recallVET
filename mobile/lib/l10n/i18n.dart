import 'package:flutter/foundation.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'strings_ar.dart';
import 'strings_en.dart';
import 'strings_es.dart';
import 'strings_pt.dart';
import 'strings_sw.dart';

/// The app's languages: the same six as the web app (admin/src/locales).
const Map<String, String> appLanguages = {
  'fr': 'Français',
  'en': 'English',
  'pt': 'Português',
  'es': 'Español',
  'ar': 'العربية',
  'sw': 'Kiswahili',
};

/// French is the reference: texts are written in French in the code and that text is the key of
/// the other dictionaries (lib/l10n/strings_*.dart). A text missing from a dictionary stays in French.
const Map<String, Map<String, String>> _dictionaries = {
  'en': stringsEn,
  'pt': stringsPt,
  'es': stringsEs,
  'ar': stringsAr,
  'sw': stringsSw,
};

/// Current language code; the app rebuilds when it changes.
final ValueNotifier<String> appLanguage = ValueNotifier('fr');

bool get isRtl => appLanguage.value == 'ar';

/// Translates a French text into the current language. `{name}` placeholders are filled from [args].
String tr(String fr, [Map<String, Object?> args = const {}]) {
  var text = _dictionaries[appLanguage.value]?[fr] ?? fr;
  args.forEach((k, v) => text = text.replaceAll('{$k}', '${v ?? ''}'));
  return text;
}

/// Plural form: [one] when [n] is 1, [many] otherwise; both may use `{n}`.
String trn(int n, String one, String many, [Map<String, Object?> args = const {}]) =>
    tr(n == 1 ? one : many, {'n': n, ...args});

const _prefKey = 'language';

/// Saved choice, else the phone's language when the app has it, else French.
Future<void> loadLanguage() async {
  String? saved;
  try {
    saved = (await SharedPreferences.getInstance()).getString(_prefKey);
  } catch (_) {}
  final device = PlatformDispatcher.instance.locale.languageCode;
  appLanguage.value = appLanguages.containsKey(saved) ? saved! : (appLanguages.containsKey(device) ? device : 'fr');
  await initializeDateFormatting(); // day and month names of every language
}

Future<void> setLanguage(String code) async {
  if (!appLanguages.containsKey(code)) return;
  appLanguage.value = code;
  try {
    await (await SharedPreferences.getInstance()).setString(_prefKey, code);
  } catch (_) {}
}
