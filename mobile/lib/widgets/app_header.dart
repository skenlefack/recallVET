import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';
import '../config/theme.dart';
import '../config/app_groups.dart';
import '../providers/auth_provider.dart';
import '../screens/settings/profile_screen.dart';
import '../screens/notifications/notifications_screen.dart';
import '../screens/settings/pending_screen.dart';
import '../services/api_service.dart';
import 'app_logo.dart';
import '../l10n/i18n.dart';

const double _topHeight = 60;
const double _titleHeight = 50;

/// Header of every page: logo on the left, applications / notifications / signed-in user on the right,
/// and on inner pages a second line with the back button, the page title and the page's own actions.
class AppHeader extends StatelessWidget implements PreferredSizeWidget {
  final String? title;
  final List<Widget> actions;
  /// Back button on the title line; defaults to "the page can be popped"
  final bool? showBack;

  const AppHeader({super.key, this.title, this.actions = const [], this.showBack});

  @override
  // + 1 for the bottom border
  Size get preferredSize => Size.fromHeight(_topHeight + (title != null ? _titleHeight : 0) + 1);

  @override
  Widget build(BuildContext context) {
    final canPop = showBack ?? ModalRoute.of(context)?.canPop ?? false;
    // Status bar painted white like the header, with dark icons
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: SystemUiOverlayStyle.dark.copyWith(statusBarColor: Colors.transparent),
      child: Material(
        color: Colors.white,
        child: SafeArea(
          bottom: false,
          child: Container(
            decoration: BoxDecoration(border: Border(bottom: BorderSide(color: Colors.grey.shade200))),
            child: Column(mainAxisSize: MainAxisSize.min, children: [
              SizedBox(
                height: _topHeight,
                child: Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 12),
                  child: Row(children: [
                    // The logo takes the free space and shrinks first on narrow screens
                    const Expanded(
                      child: Align(alignment: Alignment.centerLeft, child: FittedBox(fit: BoxFit.scaleDown, child: AppLogo(size: 32))),
                    ),
                    const _OfflineIndicator(),
                    const SizedBox(width: 8),
                    _RoundIcon(
                      icon: Icons.apps_rounded, tooltip: tr('Applications'),
                      onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const ApplicationsScreen())),
                    ),
                    const SizedBox(width: 6),
                    _RoundIcon(
                      icon: Icons.notifications_none_rounded, tooltip: tr('Notifications'),
                      onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const NotificationsScreen())),
                    ),
                    const SizedBox(width: 8),
                    const _ProfileButton(),
                  ]),
                ),
              ),
              if (title != null)
                SizedBox(
                  height: _titleHeight,
                  child: Row(children: [
                    if (canPop)
                      IconButton(
                        icon: const Icon(Icons.arrow_back_rounded),
                        color: AppTheme.primaryDark,
                        tooltip: tr('Retour'),
                        onPressed: () => Navigator.maybePop(context),
                      )
                    else
                      const SizedBox(width: 16),
                    Expanded(
                      child: Text(title!, maxLines: 1, overflow: TextOverflow.ellipsis,
                          style: const TextStyle(fontSize: 19, fontWeight: FontWeight.w800, color: Color(0xFF14261B))),
                    ),
                    IconTheme(data: const IconThemeData(color: AppTheme.primaryDark), child: Row(children: actions)),
                    const SizedBox(width: 4),
                  ]),
                ),
            ]),
          ),
        ),
      ),
    );
  }
}

/// Shown when the server cannot be reached or records wait to be sent: opens "En attente d'envoi".
class _OfflineIndicator extends StatelessWidget {
  const _OfflineIndicator();

  @override
  Widget build(BuildContext context) => ValueListenableBuilder<int>(
        valueListenable: ApiService.pendingCount,
        builder: (_, pending, _) => ValueListenableBuilder<bool>(
          valueListenable: ApiService.isOffline,
          builder: (_, offline, _) {
            if (!offline && pending == 0) return const SizedBox.shrink();
            return Padding(
              padding: const EdgeInsets.only(left: 6),
              child: Badge(
                isLabelVisible: pending > 0,
                label: Text('$pending'),
                child: _RoundIcon(
                  icon: offline ? Icons.cloud_off_rounded : Icons.cloud_upload_outlined,
                  tooltip: offline ? tr('Hors ligne') : tr("En attente d'envoi"),
                  onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const PendingScreen())),
                ),
              ),
            );
          },
        ),
      );
}

class _RoundIcon extends StatelessWidget {
  final IconData icon;
  final String tooltip;
  final VoidCallback onTap;
  const _RoundIcon({required this.icon, required this.tooltip, required this.onTap});

  @override
  Widget build(BuildContext context) => Tooltip(
        message: tooltip,
        child: Material(
          color: AppTheme.bgLight,
          shape: const CircleBorder(),
          child: InkWell(
            customBorder: const CircleBorder(),
            onTap: onTap,
            child: SizedBox(width: 40, height: 40, child: Icon(icon, size: 22, color: AppTheme.primaryDark)),
          ),
        ),
      );
}

/// Signed-in user: initials, first name and clinic; opens the account menu
class _ProfileButton extends StatelessWidget {
  const _ProfileButton();

  @override
  Widget build(BuildContext context) {
    final auth = context.watch<AuthProvider>();
    final user = auth.user;
    final initials = '${user?['first_name']?[0] ?? ''}${user?['last_name']?[0] ?? ''}'.toUpperCase();
    final clinic = auth.tenants.isNotEmpty ? auth.tenants.first['name'] as String? : null;
    return InkWell(
      borderRadius: BorderRadius.circular(24),
      onTap: () => showAccountMenu(context),
      child: Container(
        padding: const EdgeInsets.fromLTRB(4, 4, 10, 4),
        decoration: BoxDecoration(color: AppTheme.accentVeryLight, borderRadius: BorderRadius.circular(24)),
        child: Row(mainAxisSize: MainAxisSize.min, children: [
          Container(
            width: 32, height: 32,
            alignment: Alignment.center,
            decoration: const BoxDecoration(gradient: AppTheme.gradient, shape: BoxShape.circle),
            child: Text(initials, style: const TextStyle(color: Colors.white, fontSize: 12, fontWeight: FontWeight.w800)),
          ),
          const SizedBox(width: 8),
          ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 72),
            child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text('${user?['first_name'] ?? ''}', maxLines: 1, overflow: TextOverflow.ellipsis,
                  style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w700, color: AppTheme.primaryDark)),
              if (clinic != null)
                Text(clinic, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 10, color: Colors.grey[600])),
            ]),
          ),
          const SizedBox(width: 2),
          const Icon(Icons.expand_more_rounded, size: 18, color: AppTheme.primaryDark),
        ]),
      ),
    );
  }
}

/// Account sheet: who is signed in, profile, notifications, sign out
void showAccountMenu(BuildContext context) {
  final auth = context.read<AuthProvider>();
  final user = auth.user;
  void open(BuildContext sheet, Widget screen) {
    Navigator.pop(sheet);
    Navigator.push(context, MaterialPageRoute(builder: (_) => screen));
  }

  showModalBottomSheet(
    context: context,
    useSafeArea: true,
    builder: (sheet) => Column(mainAxisSize: MainAxisSize.min, children: [
      ListTile(
        contentPadding: const EdgeInsets.fromLTRB(20, 16, 20, 8),
        leading: CircleAvatar(
          backgroundColor: AppTheme.primary,
          child: Text('${user?['first_name']?[0] ?? ''}${user?['last_name']?[0] ?? ''}'.toUpperCase(),
              style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w800)),
        ),
        title: Text('${user?['first_name'] ?? ''} ${user?['last_name'] ?? ''}', style: const TextStyle(fontWeight: FontWeight.w700)),
        subtitle: Text([user?['email'], if (auth.tenants.isNotEmpty) auth.tenants.first['name']].whereType<String>().join(' · ')),
      ),
      const Divider(height: 1),
      ListTile(leading: const Icon(Icons.manage_accounts_outlined, color: AppTheme.primary), title: Text(tr('Mon profil')),
          onTap: () => open(sheet, const ProfileScreen())),
      ListTile(leading: const Icon(Icons.notifications_outlined, color: AppTheme.primary), title: Text(tr('Notifications')),
          onTap: () => open(sheet, const NotificationsScreen())),
      ListTile(
        leading: const Icon(Icons.logout, color: AppTheme.danger),
        title: Text(tr('Déconnexion'), style: const TextStyle(color: AppTheme.danger)),
        onTap: () {
          Navigator.pop(sheet);
          // Close the pages opened over the shell, or they would stay above the login screen
          Navigator.of(context).popUntil((route) => route.isFirst);
          auth.logout();
        },
      ),
      const SizedBox(height: 8),
    ]),
  );
}

/// Every page as an app icon, one block per feature (the web app's /home)
class ApplicationsScreen extends StatelessWidget {
  const ApplicationsScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppHeader(title: tr('Applications')),
      body: ListView(padding: const EdgeInsets.all(16), children: const [AppGroupsGrid()]),
    );
  }
}
