import 'package:flutter/material.dart';
import '../../widgets/api_list_screen.dart';
import '../../config/theme.dart';
import '../../l10n/i18n.dart';

class HealthEventsScreen extends StatelessWidget {
  const HealthEventsScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return ApiListScreen(
      endpoint: '/v1/farm/health-events',
      title: tr('Événements sanitaires'),
      emptyIcon: Icons.warning_amber_outlined,
      emptyText: tr('Aucun événement'),
      itemBuilder: (item) => ItemCard(
        icon: Icons.warning_amber_outlined,
        color: AppTheme.danger,
        title: item['event_type'] ?? tr('Événement #{id}', {'id': item['id']}),
        subtitle: '${item['farm_name'] ?? ''} — ${item['event_date'] ?? ''}',
        trailingWidget: StatusBadge(
          label: item['status'] == 'resolved' ? tr('Résolu') : tr('Actif'),
          color: item['status'] == 'resolved' ? AppTheme.success : AppTheme.danger,
        ),
      ),
    );
  }
}
