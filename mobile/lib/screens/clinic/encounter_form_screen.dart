import 'package:flutter/material.dart';
import '../../services/api_service.dart';
import '../../services/refresh_bus.dart';
import '../../config/theme.dart';
import '../../widgets/form_widgets.dart';
import '../../widgets/pdf_share.dart';
import '../../widgets/app_header.dart';
import '../../l10n/i18n.dart';

// i18n-keys
const encounterTypeLabels = {
  'consultation': 'Consultation',
  'follow_up': 'Suivi / contrôle',
  'emergency': 'Urgence',
  'vaccination': 'Vaccination',
  'surgery': 'Chirurgie',
};

// i18n-keys
const encounterStatusLabels = {
  'draft': 'Brouillon',
  'in_progress': 'En cours',
  'completed': 'Terminée',
  'signed': 'Signée',
};

Color encounterStatusColor(String? s) => switch (s) {
      'completed' => AppTheme.success,
      'signed' => AppTheme.primaryDark,
      'in_progress' => AppTheme.warning,
      _ => Colors.grey,
    };

/// Records a consultation, or edits it when [encounter] is given (a signed one is read-only).
/// [animal] preselects the patient (opened from the animal's file).
class EncounterFormScreen extends StatefulWidget {
  final Map<String, dynamic>? encounter;
  final Map<String, dynamic>? animal;
  const EncounterFormScreen({super.key, this.encounter, this.animal});

  @override
  State<EncounterFormScreen> createState() => _EncounterFormScreenState();
}

class _EncounterFormScreenState extends State<EncounterFormScreen> {
  final _api = ApiService();
  final _formKey = GlobalKey<FormState>();
  late final TextEditingController _reason, _history, _temp, _heart, _resp, _weight, _findings, _hypotheses, _plan, _instructions;
  Map<String, dynamic>? _animal;
  String _type = 'consultation';
  String _status = 'completed';
  DateTime? _date = DateTime.now();
  DateTime? _followUp;
  bool _busy = false;

  bool get _editing => widget.encounter != null;
  bool get _signed => widget.encounter?['status'] == 'signed';

  @override
  void initState() {
    super.initState();
    final e = widget.encounter ?? const <String, dynamic>{};
    String v(String k) => e[k] == null ? '' : '${e[k]}';
    _reason = TextEditingController(text: v('visit_reason'));
    _history = TextEditingController(text: v('history_presenting_complaint'));
    _temp = TextEditingController(text: v('temperature_c'));
    _heart = TextEditingController(text: v('heart_rate_bpm'));
    _resp = TextEditingController(text: v('resp_rate_bpm'));
    _weight = TextEditingController(text: v('weight_kg'));
    _findings = TextEditingController(text: v('clinical_findings'));
    _hypotheses = TextEditingController(text: v('diagnostic_hypotheses'));
    _plan = TextEditingController(text: v('clinical_plan'));
    _instructions = TextEditingController(text: v('owner_instructions'));
    if (encounterTypeLabels.containsKey(e['encounter_type'])) _type = e['encounter_type'];
    if (['draft', 'in_progress', 'completed'].contains(e['status'])) _status = e['status'];
    if (e['encounter_date'] != null) _date = DateTime.tryParse('${e['encounter_date']}')?.toLocal() ?? _date;
    if (e['follow_up_date'] != null) _followUp = DateTime.tryParse('${e['follow_up_date']}')?.toLocal();
    _animal = widget.animal ??
        (_editing
            ? {'id': e['animal_id'], 'name': e['animal_name'], 'owner_party_id': e['party_id'], 'owner_name': e['party_name']}
            : null);
  }

  @override
  void dispose() {
    for (final c in [_reason, _history, _temp, _heart, _resp, _weight, _findings, _hypotheses, _plan, _instructions]) { c.dispose(); }
    super.dispose();
  }

  String? _number(String? v, {required double min, required double max, bool integer = false}) {
    final t = (v ?? '').trim().replaceAll(',', '.');
    if (t.isEmpty) return null;
    final n = integer ? int.tryParse(t)?.toDouble() : double.tryParse(t);
    if (n == null || n < min || n > max) return tr('Entre {min} et {max}', {'min': min.toStringAsFixed(0), 'max': max.toStringAsFixed(0)});
    return null;
  }

  num? _parse(TextEditingController c) {
    final t = c.text.trim().replaceAll(',', '.');
    return t.isEmpty ? null : num.tryParse(t);
  }

  Future<void> _save() async {
    if (!_formKey.currentState!.validate()) return;
    final ownerId = _animal!['owner_party_id'];
    if (ownerId == null) {
      showSnack(context, tr("Cet animal n'a pas de propriétaire : ajoutez-en un sur sa fiche avant la consultation"), error: true);
      return;
    }
    // The picked day at the current time (the backend stores a date and time)
    final now = DateTime.now();
    final when = DateTime(_date!.year, _date!.month, _date!.day, now.hour, now.minute);
    final body = <String, dynamic>{
      'animal_id': _animal!['id'],
      'party_id': ownerId,
      'encounter_type': _type,
      'encounter_date': when.toUtc().toIso8601String(),
      'visit_reason': _reason.text.trim(),
      'history_presenting_complaint': _history.text.trim(),
      'temperature_c': _parse(_temp),
      'heart_rate_bpm': _parse(_heart),
      'resp_rate_bpm': _parse(_resp),
      'weight_kg': _parse(_weight),
      'clinical_findings': _findings.text.trim(),
      'diagnostic_hypotheses': _hypotheses.text.trim(),
      'clinical_plan': _plan.text.trim(),
      'owner_instructions': _instructions.text.trim(),
      'follow_up_date': _followUp != null ? isoDate(_followUp!) : null,
      'status': _status,
    };
    setState(() => _busy = true);
    final res = _editing
        ? await _api.put('/v1/clinic/encounters/${widget.encounter!['id']}', body)
        : await _api.post('/v1/clinic/encounters', body);
    if (!mounted) return;
    setState(() => _busy = false);
    if (res['success'] == true) {
      RefreshBus.notify();
      showSnack(context, _editing ? tr('Consultation modifiée') : tr('Consultation enregistrée'));
      Navigator.pop(context, true);
    } else {
      showSnack(context, apiError(res), error: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final ro = _signed;
    Widget text(TextEditingController c, String label, {int lines = 1, IconData? icon, bool required = false}) => TextFormField(
          controller: c,
          readOnly: ro,
          decoration: fieldDecoration(label, icon: icon, required: required),
          minLines: lines > 1 ? 2 : 1,
          maxLines: lines,
          textCapitalization: TextCapitalization.sentences,
          validator: required ? (v) => v == null || v.trim().isEmpty ? tr('Obligatoire') : null : null,
        );
    Widget vital(TextEditingController c, String label, double min, double max, {bool integer = false}) => Expanded(
          child: TextFormField(
            controller: c,
            readOnly: ro,
            decoration: fieldDecoration(label),
            keyboardType: TextInputType.numberWithOptions(decimal: !integer),
            validator: (v) => _number(v, min: min, max: max, integer: integer),
          ),
        );

    return Scaffold(
      appBar: AppHeader(title: _editing ? (ro ? tr('Consultation signée') : tr('Modifier la consultation')) : tr('Nouvelle consultation'), actions: [
        if (_editing) PdfButton(endpoint: '/v1/clinic/exports/encounters/${widget.encounter!['id']}/pdf', filename: 'consultation-${widget.encounter!['id']}.pdf'),
      ]),
      body: Form(
        key: _formKey,
        child: ListView(padding: const EdgeInsets.all(12), children: [
          if (ro)
            Container(
              margin: const EdgeInsets.only(bottom: 12),
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(color: AppTheme.accentVeryLight, borderRadius: BorderRadius.circular(12)),
              child: Text(tr('Cette consultation est signée : elle ne peut plus être modifiée.'),
                  style: const TextStyle(color: AppTheme.primaryDark, fontWeight: FontWeight.w600)),
            ),
          FormSection(title: tr('Patient'), children: [
            ApiPickerField(
              label: tr('Animal'),
              endpoint: '/v1/clinic/animals',
              value: _animal,
              required: true,
              enabled: widget.animal == null && !_editing,
              icon: Icons.pets,
              labelOf: (a) => a['name'] ?? a['animal_code'] ?? tr('Animal #{id}', {'id': a['id']}),
              subtitleOf: (a) => [a['species_name'], a['owner_name']].where((s) => s != null && '$s'.isNotEmpty).join(' — '),
              onChanged: (a) => setState(() => _animal = a),
            ),
            DropdownButtonFormField<String>(
              initialValue: _type,
              decoration: fieldDecoration(tr('Type')),
              items: encounterTypeLabels.entries.map((e) => DropdownMenuItem(value: e.key, child: Text(tr(e.value)))).toList(),
              onChanged: ro ? null : (v) => setState(() => _type = v ?? 'consultation'),
            ),
            DateField(label: tr('Date'), value: _date, required: true, lastDate: DateTime.now(),
                onChanged: (d) => setState(() => _date = d)),
            text(_reason, tr('Motif de la visite'), icon: Icons.help_outline, required: true),
            text(_history, tr('Anamnèse (ce que décrit le propriétaire)'), lines: 4),
          ]),
          FormSection(title: tr('Constantes'), children: [
            Row(children: [
              vital(_temp, tr('Temp. (°C)'), 20, 50),
              const SizedBox(width: 10),
              vital(_weight, tr('Poids (kg)'), 0, 5000),
            ]),
            Row(children: [
              vital(_heart, tr('FC (bpm)'), 0, 500, integer: true),
              const SizedBox(width: 10),
              vital(_resp, tr('FR (/min)'), 0, 200, integer: true),
            ]),
          ]),
          FormSection(title: tr('Examen et diagnostic'), children: [
            text(_findings, tr('Examen clinique'), lines: 5),
            text(_hypotheses, tr('Hypothèses diagnostiques'), lines: 3),
          ]),
          FormSection(title: tr('Traitement et suivi'), children: [
            text(_plan, tr('Plan / traitement'), lines: 4),
            text(_instructions, tr('Consignes au propriétaire'), lines: 3),
            DateField(label: tr('Date de contrôle'), value: _followUp, firstDate: DateTime.now(),
                onChanged: (d) => setState(() => _followUp = d)),
            DropdownButtonFormField<String>(
              initialValue: _status,
              decoration: fieldDecoration(tr('Statut')),
              items: const ['draft', 'in_progress', 'completed']
                  .map((s) => DropdownMenuItem(value: s, child: Text(tr(encounterStatusLabels[s]!))))
                  .toList(),
              onChanged: ro ? null : (v) => setState(() => _status = v ?? 'completed'),
            ),
          ]),
          if (!ro) SubmitButton(label: tr('Enregistrer la consultation'), busy: _busy, onPressed: _save),
          const SizedBox(height: 24),
        ]),
      ),
    );
  }
}
