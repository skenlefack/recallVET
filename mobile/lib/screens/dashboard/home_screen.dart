import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';
import '../../providers/auth_provider.dart';
import '../../services/api_service.dart';
import '../../services/refresh_bus.dart';
import '../../config/theme.dart';
import '../../config/app_groups.dart';
import '../../widgets/form_widgets.dart';
import '../settings/profile_screen.dart';
import '../notifications/notifications_screen.dart';
import '../clinic/appointments_screen.dart';
import '../clinic/animal_detail_screen.dart';

const _weekdays = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];
const _months = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];

/// Home tab: greeting and day's figures, reminders to send, today's appointments, then every page as an app icon
class HomeScreen extends StatefulWidget {
  /// Opens a bottom-navigation tab (1 = Agenda, 2 = Rappels)
  final ValueChanged<int> onOpenTab;
  const HomeScreen({super.key, required this.onOpenTab});

  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  final ApiService _api = ApiService();
  List<dynamic> _today = [];
  List<dynamic> _toRemind = [];
  int _clients = 0;
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _loadAll();
    RefreshBus.version.addListener(_loadAll);
  }

  @override
  void dispose() { RefreshBus.version.removeListener(_loadAll); super.dispose(); }

  Future<void> _loadAll() async {
    final today = isoDate(DateTime.now());
    final results = await Future.wait([
      _api.get('/v1/clinic/appointments?limit=50&date=$today&order=asc'),
      _api.get('/v1/reminders/upcoming?days=7'),
      _api.get('/v1/clinic/parties?limit=1'),
    ]);
    if (!mounted) return;
    setState(() {
      _today = results[0]['success'] == true ? (results[0]['data'] ?? []) : [];
      // Due within a week (or overdue) and no reminder sent yet
      _toRemind = results[1]['success'] == true
          ? (results[1]['data'] as List? ?? []).where((v) => v['last_reminder_at'] == null).toList()
          : [];
      _clients = results[2]['pagination']?['total'] ?? 0;
      _loading = false;
    });
  }

  @override
  Widget build(BuildContext context) {
    final auth = context.watch<AuthProvider>();
    return RefreshIndicator(
      onRefresh: _loadAll,
      color: AppTheme.primary,
      child: ListView(
        padding: EdgeInsets.zero,
        children: [
          // White status bar icons over the green hero (the home tab has no AppBar)
          AnnotatedRegion<SystemUiOverlayStyle>(
            value: SystemUiOverlayStyle.light,
            child: _hero(auth.user, auth.tenants.isNotEmpty ? auth.tenants.first['name'] as String? : null),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 16, 16, 24),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              if (_loading)
                const Padding(padding: EdgeInsets.all(24), child: Center(child: CircularProgressIndicator()))
              else ...[
                _remindersCard(),
                const SizedBox(height: 20),
                _sectionTitle('Rendez-vous du jour', 'Agenda', () => widget.onOpenTab(1)),
                const SizedBox(height: 10),
                _todayList(),
              ],
              const SizedBox(height: 24),
              _sectionTitle('Applications', null, null),
              const SizedBox(height: 10),
              const AppGroupsGrid(),
            ]),
          ),
        ],
      ),
    );
  }

  Widget _hero(Map<String, dynamic>? user, String? clinic) {
    final now = DateTime.now();
    final greeting = now.hour < 18 ? 'Bonjour' : 'Bonsoir';
    final initials = '${user?['first_name']?[0] ?? ''}${user?['last_name']?[0] ?? ''}'.toUpperCase();
    return Container(
      padding: EdgeInsets.fromLTRB(20, MediaQuery.of(context).padding.top + 16, 20, 20),
      decoration: const BoxDecoration(
        gradient: AppTheme.gradient,
        borderRadius: BorderRadius.vertical(bottom: Radius.circular(28)),
      ),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(clinic ?? '${_weekdays[now.weekday - 1]} ${now.day} ${_months[now.month - 1]}',
                style: TextStyle(color: Colors.white.withValues(alpha: 0.8), fontSize: 13), maxLines: 1, overflow: TextOverflow.ellipsis),
            const SizedBox(height: 4),
            Text('$greeting ${user?['first_name'] ?? ''}',
                style: const TextStyle(color: Colors.white, fontSize: 24, fontWeight: FontWeight.w800)),
          ])),
          GestureDetector(
            onTap: _accountMenu,
            child: CircleAvatar(
              radius: 21,
              backgroundColor: Colors.white,
              child: Text(initials, style: const TextStyle(color: AppTheme.primaryDark, fontWeight: FontWeight.w800, fontSize: 14)),
            ),
          ),
        ]),
        const SizedBox(height: 18),
        IntrinsicHeight(child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          _heroStat('${_today.length}', 'Rendez-vous\naujourd\'hui'),
          const SizedBox(width: 10),
          _heroStat('${_toRemind.length}', 'Rappels\nà envoyer'),
          const SizedBox(width: 10),
          _heroStat('$_clients', 'Clients'),
        ])),
      ]),
    );
  }

  void _accountMenu() {
    void open(BuildContext sheet, Widget screen) {
      Navigator.pop(sheet);
      Navigator.push(context, MaterialPageRoute(builder: (_) => screen));
    }

    showModalBottomSheet(
      context: context,
      useSafeArea: true,
      builder: (sheet) => Column(mainAxisSize: MainAxisSize.min, children: [
        const SizedBox(height: 8),
        ListTile(leading: const Icon(Icons.manage_accounts_outlined, color: AppTheme.primary), title: const Text('Mon profil'),
            onTap: () => open(sheet, const ProfileScreen())),
        ListTile(leading: const Icon(Icons.notifications_outlined, color: AppTheme.primary), title: const Text('Notifications'),
            onTap: () => open(sheet, const NotificationsScreen())),
        ListTile(leading: const Icon(Icons.logout, color: AppTheme.danger), title: const Text('Déconnexion', style: TextStyle(color: AppTheme.danger)),
            onTap: () {
              Navigator.pop(sheet);
              context.read<AuthProvider>().logout();
            }),
        const SizedBox(height: 8),
      ]),
    );
  }

  Widget _heroStat(String value, String label) => Expanded(
        child: Container(
          padding: const EdgeInsets.all(12),
          decoration: BoxDecoration(
            color: Colors.white.withValues(alpha: 0.12),
            borderRadius: BorderRadius.circular(14),
            border: Border.all(color: Colors.white.withValues(alpha: 0.15)),
          ),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(_loading ? '–' : value, style: const TextStyle(color: Colors.white, fontSize: 22, fontWeight: FontWeight.w800)),
            const SizedBox(height: 2),
            Text(label, style: TextStyle(color: Colors.white.withValues(alpha: 0.8), fontSize: 11, height: 1.2)),
          ]),
        ),
      );

  Widget _remindersCard() {
    final count = _toRemind.length;
    final products = _toRemind.map((v) => '${v['product_name'] ?? ''}').where((s) => s.isNotEmpty).toSet().take(3).join(', ');
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(18), border: Border.all(color: Colors.grey.shade100)),
      child: Row(children: [
        Container(
          width: 46, height: 46,
          alignment: Alignment.center,
          decoration: BoxDecoration(color: AppTheme.accentVeryLight, borderRadius: BorderRadius.circular(14)),
          child: Text('$count', style: const TextStyle(color: AppTheme.primary, fontSize: 18, fontWeight: FontWeight.w800)),
        ),
        const SizedBox(width: 12),
        Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(count == 0 ? 'Aucun rappel en attente' : 'Rappels à envoyer cette semaine',
              style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
          const SizedBox(height: 2),
          Text(count == 0 ? 'Les vaccins des 7 prochains jours sont déjà rappelés' : products,
              style: TextStyle(color: Colors.grey[600], fontSize: 12), maxLines: 1, overflow: TextOverflow.ellipsis),
        ])),
        const SizedBox(width: 8),
        FilledButton(
          onPressed: () => widget.onOpenTab(2),
          style: FilledButton.styleFrom(shape: const StadiumBorder()),
          child: Text(count == 0 ? 'Voir' : 'Envoyer'),
        ),
      ]),
    );
  }

  Widget _sectionTitle(String title, String? action, VoidCallback? onAction) => Row(children: [
        Expanded(child: Text(title, style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w800))),
        if (action != null)
          TextButton(onPressed: onAction, child: Text(action, style: const TextStyle(fontWeight: FontWeight.w700))),
      ]);

  Widget _todayList() {
    if (_today.isEmpty) {
      return Container(
        width: double.infinity,
        padding: const EdgeInsets.all(20),
        decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(16), border: Border.all(color: Colors.grey.shade100)),
        child: Text('Aucun rendez-vous aujourd\'hui', textAlign: TextAlign.center, style: TextStyle(color: Colors.grey[500])),
      );
    }
    return Column(children: _today.take(6).map((a) {
      final time = '${a['start_time'] ?? ''}';
      final color = appointmentStatusColor(a['status']);
      return GestureDetector(
        onTap: a['animal_id'] == null
            ? null
            : () => Navigator.push(context, MaterialPageRoute(builder: (_) => AnimalDetailScreen(animalId: a['animal_id']))),
        child: Container(
          margin: const EdgeInsets.only(bottom: 8),
          padding: const EdgeInsets.all(12),
          decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(16), border: Border.all(color: Colors.grey.shade100)),
          child: Row(children: [
            SizedBox(
              width: 52,
              child: Text(time.length >= 5 ? time.substring(0, 5) : '--:--',
                  style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 15)),
            ),
            Container(width: 1, height: 34, color: Colors.grey.shade200, margin: const EdgeInsets.only(right: 12)),
            Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(a['animal_name'] ?? 'RDV #${a['id']}', style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 14),
                  maxLines: 1, overflow: TextOverflow.ellipsis),
              Text([a['owner_name'], a['reason']].where((s) => s != null && '$s'.trim().isNotEmpty).join(' · '),
                  style: TextStyle(color: Colors.grey[600], fontSize: 12), maxLines: 1, overflow: TextOverflow.ellipsis),
            ])),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
              decoration: BoxDecoration(color: color.withValues(alpha: 0.1), borderRadius: BorderRadius.circular(20)),
              child: Text(appointmentStatusLabel(a['status']), style: TextStyle(fontSize: 11, color: color, fontWeight: FontWeight.w700)),
            ),
          ]),
        ),
      );
    }).toList());
  }
}
