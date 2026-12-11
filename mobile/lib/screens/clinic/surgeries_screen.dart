import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../../providers/auth_provider.dart';
import '../../services/api_service.dart';
import '../../services/refresh_bus.dart';
import '../../widgets/api_list_screen.dart';
import '../../widgets/app_header.dart';
import '../../widgets/form_widgets.dart';
import '../../widgets/pdf_share.dart';
import '../../config/theme.dart';
import '../../l10n/i18n.dart';
import 'lab_requests_screen.dart' show animalPicker;

// i18n-keys
const surgeryStatusLabels = {'planned': 'Programmée', 'in_progress': 'En cours', 'completed': 'Terminée', 'cancelled': 'Annulée'};

Color surgeryStatusColor(String? s) => switch (s) {
      'completed' => AppTheme.success,
      'in_progress' => AppTheme.primary,
      'cancelled' => Colors.grey,
      _ => AppTheme.warning,
    };

String _person(Map<String, dynamic> m) => '${m['first_name'] ?? ''} ${m['last_name'] ?? ''}'.trim();

class SurgeriesScreen extends StatelessWidget {
  const SurgeriesScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return ApiListScreen(
      endpoint: '/v1/clinic/surgeries',
      title: tr('Chirurgies'),
      emptyIcon: Icons.content_cut,
      emptyText: tr('Aucune chirurgie'),
      fabLabel: tr('Programmer'),
      onFabPressed: !context.read<AuthProvider>().can('clinicalCare')
          ? null
          : () => Navigator.push<bool>(context, MaterialPageRoute(builder: (_) => const SurgeryFormScreen())),
      onItemTap: (item) => Navigator.push<bool>(context, MaterialPageRoute(builder: (_) => SurgeryDetailScreen(surgeryId: item['id']))),
      itemBuilder: (item) {
        final status = item['status'] ?? 'planned';
        return ItemCard(
          icon: Icons.content_cut,
          color: AppTheme.primaryDark,
          title: '${item['animal_name'] ?? item['animal_code'] ?? tr('Animal')} — ${item['procedure_name'] ?? ''}',
          subtitle: [
            if (item['scheduled_date'] != null) tr('Le {date}', {'date': frDate(item['scheduled_date'])}),
            if (item['surgeon_name'] != null) tr('Dr {name}', {'name': item['surgeon_name']}),
          ].join(' · '),
          trailingWidget: StatusBadge(label: tr(surgeryStatusLabels[status] ?? status), color: surgeryStatusColor(status)),
        );
      },
    );
  }
}

/// Schedule a surgery. Pops with true once saved.
class SurgeryFormScreen extends StatefulWidget {
  final Map<String, dynamic>? animal;
  const SurgeryFormScreen({super.key, this.animal});

  @override
  State<SurgeryFormScreen> createState() => _SurgeryFormScreenState();
}

class _SurgeryFormScreenState extends State<SurgeryFormScreen> {
  final _api = ApiService();
  final _formKey = GlobalKey<FormState>();
  final _procedure = TextEditingController();
  final _anesthesia = TextEditingController();
  final _preOp = TextEditingController();
  Map<String, dynamic>? _animal;
  Map<String, dynamic>? _surgeon;
  DateTime? _date = DateTime.now();
  bool _busy = false;

  @override
  void initState() { super.initState(); _animal = widget.animal; }

  @override
  void dispose() {
    for (final c in [_procedure, _anesthesia, _preOp]) { c.dispose(); }
    super.dispose();
  }

  Future<void> _save() async {
    if (!_formKey.currentState!.validate()) return;
    setState(() => _busy = true);
    final res = await _api.post('/v1/clinic/surgeries', {
      'animal_id': _animal!['id'],
      'procedure_name': _procedure.text.trim(),
      'anesthesia_type': _anesthesia.text.trim(),
      'pre_op_notes': _preOp.text.trim(),
      'scheduled_date': _date != null ? isoDate(_date!) : null,
      if (_surgeon != null) 'surgeon_id': _surgeon!['id'],
    });
    if (!mounted) return;
    setState(() => _busy = false);
    if (res['success'] == true) {
      RefreshBus.notify();
      showSnack(context, tr('Chirurgie programmée'));
      Navigator.pop(context, true);
    } else {
      showSnack(context, apiError(res), error: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppHeader(title: tr('Chirurgie')),
      body: Form(
        key: _formKey,
        child: ListView(padding: const EdgeInsets.all(12), children: [
          FormSection(title: tr('Patient'), children: [animalPicker(_animal, enabled: widget.animal == null, onChanged: (a) => setState(() => _animal = a))]),
          FormSection(title: tr('Intervention'), children: [
            TextFormField(
              controller: _procedure,
              decoration: fieldDecoration(tr('Intervention'), required: true),
              validator: (v) => v == null || v.trim().isEmpty ? tr('Obligatoire') : null,
            ),
            DateField(label: tr('Date prévue'), value: _date, onChanged: (d) => setState(() => _date = d)),
            ApiPickerField(
              label: tr('Chirurgien'),
              endpoint: '/v1/team?role=vet,owner,admin',
              value: _surgeon,
              searchable: false,
              icon: Icons.medical_services_outlined,
              labelOf: _person,
              onChanged: (m) => setState(() => _surgeon = m),
            ),
            TextFormField(controller: _anesthesia, decoration: fieldDecoration(tr('Anesthésie'))),
            TextFormField(controller: _preOp, decoration: fieldDecoration(tr('Notes pré-opératoires')), maxLines: 3),
          ]),
          SubmitButton(label: tr('Enregistrer'), busy: _busy, onPressed: _save),
          const SizedBox(height: 24),
        ]),
      ),
    );
  }
}

/// A surgery: details, post-operative report, completing or cancelling it.
class SurgeryDetailScreen extends StatefulWidget {
  final int surgeryId;
  const SurgeryDetailScreen({super.key, required this.surgeryId});

  @override
  State<SurgeryDetailScreen> createState() => _SurgeryDetailScreenState();
}

class _SurgeryDetailScreenState extends State<SurgeryDetailScreen> {
  final _api = ApiService();
  Map<String, dynamic>? _surgery;
  String? _error;
  bool _changed = false;

  String get _path => '/v1/clinic/surgeries/${widget.surgeryId}';

  @override
  void initState() { super.initState(); _load(); }

  Future<void> _load() async {
    final res = await _api.get(_path);
    if (!mounted) return;
    setState(() {
      if (res['success'] == true) { _surgery = res['data']; _error = null; } else { _error = apiError(res); }
    });
  }

  Future<void> _report() async {
    final postOp = TextEditingController(text: _surgery?['post_op_notes'] ?? '');
    final complications = TextEditingController(text: _surgery?['complications'] ?? '');
    final ok = await showDialog<bool>(context: context, builder: (d) => AlertDialog(
      title: Text(tr('Compte rendu')),
      content: SingleChildScrollView(child: Column(mainAxisSize: MainAxisSize.min, children: [
        TextField(controller: postOp, maxLines: 4, decoration: fieldDecoration(tr('Notes post-opératoires'))),
        const SizedBox(height: 10),
        TextField(controller: complications, maxLines: 2, decoration: fieldDecoration(tr('Complications'))),
      ])),
      actions: [
        TextButton(onPressed: () => Navigator.pop(d, false), child: Text(tr('Annuler'))),
        TextButton(onPressed: () => Navigator.pop(d, true), child: Text(tr('Enregistrer'))),
      ],
    ));
    final body = {'post_op_notes': postOp.text.trim(), 'complications': complications.text.trim()};
    postOp.dispose();
    complications.dispose();
    if (ok != true || !mounted) return;
    final res = await _api.put(_path, body);
    if (!mounted) return;
    if (res['success'] != true) { showSnack(context, apiError(res), error: true); return; }
    _changed = true;
    _load();
  }

  Future<void> _action(String action, String question, String done) async {
    final ok = await showDialog<bool>(context: context, builder: (d) => AlertDialog(
      title: Text(question),
      actions: [
        TextButton(onPressed: () => Navigator.pop(d, false), child: Text(tr('Non'))),
        TextButton(onPressed: () => Navigator.pop(d, true), child: Text(tr('Oui'))),
      ],
    ));
    if (ok != true || !mounted) return;
    final res = await _api.post('$_path/$action', {});
    if (!mounted) return;
    if (res['success'] != true) { showSnack(context, apiError(res), error: true); return; }
    _changed = true;
    RefreshBus.notify();
    showSnack(context, done);
    _load();
  }

  @override
  Widget build(BuildContext context) {
    final s = _surgery;
    final open = s != null && ['planned', 'in_progress'].contains(s['status']);
    final canEdit = context.watch<AuthProvider>().can('clinicalCare');
    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) { if (!didPop) Navigator.pop(context, _changed); },
      child: Scaffold(
        appBar: AppHeader(
          title: s?['procedure_name'] ?? tr('Chirurgie'),
          showBack: true,
          actions: [
            if (s != null) PdfButton(endpoint: '/v1/clinic/exports/surgeries/${widget.surgeryId}/pdf', filename: '${tr('chirurgie')}-${widget.surgeryId}.pdf'),
            if (s != null && canEdit && s['status'] != 'cancelled')
              IconButton(icon: const Icon(Icons.edit_note), tooltip: tr('Compte rendu'), onPressed: _report),
          ],
        ),
        body: s == null
            ? Center(child: _error != null ? Text(_error!, style: const TextStyle(color: AppTheme.danger)) : const CircularProgressIndicator())
            : RefreshIndicator(
                onRefresh: _load,
                child: ListView(padding: const EdgeInsets.all(12), children: [
                  FormSection(title: tr('Intervention'), children: [
                    Column(children: [
                      InfoRow(tr('Animal'), [s['animal_name'], s['species_name']].where((x) => x != null).join(' — ')),
                      InfoRow(tr('Propriétaire'), [s['owner_name'], s['owner_phone']].where((x) => x != null).join(' · ')),
                      InfoRow(tr('Statut'), s['status'] != null ? tr(surgeryStatusLabels[s['status']] ?? '${s['status']}') : null),
                      InfoRow(tr('Date prévue'), s['scheduled_date'] != null ? frDate(s['scheduled_date']) : null),
                      InfoRow(tr('Chirurgien'), s['surgeon_name']),
                      InfoRow(tr('Assistant'), s['assistant_name']),
                      InfoRow(tr('Anesthésie'), s['anesthesia_type']),
                      InfoRow(tr('Pré-opératoire'), s['pre_op_notes']),
                    ]),
                  ]),
                  FormSection(title: tr('Compte rendu'), children: [
                    Column(children: [
                      InfoRow(tr('Post-opératoire'), s['post_op_notes']),
                      InfoRow(tr('Complications'), s['complications']),
                      if ((s['post_op_notes'] ?? '').toString().isEmpty && (s['complications'] ?? '').toString().isEmpty)
                        Align(alignment: Alignment.centerLeft, child: Text(tr('Pas encore de compte rendu'), style: TextStyle(color: Colors.grey[500]))),
                    ]),
                  ]),
                  if (canEdit && open)
                    Row(children: [
                      Expanded(child: OutlinedButton.icon(
                        onPressed: () => _action('cancel', tr('Annuler cette chirurgie ?'), tr('Chirurgie annulée')),
                        icon: const Icon(Icons.cancel_outlined, color: AppTheme.danger),
                        label: Text(tr('Annuler')),
                      )),
                      const SizedBox(width: 8),
                      Expanded(child: ElevatedButton.icon(
                        onPressed: () => _action('complete', tr('Marquer la chirurgie comme terminée ?'), tr('Chirurgie terminée')),
                        icon: const Icon(Icons.done_all),
                        label: Text(tr('Terminée')),
                      )),
                    ]),
                ]),
              ),
      ),
    );
  }
}
