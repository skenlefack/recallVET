import 'package:flutter/material.dart';
import '../../services/api_service.dart';
import '../../services/refresh_bus.dart';
import '../../config/theme.dart';
import '../../widgets/form_widgets.dart';
import 'animal_detail_screen.dart';

Color appointmentStatusColor(String? s) => switch (s) {
      'completed' => AppTheme.success,
      'cancelled' => AppTheme.danger,
      'no_show' => Colors.grey,
      'checked_in' || 'in_progress' => AppTheme.warning,
      _ => AppTheme.primary,
    };

String appointmentStatusLabel(String? s) => switch (s) {
      'scheduled' => 'Programmé',
      'confirmed' => 'Confirmé',
      'checked_in' => 'Arrivé',
      'in_progress' => 'En cours',
      'completed' => 'Terminé',
      'cancelled' => 'Annulé',
      'no_show' => 'Absent',
      _ => s ?? '',
    };

/// Agenda tab: upcoming appointments (default), today, or past ones, with quick status actions.
class AppointmentsScreen extends StatefulWidget {
  const AppointmentsScreen({super.key});

  @override
  State<AppointmentsScreen> createState() => _AppointmentsScreenState();
}

class _AppointmentsScreenState extends State<AppointmentsScreen> {
  final ApiService _api = ApiService();
  List<dynamic> _appointments = [];
  bool _loading = true;
  String _period = 'upcoming';

  @override
  void initState() {
    super.initState();
    _load();
    RefreshBus.version.addListener(_load);
  }

  @override
  void dispose() { RefreshBus.version.removeListener(_load); super.dispose(); }

  Future<void> _load() async {
    setState(() => _loading = true);
    final today = isoDate(DateTime.now());
    final query = switch (_period) {
      'today' => 'date=$today&order=asc',
      'past' => 'date_to=$today',
      _ => 'date_from=$today&status=scheduled,confirmed,checked_in,in_progress&order=asc',
    };
    final res = await _api.get('/v1/clinic/appointments?limit=50&$query');
    if (!mounted) return;
    setState(() {
      _appointments = res['success'] == true ? (res['data'] ?? []) : [];
      _loading = false;
    });
  }

  Future<void> _action(Map<String, dynamic> apt, String action, String done) async {
    final res = await _api.post('/v1/clinic/appointments/${apt['id']}/$action', {});
    if (!mounted) return;
    if (res['success'] == true) { showSnack(context, done); _load(); }
    else { showSnack(context, apiError(res), error: true); }
  }

  Future<void> _openActions(Map<String, dynamic> apt) async {
    final status = apt['status'] as String?;
    final active = !['completed', 'cancelled', 'no_show'].contains(status);
    await showModalBottomSheet(
      context: context,
      useSafeArea: true,
      builder: (ctx) => Column(mainAxisSize: MainAxisSize.min, children: [
        ListTile(
          title: Text(apt['animal_name'] ?? 'RDV #${apt['id']}', style: const TextStyle(fontWeight: FontWeight.w700)),
          subtitle: Text([apt['owner_name'], apt['reason']].where((s) => s != null && '$s'.trim().isNotEmpty).join(' — ')),
        ),
        const Divider(height: 1),
        if (apt['animal_id'] != null)
          ListTile(leading: const Icon(Icons.pets), title: const Text('Fiche de l\'animal'), onTap: () {
            Navigator.pop(ctx);
            Navigator.push(context, MaterialPageRoute(builder: (_) => AnimalDetailScreen(animalId: apt['animal_id'])));
          }),
        if (status == 'scheduled' || status == 'confirmed')
          ListTile(leading: const Icon(Icons.how_to_reg, color: AppTheme.success), title: const Text('Patient arrivé'), onTap: () {
            Navigator.pop(ctx);
            _action(apt, 'check-in', 'Arrivée enregistrée');
          }),
        if (active) ...[
          ListTile(leading: const Icon(Icons.person_off_outlined), title: const Text('Absent'), onTap: () {
            Navigator.pop(ctx);
            _action(apt, 'no-show', 'Marqué absent');
          }),
          ListTile(leading: const Icon(Icons.cancel_outlined, color: AppTheme.danger), title: const Text('Annuler le rendez-vous'), onTap: () async {
            Navigator.pop(ctx);
            final ok = await showDialog<bool>(context: context, builder: (d) => AlertDialog(
              title: const Text('Annuler le rendez-vous ?'),
              actions: [
                TextButton(onPressed: () => Navigator.pop(d, false), child: const Text('Non')),
                TextButton(onPressed: () => Navigator.pop(d, true), child: const Text('Oui, annuler')),
              ],
            ));
            if (ok == true) _action(apt, 'cancel', 'Rendez-vous annulé');
          }),
        ],
        const SizedBox(height: 8),
      ]),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Column(children: [
      Padding(
        padding: const EdgeInsets.fromLTRB(12, 12, 12, 4),
        child: SegmentedButton<String>(
          segments: const [
            ButtonSegment(value: 'upcoming', label: Text('À venir')),
            ButtonSegment(value: 'today', label: Text('Aujourd\'hui')),
            ButtonSegment(value: 'past', label: Text('Historique')),
          ],
          selected: {_period},
          onSelectionChanged: (s) { setState(() => _period = s.first); _load(); },
        ),
      ),
      Expanded(
        child: _loading
            ? const Center(child: CircularProgressIndicator())
            : RefreshIndicator(
                onRefresh: _load,
                color: AppTheme.primary,
                child: _appointments.isEmpty
                    ? ListView(physics: const AlwaysScrollableScrollPhysics(), children: [
                        const SizedBox(height: 120),
                        Icon(Icons.calendar_today, size: 64, color: Colors.grey[300]),
                        const SizedBox(height: 12),
                        Center(child: Text('Aucun rendez-vous', style: TextStyle(color: Colors.grey[500], fontSize: 16))),
                      ])
                    : ListView.builder(
                        physics: const AlwaysScrollableScrollPhysics(),
                        padding: const EdgeInsets.all(12),
                        itemCount: _appointments.length,
                        itemBuilder: (ctx, i) {
                          final apt = _appointments[i] as Map<String, dynamic>;
                          final color = appointmentStatusColor(apt['status']);
                          final time = apt['start_time'] != null ? ' à ${'${apt['start_time']}'.substring(0, 5)}' : '';
                          return GestureDetector(
                            onTap: () => _openActions(apt),
                            child: Container(
                              margin: const EdgeInsets.only(bottom: 10),
                              padding: const EdgeInsets.all(14),
                              decoration: BoxDecoration(
                                color: Colors.white, borderRadius: BorderRadius.circular(14),
                                border: Border(left: BorderSide(color: color, width: 4)),
                              ),
                              child: Row(children: [
                                Container(
                                  padding: const EdgeInsets.all(10),
                                  decoration: BoxDecoration(color: color.withValues(alpha: 0.1), borderRadius: BorderRadius.circular(12)),
                                  child: Icon(Icons.calendar_today, color: color, size: 20),
                                ),
                                const SizedBox(width: 14),
                                Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                                  Text(apt['animal_name'] ?? apt['owner_name'] ?? 'RDV #${apt['id']}',
                                      style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 14)),
                                  const SizedBox(height: 4),
                                  Text('${frDate(apt['scheduled_date'])}$time${apt['owner_name'] != null ? ' — ${apt['owner_name']}' : ''}',
                                      style: TextStyle(fontSize: 12, color: Colors.grey[600]), maxLines: 1, overflow: TextOverflow.ellipsis),
                                ])),
                                Container(
                                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                                  decoration: BoxDecoration(color: color.withValues(alpha: 0.1), borderRadius: BorderRadius.circular(20)),
                                  child: Text(appointmentStatusLabel(apt['status']), style: TextStyle(fontSize: 11, color: color, fontWeight: FontWeight.w600)),
                                ),
                              ]),
                            ),
                          );
                        },
                      ),
              ),
      ),
    ]);
  }
}
