import 'package:flutter/material.dart';
import '../../widgets/api_list_screen.dart';
import '../../config/theme.dart';
import '../../l10n/i18n.dart';

class FarmsScreen extends StatelessWidget {
  const FarmsScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return ApiListScreen(
      endpoint: '/v1/farm/farms',
      title: tr('Exploitations'),
      emptyIcon: Icons.agriculture,
      emptyText: tr('Aucune exploitation'),
      searchable: true,
      itemBuilder: (item) => ItemCard(
        icon: Icons.agriculture,
        color: AppTheme.success,
        title: item['name'] ?? tr('Exploitation #{id}', {'id': item['id']}),
        subtitle: '${item['farm_code'] ?? ''} — ${item['owner_name'] ?? ''}',
        trailing: tr('{n} troupeau(x)', {'n': item['herd_count'] ?? 0}),
      ),
    );
  }
}
