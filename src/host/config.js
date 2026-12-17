import os from 'node:os'
import path from 'node:path'
import { TowerError } from './util.js'

function finiteNumber(value, fallback, { min = -Infinity, max = Number.MAX_SAFE_INTEGER, integer = false } = {}) {
  const n = Number(value)
  if (!Number.isFinite(n) || n < min || n > max) return fallback
  return integer ? Math.floor(n) : n
}

function positiveInt(value, fallback, min = 1, max = 2147483647) {
  return finiteNumber(value, fallback, { min, max, integer: true })
}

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

  const releaseObs = release.observationWindowMs ?? raw.observationWindowMs
  const isolation = worker.isolation || 'same-user'
  if (!['same-user', 'external'].includes(isolation)) throw new TowerError(`不支持的 worker.isolation：${isolation}；仅支持 same-user（软隔离）或 external（外部信任域）`, 'CONFIG_INVALID')
  const port = experience.port === 0 || experience.port === '0' ? 0 : finiteNumber(experience.port, 19393, { min: 1, max: 65535, integer: true })
  return {
    stateDir,
    dshHome,
    tickIntervalMs: positiveInt(raw.tickIntervalMs, 1500, 50, 2147483647),
    autoTick: raw.autoTick !== false,
    externalStopFile: path.resolve(raw.externalStopFile || path.join(path.dirname(stateDir), 'MISSION_TOWER_STOP')),
    worker: {
      adapter: worker.adapter || 'acp',
      isolation,
      nodePath: worker.nodePath || process.execPath,
      dshBin: worker.dshBin || defaultDshBin(),
      dshHome: path.resolve(worker.dshHome || path.join(stateDir, 'worker-home')),
      timeoutMs: positiveInt(worker.timeoutMs, 180000, 1000, 2147483647),
      startupTimeoutMs: positiveInt(worker.startupTimeoutMs, 30000, 1000, 2147483647),
      estimatedTokensPerAttempt: positiveInt(worker.estimatedTokensPerAttempt, 4000, 1, 100000000),
      extraArgs: Array.isArray(worker.extraArgs) ? worker.extraArgs.map(String) : [],
      env: worker.env && typeof worker.env === 'object' ? worker.env : {},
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
      buildTimeoutMs: positiveInt(release.buildTimeoutMs, 120000, 1000, 2147483647),
      observationWindowMs: positiveInt(releaseObs, 8000, 100, 2147483647),
      minSampleSignals: finiteNumber(release.minSampleSignals, 1, { min: 0, max: 100000, integer: true }),
      rollbackOnGuardrail: release.rollbackOnGuardrail !== false,
      smokeCommand: release.smokeCommand || '',
    },
    experience: {
      host: experience.host || '127.0.0.1',
      port,
      publicBaseUrl: String(experience.publicBaseUrl || '').trim().replace(/\/+$/, ''),
      maxBodyBytes: positiveInt(experience.maxBodyBytes, 512 * 1024, 1024, 50 * 1024 * 1024),
      rawRetentionDays: positiveInt(experience.rawRetentionDays, 14, 1, 3650),
      maxSignalsPerMinute: positiveInt(experience.maxSignalsPerMinute, 240, 1, 1000000),
      maxSignalsPerMission: positiveInt(experience.maxSignalsPerMission, 20000, 1, 10000000),
    },
    verifier: {
      agentEnabled: verifier.agentEnabled === true,
      timeoutMs: positiveInt(verifier.timeoutMs, 120000, 1000, 2147483647),
    },
  }
}
