import fs from 'node:fs'
import path from 'node:path'
import { resolveConfig } from './config.js'
import { openStore } from './store.js'
import { buildMissionRecord, compileCharter, deriveName } from './charter.js'
import { budgetStatus, riskAllowed, RISK_ORDER } from './policy.js'
import { GitBroker } from './git-broker.js'
import { WorkerManager } from './worker.js'
import { Verifier } from './verifier.js'
import { ReleaseController } from './release.js'
import { ExperienceAnalytics } from './analytics.js'
import { ExperienceServer } from './experience.js'
import { StrategyEngine } from './strategy.js'
import { createForge } from './forge.js'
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
    this.leader = false
    this.runtime = { stopped: false, ticking: false, tickCount: 0, lastTickAt: null, lastError: null, externalStop: false, workerAvailable: null, workerDetail: '', leader: false, startedAt: null }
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
    this.gitBroker.tokenResolver = (envName, refName) => this.resolveSecret(envName, refName)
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
    } catch (error) {
      this.runtime.lastError = `体验探针服务启动失败：${safeMessage(error)}`
      this.log('warn', this.runtime.lastError)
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
    return mission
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
    this.store.addEvent(null, 'backup/created', { file: path.basename(file), bytes, reason })
    return { file, bytes, createdAt: nowIso() }
  }

  async preflightInput(input) {
    await this.init()
    const prepared = await this.ensureProjectRepo(input)
    const charter = compileCharter(prepared, this.config)
    const mission = buildMissionRecord(charter, this.config)
    return this.runPreflight(mission)
  }

  /**
   * Zero-config project preparation. A novice may provide only an intent:
   * a fresh local Git project is created under stateDir/projects. An existing
   * folder is initialized as a Git repository if needed; no GitHub setup is required.
   */
  async ensureProjectRepo(input) {
    if (!input || typeof input !== 'object') return input
    const repoObj = input.repo && typeof input.repo === 'object' ? input.repo : null
    const provider = String(repoObj?.provider || input.repoProvider || this.config.forge.defaultProvider || 'local').toLowerCase()
    if (provider === 'github' || repoObj?.owner || input.owner || input.repoSlug) return input
    let repoPath = input.repoPath || (typeof input.repo === 'string' ? input.repo : '') || repoObj?.path || ''
    const intent = input.intent || input.goal || ''
    if (!repoPath) {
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
    if (!hasHead) {
      if (!fs.existsSync(path.join(repoPath, '.gitignore'))) fs.writeFileSync(path.join(repoPath, '.gitignore'), 'node_modules/\n.env\ndist/\nbuild/\n.scratch/\n*.log\n')
      if (!fs.existsSync(path.join(repoPath, 'README.md'))) fs.writeFileSync(path.join(repoPath, 'README.md'), `# ${deriveName(intent || '新项目')}\n\n${intent}\n`)
      await git.run(['-C', repoPath, 'add', '-A'], { timeoutMs: 30000 })
      await git.run(['-C', repoPath, '-c', 'user.name=Mission Tower', '-c', 'user.email=mission-tower@local', 'commit', '--no-verify', '-m', 'chore: initial project baseline'], { timeoutMs: 30000 })
    }
    let defaultBranch = 'main'
    try { defaultBranch = (await git.run(['-C', repoPath, 'symbolic-ref', '--short', 'HEAD'], { timeoutMs: 15000 })).stdout.trim() || 'main' } catch { defaultBranch = 'main' }
    if (repoObj && repoObj.provider === 'local') {
      return { ...input, repoPath, repo: { ...repoObj, provider: 'local', path: repoPath, defaultBranch } }
    }
    if (input.repo && typeof input.repo === 'object') return { ...input, repoPath, repo: { ...input.repo, provider: 'local', path: repoPath, defaultBranch } }
    return { ...input, repoPath, repoProvider: 'local', repo: { provider: 'local', path: repoPath, defaultBranch } }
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
    const prepared = await this.ensureProjectRepo(input)
    const charter = compileCharter(prepared, this.config)
    const mission = buildMissionRecord(charter, this.config)
    if (Number(input.releaseObservationWindowMs) > 0) mission.releaseObservationMs = Number(input.releaseObservationWindowMs)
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
    let mission = this.store.get('mission', id)
    if (!mission) throw new TowerError('Mission 不存在', 'MISSION_NOT_FOUND')
    if (mission.status === 'stopped') throw new TowerError('已停止的 Mission 需由人类先恢复授权', 'MISSION_STOPPED')
    const preflight = await this.runPreflight(mission)
    mission = this.store.update('mission', id, current => ({
      ...current, preflight, status: preflight.ready ? 'running' : 'needs_setup',
      ...(preflight.ready ? { launchedAt: current.launchedAt || nowIso(), pausedReason: null, probe: { ...current.probe, enabled: true } } : {}),
    }))
    if (preflight.ready) {
      try {
        const forge = await createForge(this, mission)
        await forge.prepare()
      } catch (error) {
        const detail = `准备受管仓库失败：${safeMessage(error)}`
        mission = this.store.update('mission', id, current => ({ ...current, status: 'needs_setup', preflight: { ...preflight, ready: false, checks: preflight.checks.map(c => c.id === 'forge' ? { ...c, status: 'fail', detail } : c) } }))
        return { mission, checks: mission.preflight.checks, ready: false }
      }
      mission = this.store.get('mission', id)
      this.event(id, 'mission/launched', { name: mission.name, autonomy: mission.autonomy, budgets: mission.budgets })
      if (this.config.autoTick) this.schedule(50)
    }
    return { mission, checks: mission.preflight.checks, ready: preflight.ready }
  }

  async createDemoMission() {
    await this.init()
    const repoDir = await prepareDemoRepo(this)
    const input = demoCharterInput(repoDir)
    return this.createMission(input, { launch: true })
  }

  async emergency({ missionId = null, action } = {}) {
    await this.init()
    if (!this.leader) throw new TowerError('当前实例不是 leader，不能执行急停', 'NOT_LEADER')
    if (!['pause', 'resume', 'stop'].includes(action)) throw new TowerError('不支持的操作', 'EMERGENCY_INVALID')
    const missions = this.store.list('mission').filter(m => !missionId || m.id === missionId)
    for (const mission of missions) {
      if (action === 'resume' && !['paused', 'resting', 'stopped'].includes(mission.status)) continue
      if (action === 'resume' && mission.status === 'needs_setup') continue
      const status = action === 'pause' ? 'paused' : action === 'stop' ? 'stopped' : 'running'
      this.store.update('mission', mission.id, current => ({
        ...current, status, pausedReason: action === 'pause' ? 'human' : action === 'resume' ? null : current.pausedReason,
        humanInterventions: (current.humanInterventions || 0) + 1, lastHumanActionAt: nowIso(),
        ...(action === 'resume' ? { launchedAt: current.launchedAt || nowIso() } : {}),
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
      if (Date.now() - lastBackup > 24 * 3600000) {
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
        this.runtime.workerAvailable = this.workers.available().ok
        this.runtime.workerDetail = this.workers.available().detail
        const missions = this.store.list('mission')
        for (let mission of missions) {
          if (mission.status === 'paused' && mission.pausedReason === 'budget' && !budgetStatus(mission, this.store).exceeded) {
            mission = this.store.update('mission', mission.id, current => ({ ...current, status: 'running', pausedReason: null }))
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
    let streak = 0
    for (const task of tasks) {
      if (['blocked', 'failed'].includes(task.state)) streak += 1
      else if (task.state === 'closed') break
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
    const busy = tasks.some(task => ['ready', ...ACTIVE_STATES, 'observing'].includes(task.state)) || this.active.size > 0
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
      const tasks = this.store.list('task', { missionId: mission.id })
      let activeCount = tasks.filter(task => ACTIVE_STATES.includes(task.state)).length + [...this.active.keys()].filter(id => tasks.some(task => task.id === id && !ACTIVE_STATES.includes(task.state))).length
      const ready = tasks.filter(task => task.state === 'ready').sort((a, b) => (b.priority || 0) - (a.priority || 0) || String(a.createdAt).localeCompare(String(b.createdAt)))
      for (const task of ready) {
        if (activeCount >= (mission.budgets.maxParallel || 2)) break
        if (!riskAllowed(task.riskTier, mission.autonomy.currentAllowance.riskTier)) {
          this.store.update('task', task.id, current => ({ ...current, state: 'parked', lastError: `风险等级 ${task.riskTier} 超出当前自治授权 ${mission.autonomy.currentAllowance.riskTier}` }))
          const gapId = `gap_${task.id}`
          if (!this.store.get('gap', gapId)) {
            this.store.put('gap', gapId, {
              id: gapId, missionId: mission.id, code: 'AUTONOMY_LIMIT', taskId: task.id,
              title: '任务超出当前自治授权风险等级', description: `任务「${task.title}」需要 ${task.riskTier}，当前授权为 ${mission.autonomy.currentAllowance.riskTier}；系统将在授权上限内按预注册证据自动升档，或保持该任务停车。`,
              blocking: false, createdAt: nowIso(),
            })
          }
          this.event(mission.id, 'task/parked', { taskId: task.id, reason: '超出当前自治授权风险等级' })
          continue
        }
        if (this.active.has(task.id)) continue
        activeCount += 1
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
      if (!this.isMissionActive(this.store.get('mission', task.missionId))) return
      if (task.state === 'building') { await this.runBuild(task); continue }
      if (task.state === 'verifying') { await this.runVerify(task); continue }
      if (task.state === 'merge_queued') { await this.runMerge(task); continue }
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
    if (attemptId) this.store.update('attempt', attemptId, att => ({ ...att, state: 'aborted', error: truncate(message, 800), finishedAt: nowIso() })).valueOf()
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
          headSha: commit.headSha, files: commit.files, diffStat: commit.diffStat, numstat: commit.numstat, diffHash: commit.diffHash,
          state: 'committed', prState: null, prNumber: null, prUrl: null, verification: null, evidence: null,
        })
        this.store.update('attempt', attempt.id, att => ({ ...att, state: 'accepted', finishedAt: nowIso() }))
        this.store.update('task', task.id, current => ({ ...current, state: 'verifying', changeId, lastError: null }))
        this.event(mission.id, 'change/created', { changeId, taskId: task.id, headSha: commit.headSha, files: commit.files })
      } catch (error) {
        if (error?.code === 'POLICY_SCOPE_VIOLATION' || error?.code === 'POLICY_SYMLINK' || error?.code === 'POLICY_FILE_TOO_LARGE' || error?.code === 'POLICY_BINARY_FILE' || error?.code === 'POLICY_SECRET_LEAK') {
          this.failAttempt(task, mission, attempt.id, 'rejected', safeMessage(error), 'blocked')
          return
        }
        throw error
      }
    } catch (error) {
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
        this.event(mission.id, 'task/verification_failed', { taskId: task.id, changeId: change.id, failed: truncate(failed, 400) })
        const retry = (task.attemptCount || 0) < (task.maxAttempts || 2)
        this.store.update('task', task.id, current => ({ ...current, state: retry ? 'ready' : 'blocked', lastError: truncate(`独立验证未通过：${failed}`, 800), changeId: null }))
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
      if (error?.pauseSafe || error?.code === 'MISSION_INACTIVE') return
      this.store.update('task', task.id, current => ({ ...current, state: 'blocked', lastError: truncate(`验证/建单失败：${safeMessage(error)}`, 800) }))
      this.event(mission.id, 'task/blocked', { taskId: task.id, reason: 'verify_or_open_failed', detail: truncate(safeMessage(error), 400) })
    }
  }

  finalizeMerged(mission, task, change, sha) {
    if (change.state === 'merged') return
    this.store.update('change', change.id, current => ({ ...current, state: 'merged', prState: 'merged', mergedAt: nowIso(), mergedSha: sha }))
    this.store.update('task', task.id, current => ({ ...current, state: 'releasing', lastError: null }))
    this.event(mission.id, 'change/merged', { changeId: change.id, taskId: task.id, mergedSha: sha, headSha: change.headSha, reconciled: true })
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
      // Reconcile before any write: a previous attempt or merge command may have
      // succeeded even though this Host crashed or never saw its response.
      try {
        const existing = await forge.getPullRequest(change)
        if (existing?.merged) { this.finalizeMerged(mission, task, change, existing.mergeCommitSha || existing.sha || change.headSha); return }
      } catch { /* proceed to merge; a real readback follows on error */ }
      this.ensureActive(task, '执行合并')
      this.event(mission.id, 'outbox/intent', { kind: 'merge', key: `merge:${change.id}:${change.headSha}`, expectedHeadSha: change.headSha })
      const result = await forge.mergeChangeRequest(change, { expectedHeadSha: change.headSha })
      if (!result.merged) throw new TowerError('合并没有被确认', 'MERGE_UNCONFIRMED')
      this.finalizeMerged(mission, task, change, result.sha)
      this.event(mission.id, 'outbox/confirmed', { kind: 'merge', key: `merge:${change.id}:${change.headSha}`, resultSha: result.sha })
    } catch (error) {
      if (error?.pauseSafe || error?.code === 'MISSION_INACTIVE') return
      const message = safeMessage(error, 600)
      const code = error?.code || 'MERGE_FAILED'
      let reconciled = null
      try {
        const forge = await createForge(this, mission)
        reconciled = await forge.getPullRequest(change)
      } catch { /* unknown remains unknown */ }
      if (reconciled?.merged) {
        this.finalizeMerged(mission, task, change, reconciled.mergeCommitSha || reconciled.sha || change.headSha)
        this.event(mission.id, 'outbox/confirmed', { kind: 'merge', key: `merge:${change.id}:${change.headSha}`, resultSha: reconciled.mergeCommitSha || change.headSha, reconciled: true })
        return
      }
      const attempts = (change.mergeAttempts || 0) + 1
      this.store.update('change', change.id, current => ({ ...current, mergeAttempts: attempts }))
      this.event(mission.id, 'outbox/failed', { kind: 'merge', key: `merge:${change.id}:${change.headSha}`, code, detail: truncate(message, 400) })
      if (['MERGE_UNKNOWN', 'MERGE_UNCONFIRMED'].includes(code) && attempts < 3) {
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
    if (task.riskTier === 'R0') {
      this.ensureActive(task, '关闭内部交付任务')
      const updated = this.store.update('task', task.id, current => ({ ...current, state: 'closed', outcome: 'delivered_internal', closedAt: nowIso() }))
      this.event(mission.id, 'task/closed', { taskId: task.id, outcome: 'delivered_internal' })
      return updated
    }
    this.ensureActive(task, '部署体验制品')
    const releaseLock = `release:${mission.id}`
    if (!this.store.acquireLease(releaseLock, this.instanceId, 120000, mission.id)) return
    try {
      this.ensureActive(task, '部署体验制品')
      if (this.store.list('release', { missionId: mission.id, status: 'observing' }).length > 0) return
      this.event(mission.id, 'outbox/intent', { kind: 'release:deploy', key: `release:${task.id}:${change.headSha}`, headSha: change.headSha })
      const release = await this.releases.deploy(mission, task, change)
      this.store.update('change', change.id, current => ({ ...current, state: 'released', releaseId: release.id }))
      this.store.update('task', task.id, current => ({ ...current, state: 'observing', releaseId: release.id }))
      this.event(mission.id, 'task/observing', { taskId: task.id, releaseId: release.id })
      this.event(mission.id, 'outbox/confirmed', { kind: 'release:deploy', key: `release:${task.id}:${change.headSha}`, releaseId: release.id })
    } catch (error) {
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
      if (evaluation.violated && this.config.release.rollbackOnGuardrail) {
        const reason = evaluation.violations.map(v => `${v.label}=${v.value} 超过限制 ${v.limit}`).join('；')
        this.releases.rollback(mission, release, reason)
        this.store.update('release', release.id, rel => ({ ...rel, metrics: evaluation.metrics, sampleCount: evaluation.sampleCount, violations: evaluation.violations }))
        if (task) this.strategy.onTaskClosed(mission, this.store.get('task', task.id), 'rolled_back')
        this.downgradeAllowance(mission, reason)
        this.store.addEvent(mission.id, 'release/observed', { releaseId: release.id, taskId: release.taskId, verdict: 'rolled_back', metrics: evaluation.metrics, violations: evaluation.violations })
        continue
      }
      this.releases.promote(mission, release, 'adopted')
      this.store.update('release', release.id, rel => ({ ...rel, metrics: evaluation.metrics, sampleCount: evaluation.sampleCount }))
      this.store.addEvent(mission.id, 'release/observed', { releaseId: release.id, taskId: release.taskId, verdict: 'adopted', metrics: evaluation.metrics })
      if (task) this.strategy.onTaskClosed(mission, this.store.get('task', task.id), 'adopted')
      this.store.addEvent(mission.id, 'task/closed', { taskId: release.taskId, outcome: 'adopted' })
      this.maybeRamp(mission)
    }
  }

  maybeRamp(mission) {
    if (!mission.autonomy?.autoRamp) return
    const current = mission.autonomy.currentAllowance || { riskTier: mission.autonomy.initialRiskTier || 'R1', exposurePercent: 100, rampSuccesses: 0 }
    const maxTier = mission.autonomy.maxRiskTier || 'R1'
    const next = { ...current, rampSuccesses: (current.rampSuccesses || 0) + 1 }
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
    const next = { ...current, riskTier: nextTier, exposurePercent: Math.max(25, Math.round((current.exposurePercent || 100) / 2)), rampSuccesses: 0 }
    this.store.update('mission', mission.id, record => ({ ...record, autonomy: { ...record.autonomy, currentAllowance: next } }))
    this.event(mission.id, 'autonomy/downgraded', { riskTier: nextTier, exposurePercent: next.exposurePercent, reason: truncate(reason, 400) })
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
        experienceBaseUrl: baseUrl, experienceError: !this.experience && this.runtime.lastError ? this.runtime.lastError : null,
      },
      missions: missions.map(m => this.withMetrics(m)),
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
    const autonomyHorizonDays = mission.launchedAt && !mission.humanInterventions ? Math.max(0, (now - Date.parse(horizonStart || mission.launchedAt)) / 86400000) : 0
    return {
      ...mission,
      metrics: {
        ...stats, routineHumanActions: mission.humanInterventions || 0,
        autonomyHorizonDays: Math.round(autonomyHorizonDays * 100) / 100,
      },
    }
  }
}
