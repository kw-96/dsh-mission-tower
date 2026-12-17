import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { execFile } from 'node:child_process'
import { resolveConfig } from './config.js'
import { openStore } from './store.js'
import { buildMissionRecord, compileCharter, deriveName, parseGitHubInput } from './charter.js'
import { budgetStatus, riskAllowed, RISK_ORDER } from './policy.js'
import { GitBroker } from './git-broker.js'
import { WorkerManager } from './worker.js'
import { Verifier } from './verifier.js'
import { ReleaseController } from './release.js'
import { ExperienceAnalytics } from './analytics.js'
import { ExperienceServer } from './experience.js'
import { StrategyEngine } from './strategy.js'
import { createForge } from './forge.js'
import { GitHubClient } from './github.js'
import { demoCharterInput, prepareDemoRepo } from './demo.js'
import { nowIso, newId, safeMessage, shortHash, TowerError, truncate } from './util.js'

const ACTIVE_STATES = ['building', 'verifying', 'merge_queued', 'releasing']
const RESUME_STATES = ['verifying', 'merge_queued', 'releasing']

/** Deterministic Mission Tower control plane. One leader per DSH_HOME/stateDir. */
export class MissionTowerService {
  constructor(ctx, options = {}) {
    this.ctx = ctx
    this.config = resolveConfig(options.config || {})
    this.injectedRuntime = options.runtime || null
    this.injectedExperience = options.experience || null
    this.instanceId = newId('host')
    this.store = null
    this.experience = null
    this.ready = null
    this.timer = null
    this.active = new Map()
    this.attemptControllers = new Map()
    this.launching = new Map()
    this.leader = false
    this.runtime = { stopped: false, ticking: false, tickCount: 0, lastTickAt: null, lastError: null, experienceError: null, externalStop: false, workerAvailable: null, workerDetail: '', leader: false, startedAt: null }
  }

  log(level, message) {
    try { this.ctx?.logger?.[level]?.(`dsh-mission-tower: ${message}`) } catch { /* logging must not fail the control plane */ }
  }

  init() {
    if (this.ready) return this.ready
    this.ready = this._init()
    return this.ready
  }

  async _init() {
    fs.mkdirSync(this.config.stateDir, { recursive: true })
    this.store = openStore(this.config.stateDir)
    // Per-process identity: never persist it, otherwise a second Host process would
    // read the same owner string and wrongly pass the leader lease check.
    this.instanceId = newId('host')
    this.gitBroker = new GitBroker({ config: this.config, stateDir: this.config.stateDir })
    this.gitBroker.tokenResolver = (envName, refName) => this.resolveGitHubToken(envName, refName)
    this.workers = new WorkerManager(this)
    this.verifier = new Verifier(this)
    this.releases = new ReleaseController(this)
    this.analytics = new ExperienceAnalytics(this)
    this.strategy = new StrategyEngine(this)
    this.leader = this.store.acquireLease('host:leader', this.instanceId, 12000)
    this.runtime.leader = this.leader
    this.runtime.startedAt = nowIso()
    if (!this.leader) this.log('warn', '另一个任务塔实例持有 leader 租约；当前实例只读')
    const worker = this.workers.available()
    this.runtime.workerAvailable = worker.ok
    this.runtime.workerDetail = worker.detail
    try {
      this.experience = this.injectedExperience || new ExperienceServer(this)
      await this.experience.start()
      this.runtime.experienceError = null
    } catch (error) {
      this.runtime.experienceError = `体验探针服务启动失败：${safeMessage(error)}`
      this.runtime.lastError = this.runtime.experienceError
      this.log('warn', this.runtime.experienceError)
      this.experience = null
    }
    if (this.config.autoTick) this.schedule(1500)
    return this
  }

  schedule(delay) {
    if (this.runtime.stopped) return
    if (this.timer) clearTimeout(this.timer)
    this.timer = setTimeout(() => {
      this.timer = null
      void this.tick().catch(error => this.log('warn', `tick failed: ${safeMessage(error)}`)).finally(() => this.schedule(this.config.tickIntervalMs))
    }, delay)
    if (typeof this.timer.unref === 'function') this.timer.unref()
  }

  async stop() {
    if (this.runtime.stopped) return
    this.runtime.stopped = true
    if (this.timer) { clearTimeout(this.timer); this.timer = null }
    if (this.ready) { try { await this.ready } catch { /* init failure is handled by init caller */ } }
    this.abortAllWork('Host 正在停止，中止在途 Worker')
    try { await Promise.race([Promise.allSettled([...this.active.values()]), new Promise(resolve => setTimeout(resolve, 3500))]) } catch { /* ignore */ }
    try { await this.experience?.stop?.() } catch { /* ignore */ }
    try { if (this.store && this.leader) this.store.releaseLease('host:leader', this.instanceId) } catch { /* ignore */ }
    try { this.store?.close?.() } catch { /* ignore */ }
  }

  isMissionActive(mission) {
    return Boolean(this.leader && !this.runtime.stopped && mission && ['running', 'resting'].includes(mission.status) && !this.externalStopActive())
  }

  /** Throw a pause-safe error when a pipeline must stop before its next external side effect. */
  ensureActive(task, phase) {
    const mission = this.store.get('mission', task.missionId)
    if (!this.isMissionActive(mission)) {
      const error = new TowerError(`Mission 非运行状态、外部急停生效或 leader 租约失效，暂停 ${phase}`, 'MISSION_INACTIVE')
      error.pauseSafe = true
      throw error
    }
    if (!riskAllowed(task.riskTier, mission.autonomy?.currentAllowance?.riskTier)) {
      const reason = `风险等级 ${task.riskTier} 超出当前自治授权 ${mission.autonomy?.currentAllowance?.riskTier || '未知'}`
      this.parkTask(task, mission, reason)
      const error = new TowerError(reason, 'TASK_PARKED')
      error.parkedSafe = true
      throw error
    }
    return mission
  }

  parkTask(task, mission, reason) {
    const existing = this.store.get('task', task.id)
    if (!existing || existing.state === 'parked') return
    this.store.update('task', task.id, current => ({ ...current, state: 'parked', lastError: truncate(reason, 800), currentAttemptId: null }))
    const gapId = `gap_${task.id}`
    if (!this.store.get('gap', gapId)) {
      this.store.put('gap', gapId, {
        id: gapId, missionId: mission.id, code: 'AUTONOMY_LIMIT', taskId: task.id,
        title: '任务超出当前自治授权风险等级', description: `任务「${task.title}」${reason}；系统将在授权上限内按预注册证据自动升档，或保持该任务停车。`,
        blocking: false, createdAt: nowIso(),
      })
    }
    this.event(mission.id, 'task/parked', { taskId: task.id, reason: truncate(reason, 300) })
  }

  abortMissionWork(missionId, reason = 'Mission 已暂停/停止') {
    for (const [taskId, controller] of this.attemptControllers) {
      const task = this.store?.get('task', taskId)
      if (task && task.missionId === missionId) {
        try { controller.abort(new Error(reason)) } catch { /* ignore */ }
      }
    }
  }

  abortAllWork(reason = '任务塔正在停止') {
    for (const controller of this.attemptControllers.values()) {
      try { controller.abort(new Error(reason)) } catch { /* ignore */ }
    }
  }

  async resolveSecret(envName, credentialRef = envName) {
    if (process.env[envName]) return process.env[envName]
    let credentials
    try { credentials = typeof this.ctx?.get === 'function' ? this.ctx.get('credentials') : this.ctx?.credentials } catch { credentials = undefined }
    if (credentials && typeof credentials.resolve === 'function') {
      try {
        const hit = await credentials.resolve(credentialRef)
        const value = typeof hit === 'string' ? hit : hit?.value
        if (value) return String(value)
      } catch { /* credential absence is reported by the caller without logging values */ }
    }
    return ''
  }

  /** GitHub token resolution: env / DSH credentials first, then the local gh CLI login if available. */
  async resolveGitHubToken(envName = this.config.forge.github.tokenEnv, credentialRef = this.config.forge.github.credentialRef) {
    const configured = await this.resolveSecret(envName, credentialRef)
    if (configured) return configured
    try {
      const stdout = await new Promise((resolve, reject) => {
        execFile('gh', ['auth', 'token'], { timeout: 15000, windowsHide: true, maxBuffer: 10000 }, (error, out) => error ? reject(error) : resolve(String(out || '')))
      })
      const token = stdout.trim()
      if (token) return token
    } catch { /* gh absent or not logged in; caller reports a friendly setup hint */ }
    return ''
  }

  externalStopActive() {
    try {
      const text = fs.readFileSync(this.config.externalStopFile, 'utf8').trim()
      return text.length > 0 && text !== '0' && text.toLowerCase() !== 'false'
    } catch { return false }
  }

  event(missionId, type, data = {}) {
    return this.store.addEvent(missionId, type, data)
  }

  /** Consistent SQLite snapshot backup; safe while the Host keeps serving reads/writes. */
  async createBackup(reason = 'manual') {
    if (!this.store) throw new TowerError('账本尚未打开', 'STORE_UNAVAILABLE')
    const dir = path.join(this.config.stateDir, 'backups')
    fs.mkdirSync(dir, { recursive: true })
    const stamp = new Date().toISOString().replace(/[:.]/g, '-')
    const file = path.join(dir, `ledger-${stamp}-${reason}-${Math.random().toString(36).slice(2, 6)}.db`)
    this.store.backupTo(file)
    const bytes = fs.statSync(file).size
    try {
      const backups = fs.readdirSync(dir).filter(name => /^ledger-.*\.db$/.test(name)).map(name => ({ name, mtime: fs.statSync(path.join(dir, name)).mtimeMs })).sort((a, b) => b.mtime - a.mtime)
      for (const stale of backups.slice(20)) fs.rmSync(path.join(dir, stale.name), { force: true })
    } catch { /* retention is best effort */ }
    this.store.addEvent(null, 'backup/created', { file: path.basename(file), bytes, reason })
    return { file, bytes, createdAt: nowIso() }
  }

  async preflightInput(input) {
    await this.init()
    if (!input || typeof input !== 'object' || !String(input.intent || input.goal || '').trim()) throw new TowerError('请填写项目初心 / 意图', 'CHARTER_INTENT_REQUIRED')
    const repoObj = input.repo && typeof input.repo === 'object' ? input.repo : null
    const rawSource = String(input.repoPath || (typeof input.repo === 'string' ? input.repo : '') || input.project || input.repoUrl || repoObj?.url || repoObj?.path || '').trim()
    let tempDir = null
    let prepared = input
    try {
      if (parseGitHubInput(rawSource) || repoObj?.provider === 'github') {
        prepared = await this.ensureProjectRepo(input)
      } else if (!rawSource) {
        // Read-only preflight for a not-yet-created project: use a disposable synthetic repo, never touch the workspace.
        tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mission-tower-preflight-'))
        fs.mkdirSync(path.join(tempDir, '.git'))
        prepared = { ...input, repoPath: tempDir, repoExisting: false, repo: { provider: 'local', path: tempDir, defaultBranch: 'main' } }
      } else {
        const repoPath = path.resolve(rawSource)
        prepared = { ...input, repoPath, repoExisting: fs.existsSync(path.join(repoPath, '.git')), repo: { provider: 'local', path: repoPath, defaultBranch: input.repo?.defaultBranch || 'main' } }
      }
      const charter = compileCharter(prepared, this.config)
      const mission = buildMissionRecord(charter, this.config)
      return await this.runPreflight(mission)
    } finally {
      if (tempDir) { try { fs.rmSync(tempDir, { recursive: true, force: true }) } catch { /* ignore */ } }
    }
  }

  /**
   * Zero-config project preparation. A novice may provide only an intent:
   * a fresh local Git project is created under stateDir/projects. An existing
   * folder is initialized as a Git repository if needed; no GitHub setup is required.
   */
  async ensureProjectRepo(input) {
    if (!input || typeof input !== 'object') return input
    const repoObj = input.repo && typeof input.repo === 'object' ? input.repo : null
    const intent = input.intent || input.goal || ''
    const rawSource = String(input.repoPath || (typeof input.repo === 'string' ? input.repo : '') || input.project || input.repoUrl || repoObj?.url || repoObj?.path || '').trim()
    const githubRef = parseGitHubInput(rawSource)
    if (githubRef) {
      const cfg = this.config.forge.github
      const token = await this.resolveGitHubToken(cfg.tokenEnv, cfg.credentialRef)
      if (!token) throw new TowerError('GitHub 仓库需要授权：请先在本机运行 gh auth login，或在 DSH 凭据中配置 MISSION_TOWER_GITHUB_TOKEN', 'GITHUB_AUTH_REQUIRED')
      let info
      try {
        info = await new GitHubClient({ apiBaseUrl: cfg.apiBaseUrl, token }).getRepo(githubRef.owner, githubRef.repo)
      } catch (error) {
        throw new TowerError(`无法访问 GitHub 仓库 ${githubRef.owner}/${githubRef.repo}：${safeMessage(error)}`, 'GITHUB_REPO_UNAVAILABLE')
      }
      const slug = `${githubRef.owner}/${githubRef.repo}`
      return { ...input, repoPath: '', repoExisting: true, repoProvider: 'github', repo: { provider: 'github', owner: githubRef.owner, repo: githubRef.repo, slug, defaultBranch: info.defaultBranch || repoObj?.defaultBranch || 'main' } }
    }
    const provider = String(repoObj?.provider || input.repoProvider || this.config.forge.defaultProvider || 'local').toLowerCase()
    const structuredSlug = repoObj?.slug
      || (repoObj?.owner && (repoObj?.repo || repoObj?.repoName) ? `${repoObj.owner}/${repoObj.repo || repoObj.repoName}` : '')
      || input.repoSlug
      || (input.owner && input.repoName ? `${input.owner}/${input.repoName}` : '')
    if (provider === 'github' || repoObj?.owner || input.owner) {
      const parts = String(structuredSlug || '').split('/')
      if (parts.length !== 2 || parts.some(part => !/^[A-Za-z0-9][A-Za-z0-9_.-]*$/.test(part))) throw new TowerError('GitHub 仓库需要合法的 owner/repo 形式', 'CHARTER_REPO_INVALID')
      const [owner, repo] = parts
      const cfg = this.config.forge.github
      const token = await this.resolveGitHubToken(cfg.tokenEnv, cfg.credentialRef)
      if (!token) throw new TowerError('GitHub 仓库需要授权：请先在本机运行 gh auth login，或在 DSH 凭据中配置 MISSION_TOWER_GITHUB_TOKEN', 'GITHUB_AUTH_REQUIRED')
      let info
      try {
        info = await new GitHubClient({ apiBaseUrl: cfg.apiBaseUrl, token }).getRepo(owner, repo)
      } catch (error) {
        throw new TowerError(`无法访问 GitHub 仓库 ${owner}/${repo}：${safeMessage(error)}`, 'GITHUB_REPO_UNAVAILABLE')
      }
      return { ...input, repoExisting: true, repoProvider: 'github', repo: { provider: 'github', owner, repo, slug: `${owner}/${repo}`, defaultBranch: info.defaultBranch || repoObj?.defaultBranch || 'main' } }
    }
    let repoPath = rawSource
    const autoNew = !repoPath
    if (autoNew) {
      const slug = deriveName(intent || 'project').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 32) || 'project'
      repoPath = path.join(this.config.stateDir, 'projects', `${slug}-${Date.now().toString(36)}`)
      fs.mkdirSync(repoPath, { recursive: true })
    } else {
      repoPath = path.resolve(repoPath)
      if (fs.existsSync(repoPath) && !fs.statSync(repoPath).isDirectory()) throw new TowerError('所选路径不是文件夹', 'PROJECT_PATH_INVALID')
      fs.mkdirSync(repoPath, { recursive: true })
    }
    const git = this.gitBroker
    const hasGit = fs.existsSync(path.join(repoPath, '.git'))
    let hasHead = false
    if (hasGit) {
      try { await git.run(['-C', repoPath, 'rev-parse', '--verify', 'HEAD'], { timeoutMs: 15000 }); hasHead = true } catch { hasHead = false }
    }
    if (!hasGit) await git.run(['init', '-b', 'main', '.'], { cwd: repoPath, timeoutMs: 30000 })
    // Keep dependency caches and local secrets out of baseline commits without adding files to user projects.
    try {
      const excludeFile = path.join(repoPath, '.git', 'info', 'exclude')
      if (fs.existsSync(path.dirname(excludeFile))) {
        const currentExclude = fs.existsSync(excludeFile) ? fs.readFileSync(excludeFile, 'utf8') : ''
        const additions = ['node_modules/', '.env', '.env.*', '.scratch/'].filter(pattern => !currentExclude.split(/\r?\n/).includes(pattern))
        if (additions.length) fs.appendFileSync(excludeFile, (currentExclude && !currentExclude.endsWith('\n') ? '\n' : '') + additions.join('\n') + '\n')
      }
    } catch { /* best effort */ }
    if (!hasHead) {
      if (autoNew) {
        if (!fs.existsSync(path.join(repoPath, '.gitignore'))) fs.writeFileSync(path.join(repoPath, '.gitignore'), 'node_modules/\n.env\ndist/\nbuild/\n.scratch/\n*.log\n')
        if (!fs.existsSync(path.join(repoPath, 'README.md'))) fs.writeFileSync(path.join(repoPath, 'README.md'), `# ${deriveName(intent || '新项目')}\n\n${intent}\n`)
      }
      await git.run(['-C', repoPath, 'add', '-A'], { timeoutMs: 30000 })
      await git.run(['-C', repoPath, '-c', 'user.name=Mission Tower', '-c', 'user.email=mission-tower@local', 'commit', '--allow-empty', '--no-verify', '-m', 'chore: initial project baseline'], { timeoutMs: 30000 })
    }
    let defaultBranch = 'main'
    try { defaultBranch = (await git.run(['-C', repoPath, 'symbolic-ref', '--short', 'HEAD'], { timeoutMs: 15000 })).stdout.trim() || 'main' } catch { defaultBranch = 'main' }
    if (repoObj && repoObj.provider === 'local') {
      return { ...input, repoPath, repoExisting: !autoNew, repo: { ...repoObj, provider: 'local', path: repoPath, defaultBranch } }
    }
    if (input.repo && typeof input.repo === 'object') return { ...input, repoPath, repoExisting: !autoNew, repo: { ...input.repo, provider: 'local', path: repoPath, defaultBranch } }
    return { ...input, repoPath, repoExisting: !autoNew, repoProvider: 'local', repo: { provider: 'local', path: repoPath, defaultBranch } }
  }

  async runPreflight(mission) {
    const checks = []
    const add = (id, label, status, detail) => checks.push({ id, label, status, detail: truncate(detail || '', 400) })
    add('ledger', '持久账本', this.store ? 'pass' : 'fail', this.store ? this.store.filePath : '账本未打开')
    add('external-stop', '外部急停', this.externalStopActive() ? 'fail' : 'pass', this.externalStopActive() ? '检测到外部急停标记，解除前不可启动' : '未触发外部急停')
    const worker = this.workers.available()
    add('worker', 'Worker 运行时', worker.ok ? 'pass' : 'fail', worker.detail)
    add('isolation', '隔离级别', this.config.worker.isolation === 'external' ? 'pass' : 'warn', this.config.worker.isolation === 'external' ? '已声明外部信任域' : 'same-user 软隔离：仅适合本地可丢弃试点，生产自驱需独立 OS 账户/容器/VM')
    try {
      const forge = await createForge(this, mission)
      const fp = await forge.preflight()
      add('forge', '代码宿主 / Forge', fp.ok ? 'pass' : 'fail', fp.detail)
    } catch (error) { add('forge', '代码宿主 / Forge', 'fail', safeMessage(error)) }
    try {
      const rp = await this.releases.preflight(mission)
      add('experience-channel', '体验发布通道', rp.ok ? 'pass' : 'fail', rp.detail)
    } catch (error) { add('experience-channel', '体验发布通道', 'fail', safeMessage(error)) }
    add('probe', '体验探针', this.experience ? 'pass' : 'fail', this.experience ? this.experience.baseUrl() : '探针 HTTP 服务未启动')
    const hasVerify = (mission.verification?.commands || []).length > 0 || (mission.seedTasks || []).some(task => (task.acceptanceCriteria || []).some(item => item.verify))
    add('verification', '验证基线', hasVerify ? 'pass' : 'warn', hasVerify ? '存在可执行验收门禁' : '未配置可执行验证命令，将以文件存在性兜底')
    add('budget', '预算与授权', mission.budgets.dailyTokens > 0 && mission.budgets.maxParallel >= 1 ? 'pass' : 'fail', `每日 ${mission.budgets.dailyTokens} tokens / ${mission.budgets.dailyCiMinutes} CI 分钟；最高 ${mission.autonomy.maxRiskTier}`)
    const ready = checks.every(check => check.status !== 'fail')
    return { checks, ready, checkedAt: nowIso() }
  }

  async createMission(input, { launch = false } = {}) {
    await this.init()
    if (!this.store) throw new TowerError('账本不可用', 'STORE_UNAVAILABLE')
    if (!this.leader) throw new TowerError('当前实例不是 leader，不能写入控制面', 'NOT_LEADER')
    if (!input || typeof input !== 'object' || !String(input.intent || input.goal || '').trim()) throw new TowerError('请填写项目初心 / 意图', 'CHARTER_INTENT_REQUIRED')
    const prepared = await this.ensureProjectRepo(input)
    const charter = compileCharter(prepared, this.config)
    const mission = buildMissionRecord(charter, this.config)
    if (Number.isFinite(Number(input.releaseObservationWindowMs)) && Number(input.releaseObservationWindowMs) > 0) mission.releaseObservationMs = Math.min(2147483647, Math.floor(Number(input.releaseObservationWindowMs)))
    this.store.put('mission', mission.id, mission)
    this.event(mission.id, 'mission/created', { name: mission.name, charterHash: mission.charterHash, intent: mission.intent })
    const preflight = await this.runPreflight(mission)
    mission.preflight = preflight
    if (!preflight.ready) mission.status = 'needs_setup'
    let saved = this.store.put('mission', mission.id, mission)
    if (launch && preflight.ready) {
      const result = await this.launchMission(mission.id)
      saved = result.mission
      return { mission: saved, checks: result.checks, ready: result.ready }
    }
    return { mission: saved, checks: preflight.checks, ready: preflight.ready }
  }

  async launchMission(id) {
    await this.init()
    if (!this.leader) throw new TowerError('当前实例不是 leader，不能启动 Mission', 'NOT_LEADER')
    if (this.launching.has(id)) return this.launching.get(id)
    const pending = this._launchMission(id).finally(() => { this.launching.delete(id) })
    this.launching.set(id, pending)
    return pending
  }

  async _launchMission(id) {
    let mission = this.store.get('mission', id)
    if (!mission) throw new TowerError('Mission 不存在', 'MISSION_NOT_FOUND')
    if (mission.status === 'stopped') throw new TowerError('已停止的 Mission 需由人类先恢复授权', 'MISSION_STOPPED')
    if (['running', 'resting'].includes(mission.status) && mission.launchedAt) {
      return { mission, checks: mission.preflight?.checks || [], ready: true, alreadyRunning: true }
    }
    const preflight = await this.runPreflight(mission)
    if (!preflight.ready) {
      mission = this.store.update('mission', id, current => ({ ...current, preflight, status: 'needs_setup' }))
      return { mission, checks: preflight.checks, ready: false }
    }
    try {
      const forge = await createForge(this, mission)
      await forge.prepare()
    } catch (error) {
      const detail = `准备受管仓库失败：${safeMessage(error)}`
      mission = this.store.update('mission', id, current => ({ ...current, status: 'needs_setup', preflight: { ...preflight, ready: false, checks: preflight.checks.map(c => c.id === 'forge' ? { ...c, status: 'fail', detail } : c) } }))
      return { mission, checks: mission.preflight.checks, ready: false }
    }
    mission = await this.inspectPreparedRepo(mission)
    // Only publish the running state after the repository is prepared and inspected,
    // so a scheduled tick can never race the launch and materialize stale seed tasks.
    mission = this.store.update('mission', id, current => ({
      ...current, preflight, status: 'running', launchedAt: current.launchedAt || nowIso(), pausedReason: null,
      probe: { ...current.probe, enabled: true },
    }))
    this.event(id, 'mission/launched', { name: mission.name, autonomy: mission.autonomy, budgets: mission.budgets })
    if (this.config.autoTick) this.schedule(50)
    return { mission, checks: preflight.checks, ready: true }
  }

  /**
   * Inspect the prepared repository baseline to adapt a mission to an existing
   * codebase: browser-static experience if index.html exists, otherwise internal
   * verification-only mode; detect existing tests from scripts/verify.mjs or package.json.
   */
  async inspectPreparedRepo(mission) {
    if (!mission.existingProject) return mission
    const branch = mission.repo.defaultBranch || 'main'
    let sha, rootEntries
    try {
      sha = await this.gitBroker.baseSha(mission)
      const listing = await this.gitBroker.run(['-C', this.gitBroker.mirrorPath(mission), 'ls-tree', '--name-only', `refs/heads/${branch}`], { timeoutMs: 30000 })
      rootEntries = listing.stdout.split(/\r?\n/).map(item => item.trim()).filter(Boolean)
    } catch { return mission }
    let nextExperience = mission.experience
    if (!mission.experienceExplicit) {
      const hasIndex = rootEntries.includes('index.html')
      nextExperience = { ...mission.experience, type: hasIndex ? 'static-site' : 'internal', entryPath: hasIndex ? 'index.html' : '' }
    }
    let nextVerification = mission.verification
    if (!mission.verificationExplicit && (!nextVerification.commands || nextVerification.commands.length === 0)) {
      let commands = []
      for (const candidate of ['scripts/verify.mjs', 'scripts/verify.js', 'verify.mjs', 'verify.js']) {
        try { await this.gitBroker.readFileAt(mission, sha, candidate); commands = [`node ${candidate}`]; break } catch { /* not present */ }
      }
      if (commands.length === 0) {
        try {
          const pkg = JSON.parse(await this.gitBroker.readFileAt(mission, sha, 'package.json'))
          const manager = typeof pkg?.packageManager === 'string' && pkg.packageManager.trim()
            ? pkg.packageManager.split('@')[0]
            : rootEntries.includes('pnpm-lock.yaml') ? 'pnpm' : rootEntries.includes('yarn.lock') ? 'yarn' : 'npm'
          if (pkg?.scripts?.test) commands = [`${manager} test --silent`]
          else if (pkg?.scripts?.build) commands = [`${manager} run build --silent`]
        } catch { /* no package.json or no scripts */ }
      }
      if (commands.length) nextVerification = { ...nextVerification, commands }
    }
    const experienceType = nextExperience.type || 'static-site'
    const entryPath = nextExperience.entryPath || 'index.html'
    const commands = nextVerification.commands || []
    const seeds = (mission.seedTasks || []).map(seed => {
      if (!seed.auto) return seed
      const existingCriteria = Array.isArray(seed.acceptanceCriteria) ? seed.acceptanceCriteria : []
      const reuseId = (textValue, verify) => existingCriteria.find(item => item?.text === textValue && JSON.stringify(item?.verify) === JSON.stringify(verify))?.id || newId('ac')
      const acceptance = []
      for (const command of commands) {
        const verify = { type: 'command', command, timeoutMs: 60000 }
        acceptance.push({ id: reuseId(`验收命令通过：${command}`, verify), text: `验收命令通过：${command}`, verify })
      }
      if (acceptance.length === 0) {
        if (experienceType === 'internal' || experienceType === 'none') {
          const verify = { type: 'fileChanged', minFiles: 1 }
          acceptance.push({ id: reuseId('产生有效的文件改动并通过现有项目验证', verify), text: '产生有效的文件改动并通过现有项目验证', verify })
        } else {
          const verify = { type: 'fileExists', path: entryPath }
          acceptance.push({ id: reuseId(`交付的体验面包含可访问入口 ${entryPath}`, verify), text: `交付的体验面包含可访问入口 ${entryPath}`, verify })
        }
      }
      const title = mission.existingProject ? `优化：${truncate(mission.intent, 60)}` : seed.title
      const description = seed.description
      const next = { ...seed, title, acceptanceCriteria: acceptance }
      return JSON.stringify(next) === JSON.stringify(seed) ? seed : next
    })
    const changed = JSON.stringify(nextExperience) !== JSON.stringify(mission.experience) || JSON.stringify(nextVerification) !== JSON.stringify(mission.verification) || JSON.stringify(seeds) !== JSON.stringify(mission.seedTasks)
    if (!changed) return mission
    const updated = this.store.update('mission', mission.id, current => ({
      ...current, experience: nextExperience, verification: nextVerification, seedTasks: seeds,
      derived: { experience: nextExperience, verification: nextVerification, seedTasks: seeds, inspectedAt: nowIso() },
    }))
    this.event(mission.id, 'repo/inspected', { existingProject: true, experienceType, verificationCommands: commands })
    return updated
  }

  async createDemoMission() {
    await this.init()
    if (!this.store) throw new TowerError('账本不可用', 'STORE_UNAVAILABLE')
    if (!this.leader) throw new TowerError('当前实例不是 leader，不能写入控制面', 'NOT_LEADER')
    const repoDir = await prepareDemoRepo(this)
    const input = demoCharterInput(repoDir)
    return this.createMission(input, { launch: true })
  }

  async emergency({ missionId = null, action } = {}) {
    await this.init()
    if (!this.leader) throw new TowerError('当前实例不是 leader，不能执行急停', 'NOT_LEADER')
    if (!['pause', 'resume', 'stop'].includes(action)) throw new TowerError('不支持的操作', 'EMERGENCY_INVALID')
    const missions = this.store.list('mission').filter(m => !missionId || m.id === missionId)
    if (missionId && missions.length === 0) throw new TowerError('Mission 不存在', 'MISSION_NOT_FOUND')
    for (const mission of missions) {
      if (action === 'pause' && !['running', 'resting'].includes(mission.status)) continue
      if (action === 'resume' && !(mission.launchedAt && ['paused', 'resting', 'stopped'].includes(mission.status))) continue
      if (action === 'stop' && mission.status === 'stopped') continue
      const status = action === 'pause' ? 'paused' : action === 'stop' ? 'stopped' : 'running'
      const at = nowIso()
      this.store.update('mission', mission.id, current => ({
        ...current, status, pausedReason: action === 'pause' ? 'human' : action === 'resume' ? null : current.pausedReason,
        humanInterventions: (current.humanInterventions || 0) + 1, lastHumanActionAt: at,
        ...(action === 'resume' ? { breakerState: 'closed', breakerReason: '', failureBreakerAckAt: at } : {}),
      }))
      this.event(mission.id, `emergency/${action}`, { action })
      if (action !== 'resume') this.abortMissionWork(mission.id, action === 'stop' ? '人工急停：停止全部' : '人工暂停自治')
    }
    return this.getSnapshot({ missionId: missionId || undefined })
  }

  async tick() {
    if (!this.store || this.runtime.stopped) return this.getSnapshot()
    if (this.runtime.ticking) return this.getSnapshot()
    this.runtime.ticking = true
    try {
      if (!this.leader) {
        // After a crash/restart the previous process's lease may still be unexpired.
        // Retry on every tick so this Host takes over as soon as the TTL elapses.
        this.leader = this.store.acquireLease('host:leader', this.instanceId, 12000)
        this.runtime.leader = this.leader
        if (this.leader) this.log('info', '已获取 leader 租约，开始推进自治调度')
      }
      if (this.leader) {
        const renewed = this.store.renewLease('host:leader', this.instanceId, 12000)
        if (!renewed) {
          this.leader = false
          this.runtime.leader = false
          this.abortAllWork('leader 租约丢失，中止在途工作')
          this.log('warn', 'leader 租约丢失，停止推进调度')
          return this.getSnapshot()
        }
      }
      if (!this.leader) return this.getSnapshot()
      this.store.purgeExpiredLeases()
      const lastPrune = this.store.metaGet('signals:lastPrune', 0)
      if (Date.now() - Number(lastPrune || 0) > 3600000) {
        this.store.pruneSignals(new Date(Date.now() - this.config.experience.rawRetentionDays * 86400000).toISOString())
        this.store.metaSet('signals:lastPrune', Date.now())
      }
      const lastBackup = Number(this.store.metaGet('backup:lastAt', 0) || 0)
      const lastBackupAttempt = Number(this.store.metaGet('backup:lastAttemptAt', 0) || 0)
      if (Date.now() - lastBackup > 24 * 3600000 && Date.now() - lastBackupAttempt > 3600000) {
        this.store.metaSet('backup:lastAttemptAt', Date.now())
        try {
          await this.createBackup('auto')
          this.store.metaSet('backup:lastAt', Date.now())
        } catch (error) { this.log('warn', `自动备份失败：${safeMessage(error)}`) }
      }
      const external = this.externalStopActive()
      this.runtime.externalStop = external
      if (external) {
        this.abortAllWork('外部急停已触发，中止在途工作')
      } else {
        const workerState = this.workers.available()
        this.runtime.workerAvailable = workerState.ok
        this.runtime.workerDetail = workerState.detail
        const missions = this.store.list('mission')
        for (let mission of missions) {
          if (mission.status === 'paused' && mission.pausedReason === 'budget' && !budgetStatus(mission, this.store).exceeded) {
            mission = this.store.update('mission', mission.id, current => ({ ...current, status: 'running', pausedReason: null, breakerState: 'closed', breakerReason: '', failureBreakerAckAt: nowIso() }))
            this.event(mission.id, 'budget/resumed', {})
          }
          if (!['running', 'resting'].includes(mission.status)) continue
          this.recoverLostAttempts(mission)
          this.checkBreaker(mission)
          mission = this.store.get('mission', mission.id)
          if (!['running', 'resting'].includes(mission.status)) continue
          this.checkFailureBreaker(mission)
          mission = this.store.get('mission', mission.id)
          if (!['running', 'resting'].includes(mission.status)) continue
          this.evaluateReleases(mission)
          mission = this.store.get('mission', mission.id)
          this.strategy.analyze(mission)
          this.strategy.ensureTasks(mission)
          this.resumeContinuable(mission)
          this.updateRest(this.store.get('mission', mission.id))
        }
        this.dispatch()
      }
      this.runtime.tickCount += 1
      this.runtime.lastTickAt = nowIso()
      this.runtime.lastError = null
    } catch (error) {
      this.runtime.lastError = safeMessage(error)
      this.log('warn', `tick error: ${this.runtime.lastError}`)
    } finally {
      this.runtime.ticking = false
    }
    return this.getSnapshot()
  }

  checkBreaker(mission) {
    const budget = budgetStatus(mission, this.store)
    if (budget.exceeded) {
      this.store.update('mission', mission.id, current => ({ ...current, status: 'paused', pausedReason: 'budget', breakerState: 'open', breakerReason: budget.reason }))
      this.event(mission.id, 'budget/exceeded', { reason: budget.reason, spentTokens: budget.spentTokens, spentCiMinutes: budget.spentCiMinutes })
      this.abortMissionWork(mission.id, '预算熔断，中止在途工作')
    }
  }

  checkFailureBreaker(mission) {
    const threshold = Number(mission.stopConditions?.maxConsecutiveFailures) || 3
    const tasks = this.store.list('task', { missionId: mission.id })
      .slice().sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))
    const acknowledgedAt = Date.parse(mission.failureBreakerAckAt || 0) || 0
    let streak = 0
    for (const task of tasks) {
      if (Date.parse(task.updatedAt || 0) <= acknowledgedAt) break
      if (['blocked', 'failed'].includes(task.state)) streak += 1
      else break
    }
    if (streak >= threshold) {
      this.store.update('mission', mission.id, current => ({
        ...current, status: 'paused', pausedReason: 'failures', breakerState: 'open', breakerReason: `连续 ${streak} 个任务受阻/失败`,
      }))
      this.event(mission.id, 'breaker/consecutive_failures', { streak, threshold })
      this.abortMissionWork(mission.id, '连续失败熔断')
    }
  }

  recoverLostAttempts(mission) {
    const tasks = this.store.list('task', { missionId: mission.id, status: 'building' })
    for (const task of tasks) {
      if (this.active.has(task.id)) continue
      const attempt = task.currentAttemptId ? this.store.get('attempt', task.currentAttemptId) : null
      if (attempt) this.store.update('attempt', attempt.id, att => ({ ...att, state: 'lost', error: 'Host 重启或 Worker 中断，租约已失效', finishedAt: nowIso() }))
      const exhausted = (task.attemptCount || 0) >= (task.maxAttempts || 2)
      this.store.update('task', task.id, current => ({ ...current, state: exhausted ? 'blocked' : 'ready', lastError: 'Worker 中断，已按租约回收', changeId: null }))
      this.event(mission.id, exhausted ? 'task/blocked' : 'task/retry', { taskId: task.id, reason: 'attempt_lost' })
    }
  }

  resumeContinuable(mission) {
    const tasks = this.store.list('task', { missionId: mission.id })
    for (const task of tasks) {
      if (!RESUME_STATES.includes(task.state) || this.active.has(task.id)) continue
      this.launchContinuation(task.id)
    }
  }

  launchContinuation(taskId) {
    if (this.active.has(taskId)) return
    const promise = this.advanceTask(taskId).catch(error => this.log('warn', `advance ${taskId}: ${safeMessage(error)}`)).finally(() => {
      this.active.delete(taskId)
      this.attemptControllers.delete(taskId)
    })
    this.active.set(taskId, promise)
  }

  updateRest(mission) {
    if (!mission || !['running', 'resting'].includes(mission.status)) return
    const tasks = this.store.list('task', { missionId: mission.id })
    const taskIds = new Set(tasks.map(task => task.id))
    const busy = tasks.some(task => ['ready', ...ACTIVE_STATES, 'observing'].includes(task.state)) || [...this.active.keys()].some(id => taskIds.has(id))
    const openFindings = this.store.list('finding', { missionId: mission.id }).some(finding => finding.status === 'open')
    const shouldRun = busy || openFindings
    if (shouldRun && mission.status === 'resting') {
      this.store.update('mission', mission.id, current => ({ ...current, status: 'running' }))
      this.event(mission.id, 'mission/resumed', { reason: '有新就绪工作' })
    } else if (!shouldRun && mission.status === 'running') {
      this.store.update('mission', mission.id, current => ({ ...current, status: 'resting' }))
      this.event(mission.id, 'mission/resting', { reason: '没有达到证据门槛的就绪工作' })
    }
  }

  dispatch() {
    const missions = this.store.list('mission', { status: 'running' })
    for (const mission of missions) {
      if (this.store.get('mission', mission.id)?.status !== 'running') continue
      // Hold new work while a release is inside its observation window, so guardrail
      // regressions can roll back and adjust autonomy before more changes start.
      if (this.store.list('release', { missionId: mission.id, status: 'observing' }).length > 0) continue
      const budget = budgetStatus(mission, this.store)
      if (budget.exceeded) continue
      const estimatedTokens = Math.max(1, Number(this.config.worker.estimatedTokensPerAttempt) || 4000)
      let reservedTokens = 0
      const tasks = this.store.list('task', { missionId: mission.id })
      let activeCount = tasks.filter(task => ACTIVE_STATES.includes(task.state)).length + [...this.active.keys()].filter(id => tasks.some(task => task.id === id && !ACTIVE_STATES.includes(task.state))).length
      const ready = tasks.filter(task => task.state === 'ready').sort((a, b) => (b.priority || 0) - (a.priority || 0) || String(a.createdAt).localeCompare(String(b.createdAt)))
      for (const task of ready) {
        if (activeCount >= (mission.budgets.maxParallel || 2)) break
        if (!riskAllowed(task.riskTier, mission.autonomy.currentAllowance.riskTier)) {
          this.parkTask(task, mission, `风险等级 ${task.riskTier} 超出当前自治授权 ${mission.autonomy.currentAllowance.riskTier}`)
          continue
        }
        if (this.active.has(task.id)) continue
        // Reserve estimated model spend before dispatch; never start more parallel work than the remaining budget can cover.
        if (budget.remainingTokens - reservedTokens < estimatedTokens) break
        activeCount += 1
        reservedTokens += estimatedTokens
        this.beginAttempt(task.id)
      }
    }
  }

  beginAttempt(taskId) {
    if (this.active.has(taskId)) return
    const task = this.store.get('task', taskId)
    if (!task || task.state !== 'ready') return
    const mission = this.store.get('mission', task.missionId)
    if (!mission) return
    const attemptCount = (task.attemptCount || 0) + 1
    const attemptId = newId('att')
    this.store.tx(() => {
      this.store.update('task', taskId, current => ({ ...current, state: 'building', attemptCount, currentAttemptId: attemptId, lastError: null, changeId: null }))
      this.store.put('attempt', attemptId, {
        id: attemptId, missionId: mission.id, taskId, generation: attemptCount, state: 'running',
        startedAt: nowIso(), leaseExpiresAt: nowIso(Date.now() + this.config.worker.timeoutMs + 60000), finishedAt: null,
      })
      this.event(mission.id, 'task/attempt_started', { taskId, attemptId, generation: attemptCount })
    })
    this.attemptControllers.set(taskId, new AbortController())
    this.launchContinuation(taskId)
  }

  async advanceTask(taskId) {
    for (let step = 0; step < 8; step += 1) {
      const task = this.store.get('task', taskId)
      if (!task) return
      const mission = this.store.get('mission', task.missionId)
      if (!this.isMissionActive(mission)) return
      if (!riskAllowed(task.riskTier, mission.autonomy?.currentAllowance?.riskTier)) {
        this.parkTask(task, mission, `风险等级 ${task.riskTier} 超出当前自治授权 ${mission.autonomy?.currentAllowance?.riskTier || '未知'}`)
        return
      }
      if (task.state === 'building') {
        await this.runBuild(task)
        if (this.store.get('task', taskId)?.state === 'building') return
        continue
      }
      if (task.state === 'verifying') {
        await this.runVerify(task)
        if (this.store.get('task', taskId)?.state === 'verifying') return
        continue
      }
      if (task.state === 'merge_queued') {
        await this.runMerge(task)
        if (this.store.get('task', taskId)?.state === 'merge_queued') return
        continue
      }
      if (task.state === 'releasing') { await this.runRelease(task); return }
      return
    }
  }

  failAttempt(task, mission, attemptId, state, message, taskState = 'blocked') {
    if (attemptId) this.store.update('attempt', attemptId, att => ({ ...att, state, error: truncate(message, 800), finishedAt: nowIso() }))
    this.store.update('task', task.id, current => ({ ...current, state: taskState, lastError: truncate(message, 800) }))
    this.event(mission.id, taskState === 'ready' ? 'task/retry' : 'task/blocked', { taskId: task.id, reason: truncate(message, 400) })
  }

  /** Abort an in-flight worker attempt without consuming retry budget (pause/stop/kill-safe). */
  abortAttempt(task, mission, attemptId, message) {
    if (attemptId) { try { this.store.update('attempt', attemptId, att => ({ ...att, state: 'aborted', error: truncate(message, 800), finishedAt: nowIso() })) } catch { /* attempt may be gone */ } }
    try {
      this.store.update('task', task.id, current => ({
        ...current, state: 'ready', attemptCount: Math.max(0, (current.attemptCount || 1) - 1),
        currentAttemptId: null, changeId: null, lastError: truncate(message, 800),
      }))
    } catch { /* task may no longer exist */ }
    this.event(mission.id, 'task/aborted', { taskId: task.id, reason: truncate(message, 300) })
  }

  async runBuild(task) {
    const mission = this.store.get('mission', task.missionId)
    const attempt = this.store.get('attempt', task.currentAttemptId)
    if (!mission || !attempt) { this.failAttempt(task, mission || { id: task.missionId }, task.currentAttemptId, 'lost', '任务或 Attempt 缺失'); return }
    let worktree
    try {
      this.ensureActive(task, '准备工作树与启动 Worker')
      const forge = await createForge(this, mission)
      await forge.prepare()
      const wt = await this.gitBroker.createWorktree(mission, task, attempt.id)
      worktree = wt.worktreePath
      const currentAttempt = this.store.update('attempt', attempt.id, att => ({ ...att, worktree: wt.worktreePath, branch: wt.branch, baseSha: wt.baseSha }))
      await this.gitBroker.prepareNodeDependencies(mission, worktree)
      this.ensureActive(task, '启动 Worker')
      const signal = this.attemptControllers.get(task.id)?.signal
      const result = await this.workers.runAttempt({ mission, task, worktree, attempt: currentAttempt, onLog: () => {}, signal })
      const tokens = Math.max(1, Math.round(result.usage?.tokens || this.config.worker.estimatedTokensPerAttempt))
      this.store.addLedger(mission.id, { unit: 'tokens', amount: tokens, ref: attempt.id, data: { taskId: task.id } })
      this.store.update('attempt', attempt.id, att => ({ ...att, usage: { tokens }, summary: truncate(result.text, 2000) }))
      if (signal?.aborted) { this.abortAttempt(task, mission, attempt.id, 'Worker 已按暂停/急停中止'); return }
      if (!result.ok) {
        const retry = (task.attemptCount || 0) < (task.maxAttempts || 2)
        this.failAttempt(task, mission, attempt.id, 'failed', `Worker 未正常完成（${result.stopReason || 'unknown'}）${result.error ? ': ' + result.error : ''}`, retry ? 'ready' : 'blocked')
        return
      }
      let change
      try {
        this.ensureActive(task, '提交 Worker 变更')
        const commit = await this.gitBroker.collectAndCommit(mission, task, currentAttempt, worktree, wt.branch)
        if (!commit.changed) {
          const retry = (task.attemptCount || 0) < (task.maxAttempts || 2)
          this.failAttempt(task, mission, attempt.id, 'rejected', 'Worker 未产生任何文件改动', retry ? 'ready' : 'blocked')
          return
        }
        const changeId = newId('chg')
        change = this.store.put('change', changeId, {
          id: changeId, missionId: mission.id, taskId: task.id, attemptId: attempt.id, taskTitle: task.title,
          provider: mission.repo.provider, branch: commit.branch, baseRef: mission.repo.defaultBranch || 'main', baseSha: commit.baseSha,
          headSha: commit.headSha, files: commit.files, deletedFiles: commit.deletedFiles || [], diffStat: commit.diffStat, numstat: commit.numstat, diffHash: commit.diffHash,
          state: 'committed', prState: null, prNumber: null, prUrl: null, verification: null, evidence: null,
        })
        this.store.update('attempt', attempt.id, att => ({ ...att, state: 'accepted', finishedAt: nowIso() }))
        this.store.update('task', task.id, current => ({ ...current, state: 'verifying', changeId, lastError: null }))
        this.event(mission.id, 'change/created', { changeId, taskId: task.id, headSha: commit.headSha, files: commit.files })
      } catch (error) {
        if (String(error?.code || '').startsWith('POLICY_')) {
          this.failAttempt(task, mission, attempt.id, 'rejected', safeMessage(error), 'blocked')
          return
        }
        throw error
      }
    } catch (error) {
      if (error?.parkedSafe) return
      if (error?.pauseSafe || error?.code === 'MISSION_INACTIVE' || error?.code === 'ABORTED') {
        this.abortAttempt(task, mission, attempt.id, safeMessage(error))
        return
      }
      const retry = (task.attemptCount || 0) < (task.maxAttempts || 2)
      this.failAttempt(task, mission, attempt.id, 'error', safeMessage(error), retry ? 'ready' : 'blocked')
    } finally {
      if (worktree) await this.gitBroker.removeWorktree(mission, worktree).catch(() => {})
    }
  }

  async runVerify(task) {
    const mission = this.store.get('mission', task.missionId)
    const change = this.store.get('change', task.changeId)
    if (!mission || !change) { this.failAttempt(task, mission || { id: task.missionId }, null, 'lost', '变更记录缺失'); return }
    try {
      this.ensureActive(task, '开始独立验证')
      this.store.addLedger(mission.id, { unit: 'ci_minutes', amount: 1, ref: task.id, data: { changeId: change.id } })
      const evidence = await this.verifier.verify(mission, task, change)
      this.store.update('change', change.id, current => ({ ...current, evidence, verification: evidence.passed ? 'passed' : 'failed' }))
      if (!evidence.passed) {
        const failed = evidence.gates.filter(gate => !gate.passed).map(gate => gate.label).join('；')
        this.store.update('change', change.id, current => ({ ...current, state: 'rejected' }))
        if (task.currentAttemptId) {
          try { this.store.update('attempt', task.currentAttemptId, att => ({ ...att, state: 'rejected', finishedAt: nowIso(), error: truncate(`独立验证未通过：${failed}`, 800) })) } catch { /* attempt may be gone */ }
        }
        this.event(mission.id, 'task/verification_failed', { taskId: task.id, changeId: change.id, failed: truncate(failed, 400) })
        const retry = (task.attemptCount || 0) < (task.maxAttempts || 2)
        this.store.update('task', task.id, current => ({ ...current, state: retry ? 'ready' : 'blocked', lastError: truncate(`独立验证未通过：${failed}`, 800), changeId: null, currentAttemptId: null }))
        this.event(mission.id, retry ? 'task/retry' : 'task/blocked', { taskId: task.id, reason: 'verification_failed' })
        return
      }
      this.ensureActive(task, '创建 PR / 变更单')
      const forge = await createForge(this, mission)
      const pr = await forge.openChangeRequest(change, task, evidence)
      this.store.update('change', change.id, current => ({
        ...current, state: 'open', prState: 'open', prNumber: pr.number, prUrl: pr.url, provider: pr.provider,
        reporterCheck: pr.reporterCheck || null, openedAt: nowIso(), mergeAttempts: 0,
      }))
      this.store.update('task', task.id, current => ({ ...current, state: 'merge_queued', lastError: null }))
      this.event(mission.id, 'task/verified', { taskId: task.id, changeId: change.id, headSha: change.headSha, gates: evidence.gates.map(g => ({ id: g.id, passed: g.passed })) })
      this.event(mission.id, 'change/opened', { changeId: change.id, prUrl: pr.url, headSha: change.headSha })
    } catch (error) {
      if (error?.parkedSafe) return
      if (error?.pauseSafe || error?.code === 'MISSION_INACTIVE') return
      if (error?.code === 'REPORTER_CHECK_FAILED') {
        const attempts = (Number(change.prReporterAttempts) || 0) + 1
        this.store.update('change', change.id, current => ({ ...current, prReporterAttempts: attempts }))
        if (attempts < 3) {
          this.store.update('task', task.id, current => ({ ...current, state: 'verifying', lastError: truncate(`签发验证检查失败，将自动重试：${safeMessage(error)}`, 800) }))
          this.event(mission.id, 'task/reporter_retry', { taskId: task.id, changeId: change.id, attempt: attempts, detail: truncate(safeMessage(error), 300) })
          return
        }
      }
      this.store.update('task', task.id, current => ({ ...current, state: 'blocked', lastError: truncate(`验证/建单失败：${safeMessage(error)}`, 800) }))
      this.event(mission.id, 'task/blocked', { taskId: task.id, reason: 'verify_or_open_failed', detail: truncate(safeMessage(error), 400) })
    }
  }

  finalizeMerged(mission, task, change, sha) {
    let emitEvent = false
    this.store.tx(() => {
      const currentChange = this.store.get('change', change.id)
      if (!currentChange) throw new TowerError('变更记录缺失', 'CHANGE_NOT_FOUND')
      const currentTask = this.store.get('task', task.id)
      if (!currentTask) throw new TowerError('任务记录缺失', 'TASK_NOT_FOUND')
      if (!currentChange.mergeFinalizedAt) {
        this.store.update('change', change.id, current => ({ ...current, state: 'merged', prState: 'merged', mergedAt: current.mergedAt || nowIso(), mergedSha: sha, mergeFinalizedAt: nowIso() }))
        emitEvent = true
      } else if (currentChange.mergedSha !== sha) {
        this.store.update('change', change.id, current => ({ ...current, mergedSha: sha }))
      }
      if (currentTask.state !== 'releasing') this.store.update('task', task.id, current => ({ ...current, state: 'releasing', lastError: null }))
    })
    if (emitEvent) this.event(mission.id, 'change/merged', { changeId: change.id, taskId: task.id, mergedSha: sha, headSha: change.headSha, reconciled: true })
  }

  async runMerge(task) {
    const mission = this.store.get('mission', task.missionId)
    const change = this.store.get('change', task.changeId)
    if (!mission || !change) { this.failAttempt(task, mission || { id: task.missionId }, null, 'lost', '变更记录缺失'); return }
    this.ensureActive(task, '合并入队')
    const repoKey = `${mission.repo.provider}:${mission.repo.path || mission.repo.slug}`
    if (!this.store.acquireLease(`merge:${repoKey}`, this.instanceId, 30000, mission.id)) return
    try {
      this.ensureActive(task, '执行合并')
      const forge = await createForge(this, mission)
      // Reconcile before any write; never send a merge when the PR state cannot be confirmed.
      try {
        const existing = await forge.getPullRequest(change)
        if (existing?.merged) {
          if (existing.headSha !== change.headSha || existing.baseRef !== change.baseRef) throw new TowerError('PR 的 head/base 已偏离已验证变更', 'MERGE_STALE')
          this.finalizeMerged(mission, task, change, existing.mergeCommitSha || existing.sha || change.headSha)
          this.event(mission.id, 'outbox/confirmed', { kind: 'merge', key: `merge:${change.id}:${change.headSha}`, resultSha: existing.mergeCommitSha || change.headSha, reconciled: true })
          return
        }
      } catch (error) {
        if (error?.code === 'MERGE_STALE') throw error
        if (change.prNumber || mission.repo.provider === 'github') throw new TowerError(`无法确认 PR 状态，暂缓合并：${safeMessage(error)}`, 'MERGE_UNKNOWN')
      }
      this.ensureActive(task, '执行合并')
      this.event(mission.id, 'outbox/intent', { kind: 'merge', key: `merge:${change.id}:${change.headSha}`, expectedHeadSha: change.headSha })
      const result = await forge.mergeChangeRequest(change, { expectedHeadSha: change.headSha })
      if (!result.merged) throw new TowerError('合并没有被确认', 'MERGE_UNCONFIRMED')
      this.finalizeMerged(mission, task, change, result.sha)
      this.event(mission.id, 'outbox/confirmed', { kind: 'merge', key: `merge:${change.id}:${change.headSha}`, resultSha: result.sha })
    } catch (error) {
      if (error?.parkedSafe) return
      if (error?.pauseSafe || error?.code === 'MISSION_INACTIVE') return
      const message = safeMessage(error, 600)
      const code = error?.code || 'MERGE_FAILED'
      if (code === 'MERGE_BEHIND') {
        const retry = (task.attemptCount || 0) < (task.maxAttempts || 2)
        this.store.update('change', change.id, current => ({ ...current, state: 'superseded', mergeNote: '目标分支已前进，自动重试' }))
        this.store.update('task', task.id, current => ({ ...current, state: retry ? 'ready' : 'blocked', changeId: null, currentAttemptId: null, lastError: retry ? '目标分支已前进，将基于最新基线自动重试' : '目标分支反复前进，达到尝试上限' }))
        this.event(mission.id, retry ? 'task/retry' : 'task/blocked', { taskId: task.id, reason: 'merge_behind' })
        return
      }
      let reconciled = null
      let readbackFailed = false
      try {
        const forge = await createForge(this, mission)
        reconciled = await forge.getPullRequest(change)
      } catch { readbackFailed = true }
      if (reconciled?.merged) {
        if (reconciled.headSha !== change.headSha || reconciled.baseRef !== change.baseRef) {
          this.store.update('task', task.id, current => ({ ...current, state: 'blocked', lastError: '合并对账发现 PR 的 head/base 与已验证变更不一致（MERGE_STALE）' }))
          this.event(mission.id, 'merge/failed', { taskId: task.id, changeId: change.id, code: 'MERGE_STALE', detail: 'PR head/base 偏离已验证变更' })
          return
        }
        this.finalizeMerged(mission, task, change, reconciled.mergeCommitSha || reconciled.sha || change.headSha)
        this.event(mission.id, 'outbox/confirmed', { kind: 'merge', key: `merge:${change.id}:${change.headSha}`, resultSha: reconciled.mergeCommitSha || change.headSha, reconciled: true })
        return
      }
      const attempts = (change.mergeAttempts || 0) + 1
      this.store.update('change', change.id, current => ({ ...current, mergeAttempts: attempts }))
      this.event(mission.id, 'outbox/failed', { kind: 'merge', key: `merge:${change.id}:${change.headSha}`, code, detail: truncate(message, 400) })
      if ((['MERGE_UNKNOWN', 'MERGE_UNCONFIRMED'].includes(code) || readbackFailed) && attempts < 3) {
        this.store.update('task', task.id, current => ({ ...current, state: 'merge_queued', lastError: truncate(`合并结果未知，等待下一次对账：${message}`, 800) }))
        this.event(mission.id, 'merge/unknown', { taskId: task.id, changeId: change.id, code, attempt: attempts, detail: truncate(message, 300) })
        return
      }
      this.store.update('task', task.id, current => ({ ...current, state: 'blocked', lastError: truncate(`合并不通过：${message}`, 800) }))
      this.event(mission.id, 'merge/failed', { taskId: task.id, changeId: change.id, code, detail: truncate(message, 400) })
    } finally {
      this.store.releaseLease(`merge:${repoKey}`, this.instanceId)
    }
  }

  async runRelease(task) {
    const mission = this.store.get('mission', task.missionId)
    const change = this.store.get('change', task.changeId)
    if (!mission || !change) return
    if (mission.experience?.type === 'internal' || mission.experience?.type === 'none' || task.riskTier === 'R0') {
      this.ensureActive(task, '关闭内部交付任务')
      return this.strategy.onTaskClosed(mission, this.store.get('task', task.id), 'delivered_internal')
    }
    this.ensureActive(task, '部署体验制品')
    const releaseLock = `release:${mission.id}`
    if (!this.store.acquireLease(releaseLock, this.instanceId, 120000, mission.id)) return
    try {
      this.ensureActive(task, '部署体验制品')
      // Crash reconciliation: a previous deploy may have created the release/pointer before the task state was recorded.
      const existing = this.store.list('release', { missionId: mission.id }).find(rel => rel.taskId === task.id || rel.changeId === change.id)
      if (existing) {
        this.store.update('change', change.id, current => current.state === 'released' && current.releaseId === existing.id ? current : ({ ...current, state: 'released', releaseId: existing.id }))
        this.store.update('task', task.id, current => current.state === 'observing' && current.releaseId === existing.id ? current : ({ ...current, state: 'observing', releaseId: existing.id }))
        return
      }
      if (this.store.list('release', { missionId: mission.id, status: 'observing' }).length > 0) return
      this.event(mission.id, 'outbox/intent', { kind: 'release:deploy', key: `release:${task.id}:${change.headSha}`, headSha: change.headSha })
      const release = await this.releases.deploy(mission, task, change)
      this.store.update('change', change.id, current => ({ ...current, state: 'released', releaseId: release.id }))
      this.store.update('task', task.id, current => ({ ...current, state: 'observing', releaseId: release.id }))
      this.event(mission.id, 'task/observing', { taskId: task.id, releaseId: release.id })
      this.event(mission.id, 'outbox/confirmed', { kind: 'release:deploy', key: `release:${task.id}:${change.headSha}`, releaseId: release.id })
    } catch (error) {
      if (error?.parkedSafe) return
      if (error?.pauseSafe || error?.code === 'MISSION_INACTIVE') return
      this.store.update('task', task.id, current => ({ ...current, state: 'blocked', lastError: truncate(`发布失败：${safeMessage(error)}`, 800) }))
      this.event(mission.id, 'release/failed', { taskId: task.id, changeId: change.id, detail: truncate(safeMessage(error), 400) })
    } finally {
      this.store.releaseLease(releaseLock, this.instanceId)
    }
  }

  evaluateReleases(mission) {
    const observing = this.store.list('release', { missionId: mission.id, status: 'observing' })
    for (const release of observing) {
      if (Date.parse(release.observationUntil) > Date.now()) continue
      const evaluation = this.analytics.evaluateRelease(mission, release)
      const task = this.store.get('task', release.taskId)
      if (evaluation.violated) {
        const reason = evaluation.violations.map(v => `${v.label}=${v.value} 超过限制 ${v.limit}`).join('；')
        let restoredReleaseId = null
        if (this.config.release.rollbackOnGuardrail) {
          this.releases.rollback(mission, release, reason)
          restoredReleaseId = this.releases.readPointer(mission).releaseId || null
          this.store.update('release', release.id, rel => ({ ...rel, metrics: evaluation.metrics, sampleCount: evaluation.sampleCount, violations: evaluation.violations }))
        } else {
          const pointer = this.releases.readPointer(mission)
          if (pointer.releaseId === release.id) restoredReleaseId = release.previousReleaseId || null
          this.store.update('release', release.id, rel => ({
            ...rel, status: 'failed', verdict: 'failed', endedAt: nowIso(), metrics: evaluation.metrics, sampleCount: evaluation.sampleCount, violations: evaluation.violations,
          }))
        }
        if (task) this.strategy.onTaskClosed(mission, this.store.get('task', task.id), 'rolled_back')
        this.downgradeAllowance(mission, reason)
        this.store.addEvent(mission.id, 'release/observed', { releaseId: release.id, taskId: release.taskId, verdict: this.config.release.rollbackOnGuardrail ? 'rolled_back' : 'failed', metrics: evaluation.metrics, violations: evaluation.violations, restoredReleaseId })
        continue
      }
      const minSamples = Number(this.config.release.minSampleSignals) || 0
      if (evaluation.sampleCount < minSamples) {
        this.releases.promote(mission, release, 'inconclusive')
        this.store.update('release', release.id, rel => ({ ...rel, metrics: evaluation.metrics, sampleCount: evaluation.sampleCount, verdict: 'inconclusive' }))
        this.store.addEvent(mission.id, 'release/observed', { releaseId: release.id, taskId: release.taskId, verdict: 'inconclusive', metrics: evaluation.metrics, reason: `样本不足（${evaluation.sampleCount}/${minSamples}）` })
        if (task) this.strategy.onTaskClosed(mission, this.store.get('task', task.id), 'inconclusive')
        continue
      }
      this.releases.promote(mission, release, 'adopted')
      this.store.update('release', release.id, rel => ({ ...rel, metrics: evaluation.metrics, sampleCount: evaluation.sampleCount }))
      this.store.addEvent(mission.id, 'release/observed', { releaseId: release.id, taskId: release.taskId, verdict: 'adopted', metrics: evaluation.metrics })
      if (task) this.strategy.onTaskClosed(mission, this.store.get('task', task.id), 'adopted')
      this.maybeRamp(mission)
    }
  }

  maybeRamp(mission) {
    if (!mission.autonomy?.autoRamp) return
    const current = mission.autonomy.currentAllowance || { riskTier: mission.autonomy.initialRiskTier || 'R1', exposurePercent: 100, rampSuccesses: 0 }
    const maxTier = mission.autonomy.maxRiskTier || 'R1'
    const next = { ...current, exposurePercent: Math.min(current.exposurePercent ?? 100, mission.autonomy.maxExposurePercent || 100), rampSuccesses: (current.rampSuccesses || 0) + 1 }
    const needed = mission.autonomy.rampSuccessesNeeded || 2
    if (next.rampSuccesses >= needed) {
      if (RISK_ORDER[next.riskTier] < RISK_ORDER[maxTier]) {
        next.riskTier = next.riskTier === 'R0' ? 'R1' : 'R2'
        next.rampSuccesses = 0
        this.event(mission.id, 'autonomy/ramped', { riskTier: next.riskTier, exposurePercent: next.exposurePercent, reason: '预注册证据达标，自动升档' })
      } else if ((next.exposurePercent || 0) < (mission.autonomy.maxExposurePercent || 100)) {
        next.exposurePercent = Math.min(mission.autonomy.maxExposurePercent || 100, (next.exposurePercent || 100) + 25)
        next.rampSuccesses = 0
        this.event(mission.id, 'autonomy/ramped', { riskTier: next.riskTier, exposurePercent: next.exposurePercent, reason: '预注册证据达标，自动扩大暴露' })
      }
    }
    this.store.update('mission', mission.id, record => ({ ...record, autonomy: { ...record.autonomy, currentAllowance: next } }))
    // Tasks parked solely because they exceeded the previous allowance may resume
    // once pre-registered evidence raises the allowance within the charter ceiling.
    for (const task of this.store.list('task', { missionId: mission.id })) {
      if (task.state !== 'parked' || !riskAllowed(task.riskTier, next.riskTier)) continue
      this.store.update('task', task.id, current => ({ ...current, state: 'ready', lastError: null, currentAttemptId: null }))
      this.store.delete('gap', `gap_${task.id}`)
      this.event(mission.id, 'task/unparked', { taskId: task.id, riskTier: task.riskTier, allowance: next.riskTier })
    }
  }

  downgradeAllowance(mission, reason) {
    const current = mission.autonomy.currentAllowance || { riskTier: mission.autonomy.initialRiskTier || 'R1', exposurePercent: 100, rampSuccesses: 0 }
    const nextTier = current.riskTier === 'R2' ? 'R1' : current.riskTier === 'R1' ? 'R0' : 'R0'
    const maxExposure = mission.autonomy?.maxExposurePercent || 100
    const next = { ...current, riskTier: nextTier, exposurePercent: Math.max(1, Math.min(maxExposure, Math.max(25, Math.round((current.exposurePercent || 100) / 2)))), rampSuccesses: 0 }
    this.store.update('mission', mission.id, record => ({ ...record, autonomy: { ...record.autonomy, currentAllowance: next } }))
    this.event(mission.id, 'autonomy/downgraded', { riskTier: nextTier, exposurePercent: next.exposurePercent, reason: truncate(reason, 400) })
  }

  /** Read DSH's own workspace registry (read-only) so users can pick an existing project with one click. */
  listWorkspaces() {
    const out = []
    try {
      const registry = (typeof this.ctx?.get === 'function' ? this.ctx.get('workspaceRegistry') : null) || this.ctx?.workspaceRegistry
      if (!registry || typeof registry.list !== 'function') return out
      const seen = new Set()
      for (const workspace of registry.list() || []) {
        const workspacePath = String(workspace?.path || '')
        if (!workspacePath || seen.has(workspacePath)) continue
        seen.add(workspacePath)
        const exists = fs.existsSync(workspacePath)
        const gitDir = path.join(workspacePath, '.git')
        const isGit = fs.existsSync(gitDir)
        let github = null
        try {
          if (isGit && fs.statSync(gitDir).isDirectory()) {
            const configFile = path.join(gitDir, 'config')
            const configText = fs.existsSync(configFile) ? fs.readFileSync(configFile, 'utf8') : ''
            const match = configText.match(/url\s*=\s*[^\n]*github\.com[:/]([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?(?:\s|$)/)
            if (match) github = `${match[1]}/${match[2]}`
          }
        } catch { /* git metadata is optional */ }
        out.push({
          id: String(workspace.id || workspacePath), title: String(workspace.title || path.basename(workspacePath)), path: workspacePath,
          exists, isGit, github, hasIndexHtml: exists && fs.existsSync(path.join(workspacePath, 'index.html')),
        })
      }
    } catch { /* workspace registry is optional */ }
    return out
  }

  async getSnapshot(payload = {}) {
    const missions = this.store.list('mission')
    const selectedId = payload.missionId || this.store.metaGet('ui:selectedMission') || missions[missions.length - 1]?.id || null
    const raw = missions.find(m => m.id === selectedId) || missions[missions.length - 1] || null
    const mission = raw ? this.withMetrics(raw) : null
    const missionId = mission?.id || null
    const baseUrl = this.experience ? this.experience.baseUrl() : ''
    const signals = mission ? this.analytics.summarize(mission) : { total: 0, byType: {}, errorCount: 0, negativeFeedback: 0, positiveFeedback: 0, p95LatencyMs: 0, lastSignalAt: null }
    const budget = mission ? budgetStatus(mission, this.store) : { spentTokens: 0, spentCiMinutes: 0, dailyTokens: 0, dailyCiMinutes: 0, remainingTokens: 0, exceeded: false, reason: '' }
    const worker = this.workers?.available?.() || { ok: this.runtime.workerAvailable, detail: this.runtime.workerDetail }
    return {
      now: nowIso(),
      config: {
        workerAdapter: this.config.worker.adapter, workerIsolation: this.config.worker.isolation,
        forgeProvider: this.config.forge.defaultProvider, tickIntervalMs: this.config.tickIntervalMs,
        experienceUrl: mission && baseUrl ? `${baseUrl}/preview/${mission.id}/` : '',
        probeIngestUrl: mission && baseUrl ? `${baseUrl}/ingest/${mission.id}` : '',
        externalStopFile: this.config.externalStopFile,
      },
      runtime: {
        running: !this.runtime.stopped, leader: this.leader, tickCount: this.runtime.tickCount,
        lastTickAt: this.runtime.lastTickAt, lastError: this.runtime.lastError, externalStop: this.runtime.externalStop,
        workerAvailable: worker.ok, workerDetail: worker.detail, activeTasks: this.active.size,
        experienceBaseUrl: baseUrl, experienceError: this.runtime.experienceError || (!this.experience ? '体验探针服务未启动' : null),
      },
      missions: missions.map(m => this.withMetrics(m)),
      workspaces: this.listWorkspaces(),
      selectedMissionId: missionId, mission,
      tasks: missionId ? this.store.list('task', { missionId }).slice(-100).reverse() : [],
      findings: missionId ? this.store.list('finding', { missionId }).slice(-100).reverse() : [],
      experiments: missionId ? this.store.list('experiment', { missionId }).slice(-100).reverse() : [],
      changes: missionId ? this.store.list('change', { missionId }).slice(-100).reverse() : [],
      releases: missionId ? this.store.list('release', { missionId }).slice(-100).reverse() : [],
      gaps: missionId ? this.store.list('gap', { missionId }) : [],
      leases: this.store.listLeases(),
      events: missionId ? this.store.listEvents(missionId, { limit: 80 }).reverse() : [],
      signalsSummary: signals,
      budget: { ...budget, breakerState: mission?.breakerState || 'closed', breakerReason: mission?.breakerReason || '' },
      probe: mission ? {
        snippetUrl: baseUrl ? `${baseUrl}/probe.js?id=${mission.id}&token=${mission.probe?.token || ''}` : '',
        ingestUrl: baseUrl ? `${baseUrl}/ingest/${mission.id}` : '', latestSignalAt: signals.lastSignalAt, eventCount: signals.total,
      } : { snippetUrl: '', ingestUrl: '', latestSignalAt: null, eventCount: 0 },
    }
  }

  withMetrics(mission) {
    const stats = this.strategy?.stats ? this.strategy.stats(mission) : {}
    const now = Date.now()
    const horizonStart = mission.lastHumanActionAt || mission.launchedAt
    const horizonMs = Date.parse(horizonStart || '')
    const autonomyHorizonDays = mission.launchedAt && Number.isFinite(horizonMs) ? Math.max(0, (now - horizonMs) / 86400000) : 0
    return {
      ...mission,
      metrics: {
        ...stats, routineHumanActions: mission.humanInterventions || 0,
        autonomyHorizonDays: Math.round(autonomyHorizonDays * 100) / 100,
      },
    }
  }
}
