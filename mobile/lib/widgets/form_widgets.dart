import 'package:flutter/material.dart';
import '../services/api_service.dart';
import '../config/theme.dart';
import '../l10n/i18n.dart';

/// Shared building blocks for the create / edit screens.

/// ISO date (yyyy-MM-dd) understood by the backend validators.
String isoDate(DateTime d) =>
    '${d.year.toString().padLeft(4, '0')}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';

String frDate(String? iso) {
  if (iso == null || iso.isEmpty) return '-';
  final d = DateTime.tryParse(iso);
  if (d == null) return iso;
  final l = d.toLocal();
  return '${l.day.toString().padLeft(2, '0')}/${l.month.toString().padLeft(2, '0')}/${l.year}';
}

String money(dynamic n, [String currency = 'XAF']) {
  final v = double.tryParse('${n ?? 0}') ?? 0;
  final s = v.toStringAsFixed(v.truncateToDouble() == v ? 0 : 2);
  final parts = s.split('.');
  final int = parts[0].replaceAllMapped(RegExp(r'\B(?=(\d{3})+(?!\d))'), (_) => ' ');
  return '${parts.length > 1 ? '$int,${parts[1]}' : int} $currency';
}

void showSnack(BuildContext context, String message, {bool error = false}) {
  ScaffoldMessenger.of(context).showSnackBar(SnackBar(
    content: Text(message),
    backgroundColor: error ? AppTheme.danger : AppTheme.success,
    behavior: SnackBarBehavior.floating,
  ));
}

/// Extracts a readable message from a backend error response (validation errors included).
String apiError(Map<String, dynamic> res) {
  final errors = res['errors'];
  if (errors is List && errors.isNotEmpty) {
    return errors.map((e) => e is Map ? (e['msg'] ?? e['message'] ?? '') : '$e').where((m) => '$m'.isNotEmpty).join('\n');
  }
  return (res['message'] ?? tr('Erreur')).toString();
}

class FormSection extends StatelessWidget {
  final String title;
  final List<Widget> children;
  const FormSection({super.key, required this.title, required this.children});

  @override
  Widget build(BuildContext context) {
    return Container(
      margin: const EdgeInsets.only(bottom: 12),
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(14), border: Border.all(color: Colors.grey.shade100)),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Text(title, style: const TextStyle(fontWeight: FontWeight.w700, color: AppTheme.primaryDark)),
        const SizedBox(height: 10),
        ...children.expand((w) => [w, const SizedBox(height: 12)]).toList()..removeLast(),
      ]),
    );
  }
}

InputDecoration fieldDecoration(String label, {bool required = false, IconData? icon}) => InputDecoration(
      labelText: required ? '$label *' : label,
      prefixIcon: icon != null ? Icon(icon, size: 20) : null,
      border: OutlineInputBorder(borderRadius: BorderRadius.circular(10)),
      isDense: true,
    );

/// Date field opening the platform date picker.
class DateField extends StatelessWidget {
  final String label;
  final DateTime? value;
  final ValueChanged<DateTime?> onChanged;
  final bool required;
  final DateTime? firstDate;
  final DateTime? lastDate;

  const DateField({super.key, required this.label, required this.value, required this.onChanged,
      this.required = false, this.firstDate, this.lastDate});

  @override
  Widget build(BuildContext context) {
    return FormField<DateTime>(
      initialValue: value,
      validator: (_) => required && value == null ? tr('Obligatoire') : null,
      builder: (state) => InkWell(
        onTap: () async {
          final picked = await showDatePicker(
            context: context,
            initialDate: value ?? DateTime.now(),
            firstDate: firstDate ?? DateTime(1990),
            lastDate: lastDate ?? DateTime(2100),
          );
          if (picked != null) { onChanged(picked); state.didChange(picked); }
        },
        child: InputDecorator(
          decoration: fieldDecoration(label, required: required, icon: Icons.event).copyWith(
            errorText: state.errorText,
            suffixIcon: value != null && !required
                ? IconButton(icon: const Icon(Icons.clear, size: 18), onPressed: () { onChanged(null); state.didChange(null); })
                : null,
          ),
          child: Text(value != null ? frDate(isoDate(value!)) : '', style: const TextStyle(fontSize: 15)),
        ),
      ),
    );
  }
}

/// Picks one record from an API list endpoint (searchable bottom sheet).
/// [labelOf] renders a record, the selected record is returned through [onChanged].
class ApiPickerField extends StatelessWidget {
  final String label;
  final String endpoint;
  final Map<String, dynamic>? value;
  final String Function(Map<String, dynamic>) labelOf;
  final String Function(Map<String, dynamic>)? subtitleOf;
  final ValueChanged<Map<String, dynamic>?> onChanged;
  final bool required;
  final bool searchable;
  final bool enabled;
  final IconData icon;

  const ApiPickerField({super.key, required this.label, required this.endpoint, required this.value,
      required this.labelOf, required this.onChanged, this.subtitleOf, this.required = false,
      this.searchable = true, this.enabled = true, this.icon = Icons.search});

  @override
  Widget build(BuildContext context) {
    return FormField<Map<String, dynamic>>(
      initialValue: value,
      validator: (_) => required && value == null ? tr('Obligatoire') : null,
      builder: (state) => InkWell(
        onTap: !enabled ? null : () async {
          final picked = await pickFromApi(context, title: label, endpoint: endpoint, labelOf: labelOf, subtitleOf: subtitleOf, searchable: searchable);
          if (picked != null) { onChanged(picked); state.didChange(picked); }
        },
        child: InputDecorator(
          decoration: fieldDecoration(label, required: required, icon: icon).copyWith(
            errorText: state.errorText,
            enabled: enabled,
            suffixIcon: const Icon(Icons.arrow_drop_down),
          ),
          child: Text(value != null ? labelOf(value!) : '', style: const TextStyle(fontSize: 15), maxLines: 1, overflow: TextOverflow.ellipsis),
        ),
      ),
    );
  }
}

/// Opens the searchable bottom sheet of [ApiPickerField] on its own; returns the picked record.
Future<Map<String, dynamic>?> pickFromApi(BuildContext context, {required String title, required String endpoint,
        required String Function(Map<String, dynamic>) labelOf, String Function(Map<String, dynamic>)? subtitleOf, bool searchable = true}) =>
    showModalBottomSheet<Map<String, dynamic>>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      builder: (_) => _PickerSheet(title: title, endpoint: endpoint, labelOf: labelOf, subtitleOf: subtitleOf, searchable: searchable),
    );

class _PickerSheet extends StatefulWidget {
  final String title;
  final String endpoint;
  final String Function(Map<String, dynamic>) labelOf;
  final String Function(Map<String, dynamic>)? subtitleOf;
  final bool searchable;
  const _PickerSheet({required this.title, required this.endpoint, required this.labelOf, this.subtitleOf, required this.searchable});

  @override
  State<_PickerSheet> createState() => _PickerSheetState();
}

class _PickerSheetState extends State<_PickerSheet> {
  final _api = ApiService();
  final _search = TextEditingController();
  List<dynamic> _items = [];
  bool _loading = true;
  int _seq = 0;

  @override
  void initState() { super.initState(); _load(); }

  @override
  void dispose() { _search.dispose(); super.dispose(); }

  Future<void> _load() async {
    final seq = ++_seq;
    setState(() => _loading = true);
    final sep = widget.endpoint.contains('?') ? '&' : '?';
    var url = '${widget.endpoint}${sep}limit=50';
    if (_search.text.trim().isNotEmpty) url += '&search=${Uri.encodeQueryComponent(_search.text.trim())}';
    final res = await _api.get(url);
    if (!mounted || seq != _seq) return; // a newer search is in flight
    setState(() {
      _items = res['success'] == true && res['data'] is List ? res['data'] as List : [];
      _loading = false;
    });
  }

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.only(bottom: MediaQuery.of(context).viewInsets.bottom),
      child: SizedBox(
        height: MediaQuery.of(context).size.height * 0.75,
        child: Column(children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 16, 8, 8),
            child: Row(children: [
              Expanded(child: Text(widget.title, style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w700))),
              IconButton(icon: const Icon(Icons.close), onPressed: () => Navigator.pop(context)),
            ]),
          ),
          if (widget.searchable)
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 16),
              child: TextField(
                controller: _search,
                autofocus: true,
                decoration: fieldDecoration(tr('Rechercher'), icon: Icons.search),
                onChanged: (_) => _load(),
              ),
            ),
          const SizedBox(height: 8),
          Expanded(
            child: _loading
                ? const Center(child: CircularProgressIndicator())
                : _items.isEmpty
                    ? Center(child: Text(tr('Aucun résultat'), style: TextStyle(color: Colors.grey[500])))
                    : ListView.separated(
                        itemCount: _items.length,
                        separatorBuilder: (_, _) => const Divider(height: 1),
                        itemBuilder: (_, i) {
                          final item = _items[i] as Map<String, dynamic>;
                          final sub = widget.subtitleOf?.call(item);
                          return ListTile(
                            title: Text(widget.labelOf(item)),
                            subtitle: sub != null && sub.isNotEmpty ? Text(sub) : null,
                            onTap: () => Navigator.pop(context, item),
                          );
                        },
                      ),
          ),
        ]),
      ),
    );
  }
}

/// Primary submit button with a busy state.
class SubmitButton extends StatelessWidget {
  final String label;
  final bool busy;
  final VoidCallback onPressed;
  final IconData icon;
  const SubmitButton({super.key, required this.label, required this.busy, required this.onPressed, this.icon = Icons.check});

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      height: 50,
      child: ElevatedButton.icon(
        onPressed: busy ? null : onPressed,
        icon: busy ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white)) : Icon(icon),
        label: Text(label),
      ),
    );
  }
}

/// Label / value row of a detail screen.
class InfoRow extends StatelessWidget {
  final String label;
  final String? value;
  const InfoRow(this.label, this.value, {super.key});

  @override
  Widget build(BuildContext context) {
    if (value == null || value!.isEmpty) return const SizedBox.shrink();
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 5),
      child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        SizedBox(width: 130, child: Text(label, style: TextStyle(color: Colors.grey[600], fontSize: 13))),
        Expanded(child: Text(value!, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w500))),
      ]),
    );
  }
}
