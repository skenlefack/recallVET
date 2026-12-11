import 'package:flutter/material.dart';
import '../../config/theme.dart';
import '../../l10n/i18n.dart';
import '../../services/api_service.dart';
import '../../services/offline_store.dart';
import '../../services/refresh_bus.dart';
import '../../widgets/app_header.dart';
import '../../widgets/form_widgets.dart';

/// What was recorded without network and is waiting to be sent; send now, or drop an entry
/// the server refuses.
class PendingScreen extends StatefulWidget {
  const PendingScreen({super.key});

  @override
  State<PendingScreen> createState() => _PendingScreenState();
}

class _PendingScreenState extends State<PendingScreen> {
  final _api = ApiService();
  List<PendingWrite>? _items;
  bool _sending = false;

  @override
  void initState() { super.initState(); _load(); }

  Future<void> _load() async {
    List<PendingWrite> items;
    try { items = await ApiService.offline.pending(); } catch (_) { items = []; }
    if (mounted) setState(() => _items = items);
  }

  Future<void> _send() async {
    setState(() => _sending = true);
    final before = _items?.length ?? 0;
    final sent = await _api.syncPending(includeFailed: true);
    await _load();
    if (!mounted) return;
    setState(() => _sending = false);
    if (sent > 0) RefreshBus.notify();
    final left = _items?.length ?? 0;
    if (sent == 0 && before > 0 && ApiService.isOffline.value) {
      showSnack(context, tr('Toujours pas de réseau'), error: true);
    } else {
      showSnack(context, left == 0 ? tr('Tout a été envoyé') : tr('{sent} envoyé(s), {left} en attente', {'sent': sent, 'left': left}), error: left > 0);
    }
  }

  Future<void> _drop(PendingWrite w) async {
    final ok = await showDialog<bool>(context: context, builder: (d) => AlertDialog(
      title: Text(tr('Supprimer « {label} » ?', {'label': w.label})),
      content: Text(tr('Cet enregistrement fait hors ligne ne sera jamais envoyé.')),
      actions: [
        TextButton(onPressed: () => Navigator.pop(d, false), child: Text(tr('Non'))),
        TextButton(onPressed: () => Navigator.pop(d, true), child: Text(tr('Supprimer'))),
      ],
    ));
    if (ok != true) return;
    try { await ApiService.offline.remove(w.id); } catch (_) {}
    await _api.refreshPending();
    _load();
  }

  String _when(DateTime d) => '${frDate(isoDate(d))} ${d.hour.toString().padLeft(2, '0')}:${d.minute.toString().padLeft(2, '0')}';

  @override
  Widget build(BuildContext context) {
    final items = _items;
    return Scaffold(
      appBar: AppHeader(title: tr("En attente d'envoi")),
      body: items == null
          ? const Center(child: CircularProgressIndicator())
          : ListView(padding: const EdgeInsets.all(12), children: [
              ValueListenableBuilder<bool>(
                valueListenable: ApiService.isOffline,
                builder: (_, offline, _) => Card(
                  color: offline ? Colors.orange.shade50 : AppTheme.accentVeryLight,
                  child: ListTile(
                    leading: Icon(offline ? Icons.cloud_off : Icons.cloud_done_outlined, color: offline ? AppTheme.warning : AppTheme.success),
                    title: Text(offline ? tr('Pas de réseau') : tr('Connecté')),
                    subtitle: Text(tr('Ce qui est saisi sans réseau est gardé sur le téléphone et envoyé automatiquement au retour de la connexion.')),
                  ),
                ),
              ),
              if (items.isEmpty)
                Padding(
                  padding: const EdgeInsets.symmetric(vertical: 40),
                  child: Column(children: [
                    Icon(Icons.cloud_done_outlined, size: 64, color: Colors.grey[300]),
                    const SizedBox(height: 12),
                    Text(tr('Rien en attente'), style: TextStyle(color: Colors.grey[500], fontSize: 16)),
                  ]),
                ),
              ...items.map((w) => Card(
                    child: ListTile(
                      leading: Icon(w.lastError != null ? Icons.error_outline : Icons.schedule,
                          color: w.lastError != null ? AppTheme.danger : AppTheme.warning),
                      title: Text('${w.label} — ${w.method == 'PUT' ? tr('modification') : tr('création')}'),
                      subtitle: Text([
                        tr('Saisi le {date}', {'date': _when(w.createdAt)}),
                        if (w.lastError != null) tr('Refusé : {error}', {'error': w.lastError}),
                      ].join('\n')),
                      isThreeLine: w.lastError != null,
                      trailing: IconButton(icon: const Icon(Icons.delete_outline), tooltip: tr('Supprimer'), onPressed: () => _drop(w)),
                    ),
                  )),
              if (items.isNotEmpty) ...[
                const SizedBox(height: 12),
                SubmitButton(label: tr('Envoyer maintenant'), icon: Icons.cloud_upload_outlined, busy: _sending, onPressed: _send),
              ],
            ]),
    );
  }
}
