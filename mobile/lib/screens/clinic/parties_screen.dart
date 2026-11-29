import 'package:flutter/material.dart';
import '../../widgets/api_list_screen.dart';
import '../../config/theme.dart';
import 'party_form_screen.dart';
import 'party_detail_screen.dart';

class PartiesScreen extends StatelessWidget {
  const PartiesScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return ApiListScreen(
      endpoint: '/v1/clinic/parties',
      title: 'Clients',
      emptyIcon: Icons.people_alt_outlined,
      emptyText: 'Aucun client',
      searchable: true,
      fabLabel: 'Nouveau client',
      onFabPressed: () async {
        final saved = await Navigator.push<Map<String, dynamic>>(context, MaterialPageRoute(builder: (_) => const PartyFormScreen()));
        if (saved != null && saved['id'] != null && context.mounted) {
          await Navigator.push(context, MaterialPageRoute(builder: (_) => PartyDetailScreen(partyId: saved['id'])));
        }
        return saved != null;
      },
      onItemTap: (item) => Navigator.push<bool>(context, MaterialPageRoute(builder: (_) => PartyDetailScreen(partyId: item['id']))),
      itemBuilder: (item) => ItemCard(
        icon: item['party_type'] == 'individual' ? Icons.person_outline : Icons.business_outlined,
        color: AppTheme.primary,
        title: item['display_name'] ?? 'Client #${item['id']}',
        subtitle: item['phone_primary'] ?? item['email'] ?? '',
        trailing: partyTypeLabels[item['party_type']] ?? '',
      ),
    );
  }
}
