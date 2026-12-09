import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:recallvet_mobile/config/theme.dart';
import 'package:recallvet_mobile/providers/auth_provider.dart';
import 'package:recallvet_mobile/screens/clinic/encounter_form_screen.dart';
import 'package:recallvet_mobile/screens/clinic/encounters_screen.dart';

Widget _app(Widget home) => ChangeNotifierProvider(
      create: (_) => AuthProvider(),
      child: MaterialApp(theme: AppTheme.lightTheme, home: home),
    );

void main() {
  testWidgets('the consultation list has a "Nouvelle consultation" button that opens the form', (tester) async {
    await tester.pumpWidget(_app(const EncountersScreen()));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Nouvelle consultation'));
    await tester.pumpAndSettle();
    expect(find.byType(EncounterFormScreen), findsOneWidget);
  });

  testWidgets('the form asks for the animal and the reason, and checks the vitals', (tester) async {
    // Tall screen: the whole form is built, error messages included
    tester.view.physicalSize = const Size(1080, 6000);
    tester.view.devicePixelRatio = 2.75;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(_app(const EncounterFormScreen()));
    await tester.pumpAndSettle();
    await tester.enterText(find.widgetWithText(TextFormField, 'Temp. (°C)'), '80');
    await tester.tap(find.text('Enregistrer la consultation'));
    await tester.pumpAndSettle();
    expect(find.text('Obligatoire'), findsWidgets);
    expect(find.text('Entre 20 et 50'), findsOneWidget);
  });

  testWidgets('a signed consultation is read-only', (tester) async {
    await tester.pumpWidget(_app(const EncounterFormScreen(encounter: {
      'id': 3, 'status': 'signed', 'animal_id': 1, 'animal_name': 'Rex', 'party_id': 2, 'visit_reason': 'Toux',
    })));
    await tester.pumpAndSettle();
    expect(find.textContaining('signée'), findsWidgets);
    expect(find.text('Enregistrer la consultation'), findsNothing);
  });
}
