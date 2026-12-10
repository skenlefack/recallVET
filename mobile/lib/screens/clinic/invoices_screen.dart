import 'package:flutter/material.dart';
import '../../providers/auth_provider.dart';
import 'package:provider/provider.dart';
import '../../widgets/api_list_screen.dart';
import '../../widgets/form_widgets.dart';
import '../../config/theme.dart';
import 'invoice_detail_screen.dart';
import 'invoice_form_screen.dart';

class InvoicesScreen extends StatelessWidget {
  const InvoicesScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return ApiListScreen(
      endpoint: '/v1/clinic/invoices',
      title: 'Factures',
      emptyIcon: Icons.receipt_long_outlined,
      emptyText: 'Aucune facture',
      fabLabel: 'Nouvelle facture',
      onFabPressed: !context.read<AuthProvider>().can('billing') ? null : () => Navigator.push<bool>(context, MaterialPageRoute(builder: (_) => const InvoiceFormScreen())),
      onItemTap: (item) => Navigator.push<bool>(context, MaterialPageRoute(builder: (_) => InvoiceDetailScreen(invoiceId: item['id']))),
      itemBuilder: (item) {
        final status = item['status'] ?? 'draft';
        return ItemCard(
          icon: Icons.receipt_long_outlined,
          color: AppTheme.warning,
          title: item['invoice_number'] ?? 'Facture #${item['id']}',
          subtitle: '${item['party_name'] ?? ''} — ${frDate(item['invoice_date'])}',
          trailingWidget: Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
            Text(money(item['total_amount'], item['currency'] ?? 'XAF'), style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13, color: AppTheme.primary)),
            const SizedBox(height: 4),
            StatusBadge(label: invoiceStatusLabels[status] ?? status, color: invoiceStatusColor(status)),
          ]),
        );
      },
    );
  }
}
