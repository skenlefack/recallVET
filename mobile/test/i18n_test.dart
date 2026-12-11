import 'dart:convert';
import 'dart:io';
import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:recallvet_mobile/providers/auth_provider.dart';
import 'package:recallvet_mobile/screens/auth/login_screen.dart';
import 'package:recallvet_mobile/l10n/i18n.dart';
import 'package:recallvet_mobile/l10n/strings_ar.dart';
import 'package:recallvet_mobile/l10n/strings_en.dart';
import 'package:recallvet_mobile/l10n/strings_es.dart';
import 'package:recallvet_mobile/l10n/strings_pt.dart';
import 'package:recallvet_mobile/l10n/strings_sw.dart';

/// Every French text passed to tr()/trn() in lib/, plus the labels of lists marked `// i18n-keys`.
Set<String> appKeys() {
  const lit = r'''('(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*")''';
  // A text may be split into adjacent literals ('a ' 'b')
  final seq = '($lit(?:\\s*$lit)*)';
  final trRe = RegExp(r'\btr\(\s*' + seq);
  final trnRe = RegExp(r'\btrn\([^,]+,\s*' + seq + r'\s*,\s*' + seq);
  final anyLit = RegExp(lit);
  final code = RegExp(r'^[a-z0-9_]*$'); // map keys / stored codes, not shown
  String unquote1(String s) => s.substring(1, s.length - 1).replaceAllMapped(RegExp(r'\\(.)'), (m) => m[1] == 'n' ? '\n' : m[1]!);
  String unquote(String s) => anyLit.allMatches(s).map((m) => unquote1(m[0]!)).join();

  final keys = <String>{};
  for (final f in Directory('lib').listSync(recursive: true).whereType<File>().where((f) => f.path.endsWith('.dart'))) {
    if (f.path.contains('l10n')) continue;
    final src = f.readAsStringSync();
    for (final m in trRe.allMatches(src)) {
      keys.add(unquote(m[1]!));
    }
    for (final m in trnRe.allMatches(src)) {
      keys..add(unquote(m[1]!))..add(unquote(m[4]!));
    }
    for (final m in RegExp(r'// i18n-keys[^\n]*\n').allMatches(src)) {
      // The statement after the marker, up to the `;` that closes it at line end
      final end = src.indexOf(RegExp(r';\s*\n'), m.end);
      final block = src.substring(m.end, end < 0 ? src.length : end);
      for (final l in anyLit.allMatches(block)) {
        if (RegExp(r'^\s*:').hasMatch(block.substring(l.end))) continue; // a map key: the code, not the label
        final s = unquote(l[1]!);
        if (!code.hasMatch(s) && !s.startsWith('/') && !s.contains(r'$')) keys.add(s);
      }
    }
  }
  return keys;
}

Set<String> placeholders(String s) => RegExp(r'\{(\w+)\}').allMatches(s).map((m) => m[1]!).toSet();

void main() {
  final keys = appKeys();
  // I18N_DUMP=<file>: writes the keys, to prepare the dictionaries
  final dump = Platform.environment['I18N_DUMP'];
  if (dump != null) File(dump).writeAsStringSync(const JsonEncoder.withIndent(' ').convert(keys.toList()..sort()));
  const dictionaries = {'en': stringsEn, 'pt': stringsPt, 'es': stringsEs, 'ar': stringsAr, 'sw': stringsSw};

  test('the app has texts to translate', () => expect(keys.length, greaterThan(300)));

  dictionaries.forEach((lang, dict) {
    test('every text is translated in $lang', () {
      final missing = keys.where((k) => !dict.containsKey(k)).toList()..sort();
      expect(missing, isEmpty, reason: '${missing.length} texts missing in strings_$lang.dart');
    });

    test('$lang translations keep the placeholders', () {
      final wrong = dict.entries.where((e) => placeholders(e.key).difference(placeholders(e.value)).isNotEmpty).map((e) => e.key);
      expect(wrong, isEmpty);
    });
  });

  test('tr fills placeholders and falls back to French', () {
    appLanguage.value = 'en';
    expect(tr('Texte absent du dictionnaire {x}', {'x': 3}), 'Texte absent du dictionnaire 3');
    expect(trn(2, '{n} élément', '{n} éléments'), stringsEn['{n} éléments']?.replaceAll('{n}', '2') ?? '2 éléments');
    appLanguage.value = 'fr';
    expect(tr('Bonjour {name}', {'name': 'Awa'}), 'Bonjour Awa');
  });

  testWidgets('the login screen follows the chosen language, right to left in Arabic', (tester) async {
    Widget app(String lang) => ChangeNotifierProvider(
          create: (_) => AuthProvider(),
          child: MaterialApp(
            key: ValueKey(lang),
            locale: Locale(lang),
            supportedLocales: appLanguages.keys.map(Locale.new),
            localizationsDelegates: const [GlobalMaterialLocalizations.delegate, GlobalWidgetsLocalizations.delegate, GlobalCupertinoLocalizations.delegate],
            home: const LoginScreen(),
          ),
        );
    addTearDown(() => appLanguage.value = 'fr');

    appLanguage.value = 'en';
    await tester.pumpWidget(app('en'));
    await tester.pumpAndSettle();
    expect(find.text('Sign in'), findsWidgets);
    expect(find.text('Se connecter'), findsNothing);

    appLanguage.value = 'ar';
    await tester.pumpWidget(app('ar'));
    await tester.pumpAndSettle();
    expect(find.text(stringsAr['Se connecter']!), findsWidgets);
    expect(Directionality.of(tester.element(find.byType(LoginScreen))), TextDirection.rtl);
  });
}
