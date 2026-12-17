import { randomBytes } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { DEFAULT_GUARDRAILS, normalizeRiskTier } from './policy.js'
import { canonicalJson, newId, nowIso, sha256, TowerError, truncate } from './util.js'

function text(value, max = 8000) {
  return typeof value === 'string' ? value.trim().slice(0, max) : ''
}

function positiveInt(value, fallback, min = 1, max = 1_000_000) {
  const n = Math.floor(Number(value))
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback
}

/** Derive a short human project name from a one-sentence intent. */
export function deriveName(intent) {
  const first = String(intent || '').trim().split(/[。\n！!？?；;]/)[0] || ''
  const cleaned = first
    .replace(/^(?:帮我|请|我想要|我想|我要|想要)?(?:做|开发|创建|搭|搭建|写|实现|完善|优化|改进)(?:一个|个)?/, '')
    .replace(/[，,].*$/, '')
    .trim()
  return truncate(cleaned || first || '我的新项目', 24)
}

/** Detect a sensible verification command from an existing project; empty for a brand-new project. */
export function detectVerification(repoPath) {
  if (!repoPath) return []
  const root = path.resolve(repoPath)
  try {
    if (fs.existsSync(path.join(root, 'scripts', 'verify.mjs'))) return ['node scripts/verify.mjs']
    const pkgFile = path.join(root, 'package.json')
    if (fs.existsSync(pkgFile)) {
      const pkg = JSON.parse(fs.readFileSync(pkgFile, 'utf8'))
      if (pkg.scripts && pkg.scripts.test) return ['npm test --silent']
      if (pkg.scripts && pkg.scripts.build) return ['npm run build --silent']
    }
    if (fs.existsSync(path.join(root, 'verify.mjs'))) return ['node verify.mjs']
  } catch { /* detection is best-effort; worker can still deliver with file check */ }
  return []
}

/** Recognize a GitHub repository reference from a URL, SSH remote, or owner/repo shorthand. */
export function parseGitHubInput(value) {
  const raw = String(value || '').trim()
  if (!raw) return null
  let match = raw.match(/^(?:https?:\/\/)?(?:www\.)?github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?(?:\/.*)?$/i)
  if (!match) match = raw.match(/^(?:ssh:\/\/)?git@github\.com[:/]([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?\/?$/i)
  if (!match && !raw.includes('\\') && !raw.startsWith('/') && !raw.includes(':')) match = raw.match(/^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/)
  if (!match) return null
  return { owner: match[1], repo: match[2].replace(/\.git$/i, '') }
}

function normalizeRepo(input, config) {
  const raw = input.repo && typeof input.repo === 'object' ? input.repo : { path: input.repoPath, owner: input.owner, repo: input.repoName, provider: input.repoProvider }
  const provider = String(raw.provider || config.forge.defaultProvider || 'local').toLowerCase()
  const defaultBranch = text(raw.defaultBranch || input.defaultBranch, 120) || 'main'
  if (provider === 'github') {
    const slug = text(raw.slug || (raw.owner && raw.repo ? `${raw.owner}/${raw.repo}` : input.repoSlug), 200)
    const [owner, repo] = slug.split('/')
    if (!owner || !repo) throw new TowerError('GitHub 仓库需要 owner/repo 形式', 'CHARTER_REPO_INVALID')
    return { provider: 'github', owner, repo, slug: `${owner}/${repo}`, defaultBranch }
  }
  const repoPath = text(raw.path || raw.root || input.repoPath, 1000)
  if (!repoPath) throw new TowerError('本地仓库需要提供绝对路径', 'CHARTER_REPO_INVALID')
  return { provider: 'local', path: repoPath, defaultBranch }
}

function normalizeVerification(input, repoPath) {
  const raw = input.verification || {}
  const rawCommands = Array.isArray(raw.commands) ? raw.commands : Array.isArray(input.verifyCommands) ? input.verifyCommands : []
  let commands = rawCommands.map(item => typeof item === 'string' ? item.trim() : text(item?.command, 2000)).filter(Boolean).slice(0, 50)
  if (commands.length === 0) commands = detectVerification(repoPath)
  return { commands, buildCommand: text(raw.buildCommand || input.buildCommand, 2000), smokePath: text(raw.smokePath, 500) || '' }
}

function normalizeAcceptance(raw, commands, entryPath, experienceType = 'static-site') {
  const list = []
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (typeof item === 'string' && item.trim()) list.push({ id: newId('ac'), text: item.trim().slice(0, 1000), verify: null })
      else if (item && typeof item === 'object') {
        list.push({ id: newId('ac'), text: text(item.text, 1000) || '验收条件', verify: item.verify && typeof item.verify === 'object' ? item.verify : null })
      }
    }
  }
  for (const command of commands) {
    if (!list.some(item => item.verify?.type === 'command' && item.verify.command === command)) {
      list.push({ id: newId('ac'), text: `验收命令通过：${command}`, verify: { type: 'command', command, timeoutMs: 60000 } })
    }
  }
  if (list.length === 0) {
    if (experienceType === 'internal' || experienceType === 'none') {
      list.push({ id: newId('ac'), text: '产生有效的文件改动并通过现有项目验证', verify: { type: 'fileChanged', minFiles: 1 } })
    } else {
      list.push({ id: newId('ac'), text: `交付的体验面包含可访问入口 ${entryPath}`, verify: { type: 'fileExists', path: entryPath } })
    }
  }
  return list
}

function normalizeSeedTasks(input, commands, entryPath, experienceType, existingProject) {
  const rawTasks = Array.isArray(input.seedTasks) ? input.seedTasks : []
  const seeds = []
  for (const item of rawTasks.slice(0, 20)) {
    if (!item || typeof item !== 'object') continue
    const title = text(item.title, 300)
    if (!title) continue
    seeds.push({
      title, description: text(item.description || item.detail, 8000) || title,
      riskTier: normalizeRiskTier(item.riskTier, 'R1'), priority: Math.round(Number(item.priority) || 50),
      writeScopes: Array.isArray(item.writeScopes) && item.writeScopes.length ? item.writeScopes.map(scope => text(scope, 300)).filter(Boolean) : ['**'],
      acceptanceCriteria: normalizeAcceptance(item.acceptanceCriteria, commands, entryPath, experienceType),
    })
  }
  const initialGoal = text(input.initialGoal, 8000)
  if (seeds.length === 0 && initialGoal) {
    seeds.push({
      title: truncate(initialGoal.split(/\r?\n/)[0], 120), description: initialGoal, riskTier: 'R1', priority: 60,
      writeScopes: Array.isArray(input.writeScopes) && input.writeScopes.length ? input.writeScopes.map(scope => text(scope, 300)) : ['**'],
      acceptanceCriteria: normalizeAcceptance(input.initialAcceptance, commands, entryPath, experienceType),
    })
  }
  if (seeds.length === 0) {
    const internal = experienceType === 'internal' || experienceType === 'none'
    let hint = ''
    if (internal) {
      hint = `\n\n这是已有项目的增量优化任务：请先阅读现有代码、文档与测试，沿用现有技术栈和风格，做聚焦、可验证的改进，不要重写整个项目。`
    } else if (commands.length === 0 && /\.html?$/i.test(entryPath)) {
      hint = existingProject
        ? `\n\n这是已有项目：请先阅读现有页面与代码，在保留现有功能与风格的前提下做聚焦增量优化，并确保入口 ${entryPath} 可正常打开体验。`
        : `\n\n请直接在当前项目中做一个可打开体验的静态单页：入口 ${entryPath}，可用原生 HTML/CSS/JS（无需安装依赖），聚焦核心使用流程并确保页面可用、文案清晰。`
    }
    seeds.push({
      title: `${existingProject ? '优化' : '实现'}：${truncate(text(input.intent, 8000) || '首个可体验版本', 60)}`,
      description: (text(input.intent, 8000) || '实现立项意图对应的首个可体验版本。') + hint,
      riskTier: 'R1', priority: 50, writeScopes: ['**'],
      acceptanceCriteria: normalizeAcceptance([], commands, entryPath, experienceType),
      auto: true,
    })
  }
  return seeds.slice(0, 20)
}

/**
 * Compile a human立项 input into a normalized, hash-addressed Mission Charter.
 * This is deterministic; no model may change charter fields after confirmation.
 */
export function compileCharter(input, config) {
  if (!input || typeof input !== 'object') throw new TowerError('立项内容不能为空', 'CHARTER_INVALID')
  const intent = text(input.intent || input.goal, 12000)
  if (!intent) throw new TowerError('请填写项目初心 / 意图', 'CHARTER_INTENT_REQUIRED')
  const name = text(input.name, 120) || deriveName(intent)
  const targetUsers = text(input.targetUsers, 2000) || '使用这个项目的普通人'
  const northRaw = input.northStar && typeof input.northStar === 'object' ? input.northStar : { metric: input.northStar, label: input.northStarLabel, unit: input.northStarUnit, direction: input.northStarDirection }
  const northStar = {
    metric: text(northRaw.metric, 120) || 'core_task_success_rate',
    label: text(northRaw.label, 160) || '核心任务成功率',
    unit: text(northRaw.unit, 40) || '%',
    direction: northRaw.direction === 'decrease' ? 'decrease' : 'increase',
    baseline: Number.isFinite(Number(northRaw.baseline)) ? Number(northRaw.baseline) : null,
    target: Number.isFinite(Number(northRaw.target)) ? Number(northRaw.target) : null,
  }
  const guardrails = Array.isArray(input.guardrails) && input.guardrails.length
    ? input.guardrails.map(item => ({ metric: text(item?.metric, 100), label: text(item?.label || item?.metric, 160), ...(Number.isFinite(Number(item?.max)) ? { max: Number(item.max) } : {}), ...(Number.isFinite(Number(item?.min)) ? { min: Number(item.min) } : {}) })).filter(item => item.metric)
    : DEFAULT_GUARDRAILS.map(item => ({ ...item }))
  const repo = normalizeRepo(input, config)
  const existingProject = input.repoExisting !== undefined
    ? Boolean(input.repoExisting)
    : (repo.provider === 'github' || (repo.provider === 'local' && fs.existsSync(repo.path) && fs.readdirSync(repo.path).some(name => name !== '.git')))
  const verificationExplicit = Boolean((Array.isArray(input.verification?.commands) && input.verification.commands.length) || (Array.isArray(input.verifyCommands) && input.verifyCommands.length))
  const verification = normalizeVerification(input, repo.path)
  const expRaw = input.experience && typeof input.experience === 'object' ? input.experience : {}
  const experienceExplicit = Boolean(text(expRaw.type, 40) || text(expRaw.entryPath, 300))
  const expType = text(expRaw.type, 40) || (existingProject && repo.provider === 'local' && !fs.existsSync(path.join(repo.path, 'index.html')) ? 'internal' : 'static-site')
  const entryPath = (text(expRaw.entryPath, 300).replace(/^\/+/, '')) || (expType === 'internal' || expType === 'none' ? '' : 'index.html')
  if (entryPath.includes('..')) throw new TowerError('体验入口路径不合法', 'CHARTER_EXPERIENCE_INVALID')
  const experience = {
    type: expType, title: text(expRaw.title, 200) || name || '体验面',
    description: text(expRaw.description, 2000), entryPath,
  }
  const auto = input.autonomy && typeof input.autonomy === 'object' ? input.autonomy : {}
  const maxRiskTier = normalizeRiskTier(auto.maxRiskTier ?? input.maxRiskTier, 'R1')
  const autonomy = {
    granted: true, maxRiskTier, autoRamp: auto.autoRamp !== false,
    initialRiskTier: maxRiskTier === 'R2' ? 'R1' : maxRiskTier,
    allowedEnvs: Array.isArray(auto.allowedEnvs) && auto.allowedEnvs.length ? auto.allowedEnvs.map(item => text(item, 80)).filter(Boolean) : ['experience'],
    maxExposurePercent: positiveInt(auto.maxExposurePercent ?? input.maxExposurePercent, 100, 1, 100),
    mergeMode: text(auto.mergeMode, 80) || 'serialized-control-plane',
    releaseMode: 'experience-channel-first',
    rampSuccessesNeeded: positiveInt(auto.rampSuccessesNeeded, 2, 1, 100),
  }
  const b = input.budgets && typeof input.budgets === 'object' ? input.budgets : {}
  const budgets = {
    dailyTokens: positiveInt(b.dailyTokens ?? input.dailyTokens, 500000, 1, 1_000_000_000),
    dailyCiMinutes: positiveInt(b.dailyCiMinutes ?? input.dailyCiMinutes, 60, 1, 100000),
    maxParallel: positiveInt(b.maxParallel ?? input.maxParallel, 2, 1, 5),
    maxAttemptsPerTask: positiveInt(b.maxAttemptsPerTask, 2, 1, 5),
    maxOpenTasks: positiveInt(b.maxOpenTasks, 8, 1, 50),
    maxNewTasksPerDay: positiveInt(b.maxNewTasksPerDay, 10, 1, 100),
    explorationRatio: Math.min(0.8, Math.max(0, Number(b.explorationRatio ?? 0.2) || 0.2)),
  }
  const protectedPaths = Array.isArray(input.protectedPaths) ? input.protectedPaths.map(item => text(item, 300)).filter(Boolean) : []
  const guardText = (value, fallback) => text(value, 8000) || fallback
  const compiled = {
    version: 1, name: name || truncate(intent.split(/\r?\n/)[0], 60) || '新任务',
    intent, targetUsers, northStar, guardrails,
    scope: guardText(input.scope, '围绕立项意图持续交付可被真实使用验证的体验改进'),
    nonGoals: guardText(input.nonGoals, '不做立项范围以外的产品方向、法律承诺或未授权资源'),
    redlines: Array.isArray(input.redlines) && input.redlines.length ? input.redlines.map(item => text(item, 500)).filter(Boolean) : [
      '不读取、写入或外传宿主凭据与秘密', '不改动 .github/workflows、.env、密钥与受保护路径',
      '不绕过分支保护、不自批、不直推受保护分支', '不做法律签署、实名、支付账户、根凭据等 R3-禁止动作',
    ],
    repo, experience, verification, autonomy, budgets, protectedPaths,
    existingProject, experienceExplicit, verificationExplicit,
    seedTasks: normalizeSeedTasks(input, verification.commands, entryPath, expType, existingProject),
    stopConditions: {
      restWhenNoReadyWork: true, pauseOnBudgetExceeded: true, pauseOnGuardrailRollback: false,
      maxConsecutiveFailures: positiveInt(input.maxConsecutiveFailures, 3, 1, 20),
    },
    probe: { token: 'prb_' + randomBytes(16).toString('hex') },
    amendmentRule: '目的、目标用户、预算上限、红线与自治授权上限的修改只能由人类在章程修订中确认；系统只能提议。',
  }
  compiled.hash = sha256(canonicalJson({ ...compiled, hash: undefined }))
  return compiled
}

export function buildMissionRecord(charter, config) {
  const id = newId('msn')
  const now = nowIso()
  return {
    id, name: charter.name, status: 'draft', intent: charter.intent, targetUsers: charter.targetUsers,
    northStar: charter.northStar, guardrails: charter.guardrails, scope: charter.scope, nonGoals: charter.nonGoals,
    redlines: charter.redlines, repo: charter.repo, experience: charter.experience, verification: charter.verification,
    existingProject: Boolean(charter.existingProject), experienceExplicit: Boolean(charter.experienceExplicit), verificationExplicit: Boolean(charter.verificationExplicit),
    provenance: { repo: charter.repo, experience: charter.experience, verification: charter.verification, autonomy: charter.autonomy },
    autonomy: { ...charter.autonomy, currentAllowance: { riskTier: charter.autonomy.initialRiskTier, exposurePercent: 100, rampSuccesses: 0 } },
    budgets: charter.budgets, protectedPaths: charter.protectedPaths, seedTasks: charter.seedTasks,
    stopConditions: charter.stopConditions, probe: charter.probe, amendmentRule: charter.amendmentRule,
    charterHash: charter.hash, charterVersion: charter.version, preflight: null,
    humanInterventions: 0, appliedSeedTasks: false, launchedAt: null, pausedReason: null,
    createdAt: now, updatedAt: now,
  }
}
