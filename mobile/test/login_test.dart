import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:recallvet_mobile/config/theme.dart';
import 'package:recallvet_mobile/providers/auth_provider.dart';
import 'package:recallvet_mobile/screens/auth/login_screen.dart';
import 'package:recallvet_mobile/services/auth_service.dart';

void main() {
  test('sign-in errors are explained in French', () {
    expect(loginErrorMessage({'message': 'Invalid credentials.'}), 'E-mail ou mot de passe incorrect.');
    expect(loginErrorMessage({'message': 'Account temporarily locked. Try again later.'}), contains('bloqué'));
    expect(loginErrorMessage({'message': 'Account is not active.'}), contains('désactivé'));
    expect(loginErrorMessage({'message': 'Too many auth attempts, please try again later.'}), contains('Trop de tentatives'));
    expect(loginErrorMessage({'message': 'ClientException with SocketException: Failed host lookup'}), contains('Internet'));
    expect(loginErrorMessage({'message': 'Invalid response'}), contains('Connexion impossible'));
  });

  // Requests fail in tests (HTTP 400, empty body): the screen must stay and say why
  testWidgets('a failed sign-in keeps the login screen and shows the reason', (tester) async {
    await tester.pumpWidget(ChangeNotifierProvider(
      create: (_) => AuthProvider(),
      child: MaterialApp(theme: AppTheme.lightTheme, home: const LoginScreen()),
    ));
    await tester.pumpAndSettle();

    await tester.enterText(find.byType(TextFormField).at(0), 'vet@clinique.cm');
    await tester.enterText(find.byType(TextFormField).at(1), 'mauvais');
    await tester.tap(find.text('Se connecter'));
    await tester.pumpAndSettle();

    expect(find.byType(LoginScreen), findsOneWidget);
    expect(find.textContaining('Connexion impossible'), findsOneWidget);

    // Editing a field clears the message
    await tester.enterText(find.byType(TextFormField).at(1), 'autre');
    await tester.pump();
    expect(find.textContaining('Connexion impossible'), findsNothing);
  });
}
