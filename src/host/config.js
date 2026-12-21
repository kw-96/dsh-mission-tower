import os from 'node:os'
import path from 'node:path'
import fs from 'node:fs'
import { TowerError } from './util.js'

function finiteNumber(value, fallback, { min = -Infinity, max = Number.MAX_SAFE_INTEGER, integer = false } = {}) {
  const n = Number(value)
  if (!Number.isFinite(n) || n < min || n > max) return fallback
  return integer ? Math.floor(n) : n
}

function positiveInt(value, fallback, min = 1, max = 2147483647) {
  return finiteNumber(value, fallback, { min, max, integer: true })
}

/**
 * 定位出进程 ACP Worker 使用的 DSH CLI 入口。
 *
 * 桌面端 Host 运行在 Electron Node 模式，argv 不以 `lib/bin.js` 结尾，DSH 安装位于 `app.asar` 内。
 * 显式 `DSH_INSTALL_DIR` 始终权威；否则优先 Electron 打包的 resources 目录，再按进程 argv 锚点解析，
 * 并通过（支持 ASAR 的）真实文件系统确认存在，缺失时保留 legacy argv 路径用于诊断。
 */
export function resolveDshBin({ env = process.env, argv = process.argv, execPath = process.execPath, resourcesPath = (process).resourcesPath } = {}) {
  // 显式 DSH_INSTALL_DIR 是锁定运行时的覆盖项；即使路径失效也原样返回，由预检报错，不能静默改用其他 DSH。
  const installDir = typeof env?.DSH_INSTALL_DIR === 'string' ? env.DSH_INSTALL_DIR : ''
  if (installDir) return path.join(installDir, 'lib', 'bin.js')
  const args = Array.isArray(argv) ? argv : []
  const legacyArgv = typeof args[1] === 'string' && /[/\\]lib[/\\]bin\.js$/.test(args[1]) ? args[1] : ''
  const candidates = []
  const add = value => {
    if (typeof value !== 'string' || !value || value.startsWith('-')) return
    candidates.push(path.resolve(value))
  }
  const addPackageUnder = base => {
    if (typeof base !== 'string' || !base) return
    add(path.join(base, 'node_modules', '@deepseek-ai', 'dsh', 'lib', 'bin.js'))
  }
  const resourceRoots = []
  if (typeof resourcesPath === 'string' && resourcesPath) resourceRoots.push(resourcesPath)
  if (typeof execPath === 'string' && execPath) {
    resourceRoots.push(path.join(path.dirname(execPath), 'resources'))
    resourceRoots.push(path.join(path.dirname(execPath), 'Resources'))
  }
  for (const root of resourceRoots) {
    add(path.join(root, 'app.asar', 'dsh', 'node_modules', '@deepseek-ai', 'dsh', 'lib', 'bin.js'))
    add(path.join(root, 'app.asar.unpacked', 'dsh', 'node_modules', '@deepseek-ai', 'dsh', 'lib', 'bin.js'))
    addPackageUnder(path.join(root, 'dsh'))
    addPackageUnder(path.join(root, 'app.asar', 'dsh'))
  }
  // 打包内置入口优先于从 argv 祖先目录反推的包，避免用户家目录里的同名 DSH 覆盖桌面内置运行时。
  if (legacyArgv) add(legacyArgv)
  for (const raw of args) {
    if (typeof raw !== 'string' || !raw || raw.startsWith('-')) continue
    const anchor = path.resolve(raw)
    if (/\.(?:m?js|cjs)$/i.test(anchor) && /(?:^|[/\\])bin\.js$/i.test(anchor)) add(anchor)
    addPackageUnder(anchor)
    let dir = /\.(?:m?js|cjs)$/i.test(anchor) ? path.dirname(anchor) : anchor
    for (let depth = 0; depth < 10; depth += 1) {
      addPackageUnder(dir)
      const parent = path.dirname(dir)
      if (parent === dir) break
      dir = parent
    }
  }
  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return candidate
    } catch { /* try the next candidate; ASAR paths may be unreadable outside Electron */ }
  }
  return legacyArgv || ''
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
      dshBin: worker.dshBin || resolveDshBin(),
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
