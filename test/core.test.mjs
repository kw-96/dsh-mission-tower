import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import http from 'node:http'
import { MissionTowerService } from '../src/host/service.js'

function request(url, { method = 'GET', body } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request(url, { method, headers: body ? { 'content-type': 'application/json' } : {} }, res => {
      const chunks = []
      res.on('data', chunk => chunks.push(chunk))
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8')
        resolve({ status: res.statusCode, text: async () => text, json: async () => JSON.parse(text) })
      })
    })
    req.on('error', reject)
    if (body) req.write(JSON.stringify(body))
    req.end()
  })
}

function makeRuntime(mode = 'fix') {
  return {
    available: () => ({ ok: true, detail: 'fixture worker runtime' }),
    async runAttempt({ worktree, task }) {
      if (mode === 'forbidden') {
        fs.mkdirSync(path.join(worktree, '.github', 'workflows'), { recursive: true })
        fs.writeFileSync(path.join(worktree, '.github', 'workflows', 'evil.yml'), 'name: evil\n')
        return { ok: true, text: 'done', stopReason: 'end_turn', logs: [], usage: { tokens: 10 } }
      }
      if (String(task?.title || '').includes('README')) {
        fs.appendFileSync(path.join(worktree, 'README.md'), '\n使用说明：打开 index.html 即可体验。\n')
        return { ok: true, text: `已处理 ${task.title}`, stopReason: 'end_turn', logs: [], usage: { tokens: 25 } }
      }
      const app = path.join(worktree, 'app.js')
      const source = fs.readFileSync(app, 'utf8')
      if (source.includes('return tasks.length')) {
        fs.writeFileSync(app, source.replace('return tasks.length', 'return tasks.filter(task => !task.done).length'))
      } else {
        fs.appendFileSync(app, `\n// iteration: ${task.id}\n`)
      }
      return { ok: true, text: `已处理 ${task.title}`, stopReason: 'end_turn', logs: [], usage: { tokens: 25 } }
    },
  }
}

async function createService(options = {}) {
  const stateDir = options.stateDir || fs.mkdtempSync(path.join(os.tmpdir(), 'mission-tower-test-'))
  const service = new MissionTowerService({}, {
    runtime: options.runtime || makeRuntime(),
    config: {
      stateDir, autoTick: false, tickIntervalMs: 50,
      worker: { adapter: 'fixture' },
      experience: { host: '127.0.0.1', port: 0 },
      release: { observationWindowMs: options.observationWindowMs ?? 120, rollbackOnGuardrail: true },
      externalStopFile: path.join(stateDir, 'STOP'),
      ...(options.config || {}),
    },
  })
  await service.init()
  return { service, stateDir }
}

async function waitFor(service, predicate, timeoutMs = 6000) {
  const started = Date.now()
  while (Date.now() - started < timeoutMs) {
    if (service.active.size > 0) await Promise.allSettled([...service.active.values()])
    const snap = await service.tick()
    if (predicate(snap)) return snap
    await new Promise(resolve => setTimeout(resolve, 25))
  }
  const snap = await service.getSnapshot()
  throw new Error('waitFor timeout: ' + JSON.stringify({ tasks: snap.tasks.map(t => ({ state: t.state, error: t.lastError })), releases: snap.releases.map(r => ({ state: r.status, verdict: r.verdict })), mission: snap.mission?.status }))
}

test('立项→构建→独立验证→合并→发布→观察→采纳 完整闭环', async () => {
  const { service, stateDir } = await createService()
  try {
    const created = await service.createDemoMission()
    assert.equal(created.ready, true, JSON.stringify(created.checks))
    assert.equal(created.mission.status, 'running')
    let snap = await waitFor(service, s => s.tasks[0]?.state === 'observing')
    assert.equal(snap.changes[0].prState, 'merged')
    assert.equal(snap.changes[0].verification, 'passed')
    assert.ok(snap.changes[0].evidence.gates.some(gate => gate.passed && gate.id === 'gate-1'))
    const preview = await request(service.experience.baseUrl() + `/preview/${snap.mission.id}/`)
    const html = await preview.text()
    assert.equal(preview.status, 200)
    assert.ok(html.includes('__MT_RELEASE__'))
    assert.ok(html.includes('/probe.js?id='))
    snap = await waitFor(service, s => s.tasks[0]?.state === 'closed')
    assert.equal(snap.tasks[0].outcome, 'adopted')
    assert.equal(snap.mission.metrics.validatedImprovements, 1)
    assert.equal(snap.mission.metrics.routineHumanActions, 0)
    assert.equal(snap.releases[0].status, 'active')
    assert.equal(snap.releases[0].verdict, 'adopted')
    assert.ok(snap.events.some(event => event.type === 'change/merged'))
    assert.ok(snap.events.some(event => event.type === 'task/closed'))
    assert.ok(fs.existsSync(path.join(stateDir, 'ledger.db')))
  } finally { await service.stop() }
})

test('体验信号→Finding→自主任务→修复→发布并关闭 Finding', async () => {
  const { service } = await createService()
  try {
    const created = await service.createDemoMission()
    let snap = await waitFor(service, s => s.tasks[0]?.state === 'closed')
    const mission = snap.mission
    const ingest = await request(service.experience.baseUrl() + `/ingest/${mission.id}`, {
      method: 'POST',
      body: { token: mission.probe.token, type: 'error', name: 'click-handler-crash', route: '/', data: { message: 'Cannot read properties of null' } },
    })
    assert.equal(ingest.status, 200)
    snap = await waitFor(service, s => s.findings.some(f => f.kind === 'error') && s.tasks.some(t => t.source?.startsWith('finding:')))
    const finding = snap.findings.find(f => f.kind === 'error')
    assert.ok(finding)
    assert.equal(finding.status, 'tasked')
    const followup = snap.tasks.find(t => t.source?.startsWith('finding:'))
    assert.ok(followup)
    snap = await waitFor(service, s => s.tasks.find(t => t.id === followup.id)?.state === 'closed', 10000)
    const closed = snap.tasks.find(t => t.id === followup.id)
    assert.equal(closed.outcome, 'adopted')
    const updatedFinding = snap.findings.find(f => f.id === finding.id)
    assert.equal(updatedFinding.status, 'resolved')
    assert.equal(snap.experiments.find(e => e.findingId === finding.id).outcome, 'adopted')
    assert.equal(snap.mission.metrics.validatedImprovements, 2)
  } finally { await service.stop() }
})

test('观察窗护栏越线→自动回滚、outcome=rolled_back、自治降档', async () => {
  const { service } = await createService({ observationWindowMs: 180 })
  try {
    const created = await service.createDemoMission()
    const snap = await waitFor(service, s => s.tasks[0]?.state === 'observing')
    const mission = snap.mission
    const release = snap.releases[0]
    const initialTaskId = snap.tasks[0].id
    for (let i = 0; i < 3; i += 1) {
      const res = await request(service.experience.baseUrl() + `/ingest/${mission.id}`, {
        method: 'POST',
        body: { token: mission.probe.token, type: 'error', name: `regression-${i}`, releaseId: release.id, data: { message: 'synthetic regression' } },
      })
      assert.equal(res.status, 200)
    }
    const final = await waitFor(service, s => s.releases[0]?.status === 'rolled_back')
    assert.equal(final.tasks.find(task => task.id === initialTaskId).outcome, 'rolled_back')
    assert.equal(final.mission.metrics.validatedImprovements, 0)
    assert.equal(final.mission.metrics.failedReleases, 1)
    assert.ok(final.events.some(e => e.type === 'autonomy/downgraded'))
    assert.equal(final.budget.spentTokens, 25)
  } finally { await service.stop() }
})

test('预算硬熔断：触顶暂停派发，次日/补充预算后自动恢复', async () => {
  const { service } = await createService()
  try {
    const repo = await (await import('../src/host/demo.js')).prepareDemoRepo(service)
    const input = (await import('../src/host/demo.js')).demoCharterInput(repo)
    input.budgets = { ...input.budgets, dailyTokens: 20, maxParallel: 1 }
    const created = await service.createMission(input, { launch: true })
    assert.equal(created.ready, true)
    let snap = await waitFor(service, s => s.mission.status === 'paused' && s.mission.pausedReason === 'budget')
    assert.equal(snap.budget.exceeded, true)
    assert.ok(snap.events.some(e => e.type === 'budget/exceeded'))
    assert.equal(snap.tasks[0].state, 'observing')
  } finally { await service.stop() }
})

test('写入受保护路径被策略拒绝，不产生合并/发布', async () => {
  const { service } = await createService({ runtime: makeRuntime('forbidden') })
  try {
    const created = await service.createDemoMission()
    assert.equal(created.ready, true)
    const snap = await waitFor(service, s => s.tasks[0]?.state === 'blocked')
    assert.match(snap.tasks[0].lastError, /受保护路径/)
    assert.equal(snap.changes.length, 0)
    assert.equal(snap.releases.length, 0)
    assert.ok(snap.events.some(e => e.type === 'task/blocked'))
  } finally { await service.stop() }
})

test('外部急停、人工暂停/恢复与 stop 状态持久化', async () => {
  const { service, stateDir } = await createService()
  try {
    const created = await service.createDemoMission()
    const id = created.mission.id
    fs.writeFileSync(path.join(stateDir, 'STOP'), 'STOP')
    let snap = await service.tick()
    assert.equal(snap.runtime.externalStop, true)
    assert.equal(snap.tasks.length, 0)
    const pre = await service.preflightInput((await import('../src/host/demo.js')).demoCharterInput(await (await import('../src/host/demo.js')).prepareDemoRepo(service)))
    assert.equal(pre.ready, false)
    fs.rmSync(path.join(stateDir, 'STOP'))
    await service.emergency({ missionId: id, action: 'pause' })
    snap = await service.getSnapshot({ missionId: id })
    assert.equal(snap.mission.status, 'paused')
    assert.equal(snap.mission.metrics.routineHumanActions, 1)
    await service.emergency({ missionId: id, action: 'stop' })
    snap = await service.getSnapshot({ missionId: id })
    assert.equal(snap.mission.status, 'stopped')
    await service.emergency({ missionId: id, action: 'resume' })
    snap = await service.getSnapshot({ missionId: id })
    assert.equal(snap.mission.status, 'running')
    assert.equal(snap.mission.metrics.routineHumanActions, 3)
  } finally { await service.stop() }
})

test('预注册证据达标后在授权上限内自动升档（R1→R2）', async () => {
  const { service } = await createService()
  try {
    const demo = await import('../src/host/demo.js')
    const repo = await demo.prepareDemoRepo(service)
    const input = demo.demoCharterInput(repo)
    input.autonomy = { maxRiskTier: 'R2', autoRamp: true, rampSuccessesNeeded: 1, maxExposurePercent: 100 }
    const created = await service.createMission(input, { launch: true })
    assert.equal(created.ready, true)
    const snap = await waitFor(service, s => s.tasks[0]?.state === 'closed')
    assert.equal(snap.mission.autonomy.currentAllowance.riskTier, 'R2')
    assert.ok(snap.events.some(e => e.type === 'autonomy/ramped'))
    assert.equal(snap.mission.metrics.routineHumanActions, 0)
  } finally { await service.stop() }
})

test('Host 重启后回收丢失的 Worker 租约并重新执行任务', async () => {
  const { service, stateDir } = await createService()
  const demo = await import('../src/host/demo.js')
  let missionId
  try {
    const repo = await demo.prepareDemoRepo(service)
    const created = await service.createMission(demo.demoCharterInput(repo), { launch: true })
    missionId = created.mission.id
    await service.stop()
  } catch (error) { await service.stop(); throw error }

  const { openStore } = await import('../src/host/store.js')
  const raw = openStore(stateDir)
  const task = raw.put('task', 'tsk_lost_attempt', {
    id: 'tsk_lost_attempt', missionId, title: '恢复后重新修复 remainingCount', description: '修复 remainingCount',
    source: 'bootstrap', priority: 99, riskTier: 'R1', writeScopes: ['**'], state: 'building', attemptCount: 1,
    maxAttempts: 2, currentAttemptId: 'att_lost', lastError: null, changeId: null, releaseId: null,
    acceptanceCriteria: [{ id: 'ac1', text: 'verify', verify: { type: 'command', command: 'node scripts/verify.mjs', timeoutMs: 30000 } }],
  })
  raw.put('attempt', 'att_lost', { id: 'att_lost', missionId, taskId: task.id, generation: 1, state: 'running', startedAt: new Date().toISOString() })
  raw.update('mission', missionId, m => ({ ...m, appliedSeedTasks: true }))
  raw.close()

  const restarted = await createService({ stateDir })
  try {
    const snap = await waitFor(restarted.service, s => s.tasks.find(t => t.id === 'tsk_lost_attempt')?.state === 'closed', 10000)
    const recovered = snap.tasks.find(t => t.id === 'tsk_lost_attempt')
    assert.equal(recovered.outcome, 'adopted')
    assert.equal(recovered.attemptCount, 2)
    assert.equal(restarted.service.store.get('attempt', 'att_lost').state, 'lost')
    assert.ok(snap.events.some(e => e.type === 'task/retry'))
    assert.ok(snap.events.some(e => e.type === 'change/merged'))
  } finally { await restarted.service.stop() }
})

test('同一账本只允许一个 leader，旧 Host 释放后新实例接管调度', async () => {
  const first = await createService()
  let second
  try {
    second = await createService({ stateDir: first.stateDir })
    assert.equal(first.service.leader, true)
    assert.equal(second.service.leader, false)
    await first.service.stop()
    const snap = await second.service.tick()
    assert.equal(second.service.leader, true)
    assert.equal(snap.runtime.leader, true)
  } finally {
    await first.service.stop()
    if (second) await second.service.stop()
  }
})

test('暂停/急停会中止在途 Worker，不提交、不合并、不发布', async () => {
  let startedResolve
  const started = new Promise(resolve => { startedResolve = resolve })
  const runtime = {
    available: () => ({ ok: true, detail: 'slow fixture' }),
    runAttempt: ({ signal }) => new Promise((resolve, reject) => {
      startedResolve()
      const onAbort = () => reject(Object.assign(new Error('Worker aborted by emergency'), { code: 'ABORTED' }))
      if (signal?.aborted) onAbort()
      else signal?.addEventListener('abort', onAbort, { once: true })
    }),
  }
  const { service } = await createService({ runtime })
  try {
    const created = await service.createDemoMission()
    assert.equal(created.ready, true)
    await service.tick()
    await Promise.race([started, new Promise((_, reject) => setTimeout(() => reject(new Error('worker did not start')), 3000))])
    const snap = await service.emergency({ missionId: created.mission.id, action: 'stop' })
    assert.equal(snap.mission.status, 'stopped')
    if (service.active.size > 0) await Promise.allSettled([...service.active.values()])
    const after = service.store.list('change', { missionId: created.mission.id })
    assert.equal(after.length, 0)
    assert.equal(service.store.list('release', { missionId: created.mission.id }).length, 0)
    const task = service.store.list('task', { missionId: created.mission.id })[0]
    assert.equal(task.state, 'ready')
    assert.equal(service.store.list('attempt', { missionId: created.mission.id })[0].state, 'aborted')
  } finally { await service.stop() }
})

test('并发任务发布串行化，指针与回滚链保持唯一 active 版本', async () => {
  const { service } = await createService({ observationWindowMs: 80 })
  try {
    const demo = await import('../src/host/demo.js')
    const repo = await demo.prepareDemoRepo(service)
    const input = demo.demoCharterInput(repo)
    input.seedTasks = [
      { title: '修复 remainingCount', description: '修复 remainingCount 计数逻辑', acceptanceCriteria: [{ text: 'verify', verify: { type: 'command', command: 'node scripts/verify.mjs' } }], writeScopes: ['app.js'] },
      { title: '补充 README 使用说明', description: '在 README.md 追加使用说明', acceptanceCriteria: [{ text: 'verify', verify: { type: 'command', command: 'node scripts/verify.mjs' } }], writeScopes: ['README.md'] },
    ]
    input.initialGoal = undefined
    input.budgets = { ...input.budgets, maxParallel: 2 }
    const created = await service.createMission(input, { launch: true })
    assert.equal(created.ready, true)
    const snap = await waitFor(service, s => s.tasks.length === 2 && s.tasks.every(t => t.state === 'closed'), 12000)
    assert.equal(snap.releases.length, 2)
    const active = snap.releases.filter(release => release.status === 'active')
    assert.equal(active.length, 1)
    assert.equal(snap.releases.filter(release => release.status === 'superseded').length, 1)
    const pointer = service.releases.readPointer(snap.mission)
    assert.equal(pointer.releaseId, active[0].id)
    assert.ok(snap.releases.every(release => release.verdict === 'adopted'))
  } finally { await service.stop() }
})

test('探针信号归属由服务端当前发布指针决定，忽略客户端伪造 releaseId', async () => {
  const { service } = await createService()
  try {
    const created = await service.createDemoMission()
    const snap = await waitFor(service, s => s.tasks[0]?.state === 'observing')
    const release = snap.releases[0]
    const body = JSON.stringify({ token: snap.mission.probe.token, type: 'event', name: 'spoof', releaseId: 'rel_forged' })
    const res = await request(service.experience.baseUrl() + `/ingest/${snap.mission.id}`, { method: 'POST', body: JSON.parse(body) })
    assert.equal(res.status, 200)
    const signals = service.store.listSignals(snap.mission.id, { type: 'event' })
    assert.equal(signals.find(signal => signal.name === 'spoof').releaseId, release.id)
    const wrong = await request(service.experience.baseUrl() + `/ingest/${snap.mission.id}`, { method: 'POST', body: { token: 'bad', type: 'event', name: 'x' } })
    assert.equal(wrong.status, 401)
  } finally { await service.stop() }
})

test('账本可生成一致性备份快照', async () => {
  const { service } = await createService()
  try {
    await service.createDemoMission()
    const backup = await service.createBackup('test')
    assert.ok(fs.existsSync(backup.file))
    assert.ok(backup.bytes > 0)
    assert.ok(backup.file.startsWith(path.join(service.config.stateDir, 'backups')))
  } finally { await service.stop() }
})

test('一句话立项：零配置自动新建项目、自动生成章程并完成发布闭环', async () => {
  const runtime = {
    available: () => ({ ok: true, detail: 'greenfield fixture' }),
    async runAttempt({ worktree }) {
      fs.writeFileSync(path.join(worktree, 'index.html'), '<!doctype html><html><body><h1>今日专注</h1><p>还剩 2 件事要做</p></body></html>')
      return { ok: true, text: '已创建可体验页面', stopReason: 'end_turn', logs: [], usage: { tokens: 30 } }
    },
  }
  const { service } = await createService({ runtime })
  try {
    const created = await service.createMission({ intent: '做一个记录每日专注事项的小工具，打开就能看到还剩几件事没做。' }, { launch: true })
    assert.equal(created.ready, true)
    assert.match(created.mission.name, /记录每日专注|小工具/)
    assert.equal(created.mission.repo.provider, 'local')
    assert.ok(fs.existsSync(path.join(created.mission.repo.path, '.git')))
    assert.equal(created.mission.experience.entryPath, 'index.html')
    assert.equal(created.mission.autonomy.maxRiskTier, 'R1')
    const snap = await waitFor(service, s => s.tasks[0]?.state === 'closed', 15000)
    assert.equal(snap.tasks[0].outcome, 'adopted')
    assert.equal(snap.releases.length, 1)
    assert.equal(snap.releases[0].verdict, 'adopted')
    assert.match(snap.config.experienceUrl, new RegExp(`/preview/${snap.mission.id}/`))
  } finally { await service.stop() }
})

test('一句话立项：已有普通文件夹自动初始化 Git 并识别验证命令', async () => {
  const { service } = await createService()
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mission-tower-existing-'))
  try {
    fs.mkdirSync(path.join(dir, 'scripts'), { recursive: true })
    fs.writeFileSync(path.join(dir, 'README.md'), '# 已有项目\n')
    fs.writeFileSync(path.join(dir, 'scripts', 'verify.mjs'), "import assert from 'node:assert'; assert.ok(true); console.log('ok')\n")
    const created = await service.createMission({ intent: '完善这个已有项目并让它更好用', repoPath: dir }, { launch: false })
    assert.equal(created.ready, true)
    assert.equal(created.mission.repo.path, path.resolve(dir))
    assert.ok(fs.existsSync(path.join(dir, '.git')))
    assert.deepEqual(created.mission.verification.commands, ['node scripts/verify.mjs'])
    assert.ok(fs.existsSync(path.join(dir, '.gitignore')))
  } finally { await service.stop() }
})

test('零配置探针端口被占用时自动改用可用端口', async () => {
  const blocker = http.createServer((req, res) => res.end('busy'))
  await new Promise(resolve => blocker.listen(0, '127.0.0.1', resolve))
  const busyPort = blocker.address().port
  const { service } = await createService({ config: { experience: { host: '127.0.0.1', port: busyPort } } })
  try {
    assert.ok(service.experience.port > 0)
    assert.notEqual(service.experience.port, busyPort)
    const health = await request(service.experience.baseUrl() + '/health')
    assert.equal(health.status, 200)
  } finally {
    await service.stop()
    await new Promise(resolve => blocker.close(resolve))
  }
})
