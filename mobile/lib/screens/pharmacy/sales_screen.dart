import 'package:flutter/material.dart';
import '../../widgets/api_list_screen.dart';
import '../../config/theme.dart';
import '../../l10n/i18n.dart';

class SalesScreen extends StatelessWidget {
  const SalesScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return ApiListScreen(
      endpoint: '/v1/pharmacy/sales',
      title: tr('Ventes'),
      emptyIcon: Icons.point_of_sale,
      emptyText: tr('Aucune vente'),
      itemBuilder: (item) => ItemCard(
        icon: Icons.point_of_sale,
        color: AppTheme.success,
        title: item['sale_number'] ?? tr('Vente #{id}', {'id': item['id']}),
        subtitle: '${item['party_name'] ?? tr('Comptoir')} — ${item['sale_date'] ?? ''}',
        trailingWidget: Text('${item['total_amount'] ?? 0} XAF',
          style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13, color: AppTheme.primary)),
      ),
    );
  }
}
