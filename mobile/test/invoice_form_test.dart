import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:recallvet_mobile/config/theme.dart';
import 'package:recallvet_mobile/providers/auth_provider.dart';
import 'package:recallvet_mobile/screens/clinic/invoice_form_screen.dart';
import 'package:recallvet_mobile/screens/clinic/invoices_screen.dart';

Widget _app(Widget home) => ChangeNotifierProvider(
      create: (_) => AuthProvider(),
      child: MaterialApp(theme: AppTheme.lightTheme, home: home),
    );

void main() {
  test('amounts are rounded like the server: no cents in FCFA', () {
    expect(roundMoney(962.5, 'XAF'), 963);
    expect(roundMoney(1.945, 'EUR'), 1.95);
    expect(parseNumber('19,25'), 19.25);
  });

  testWidgets('the invoice list has a "Nouvelle facture" button that opens the form', (tester) async {
    await tester.pumpWidget(_app(const InvoicesScreen()));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Nouvelle facture'));
    await tester.pumpAndSettle();
    expect(find.byType(InvoiceFormScreen), findsOneWidget);
  });

  testWidgets('a free line with 19,25 % VAT is totalled to the franc, and the client is required', (tester) async {
    tester.view.physicalSize = const Size(1080, 4000);
    tester.view.devicePixelRatio = 2.75;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(_app(const InvoiceFormScreen()));
    await tester.pumpAndSettle();

    await tester.tap(find.text('Ligne libre'));
    await tester.pumpAndSettle();
    // Line fields: description, quantity, unit price, VAT (the clinic's rate is not loaded in tests: typed here)
    await tester.enterText(find.byType(TextFormField).at(0), 'Consultation');
    await tester.enterText(find.byType(TextFormField).at(2), '5000');
    await tester.enterText(find.byType(TextFormField).at(3), '19,25');
    await tester.pumpAndSettle();
    // 5 000 + 962.5 of VAT, rounded to 963
    expect(find.text('5 963 XAF'), findsNWidgets(2));
    expect(find.text('963 XAF'), findsOneWidget);

    await tester.tap(find.text('Créer la facture'));
    await tester.pumpAndSettle();
    expect(find.text('Obligatoire'), findsOneWidget);
  });
}
