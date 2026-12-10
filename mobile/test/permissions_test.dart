import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:recallvet_mobile/config/theme.dart';
import 'package:recallvet_mobile/providers/auth_provider.dart';
import 'package:recallvet_mobile/screens/main_shell.dart';

void main() {
  test('unknown permissions are allowed, the server deciding', () {
    expect(AuthProvider().can('clinicalCare'), isTrue);
  });

  testWidgets('a receptionist is offered appointments, clients and invoices, not consultations', (tester) async {
    final auth = AuthProvider()..permissions = {'frontDesk': true, 'billing': true, 'clinicalCare': false};
    await tester.pumpWidget(ChangeNotifierProvider.value(
      value: auth,
      child: MaterialApp(theme: AppTheme.lightTheme, home: const MainShell()),
    ));
    await tester.pumpAndSettle();
    await tester.tap(find.byIcon(Icons.add_rounded));
    await tester.pumpAndSettle();

    expect(find.text('Rendez-vous'), findsWidgets);
    expect(find.text('Facture'), findsOneWidget);
    expect(find.text('Consultation'), findsNothing);
    expect(find.text('Vaccination'), findsNothing);
  });
}
