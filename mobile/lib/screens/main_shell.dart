import 'package:flutter/material.dart';
import '../l10n/i18n.dart';
import '../providers/auth_provider.dart';
import 'package:provider/provider.dart';
import '../config/theme.dart';
import '../widgets/app_header.dart';
import 'dashboard/home_screen.dart';
import 'clinic/appointments_screen.dart';
import 'clinic/animals_screen.dart';
import 'clinic/reminders_screen.dart';
import 'clinic/encounter_form_screen.dart';
import 'clinic/invoice_form_screen.dart';
import 'clinic/party_form_screen.dart';
import 'clinic/party_detail_screen.dart';
import 'clinic/animal_form_screen.dart';
import 'clinic/appointment_form_screen.dart';
import 'clinic/vaccination_form_screen.dart';
import 'clinic/lab_requests_screen.dart';
import 'clinic/hospitalizations_screen.dart';
import 'clinic/surgeries_screen.dart';
import 'pharmacy/stock_screen.dart';
import '../services/offline_sync.dart';

/// Bottom navigation (Accueil, Agenda, Rappels, Stock, Patients); every other page is an app icon on the home tab
/// or in the Applications page (header), as on the web app.
class MainShell extends StatefulWidget {
  const MainShell({super.key});

  @override
  State<MainShell> createState() => _MainShellState();
}

class _MainShellState extends State<MainShell> {
  int _currentIndex = 0;
  final _offlineSync = OfflineSync();

  @override
  void initState() { super.initState(); _offlineSync.start(); }

  @override
  void dispose() { _offlineSync.stop(); super.dispose(); }

  // Title line of each tab's header (the stock screen has its own Scaffold)
  // i18n-keys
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
      // Stock draws its own header; the home tab has no title line
      appBar: _currentIndex == 3 ? null : AppHeader(title: title == null ? null : tr(title), showBack: false),
      body: IndexedStack(index: _currentIndex, children: _screens),
      bottomNavigationBar: DecoratedBox(
        decoration: BoxDecoration(
          boxShadow: [BoxShadow(color: Colors.black.withValues(alpha: 0.06), blurRadius: 12, offset: const Offset(0, -2))],
        ),
        child: NavigationBar(
          selectedIndex: _currentIndex,
          onDestinationSelected: (i) => setState(() => _currentIndex = i),
          destinations: [
            NavigationDestination(icon: Icon(Icons.home_outlined), selectedIcon: Icon(Icons.home_rounded), label: tr('Accueil')),
            NavigationDestination(icon: Icon(Icons.calendar_today_outlined), selectedIcon: Icon(Icons.calendar_today_rounded), label: tr('Agenda')),
            NavigationDestination(icon: Icon(Icons.notifications_none_rounded), selectedIcon: Icon(Icons.notifications_active_rounded), label: tr('Rappels')),
            NavigationDestination(icon: Icon(Icons.inventory_2_outlined), selectedIcon: Icon(Icons.inventory_2_rounded), label: tr('Stock')),
            NavigationDestination(icon: Icon(Icons.pets_outlined), selectedIcon: Icon(Icons.pets_rounded), label: tr('Patients')),
          ],
        ),
      ),
      floatingActionButton: _currentIndex == 0
          ? FloatingActionButton(
              onPressed: () => _quickActions(context),
              tooltip: tr('Nouveau'),
              child: const Icon(Icons.add_rounded),
            )
          : null,
    );
  }

  void _quickActions(BuildContext context) {
    final auth = context.read<AuthProvider>();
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
      isScrollControlled: true,
      builder: (sheet) => SingleChildScrollView(child: Column(mainAxisSize: MainAxisSize.min, children: [
        Padding(
          padding: const EdgeInsets.all(16),
          child: Align(alignment: Alignment.centerLeft, child: Text(tr('Nouveau'), style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w700))),
        ),
        if (auth.can('frontDesk')) ...[
          ListTile(leading: const Icon(Icons.event, color: AppTheme.primary), title: Text(tr('Rendez-vous')),
              onTap: () => open(sheet, const AppointmentFormScreen())),
          ListTile(leading: const Icon(Icons.person_add_alt_1_outlined, color: AppTheme.primary), title: Text(tr('Client')),
              onTap: () => open(sheet, const PartyFormScreen())),
          ListTile(leading: const Icon(Icons.pets, color: AppTheme.primary), title: Text(tr('Animal')),
              onTap: () => open(sheet, const AnimalFormScreen())),
        ],
        if (auth.can('clinicalCare')) ...[
          ListTile(leading: const Icon(Icons.vaccines, color: AppTheme.success), title: Text(tr('Vaccination')),
              onTap: () => open(sheet, const VaccinationFormScreen())),
          ListTile(leading: const Icon(Icons.medical_services_outlined, color: AppTheme.primary), title: Text(tr('Consultation')),
              onTap: () => open(sheet, const EncounterFormScreen())),
          ListTile(leading: const Icon(Icons.science_outlined, color: AppTheme.accent), title: Text(tr('Analyse de laboratoire')),
              onTap: () => open(sheet, const LabRequestFormScreen())),
          ListTile(leading: const Icon(Icons.local_hospital_outlined, color: AppTheme.danger), title: Text(tr('Hospitalisation')),
              onTap: () => open(sheet, const HospitalizationFormScreen())),
          ListTile(leading: const Icon(Icons.content_cut, color: AppTheme.primaryDark), title: Text(tr('Chirurgie')),
              onTap: () => open(sheet, const SurgeryFormScreen())),
        ],
        if (auth.can('billing'))
          ListTile(leading: const Icon(Icons.receipt_long_outlined, color: AppTheme.warning), title: Text(tr('Facture')),
              onTap: () => open(sheet, const InvoiceFormScreen())),
        const SizedBox(height: 8),
      ])),
    );
  }
}
