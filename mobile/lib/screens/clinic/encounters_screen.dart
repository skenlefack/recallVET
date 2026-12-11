import 'package:flutter/material.dart';
import '../../providers/auth_provider.dart';
import 'package:provider/provider.dart';
import '../../widgets/api_list_screen.dart';
import '../../widgets/form_widgets.dart';
import 'encounter_form_screen.dart';
import '../../l10n/i18n.dart';

class EncountersScreen extends StatelessWidget {
  const EncountersScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return ApiListScreen(
      endpoint: '/v1/clinic/encounters',
      title: tr('Consultations'),
      emptyIcon: Icons.medical_services_outlined,
      emptyText: tr('Aucune consultation'),
      searchable: true,
      fabLabel: tr('Nouvelle consultation'),
      onFabPressed: !context.read<AuthProvider>().can('clinicalCare') ? null : () => Navigator.push<bool>(context, MaterialPageRoute(builder: (_) => const EncounterFormScreen())),
      onItemTap: (item) => Navigator.push<bool>(context, MaterialPageRoute(builder: (_) => EncounterFormScreen(encounter: item))),
      itemBuilder: (item) => ItemCard(
        icon: Icons.medical_services_outlined,
        color: encounterStatusColor(item['status']),
        title: item['animal_name'] ?? tr('Consultation #{id}', {'id': item['id']}),
        subtitle: [frDate(item['encounter_date']), item['visit_reason'], item['party_name']]
            .where((s) => s != null && '$s'.trim().isNotEmpty)
            .join(' — '),
        trailingWidget: StatusBadge(
          label: tr(encounterStatusLabels[item['status']] ?? '${item['status'] ?? ''}'),
          color: encounterStatusColor(item['status']),
        ),
      ),
    );
  }
}
