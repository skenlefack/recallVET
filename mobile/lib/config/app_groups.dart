import 'package:flutter/material.dart';
import '../l10n/i18n.dart';
import '../screens/clinic/appointments_screen.dart';
import '../screens/clinic/animals_screen.dart';
import '../screens/clinic/parties_screen.dart';
import '../screens/clinic/reminders_screen.dart';
import '../screens/clinic/encounters_screen.dart';
import '../screens/clinic/vaccinations_screen.dart';
import '../screens/clinic/lab_requests_screen.dart';
import '../screens/clinic/hospitalizations_screen.dart';
import '../screens/clinic/surgeries_screen.dart';
import '../screens/clinic/prescriptions_screen.dart';
import '../screens/clinic/invoices_screen.dart';
import '../screens/farm/farms_screen.dart';
import '../screens/farm/herds_screen.dart';
import '../screens/farm/visits_screen.dart';
import '../screens/farm/health_events_screen.dart';
import '../screens/pharmacy/products_screen.dart';
import '../screens/pharmacy/suppliers_screen.dart';
import '../screens/pharmacy/stock_screen.dart';
import '../screens/pharmacy/stock_movements_screen.dart';
import '../screens/pharmacy/sales_screen.dart';
import '../screens/settings/profile_screen.dart';
import '../screens/notifications/notifications_screen.dart';
import '../widgets/app_header.dart';

/// One page of the app, shown as an app icon
class AppItem {
  final String label;
  final IconData icon;
  final WidgetBuilder builder;
  const AppItem(this.label, this.icon, this.builder);
}

/// A feature: one block of app icons, in the same colors as the web app's dock (admin/src/layouts/navigation.js)
class AppGroup {
  final String label;
  final String hint;
  final IconData icon;
  final List<Color> colors;
  final List<AppItem> items;
  const AppGroup(this.label, this.hint, this.icon, this.colors, this.items);
}

/// Tab screens have no Scaffold of their own (the shell gives them one): wrap them when they are opened as a page
Widget _page(String title, Widget body) => Scaffold(appBar: AppHeader(title: title), body: body);

// Labels and hints are French keys, translated where they are shown
// i18n-keys
final List<AppGroup> appGroups = [
  AppGroup('Patients', 'Clients et animaux', Icons.pets_rounded, const [Color(0xFF34D399), Color(0xFF059669)], [
    AppItem('Clients', Icons.people_alt_rounded, (_) => const PartiesScreen()),
    AppItem('Animaux', Icons.pets_rounded, (_) => _page(tr('Animaux'), const AnimalsScreen())),
  ]),
  AppGroup('Agenda', 'Rendez-vous et rappels', Icons.calendar_month_rounded, const [Color(0xFFFB7185), Color(0xFFE11D48)], [
    AppItem('Rendez-vous', Icons.event_available_rounded, (_) => _page(tr('Rendez-vous'), const AppointmentsScreen())),
    AppItem('Rappels', Icons.notifications_active_rounded, (_) => _page(tr('Rappels'), const RemindersScreen())),
  ]),
  AppGroup('Soins', 'Consultations, vaccins, examens et interventions', Icons.medical_services_rounded,
      const [Color(0xFF22D3EE), Color(0xFF0E7490)], [
    AppItem('Consultations', Icons.note_alt_rounded, (_) => const EncountersScreen()),
    AppItem('Vaccinations', Icons.vaccines_rounded, (_) => const VaccinationsScreen()),
    AppItem('Ordonnances', Icons.description_rounded, (_) => const PrescriptionsScreen()),
    AppItem('Laboratoire', Icons.science_rounded, (_) => const LabRequestsScreen()),
    AppItem('Hospitalisations', Icons.local_hotel_rounded, (_) => const HospitalizationsScreen()),
    AppItem('Chirurgies', Icons.content_cut_rounded, (_) => const SurgeriesScreen()),
  ]),
  AppGroup('Finances', 'Factures et paiements', Icons.account_balance_wallet_rounded, const [Color(0xFFFBBF24), Color(0xFFD97706)], [
    AppItem('Factures', Icons.receipt_long_rounded, (_) => const InvoicesScreen()),
  ]),
  AppGroup('Élevage', 'Exploitations, troupeaux et suivi sanitaire', Icons.agriculture_rounded,
      const [Color(0xFFA3E635), Color(0xFF4D7C0F)], [
    AppItem('Exploitations', Icons.warehouse_rounded, (_) => const FarmsScreen()),
    AppItem('Troupeaux', Icons.groups_rounded, (_) => const HerdsScreen()),
    AppItem('Visites', Icons.assignment_turned_in_rounded, (_) => const VisitsScreen()),
    AppItem('Événements sanitaires', Icons.warning_amber_rounded, (_) => const HealthEventsScreen()),
  ]),
  AppGroup('Pharmacie', 'Produits, ventes et stock', Icons.medication_rounded, const [Color(0xFFC084FC), Color(0xFF7C3AED)], [
    AppItem('Produits', Icons.medication_liquid_rounded, (_) => _page(tr('Produits'), const ProductsScreen())),
    AppItem('Ventes', Icons.point_of_sale_rounded, (_) => const SalesScreen()),
    AppItem('Stock', Icons.inventory_2_rounded, (_) => const StockScreen()),
    AppItem('Mouvements', Icons.swap_horiz_rounded, (_) => const StockMovementsScreen()),
    AppItem('Fournisseurs', Icons.local_shipping_rounded, (_) => const SuppliersScreen()),
  ]),
  AppGroup('Réglages', 'Profil et notifications', Icons.settings_rounded, const [Color(0xFF94A3B8), Color(0xFF475569)], [
    AppItem('Mon profil', Icons.manage_accounts_rounded, (_) => const ProfileScreen()),
    AppItem('Notifications', Icons.notifications_rounded, (_) => const NotificationsScreen()),
  ]),
];

/// iOS / Android style app icon in the group's colors
class AppIcon extends StatelessWidget {
  final List<Color> colors;
  final IconData icon;
  final double size;
  const AppIcon({super.key, required this.colors, required this.icon, this.size = 56});

  @override
  Widget build(BuildContext context) {
    return Container(
      width: size, height: size,
      decoration: BoxDecoration(
        gradient: LinearGradient(begin: Alignment.topLeft, end: Alignment.bottomRight, colors: colors),
        borderRadius: BorderRadius.circular(size * 0.28),
        boxShadow: [BoxShadow(color: colors.last.withValues(alpha: 0.3), blurRadius: size * 0.2, offset: Offset(0, size * 0.08))],
      ),
      child: Icon(icon, color: Colors.white, size: size * 0.5),
    );
  }
}

/// Every page as an app icon, one block per feature (same layout as the web /home)
class AppGroupsGrid extends StatelessWidget {
  const AppGroupsGrid({super.key});

  @override
  Widget build(BuildContext context) {
    return Column(children: appGroups.map((g) => Container(
      margin: const EdgeInsets.only(bottom: 12),
      padding: const EdgeInsets.fromLTRB(14, 14, 14, 6),
      decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(18), border: Border.all(color: Colors.grey.shade100)),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          AppIcon(colors: g.colors, icon: g.icon, size: 30),
          const SizedBox(width: 10),
          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(tr(g.label), style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w700)),
            Text(tr(g.hint), style: TextStyle(fontSize: 11, color: Colors.grey[500]), maxLines: 1, overflow: TextOverflow.ellipsis),
          ])),
        ]),
        const SizedBox(height: 12),
        LayoutBuilder(builder: (context, box) {
          final width = box.maxWidth / 4;
          return Wrap(children: g.items.map((item) => SizedBox(
            width: width,
            child: InkWell(
              borderRadius: BorderRadius.circular(14),
              onTap: () => Navigator.push(context, MaterialPageRoute(builder: item.builder)),
              child: Padding(
                padding: const EdgeInsets.only(bottom: 10),
                child: Column(children: [
                  AppIcon(colors: g.colors, icon: item.icon, size: 52),
                  const SizedBox(height: 6),
                  Text(tr(item.label), style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w500),
                      textAlign: TextAlign.center, maxLines: 2, overflow: TextOverflow.ellipsis),
                ]),
              ),
            ),
          )).toList());
        }),
      ]),
    )).toList());
  }
}
