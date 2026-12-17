import os from 'node:os'
import path from 'node:path'

function defaultDshBin() {
  if (process.env.DSH_INSTALL_DIR) return path.join(process.env.DSH_INSTALL_DIR, 'lib', 'bin.js')
  const argv1 = process.argv[1] || ''
  if (/[/\\]lib[/\\]bin\.js$/.test(argv1)) return argv1
  return ''
}

/**
 * Resolve deployment-level configuration. Secrets never live here; only names of
 * environment/credential references do.
 */
export function resolveConfig(raw = {}) {
  const dshHome = path.resolve(raw.dshHome || process.env.DSH_HOME || path.join(os.homedir(), '.dsh'))
  const stateDir = path.resolve(raw.stateDir || path.join(dshHome, 'mission-tower'))
  const worker = raw.worker || {}
  const forge = raw.forge || {}
  const experience = raw.experience || {}
  const github = forge.github || {}
  const release = raw.release || {}
  const verifier = raw.verifier || {}

  return {
    stateDir,
    dshHome,
    tickIntervalMs: Number(raw.tickIntervalMs) > 0 ? Number(raw.tickIntervalMs) : 1500,
    autoTick: raw.autoTick !== false,
    observationWindowMs: Number(raw.observationWindowMs) > 0 ? Number(raw.observationWindowMs) : 30000,
    externalStopFile: path.resolve(raw.externalStopFile || path.join(path.dirname(stateDir), 'MISSION_TOWER_STOP')),
    worker: {
      adapter: worker.adapter || 'acp',
      isolation: worker.isolation || 'same-user',
      nodePath: worker.nodePath || process.execPath,
      dshBin: worker.dshBin || defaultDshBin(),
      dshHome: path.resolve(worker.dshHome || path.join(stateDir, 'worker-home')),
      model: worker.model || '',
      timeoutMs: Number(worker.timeoutMs) > 0 ? Number(worker.timeoutMs) : 180000,
      startupTimeoutMs: Number(worker.startupTimeoutMs) > 0 ? Number(worker.startupTimeoutMs) : 30000,
      estimatedTokensPerAttempt: Number(worker.estimatedTokensPerAttempt) > 0 ? Number(worker.estimatedTokensPerAttempt) : 4000,
      maxTurns: Number(worker.maxTurns) > 0 ? Number(worker.maxTurns) : 1,
      extraArgs: Array.isArray(worker.extraArgs) ? worker.extraArgs.map(String) : [],
      env: worker.env && typeof worker.env === 'object' ? worker.env : {},
      permissionPolicy: worker.permissionPolicy || 'reject',
      patchFile: worker.patchFile || '',
    },
    forge: {
      defaultProvider: forge.defaultProvider || 'local',
      github: {
        apiBaseUrl: github.apiBaseUrl || 'https://api.github.com',
        gitBaseUrl: String(github.gitBaseUrl || 'https://github.com').replace(/\/$/, ''),
        tokenEnv: github.tokenEnv || 'MISSION_TOWER_GITHUB_TOKEN',
        credentialRef: github.credentialRef || 'MISSION_TOWER_GITHUB_TOKEN',
        botName: github.botName || 'mission-tower-bot',
        botEmail: github.botEmail || 'mission-tower-bot@users.noreply.github.com',
      },
      local: {
        managedRoot: path.resolve((forge.local && forge.local.managedRoot) || path.join(stateDir, 'git')),
      },
    },
    release: {
      root: path.resolve(release.root || path.join(stateDir, 'experience')),
      buildTimeoutMs: Number(release.buildTimeoutMs) > 0 ? Number(release.buildTimeoutMs) : 120000,
      observationWindowMs: Number(release.observationWindowMs) > 0 ? Number(release.observationWindowMs) : 30000,
      rollbackOnGuardrail: release.rollbackOnGuardrail !== false,
      smokeCommand: release.smokeCommand || '',
    },
    experience: {
      host: experience.host || '127.0.0.1',
      port: experience.port === 0 ? 0 : Number(experience.port) > 0 ? Number(experience.port) : 19393,
      publicBaseUrl: String(experience.publicBaseUrl || '').replace(/\/$/, ''),
      maxBodyBytes: Number(experience.maxBodyBytes) > 0 ? Number(experience.maxBodyBytes) : 512 * 1024,
      rawRetentionDays: Number(experience.rawRetentionDays) > 0 ? Number(experience.rawRetentionDays) : 14,
      maxSignalsPerMinute: Number(experience.maxSignalsPerMinute) > 0 ? Number(experience.maxSignalsPerMinute) : 240,
      maxSignalsPerMission: Number(experience.maxSignalsPerMission) > 0 ? Number(experience.maxSignalsPerMission) : 20000,
    },
    verifier: {
      agentEnabled: verifier.agentEnabled === true,
      timeoutMs: Number(verifier.timeoutMs) > 0 ? Number(verifier.timeoutMs) : 120000,
    },
    model: {
      provider: (raw.model && raw.model.provider) || 'deepseek-official',
      name: (raw.model && raw.model.name) || '',
    },
  }
}
