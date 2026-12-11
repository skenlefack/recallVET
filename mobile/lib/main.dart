import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:provider/provider.dart';
import 'config/theme.dart';
import 'providers/auth_provider.dart';
import 'screens/auth/login_screen.dart';
import 'screens/main_shell.dart';
import 'services/push_service.dart';
import 'services/api_service.dart';
import 'l10n/i18n.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await loadLanguage();
  await PushService().init();
  runApp(const RecallVetApp());
}

/// Messages shown over any page (offline queue, sync).
final scaffoldMessengerKey = GlobalKey<ScaffoldMessengerState>();

void _showGlobal(String message, Color color) {
  scaffoldMessengerKey.currentState?.showSnackBar(
      SnackBar(content: Text(message), backgroundColor: color, behavior: SnackBarBehavior.floating, duration: const Duration(seconds: 5)));
}

class RecallVetApp extends StatelessWidget {
  const RecallVetApp({super.key});

  @override
  Widget build(BuildContext context) {
    ApiService.onQueued = (m) => _showGlobal(m, AppTheme.warning);
    ApiService.onSynced = (n) => _showGlobal(trn(n, '1 enregistrement fait hors ligne a été envoyé', '{n} enregistrements faits hors ligne ont été envoyés'), AppTheme.success);
    return ChangeNotifierProvider(
      create: (_) => AuthProvider()..init(),
      // A new language rebuilds the whole app (texts come from tr(), not from an inherited widget)
      child: ValueListenableBuilder<String>(
        valueListenable: appLanguage,
        builder: (context, lang, _) => MaterialApp(
          key: ValueKey(lang),
          title: 'RecallVET',
          locale: Locale(lang),
          supportedLocales: appLanguages.keys.map(Locale.new),
          localizationsDelegates: const [GlobalMaterialLocalizations.delegate, GlobalWidgetsLocalizations.delegate, GlobalCupertinoLocalizations.delegate],
          scaffoldMessengerKey: scaffoldMessengerKey,
          debugShowCheckedModeBanner: false,
          theme: AppTheme.lightTheme,
          home: Consumer<AuthProvider>(
            builder: (ctx, auth, _) {
              if (auth.loading) {
                return const Scaffold(
                  body: Center(child: CircularProgressIndicator()),
                );
              }
              return auth.isAuthenticated ? const MainShell() : const LoginScreen();
            },
          ),
        ),
      ),
    );
  }
}
