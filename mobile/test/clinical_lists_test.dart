import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:provider/provider.dart';
import 'package:recallvet_mobile/config/theme.dart';
import 'package:recallvet_mobile/providers/auth_provider.dart';
import 'package:recallvet_mobile/screens/clinic/lab_requests_screen.dart';
import 'package:recallvet_mobile/screens/notifications/notifications_screen.dart';

Widget _app(Widget home) => ChangeNotifierProvider(
      create: (_) => AuthProvider(),
      child: MaterialApp(theme: AppTheme.lightTheme, home: home),
    );

http.Response _json(Object body) =>
    http.Response(jsonEncode(body), 200, headers: {'content-type': 'application/json; charset=utf-8'});

void main() {
  testWidgets('a long list loads its next page at the end', (tester) async {
    final requested = <String>[];
    final client = MockClient((req) async {
      requested.add(req.url.toString());
      final page = int.parse(req.url.queryParameters['page'] ?? '1');
      // 45 requests: a page of 30, then 15
      final count = page == 1 ? 30 : 15;
      return _json({
        'success': true,
        'data': List.generate(count, (i) => {'id': (page - 1) * 30 + i + 1, 'test_name': 'NFS ${(page - 1) * 30 + i + 1}', 'status': 'requested'}),
        'pagination': {'total': 45},
      });
    });
    await http.runWithClient(() async {
      await tester.pumpWidget(_app(const LabRequestsScreen()));
      await tester.pumpAndSettle();
      expect(requested.single, contains('/v1/clinic/lab/requests?limit=30&page=1'));
      expect(find.text('Charger plus (15 restants)'), findsNothing); // below the fold

      await tester.scrollUntilVisible(find.textContaining('NFS 30'), 400);
      await tester.pumpAndSettle();
      expect(requested.last, contains('page=2'));
      await tester.scrollUntilVisible(find.textContaining('NFS 45'), 400);
      expect(find.textContaining('Charger plus'), findsNothing);
    }, () => client);
  });

  testWidgets('opening an unread notification marks it as read', (tester) async {
    final calls = <String>[];
    final client = MockClient((req) async {
      calls.add('${req.method} ${req.url.path}');
      if (req.method == 'PUT') return _json({'success': true});
      return _json({
        'success': true,
        'data': [{'id': 7, 'type': 'info', 'title': 'Consultation signée', 'is_read': 0, 'created_at': '2026-12-10T08:00:00Z'}],
        'pagination': {'total': 1},
      });
    });
    await http.runWithClient(() async {
      await tester.pumpWidget(_app(const NotificationsScreen()));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Consultation signée'));
      await tester.pumpAndSettle();
      expect(calls, contains('PUT /api/v1/notifications/7/read'));

      await tester.tap(find.byTooltip('Tout marquer comme lu'));
      await tester.pumpAndSettle();
      expect(calls, contains('PUT /api/v1/notifications/read-all'));
    }, () => client);
  });

  testWidgets('a lab request needs an animal and the analysis', (tester) async {
    tester.view.physicalSize = const Size(1080, 4000);
    tester.view.devicePixelRatio = 2.75;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(_app(const LabRequestFormScreen()));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Enregistrer'));
    await tester.pumpAndSettle();
    expect(find.text('Obligatoire'), findsNWidgets(2));
  });
}
