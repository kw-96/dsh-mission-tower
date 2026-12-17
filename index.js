/**
 * dsh-mission-tower Host entry.
 *
 * The bundle inserts one Host row. This entry starts the Mission Tower control
 * plane and registers the authenticated RPC routes used by the browser panel.
 */

import { MissionTowerService } from './src/host/service.js'
import { registerMissionTowerRpc } from './src/host/rpc.js'

export const name = 'dsh-mission-tower'
export const inject = []

/**
 * @param {any} ctx - Cordis Host context.
 * @param {Record<string, any>} [config] - Optional deployment-level configuration.
 */
export function apply(ctx, config = {}) {
  const service = new MissionTowerService(ctx, { config })
  const ready = service.init()
  ready.catch(error => {
    try { ctx.logger?.warn?.(`dsh-mission-tower: initialization failed: ${error?.message || error}`) } catch { /* ignore */ }
  })

  if (typeof ctx.effect === 'function') {
    // Return the stop promise so Cordis can await graceful lease release during disposal.
    ctx.effect(() => () => service.stop(), 'dsh-mission-tower: control plane lifecycle')
  }

  const register = () => { registerMissionTowerRpc(ctx, service) }
  if (typeof ctx.inject === 'function') {
    // RPC routes need the authenticated Host connection service.
    ctx.inject(['connection'], () => register())
  } else {
    register()
  }
  return service
}
