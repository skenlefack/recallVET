import 'package:flutter/material.dart';
import '../../providers/auth_provider.dart';
import 'package:provider/provider.dart';
import '../../widgets/api_list_screen.dart';
import '../../config/theme.dart';
import 'party_form_screen.dart';
import 'party_detail_screen.dart';
import '../../l10n/i18n.dart';

class PartiesScreen extends StatelessWidget {
  const PartiesScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return ApiListScreen(
      endpoint: '/v1/clinic/parties',
      title: tr('Clients'),
      emptyIcon: Icons.people_alt_outlined,
      emptyText: tr('Aucun client'),
      searchable: true,
      fabLabel: tr('Nouveau client'),
      onFabPressed: !context.read<AuthProvider>().can('frontDesk') ? null : () async {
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
        title: item['display_name'] ?? tr('Client #{id}', {'id': item['id']}),
        subtitle: item['phone_primary'] ?? item['email'] ?? '',
        // Flags the clients e-mail reminders cannot reach (no address, or address bounced)
        trailingWidget: '${item['email'] ?? ''}'.trim().isEmpty
            ? Tooltip(message: tr("Pas d'e-mail : pas de rappel par e-mail"), child: const Icon(Icons.warning_amber_rounded, color: AppTheme.warning, size: 20))
            : item['email_bounced_at'] != null
                ? Tooltip(message: tr('Adresse invalide : les e-mails ne sont pas distribués'), child: const Icon(Icons.cancel_outlined, color: AppTheme.danger, size: 20))
                : Text(tr(partyTypeLabels[item['party_type']] ?? ''), style: TextStyle(color: Colors.grey[400], fontSize: 11)),
      ),
    );
  }
}
