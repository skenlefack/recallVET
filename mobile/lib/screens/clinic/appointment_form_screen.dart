import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../../providers/auth_provider.dart';
import '../../services/api_service.dart';
import '../../services/refresh_bus.dart';
import '../../widgets/form_widgets.dart';
import '../../l10n/i18n.dart';
import '../../widgets/app_header.dart';

// i18n-keys
const appointmentTypeLabels = {
  'consultation': 'Consultation',
  'vaccination': 'Vaccination',
  'surgery': 'Chirurgie',
  'follow_up': 'Suivi',
  'grooming': 'Toilettage',
  'other': 'Autre',
};

// i18n-keys
const urgencyLabels = {'normal': 'Normale', 'urgent': 'Urgente', 'emergency': 'Urgence vitale'};

/// Books an appointment. [animal] / [party] preselect the patient when opened from a file.
class AppointmentFormScreen extends StatefulWidget {
  final Map<String, dynamic>? animal;
  final Map<String, dynamic>? party;
  const AppointmentFormScreen({super.key, this.animal, this.party});

  @override
  State<AppointmentFormScreen> createState() => _AppointmentFormScreenState();
}

class _AppointmentFormScreenState extends State<AppointmentFormScreen> {
  final _api = ApiService();
  final _formKey = GlobalKey<FormState>();
  final _reason = TextEditingController();
  Map<String, dynamic>? _animal;
  Map<String, dynamic>? _vet;
  DateTime? _date = DateTime.now();
  TimeOfDay? _time;
  String _type = 'consultation';
  String _urgency = 'normal';
  bool _reminder = true;
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    _animal = widget.animal;
    // The connected user is the default vet
    final user = context.read<AuthProvider>().user;
    if (user != null) _vet = {'id': user['id'], 'first_name': user['first_name'], 'last_name': user['last_name']};
  }

  @override
  void dispose() { _reason.dispose(); super.dispose(); }

  int? get _partyId {
    final id = _animal?['owner_party_id'] ?? widget.party?['id'];
    return id is int ? id : int.tryParse('${id ?? ''}');
  }

  String _hhmm(TimeOfDay t) => '${t.hour.toString().padLeft(2, '0')}:${t.minute.toString().padLeft(2, '0')}';

  Future<void> _save() async {
    if (!_formKey.currentState!.validate()) return;
    if (_partyId == null) { showSnack(context, tr("Propriétaire de l'animal introuvable"), error: true); return; }
    setState(() => _busy = true);
    final res = await _api.post('/v1/clinic/appointments', {
      'animal_id': _animal!['id'],
      'party_id': _partyId,
      'vet_user_id': _vet!['id'],
      'scheduled_date': isoDate(_date!),
      'start_time': _time != null ? _hhmm(_time!) : null,
      'appointment_type': _type,
      'urgency_level': _urgency,
      'reason': _reason.text.trim(),
      'send_reminder': _reminder,
    });
    if (!mounted) return;
    setState(() => _busy = false);
    if (res['success'] == true) {
      RefreshBus.notify();
      showSnack(context, tr('Rendez-vous enregistré'));
      Navigator.pop(context, true);
    } else {
      showSnack(context, apiError(res), error: true);
    }
  }

  String _vetName(Map<String, dynamic> u) => '${u['first_name'] ?? ''} ${u['last_name'] ?? ''}'.trim().isEmpty
      ? (u['email'] ?? tr('Utilisateur #{id}', {'id': u['id']}))
      : '${u['first_name'] ?? ''} ${u['last_name'] ?? ''}'.trim();

  @override
  Widget build(BuildContext context) {
    final ownerFilter = widget.party != null && widget.animal == null ? '?owner_id=${widget.party!['id']}' : '';
    return Scaffold(
      appBar: AppHeader(title: tr('Nouveau rendez-vous')),
      body: Form(
        key: _formKey,
        child: ListView(padding: const EdgeInsets.all(12), children: [
          FormSection(title: tr('Patient'), children: [
            ApiPickerField(
              label: tr('Animal'),
              endpoint: '/v1/clinic/animals$ownerFilter',
              value: _animal,
              required: true,
              enabled: widget.animal == null,
              icon: Icons.pets,
              labelOf: (a) => a['name'] ?? a['animal_code'] ?? tr('Animal #{id}', {'id': a['id']}),
              subtitleOf: (a) => [a['species_name'], a['owner_name']].where((s) => s != null && '$s'.isNotEmpty).join(' — '),
              onChanged: (a) => setState(() => _animal = a),
            ),
            ApiPickerField(
              label: tr('Vétérinaire'),
              endpoint: '/v1/team?role=vet,owner,admin',
              value: _vet,
              required: true,
              searchable: false,
              icon: Icons.medical_services_outlined,
              labelOf: _vetName,
              subtitleOf: (u) => u['role'] ?? '',
              onChanged: (u) => setState(() => _vet = u),
            ),
          ]),
          FormSection(title: tr('Créneau'), children: [
            DateField(label: tr('Date'), value: _date, required: true, firstDate: DateTime.now().subtract(const Duration(days: 1)),
                onChanged: (d) => setState(() => _date = d)),
            InkWell(
              onTap: () async {
                final t = await showTimePicker(context: context, initialTime: _time ?? const TimeOfDay(hour: 9, minute: 0));
                if (t != null) setState(() => _time = t);
              },
              child: InputDecorator(
                decoration: fieldDecoration(tr('Heure'), icon: Icons.schedule),
                child: Text(_time != null ? _hhmm(_time!) : '', style: const TextStyle(fontSize: 15)),
              ),
            ),
            DropdownButtonFormField<String>(
              value: _type,
              decoration: fieldDecoration(tr('Type')),
              items: appointmentTypeLabels.entries.map((e) => DropdownMenuItem(value: e.key, child: Text(tr(e.value)))).toList(),
              onChanged: (v) => setState(() => _type = v ?? 'consultation'),
            ),
            DropdownButtonFormField<String>(
              value: _urgency,
              decoration: fieldDecoration(tr('Urgence')),
              items: urgencyLabels.entries.map((e) => DropdownMenuItem(value: e.key, child: Text(tr(e.value)))).toList(),
              onChanged: (v) => setState(() => _urgency = v ?? 'normal'),
            ),
            TextFormField(controller: _reason, decoration: fieldDecoration(tr('Motif')), maxLines: 2),
            SwitchListTile(
              contentPadding: EdgeInsets.zero,
              title: Text(tr('Envoyer un rappel au client')),
              value: _reminder,
              onChanged: (v) => setState(() => _reminder = v),
            ),
          ]),
          SubmitButton(label: tr('Enregistrer'), busy: _busy, onPressed: _save),
          const SizedBox(height: 24),
        ]),
      ),
    );
  }
}
