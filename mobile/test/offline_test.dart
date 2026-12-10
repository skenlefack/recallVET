import 'dart:io';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:recallvet_mobile/services/api_service.dart';
import 'package:recallvet_mobile/services/offline_store.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  late OfflineStore store;
  final api = ApiService();
  var online = true;
  final sent = <String>[];

  // The server, or no network at all
  final client = MockClient((req) async {
    if (!online) throw const SocketException('Network is unreachable');
    sent.add('${req.method} ${req.url.path}');
    return http.Response('{"success":true,"data":[{"id":1,"name":"Rex"}],"pagination":{"total":1}}', 200,
        headers: {'content-type': 'application/json; charset=utf-8'});
  });

  setUp(() async {
    SharedPreferences.setMockInitialValues({});
    await api.saveTokens('token', 'refresh', tenantId: '6');
    store = OfflineStore.memory();
    ApiService.offline = store;
    ApiService.pendingCount.value = 0;
    ApiService.isOffline.value = false;
    online = true;
    sent.clear();
  });

  test('without network, the last copy of a page is shown', () => http.runWithClient(() async {
        await api.get('/v1/clinic/animals?limit=30&page=1');
        await Future<void>.delayed(Duration.zero); // copy saved in the background
        online = false;
        final res = await api.get('/v1/clinic/animals?limit=30&page=1');
        expect(res['success'], true);
        expect(res['offline'], true);
        expect(res['data'][0]['name'], 'Rex');
        expect(ApiService.isOffline.value, true);
      }, () => client));

  test('a vaccination made offline is queued, then sent when the network is back', () => http.runWithClient(() async {
        online = false;
        final res = await api.post('/v1/clinic/vaccinations', {'animal_id': 1, 'product_name': 'Rabigen'});
        expect(res['success'], true);
        expect(res['queued'], true);
        expect(ApiService.pendingCount.value, 1);

        online = true;
        expect(await api.syncPending(), 1);
        expect(sent, ['POST /api/v1/clinic/vaccinations']);
        expect(ApiService.pendingCount.value, 0);
      }, () => client));

  test('an invoice or a payment is never queued: the server gives its number', () => http.runWithClient(() async {
        online = false;
        final res = await api.post('/v1/clinic/invoices', {'party_id': 1});
        expect(res['success'], false);
        expect(res['message'], 'Pas de connexion internet');
        expect(await store.pending(), isEmpty);
        expect(ApiService.canQueue('POST', '/v1/payments/mobile-money'), false);
        expect(ApiService.canQueue('PUT', '/v1/clinic/encounters/12'), true);
      }, () => client));

  test('a write refused by the server stays in the queue with its reason', () => http.runWithClient(() async {
        await store.enqueue('POST', '/v1/clinic/encounters', {'animal_id': 99});
        final refusing = MockClient((req) async => http.Response('{"success":false,"message":"Animal introuvable"}', 404,
            headers: {'content-type': 'application/json; charset=utf-8'}));
        await http.runWithClient(() async => expect(await api.syncPending(), 0), () => refusing);
        final left = await store.pending();
        expect(left.single.lastError, 'Animal introuvable');
        expect(left.single.label, 'Consultation');
      }, () => client));
}
