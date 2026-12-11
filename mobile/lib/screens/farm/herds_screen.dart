import 'package:flutter/material.dart';
import '../../widgets/api_list_screen.dart';
import '../../config/theme.dart';
import '../../l10n/i18n.dart';

class HerdsScreen extends StatelessWidget {
  const HerdsScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return ApiListScreen(
      endpoint: '/v1/farm/herds',
      title: tr('Troupeaux'),
      emptyIcon: Icons.groups,
      emptyText: tr('Aucun troupeau'),
      itemBuilder: (item) => ItemCard(
        icon: Icons.groups,
        color: AppTheme.accent,
        title: item['name'] ?? tr('Troupeau #{id}', {'id': item['id']}),
        subtitle: '${item['species_name'] ?? ''} — ${item['farm_name'] ?? ''}',
        trailing: tr('{n} têtes', {'n': item['head_count'] ?? 0}),
      ),
    );
  }
}
