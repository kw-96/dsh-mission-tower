import path from 'node:path'
import { toNumber, TowerError } from './util.js'

export const RISK_ORDER = { R0: 0, R1: 1, R2: 2 }

export const DEFAULT_GUARDRAILS = [
  { metric: 'error_count', max: 2, label: '体验面错误数' },
  { metric: 'negative_feedback', max: 2, label: '负面反馈数' },
  { metric: 'p95_latency_ms', max: 1500, label: '95 分位交互时延（毫秒）' },
]

export const DEFAULT_PROTECTED_PATHS = [
  '.git/**', '.env', '.env.*', '**/.env', '**/.env.*', '**/*.pem', '**/*.key',
  '**/id_rsa*', '**/id_ed25519*', 'node_modules/**', '.github/workflows/**',
  '.github/actions/**', 'mission-tower/**',
]

export function normalizeRelative(filePath) {
  return String(filePath || '').replace(/\\/g, '/').replace(/^\.\//, '').replace(/^\/+/, '')
}

/** Basic glob supporting **, * and ? across path segments. */
export function globToRegExp(glob) {
  const pattern = normalizeRelative(glob)
  let out = ''
  for (let i = 0; i < pattern.length; i += 1) {
    const ch = pattern[i]
    if (ch === '*') {
      if (pattern[i + 1] === '*') {
        if (pattern[i + 2] === '/') { out += '(?:.*/)?'; i += 2 } else { out += '.*'; i += 1 }
      } else out += '[^/]*'
    } else if (ch === '?') out += '[^/]'
    else out += ch.replace(/[.+^${}()|[\]\\]/g, '\\$&')
  }
  return new RegExp('^' + out + '$')
}

export function matchGlob(pattern, filePath) {
  const target = normalizeRelative(filePath)
  if (!pattern || pattern === '**' || pattern === '.') return true
  return globToRegExp(pattern).test(target)
}

export function isProtectedPath(filePath, charter) {
  const extra = Array.isArray(charter?.protectedPaths) ? charter.protectedPaths : []
  return [...DEFAULT_PROTECTED_PATHS, ...extra].some(pattern => matchGlob(pattern, filePath))
}

/**
 * Validate a Worker's changed files against task write scopes and charter protected paths.
 * The control plane rejects the whole change on any violation; policy is never delegated to prompts.
 */
export function checkWriteScope(files, task, charter) {
  const scopes = Array.isArray(task.writeScopes) && task.writeScopes.length > 0 ? task.writeScopes : ['**']
  const violations = []
  for (const raw of files) {
    const file = normalizeRelative(raw)
    if (!file || file.startsWith('/') || file.split('/').includes('..')) {
      violations.push({ path: raw, reason: '非法路径' })
      continue
    }
    if (isProtectedPath(file, charter)) violations.push({ path: file, reason: '命中受保护路径' })
    else if (!scopes.some(scope => matchGlob(scope, file))) violations.push({ path: file, reason: '超出任务写入作用域' })
  }
  return { ok: violations.length === 0, violations }
}

/** Only R0/R1/R2 are representable; R3 forbidden actions never reach tasks. */
export function normalizeRiskTier(value, fallback = 'R1') {
  const tier = String(value || fallback).toUpperCase()
  if (!(tier in RISK_ORDER)) throw new TowerError('风险等级必须是 R0、R1 或 R2；R3 禁止/受限动作不进入自治任务', 'POLICY_RISK_TIER')
  return tier
}

export function riskAllowed(taskTier, allowanceTier) {
  const task = RISK_ORDER[taskTier] ?? 1
  const allowed = RISK_ORDER[allowanceTier] ?? 0
  return task <= allowed
}

export function dayStartIso(now = Date.now()) {
  return new Date(now).toISOString().slice(0, 10) + 'T00:00:00.000Z'
}

export function budgetStatus(mission, store, now = Date.now()) {
  const budget = mission.budgets || {}
  const since = dayStartIso(now)
  const spentTokens = store.usage(mission.id, 'tokens', since)
  const spentCiMinutes = store.usage(mission.id, 'ci_minutes', since)
  const tokensExceeded = toNumber(budget.dailyTokens, Infinity) <= spentTokens
  const ciExceeded = toNumber(budget.dailyCiMinutes, Infinity) <= spentCiMinutes
  return {
    spentTokens, spentCiMinutes, dailyTokens: budget.dailyTokens, dailyCiMinutes: budget.dailyCiMinutes,
    remainingTokens: Math.max(0, toNumber(budget.dailyTokens, Infinity) - spentTokens),
    exceeded: tokensExceeded || ciExceeded, reason: tokensExceeded ? 'token 预算触顶' : ciExceeded ? 'CI 分钟预算触顶' : '',
  }
}

export function ensureWithinProtectedRoot(baseDir, candidate) {
  const root = path.resolve(baseDir)
  const target = path.resolve(candidate)
  const rel = path.relative(root, target)
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) throw new TowerError('路径越出受管目录', 'PATH_OUTSIDE_MANAGED_ROOT')
  return target
}
