import 'package:flutter/material.dart';
import '../../providers/auth_provider.dart';
import 'package:provider/provider.dart';
import '../../services/api_service.dart';
import '../../config/theme.dart';
import '../../widgets/form_widgets.dart';
import '../../widgets/api_list_screen.dart';
import 'party_form_screen.dart';
import 'animal_form_screen.dart';
import 'animal_detail_screen.dart';
import 'appointment_form_screen.dart';
import '../../widgets/app_header.dart';
import '../../l10n/i18n.dart';

/// Client file: contact details, animals and shortcuts. Pops with true when something changed.
class PartyDetailScreen extends StatefulWidget {
  final int partyId;
  const PartyDetailScreen({super.key, required this.partyId});

  @override
  State<PartyDetailScreen> createState() => _PartyDetailScreenState();
}

class _PartyDetailScreenState extends State<PartyDetailScreen> {
  final _api = ApiService();
  Map<String, dynamic>? _party;
  String? _error;
  bool _changed = false;

  @override
  void initState() { super.initState(); _load(); }

  Future<void> _load() async {
    final res = await _api.get('/v1/clinic/parties/${widget.partyId}');
    if (!mounted) return;
    setState(() {
      if (res['success'] == true) { _party = res['data']; _error = null; }
      else { _error = apiError(res); }
    });
  }

  Future<void> _open(Widget screen) async {
    final result = await Navigator.push(context, MaterialPageRoute(builder: (_) => screen));
    if (result != null && result != false) { _changed = true; _load(); }
  }

  @override
  Widget build(BuildContext context) {
    final p = _party;
    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) { if (!didPop) Navigator.pop(context, _changed); },
      child: Scaffold(
        appBar: AppHeader(
          title: p?['display_name'] ?? tr('Client'),
          showBack: true,
          actions: [
            if (p != null) IconButton(icon: const Icon(Icons.edit_outlined), tooltip: tr('Modifier'), onPressed: () => _open(PartyFormScreen(party: p))),
          ],
        ),
        body: p == null
            ? Center(child: _error != null ? Text(_error!, style: const TextStyle(color: AppTheme.danger)) : const CircularProgressIndicator())
            : RefreshIndicator(
                onRefresh: _load,
                child: ListView(padding: const EdgeInsets.all(12), children: [
                  FormSection(title: tr('Coordonnées'), children: [
                    Column(children: [
                      InfoRow(tr('Code client'), p['client_code']),
                      InfoRow(tr('Type'), tr(partyTypeLabels[p['party_type']] ?? '${p['party_type'] ?? ''}')),
                      InfoRow(tr('Téléphone'), p['phone_primary']),
                      InfoRow('WhatsApp', p['whatsapp_number']),
                      InfoRow(tr('E-mail'), p['email']),
                      InfoRow(tr('Ville'), p['city']),
                      InfoRow(tr('Notes'), p['notes']),
                    ]),
                  ]),
                  if (context.watch<AuthProvider>().can('frontDesk')) Row(children: [
                    Expanded(child: OutlinedButton.icon(
                      icon: const Icon(Icons.pets), label: Text(tr('Ajouter un animal')),
                      onPressed: () => _open(AnimalFormScreen(owner: p)),
                    )),
                    const SizedBox(width: 8),
                    Expanded(child: OutlinedButton.icon(
                      icon: const Icon(Icons.event), label: Text(tr('Rendez-vous')),
                      onPressed: () => _open(AppointmentFormScreen(party: p)),
                    )),
                  ]),
                  const SizedBox(height: 16),
                  Text(tr('Animaux ({n})', {'n': (p['animals'] as List?)?.length ?? 0}), style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 15)),
                  const SizedBox(height: 8),
                  ...((p['animals'] as List?) ?? []).map((a) => ItemCard(
                        icon: Icons.pets,
                        color: AppTheme.primary,
                        title: a['name'] ?? a['animal_code'] ?? '',
                        subtitle: [a['species_name'], a['breed_name']].where((s) => s != null && '$s'.isNotEmpty).join(' — '),
                        trailing: a['animal_code'],
                        onTap: () => _open(AnimalDetailScreen(animalId: a['id'])),
                      )),
                ]),
              ),
      ),
    );
  }
}
