import { createHash, randomUUID } from 'node:crypto'

/** Error with a stable machine-readable code; never carries credentials. */
export class TowerError extends Error {
  constructor(message, code = 'MISSION_TOWER_ERROR', details = {}) {
    super(message)
    this.name = 'TowerError'
    this.code = code
    this.details = details
  }
}

export function nowIso(now = Date.now()) {
  return new Date(now).toISOString()
}

export function newId(prefix) {
  return `${prefix}_${randomUUID().replace(/-/g, '').slice(0, 16)}`
}

export function shortHash(value, length = 10) {
  return createHash('sha256').update(typeof value === 'string' ? value : canonicalJson(value)).digest('hex').slice(0, length)
}

export function sha256(value) {
  return createHash('sha256').update(value).digest('hex')
}

/** Deterministic JSON with recursively sorted object keys. */
export function canonicalJson(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value)
  if (typeof value.toJSON === 'function') return canonicalJson(value.toJSON())
  if (Array.isArray(value)) return '[' + value.map(item => canonicalJson(item === undefined ? null : item)).join(',') + ']'
  const keys = Object.keys(value).filter(key => value[key] !== undefined).sort()
  return '{' + keys.map(key => JSON.stringify(key) + ':' + canonicalJson(value[key])).join(',') + '}'
}

export function clone(value) {
  return value === undefined ? undefined : JSON.parse(JSON.stringify(value))
}

export function truncate(text, max = 2000) {
  const value = typeof text === 'string' ? text : String(text ?? '')
  return value.length <= max ? value : value.slice(0, Math.max(0, max - 1)) + '…'
}

export function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

export function safeMessage(error, max = 500) {
  const value = error && typeof error.message === 'string' ? error.message : String(error ?? '未知错误')
  return truncate(scrubSecrets(value), max)
}

export function toNumber(value, fallback = 0) {
  const n = Number(value)
  return Number.isFinite(n) ? n : fallback
}

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value))
}

export function uniq(values) {
  return [...new Set(values)]
}

export function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

/** Redact secret-like fields before a value reaches logs, events or the UI. */
const SECRET_TEXT = /(?:gh[opsur]_[A-Za-z0-9_]{8,}|github_pat_[A-Za-z0-9_]{8,}|sk-[A-Za-z0-9_-]{12,}|prb_[a-f0-9]{16,}|Bearer\s+[A-Za-z0-9._~+/=-]{10,}|-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----)/gi
export function scrubSecrets(value) {
  return String(value ?? '').replace(SECRET_TEXT, '[redacted]').replace(/([?&](?:token|access_token|api_key|key)=)[^&\s#]+/gi, '$1[redacted]')
}

export function redact(value, depth = 0) {
  if (depth > 8) return '[depth-limit]'
  if (Array.isArray(value)) return value.map(item => redact(item, depth + 1))
  if (!isPlainObject(value)) return typeof value === 'string' ? scrubSecrets(value) : value
  const out = {}
  for (const [key, item] of Object.entries(value)) {
    if (/(?:token|password|passwd|secret|api[_-]?key|authorization|cookie|private[_-]?key|credential)/i.test(key)) out[key] = '[redacted]'
    else out[key] = redact(item, depth + 1)
  }
  return out
}

/** Very small env-like token estimation used only when the runtime does not report usage. */
export function estimateTokens(text) {
  const value = typeof text === 'string' ? text : JSON.stringify(text ?? '')
  return Math.max(1, Math.ceil(value.length / 4))
}
