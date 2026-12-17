import { newId, nowIso, TowerError } from './util.js'
import { dayStartIso, normalizeRiskTier } from './policy.js'

function defaultAcceptance(mission) {
  const commands = mission.verification?.commands || []
  const list = commands.map(command => ({ id: newId('ac'), text: `验收命令通过：${command}`, verify: { type: 'command', command, timeoutMs: 60000 } }))
  if (list.length === 0) {
    if (mission.experience?.type === 'internal' || mission.experience?.type === 'none') {
      list.push({ id: newId('ac'), text: '产生有效的文件改动并通过现有项目验证', verify: { type: 'fileChanged', minFiles: 1 } })
    } else {
      list.push({ id: newId('ac'), text: `体验面入口存在：${mission.experience?.entryPath || 'index.html'}`, verify: { type: 'fileExists', path: mission.experience?.entryPath || 'index.html' } })
    }
  }
  return list
}

/**
 * Product Strategy & Experiments: converts signals/findings into evidence-based
 * experiments and concrete ready tasks, within WIP and risk limits.
 */
export class StrategyEngine {
  constructor(service) {
    this.service = service
    this.store = service.store
  }

  analyze(mission) {
    return this.service.analytics.deriveFindings(mission)
  }

  openTasks(mission) {
    return this.store.list('task', { missionId: mission.id }).filter(task => !['closed', 'failed', 'parked', 'cancelled', 'delivered_internal'].includes(task.state))
  }

  createTask(mission, spec, extra = {}) {
    const id = newId('tsk')
    const now = nowIso()
    const task = this.store.put('task', id, {
      id, missionId: mission.id, experimentId: extra.experimentId || null, title: spec.title, description: spec.description || spec.title,
      source: extra.source || 'bootstrap', priority: Math.max(0, Math.min(100, Number(spec.priority) || 50)),
      riskTier: normalizeRiskTier(spec.riskTier || 'R1', 'R1'), writeScopes: Array.isArray(spec.writeScopes) && spec.writeScopes.length ? spec.writeScopes : ['**'],
      acceptanceCriteria: Array.isArray(spec.acceptanceCriteria) && spec.acceptanceCriteria.length ? spec.acceptanceCriteria : defaultAcceptance(mission),
      state: 'ready', attemptCount: 0, maxAttempts: mission.budgets?.maxAttemptsPerTask || 2,
      lastError: null, changeId: null, releaseId: null, outcome: null, createdAt: now, updatedAt: now,
      seedKey: extra.seedKey || null,
    })
    this.store.addEvent(mission.id, 'task/created', { taskId: id, title: task.title, riskTier: task.riskTier, source: task.source })
    return task
  }

  /** Materialize seed tasks once, then turn open Findings into Experiments + Tasks. */
  ensureTasks(mission) {
    if (!['running', 'resting'].includes(mission.status)) return []
    const created = []
    const today = new Date().toISOString().slice(0, 10)
    let createdNow = 0
    if (!mission.appliedSeedTasks) {
      // Seed materialization is all-or-nothing and idempotent; seeds are charter bootstrap work and are not dropped by the daily experiment cap.
      this.store.tx(() => {
        const existingKeys = new Set(this.store.list('task', { missionId: mission.id }).map(task => task.seedKey).filter(Boolean))
        for (const [index, seed] of (mission.seedTasks || []).entries()) {
          const seedKey = `seed:${index}`
          if (existingKeys.has(seedKey)) continue
          const task = this.createTask(mission, seed, { source: 'bootstrap', seedKey })
          created.push(task)
          createdNow += 1
        }
        this.store.update('mission', mission.id, current => current.appliedSeedTasks ? current : ({ ...current, appliedSeedTasks: true }))
      })
      mission = this.store.get('mission', mission.id)
    }
    const createdToday = this.store.list('task', { missionId: mission.id }).filter(task => Date.parse(task.createdAt || 0) >= Date.parse(dayStartIso())).length
    const newTaskLimit = Math.max(0, (mission.budgets?.maxNewTasksPerDay || 10) - createdToday)
    const maxOpen = mission.budgets?.maxOpenTasks || 8
    let open = this.openTasks(mission).length
    if (open >= maxOpen) return created
    const findings = this.store.list('finding', { missionId: mission.id }).filter(finding => finding.status === 'open')
    const experiments = this.store.list('experiment', { missionId: mission.id })
    for (const finding of findings) {
      if (open >= maxOpen) break
      if (createdNow >= newTaskLimit) break
      const existingTask = this.store.get('task', finding.taskId || '')
      if (existingTask && !['failed', 'parked', 'cancelled'].includes(existingTask.state)) continue
      const experimentId = newId('exp')
      const experiment = this.store.put('experiment', experimentId, {
        id: experimentId, missionId: mission.id, findingId: finding.id,
        title: `验证改进：${finding.title}`, hypothesis: `解决「${finding.title}」将改善真实使用体验且不触犯护栏。`,
        primaryMetric: mission.northStar?.metric || 'core_task_success_rate',
        guardrails: (mission.guardrails || []).map(item => item.metric),
        status: 'planned', outcome: null, taskId: null,
      })
      const description = [`来自真实体验信号的问题：${finding.title}`, finding.summary || '', `证据数量：${finding.evidenceCount}；路由：${(finding.routes || []).join(', ') || '未知'}`,
        '请基于证据定位根因并交付最小修复，并确保体验面的核心旅程仍可用。'].join('\n')
      const task = this.createTask(mission, {
        title: `修复：${finding.title.replace(/^体验面错误：/, '').replace(/^负面体验反馈：/, '').replace(/^体验摩擦信号：/, '')}`,
        description, priority: finding.severity === 'high' ? 80 : 65, riskTier: 'R1', writeScopes: ['**'],
        acceptanceCriteria: defaultAcceptance(mission),
      }, { experimentId, source: `finding:${finding.id}` })
      this.store.update('experiment', experimentId, exp => ({ ...exp, status: 'running', taskId: task.id }))
      this.store.update('finding', finding.id, item => ({ ...item, status: 'tasked', taskId: task.id, experimentId }))
      this.store.addEvent(mission.id, 'experiment/created', { experimentId, findingId: finding.id, title: experiment.title, taskId: task.id })
      open += 1
      createdNow += 1
      created.push(task)
    }
    return created
  }

  /** Close the experiment/finding with an explicit outcome and record a lesson. */
  onTaskClosed(mission, task, outcome) {
    if (task.state === 'closed' && task.outcome === outcome) return task
    if (task.experimentId) {
      const experiment = this.store.get('experiment', task.experimentId)
      if (experiment) {
        this.store.update('experiment', experiment.id, exp => ({ ...exp, status: 'decided', outcome, decidedAt: nowIso() }))
        this.store.addEvent(mission.id, 'experiment/decided', { experimentId: experiment.id, taskId: task.id, outcome })
      }
      const finding = experiment ? this.store.get('finding', experiment.findingId) : null
      if (finding) {
        this.store.update('finding', finding.id, item => ({
          ...item, status: ['adopted', 'delivered_internal'].includes(outcome) ? 'resolved' : outcome === 'rolled_back' ? 'blocked' : 'open',
          outcome, resolvedAt: ['adopted', 'delivered_internal'].includes(outcome) ? nowIso() : null,
        }))
      }
    }
    const lesson = this.store.put('lesson', newId('lsn'), {
      missionId: mission.id, taskId: task.id, scope: mission.id, outcome,
      text: outcome === 'adopted' ? `改进「${task.title}」经观察窗验证无护栏退化并保留。` : outcome === 'delivered_internal' ? `改进「${task.title}」已通过项目验证并交付到项目。` : `改进「${task.title}」结果为 ${outcome}，已记录用于校准后续假设。`,
      evidenceRefs: [task.changeId, task.releaseId].filter(Boolean), createdAt: nowIso(), validUntil: null,
    })
    this.store.addEvent(mission.id, 'lesson/recorded', { lessonId: lesson.id, taskId: task.id, outcome })
    const closed = this.store.update('task', task.id, current => ({ ...current, state: 'closed', outcome, closedAt: nowIso() }))
    this.store.addEvent(mission.id, 'task/closed', { taskId: task.id, outcome })
    return closed
  }

  stats(mission) {
    const tasks = this.store.list('task', { missionId: mission.id })
    const closed = tasks.filter(task => task.state === 'closed')
    const adopted = closed.filter(task => task.outcome === 'adopted').length
    const rolledBack = closed.filter(task => task.outcome === 'rolled_back').length
    const active = tasks.filter(task => ['building', 'verifying', 'merge_queued', 'releasing', 'observing'].includes(task.state)).length
    const blocked = tasks.filter(task => ['blocked', 'failed', 'parked'].includes(task.state)).length
    const deliveredInternal = closed.filter(task => task.outcome === 'delivered_internal').length
    const denied = closed.filter(task => ['adopted', 'rolled_back'].includes(task.outcome)).length + tasks.filter(task => ['blocked', 'failed'].includes(task.state)).length
    const resolvedFindings = this.store.list('finding', { missionId: mission.id }).filter(finding => finding.status === 'resolved').length
    return {
      total: tasks.length, closed: closed.length, adopted, rolledBack, blocked, active, deliveredInternal, resolvedFindings,
      validatedImprovements: adopted,
      failedReleases: this.store.list('release', { missionId: mission.id }).filter(rel => ['failed', 'rolled_back'].includes(rel.status)).length,
      straightThroughRate: denied > 0 ? adopted / denied : null,
      openFindings: this.store.list('finding', { missionId: mission.id }).filter(finding => ['open', 'tasked'].includes(finding.status)).length,
    }
  }
}
