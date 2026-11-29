import 'package:flutter_test/flutter_test.dart';
import 'package:recallvet_mobile/widgets/form_widgets.dart';

void main() {
  test('isoDate pads month and day', () {
    expect(isoDate(DateTime(2026, 3, 7)), '2026-03-07');
  });

  test('money groups thousands and keeps decimals', () {
    expect(money(1500000), '1 500 000 XAF');
    expect(money('2500.5', 'EUR'), '2 500,50 EUR');
    expect(money(null), '0 XAF');
  });

  test('apiError prefers validation messages', () {
    expect(apiError({'message': 'Validation failed', 'errors': [{'msg': 'animal_id is required.'}]}), 'animal_id is required.');
    expect(apiError({'message': 'Not found'}), 'Not found');
    expect(apiError({}), 'Erreur');
  });
}
