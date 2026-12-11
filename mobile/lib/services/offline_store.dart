import 'dart:convert';
import 'package:path/path.dart' as p;
import 'package:sqflite/sqflite.dart';
import '../l10n/i18n.dart';

/// A write saved while offline, sent again when the network is back.
class PendingWrite {
  final int id;
  final String method;
  final String endpoint;
  final Map<String, dynamic> body;
  final DateTime createdAt;
  final int attempts;
  final String? lastError;

  const PendingWrite({required this.id, required this.method, required this.endpoint, required this.body,
      required this.createdAt, this.attempts = 0, this.lastError});

  /// What it is, for the "pending" screen ("Vaccination", "Consultation"...).
  String get label {
    for (final e in _labels.entries) {
      if (endpoint.startsWith(e.key)) return tr(e.value);
    }
    return endpoint;
  }

  // i18n-keys
  static const _labels = {
    '/v1/clinic/vaccinations': 'Vaccination',
    '/v1/clinic/encounters': 'Consultation',
    '/v1/clinic/appointments': 'Rendez-vous',
    '/v1/clinic/lab/requests': 'Analyse',
    '/v1/clinic/hospitalizations': 'Hospitalisation',
    '/v1/clinic/surgeries': 'Chirurgie',
    '/v1/clinic/animals': 'Animal',
    '/v1/clinic/parties': 'Client',
  };
}

/// Storage of the offline mode: the last answer of each GET (read when offline) and the
/// queue of writes made offline. SQLite on the phone; [OfflineStore.memory] in tests.
abstract class OfflineStore {
  Future<void> saveResponse(String endpoint, String body);
  Future<({String body, DateTime savedAt})?> response(String endpoint);
  Future<void> enqueue(String method, String endpoint, Map<String, dynamic> body);
  Future<List<PendingWrite>> pending();
  Future<void> remove(int id);
  Future<void> markFailed(int id, String error);
  Future<void> clearAll();

  factory OfflineStore.sqlite() = _SqliteStore;
  factory OfflineStore.memory() = _MemoryStore;
}

class _SqliteStore implements OfflineStore {
  Future<Database>? _db;

  Future<Database> get _database => _db ??= () async {
        final dir = await getDatabasesPath();
        return openDatabase(p.join(dir, 'recallvet_offline.db'), version: 1, onCreate: (db, _) async {
          await db.execute('CREATE TABLE cache (endpoint TEXT PRIMARY KEY, body TEXT NOT NULL, saved_at INTEGER NOT NULL)');
          await db.execute('CREATE TABLE outbox (id INTEGER PRIMARY KEY AUTOINCREMENT, method TEXT NOT NULL, endpoint TEXT NOT NULL, '
              'body TEXT NOT NULL, created_at INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, last_error TEXT)');
        });
      }();

  @override
  Future<void> saveResponse(String endpoint, String body) async {
    final db = await _database;
    await db.insert('cache', {'endpoint': endpoint, 'body': body, 'saved_at': DateTime.now().millisecondsSinceEpoch},
        conflictAlgorithm: ConflictAlgorithm.replace);
  }

  @override
  Future<({String body, DateTime savedAt})?> response(String endpoint) async {
    final db = await _database;
    final rows = await db.query('cache', where: 'endpoint = ?', whereArgs: [endpoint], limit: 1);
    if (rows.isEmpty) return null;
    return (body: rows.first['body'] as String, savedAt: DateTime.fromMillisecondsSinceEpoch(rows.first['saved_at'] as int));
  }

  @override
  Future<void> enqueue(String method, String endpoint, Map<String, dynamic> body) async {
    final db = await _database;
    await db.insert('outbox', {'method': method, 'endpoint': endpoint, 'body': jsonEncode(body), 'created_at': DateTime.now().millisecondsSinceEpoch});
  }

  @override
  Future<List<PendingWrite>> pending() async {
    final db = await _database;
    final rows = await db.query('outbox', orderBy: 'id');
    return rows.map((r) => PendingWrite(
          id: r['id'] as int,
          method: r['method'] as String,
          endpoint: r['endpoint'] as String,
          body: jsonDecode(r['body'] as String) as Map<String, dynamic>,
          createdAt: DateTime.fromMillisecondsSinceEpoch(r['created_at'] as int),
          attempts: r['attempts'] as int,
          lastError: r['last_error'] as String?,
        )).toList();
  }

  @override
  Future<void> remove(int id) async => (await _database).delete('outbox', where: 'id = ?', whereArgs: [id]);

  @override
  Future<void> markFailed(int id, String error) async =>
      (await _database).rawUpdate('UPDATE outbox SET attempts = attempts + 1, last_error = ? WHERE id = ?', [error, id]);

  @override
  Future<void> clearAll() async {
    final db = await _database;
    await db.delete('cache');
    await db.delete('outbox');
  }
}

class _MemoryStore implements OfflineStore {
  final _cache = <String, ({String body, DateTime savedAt})>{};
  final _outbox = <PendingWrite>[];
  int _next = 1;

  @override
  Future<void> saveResponse(String endpoint, String body) async => _cache[endpoint] = (body: body, savedAt: DateTime.now());

  @override
  Future<({String body, DateTime savedAt})?> response(String endpoint) async => _cache[endpoint];

  @override
  Future<void> enqueue(String method, String endpoint, Map<String, dynamic> body) async =>
      _outbox.add(PendingWrite(id: _next++, method: method, endpoint: endpoint, body: body, createdAt: DateTime.now()));

  @override
  Future<List<PendingWrite>> pending() async => List.of(_outbox);

  @override
  Future<void> remove(int id) async => _outbox.removeWhere((w) => w.id == id);

  @override
  Future<void> markFailed(int id, String error) async {
    final i = _outbox.indexWhere((w) => w.id == id);
    if (i < 0) return;
    final w = _outbox[i];
    _outbox[i] = PendingWrite(id: w.id, method: w.method, endpoint: w.endpoint, body: w.body, createdAt: w.createdAt,
        attempts: w.attempts + 1, lastError: error);
  }

  @override
  Future<void> clearAll() async { _cache.clear(); _outbox.clear(); }
}
