import 'package:flutter/material.dart';
import '../../widgets/api_list_screen.dart';
import '../../config/theme.dart';
import '../../widgets/form_widgets.dart';
import '../../widgets/pdf_share.dart';
import '../../l10n/i18n.dart';

class PrescriptionsScreen extends StatelessWidget {
  const PrescriptionsScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return ApiListScreen(
      endpoint: '/v1/clinic/prescriptions',
      title: tr('Ordonnances'),
      emptyIcon: Icons.description_outlined,
      emptyText: tr('Aucune ordonnance'),
      // Tap: the prescription as PDF, to print or send to the owner
      onItemTap: (item) async {
        await sharePdf(context, '/v1/clinic/exports/prescriptions/${item['id']}/pdf', 'ordonnance-${item['prescription_number'] ?? item['id']}.pdf');
        return false;
      },
      itemBuilder: (item) => ItemCard(
        icon: Icons.description_outlined,
        color: AppTheme.primary,
        title: item['animal_name'] ?? tr('Ordonnance #{id}', {'id': item['id']}),
        subtitle: '${frDate(item['prescription_date'])} — ${item['owner_name'] ?? item['party_name'] ?? ''}',
        trailingWidget: const Icon(Icons.picture_as_pdf_outlined, size: 20, color: AppTheme.primary),
      ),
    );
  }
}
