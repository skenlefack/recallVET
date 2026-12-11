import 'dart:convert';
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
const hospitalizationStatusLabels = {'admitted': 'Hospitalisé', 'discharged': 'Sorti', 'transferred': 'Transféré', 'deceased': 'Décédé'};

Color hospitalizationStatusColor(String? s) => switch (s) {
      'discharged' => AppTheme.success,
      'deceased' => AppTheme.danger,
      'transferred' => Colors.grey,
      _ => AppTheme.warning,
    };

class HospitalizationsScreen extends StatelessWidget {
  const HospitalizationsScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return ApiListScreen(
      endpoint: '/v1/clinic/hospitalizations',
      title: tr('Hospitalisations'),
      emptyIcon: Icons.local_hospital_outlined,
      emptyText: tr('Aucune hospitalisation'),
      fabLabel: tr('Hospitaliser'),
      onFabPressed: !context.read<AuthProvider>().can('clinicalCare')
          ? null
          : () => Navigator.push<bool>(context, MaterialPageRoute(builder: (_) => const HospitalizationFormScreen())),
      onItemTap: (item) => Navigator.push<bool>(context, MaterialPageRoute(builder: (_) => HospitalizationDetailScreen(hospitalizationId: item['id']))),
      itemBuilder: (item) {
        final status = item['status'] ?? 'admitted';
        return ItemCard(
          icon: Icons.local_hospital_outlined,
          color: AppTheme.danger,
          title: item['animal_name'] ?? item['animal_code'] ?? tr('Hospitalisation #{id}', {'id': item['id']}),
          subtitle: '${tr('Entré le {date}', {'date': frDate(item['admission_date'])})}'
              '${item['cage_number'] != null ? ' · ${tr('Box {n}', {'n': item['cage_number']})}' : ''} — ${item['reason'] ?? ''}',
          trailingWidget: StatusBadge(label: tr(hospitalizationStatusLabels[status] ?? status), color: hospitalizationStatusColor(status)),
        );
      },
    );
  }
}

/// Admit an animal. Pops with true once saved.
class HospitalizationFormScreen extends StatefulWidget {
  final Map<String, dynamic>? animal;
  const HospitalizationFormScreen({super.key, this.animal});

  @override
  State<HospitalizationFormScreen> createState() => _HospitalizationFormScreenState();
}

class _HospitalizationFormScreenState extends State<HospitalizationFormScreen> {
  final _api = ApiService();
  final _formKey = GlobalKey<FormState>();
  final _reason = TextEditingController();
  final _cage = TextEditingController();
  final _diet = TextEditingController();
  final _medications = TextEditingController();
  Map<String, dynamic>? _animal;
  DateTime? _admission = DateTime.now();
  bool _busy = false;

  @override
  void initState() { super.initState(); _animal = widget.animal; }

  @override
  void dispose() {
    for (final c in [_reason, _cage, _diet, _medications]) { c.dispose(); }
    super.dispose();
  }

  Future<void> _save() async {
    if (!_formKey.currentState!.validate()) return;
    setState(() => _busy = true);
    final res = await _api.post('/v1/clinic/hospitalizations', {
      'animal_id': _animal!['id'],
      'reason': _reason.text.trim(),
      'cage_number': _cage.text.trim(),
      'admission_date': isoDate(_admission!),
      'diet_instructions': _diet.text.trim(),
      'medications': _medications.text.trim(),
    });
    if (!mounted) return;
    setState(() => _busy = false);
    if (res['success'] == true) {
      RefreshBus.notify();
      showSnack(context, tr('Hospitalisation enregistrée'));
      Navigator.pop(context, true);
    } else {
      showSnack(context, apiError(res), error: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppHeader(title: tr('Hospitalisation')),
      body: Form(
        key: _formKey,
        child: ListView(padding: const EdgeInsets.all(12), children: [
          FormSection(title: tr('Patient'), children: [animalPicker(_animal, enabled: widget.animal == null, onChanged: (a) => setState(() => _animal = a))]),
          FormSection(title: tr('Admission'), children: [
            DateField(label: tr("Date d'entrée"), value: _admission, required: true, lastDate: DateTime.now(),
                onChanged: (d) => setState(() => _admission = d)),
            TextFormField(
              controller: _reason,
              decoration: fieldDecoration(tr('Motif'), required: true),
              maxLines: 2,
              validator: (v) => v == null || v.trim().isEmpty ? tr('Obligatoire') : null,
            ),
            TextFormField(controller: _cage, decoration: fieldDecoration(tr('Box / cage'))),
          ]),
          FormSection(title: tr('Soins'), children: [
            TextFormField(controller: _medications, decoration: fieldDecoration(tr('Traitements')), maxLines: 3),
            TextFormField(controller: _diet, decoration: fieldDecoration(tr('Alimentation')), maxLines: 2),
          ]),
          SubmitButton(label: tr('Enregistrer'), busy: _busy, onPressed: _save),
          const SizedBox(height: 24),
        ]),
      ),
    );
  }
}

/// A stay: daily notes added at the bedside, discharge.
class HospitalizationDetailScreen extends StatefulWidget {
  final int hospitalizationId;
  const HospitalizationDetailScreen({super.key, required this.hospitalizationId});

  @override
  State<HospitalizationDetailScreen> createState() => _HospitalizationDetailScreenState();
}

class _HospitalizationDetailScreenState extends State<HospitalizationDetailScreen> {
  final _api = ApiService();
  Map<String, dynamic>? _stay;
  String? _error;
  bool _changed = false;

  String get _path => '/v1/clinic/hospitalizations/${widget.hospitalizationId}';

  @override
  void initState() { super.initState(); _load(); }

  Future<void> _load() async {
    final res = await _api.get(_path);
    if (!mounted) return;
    setState(() {
      if (res['success'] == true) { _stay = res['data']; _error = null; } else { _error = apiError(res); }
    });
  }

  /// Notes as stored by the web form: [{date, text}], possibly as a JSON string.
  List<Map<String, dynamic>> get _notes {
    var raw = _stay?['daily_notes'];
    if (raw is String) { try { raw = jsonDecode(raw); } catch (_) { raw = null; } }
    return raw is List ? raw.whereType<Map>().map((m) => Map<String, dynamic>.from(m)).toList() : [];
  }

  Future<void> _addNote() async {
    final ctrl = TextEditingController();
    final text = await showDialog<String>(context: context, builder: (d) => AlertDialog(
      title: Text(tr('Note du jour')),
      content: TextField(controller: ctrl, autofocus: true, maxLines: 4, decoration: fieldDecoration(tr('Observation, soins donnés…'))),
      actions: [
        TextButton(onPressed: () => Navigator.pop(d), child: Text(tr('Annuler'))),
        TextButton(onPressed: () => Navigator.pop(d, ctrl.text.trim()), child: Text(tr('Ajouter'))),
      ],
    ));
    ctrl.dispose();
    if (text == null || text.isEmpty || !mounted) return;
    final notes = [..._notes, {'date': DateTime.now().toUtc().toIso8601String(), 'text': text}];
    final res = await _api.put(_path, {'daily_notes': notes});
    if (!mounted) return;
    if (res['success'] != true) { showSnack(context, apiError(res), error: true); return; }
    _changed = true;
    _load();
  }

  Future<void> _discharge() async {
    final ok = await showDialog<bool>(context: context, builder: (d) => AlertDialog(
      title: Text(tr('Donner sa sortie ?')),
      content: Text(tr("La date de sortie sera celle d'aujourd'hui.")),
      actions: [
        TextButton(onPressed: () => Navigator.pop(d, false), child: Text(tr('Non'))),
        TextButton(onPressed: () => Navigator.pop(d, true), child: Text(tr('Oui, sortie'))),
      ],
    ));
    if (ok != true || !mounted) return;
    final res = await _api.post('$_path/discharge', {});
    if (!mounted) return;
    if (res['success'] != true) { showSnack(context, apiError(res), error: true); return; }
    _changed = true;
    RefreshBus.notify();
    showSnack(context, tr('Sortie enregistrée'));
    _load();
  }

  @override
  Widget build(BuildContext context) {
    final h = _stay;
    final admitted = h?['status'] == 'admitted';
    final canEdit = context.watch<AuthProvider>().can('clinicalCare');
    final notes = _notes.reversed.toList();
    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) { if (!didPop) Navigator.pop(context, _changed); },
      child: Scaffold(
        appBar: AppHeader(title: h?['animal_name'] ?? tr('Hospitalisation'), showBack: true, actions: [
          if (h != null) PdfButton(endpoint: '/v1/clinic/exports/hospitalizations/${widget.hospitalizationId}/pdf', filename: '${tr('hospitalisation')}-${widget.hospitalizationId}.pdf'),
        ]),
        floatingActionButton: canEdit && admitted
            ? FloatingActionButton.extended(onPressed: _addNote, icon: const Icon(Icons.edit_note), label: Text(tr('Note du jour')))
            : null,
        body: h == null
            ? Center(child: _error != null ? Text(_error!, style: const TextStyle(color: AppTheme.danger)) : const CircularProgressIndicator())
            : RefreshIndicator(
                onRefresh: _load,
                child: ListView(padding: const EdgeInsets.fromLTRB(12, 12, 12, 90), children: [
                  FormSection(title: tr('Séjour'), children: [
                    Column(children: [
                      InfoRow(tr('Animal'), [h['animal_name'], h['species_name']].where((s) => s != null).join(' — ')),
                      InfoRow(tr('Propriétaire'), [h['owner_name'], h['owner_phone']].where((s) => s != null).join(' · ')),
                      InfoRow(tr('Statut'), h['status'] != null ? tr(hospitalizationStatusLabels[h['status']] ?? '${h['status']}') : null),
                      InfoRow(tr('Entrée'), frDate(h['admission_date'])),
                      InfoRow(tr('Sortie'), h['discharge_date'] != null ? frDate(h['discharge_date']) : null),
                      InfoRow(tr('Box'), h['cage_number']),
                      InfoRow(tr('Motif'), h['reason']),
                      InfoRow(tr('Traitements'), h['medications']),
                      InfoRow(tr('Alimentation'), h['diet_instructions']),
                    ]),
                  ]),
                  FormSection(title: tr('Notes quotidiennes'), children: [
                    if (notes.isEmpty) Text(tr('Aucune note'), style: TextStyle(color: Colors.grey[500])),
                    ...notes.map((n) => ListTile(
                          contentPadding: EdgeInsets.zero,
                          leading: const Icon(Icons.notes, color: AppTheme.primary),
                          title: Text('${n['text'] ?? ''}'),
                          subtitle: Text(_dateTime(n['date'])),
                        )),
                  ]),
                  if (canEdit && admitted)
                    OutlinedButton.icon(onPressed: _discharge, icon: const Icon(Icons.logout), label: Text(tr('Donner sa sortie'))),
                ]),
              ),
      ),
    );
  }

  String _dateTime(dynamic iso) {
    final d = DateTime.tryParse('${iso ?? ''}')?.toLocal();
    if (d == null) return '';
    return '${frDate(isoDate(d))} ${d.hour.toString().padLeft(2, '0')}:${d.minute.toString().padLeft(2, '0')}';
  }
}
