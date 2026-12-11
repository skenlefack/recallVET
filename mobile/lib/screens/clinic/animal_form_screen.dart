import 'package:flutter/material.dart';
import '../../services/api_service.dart';
import '../../services/refresh_bus.dart';
import '../../widgets/form_widgets.dart';
import '../../l10n/i18n.dart';
import '../../widgets/app_header.dart';

// i18n-keys
const animalSexLabels = {
  'M': 'Mâle',
  'F': 'Femelle',
  'neutered_M': 'Mâle castré',
  'neutered_F': 'Femelle stérilisée',
  'unknown': 'Inconnu',
};

/// Creates an animal (optionally for a known [owner]) or edits [animal]. Pops with true when saved.
class AnimalFormScreen extends StatefulWidget {
  final Map<String, dynamic>? owner;
  final Map<String, dynamic>? animal;
  const AnimalFormScreen({super.key, this.owner, this.animal});

  @override
  State<AnimalFormScreen> createState() => _AnimalFormScreenState();
}

class _AnimalFormScreenState extends State<AnimalFormScreen> {
  final _api = ApiService();
  final _formKey = GlobalKey<FormState>();
  Map<String, dynamic>? _owner;
  List<dynamic> _species = [];
  List<dynamic> _breeds = [];
  int? _speciesId;
  int? _breedId;
  String? _sex;
  DateTime? _birth;
  late final TextEditingController _name, _weight, _color, _chip, _allergies, _notes;
  bool _busy = false;

  bool get _editing => widget.animal != null;

  @override
  void initState() {
    super.initState();
    final a = widget.animal ?? const <String, dynamic>{};
    String v(String k) => (a[k] ?? '').toString();
    _owner = widget.owner ??
        (a['owner_party_id'] != null ? {'id': a['owner_party_id'], 'display_name': a['owner_name'] ?? tr('Client #{id}', {'id': a['owner_party_id']})} : null);
    _name = TextEditingController(text: v('name'));
    _weight = TextEditingController(text: v('weight_kg'));
    _color = TextEditingController(text: v('color_markings'));
    _chip = TextEditingController(text: v('microchip_number'));
    _allergies = TextEditingController(text: v('allergies'));
    _notes = TextEditingController(text: v('notes'));
    _speciesId = a['species_id'] is int ? a['species_id'] : int.tryParse('${a['species_id'] ?? ''}');
    _breedId = a['breed_id'] is int ? a['breed_id'] : int.tryParse('${a['breed_id'] ?? ''}');
    _sex = animalSexLabels.containsKey(a['sex']) ? a['sex'] : null;
    _birth = a['date_of_birth'] != null ? DateTime.tryParse('${a['date_of_birth']}')?.toLocal() : null;
    _loadSpecies();
    if (_speciesId != null) _loadBreeds(_speciesId!);
  }

  @override
  void dispose() {
    for (final c in [_name, _weight, _color, _chip, _allergies, _notes]) { c.dispose(); }
    super.dispose();
  }

  Future<void> _loadSpecies() async {
    final res = await _api.get('/v1/reference/species');
    if (mounted && res['success'] == true) setState(() => _species = res['data'] ?? []);
  }

  Future<void> _loadBreeds(int speciesId) async {
    final res = await _api.get('/v1/reference/breeds?species_id=$speciesId');
    if (!mounted || speciesId != _speciesId) return;
    setState(() {
      _breeds = res['success'] == true ? (res['data'] ?? []) : [];
      if (!_breeds.any((b) => b['id'] == _breedId)) _breedId = null;
    });
  }

  Future<void> _save() async {
    if (!_formKey.currentState!.validate()) return;
    setState(() => _busy = true);
    final body = <String, dynamic>{
      'owner_party_id': _owner!['id'],
      'species_id': _speciesId,
      'breed_id': _breedId,
      'name': _name.text.trim(),
      'sex': _sex,
      'date_of_birth': _birth != null ? isoDate(_birth!) : null,
      'weight_kg': _weight.text.trim().replaceAll(',', '.'),
      'color_markings': _color.text.trim(),
      'microchip_number': _chip.text.trim(),
      'allergies': _allergies.text.trim(),
      'notes': _notes.text.trim(),
    };
    final res = _editing
        ? await _api.put('/v1/clinic/animals/${widget.animal!['id']}', body)
        : await _api.post('/v1/clinic/animals', body);
    if (!mounted) return;
    setState(() => _busy = false);
    if (res['success'] == true) {
      RefreshBus.notify();
      showSnack(context, _editing ? tr('Animal modifié') : tr('Animal enregistré'));
      Navigator.pop(context, true);
    } else {
      showSnack(context, apiError(res), error: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppHeader(title: _editing ? tr("Modifier l'animal") : tr('Nouvel animal')),
      body: Form(
        key: _formKey,
        child: ListView(padding: const EdgeInsets.all(12), children: [
          FormSection(title: tr('Propriétaire'), children: [
            ApiPickerField(
              label: tr('Client'),
              endpoint: '/v1/clinic/parties',
              value: _owner,
              required: true,
              enabled: widget.owner == null,
              icon: Icons.person_outline,
              labelOf: (p) => p['display_name'] ?? tr('Client #{id}', {'id': p['id']}),
              subtitleOf: (p) => p['phone_primary'] ?? '',
              onChanged: (p) => setState(() => _owner = p),
            ),
          ]),
          FormSection(title: tr('Animal'), children: [
            TextFormField(controller: _name, decoration: fieldDecoration(tr('Nom')), textCapitalization: TextCapitalization.words),
            DropdownButtonFormField<int>(
              value: _species.any((s) => s['id'] == _speciesId) ? _speciesId : null,
              isExpanded: true,
              decoration: fieldDecoration(tr('Espèce'), required: true),
              items: _species.map((s) => DropdownMenuItem<int>(value: s['id'], child: Text(s['name_fr'] ?? s['name'] ?? ''))).toList(),
              validator: (v) => v == null ? tr('Obligatoire') : null,
              onChanged: (v) {
                setState(() { _speciesId = v; _breeds = []; _breedId = null; });
                if (v != null) _loadBreeds(v);
              },
            ),
            if (_breeds.isNotEmpty)
              DropdownButtonFormField<int>(
                value: _breedId,
                isExpanded: true,
                decoration: fieldDecoration(tr('Race')),
                items: [
                  const DropdownMenuItem<int>(value: null, child: Text('—')),
                  ..._breeds.map((b) => DropdownMenuItem<int>(value: b['id'], child: Text(b['name_fr'] ?? b['name'] ?? ''))),
                ],
                onChanged: (v) => setState(() => _breedId = v),
              ),
            DropdownButtonFormField<String>(
              value: _sex,
              decoration: fieldDecoration(tr('Sexe')),
              items: animalSexLabels.entries.map((e) => DropdownMenuItem(value: e.key, child: Text(tr(e.value)))).toList(),
              onChanged: (v) => setState(() => _sex = v),
            ),
            DateField(label: tr('Date de naissance'), value: _birth, lastDate: DateTime.now(), onChanged: (d) => setState(() => _birth = d)),
            TextFormField(
              controller: _weight, decoration: fieldDecoration(tr('Poids (kg)')),
              keyboardType: const TextInputType.numberWithOptions(decimal: true),
              validator: (v) => v != null && v.trim().isNotEmpty && double.tryParse(v.trim().replaceAll(',', '.')) == null ? tr('Nombre invalide') : null,
            ),
            TextFormField(controller: _color, decoration: fieldDecoration(tr('Robe / signes particuliers'))),
            TextFormField(controller: _chip, decoration: fieldDecoration(tr('N° de puce'))),
          ]),
          FormSection(title: tr('Santé'), children: [
            TextFormField(controller: _allergies, decoration: fieldDecoration(tr('Allergies')), maxLines: 2),
            TextFormField(controller: _notes, decoration: fieldDecoration(tr('Notes')), maxLines: 3),
          ]),
          SubmitButton(label: tr('Enregistrer'), busy: _busy, onPressed: _save),
          const SizedBox(height: 24),
        ]),
      ),
    );
  }
}
