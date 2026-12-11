import 'package:flutter/material.dart';
import '../../services/api_service.dart';
import '../../services/refresh_bus.dart';
import '../../widgets/form_widgets.dart';
import '../../l10n/i18n.dart';
import '../../config/theme.dart';
import '../../widgets/app_header.dart';

// i18n-keys
const partyTypeLabels = {
  'individual': 'Particulier',
  'organization': 'Entreprise / ferme',
  'institution': 'Institution',
  'association': 'Association',
};

/// Creates a client, or edits it when [party] is given. Pops with the saved record.
class PartyFormScreen extends StatefulWidget {
  final Map<String, dynamic>? party;
  const PartyFormScreen({super.key, this.party});

  @override
  State<PartyFormScreen> createState() => _PartyFormScreenState();
}

class _PartyFormScreenState extends State<PartyFormScreen> {
  final _api = ApiService();
  final _formKey = GlobalKey<FormState>();
  late String _type;
  late final TextEditingController _first, _last, _name, _phone, _whatsapp, _email, _city, _notes;
  // E-mail is the main reminder channel (WhatsApp, then SMS, take over when it fails)
  String _channel = 'email';
  bool _consent = true;
  bool _busy = false;
  // Address as loaded: the "not delivered" notice disappears as soon as it is edited
  String? _savedEmail;

  bool get _editing => widget.party != null;

  @override
  void initState() {
    super.initState();
    final p = widget.party ?? const <String, dynamic>{};
    String v(String k) => (p[k] ?? '').toString();
    _type = partyTypeLabels.containsKey(p['party_type']) ? p['party_type'] : 'individual';
    _first = TextEditingController(text: v('first_name'));
    _last = TextEditingController(text: v('last_name'));
    _name = TextEditingController(text: v('display_name'));
    _phone = TextEditingController(text: v('phone_primary'));
    _whatsapp = TextEditingController(text: v('whatsapp_number'));
    _email = TextEditingController(text: v('email'));
    _city = TextEditingController(text: v('city'));
    _notes = TextEditingController(text: v('notes'));
    if (['sms', 'whatsapp', 'email', 'phone'].contains(p['preferred_channel'])) _channel = p['preferred_channel'];
    _savedEmail = p['email'] as String?;
    _email.addListener(() => setState(() {}));
    if (p['data_processing_consent'] != null) _consent = p['data_processing_consent'] == 1 || p['data_processing_consent'] == true;
  }

  @override
  void dispose() {
    for (final c in [_first, _last, _name, _phone, _whatsapp, _email, _city, _notes]) { c.dispose(); }
    super.dispose();
  }

  String get _displayName {
    if (_type != 'individual') return _name.text.trim();
    final n = '${_first.text.trim()} ${_last.text.trim()}'.trim();
    return n.isNotEmpty ? n : _name.text.trim();
  }

  Future<void> _save() async {
    if (!_formKey.currentState!.validate()) return;
    setState(() => _busy = true);
    final body = <String, dynamic>{
      'party_type': _type,
      'display_name': _displayName,
      'first_name': _type == 'individual' ? _first.text.trim() : null,
      'last_name': _type == 'individual' ? _last.text.trim() : null,
      'phone_primary': _phone.text.trim(),
      'whatsapp_number': _whatsapp.text.trim(),
      'email': _email.text.trim(),
      'city': _city.text.trim(),
      'preferred_channel': _channel,
      'data_processing_consent': _consent,
      'notes': _notes.text.trim(),
    };
    final res = _editing
        ? await _api.put('/v1/clinic/parties/${widget.party!['id']}', body)
        : await _api.post('/v1/clinic/parties', body);
    if (!mounted) return;
    setState(() => _busy = false);
    if (res['success'] == true) {
      RefreshBus.notify();
      showSnack(context, _editing ? tr('Client modifié') : tr('Client créé'));
      final saved = res['data'] is Map<String, dynamic> ? res['data'] as Map<String, dynamic> : <String, dynamic>{};
      Navigator.pop(context, {...?widget.party, ...body, ...saved});
    } else {
      showSnack(context, apiError(res), error: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final individual = _type == 'individual';
    String? requiredText(String? v) => (v == null || v.trim().isEmpty) ? tr('Obligatoire') : null;
    return Scaffold(
      appBar: AppHeader(title: _editing ? tr('Modifier le client') : tr('Nouveau client')),
      body: Form(
        key: _formKey,
        child: ListView(padding: const EdgeInsets.all(12), children: [
          FormSection(title: tr('Identité'), children: [
            DropdownButtonFormField<String>(
              value: _type,
              decoration: fieldDecoration(tr('Type de client'), required: true),
              items: partyTypeLabels.entries.map((e) => DropdownMenuItem(value: e.key, child: Text(tr(e.value)))).toList(),
              onChanged: (v) => setState(() => _type = v ?? 'individual'),
            ),
            if (individual) ...[
              TextFormField(controller: _first, decoration: fieldDecoration(tr('Prénom')), textCapitalization: TextCapitalization.words),
              TextFormField(controller: _last, decoration: fieldDecoration(tr('Nom de famille'), required: true), textCapitalization: TextCapitalization.words,
                  validator: (v) => _displayName.isEmpty ? tr('Obligatoire') : null),
            ] else
              TextFormField(controller: _name, decoration: fieldDecoration(tr('Raison sociale'), required: true), validator: requiredText),
          ]),
          FormSection(title: tr('Contact'), children: [
            // E-mail first: it is the main reminder channel
            TextFormField(
              controller: _email, decoration: fieldDecoration(tr('E-mail'), icon: Icons.email_outlined), keyboardType: TextInputType.emailAddress,
              validator: (v) => v != null && v.trim().isNotEmpty && !RegExp(r'^[^@\s]+@[^@\s]+\.[^@\s]+$').hasMatch(v.trim()) ? tr('E-mail invalide') : null,
            ),
            if (_email.text.trim().isEmpty)
              _Notice(
                color: AppTheme.warning, icon: Icons.warning_amber_rounded,
                text: tr('Sans e-mail, ce client ne recevra pas les rappels par e-mail, le canal principal : '
                    'il ne les recevra que par WhatsApp ou SMS, si ces canaux sont actifs.'),
              )
            else if (widget.party?['email_bounced_at'] != null && _email.text.trim() == (_savedEmail ?? '').trim())
              _Notice(
                color: AppTheme.danger, icon: Icons.cancel_outlined,
                text: tr("Les e-mails envoyés à cette adresse ne sont pas distribués (depuis le {date} : {reason}). "
                    "Corrigez l'adresse : les rappels ne l'utilisent plus d'ici là.",
                    {'date': frDate(widget.party!['email_bounced_at']), 'reason': widget.party!['email_bounce_reason'] ?? '-'}),
              ),
            TextFormField(controller: _phone, decoration: fieldDecoration(tr('Téléphone'), icon: Icons.phone), keyboardType: TextInputType.phone),
            TextFormField(controller: _whatsapp, decoration: fieldDecoration(tr('WhatsApp'), icon: Icons.chat), keyboardType: TextInputType.phone),
            TextFormField(controller: _city, decoration: fieldDecoration(tr('Ville'), icon: Icons.location_city)),
            DropdownButtonFormField<String>(
              value: _channel,
              decoration: fieldDecoration(tr('Canal des rappels')),
              items: [
                DropdownMenuItem(value: 'email', child: Text(tr('E-mail'))),
                DropdownMenuItem(value: 'whatsapp', child: Text(tr('WhatsApp'))),
                DropdownMenuItem(value: 'sms', child: Text(tr('SMS'))),
                DropdownMenuItem(value: 'phone', child: Text(tr('Appel'))),
              ],
              onChanged: (v) => setState(() => _channel = v ?? 'email'),
            ),
            SwitchListTile(
              contentPadding: EdgeInsets.zero,
              title: Text(tr('Accepte de recevoir des rappels')),
              value: _consent,
              onChanged: (v) => setState(() => _consent = v),
            ),
          ]),
          FormSection(title: tr('Notes'), children: [
            TextFormField(controller: _notes, decoration: fieldDecoration(tr('Notes')), maxLines: 3),
          ]),
          SubmitButton(label: tr('Enregistrer'), busy: _busy, onPressed: _save),
          const SizedBox(height: 24),
        ]),
      ),
    );
  }
}

class _Notice extends StatelessWidget {
  final Color color;
  final IconData icon;
  final String text;
  const _Notice({required this.color, required this.icon, required this.text});

  @override
  Widget build(BuildContext context) => Container(
        padding: const EdgeInsets.all(10),
        decoration: BoxDecoration(color: color.withValues(alpha: 0.08), borderRadius: BorderRadius.circular(10),
            border: Border.all(color: color.withValues(alpha: 0.25))),
        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Icon(icon, size: 18, color: color),
          const SizedBox(width: 8),
          Expanded(child: Text(text, style: TextStyle(fontSize: 12, color: color))),
        ]),
      );
}
