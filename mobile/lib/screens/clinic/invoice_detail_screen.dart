import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import '../../services/api_service.dart';
import '../../services/refresh_bus.dart';
import '../../config/theme.dart';
import '../../widgets/form_widgets.dart';
import '../../widgets/pdf_share.dart';
import '../../widgets/api_list_screen.dart';
import '../../widgets/app_header.dart';
import '../../l10n/i18n.dart';

// i18n-keys
const invoiceStatusLabels = {
  'draft': 'Brouillon', 'sent': 'Émise', 'paid': 'Payée', 'partially_paid': 'Partiellement payée',
  'overdue': 'En retard', 'cancelled': 'Annulée', 'refunded': 'Remboursée',
};

Color invoiceStatusColor(String? s) => switch (s) {
      'paid' => AppTheme.success,
      'partially_paid' => AppTheme.warning,
      'overdue' => AppTheme.danger,
      'cancelled' || 'refunded' || 'draft' => Colors.grey,
      _ => AppTheme.primary,
    };

// i18n-keys
const _paymentMethodLabels = {
  'cash': 'Espèces', 'card': 'Carte', 'mobile_money': 'Mobile Money', 'cheque': 'Chèque',
  'bank_transfer': 'Virement', 'credit': 'Crédit',
};

/// Invoice: lines, payments, cash payment and Mobile Money collection. Pops with true when paid.
class InvoiceDetailScreen extends StatefulWidget {
  final int invoiceId;
  const InvoiceDetailScreen({super.key, required this.invoiceId});

  @override
  State<InvoiceDetailScreen> createState() => _InvoiceDetailScreenState();
}

class _InvoiceDetailScreenState extends State<InvoiceDetailScreen> {
  final _api = ApiService();
  Map<String, dynamic>? _invoice;
  String? _error;
  bool _changed = false;

  @override
  void initState() { super.initState(); _load(); }

  Future<void> _load() async {
    final res = await _api.get('/v1/clinic/invoices/${widget.invoiceId}');
    if (!mounted) return;
    setState(() {
      if (res['success'] == true) { _invoice = res['data']; _error = null; }
      else { _error = apiError(res); }
    });
  }

  double _num(dynamic v) => double.tryParse('${v ?? 0}') ?? 0;

  double get _paid => ((_invoice?['payments'] as List?) ?? []).fold(0.0, (s, p) => s + _num(p['amount']));
  double get _balance => (_num(_invoice?['total_amount']) - _paid).clamp(0, double.infinity).toDouble();
  bool get _payable => _invoice != null && !['paid', 'cancelled', 'refunded', 'draft'].contains(_invoice!['status']) && _balance > 0;
  String get _currency => (_invoice?['currency'] ?? 'XAF').toString();

  void _paidChanged() { _changed = true; RefreshBus.notify(); _load(); }

  Future<void> _cashPayment() async {
    final ok = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      builder: (_) => _CashPaymentSheet(invoiceId: widget.invoiceId, balance: _balance, currency: _currency),
    );
    if (ok == true) _paidChanged();
  }

  Future<void> _mobileMoney() async {
    final ok = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      isDismissible: false,
      builder: (_) => MobileMoneySheet(
        invoiceId: widget.invoiceId, balance: _balance, currency: _currency,
        defaultPhone: (_invoice?['phone_primary'] ?? '').toString(),
      ),
    );
    if (ok == true) { _paidChanged(); } else { _load(); }
  }

  @override
  Widget build(BuildContext context) {
    final inv = _invoice;
    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) { if (!didPop) Navigator.pop(context, _changed); },
      child: Scaffold(
        appBar: AppHeader(title: inv?['invoice_number'] ?? tr('Facture'), actions: [
          if (inv != null) PdfButton(endpoint: '/v1/clinic/exports/invoices/${widget.invoiceId}/pdf', filename: '${tr('facture')}-${inv['invoice_number'] ?? widget.invoiceId}.pdf'),
        ]),
        body: inv == null
            ? Center(child: _error != null ? Text(_error!, style: const TextStyle(color: AppTheme.danger)) : const CircularProgressIndicator())
            : RefreshIndicator(
                onRefresh: _load,
                child: ListView(padding: const EdgeInsets.all(12), children: [
                  FormSection(title: tr('Facture'), children: [
                    Row(children: [
                      Expanded(child: Text(inv['party_name'] ?? '', style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 15))),
                      StatusBadge(label: tr(invoiceStatusLabels[inv['status']] ?? '${inv['status']}'), color: invoiceStatusColor(inv['status'])),
                    ]),
                    Column(children: [
                      InfoRow(tr('Date'), frDate(inv['invoice_date'])),
                      InfoRow(tr('Échéance'), inv['due_date'] != null ? frDate(inv['due_date']) : null),
                      InfoRow(tr('Total'), money(inv['total_amount'], _currency)),
                      InfoRow(tr('Déjà payé'), money(_paid, _currency)),
                    ]),
                    Container(
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(color: AppTheme.bgLight, borderRadius: BorderRadius.circular(10)),
                      child: Row(children: [
                        Expanded(child: Text(tr('Reste à payer'), style: const TextStyle(fontWeight: FontWeight.w600))),
                        Text(money(_balance, _currency), style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 18, color: AppTheme.primaryDark)),
                      ]),
                    ),
                  ]),
                  if (_payable) ...[
                    Row(children: [
                      Expanded(child: ElevatedButton.icon(
                        style: ElevatedButton.styleFrom(backgroundColor: AppTheme.warning, foregroundColor: Colors.black87),
                        icon: const Icon(Icons.phone_android), label: const Text('Mobile Money'),
                        onPressed: _mobileMoney,
                      )),
                      const SizedBox(width: 8),
                      Expanded(child: OutlinedButton.icon(
                        icon: const Icon(Icons.payments_outlined), label: Text(tr('Autre paiement')),
                        onPressed: _cashPayment,
                      )),
                    ]),
                    const SizedBox(height: 12),
                  ] else if (inv['status'] == 'draft')
                    Padding(
                      padding: const EdgeInsets.only(bottom: 12),
                      child: Text(tr('Facture en brouillon : validez-la depuis le poste de travail avant encaissement.'),
                          style: TextStyle(color: Colors.grey[600], fontSize: 13)),
                    ),
                  FormSection(title: tr('Lignes'), children: [
                    ...((inv['lines'] as List?) ?? []).map((l) => Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          Expanded(child: Text('${l['description'] ?? l['product_name'] ?? ''}\n${l['quantity']} × ${money(l['unit_price'], _currency)}',
                              style: const TextStyle(fontSize: 13))),
                          Text(money(l['line_total'] ?? (_num(l['quantity']) * _num(l['unit_price'])), _currency),
                              style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 13)),
                        ])),
                    if (((inv['lines'] as List?) ?? []).isEmpty) Text(tr('Aucune ligne'), style: TextStyle(color: Colors.grey[500])),
                  ]),
                  if (((inv['payments'] as List?) ?? []).isNotEmpty)
                    FormSection(title: tr('Paiements'), children: [
                      ...(inv['payments'] as List).map((p) => Row(children: [
                            Expanded(child: Text('${frDate(p['payment_date'])} — ${tr(_paymentMethodLabels[p['payment_method']] ?? '${p['payment_method']}')}'
                                '${p['payment_reference'] != null ? '\n${p['payment_reference']}' : ''}', style: const TextStyle(fontSize: 13))),
                            Text(money(p['amount'], _currency), style: const TextStyle(fontWeight: FontWeight.w600, color: AppTheme.success)),
                          ])),
                    ]),
                  const SizedBox(height: 24),
                ]),
              ),
      ),
    );
  }
}

class _CashPaymentSheet extends StatefulWidget {
  final int invoiceId;
  final double balance;
  final String currency;
  const _CashPaymentSheet({required this.invoiceId, required this.balance, required this.currency});

  @override
  State<_CashPaymentSheet> createState() => _CashPaymentSheetState();
}

class _CashPaymentSheetState extends State<_CashPaymentSheet> {
  final _api = ApiService();
  late final TextEditingController _amount = TextEditingController(text: widget.balance.toStringAsFixed(0));
  final _reference = TextEditingController();
  String _method = 'cash';
  bool _busy = false;

  @override
  void dispose() { _amount.dispose(); _reference.dispose(); super.dispose(); }

  Future<void> _save() async {
    final amount = double.tryParse(_amount.text.trim().replaceAll(',', '.').replaceAll(' ', ''));
    if (amount == null || amount <= 0) { showSnack(context, tr('Montant invalide'), error: true); return; }
    if (amount > widget.balance + 0.001) { showSnack(context, tr('Le montant dépasse le reste à payer'), error: true); return; }
    setState(() => _busy = true);
    // Never queued offline: a replayed payment would be recorded twice
    final res = await _api.post('/v1/clinic/invoices/${widget.invoiceId}/pay', {
      'amount': amount, 'payment_method': _method, 'payment_reference': _reference.text.trim(),
    });
    if (!mounted) return;
    setState(() => _busy = false);
    if (res['success'] == true) {
      showSnack(context, tr('Paiement enregistré'));
      Navigator.pop(context, true);
    } else {
      showSnack(context, apiError(res), error: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.fromLTRB(16, 16, 16, MediaQuery.of(context).viewInsets.bottom + 16),
      child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Text(tr('Enregistrer un paiement'), style: Theme.of(context).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700)),
        const SizedBox(height: 12),
        DropdownButtonFormField<String>(
          value: _method,
          decoration: fieldDecoration(tr('Mode de paiement')),
          items: _paymentMethodLabels.entries.where((e) => e.key != 'credit')
              .map((e) => DropdownMenuItem(value: e.key, child: Text(tr(e.value)))).toList(),
          onChanged: (v) => setState(() => _method = v ?? 'cash'),
        ),
        const SizedBox(height: 12),
        TextField(controller: _amount, decoration: fieldDecoration(tr('Montant ({currency})', {'currency': widget.currency}), required: true),
            keyboardType: const TextInputType.numberWithOptions(decimal: true)),
        const SizedBox(height: 12),
        TextField(controller: _reference, decoration: fieldDecoration(tr('Référence (n° de transaction, chèque…)'))),
        const SizedBox(height: 16),
        SubmitButton(label: tr('Enregistrer'), busy: _busy, onPressed: _save),
      ]),
    );
  }
}

/// Sends a Mobile Money request through the clinic's aggregator and follows it until it is final.
/// The payment itself is recorded by the backend (webhook / status check), never by the app.
class MobileMoneySheet extends StatefulWidget {
  final int invoiceId;
  final double balance;
  final String currency;
  final String defaultPhone;
  const MobileMoneySheet({super.key, required this.invoiceId, required this.balance, required this.currency, this.defaultPhone = ''});

  @override
  State<MobileMoneySheet> createState() => _MobileMoneySheetState();
}

class _MobileMoneySheetState extends State<MobileMoneySheet> {
  static const _final = ['success', 'failed', 'cancelled', 'expired'];
  // i18n-keys
  static const _statusLabels = {
    'pending': 'En attente de validation', 'success': 'Paiement reçu', 'failed': 'Échec',
    'cancelled': 'Annulé', 'expired': 'Expiré',
  };
  static const _pollEvery = Duration(seconds: 5);
  static const _pollFor = Duration(minutes: 10);

  final _api = ApiService();
  late final TextEditingController _phone = TextEditingController(text: widget.defaultPhone);
  late final TextEditingController _amount = TextEditingController(text: widget.balance.toStringAsFixed(0));
  List<dynamic>? _providers;
  int? _providerId;
  Map<String, dynamic>? _tx;
  String? _error;
  bool _busy = false;
  Timer? _timer;
  DateTime? _startedAt;

  @override
  void initState() {
    super.initState();
    _init();
  }

  @override
  void dispose() {
    _timer?.cancel();
    _phone.dispose();
    _amount.dispose();
    super.dispose();
  }

  Future<void> _init() async {
    final results = await Future.wait([
      _api.get('/v1/payments/providers'),
      // Resume a request already pending for this invoice
      _api.get('/v1/payments/transactions?invoice_id=${widget.invoiceId}&status=pending&limit=1'),
    ]);
    if (!mounted) return;
    setState(() {
      _providers = results[0]['success'] == true ? (results[0]['data'] as List? ?? []) : [];
      if (_providers!.isNotEmpty) _providerId = _providers!.first['id'];
      if (results[0]['success'] != true) _error = apiError(results[0]);
    });
    final pending = results[1]['success'] == true ? (results[1]['data'] as List? ?? []) : [];
    if (pending.isNotEmpty) _follow(pending.first as Map<String, dynamic>);
  }

  Map<String, dynamic>? get _provider =>
      _providers?.cast<Map<String, dynamic>?>().firstWhere((p) => p?['id'] == _providerId, orElse: () => null);

  void _follow(Map<String, dynamic> tx) {
    _timer?.cancel();
    setState(() => _tx = tx);
    if (tx['status'] != 'pending') return;
    _startedAt ??= DateTime.now();
    _timer = Timer(_pollEvery, _tick);
  }

  Future<void> _tick() async {
    final tx = _tx;
    if (tx == null || !mounted) return;
    final res = await _api.get('/v1/payments/transactions/${tx['id']}?refresh=1');
    if (!mounted) return;
    if (res['success'] == true && res['data'] is Map<String, dynamic>) {
      setState(() => _tx = res['data']);
      if (_final.contains(_tx!['status'])) return;
    }
    if (DateTime.now().difference(_startedAt!) < _pollFor) _timer = Timer(_pollEvery, _tick);
  }

  Future<void> _submit() async {
    final amount = double.tryParse(_amount.text.trim().replaceAll(',', '.').replaceAll(' ', ''));
    if (amount == null || amount <= 0) { setState(() => _error = tr('Montant invalide')); return; }
    if (amount > widget.balance + 0.001) { setState(() => _error = tr('Le montant dépasse le reste à payer')); return; }
    if (_provider?['flow'] == 'push' && _phone.text.trim().isEmpty) { setState(() => _error = tr('Numéro Mobile Money obligatoire')); return; }
    setState(() { _busy = true; _error = null; });
    _startedAt = null;
    final res = await _api.post('/v1/payments/mobile-money', {
      'invoice_id': widget.invoiceId,
      'integration_id': _providerId,
      'phone': _phone.text.trim().isEmpty ? null : _phone.text.trim(),
      'amount': amount,
    });
    if (!mounted) return;
    setState(() => _busy = false);
    if (res['success'] == true && res['data'] is Map<String, dynamic>) {
      _follow(res['data']);
    } else {
      setState(() => _error = apiError(res));
      final data = res['data'];
      if (data is Map<String, dynamic> && data['id'] != null && data['status'] == 'pending') _follow(data); // already in progress
    }
  }

  Future<void> _cancel() async {
    final tx = _tx;
    if (tx == null) return;
    setState(() => _busy = true);
    final res = await _api.post('/v1/payments/transactions/${tx['id']}/cancel', {});
    if (!mounted) return;
    setState(() => _busy = false);
    if (res['success'] == true && res['data'] is Map<String, dynamic>) {
      _timer?.cancel();
      setState(() => _tx = res['data']);
    } else {
      setState(() => _error = apiError(res));
    }
  }

  Widget _statusView(Map<String, dynamic> tx) {
    final status = tx['status'] as String? ?? 'pending';
    final color = switch (status) { 'success' => AppTheme.success, 'failed' => AppTheme.danger, 'pending' => AppTheme.warning, _ => Colors.grey };
    final url = tx['payment_url'] as String?;
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Row(children: [
        if (status == 'pending') const Padding(padding: EdgeInsets.only(right: 10), child: SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2))),
        Expanded(child: Text(tr(_statusLabels[status] ?? status), style: TextStyle(color: color, fontWeight: FontWeight.w700, fontSize: 16))),
        Text(money(tx['amount'], tx['currency'] ?? widget.currency), style: const TextStyle(fontWeight: FontWeight.w600)),
      ]),
      const SizedBox(height: 6),
      Text('${tx['reference'] ?? ''}${tx['phone'] != null ? ' — ${tx['phone']}' : ''}', style: TextStyle(fontSize: 12, color: Colors.grey[600])),
      const SizedBox(height: 12),
      if (status == 'pending') ...[
        if (url != null && url.isNotEmpty) ...[
          Text(tr('Envoyez ce lien de paiement au client :')),
          const SizedBox(height: 6),
          Row(children: [
            Expanded(child: SelectableText(url, style: const TextStyle(fontSize: 12, fontFamily: 'monospace'))),
            IconButton(
              icon: const Icon(Icons.copy),
              onPressed: () { Clipboard.setData(ClipboardData(text: url)); showSnack(context, tr('Lien copié')); },
            ),
          ]),
        ] else
          Text(tx['message'] ?? tr('Le client doit confirmer le paiement sur son téléphone (code PIN Mobile Money).')),
        const SizedBox(height: 8),
        Text(tr('Vous pouvez fermer cette fenêtre : le paiement sera enregistré dès sa confirmation.'),
            style: TextStyle(fontSize: 12, color: Colors.grey[600])),
        const SizedBox(height: 12),
        OutlinedButton.icon(
          style: OutlinedButton.styleFrom(foregroundColor: AppTheme.danger),
          icon: const Icon(Icons.block), label: Text(tr('Annuler la demande')),
          onPressed: _busy ? null : _cancel,
        ),
      ],
      if (tx['failure_reason'] != null && status != 'success')
        Text('${tx['failure_reason']}', style: const TextStyle(color: AppTheme.danger, fontSize: 13)),
      if (_final.contains(status) && status != 'success')
        TextButton.icon(icon: const Icon(Icons.refresh), label: Text(tr('Nouvelle demande')),
            onPressed: () => setState(() { _tx = null; _error = null; })),
    ]);
  }

  @override
  Widget build(BuildContext context) {
    final tx = _tx;
    final done = tx?['status'] == 'success';
    return Padding(
      padding: EdgeInsets.fromLTRB(16, 8, 16, MediaQuery.of(context).viewInsets.bottom + 16),
      child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(children: [
          Expanded(child: Text(tr('Mobile Money — reste {amount}', {'amount': money(widget.balance, widget.currency)}),
              style: Theme.of(context).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700))),
          IconButton(icon: const Icon(Icons.close), onPressed: () => Navigator.pop(context, done)),
        ]),
        const SizedBox(height: 8),
        if (_providers == null)
          const Padding(padding: EdgeInsets.all(24), child: Center(child: CircularProgressIndicator()))
        else if (_providers!.isEmpty && tx == null)
          Text(_error ?? tr("Aucun agrégateur de paiement n'est actif. Configurez-le dans l'administration (Paramètres → Intégrations)."),
              style: TextStyle(color: Colors.grey[700]))
        else if (tx != null) ...[
          _statusView(tx),
          if (done) ...[
            const SizedBox(height: 12),
            ElevatedButton.icon(icon: const Icon(Icons.check_circle), label: Text(tr('Terminer')), onPressed: () => Navigator.pop(context, true)),
          ],
        ] else ...[
          if (_providers!.length > 1) ...[
            DropdownButtonFormField<int>(
              value: _providerId,
              decoration: fieldDecoration(tr('Agrégateur')),
              items: _providers!.map((p) => DropdownMenuItem<int>(value: p['id'],
                  child: Text('${p['name']}${p['environment'] == 'sandbox' ? ' (${tr('test')})' : ''}'))).toList(),
              onChanged: (v) => setState(() => _providerId = v),
            ),
            const SizedBox(height: 12),
          ],
          TextField(controller: _phone, keyboardType: TextInputType.phone,
              decoration: fieldDecoration(tr('Numéro Mobile Money'), required: _provider?['flow'] == 'push', icon: Icons.phone_android)),
          const SizedBox(height: 12),
          TextField(controller: _amount, keyboardType: const TextInputType.numberWithOptions(decimal: true),
              decoration: fieldDecoration(tr('Montant ({currency})', {'currency': widget.currency}), required: true)),
          if (_provider?['environment'] == 'sandbox')
            Padding(padding: const EdgeInsets.only(top: 8),
                child: Text(tr('Mode test : aucun argent réel ne sera encaissé.'), style: TextStyle(fontSize: 12, color: Colors.grey[600]))),
          const SizedBox(height: 16),
          SubmitButton(label: tr('Envoyer la demande'), icon: Icons.send, busy: _busy, onPressed: _submit),
        ],
        if (_error != null && !(_providers?.isEmpty ?? false))
          Padding(padding: const EdgeInsets.only(top: 10), child: Text(_error!, style: const TextStyle(color: AppTheme.danger))),
      ]),
    );
  }
}
