function ok(value) {
  return { ok: true, value: value === undefined ? null : value }
}

function fail(code, message) {
  return { ok: false, error: { code: code === 'bad-request' ? 'bad-request' : 'internal', message, details: {} } }
}

/**
 * Register `/api/missiontower/<action>` routes over DSH's authenticated
 * connection fetch service. Client uses `connection.rpc.call('/api', ...)`.
 */
export function registerMissionTowerRpc(ctx, service) {
  const connection = typeof ctx.get === 'function' ? ctx.get('connection') : ctx.connection
  const fetchService = connection && connection.fetch
  if (!fetchService || typeof fetchService.register !== 'function') {
    ctx.logger?.warn?.('dsh-mission-tower: connection.fetch is unavailable; Mission Control RPC routes are off')
    return false
  }

  const handlers = {
    state: async payload => service.getSnapshot(payload && typeof payload === 'object' ? payload : {}),
    preflight: async payload => service.preflightInput(payload?.input),
    createMission: async payload => service.createMission(payload?.input, { launch: payload?.launch === true }),
    launchMission: async payload => service.launchMission(payload?.id),
    createDemo: async () => service.createDemoMission(),
    tick: async () => service.tick(),
    backup: async () => service.createBackup('manual'),
    emergency: async payload => service.emergency(payload || {}),
  }

  const disposers = []
  for (const [action, handler] of Object.entries(handlers)) {
    const dispose = fetchService.register({
      path: `/api/missiontower/${action}`,
      methods: ['POST'],
      requestBody: 'buffered',
      fetch: async request => {
        let rpcId = 'invalid-request'
        let payload = {}
        try {
          const body = await request.json()
          if (typeof body?.rpcId === 'string') rpcId = body.rpcId
          const raw = body?.payload
          if (raw !== undefined && raw !== null && typeof raw === 'object') {
            payload = raw.args !== undefined && raw.args !== null && typeof raw.args === 'object' ? raw.args : raw
          } else if (body?.args !== undefined && body.args !== null && typeof body.args === 'object') {
            payload = body.args
          }
        } catch {
          return Response.json({ type: 'server-response', rpcId, result: fail('bad-request', '请求体不是合法 JSON') })
        }
        try {
          if (service.ready) await service.ready
          const value = await handler(payload)
          return Response.json({ type: 'server-response', rpcId, result: ok(value) })
        } catch (error) {
          const badRequest = typeof error?.code === 'string' && (error.code.startsWith('CHARTER_') || error.code === 'POLICY_RISK_TIER')
          const message = error && typeof error.message === 'string' ? error.message : '内部错误'
          if (!badRequest) ctx.logger?.warn?.(`dsh-mission-tower: /api/missiontower/${action} failed: ${message}`)
          return Response.json({ type: 'server-response', rpcId, result: fail(badRequest ? 'bad-request' : 'internal', message) })
        }
      },
    })
    if (typeof dispose === 'function') disposers.push(dispose)
  }
  const cleanup = () => { for (const dispose of disposers) { try { dispose() } catch { /* unload best effort */ } } }
  if (typeof ctx.effect === 'function') ctx.effect(() => cleanup, 'dsh-mission-tower: rpc routes')
  return true
}
