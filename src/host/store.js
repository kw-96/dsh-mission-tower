import fs from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { canonicalJson, nowIso, safeMessage, TowerError } from './util.js'

/**
 * Durable single-writer ledger for Mission Tower.
 *
 * SQLite WAL gives crash-safe transactions; the single Tower Host is the only
 * writer (enforced by the service's instance lock). Entity payloads live in
 * `records` as JSON so the domain model can evolve without brittle migrations.
 */
export class LedgerStore {
  constructor(filePath) {
    this.filePath = filePath
    fs.mkdirSync(path.dirname(filePath), { recursive: true })
    this.db = new DatabaseSync(filePath)
    this.txDepth = 0
    this.closed = false
    this.db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA busy_timeout = 3000;')
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS records (
        kind TEXT NOT NULL, id TEXT NOT NULL, mission_id TEXT, status TEXT,
        data TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
        PRIMARY KEY (kind, id)
      );
      CREATE INDEX IF NOT EXISTS idx_records_kind_mission ON records (kind, mission_id, status);
      CREATE TABLE IF NOT EXISTS events (
        id INTEGER PRIMARY KEY AUTOINCREMENT, mission_id TEXT, type TEXT NOT NULL,
        data TEXT NOT NULL, created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_events_mission ON events (mission_id, id);
      CREATE TABLE IF NOT EXISTS signals (
        id INTEGER PRIMARY KEY AUTOINCREMENT, mission_id TEXT NOT NULL, release_id TEXT,
        type TEXT NOT NULL, name TEXT, value REAL, session_id TEXT, route TEXT,
        data TEXT, created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_signals_mission ON signals (mission_id, type, id);
      CREATE TABLE IF NOT EXISTS ledger (
        id INTEGER PRIMARY KEY AUTOINCREMENT, mission_id TEXT, unit TEXT NOT NULL,
        amount REAL NOT NULL, ref TEXT, data TEXT, created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_ledger_mission ON ledger (mission_id, unit, id);
      CREATE TABLE IF NOT EXISTS leases (
        name TEXT PRIMARY KEY, owner TEXT NOT NULL, mission_id TEXT, expires_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    `)
  }

  tx(fn) {
    if (this.txDepth > 0) return fn()
    this.db.exec('BEGIN IMMEDIATE')
    this.txDepth += 1
    try {
      const result = fn()
      this.db.exec('COMMIT')
      return result
    } catch (error) {
      try { this.db.exec('ROLLBACK') } catch { /* already rolled back */ }
      throw error
    } finally {
      this.txDepth -= 1
    }
  }

  _row(kind, id) {
    return this.db.prepare('SELECT data FROM records WHERE kind = ? AND id = ?').get(kind, id)
  }

  _write(kind, id, data, createdAt) {
    const at = nowIso()
    const status = typeof data.status === 'string' ? data.status : typeof data.state === 'string' ? data.state : null
    const missionId = typeof data.missionId === 'string' ? data.missionId : null
    this.db.prepare(`
      INSERT INTO records (kind, id, mission_id, status, data, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(kind, id) DO UPDATE SET mission_id = excluded.mission_id, status = excluded.status,
        data = excluded.data, updated_at = excluded.updated_at
    `).run(kind, id, missionId, status, JSON.stringify(data), createdAt || data.createdAt || at, at)
  }

  put(kind, id, data) {
    return this.tx(() => {
      const existing = this._row(kind, id)
      const prev = existing ? JSON.parse(existing.data) : null
      const now = nowIso()
      const next = { ...data, createdAt: data.createdAt || prev?.createdAt || now, updatedAt: now }
      this._write(kind, id, next, data.createdAt || prev?.createdAt)
      return next
    })
  }

  get(kind, id) {
    const row = this._row(kind, id)
    return row ? JSON.parse(row.data) : undefined
  }

  update(kind, id, fn) {
    return this.tx(() => {
      const current = this.get(kind, id)
      if (!current) throw new TowerError(`${kind} ${id} 不存在`, 'NOT_FOUND')
      const next = fn(current)
      if (next === undefined || next === null) return current
      const at = nowIso()
      const saved = { ...next, createdAt: current.createdAt, updatedAt: at }
      this._write(kind, id, saved, current.createdAt)
      return saved
    })
  }

  delete(kind, id) {
    return this.tx(() => this.db.prepare('DELETE FROM records WHERE kind = ? AND id = ?').run(kind, id).changes > 0)
  }

  list(kind, filter = {}) {
    let sql = 'SELECT data FROM records WHERE kind = ?'
    const args = [kind]
    if (filter.missionId) { sql += ' AND mission_id = ?'; args.push(filter.missionId) }
    if (filter.status) {
      if (Array.isArray(filter.status)) {
        if (filter.status.length === 0) return []
        sql += ` AND status IN (${filter.status.map(() => '?').join(',')})`; args.push(...filter.status)
      } else { sql += ' AND status = ?'; args.push(filter.status) }
    }
    sql += ' ORDER BY rowid ASC'
    const rows = this.db.prepare(sql).all(...args)
    return rows.map(row => JSON.parse(row.data))
  }

  addEvent(missionId, type, data = {}) {
    const at = nowIso()
    const result = this.db.prepare('INSERT INTO events (mission_id, type, data, created_at) VALUES (?, ?, ?, ?)')
      .run(missionId || null, type, JSON.stringify(data), at)
    return Number(result.lastInsertRowid)
  }

  listEvents(missionId, opts = {}) {
    const limit = Math.min(500, Math.max(1, Number(opts.limit) || 100))
    const afterId = Number(opts.afterId) || 0
    const rows = this.db.prepare('SELECT id, mission_id, type, data, created_at FROM events WHERE mission_id = ? AND id > ? ORDER BY id DESC LIMIT ?')
      .all(missionId, afterId, limit).reverse()
    return rows.map(row => ({ id: row.id, missionId: row.mission_id, type: row.type, data: JSON.parse(row.data), createdAt: row.created_at }))
  }

  addSignal(missionId, signal) {
    const numericValue = signal.value !== null && signal.value !== undefined && signal.value !== '' && Number.isFinite(Number(signal.value)) ? Number(signal.value) : null
    const result = this.db.prepare(`
      INSERT INTO signals (mission_id, release_id, type, name, value, session_id, route, data, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(missionId, signal.releaseId || null, signal.type || 'event', signal.name || null,
      numericValue, signal.sessionId || null,
      signal.route || null, JSON.stringify(signal.data || {}), signal.createdAt || nowIso())
    return Number(result.lastInsertRowid)
  }

  listSignals(missionId, opts = {}) {
    const limit = Math.min(50000, Math.max(1, Number(opts.limit) || 200))
    let sql = 'SELECT id, mission_id, release_id, type, name, value, session_id, route, data, created_at FROM signals WHERE mission_id = ?'
    const args = [missionId]
    if (opts.type) { sql += ' AND type = ?'; args.push(opts.type) }
    if (opts.name) { sql += ' AND name = ?'; args.push(opts.name) }
    if (opts.releaseId) { sql += ' AND release_id = ?'; args.push(opts.releaseId) }
    if (opts.afterId !== undefined && opts.afterId !== null && Number.isFinite(Number(opts.afterId))) { sql += ' AND id > ?'; args.push(Number(opts.afterId)) }
    sql += ' ORDER BY id DESC LIMIT ?'; args.push(limit)
    const rows = this.db.prepare(sql).all(...args).reverse()
    return rows.map(row => ({
      id: row.id, missionId: row.mission_id, releaseId: row.release_id, type: row.type, name: row.name,
      value: row.value, sessionId: row.session_id, route: row.route, data: JSON.parse(row.data || '{}'), createdAt: row.created_at,
    }))
  }

  /** Delete raw signals older than the retention cutoff; aggregate state remains in findings/events. */
  pruneSignals(beforeIso) {
    return this.db.prepare('DELETE FROM signals WHERE created_at < ?').run(beforeIso).changes
  }

  countSignals(missionId) {
    const row = this.db.prepare('SELECT COUNT(*) AS n FROM signals WHERE mission_id = ?').get(missionId)
    return Number(row?.n || 0)
  }

  addLedger(missionId, entry) {
    const amount = Number(entry.amount)
    if (!Number.isFinite(amount) || amount <= 0) throw new TowerError('账本用量必须为正数', 'LEDGER_AMOUNT_INVALID')
    const result = this.db.prepare('INSERT INTO ledger (mission_id, unit, amount, ref, data, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(missionId || null, entry.unit, amount, entry.ref || null, JSON.stringify(entry.data || {}), nowIso())
    return Number(result.lastInsertRowid)
  }

  usage(missionId, unit, sinceIso) {
    const row = sinceIso
      ? this.db.prepare('SELECT COALESCE(SUM(amount), 0) AS total FROM ledger WHERE mission_id = ? AND unit = ? AND created_at >= ?').get(missionId, unit, sinceIso)
      : this.db.prepare('SELECT COALESCE(SUM(amount), 0) AS total FROM ledger WHERE mission_id = ? AND unit = ?').get(missionId, unit)
    return Number(row?.total || 0)
  }

  acquireLease(name, owner, ttlMs, missionId = null) {
    return this.tx(() => {
      const now = nowIso()
      const row = this.db.prepare('SELECT owner, expires_at FROM leases WHERE name = ?').get(name)
      // An unexpired lease is never re-entrant, even for the same owner: concurrent
      // tasks share the Host instanceId and must not steal each other's merge/release locks.
      if (row && row.expires_at > now) return false
      const expiresAt = nowIso(Date.now() + Math.max(1000, Number(ttlMs) || 10000))
      this.db.prepare(`INSERT INTO leases (name, owner, mission_id, expires_at) VALUES (?, ?, ?, ?)
        ON CONFLICT(name) DO UPDATE SET owner = excluded.owner, mission_id = excluded.mission_id, expires_at = excluded.expires_at`)
        .run(name, owner, missionId, expiresAt)
      return true
    })
  }

  renewLease(name, owner, ttlMs) {
    return this.tx(() => this.db.prepare('UPDATE leases SET expires_at = ? WHERE name = ? AND owner = ?')
      .run(nowIso(Date.now() + Math.max(1000, Number(ttlMs) || 10000)), name, owner).changes > 0)
  }

  releaseLease(name, owner) {
    return this.tx(() => this.db.prepare('DELETE FROM leases WHERE name = ? AND owner = ?').run(name, owner).changes > 0)
  }

  listLeases() {
    return this.db.prepare('SELECT name, owner, mission_id, expires_at FROM leases ORDER BY name').all()
      .map(row => ({ name: row.name, owner: row.owner, missionId: row.mission_id, expiresAt: row.expires_at }))
  }

  purgeExpiredLeases(now = nowIso()) {
    return this.db.prepare('DELETE FROM leases WHERE expires_at <= ?').run(now).changes
  }

  metaGet(key, fallback = undefined) {
    const row = this.db.prepare('SELECT value FROM meta WHERE key = ?').get(key)
    if (!row) return fallback
    try { return JSON.parse(row.value) } catch { return fallback }
  }

  metaSet(key, value) {
    this.db.prepare('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
      .run(key, JSON.stringify(value))
    return value
  }

  /** Backup using SQLite's consistent snapshot. */
  backupTo(targetPath) {
    fs.mkdirSync(path.dirname(targetPath), { recursive: true })
    this.db.prepare('VACUUM INTO ?').run(targetPath)
    return targetPath
  }

  close() {
    if (this.closed) return
    this.closed = true
    try { this.db.close() } catch { /* best effort */ }
  }
}

export function openStore(stateDir) {
  const filePath = path.join(stateDir, 'ledger.db')
  try {
    return new LedgerStore(filePath)
  } catch (error) {
    throw new TowerError(`无法打开任务塔账本 ${filePath}: ${safeMessage(error)}`, 'STORE_OPEN_FAILED')
  }
}
