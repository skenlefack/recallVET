import 'package:flutter/material.dart';
import '../../services/api_service.dart';
import '../../services/refresh_bus.dart';
import '../../config/theme.dart';
import '../../widgets/form_widgets.dart';
import '../../widgets/app_header.dart';
import '../../l10n/i18n.dart';
import 'invoice_detail_screen.dart';


// Currencies without cents (ISO 4217): amounts are rounded to the unit, as the server does
const _zeroDecimalCurrencies = {'XAF', 'XOF', 'XPF', 'KMF', 'GNF', 'RWF', 'BIF', 'DJF', 'UGX', 'JPY', 'KRW', 'VND', 'CLP', 'PYG', 'ISK'};

double roundMoney(double amount, String currency) {
  final factor = _zeroDecimalCurrencies.contains(currency) ? 1 : 100;
  return (amount * factor).roundToDouble() / factor;
}

double parseNumber(String text) => double.tryParse(text.trim().replaceAll(',', '.')) ?? 0;

String _rate(num r) => r == r.roundToDouble() ? '${r.toInt()}' : '$r'.replaceAll('.', ',');

// Invoice line type (INVOICE_LINE_TYPE) for a catalogue item
const _lineTypes = {'consultation', 'vaccination', 'surgery', 'hospitalization', 'lab'};
String _lineTypeOf(Map<String, dynamic> item) =>
    item['item_type'] == 'product' ? 'product' : (_lineTypes.contains(item['category']) ? item['category'] : 'service');

class _Line {
  final TextEditingController description, quantity, price, taxRate;
  String referenceType;
  int? referenceId;

  _Line({String description = '', num quantity = 1, num price = 0, num taxRate = 0, this.referenceType = 'service', this.referenceId})
      : description = TextEditingController(text: description),
        quantity = TextEditingController(text: _rate(quantity)),
        price = TextEditingController(text: price == 0 ? '' : _rate(price)),
        taxRate = TextEditingController(text: _rate(taxRate));

  factory _Line.fromCatalog(Map<String, dynamic> item) => _Line(
        description: item['name'] ?? '',
        price: num.tryParse('${item['unit_price']}') ?? 0,
        taxRate: num.tryParse('${item['tax_rate']}') ?? 0,
        referenceType: _lineTypeOf(item),
        referenceId: item['id'],
      );

  /// Net (before VAT) and VAT amounts, each rounded to the currency
  (double, double) amounts(String currency) {
    final net = roundMoney(parseNumber(quantity.text) * parseNumber(price.text), currency);
    return (net, roundMoney(net * parseNumber(taxRate.text) / 100, currency));
  }

  Map<String, dynamic> toJson() => {
        'description': description.text.trim(),
        'quantity': parseNumber(quantity.text),
        'unit_price': parseNumber(price.text),
        'tax_rate': parseNumber(taxRate.text),
        'reference_type': referenceType,
        'reference_id': referenceId,
      };

  void dispose() {
    for (final c in [description, quantity, price, taxRate]) { c.dispose(); }
  }
}

/// New invoice: client, optional animal, lines picked from the catalogue (services and pharmacy items) or typed freely.
/// Once saved, the invoice opens so it can be paid.
class InvoiceFormScreen extends StatefulWidget {
  final Map<String, dynamic>? party;
  const InvoiceFormScreen({super.key, this.party});

  @override
  State<InvoiceFormScreen> createState() => _InvoiceFormScreenState();
}

class _InvoiceFormScreenState extends State<InvoiceFormScreen> {
  final _api = ApiService();
  final _formKey = GlobalKey<FormState>();
  final _notes = TextEditingController();
  final List<_Line> _lines = [];
  Map<String, dynamic>? _party;
  Map<String, dynamic>? _animal;
  // The clinic's currency and VAT rate (its own, or its country's), from GET /v1/tenant
  String _currency = 'XAF';
  double _taxRate = 0;
  String _taxLabel = tr('TVA');
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    _party = widget.party;
    _loadTenant();
  }

  Future<void> _loadTenant() async {
    final res = await _api.get('/v1/tenant');
    if (!mounted || res['success'] != true || res['data'] is! Map) return;
    final t = res['data'] as Map;
    setState(() {
      _currency = t['default_currency'] ?? _currency;
      _taxRate = double.tryParse('${t['effective_tax_rate']}') ?? 0;
      _taxLabel = t['tax_label'] ?? tr('TVA');
    });
  }

  @override
  void dispose() {
    for (final l in _lines) { l.dispose(); }
    _notes.dispose();
    super.dispose();
  }

  Future<void> _addFromCatalog() async {
    final item = await pickFromApi(
      context,
      title: tr('Prestation ou article'),
      endpoint: '/v1/clinic/catalog/items',
      labelOf: (i) => i['name'] ?? '',
      subtitleOf: (i) => [
        i['item_type'] == 'product' ? tr('Article') : tr('Prestation'),
        money(i['unit_price'], _currency),
        '$_taxLabel ${_rate(num.tryParse('${i['tax_rate']}') ?? 0)} %',
        if (i['item_type'] == 'product') tr('stock {n}', {'n': num.tryParse('${i['total_stock']}')?.toInt() ?? 0}),
      ].join(' · '),
    );
    if (item != null && mounted) setState(() => _lines.add(_Line.fromCatalog(item)));
  }

  void _addFreeLine() => setState(() => _lines.add(_Line(taxRate: _taxRate)));

  void _removeLine(_Line line) => setState(() { _lines.remove(line); line.dispose(); });

  // Saves a free-text line as a catalogue service, so it can be picked next time
  Future<void> _saveToCatalog(_Line line) async {
    final name = line.description.text.trim();
    if (name.isEmpty) { showSnack(context, tr("Saisissez d'abord la désignation"), error: true); return; }
    final res = await _api.post('/v1/clinic/catalog', {
      'name': name, 'category': 'other', 'unit_price': parseNumber(line.price.text), 'tax_rate': parseNumber(line.taxRate.text),
    });
    if (!mounted) return;
    if (res['success'] == true) {
      setState(() { line.referenceId = res['data']?['id']; line.referenceType = 'service'; });
      showSnack(context, tr('« {name} » ajouté au catalogue', {'name': name}));
    } else {
      showSnack(context, apiError(res), error: true);
    }
  }

  Future<void> _save() async {
    if (!_formKey.currentState!.validate()) return;
    if (_lines.isEmpty) { showSnack(context, tr('Ajoutez au moins une ligne'), error: true); return; }
    setState(() => _busy = true);
    final res = await _api.post('/v1/clinic/invoices', {
      'party_id': _party!['id'],
      'animal_id': _animal?['id'],
      'invoice_date': isoDate(DateTime.now()),
      'currency': _currency,
      'notes': _notes.text.trim(),
      'lines': _lines.map((l) => l.toJson()).toList(),
    });
    if (!mounted) return;
    setState(() => _busy = false);
    if (res['success'] == true) {
      RefreshBus.notify();
      showSnack(context, tr('Facture {number} créée', {'number': res['data']?['invoice_number'] ?? ''}));
      Navigator.pushReplacement(context, MaterialPageRoute(builder: (_) => InvoiceDetailScreen(invoiceId: res['data']['id'])));
    } else {
      showSnack(context, apiError(res), error: true);
    }
  }

  Widget _lineCard(_Line line) {
    final (net, tax) = line.amounts(_currency);
    final fromCatalog = line.referenceId != null;
    return Card(
      margin: const EdgeInsets.only(bottom: 10),
      child: Padding(
        padding: const EdgeInsets.fromLTRB(12, 8, 4, 8),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [
            Expanded(
              child: TextFormField(
                controller: line.description,
                decoration: fieldDecoration(tr('Désignation'), required: true),
                textCapitalization: TextCapitalization.sentences,
                validator: (v) => v == null || v.trim().isEmpty ? tr('Obligatoire') : null,
              ),
            ),
            IconButton(icon: const Icon(Icons.delete_outline, color: AppTheme.danger), tooltip: tr('Retirer'), onPressed: () => _removeLine(line)),
          ]),
          const SizedBox(height: 8),
          Padding(
            padding: const EdgeInsets.only(right: 8),
            child: Row(children: [
              Expanded(flex: 2, child: _number(line.quantity, tr('Qté'), min: 0.01)),
              const SizedBox(width: 8),
              Expanded(flex: 3, child: _number(line.price, tr('Prix unit. HT'))),
              const SizedBox(width: 8),
              Expanded(flex: 2, child: _number(line.taxRate, '$_taxLabel %', max: 100)),
            ]),
          ),
          const SizedBox(height: 6),
          Row(children: [
            Expanded(
              child: Align(
                alignment: Alignment.centerLeft,
                child: fromCatalog
                    ? Text(line.referenceType == 'product' ? tr('Article de la pharmacie') : tr('Prestation du catalogue'),
                        style: const TextStyle(color: AppTheme.success, fontSize: 12))
                    : TextButton.icon(
                        style: TextButton.styleFrom(padding: EdgeInsets.zero, visualDensity: VisualDensity.compact),
                        icon: const Icon(Icons.bookmark_add_outlined, size: 18),
                        label: Text(tr('Ajouter au catalogue'), style: const TextStyle(fontSize: 12), overflow: TextOverflow.ellipsis),
                        onPressed: () => _saveToCatalog(line),
                      ),
              ),
            ),
            Padding(
              padding: const EdgeInsets.only(right: 8),
              child: Text(money(net + tax, _currency), style: const TextStyle(fontWeight: FontWeight.w700)),
            ),
          ]),
        ]),
      ),
    );
  }

  Widget _number(TextEditingController c, String label, {double min = 0, double? max}) => TextFormField(
        controller: c,
        decoration: fieldDecoration(label),
        keyboardType: const TextInputType.numberWithOptions(decimal: true),
        onChanged: (_) => setState(() {}),
        validator: (v) {
          final n = double.tryParse((v ?? '').trim().replaceAll(',', '.'));
          if (n == null || n < min || (max != null && n > max)) return tr('Invalide');
          return null;
        },
      );

  @override
  Widget build(BuildContext context) {
    var subtotal = 0.0, tax = 0.0;
    for (final l in _lines) {
      final (n, t) = l.amounts(_currency);
      subtotal += n;
      tax += t;
    }
    final ownerFilter = _party != null ? '?owner_id=${_party!['id']}' : '';

    return Scaffold(
      appBar: AppHeader(title: tr('Nouvelle facture')),
      body: Form(
        key: _formKey,
        child: ListView(padding: const EdgeInsets.all(12), children: [
          FormSection(title: tr('Client'), children: [
            ApiPickerField(
              label: tr('Client'),
              endpoint: '/v1/clinic/parties',
              value: _party,
              required: true,
              enabled: widget.party == null,
              icon: Icons.person_outline,
              labelOf: (p) => p['display_name'] ?? tr('Client #{id}', {'id': p['id']}),
              subtitleOf: (p) => p['phone_primary'] ?? '',
              onChanged: (p) => setState(() { _party = p; _animal = null; }),
            ),
            if (_party != null)
              ApiPickerField(
                key: ValueKey('animal-${_party!['id']}'),
                label: tr('Animal (facultatif)'),
                endpoint: '/v1/clinic/animals$ownerFilter',
                value: _animal,
                icon: Icons.pets,
                labelOf: (a) => a['name'] ?? a['animal_code'] ?? tr('Animal #{id}', {'id': a['id']}),
                subtitleOf: (a) => a['species_name'] ?? '',
                onChanged: (a) => setState(() => _animal = a),
              ),
          ]),
          Padding(
            padding: const EdgeInsets.fromLTRB(4, 8, 4, 8),
            child: Text(tr('Lignes ({n})', {'n': _lines.length}), style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 15)),
          ),
          ..._lines.map(_lineCard),
          if (_lines.isEmpty)
            Padding(
              padding: const EdgeInsets.only(bottom: 8),
              child: Text(tr('Choisissez une prestation ou un article du catalogue, ou saisissez une ligne libre.'),
                  style: TextStyle(color: Colors.grey[600])),
            ),
          Row(children: [
            Expanded(child: FilledButton.icon(icon: const Icon(Icons.sell_outlined), label: Text(tr('Catalogue')), onPressed: _addFromCatalog)),
            const SizedBox(width: 8),
            Expanded(child: OutlinedButton.icon(icon: const Icon(Icons.edit_note), label: Text(tr('Ligne libre')), onPressed: _addFreeLine)),
          ]),
          const SizedBox(height: 12),
          FormSection(title: tr('Total'), children: [
            InfoRow(tr('Total HT'), money(subtotal, _currency)),
            InfoRow(_taxLabel, money(tax, _currency)),
            Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
              Text(tr('Total TTC'), style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 16)),
              Text(money(subtotal + tax, _currency), style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 18, color: AppTheme.primary)),
            ]),
            TextFormField(controller: _notes, decoration: fieldDecoration(tr('Notes')), maxLines: 2, textCapitalization: TextCapitalization.sentences),
          ]),
          SubmitButton(label: tr('Créer la facture'), busy: _busy, onPressed: _save),
          const SizedBox(height: 24),
        ]),
      ),
    );
  }
}
