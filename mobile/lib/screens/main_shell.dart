import 'package:flutter/material.dart';
import '../config/theme.dart';
import '../config/app_groups.dart';
import '../widgets/app_logo.dart';
import 'dashboard/home_screen.dart';
import 'clinic/appointments_screen.dart';
import 'clinic/animals_screen.dart';
import 'clinic/reminders_screen.dart';
import 'clinic/encounters_screen.dart';
import 'clinic/party_form_screen.dart';
import 'clinic/party_detail_screen.dart';
import 'clinic/animal_form_screen.dart';
import 'clinic/appointment_form_screen.dart';
import 'clinic/vaccination_form_screen.dart';
import 'pharmacy/stock_screen.dart';
import 'notifications/notifications_screen.dart';

/// Bottom navigation (Accueil, Agenda, Rappels, Stock, Patients); every other page is an app icon on the home tab
/// or in the Applications page, as on the web app.
class MainShell extends StatefulWidget {
  const MainShell({super.key});

  @override
  State<MainShell> createState() => _MainShellState();
}

class _MainShellState extends State<MainShell> {
  int _currentIndex = 0;

  // null: the tab draws its own header (home hero, stock screen's own Scaffold)
  static const _titles = [null, 'Agenda', 'Rappels', null, 'Patients'];

  late final List<Widget> _screens = [
    HomeScreen(onOpenTab: (i) => setState(() => _currentIndex = i)),
    const AppointmentsScreen(),
    const RemindersScreen(),
    const StockScreen(),
    const AnimalsScreen(),
  ];

  @override
  Widget build(BuildContext context) {
    final title = _titles[_currentIndex];
    return Scaffold(
      appBar: title == null ? null : AppBar(
        title: Text(title),
        actions: [
          IconButton(
            tooltip: 'Applications',
            icon: const Icon(Icons.apps_rounded),
            onPressed: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const ApplicationsScreen())),
          ),
          IconButton(
            icon: const Icon(Icons.notifications_outlined),
            onPressed: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const NotificationsScreen())),
          ),
          const SizedBox(width: 4),
        ],
      ),
      body: IndexedStack(index: _currentIndex, children: _screens),
      bottomNavigationBar: DecoratedBox(
        decoration: BoxDecoration(
          boxShadow: [BoxShadow(color: Colors.black.withValues(alpha: 0.06), blurRadius: 12, offset: const Offset(0, -2))],
        ),
        child: NavigationBar(
          selectedIndex: _currentIndex,
          onDestinationSelected: (i) => setState(() => _currentIndex = i),
          destinations: const [
            NavigationDestination(icon: Icon(Icons.home_outlined), selectedIcon: Icon(Icons.home_rounded), label: 'Accueil'),
            NavigationDestination(icon: Icon(Icons.calendar_today_outlined), selectedIcon: Icon(Icons.calendar_today_rounded), label: 'Agenda'),
            NavigationDestination(icon: Icon(Icons.notifications_none_rounded), selectedIcon: Icon(Icons.notifications_active_rounded), label: 'Rappels'),
            NavigationDestination(icon: Icon(Icons.inventory_2_outlined), selectedIcon: Icon(Icons.inventory_2_rounded), label: 'Stock'),
            NavigationDestination(icon: Icon(Icons.pets_outlined), selectedIcon: Icon(Icons.pets_rounded), label: 'Patients'),
          ],
        ),
      ),
      floatingActionButton: _currentIndex == 0
          ? FloatingActionButton(
              onPressed: () => _quickActions(context),
              tooltip: 'Nouveau',
              child: const Icon(Icons.add_rounded),
            )
          : null,
    );
  }

  void _quickActions(BuildContext context) {
    Future<void> open(BuildContext sheet, Widget screen) async {
      Navigator.pop(sheet);
      final saved = await Navigator.push(context, MaterialPageRoute(builder: (_) => screen));
      // A new client opens straight on its file, to add an animal right away
      if (saved is Map && saved['id'] != null && screen is PartyFormScreen && context.mounted) {
        Navigator.push(context, MaterialPageRoute(builder: (_) => PartyDetailScreen(partyId: saved['id'])));
      }
    }

    showModalBottomSheet(
      context: context,
      useSafeArea: true,
      builder: (sheet) => Column(mainAxisSize: MainAxisSize.min, children: [
        const Padding(
          padding: EdgeInsets.all(16),
          child: Align(alignment: Alignment.centerLeft, child: Text('Nouveau', style: TextStyle(fontSize: 17, fontWeight: FontWeight.w700))),
        ),
        ListTile(leading: const Icon(Icons.event, color: AppTheme.primary), title: const Text('Rendez-vous'),
            onTap: () => open(sheet, const AppointmentFormScreen())),
        ListTile(leading: const Icon(Icons.person_add_alt_1_outlined, color: AppTheme.primary), title: const Text('Client'),
            onTap: () => open(sheet, const PartyFormScreen())),
        ListTile(leading: const Icon(Icons.pets, color: AppTheme.primary), title: const Text('Animal'),
            onTap: () => open(sheet, const AnimalFormScreen())),
        ListTile(leading: const Icon(Icons.vaccines, color: AppTheme.success), title: const Text('Vaccination'),
            onTap: () => open(sheet, const VaccinationFormScreen())),
        ListTile(leading: const Icon(Icons.medical_services_outlined, color: AppTheme.primary), title: const Text('Consultations'),
            onTap: () { Navigator.pop(sheet); Navigator.push(context, MaterialPageRoute(builder: (_) => const EncountersScreen())); }),
        const SizedBox(height: 8),
      ]),
    );
  }
}

/// Every page as an app icon, one block per feature (the web app's /home)
class ApplicationsScreen extends StatelessWidget {
  const ApplicationsScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const AppLogo(size: 30, light: true)),
      body: ListView(padding: const EdgeInsets.all(16), children: const [AppGroupsGrid()]),
    );
  }
}
