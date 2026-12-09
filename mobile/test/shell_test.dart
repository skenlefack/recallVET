import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:recallvet_mobile/config/theme.dart';
import 'package:recallvet_mobile/providers/auth_provider.dart';
import 'package:recallvet_mobile/screens/main_shell.dart';
import 'package:recallvet_mobile/screens/clinic/party_form_screen.dart';

// Network calls fail in tests (HTTP 400): every screen must still lay out without overflow
Widget _app(Widget home) => ChangeNotifierProvider(
      create: (_) => AuthProvider(),
      child: MaterialApp(theme: AppTheme.lightTheme, home: home),
    );

void main() {
  testWidgets('every bottom tab and the applications page lay out', (tester) async {
    tester.view.physicalSize = const Size(1170, 2532);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);

    await tester.pumpWidget(_app(const MainShell()));
    await tester.pumpAndSettle();
    for (final tab in ['Agenda', 'Rappels', 'Stock', 'Patients']) {
      await tester.tap(find.text(tab).last);
      await tester.pumpAndSettle();
    }
    await tester.tap(find.text('Rappels').last);
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('Applications'));
    await tester.pumpAndSettle();
    expect(find.text('Hospitalisations'), findsOneWidget);
  });

  testWidgets('client form warns when there is no e-mail, and a bounced one', (tester) async {
    await tester.pumpWidget(_app(const PartyFormScreen()));
    expect(find.textContaining('Sans e-mail'), findsOneWidget);

    await tester.pumpWidget(_app(const PartyFormScreen(key: ValueKey('bounced'), party: {
      'id': 1, 'party_type': 'individual', 'last_name': 'Bamba', 'email': 'x@y.cm',
      'email_bounced_at': '2026-12-08T10:00:00Z', 'email_bounce_reason': 'mailbox unavailable',
    })));
    expect(find.textContaining('ne sont pas distribués'), findsOneWidget);
    await tester.enterText(find.byType(TextFormField).at(2), 'new@y.cm');
    await tester.pump();
    expect(find.textContaining('ne sont pas distribués'), findsNothing);
  });
}
