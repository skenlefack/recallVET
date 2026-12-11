import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../../providers/auth_provider.dart';
import '../../config/theme.dart';
import '../../widgets/app_header.dart';
import '../../l10n/i18n.dart';

class ProfileScreen extends StatelessWidget {
  const ProfileScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final user = context.watch<AuthProvider>().user;

    return Scaffold(
      appBar: AppHeader(title: tr('Mon profil')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          // Avatar card
          Container(
            padding: const EdgeInsets.all(24),
            decoration: BoxDecoration(
              gradient: const LinearGradient(colors: [AppTheme.primaryDark, AppTheme.primary]),
              borderRadius: BorderRadius.circular(20),
            ),
            child: Column(children: [
              CircleAvatar(
                radius: 40, backgroundColor: Colors.white.withValues(alpha: 0.2),
                child: Text(
                  '${user?['first_name']?[0] ?? ''}${user?['last_name']?[0] ?? ''}',
                  style: const TextStyle(color: Colors.white, fontSize: 28, fontWeight: FontWeight.bold),
                ),
              ),
              const SizedBox(height: 12),
              Text('${user?['first_name'] ?? ''} ${user?['last_name'] ?? ''}',
                  style: const TextStyle(color: Colors.white, fontSize: 20, fontWeight: FontWeight.w600)),
              const SizedBox(height: 4),
              Text(user?['email'] ?? '', style: TextStyle(color: Colors.white.withValues(alpha: 0.7))),
              const SizedBox(height: 8),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
                decoration: BoxDecoration(color: Colors.white.withValues(alpha: 0.2), borderRadius: BorderRadius.circular(20)),
                child: Text(user?['role'] ?? '', style: const TextStyle(color: Colors.white, fontSize: 12)),
              ),
            ]),
          ),
          const SizedBox(height: 20),

          // Info fields
          _infoTile(Icons.email_outlined, tr('E-mail'), user?['email'] ?? ''),
          _infoTile(Icons.person_outline, tr('Prénom'), user?['first_name'] ?? ''),
          _infoTile(Icons.person_outline, tr('Nom de famille'), user?['last_name'] ?? ''),
          _infoTile(Icons.shield_outlined, tr('Rôle'), user?['role'] ?? ''),
          // Language of the app (kept on the phone); the whole app switches at once
          _infoTile(Icons.language, tr("Langue de l'application"), appLanguages[appLanguage.value] ?? appLanguage.value,
              onTap: () => _pickLanguage(context)),
        ],
      ),
    );
  }

  Future<void> _pickLanguage(BuildContext context) async {
    final code = await showModalBottomSheet<String>(
      context: context,
      useSafeArea: true,
      builder: (ctx) => ListView(shrinkWrap: true, children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 16, 16, 8),
          child: Text(tr("Langue de l'application"), style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w700)),
        ),
        ...appLanguages.entries.map((e) => ListTile(
              title: Text(e.value),
              trailing: e.key == appLanguage.value ? const Icon(Icons.check, color: AppTheme.primary) : null,
              onTap: () => Navigator.pop(ctx, e.key),
            )),
      ]),
    );
    if (code != null && code != appLanguage.value) await setLanguage(code);
  }

  Widget _infoTile(IconData icon, String label, String value, {VoidCallback? onTap}) => Container(
    margin: const EdgeInsets.only(bottom: 8),
    decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(14), border: Border.all(color: Colors.grey.shade100)),
    child: InkWell(
      borderRadius: BorderRadius.circular(14),
      onTap: onTap,
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Row(children: [
          Icon(icon, color: AppTheme.primary, size: 22),
          const SizedBox(width: 14),
          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(label, style: TextStyle(fontSize: 12, color: Colors.grey[500])),
            const SizedBox(height: 2),
            Text(value, style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w500)),
          ])),
          if (onTap != null) Icon(Icons.chevron_right, color: Colors.grey[400]),
        ]),
      ),
    ),
  );
}
