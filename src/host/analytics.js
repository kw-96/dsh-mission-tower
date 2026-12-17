import { shortHash, truncate } from './util.js'

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8' }

/** Experience analytics: turn raw probe signals into guardrail metrics and evidence-bearing Findings. */
export class ExperienceAnalytics {
  constructor(service) {
    this.service = service
    this.store = service.store
  }

  summarize(mission) {
    const signals = this.store.listSignals(mission.id, { limit: 5000 })
    const byType = {}
    let errorCount = 0
    let negative = 0
    let positive = 0
    let lastSignalAt = null
    const latencies = []
    for (const signal of signals) {
      byType[signal.type] = (byType[signal.type] || 0) + 1
      if (!lastSignalAt || signal.createdAt > lastSignalAt) lastSignalAt = signal.createdAt
      if (signal.type === 'error') errorCount += 1
      if (signal.type === 'feedback') {
        if (signal.data?.sentiment === 'negative') negative += 1
        else if (signal.data?.sentiment === 'positive') positive += 1
      }
      if (signal.type === 'performance' && Number.isFinite(signal.value)) latencies.push(signal.value)
    }
    latencies.sort((a, b) => a - b)
    const p95 = latencies.length ? latencies[Math.min(latencies.length - 1, Math.floor(latencies.length * 0.95))] : 0
    return { total: signals.length, byType, errorCount, negativeFeedback: negative, positiveFeedback: positive, p95LatencyMs: p95, lastSignalAt }
  }

  releaseSignals(mission, releaseId) {
    return this.store.listSignals(mission.id, { limit: 5000 }).filter(signal => signal.releaseId === releaseId)
  }

  metricsForRelease(mission, releaseId) {
    const signals = this.releaseSignals(mission, releaseId)
    const errorCount = signals.filter(signal => signal.type === 'error').length
    const negativeFeedback = signals.filter(signal => signal.type === 'feedback' && signal.data?.sentiment === 'negative').length
    const positiveFeedback = signals.filter(signal => signal.type === 'feedback' && signal.data?.sentiment === 'positive').length
    const latencies = signals.filter(signal => signal.type === 'performance' && Number.isFinite(signal.value)).map(signal => signal.value).sort((a, b) => a - b)
    const p95LatencyMs = latencies.length ? latencies[Math.min(latencies.length - 1, Math.floor(latencies.length * 0.95))] : 0
    const conversions = signals.filter(signal => signal.type === 'conversion' && Number.isFinite(signal.value))
    return { errorCount, negativeFeedback, positiveFeedback, p95LatencyMs, totalSignals: signals.length, conversions: conversions.length, error_count: errorCount, negative_feedback: negativeFeedback, p95_latency_ms: p95LatencyMs }
  }

  /** Evaluate a release's observation window against the mission's versioned guardrails. */
  evaluateRelease(mission, release) {
    const metrics = this.metricsForRelease(mission, release.id)
    const violations = []
    for (const guardrail of mission.guardrails || []) {
      const value = metrics[guardrail.metric] ?? metrics[guardrail.metric.replace(/_/g, '')]
      if (!Number.isFinite(value)) continue
      if (Number.isFinite(guardrail.max) && value > guardrail.max) violations.push({ metric: guardrail.metric, label: guardrail.label || guardrail.metric, value, limit: guardrail.max, direction: 'max' })
      if (Number.isFinite(guardrail.min) && value < guardrail.min) violations.push({ metric: guardrail.metric, label: guardrail.label || guardrail.metric, value, limit: guardrail.min, direction: 'min' })
    }
    return { violated: violations.length > 0, violations, metrics, sampleCount: metrics.totalSignals }
  }

  /**
   * Convert raw error / negative feedback / performance signals into deduplicated
   * Findings. Returns the findings touched this pass.
   */
  deriveFindings(mission) {
    const touched = []
    const signals = this.store.listSignals(mission.id, { limit: 5000 })
    const groups = new Map()
    for (const signal of signals) {
      if (signal.type === 'error') {
        const key = `error:${signal.name || 'unknown'}:${signal.route || ''}`
        const item = groups.get(key) || { kind: 'error', key, title: `体验面错误：${signal.name || '未知错误'}`, texts: [], ids: [], routes: new Set(), latest: signal }
        item.ids.push(signal.id); item.routes.add(signal.route || '/'); item.latest = signal
        if (signal.data?.message) item.texts.push(String(signal.data.message))
        groups.set(key, item)
      } else if (signal.type === 'feedback' && signal.data?.sentiment === 'negative') {
        const message = truncate(String(signal.data?.text || '用户感到不顺手'), 300)
        const key = `feedback:${shortHash(message + ':' + (signal.route || ''))}`
        const item = groups.get(key) || { kind: 'feedback', key, title: `负面体验反馈：${message}`, texts: [], ids: [], routes: new Set(), latest: signal }
        item.ids.push(signal.id); item.routes.add(signal.route || '/'); item.latest = signal
        item.texts.push(message)
        groups.set(key, item)
      } else if (signal.type === 'metric' && signal.name === 'friction' && Number(signal.value) > 0) {
        const key = `friction:${signal.route || ''}`
        const item = groups.get(key) || { kind: 'friction', key, title: `体验摩擦信号：${signal.route || '核心旅程'}`, texts: [], ids: [], routes: new Set(), latest: signal }
        item.ids.push(signal.id); item.routes.add(signal.route || '/'); item.latest = signal
        groups.set(key, item)
      }
    }
    for (const item of groups.values()) {
      const existing = this.store.list('finding', { missionId: mission.id }).find(finding => finding.dedupeKey === item.key)
      const evidenceIds = [...new Set(item.ids)].slice(-20)
      if (existing) {
        const changed = existing.evidenceCount !== item.ids.length || existing.evidenceIds.length !== evidenceIds.length
        const reopened = changed && ['resolved', 'blocked'].includes(existing.status)
        const updated = this.store.update('finding', existing.id, finding => ({
          ...finding, evidenceCount: item.ids.length, evidenceIds,
          routes: [...item.routes], latestSignalAt: item.latest.createdAt,
          ...(reopened && ['resolved', 'blocked'].includes(finding.status)
            ? { status: 'open', taskId: null, experimentId: null, outcome: null, resolvedAt: null }
            : {}),
        }))
        touched.push(updated)
      } else {
        const finding = this.store.put('finding', `fnd_${shortHash(item.key + mission.id, 12)}`, {
          id: `fnd_${shortHash(item.key + mission.id, 12)}`, missionId: mission.id, kind: item.kind,
          title: item.title, summary: truncate(item.texts.join('；') || item.title, 1000),
          severity: item.kind === 'error' && item.ids.length >= 3 ? 'high' : 'medium',
          status: 'open', dedupeKey: item.key, evidenceCount: item.ids.length, evidenceIds,
          routes: [...item.routes], latestSignalAt: item.latest.createdAt, taskId: null, experimentId: null,
        })
        this.store.addEvent(mission.id, 'finding/created', { findingId: finding.id, title: finding.title, kind: finding.kind, evidenceCount: finding.evidenceCount })
        touched.push(finding)
      }
    }
    return touched
  }
}

export { MIME }
