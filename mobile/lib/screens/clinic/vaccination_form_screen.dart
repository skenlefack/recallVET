import 'package:flutter/material.dart';
import '../../services/api_service.dart';
import '../../services/refresh_bus.dart';
import '../../widgets/form_widgets.dart';
import '../../l10n/i18n.dart';
import '../../widgets/app_header.dart';

// i18n-keys
const vaccinationRouteLabels = {
  'SC': 'Sous-cutanée (SC)',
  'IM': 'Intramusculaire (IM)',
  'IV': 'Intraveineuse (IV)',
  'oral': 'Orale',
  'intranasal': 'Intranasale',
  'topical': 'Cutanée',
};

/// Records a vaccination. The next due date drives the automatic client reminders.
class VaccinationFormScreen extends StatefulWidget {
  final Map<String, dynamic>? animal;
  const VaccinationFormScreen({super.key, this.animal});

  @override
  State<VaccinationFormScreen> createState() => _VaccinationFormScreenState();
}

class _VaccinationFormScreenState extends State<VaccinationFormScreen> {
  final _api = ApiService();
  final _formKey = GlobalKey<FormState>();
  final _product = TextEditingController();
  final _lot = TextEditingController();
  final _dose = TextEditingController(text: '1');
  final _notes = TextEditingController();
  Map<String, dynamic>? _animal;
  DateTime? _date = DateTime.now();
  DateTime? _nextDue;
  DateTime? _expiry;
  String _route = 'SC';
  bool _busy = false;

  @override
  void initState() { super.initState(); _animal = widget.animal; }

  @override
  void dispose() {
    for (final c in [_product, _lot, _dose, _notes]) { c.dispose(); }
    super.dispose();
  }

  Future<void> _pickVaccineType() async {
    final res = await _api.get('/v1/reference/vaccine-types');
    if (!mounted) return;
    final types = res['success'] == true ? (res['data'] as List? ?? []) : [];
    if (types.isEmpty) { showSnack(context, tr('Aucun vaccin dans le référentiel'), error: true); return; }
    final picked = await showModalBottomSheet<Map<String, dynamic>>(
      context: context,
      useSafeArea: true,
      builder: (_) => ListView(children: types.map((t) => ListTile(
            title: Text(t['name_fr'] ?? t['name'] ?? ''),
            subtitle: t['protocol'] != null && '${t['protocol']}'.isNotEmpty ? Text('${t['protocol']}', maxLines: 2, overflow: TextOverflow.ellipsis) : null,
            onTap: () => Navigator.pop(context, t as Map<String, dynamic>),
          )).toList()),
    );
    if (picked == null) return;
    setState(() => _product.text = picked['name_fr'] ?? picked['name'] ?? '');
  }

  Future<void> _save() async {
    if (!_formKey.currentState!.validate()) return;
    if (_nextDue != null && _date != null && !_nextDue!.isAfter(_date!)) {
      showSnack(context, tr('La date de rappel doit être postérieure à la vaccination'), error: true);
      return;
    }
    setState(() => _busy = true);
    final res = await _api.post('/v1/clinic/vaccinations', {
      'animal_id': _animal!['id'],
      'product_name': _product.text.trim(),
      'vaccination_date': isoDate(_date!),
      'route': _route,
      'dose_number': int.tryParse(_dose.text.trim()) ?? 1,
      'lot_number': _lot.text.trim(),
      'expiry_date': _expiry != null ? isoDate(_expiry!) : null,
      'next_due_date': _nextDue != null ? isoDate(_nextDue!) : null,
      'notes': _notes.text.trim(),
    });
    if (!mounted) return;
    setState(() => _busy = false);
    if (res['success'] == true) {
      RefreshBus.notify();
      showSnack(context, tr('Vaccination enregistrée'));
      Navigator.pop(context, true);
    } else {
      showSnack(context, apiError(res), error: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppHeader(title: tr('Nouvelle vaccination')),
      body: Form(
        key: _formKey,
        child: ListView(padding: const EdgeInsets.all(12), children: [
          FormSection(title: tr('Patient'), children: [
            ApiPickerField(
              label: tr('Animal'),
              endpoint: '/v1/clinic/animals',
              value: _animal,
              required: true,
              enabled: widget.animal == null,
              icon: Icons.pets,
              labelOf: (a) => a['name'] ?? a['animal_code'] ?? tr('Animal #{id}', {'id': a['id']}),
              subtitleOf: (a) => [a['species_name'], a['owner_name']].where((s) => s != null && '$s'.isNotEmpty).join(' — '),
              onChanged: (a) => setState(() => _animal = a),
            ),
          ]),
          FormSection(title: tr('Vaccin'), children: [
            TextFormField(
              controller: _product,
              decoration: fieldDecoration(tr('Vaccin'), required: true).copyWith(
                suffixIcon: IconButton(icon: const Icon(Icons.list_alt), tooltip: tr('Référentiel'), onPressed: _pickVaccineType),
              ),
              validator: (v) => v == null || v.trim().isEmpty ? tr('Obligatoire') : null,
            ),
            DateField(label: tr('Date de vaccination'), value: _date, required: true, lastDate: DateTime.now(),
                onChanged: (d) => setState(() => _date = d)),
            DropdownButtonFormField<String>(
              value: _route,
              decoration: fieldDecoration(tr('Voie')),
              items: vaccinationRouteLabels.entries.map((e) => DropdownMenuItem(value: e.key, child: Text(tr(e.value)))).toList(),
              onChanged: (v) => setState(() => _route = v ?? 'SC'),
            ),
            TextFormField(
              controller: _dose, decoration: fieldDecoration(tr('N° de dose')), keyboardType: TextInputType.number,
              validator: (v) => v != null && v.trim().isNotEmpty && (int.tryParse(v.trim()) ?? 0) < 1 ? tr('Nombre invalide') : null,
            ),
            TextFormField(controller: _lot, decoration: fieldDecoration(tr('N° de lot'))),
            DateField(label: tr('Péremption du lot'), value: _expiry, onChanged: (d) => setState(() => _expiry = d)),
          ]),
          FormSection(title: tr('Rappel'), children: [
            DateField(label: tr('Prochain rappel'), value: _nextDue, firstDate: DateTime.now(), onChanged: (d) => setState(() => _nextDue = d)),
            Text(tr('Le client sera prévenu automatiquement avant cette date (e-mail, puis WhatsApp ou SMS selon la configuration).'),
                style: TextStyle(fontSize: 12, color: Colors.grey[600])),
            TextFormField(controller: _notes, decoration: fieldDecoration(tr('Notes')), maxLines: 2),
          ]),
          SubmitButton(label: tr('Enregistrer'), busy: _busy, onPressed: _save),
          const SizedBox(height: 24),
        ]),
      ),
    );
  }
}
