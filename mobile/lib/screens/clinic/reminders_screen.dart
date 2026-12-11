import 'package:flutter/material.dart';
import '../../services/api_service.dart';
import '../../services/refresh_bus.dart';
import '../../config/theme.dart';
import '../../widgets/form_widgets.dart';
import 'animal_detail_screen.dart';
import '../../l10n/i18n.dart';

// i18n-keys
const reminderStatusLabels = {
  'pending': 'En attente',
  'sent': 'Envoyé',
  'failed': 'Échec',
  'skipped': 'Ignoré',
  'confirmed': 'Confirmé',
};

Color reminderStatusColor(String? s) => switch (s) {
      'sent' => AppTheme.primary,
      'confirmed' => AppTheme.success,
      'failed' => AppTheme.danger,
      'skipped' => Colors.grey,
      _ => AppTheme.warning,
    };

// i18n-keys
const _channelLabels = {'email': 'E-mail', 'whatsapp': 'WhatsApp', 'sms': 'SMS', 'push': 'Push'};

IconData _channelIcon(String? c) => switch (c) {
      'email' => Icons.email_outlined,
      'whatsapp' => Icons.chat_outlined,
      'sms' => Icons.sms_outlined,
      _ => Icons.notifications_none,
    };

/// Rappels tab: vaccines due (to send now) and the history of reminders sent by e-mail, WhatsApp or SMS.
class RemindersScreen extends StatefulWidget {
  const RemindersScreen({super.key});

  @override
  State<RemindersScreen> createState() => _RemindersScreenState();
}

class _RemindersScreenState extends State<RemindersScreen> {
  final ApiService _api = ApiService();
  String _tab = 'upcoming';
  List<dynamic> _upcoming = [];
  List<dynamic> _history = [];
  Map<String, dynamic>? _stats;
  final Set<int> _sending = {};
  bool _loading = true;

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
    final results = await Future.wait([
      _api.get('/v1/reminders/upcoming?days=30'),
      _api.get('/v1/reminders?limit=50'),
      _api.get('/v1/reminders/stats'),
    ]);
    if (!mounted) return;
    setState(() {
      _upcoming = results[0]['success'] == true ? (results[0]['data'] ?? []) : [];
      _history = results[1]['success'] == true ? (results[1]['data'] ?? []) : [];
      _stats = results[2]['success'] == true ? results[2]['data'] : null;
      _loading = false;
    });
  }

  Future<void> _send(Map<String, dynamic> v) async {
    setState(() => _sending.add(v['id']));
    final res = await _api.post('/v1/reminders/vaccinations/${v['id']}/send', {});
    if (!mounted) return;
    setState(() => _sending.remove(v['id']));
    showSnack(context, apiError(res), error: res['success'] != true);
    if (res['success'] == true) _load();
  }

  @override
  Widget build(BuildContext context) {
    return Column(children: [
      Padding(
        padding: const EdgeInsets.fromLTRB(12, 12, 12, 4),
        child: SizedBox(
          width: double.infinity,
          child: SegmentedButton<String>(
            segments: [
              ButtonSegment(value: 'upcoming', label: Text(tr('À envoyer · {n}', {'n': _upcoming.length}))),
              ButtonSegment(value: 'history', label: Text(tr('Historique'))),
            ],
            selected: {_tab},
            showSelectedIcon: false,
            onSelectionChanged: (s) => setState(() => _tab = s.first),
          ),
        ),
      ),
      Expanded(
        child: _loading
            ? const Center(child: CircularProgressIndicator())
            : RefreshIndicator(
                onRefresh: _load, color: AppTheme.primary,
                child: ListView(
                  padding: const EdgeInsets.fromLTRB(12, 8, 12, 24),
                  physics: const AlwaysScrollableScrollPhysics(),
                  children: [
                    if (_stats != null) _channelsCard(),
                    if (_tab == 'upcoming') ..._upcomingList() else ..._historyList(),
                  ],
                ),
              ),
      ),
    ]);
  }

  /// Which channels can send, in the order they are tried (e-mail first)
  Widget _channelsCard() {
    final channels = (_stats!['channels'] as Map?) ?? const {};
    final last30 = (_stats!['last_30_days'] as Map?) ?? const {};
    final sent = (last30['sent'] ?? 0) + (last30['confirmed'] ?? 0);
    return Container(
      margin: const EdgeInsets.only(bottom: 12),
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(gradient: AppTheme.gradient, borderRadius: BorderRadius.circular(18)),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(tr('ENVOI AUTOMATIQUE'), style: TextStyle(color: Colors.white.withValues(alpha: 0.75), fontSize: 11, fontWeight: FontWeight.w700, letterSpacing: 1)),
        const SizedBox(height: 6),
        Text(tr('{sent} rappel(s) envoyé(s) ces 30 derniers jours, {confirmed} confirmé(s)', {'sent': sent, 'confirmed': last30['confirmed'] ?? 0}),
            style: const TextStyle(color: Colors.white, fontSize: 14, fontWeight: FontWeight.w600)),
        const SizedBox(height: 10),
        Wrap(spacing: 6, runSpacing: 6, children: ['email', 'whatsapp', 'sms'].map((c) {
          final on = channels[c] == true;
          return Container(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
            decoration: BoxDecoration(
              color: on ? Colors.white : Colors.white.withValues(alpha: 0.12),
              borderRadius: BorderRadius.circular(20),
            ),
            child: Row(mainAxisSize: MainAxisSize.min, children: [
              Icon(on ? Icons.check_circle : Icons.remove_circle_outline, size: 14, color: on ? AppTheme.primary : Colors.white70),
              const SizedBox(width: 4),
              Text(tr(_channelLabels[c]!), style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: on ? AppTheme.primaryDark : Colors.white70)),
            ]),
          );
        }).toList()),
      ]),
    );
  }

  List<Widget> _upcomingList() {
    if (_upcoming.isEmpty) return [_empty(Icons.event_available, tr('Aucun vaccin à rappeler dans les 30 jours'))];
    final today = isoDate(DateTime.now());
    final overdue = _upcoming.where((v) => '${v['next_due_date']}'.substring(0, 10).compareTo(today) < 0).toList();
    final soon = _upcoming.where((v) => !overdue.contains(v)).toList();
    return [
      if (overdue.isNotEmpty) ...[_section(tr('EN RETARD · {n}', {'n': overdue.length}), AppTheme.danger), ...overdue.map((v) => _vaccineTile(v, true))],
      if (soon.isNotEmpty) ...[_section(tr('À VENIR · {n}', {'n': soon.length}), AppTheme.primary), ...soon.map((v) => _vaccineTile(v, false))],
    ];
  }

  Widget _vaccineTile(Map<String, dynamic> v, bool overdue) {
    final noEmail = '${v['email'] ?? ''}'.trim().isEmpty;
    final bounced = !noEmail && v['email_bounced_at'] != null;
    final confirmed = (int.tryParse('${v['confirmed'] ?? 0}') ?? 0) > 0;
    final sending = _sending.contains(v['id']);
    final owner = '${v['owner_name'] ?? ''}';
    return Container(
      margin: const EdgeInsets.only(bottom: 8),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(14), border: Border.all(color: Colors.grey.shade100)),
      child: Row(children: [
        InkWell(
          onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => AnimalDetailScreen(animalId: v['animal_id']))),
          child: CircleAvatar(
            radius: 21,
            backgroundColor: (overdue ? AppTheme.danger : AppTheme.primary).withValues(alpha: 0.1),
            child: Text(owner.isNotEmpty ? owner[0].toUpperCase() : '?',
                style: TextStyle(fontWeight: FontWeight.w700, color: overdue ? AppTheme.danger : AppTheme.primary)),
          ),
        ),
        const SizedBox(width: 12),
        Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text('${v['animal_name'] ?? ''} · ${v['product_name'] ?? ''}',
              style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 14), maxLines: 1, overflow: TextOverflow.ellipsis),
          const SizedBox(height: 2),
          Text('$owner · ${overdue ? tr('dû le {date}', {'date': frDate(v['next_due_date'])}) : tr('prévu le {date}', {'date': frDate(v['next_due_date'])})}',
              style: TextStyle(color: Colors.grey[600], fontSize: 12), maxLines: 1, overflow: TextOverflow.ellipsis),
          if (noEmail || bounced)
            Padding(
              padding: const EdgeInsets.only(top: 3),
              child: Text(noEmail ? tr("Pas d'e-mail : WhatsApp ou SMS seulement") : tr('E-mail non distribué : à corriger'),
                  style: TextStyle(fontSize: 11, color: noEmail ? AppTheme.warning : AppTheme.danger, fontWeight: FontWeight.w600)),
            )
          else if (v['last_reminder_at'] != null)
            Padding(
              padding: const EdgeInsets.only(top: 3),
              child: Text(confirmed ? tr('Confirmé par le client') : tr('Dernier rappel le {date}', {'date': frDate(v['last_reminder_at'])}),
                  style: TextStyle(fontSize: 11, color: confirmed ? AppTheme.success : Colors.grey[500])),
            ),
        ])),
        const SizedBox(width: 8),
        sending
            ? const SizedBox(width: 24, height: 24, child: CircularProgressIndicator(strokeWidth: 2))
            : IconButton.filledTonal(
                tooltip: tr('Envoyer le rappel'),
                icon: const Icon(Icons.send_rounded, size: 18),
                onPressed: () => _send(v),
              ),
      ]),
    );
  }

  List<Widget> _historyList() {
    if (_history.isEmpty) return [_empty(Icons.history, tr('Aucun rappel envoyé'))];
    return _history.map((r) {
      final status = r['status'] as String?;
      final color = reminderStatusColor(status);
      final when = r['sent_at'] ?? r['created_at'];
      return Container(
        margin: const EdgeInsets.only(bottom: 8),
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(14), border: Border.all(color: Colors.grey.shade100)),
        child: Row(children: [
          Container(
            width: 40, height: 40,
            decoration: BoxDecoration(color: color.withValues(alpha: 0.1), borderRadius: BorderRadius.circular(12)),
            child: Icon(_channelIcon(r['channel']), color: color, size: 20),
          ),
          const SizedBox(width: 12),
          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text('${r['animal_name'] ?? '-'} · ${r['reminder_type'] == 'appointment' ? tr('Rendez-vous') : tr('Vaccin')}',
                style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 14), maxLines: 1, overflow: TextOverflow.ellipsis),
            const SizedBox(height: 2),
            Text('${r['owner_name'] ?? ''} · ${_channelLabels[r['channel']] != null ? tr(_channelLabels[r['channel']]!) : r['channel'] ?? ''} · ${frDate(when)}',
                style: TextStyle(color: Colors.grey[600], fontSize: 12), maxLines: 1, overflow: TextOverflow.ellipsis),
            if (status == 'failed' && r['error'] != null)
              Text('${r['error']}', style: const TextStyle(fontSize: 11, color: AppTheme.danger), maxLines: 2, overflow: TextOverflow.ellipsis),
            if (r['reply_text'] != null)
              Text(tr('Réponse : « {text} »', {'text': r['reply_text']}), style: TextStyle(fontSize: 11, color: Colors.grey[700], fontStyle: FontStyle.italic),
                  maxLines: 2, overflow: TextOverflow.ellipsis),
          ])),
          const SizedBox(width: 8),
          Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
            Text(reminderStatusLabels[status] != null ? tr(reminderStatusLabels[status]!) : status ?? '', style: TextStyle(fontSize: 11, color: color, fontWeight: FontWeight.w700)),
            if (r['read_at'] != null)
              Text(tr('Lu'), style: TextStyle(fontSize: 10, color: Colors.grey[500]))
            else if (r['delivered_at'] != null)
              Text(tr('Distribué'), style: TextStyle(fontSize: 10, color: Colors.grey[500])),
          ]),
        ]),
      );
    }).toList();
  }

  Widget _section(String title, Color color) => Padding(
        padding: const EdgeInsets.fromLTRB(4, 8, 4, 8),
        child: Text(title, style: TextStyle(fontSize: 11, fontWeight: FontWeight.w800, letterSpacing: 1, color: color)),
      );

  Widget _empty(IconData icon, String text) => Padding(
        padding: const EdgeInsets.only(top: 60),
        child: Column(children: [
          Icon(icon, size: 60, color: Colors.grey[300]),
          const SizedBox(height: 12),
          Text(text, style: TextStyle(color: Colors.grey[500], fontSize: 15), textAlign: TextAlign.center),
        ]),
      );
}
