import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { newId, nowIso, TowerError, truncate } from './util.js'
import { runShellCommand } from './verifier.js'

function walkFiles(root, base = root, out = []) {
  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    const full = path.join(root, entry.name)
    const relative = path.relative(base, full).replace(/\\/g, '/')
    if (relative === '.git' || relative === 'node_modules' || entry.name === '.git') continue
    if (entry.isSymbolicLink()) throw new TowerError(`发布目录不允许包含符号链接：${path.relative(base, full)}`, 'RELEASE_SYMLINK')
    if (entry.isDirectory()) walkFiles(full, base, out)
    else if (entry.isFile()) out.push(path.relative(base, full).replace(/\\/g, '/'))
  }
  return out
}

export function hashDirectory(root) {
  const hash = createHash('sha256')
  for (const file of walkFiles(root).sort()) {
    hash.update(file + '\0')
    hash.update(fs.readFileSync(path.join(root, file)))
    hash.update('\0')
  }
  return hash.digest('hex')
}

/**
 * Release Controller: builds immutable artifacts, deploys to the pre-authorized
 * experience surface via an atomic pointer, observes, and rolls back.
 */
export class ReleaseController {
  constructor(service) {
    this.service = service
    this.config = service.config.release
    this.git = service.gitBroker
  }

  missionRoot(mission) {
    return path.join(this.config.root, mission.id)
  }

  releasesRoot(mission) {
    return path.join(this.missionRoot(mission), 'releases')
  }

  pointerPath(mission) {
    return path.join(this.missionRoot(mission), 'current.json')
  }

  releaseDir(mission, releaseId) {
    return path.join(this.releasesRoot(mission), releaseId)
  }

  readPointer(mission) {
    try {
      return JSON.parse(fs.readFileSync(this.pointerPath(mission), 'utf8'))
    } catch (error) {
      if (error?.code === 'ENOENT') return { releaseId: null, previousReleaseId: null }
      throw new TowerError(`体验发布指针损坏或不可读：${error.code || error.message}`, 'RELEASE_POINTER_INVALID')
    }
  }

  writePointer(mission, pointer) {
    fs.mkdirSync(this.missionRoot(mission), { recursive: true })
    const tmp = this.pointerPath(mission) + '.' + process.pid + '.tmp'
    fs.writeFileSync(tmp, JSON.stringify({ ...pointer, updatedAt: nowIso() }, null, 2))
    fs.renameSync(tmp, this.pointerPath(mission))
    return pointer
  }

  async preflight(mission) {
    try {
      // Do not create mission-specific directories during preflight; only verify the shared release root is usable.
      fs.mkdirSync(this.config.root, { recursive: true })
      fs.accessSync(this.config.root, fs.constants.W_OK)
      return { ok: true, detail: `本地体验通道 · ${this.config.root}` }
    } catch (error) {
      return { ok: false, detail: `发布目录不可写：${error.message}` }
    }
  }

  currentRelease(mission) {
    const pointer = this.readPointer(mission)
    if (!pointer.releaseId) return null
    return this.service.store.get('release', pointer.releaseId) || null
  }

  /** Build from the exact merged commit and atomically point the experience surface at it. */
  async deploy(mission, task, change) {
    const mirror = this.git.mirrorPath(mission)
    const commitSha = change.mergedSha || change.headSha
    await this.git.ensureCommit(mission, commitSha)
    const releaseId = newId('rel')
    const dir = this.releaseDir(mission, releaseId)
    fs.mkdirSync(path.dirname(dir), { recursive: true })
    await this.git.run(['-C', mirror, 'worktree', 'add', '--detach', dir, commitSha], { timeoutMs: 60000 })
    try {
      await this.git.prepareNodeDependencies(mission, dir)
      const buildCommand = mission.verification?.buildCommand
      let buildLog = ''
      if (buildCommand) {
        const build = await runShellCommand(buildCommand, { cwd: dir, timeoutMs: this.config.buildTimeoutMs })
        buildLog = `${build.stdout}${build.stderr ? '\n' + build.stderr : ''}`.trim()
        if (!build.passed) throw new TowerError(`构建失败：${truncate(buildLog, 600)}`, 'RELEASE_BUILD_FAILED')
      }
      if (this.config.smokeCommand) {
        const smoke = await runShellCommand(this.config.smokeCommand, { cwd: dir, timeoutMs: this.config.buildTimeoutMs })
        const smokeLog = `${smoke.stdout}${smoke.stderr ? '\n' + smoke.stderr : ''}`.trim()
        if (!smoke.passed) throw new TowerError(`发布冒烟检查失败：${truncate(smokeLog, 600)}`, 'RELEASE_SMOKE_FAILED')
      }
      // Dependency caches are build-time only; never ship or expose them in the immutable artifact.
      try {
        const depLink = path.join(dir, 'node_modules')
        if (fs.existsSync(depLink) && fs.lstatSync(depLink).isSymbolicLink()) fs.unlinkSync(depLink)
      } catch { /* ignore */ }
      const gitMarker = path.join(dir, '.git')
      try { if (fs.lstatSync(gitMarker).isFile()) fs.rmSync(gitMarker, { force: true }) } catch { /* no marker */ }
      const entryPath = mission.experience?.entryPath || 'index.html'
      let entryValid = false
      try { entryValid = fs.statSync(path.join(dir, entryPath)).isFile() } catch { entryValid = false }
      if (!entryValid) throw new TowerError(`体验入口缺失或不是文件：${entryPath}`, 'RELEASE_ENTRY_MISSING')
      const digest = hashDirectory(dir)
      const pointer = this.readPointer(mission)
      const previousReleaseId = pointer.releaseId || null
      const previous = previousReleaseId ? this.service.store.get('release', previousReleaseId) : null
      const count = this.service.store.list('release', { missionId: mission.id }).length + 1
      const now = Date.now()
      const observationWindowMs = Number(mission.releaseObservationMs) > 0 ? Number(mission.releaseObservationMs) : this.config.observationWindowMs
      const rolloutPercent = Math.max(1, Math.min(100, Number(mission.autonomy?.currentAllowance?.exposurePercent) || 100))
      let release
      this.service.store.tx(() => {
        release = this.service.store.put('release', releaseId, {
          id: releaseId, missionId: mission.id, taskId: task.id, changeId: change.id, version: `v${count}`,
          artifactDigest: digest, artifactPath: dir, entryPath, previousReleaseId, status: 'observing', verdict: null,
          rolloutPercent, deployedAt: nowIso(now), observationUntil: nowIso(now + observationWindowMs),
          endedAt: null, metrics: {}, buildLog: truncate(buildLog, 2000), commitSha,
        })
        if (previous && previous.status !== 'superseded') this.service.store.update('release', previous.id, rel => ({ ...rel, status: 'superseded' }))
      })
      try {
        this.writePointer(mission, { missionId: mission.id, releaseId, previousReleaseId, version: release.version })
      } catch (pointerError) {
        // Compensate ledger state if the atomic pointer swap fails; never leave a ghost observing release.
        try {
          this.service.store.tx(() => {
            this.service.store.delete('release', releaseId)
            if (previous) this.service.store.update('release', previous.id, rel => ({ ...rel, status: previous.status }))
          })
        } catch { /* recovery error is reported below */ }
        throw pointerError
      }
      this.service.store.addEvent(mission.id, 'release/deployed', { releaseId, version: release.version, taskId: task.id, artifactDigest: digest, previousReleaseId })
      return release
    } catch (error) {
      try { await this.git.run(['-C', mirror, 'worktree', 'remove', '--force', dir], { timeoutMs: 30000 }) } catch { /* ignore */ }
      try { fs.rmSync(dir, { recursive: true, force: true }) } catch { /* ignore */ }
      throw error
    }
  }

  /** Switch the experience surface back to the previous known-good artifact. */
  rollback(mission, release, reason = '护栏触发自动回滚') {
    const pointer = this.readPointer(mission)
    if (pointer.releaseId !== release.id) {
      // A newer release already owns the experience pointer; do not clobber it.
      const rolled = this.service.store.update('release', release.id, rel => ({
        ...rel, status: 'rolled_back', verdict: 'rolled_back', endedAt: nowIso(), rollbackReason: reason,
      }))
      this.service.store.addEvent(mission.id, 'release/rolled_back', { releaseId: release.id, restoredReleaseId: null, reason, pointerAlreadyMoved: true })
      return rolled
    }
    const previousId = release.previousReleaseId || pointer.previousReleaseId || null
    const previous = previousId ? this.service.store.get('release', previousId) : null
    let usable = false
    if (previous) {
      try {
        const prevDir = this.releaseDir(mission, previousId)
        const prevEntry = path.join(prevDir, previous.entryPath || 'index.html')
        usable = fs.existsSync(prevDir) && fs.statSync(prevEntry).isFile() && hashDirectory(prevDir) === previous.artifactDigest
      } catch { usable = false }
    }
    if (usable) {
      this.writePointer(mission, { missionId: mission.id, releaseId: previousId, previousReleaseId: previous.previousReleaseId || null, version: previous.version, rollbackOf: release.id })
      this.service.store.update('release', previousId, rel => ({ ...rel, status: 'active' }))
    } else {
      this.writePointer(mission, { missionId: mission.id, releaseId: null, previousReleaseId: null, rollbackOf: release.id })
    }
    const rolled = this.service.store.update('release', release.id, rel => ({
      ...rel, status: 'rolled_back', verdict: 'rolled_back', endedAt: nowIso(), rollbackReason: reason,
    }))
    this.service.store.addEvent(mission.id, 'release/rolled_back', { releaseId: release.id, restoredReleaseId: usable ? previousId : null, reason })
    return rolled
  }

  promote(mission, release, verdict = 'adopted') {
    const pointer = this.readPointer(mission)
    if (pointer.releaseId !== release.id) {
      return this.service.store.update('release', release.id, rel => ({ ...rel, status: 'superseded', verdict, endedAt: nowIso() }))
    }
    return this.service.store.update('release', release.id, rel => ({
      ...rel, status: 'active', verdict, endedAt: nowIso(),
    }))
  }
}
