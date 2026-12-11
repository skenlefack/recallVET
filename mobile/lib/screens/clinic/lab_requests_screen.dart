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

// i18n-keys
const labStatusLabels = {'requested': 'Demandée', 'in_progress': 'En cours', 'completed': 'Terminée', 'cancelled': 'Annulée'};
// i18n-keys
const labPriorityLabels = {'routine': 'Normale', 'urgent': 'Urgente'};
// Kinds of analysis, stored as on the web form (LabRequestForm.jsx); translated only when shown
// i18n-keys
const labTestTypes = ['Hématologie', 'Biochimie', 'Parasitologie', 'Microbiologie', 'Imagerie', 'Autre'];

Color labStatusColor(String? s) => switch (s) {
      'completed' => AppTheme.success,
      'in_progress' => AppTheme.primary,
      'cancelled' => AppTheme.danger,
      _ => AppTheme.warning,
    };

class LabRequestsScreen extends StatelessWidget {
  const LabRequestsScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return ApiListScreen(
      endpoint: '/v1/clinic/lab/requests',
      title: tr('Laboratoire'),
      emptyIcon: Icons.science_outlined,
      emptyText: tr("Aucune demande d'analyse"),
      fabLabel: tr('Demander'),
      onFabPressed: !context.read<AuthProvider>().can('clinicalCare')
          ? null
          : () => Navigator.push<bool>(context, MaterialPageRoute(builder: (_) => const LabRequestFormScreen())),
      onItemTap: (item) => Navigator.push<bool>(context, MaterialPageRoute(builder: (_) => LabRequestDetailScreen(requestId: item['id']))),
      itemBuilder: (item) {
        final status = item['status'] ?? 'requested';
        return ItemCard(
          icon: Icons.science_outlined,
          color: AppTheme.accent,
          title: '${item['animal_name'] ?? item['animal_code'] ?? tr('Animal')} — ${item['test_name'] ?? ''}',
          subtitle: '${tr(item['test_type'] ?? '')} · ${frDate(item['requested_at'])}'
              '${item['priority'] == 'urgent' ? ' · ${tr('Urgente')}' : ''}',
          trailingWidget: StatusBadge(label: tr(labStatusLabels[status] ?? status), color: labStatusColor(status)),
        );
      },
    );
  }
}

/// New lab request for an animal. Pops with true once saved.
class LabRequestFormScreen extends StatefulWidget {
  final Map<String, dynamic>? animal;
  const LabRequestFormScreen({super.key, this.animal});

  @override
  State<LabRequestFormScreen> createState() => _LabRequestFormScreenState();
}

class _LabRequestFormScreenState extends State<LabRequestFormScreen> {
  final _api = ApiService();
  final _formKey = GlobalKey<FormState>();
  final _testName = TextEditingController();
  final _notes = TextEditingController();
  Map<String, dynamic>? _animal;
  String _testType = labTestTypes.first;
  String _priority = 'routine';
  bool _busy = false;

  @override
  void initState() { super.initState(); _animal = widget.animal; }

  @override
  void dispose() { _testName.dispose(); _notes.dispose(); super.dispose(); }

  Future<void> _save() async {
    if (!_formKey.currentState!.validate()) return;
    setState(() => _busy = true);
    final res = await _api.post('/v1/clinic/lab/requests', {
      'animal_id': _animal!['id'],
      'test_type': _testType,
      'test_name': _testName.text.trim(),
      'priority': _priority,
      'notes': _notes.text.trim(),
    });
    if (!mounted) return;
    setState(() => _busy = false);
    if (res['success'] == true) {
      RefreshBus.notify();
      showSnack(context, tr("Demande d'analyse enregistrée"));
      Navigator.pop(context, true);
    } else {
      showSnack(context, apiError(res), error: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppHeader(title: tr("Demande d'analyse")),
      body: Form(
        key: _formKey,
        child: ListView(padding: const EdgeInsets.all(12), children: [
          FormSection(title: tr('Patient'), children: [animalPicker(_animal, enabled: widget.animal == null, onChanged: (a) => setState(() => _animal = a))]),
          FormSection(title: tr('Analyse'), children: [
            DropdownButtonFormField<String>(
              value: _testType,
              decoration: fieldDecoration(tr('Type'), required: true),
              items: labTestTypes.map((t) => DropdownMenuItem(value: t, child: Text(tr(t)))).toList(),
              onChanged: (v) => setState(() => _testType = v ?? labTestTypes.last),
            ),
            TextFormField(
              controller: _testName,
              decoration: fieldDecoration(tr('Analyse demandée'), required: true),
              validator: (v) => v == null || v.trim().isEmpty ? tr('Obligatoire') : null,
            ),
            SegmentedButton<String>(
              segments: labPriorityLabels.entries.map((e) => ButtonSegment(value: e.key, label: Text(tr(e.value)))).toList(),
              selected: {_priority},
              onSelectionChanged: (s) => setState(() => _priority = s.first),
            ),
            TextFormField(controller: _notes, decoration: fieldDecoration(tr('Notes')), maxLines: 3),
          ]),
          SubmitButton(label: tr('Enregistrer'), busy: _busy, onPressed: _save),
          const SizedBox(height: 24),
        ]),
      ),
    );
  }
}

/// A lab request: its results, recording new ones and moving it through its statuses.
class LabRequestDetailScreen extends StatefulWidget {
  final int requestId;
  const LabRequestDetailScreen({super.key, required this.requestId});

  @override
  State<LabRequestDetailScreen> createState() => _LabRequestDetailScreenState();
}

class _LabRequestDetailScreenState extends State<LabRequestDetailScreen> {
  final _api = ApiService();
  Map<String, dynamic>? _request;
  String? _error;
  bool _changed = false;

  @override
  void initState() { super.initState(); _load(); }

  Future<void> _load() async {
    final res = await _api.get('/v1/clinic/lab/requests/${widget.requestId}');
    if (!mounted) return;
    setState(() {
      if (res['success'] == true) { _request = res['data']; _error = null; } else { _error = apiError(res); }
    });
  }

  Future<void> _setStatus(String status, String done) async {
    final res = await _api.put('/v1/clinic/lab/requests/${widget.requestId}', {'status': status});
    if (!mounted) return;
    if (res['success'] != true) { showSnack(context, apiError(res), error: true); return; }
    _changed = true;
    RefreshBus.notify();
    showSnack(context, done);
    _load();
  }

  Future<void> _addResult() async {
    final saved = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      builder: (_) => _LabResultSheet(requestId: widget.requestId),
    );
    if (saved == true) {
      _changed = true;
      // The first result moves a new request to "in progress"
      if (_request?['status'] == 'requested') {
        await _api.put('/v1/clinic/lab/requests/${widget.requestId}', {'status': 'in_progress'});
      }
      _load();
    }
  }

  @override
  Widget build(BuildContext context) {
    final r = _request;
    final canEdit = context.watch<AuthProvider>().can('clinicalCare');
    final open = r != null && !['completed', 'cancelled'].contains(r['status']);
    final results = (r?['results'] as List?) ?? [];
    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) { if (!didPop) Navigator.pop(context, _changed); },
      child: Scaffold(
        appBar: AppHeader(title: r?['test_name'] ?? tr('Analyse'), showBack: true, actions: [
          if (r != null) PdfButton(endpoint: '/v1/clinic/exports/lab/${widget.requestId}/pdf', filename: '${tr('analyses')}-${widget.requestId}.pdf'),
        ]),
        floatingActionButton: canEdit && open
            ? FloatingActionButton.extended(onPressed: _addResult, icon: const Icon(Icons.add), label: Text(tr('Résultat')))
            : null,
        body: r == null
            ? Center(child: _error != null ? Text(_error!, style: const TextStyle(color: AppTheme.danger)) : const CircularProgressIndicator())
            : RefreshIndicator(
                onRefresh: _load,
                child: ListView(padding: const EdgeInsets.fromLTRB(12, 12, 12, 90), children: [
                  FormSection(title: tr('Demande'), children: [
                    Column(children: [
                      InfoRow(tr('Animal'), r['animal_name'] ?? r['animal_code']),
                      InfoRow(tr('Type'), r['test_type'] != null ? tr(r['test_type']) : null),
                      InfoRow(tr('Priorité'), r['priority'] != null ? tr(labPriorityLabels[r['priority']] ?? '${r['priority']}') : null),
                      InfoRow(tr('Demandée le'), frDate(r['requested_at'])),
                      InfoRow(tr('Statut'), r['status'] != null ? tr(labStatusLabels[r['status']] ?? '${r['status']}') : null),
                      InfoRow(tr('Notes'), r['notes']),
                    ]),
                  ]),
                  FormSection(title: tr('Résultats'), children: [
                    if (results.isEmpty) Text(tr('Aucun résultat saisi'), style: TextStyle(color: Colors.grey[500])),
                    ...results.map((x) {
                      final abnormal = x['is_abnormal'] == 1 || x['is_abnormal'] == true;
                      return ListTile(
                        contentPadding: EdgeInsets.zero,
                        leading: Icon(abnormal ? Icons.warning_amber : Icons.check_circle_outline,
                            color: abnormal ? AppTheme.danger : AppTheme.success),
                        title: Text('${x['parameter_name']} : ${x['result_value'] ?? '-'} ${x['unit'] ?? ''}'),
                        subtitle: Text([
                          if (x['reference_range'] != null && '${x['reference_range']}'.isNotEmpty) tr('Normes : {range}', {'range': x['reference_range']}),
                          if (x['notes'] != null && '${x['notes']}'.isNotEmpty) '${x['notes']}',
                        ].join(' · ')),
                      );
                    }),
                  ]),
                  if (canEdit && open)
                    Row(children: [
                      Expanded(child: OutlinedButton.icon(
                        onPressed: () => _setStatus('cancelled', tr('Demande annulée')),
                        icon: const Icon(Icons.cancel_outlined, color: AppTheme.danger),
                        label: Text(tr('Annuler')),
                      )),
                      const SizedBox(width: 8),
                      Expanded(child: ElevatedButton.icon(
                        onPressed: results.isEmpty ? null : () => _setStatus('completed', tr('Analyse terminée')),
                        icon: const Icon(Icons.done_all),
                        label: Text(tr('Terminer')),
                      )),
                    ]),
                ]),
              ),
      ),
    );
  }
}

class _LabResultSheet extends StatefulWidget {
  final int requestId;
  const _LabResultSheet({required this.requestId});

  @override
  State<_LabResultSheet> createState() => _LabResultSheetState();
}

class _LabResultSheetState extends State<_LabResultSheet> {
  final _formKey = GlobalKey<FormState>();
  final _parameter = TextEditingController();
  final _value = TextEditingController();
  final _unit = TextEditingController();
  final _range = TextEditingController();
  bool _abnormal = false;
  bool _busy = false;

  @override
  void dispose() {
    for (final c in [_parameter, _value, _unit, _range]) { c.dispose(); }
    super.dispose();
  }

  Future<void> _save() async {
    if (!_formKey.currentState!.validate()) return;
    setState(() => _busy = true);
    final res = await ApiService().post('/v1/clinic/lab/requests/${widget.requestId}/results', {
      'results': [{
        'parameter_name': _parameter.text.trim(),
        'result_value': _value.text.trim(),
        'unit': _unit.text.trim(),
        'reference_range': _range.text.trim(),
        'is_abnormal': _abnormal,
      }],
    });
    if (!mounted) return;
    setState(() => _busy = false);
    if (res['success'] == true) { Navigator.pop(context, true); } else { showSnack(context, apiError(res), error: true); }
  }

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.fromLTRB(16, 16, 16, 16 + MediaQuery.of(context).viewInsets.bottom),
      child: Form(
        key: _formKey,
        child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Text(tr('Nouveau résultat'), style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 16)),
          const SizedBox(height: 12),
          TextFormField(
            controller: _parameter,
            decoration: fieldDecoration(tr('Paramètre'), required: true),
            validator: (v) => v == null || v.trim().isEmpty ? tr('Obligatoire') : null,
          ),
          const SizedBox(height: 10),
          Row(children: [
            Expanded(flex: 2, child: TextFormField(controller: _value, decoration: fieldDecoration(tr('Valeur')))),
            const SizedBox(width: 8),
            Expanded(child: TextFormField(controller: _unit, decoration: fieldDecoration(tr('Unité')))),
          ]),
          const SizedBox(height: 10),
          TextFormField(controller: _range, decoration: fieldDecoration(tr('Valeurs normales'))),
          SwitchListTile(
            contentPadding: EdgeInsets.zero,
            title: Text(tr('Valeur anormale')),
            value: _abnormal,
            onChanged: (v) => setState(() => _abnormal = v),
          ),
          SubmitButton(label: tr('Enregistrer'), busy: _busy, onPressed: _save),
        ]),
      ),
    );
  }
}

/// Animal picker shared by the clinical forms (lab, hospitalisation, surgery).
Widget animalPicker(Map<String, dynamic>? value, {required ValueChanged<Map<String, dynamic>?> onChanged, bool enabled = true}) =>
    ApiPickerField(
      label: tr('Animal'),
      endpoint: '/v1/clinic/animals',
      value: value,
      required: true,
      enabled: enabled,
      icon: Icons.pets,
      labelOf: (a) => a['name'] ?? a['animal_code'] ?? tr('Animal #{id}', {'id': a['id']}),
      subtitleOf: (a) => [a['species_name'], a['owner_name']].where((s) => s != null && '$s'.isNotEmpty).join(' — '),
      onChanged: onChanged,
    );
