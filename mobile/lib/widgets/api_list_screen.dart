import 'package:flutter/material.dart';
import '../services/api_service.dart';
import '../config/theme.dart';
import 'app_header.dart';
import '../l10n/i18n.dart';

/// Generic list screen that fetches data from an API endpoint.
/// Supports pull-to-refresh, search, empty state, custom item builder, and loads the next page
/// when the user scrolls to the end of the list.
class ApiListScreen extends StatefulWidget {
  final String endpoint;
  final String title;
  final IconData emptyIcon;
  final String? emptyText;
  final bool searchable;
  final Widget Function(Map<String, dynamic> item) itemBuilder;
  /// Opens the create screen; the list reloads when it returns true.
  final Future<bool?> Function()? onFabPressed;
  final String? fabLabel;
  /// Opens an item; the list reloads when it returns true (item changed).
  final Future<bool?> Function(Map<String, dynamic> item)? onItemTap;
  /// Extra app bar buttons, given a callback that reloads the list.
  final List<Widget> Function(VoidCallback reload)? actions;

  const ApiListScreen({
    super.key,
    required this.endpoint,
    required this.title,
    required this.itemBuilder,
    this.emptyIcon = Icons.inbox_outlined,
    this.emptyText,
    this.searchable = false,
    this.onFabPressed,
    this.fabLabel,
    this.onItemTap,
    this.actions,
  });

  @override
  State<ApiListScreen> createState() => _ApiListScreenState();
}

class _ApiListScreenState extends State<ApiListScreen> {
  static const pageSize = 30;
  final ApiService _api = ApiService();
  final TextEditingController _searchCtrl = TextEditingController();
  final ScrollController _scroll = ScrollController();
  List<dynamic> _items = [];
  bool _loading = true;
  bool _loadingMore = false;
  int _total = 0;
  int _page = 1;
  /// Saved copy shown without network (date of the copy)
  DateTime? _offlineSince;

  bool get _hasMore => _items.length < _total;

  @override
  void initState() {
    super.initState();
    _scroll.addListener(() {
      if (_scroll.position.extentAfter < 300) _loadMore();
    });
    _load();
  }

  @override
  void dispose() { _searchCtrl.dispose(); _scroll.dispose(); super.dispose(); }

  String _url(int page) {
    final sep = widget.endpoint.contains('?') ? '&' : '?';
    String url = '${widget.endpoint}${sep}limit=$pageSize&page=$page';
    final search = _searchCtrl.text.trim();
    if (widget.searchable && search.isNotEmpty) url += '&search=${Uri.encodeQueryComponent(search)}';
    return url;
  }

  Future<void> _load() async {
    setState(() => _loading = true);
    final res = await _api.get(_url(1));
    if (!mounted) return;
    if (res['success'] == true) {
      setState(() {
        _items = List.of(res['data'] ?? []);
        _total = res['pagination']?['total'] ?? _items.length;
        _page = 1;
        _offlineSince = res['offline'] == true ? DateTime.tryParse('${res['cachedAt']}') : null;
        _loading = false;
      });
    } else {
      setState(() => _loading = false);
    }
  }

  Future<void> _loadMore() async {
    if (_loading || _loadingMore || !_hasMore) return;
    setState(() => _loadingMore = true);
    final res = await _api.get(_url(_page + 1));
    if (!mounted) return;
    setState(() {
      _loadingMore = false;
      final more = res['success'] == true ? (res['data'] as List? ?? []) : [];
      if (more.isEmpty || res['offline'] == true && _offlineSince == null) { _total = _items.length; return; } // nothing more (or an endpoint without pages)
      _items.addAll(more);
      _page++;
    });
  }

  String _stamp(DateTime d) {
    final l = d.toLocal();
    String two(int n) => n.toString().padLeft(2, '0');
    return tr('{date} à {time}', {'date': '${two(l.day)}/${two(l.month)}', 'time': '${two(l.hour)}:${two(l.minute)}'});
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppHeader(
        title: widget.title,
        actions: [
          ...?widget.actions?.call(() => _load()),
          if (_total > 0)
            Padding(
              padding: const EdgeInsets.only(right: 12),
              child: Container(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                decoration: BoxDecoration(color: AppTheme.accentVeryLight, borderRadius: BorderRadius.circular(12)),
                child: Text('$_total', style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w700, color: AppTheme.primary)),
              ),
            ),
        ],
      ),
      body: Column(children: [
        if (_offlineSince != null)
          Container(
            width: double.infinity,
            color: Colors.orange.shade50,
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
            child: Row(children: [
              const Icon(Icons.cloud_off, size: 18, color: AppTheme.warning),
              const SizedBox(width: 8),
              Expanded(child: Text(tr('Hors ligne : données du {date}', {'date': _stamp(_offlineSince!)}), style: const TextStyle(fontSize: 12))),
            ]),
          ),
        if (widget.searchable)
          Container(
            margin: const EdgeInsets.all(12),
            decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(14),
              boxShadow: [BoxShadow(color: Colors.black.withValues(alpha: 0.04), blurRadius: 8)]),
            child: TextField(
              controller: _searchCtrl,
              decoration: InputDecoration(
                hintText: tr('Rechercher...'), hintStyle: TextStyle(color: Colors.grey[400]),
                prefixIcon: const Icon(Icons.search, color: AppTheme.primary),
                border: InputBorder.none, contentPadding: const EdgeInsets.symmetric(vertical: 14),
                suffixIcon: _searchCtrl.text.isNotEmpty
                    ? IconButton(icon: const Icon(Icons.clear, size: 20), onPressed: () { _searchCtrl.clear(); _load(); })
                    : null,
              ),
              onSubmitted: (_) => _load(),
              onChanged: (v) => setState(() {}),
            ),
          ),
        Expanded(
          child: _loading
              ? const Center(child: CircularProgressIndicator())
              : _items.isEmpty
                  ? Center(child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
                      Icon(widget.emptyIcon, size: 64, color: Colors.grey[300]),
                      const SizedBox(height: 12),
                      Text(widget.emptyText ?? tr('Aucun élément'), style: TextStyle(color: Colors.grey[500], fontSize: 16)),
                    ]))
                  : RefreshIndicator(
                      onRefresh: () => _load(), color: AppTheme.primary,
                      child: ListView.builder(
                        controller: _scroll,
                        padding: const EdgeInsets.fromLTRB(12, 0, 12, 80),
                        itemCount: _items.length + (_hasMore ? 1 : 0),
                        physics: const AlwaysScrollableScrollPhysics(),
                        itemBuilder: (ctx, i) {
                          if (i == _items.length) {
                            return Padding(
                              padding: const EdgeInsets.symmetric(vertical: 12),
                              child: Center(
                                child: _loadingMore
                                    ? const CircularProgressIndicator()
                                    : TextButton(onPressed: _loadMore, child: Text(tr('Charger plus ({n} restants)', {'n': _total - _items.length}))),
                              ),
                            );
                          }
                          final item = _items[i] as Map<String, dynamic>;
                          final card = widget.itemBuilder(item);
                          if (widget.onItemTap == null) return card;
                          return GestureDetector(
                            behavior: HitTestBehavior.opaque,
                            onTap: () async { if (await widget.onItemTap!(item) == true) _load(); },
                            child: card,
                          );
                        },
                      ),
                    ),
        ),
      ]),
      floatingActionButton: widget.onFabPressed != null
          ? FloatingActionButton.extended(
              onPressed: () async { if (await widget.onFabPressed!() == true) _load(); },
              icon: const Icon(Icons.add),
              label: Text(widget.fabLabel ?? tr('Ajouter')),
            )
          : null,
    );
  }
}

/// Reusable list tile for items
class ItemCard extends StatelessWidget {
  final IconData icon;
  final Color color;
  final String title;
  final String subtitle;
  final String? trailing;
  final Widget? trailingWidget;
  final VoidCallback? onTap;

  const ItemCard({
    super.key, required this.icon, required this.color,
    required this.title, required this.subtitle,
    this.trailing, this.trailingWidget, this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        margin: const EdgeInsets.only(bottom: 8),
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(
          color: Colors.white, borderRadius: BorderRadius.circular(14),
          border: Border.all(color: Colors.grey.shade100),
        ),
        child: Row(children: [
          Container(
            width: 44, height: 44,
            decoration: BoxDecoration(color: color.withValues(alpha: 0.12), borderRadius: BorderRadius.circular(12)),
            child: Icon(icon, color: color, size: 22),
          ),
          const SizedBox(width: 14),
          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(title, style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 14), maxLines: 1, overflow: TextOverflow.ellipsis),
            const SizedBox(height: 3),
            Text(subtitle, style: TextStyle(color: Colors.grey[500], fontSize: 12), maxLines: 1, overflow: TextOverflow.ellipsis),
          ])),
          if (trailingWidget != null) trailingWidget!
          else if (trailing != null) Text(trailing!, style: TextStyle(color: Colors.grey[400], fontSize: 11)),
        ]),
      ),
    );
  }
}

/// Status badge widget
class StatusBadge extends StatelessWidget {
  final String label;
  final Color color;
  const StatusBadge({super.key, required this.label, required this.color});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(color: color.withValues(alpha: 0.1), borderRadius: BorderRadius.circular(20)),
      child: Text(label, style: TextStyle(fontSize: 11, color: color, fontWeight: FontWeight.w600)),
    );
  }
}
