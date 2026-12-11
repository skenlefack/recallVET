import 'package:flutter/material.dart';
import '../../providers/auth_provider.dart';
import 'package:provider/provider.dart';
import '../../services/api_service.dart';
import '../../services/refresh_bus.dart';
import '../../config/theme.dart';
import '../../l10n/i18n.dart';
import '../../widgets/form_widgets.dart';
import '../../widgets/pdf_share.dart';
import '../../widgets/api_list_screen.dart';
import 'animal_form_screen.dart';
import 'appointment_form_screen.dart';
import 'vaccination_form_screen.dart';
import 'encounter_form_screen.dart';
import 'lab_requests_screen.dart';
import 'hospitalizations_screen.dart';
import 'surgeries_screen.dart';
import 'appointments_screen.dart' show appointmentStatusLabel, appointmentStatusColor;
import '../../widgets/app_header.dart';

/// Animal file: identity, vaccinations, appointments. Pops with true when something changed.
class AnimalDetailScreen extends StatefulWidget {
  final int animalId;
  const AnimalDetailScreen({super.key, required this.animalId});

  @override
  State<AnimalDetailScreen> createState() => _AnimalDetailScreenState();
}

class _AnimalDetailScreenState extends State<AnimalDetailScreen> {
  final _api = ApiService();
  Map<String, dynamic>? _animal;
  List<dynamic> _vaccinations = [];
  List<dynamic> _appointments = [];
  String? _error;
  bool _changed = false;

  @override
  void initState() { super.initState(); _load(); }

  Future<void> _load() async {
    final id = widget.animalId;
    final results = await Future.wait([
      _api.get('/v1/clinic/animals/$id'),
      _api.get('/v1/clinic/vaccinations?animal_id=$id&limit=20'),
      _api.get('/v1/clinic/appointments?animal_id=$id&limit=20'),
    ]);
    if (!mounted) return;
    setState(() {
      if (results[0]['success'] == true) { _animal = results[0]['data']; _error = null; }
      else { _error = apiError(results[0]); }
      _vaccinations = results[1]['success'] == true ? (results[1]['data'] ?? []) : [];
      _appointments = results[2]['success'] == true ? (results[2]['data'] ?? []) : [];
    });
  }

  Future<void> _open(Widget screen) async {
    final result = await Navigator.push(context, MaterialPageRoute(builder: (_) => screen));
    if (result != null && result != false) { _changed = true; _load(); }
  }

  /// Archive (or restore) the animal: it leaves the lists and the reminders, its history stays.
  Future<void> _toggleArchive() async {
    final archived = _animal?['archived_at'] != null;
    final name = _animal?['name'] ?? _animal?['animal_code'] ?? tr('Cet animal');
    final ok = await showDialog<bool>(context: context, builder: (d) => AlertDialog(
      title: Text(archived ? tr('Restaurer {name} ?', {'name': name}) : tr('Archiver {name} ?', {'name': name})),
      content: archived ? null : Text(tr("L'animal disparaîtra des listes et ne recevra plus de rappels. Son dossier médical est conservé.")),
      actions: [
        TextButton(onPressed: () => Navigator.pop(d, false), child: Text(tr('Non'))),
        TextButton(onPressed: () => Navigator.pop(d, true), child: Text(archived ? tr('Restaurer') : tr('Archiver'))),
      ],
    ));
    if (ok != true || !mounted) return;
    final id = widget.animalId;
    final res = archived
        ? await _api.post('/v1/clinic/animals/$id/restore', {})
        : await _api.delete('/v1/clinic/animals/$id');
    if (!mounted) return;
    if (res['success'] != true) { showSnack(context, apiError(res), error: true); return; }
    RefreshBus.notify();
    showSnack(context, archived ? tr('Animal restauré') : tr('Animal archivé'));
    if (archived) { _changed = true; _load(); } else { Navigator.pop(context, true); }
  }

  String? _age(String? birth) {
    final d = birth != null ? DateTime.tryParse(birth) : null;
    if (d == null) return null;
    final months = (DateTime.now().difference(d).inDays / 30.44).floor();
    return months < 24 ? tr('{n} mois', {'n': months}) : tr('{n} ans', {'n': months ~/ 12});
  }

  Widget _title(String text) => Padding(
        padding: const EdgeInsets.only(top: 16, bottom: 8),
        child: Text(text, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 15)),
      );

  @override
  Widget build(BuildContext context) {
    final a = _animal;
    final auth = context.watch<AuthProvider>();
    final owner = a == null ? null : {'id': a['owner_party_id'], 'display_name': a['owner_name'], 'phone_primary': a['owner_phone']};
    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) { if (!didPop) Navigator.pop(context, _changed); },
      child: Scaffold(
        appBar: AppHeader(
          title: a?['name'] ?? a?['animal_code'] ?? tr('Animal'),
          // PopScope blocks the pop to return whether the animal changed: keep the back button
          showBack: true,
          actions: [
            if (a != null) IconButton(icon: const Icon(Icons.edit_outlined), tooltip: tr('Modifier'), onPressed: () => _open(AnimalFormScreen(animal: a))),
            if (a != null && auth.can('deleteRecords'))
              IconButton(
                icon: Icon(a['archived_at'] != null ? Icons.unarchive_outlined : Icons.archive_outlined),
                tooltip: a['archived_at'] != null ? tr('Restaurer') : tr('Archiver'),
                onPressed: _toggleArchive,
              ),
          ],
        ),
        body: a == null
            ? Center(child: _error != null ? Text(_error!, style: const TextStyle(color: AppTheme.danger)) : const CircularProgressIndicator())
            : RefreshIndicator(
                onRefresh: _load,
                child: ListView(padding: const EdgeInsets.all(12), children: [
                  if (a['archived_at'] != null)
                    Card(
                      color: Colors.grey[200],
                      child: ListTile(
                        leading: const Icon(Icons.archive_outlined),
                        title: Text(tr("Animal archivé : il n'apparaît plus dans les listes et ne reçoit plus de rappels.")),
                      ),
                    ),
                  FormSection(title: tr('Identité'), children: [
                    Column(children: [
                      InfoRow(tr('Code'), a['animal_code']),
                      InfoRow(tr('Espèce'), a['species_name']),
                      InfoRow(tr('Race'), a['breed_name']),
                      InfoRow(tr('Sexe'), a['sex'] == null ? null : tr(animalSexLabels[a['sex']] ?? '${a['sex']}')),
                      InfoRow(tr('Naissance'), a['date_of_birth'] != null ? '${frDate(a['date_of_birth'])} (${_age(a['date_of_birth'])})' : null),
                      InfoRow(tr('Poids'), a['weight_kg'] != null ? '${a['weight_kg']} kg' : null),
                      InfoRow(tr('Robe'), a['color_markings']),
                      InfoRow(tr('N° de puce'), a['microchip_number']),
                      InfoRow(tr('Allergies'), a['allergies']),
                      InfoRow(tr('Propriétaire'), [a['owner_name'], a['owner_phone']].where((s) => s != null && '$s'.isNotEmpty).join(' — ')),
                    ]),
                  ]),
                  if (auth.can('clinicalCare')) ...[
                    SizedBox(
                      width: double.infinity,
                      child: FilledButton.icon(
                        icon: const Icon(Icons.medical_services_outlined), label: Text(tr('Nouvelle consultation')),
                        onPressed: () => _open(EncounterFormScreen(animal: a)),
                      ),
                    ),
                    const SizedBox(height: 8),
                  ],
                  Row(children: [
                    if (auth.can('clinicalCare'))
                      Expanded(child: OutlinedButton.icon(
                        icon: const Icon(Icons.vaccines), label: Text(tr('Vaccination')),
                        onPressed: () => _open(VaccinationFormScreen(animal: a)),
                      )),
                    if (auth.can('clinicalCare') && auth.can('frontDesk')) const SizedBox(width: 8),
                    if (auth.can('frontDesk'))
                      Expanded(child: OutlinedButton.icon(
                        icon: const Icon(Icons.event), label: Text(tr('Rendez-vous')),
                        onPressed: () => _open(AppointmentFormScreen(animal: a, party: owner)),
                      )),
                  ]),
                  if (auth.can('clinicalCare'))
                    Padding(
                      padding: const EdgeInsets.only(top: 8),
                      child: Wrap(spacing: 8, runSpacing: 4, children: [
                        OutlinedButton.icon(icon: const Icon(Icons.science_outlined, size: 18), label: Text(tr('Analyse')),
                            onPressed: () => _open(LabRequestFormScreen(animal: a))),
                        OutlinedButton.icon(icon: const Icon(Icons.local_hospital_outlined, size: 18), label: Text(tr('Hospitaliser')),
                            onPressed: () => _open(HospitalizationFormScreen(animal: a))),
                        OutlinedButton.icon(icon: const Icon(Icons.content_cut, size: 18), label: Text(tr('Chirurgie')),
                            onPressed: () => _open(SurgeryFormScreen(animal: a))),
                      ]),
                    ),
                  _title(tr('Vaccinations ({n})', {'n': _vaccinations.length})),
                  if (_vaccinations.isEmpty) Text(tr('Aucune vaccination enregistrée'), style: TextStyle(color: Colors.grey[500])),
                  ..._vaccinations.map((v) {
                    final due = v['next_due_date'] != null ? DateTime.tryParse(v['next_due_date']) : null;
                    final overdue = due != null && due.isBefore(DateTime.now());
                    return ItemCard(
                      icon: Icons.vaccines,
                      color: AppTheme.success,
                      title: v['product_name'] ?? tr('Vaccin'),
                      subtitle: tr('Le {date}', {'date': frDate(v['vaccination_date'])}) + (due != null ? tr(' — rappel {date}', {'date': frDate(v['next_due_date'])}) : ''),
                      trailingWidget: due != null ? StatusBadge(label: overdue ? tr('Rappel dépassé') : tr('À jour'), color: overdue ? AppTheme.danger : AppTheme.success) : null,
                      // Tap: the vaccination certificate, to print or send to the owner
                      onTap: () => sharePdf(context, '/v1/clinic/exports/vaccinations/${v['id']}/certificate', 'certificat-vaccination-${v['id']}.pdf'),
                    );
                  }),
                  _title(tr('Rendez-vous ({n})', {'n': _appointments.length})),
                  if (_appointments.isEmpty) Text(tr('Aucun rendez-vous'), style: TextStyle(color: Colors.grey[500])),
                  ..._appointments.map((ap) => ItemCard(
                        icon: Icons.event,
                        color: appointmentStatusColor(ap['status']),
                        title: frDate(ap['scheduled_date']) + (ap['start_time'] != null ? tr(' à {time}', {'time': '${ap['start_time']}'.substring(0, 5)}) : ''),
                        subtitle: [ap['reason'], ap['vet_name']].where((s) => s != null && '$s'.trim().isNotEmpty).join(' — '),
                        trailingWidget: StatusBadge(label: appointmentStatusLabel(ap['status']), color: appointmentStatusColor(ap['status'])),
                      )),
                  const SizedBox(height: 24),
                ]),
              ),
      ),
    );
  }
}
