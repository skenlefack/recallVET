import 'package:flutter/material.dart';
import '../../providers/auth_provider.dart';
import 'package:provider/provider.dart';
import '../../widgets/api_list_screen.dart';
import '../../widgets/form_widgets.dart';
import '../../config/theme.dart';
import 'vaccination_form_screen.dart';
import 'animal_detail_screen.dart';
import '../../l10n/i18n.dart';

class VaccinationsScreen extends StatelessWidget {
  const VaccinationsScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return ApiListScreen(
      endpoint: '/v1/clinic/vaccinations',
      title: tr('Vaccinations'),
      emptyIcon: Icons.vaccines,
      emptyText: tr('Aucune vaccination'),
      fabLabel: tr('Vacciner'),
      onFabPressed: !context.read<AuthProvider>().can('clinicalCare') ? null : () => Navigator.push<bool>(context, MaterialPageRoute(builder: (_) => const VaccinationFormScreen())),
      onItemTap: (item) => Navigator.push<bool>(context, MaterialPageRoute(builder: (_) => AnimalDetailScreen(animalId: item['animal_id']))),
      itemBuilder: (item) => ItemCard(
        icon: Icons.vaccines,
        color: AppTheme.success,
        title: '${item['animal_name'] ?? item['animal_code'] ?? tr('Animal')} — ${item['product_name'] ?? ''}',
        subtitle: item['vet_name'] != null
            ? tr('Le {date} par {vet}', {'date': frDate(item['vaccination_date']), 'vet': item['vet_name']})
            : tr('Le {date}', {'date': frDate(item['vaccination_date'])}),
        trailing: item['next_due_date'] != null ? tr('Rappel {date}', {'date': frDate(item['next_due_date'])}) : null,
      ),
    );
  }
}
