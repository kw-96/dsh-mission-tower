import fs from 'node:fs'
import path from 'node:path'
import { execFile } from 'node:child_process'
import { isUtf8 } from 'node:buffer'
import { checkWriteScope } from './policy.js'
import { redact, safeMessage, sha256, TowerError } from './util.js'

const MAX_FILE_BYTES = 2 * 1024 * 1024
const SECRET_PATTERN = /(?:gh[opsur]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|sk-[A-Za-z0-9]{24,}|-----BEGIN [A-Z ]*PRIVATE KEY-----)/

function scrubbedEnv(extra = {}) {
  const out = {}
  for (const [key, value] of Object.entries(process.env)) {
    if (value === undefined) continue
    if (key.startsWith('DSH_')) continue
    if (/(?:KEY|PASSWORD|SECRET|TOKEN|CREDENTIAL)/i.test(key)) continue
    out[key] = value
  }
  return { ...out, GIT_TERMINAL_PROMPT: '0', GIT_LFS_SKIP_SMUDGE: '1', GIT_CONFIG_NOSYSTEM: '1', GIT_LITERAL_PATHSPECS: '1', ...extra }
}

function clampTimeout(value, fallback = 60000) {
  const n = Number(value)
  return Number.isFinite(n) && n > 0 ? Math.min(2147483647, Math.max(1000, Math.floor(n))) : fallback
}

/**
 * Control-plane-owned Git operations. Workers never write the shared .git
 * directory: they edit a checked-out worktree and the broker validates and commits.
 */
export class GitBroker {
  constructor({ config, stateDir }) {
    this.config = config
    this.stateDir = stateDir
    this.worktreesRoot = path.join(stateDir, 'worktrees')
    this.verifyRoot = path.join(stateDir, 'verify')
    this.mirrorsRoot = config.forge?.local?.managedRoot || path.join(stateDir, 'git')
    this.emptyGitConfig = path.join(stateDir, 'gitconfig-empty')
    fs.mkdirSync(this.mirrorsRoot, { recursive: true })
    fs.mkdirSync(this.emptyGitConfig, { recursive: true })
    fs.writeFileSync(path.join(this.emptyGitConfig, 'config'), '', { flag: 'a' })
    this.askpassPath = path.join(stateDir, process.platform === 'win32' ? 'git-askpass.cmd' : 'git-askpass.sh')
    if (process.platform === 'win32') {
      const helper = path.join(stateDir, 'git-askpass-helper.js')
      fs.writeFileSync(helper, "const prompt = String(process.argv[2] || ''); process.stdout.write(/Username/i.test(prompt) ? 'x-access-token' : String(process.env.MT_GIT_TOKEN || ''));\n")
      const quoted = value => `"${String(value).replace(/"/g, '""')}"`
      fs.writeFileSync(this.askpassPath, `@echo off\r\n${quoted(process.execPath)} ${quoted(helper)} %*\r\n`)
    } else {
      fs.writeFileSync(this.askpassPath, '#!/bin/sh\ncase "$1" in\n  Username*) printf "%s" "x-access-token" ;;\n  *) printf "%s" "$MT_GIT_TOKEN" ;;\nesac\n')
      fs.chmodSync(this.askpassPath, 0o700)
    }
  }

  async githubToken() {
    const cfg = this.config.forge.github
    const token = this.tokenResolver ? await this.tokenResolver(cfg.tokenEnv, cfg.credentialRef) : (process.env[cfg.tokenEnv] || '')
    if (!token) throw new TowerError(`未配置 GitHub 凭据引用 ${cfg.credentialRef}`, 'GITHUB_NO_TOKEN')
    return token
  }

  githubRemoteUrl(mission) {
    const cfg = this.config.forge.github
    return `${cfg.gitBaseUrl}/${mission.repo.owner}/${mission.repo.repo}.git`
  }

  async run(args, opts = {}) {
    const cwd = opts.cwd
    const commandArgs = [
      '-c', `core.hooksPath=${process.platform === 'win32' ? 'NUL' : '/dev/null'}`,
      '-c', 'core.fsmonitor=false', '-c', 'core.autocrlf=false', '-c', 'advice.detachedHead=false',
      ...args,
    ]
    return new Promise((resolve, reject) => {
      execFile('git', commandArgs, {
        cwd, encoding: 'utf8', timeout: clampTimeout(opts.timeoutMs, 60000), maxBuffer: 16 * 1024 * 1024,
        windowsHide: true, env: scrubbedEnv({ GIT_CONFIG_GLOBAL: path.join(this.emptyGitConfig, 'config'), ...(opts.env || {}) }),
      }, (error, stdout, stderr) => {
        if (error) {
          const message = String(stderr || error.message || '').trim().slice(0, 800)
          const wrapped = new TowerError(`git ${args[0] || ''} 失败：${message || safeMessage(error)}`, opts.code || 'GIT_COMMAND_FAILED', { args: args.slice(0, 3) })
          wrapped.stdout = String(stdout || '')
          wrapped.stderr = String(stderr || '')
          reject(wrapped)
          return
        }
        resolve({ stdout: String(stdout || ''), stderr: String(stderr || '') })
      })
    })
  }

  /** Run Git and return raw stdout bytes (for inspecting staged blobs without following worktree state). */
  runBuffer(args, opts = {}) {
    const commandArgs = [
      '-c', `core.hooksPath=${process.platform === 'win32' ? 'NUL' : '/dev/null'}`,
      '-c', 'core.fsmonitor=false', '-c', 'core.autocrlf=false', '-c', 'advice.detachedHead=false',
      ...args,
    ]
    return new Promise((resolve, reject) => {
      execFile('git', commandArgs, {
        cwd: opts.cwd, encoding: 'buffer', timeout: clampTimeout(opts.timeoutMs, 60000), maxBuffer: 16 * 1024 * 1024,
        windowsHide: true, env: scrubbedEnv({ GIT_CONFIG_GLOBAL: path.join(this.emptyGitConfig, 'config'), ...(opts.env || {}) }),
      }, (error, stdout, stderr) => {
        if (error) { reject(new TowerError(`git ${args[0] || ''} 失败：${safeMessage(error)}`, opts.code || 'GIT_COMMAND_FAILED')); return }
        resolve(stdout)
      })
    })
  }

  mirrorPath(mission) {
    return path.join(this.mirrorsRoot, `${mission.id}.git`)
  }

  runExternal(bin, args, opts = {}) {
    return new Promise((resolve, reject) => {
      execFile(bin, args, {
        cwd: opts.cwd, encoding: 'utf8', timeout: clampTimeout(opts.timeoutMs, 180000), maxBuffer: 16 * 1024 * 1024,
        windowsHide: true, env: scrubbedEnv(opts.env || {}),
      }, (error, stdout, stderr) => {
        if (error) { reject(new Error(String(stderr || error.message || '').trim().slice(0, 500) || 'command failed')); return }
        resolve({ stdout: String(stdout || ''), stderr: String(stderr || '') })
      })
    })
  }

  async prepareMirror(mission) {
    const mirror = this.mirrorPath(mission)
    const branch = mission.repo.defaultBranch || 'main'
    if (mission.repo.provider === 'github') {
      const url = this.githubRemoteUrl(mission)
      const token = await this.githubToken()
      const authEnv = { GIT_ASKPASS: this.askpassPath, GIT_TERMINAL_PROMPT: '0', MT_GIT_TOKEN: token }
      if (!fs.existsSync(mirror)) {
        await this.run(['clone', '--bare', '--no-hardlinks', url, mirror], { timeoutMs: 180000, env: authEnv })
      }
      // GitHub's authoritative base branch lives on the remote; keep the managed local mirror in sync with CAS.
      let remoteSha = ''
      for (let attempt = 0; attempt < 3; attempt += 1) {
        await this.run(['-C', mirror, 'fetch', '--prune', '--no-tags', 'origin', `+refs/heads/${branch}:refs/remotes/origin/${branch}`], { timeoutMs: 120000, env: authEnv })
        remoteSha = (await this.run(['-C', mirror, 'rev-parse', `refs/remotes/origin/${branch}`], { timeoutMs: 30000 })).stdout.trim()
        let old = null
        try { old = (await this.run(['-C', mirror, 'rev-parse', `refs/heads/${branch}`], { timeoutMs: 30000 })).stdout.trim() } catch { old = null }
        if (old === remoteSha) break
        try {
          await this.run(['-C', mirror, 'update-ref', `refs/heads/${branch}`, remoteSha, ...(old ? [old] : [])], { timeoutMs: 30000 })
          break
        } catch (error) { if (attempt === 2) throw error }
      }
      this.ensureMirrorExcludes(mirror)
      return { mirrorPath: mirror, baseSha: remoteSha, branch }
    }
    const source = path.resolve(mission.repo.path || '')
    if (!fs.existsSync(source)) throw new TowerError(`本地仓库不存在：${source}`, 'REPO_NOT_FOUND')
    if (!fs.existsSync(path.join(source, '.git'))) throw new TowerError(`不是 Git 仓库：${source}`, 'REPO_NOT_GIT')
    if (!fs.existsSync(mirror)) {
      await this.run(['clone', '--bare', '--no-hardlinks', source, mirror], { timeoutMs: 120000 })
    } else {
      await this.run(['-C', mirror, 'fetch', '--prune', 'origin'], { timeoutMs: 120000 })
    }
    let baseSha
    try {
      baseSha = (await this.run(['-C', mirror, 'rev-parse', `refs/heads/${branch}`], { timeoutMs: 30000 })).stdout.trim()
    } catch {
      // A fresh bare clone of a non-bare repo maps source branch to refs/heads; tolerate origin/<branch> fallback.
      baseSha = (await this.run(['-C', mirror, 'rev-parse', `refs/remotes/origin/${branch}`], { timeoutMs: 30000, code: 'BASE_BRANCH_MISSING' })).stdout.trim()
      await this.run(['-C', mirror, 'update-ref', `refs/heads/${branch}`, baseSha], { timeoutMs: 30000 })
    }
    this.ensureMirrorExcludes(mirror)
    return { mirrorPath: mirror, baseSha, branch }
  }

  ensureMirrorExcludes(mirror) {
    try {
      const file = path.join(mirror, 'info', 'exclude')
      if (!fs.existsSync(path.dirname(file))) return
      const current = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : ''
      const additions = ['node_modules/', '.env', '.env.*', '.scratch/'].filter(pattern => !current.split(/\r?\n/).includes(pattern))
      if (additions.length) fs.appendFileSync(file, (current && !current.endsWith('\n') ? '\n' : '') + additions.join('\n') + '\n')
    } catch { /* best effort */ }
  }

  /** Reuse already-installed dependencies of a local DSH workspace without committing them. */
  linkLocalDependencies(mission, worktreePath) {
    try {
      if (mission.repo.provider !== 'local') return false
      const sourceModules = path.join(path.resolve(mission.repo.path || ''), 'node_modules')
      const target = path.join(worktreePath, 'node_modules')
      if (!fs.existsSync(sourceModules) || fs.existsSync(target)) return false
      fs.symlinkSync(sourceModules, target, process.platform === 'win32' ? 'junction' : 'dir')
      return true
    } catch { return false }
  }

  /** Best-effort dependency cache for existing Node projects (scripts disabled; ignored by Git). */
  async prepareNodeDependencies(mission, worktreePath) {
    try {
      const target = path.join(worktreePath, 'node_modules')
      if (fs.existsSync(target)) return false
      const pkgFile = path.join(worktreePath, 'package.json')
      if (!fs.existsSync(pkgFile)) return false
      let pkg
      try { pkg = JSON.parse(fs.readFileSync(pkgFile, 'utf8')) } catch { return false }
      const dependencies = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) }
      if (Object.keys(dependencies).length === 0) return false
      if (mission.repo.provider === 'local' && this.linkLocalDependencies(mission, worktreePath)) return true
      const lockHashes = {}
      for (const lockfile of ['package-lock.json', 'pnpm-lock.yaml', 'yarn.lock', 'npm-shrinkwrap.json']) {
        const lockPath = path.join(worktreePath, lockfile)
        lockHashes[lockfile] = fs.existsSync(lockPath) ? sha256(fs.readFileSync(lockPath)) : null
      }
      const installDependencies = { ...dependencies, ...(pkg.optionalDependencies || {}), ...(pkg.peerDependencies || {}) }
      const key = sha256(JSON.stringify({
        dependencies: pkg.dependencies || {}, devDependencies: pkg.devDependencies || {}, optionalDependencies: pkg.optionalDependencies || {}, peerDependencies: pkg.peerDependencies || {},
        locks: lockHashes, node: process.version, platform: process.platform, arch: process.arch, registry: process.env.npm_config_registry || '',
      })).slice(0, 20)
      const depsRoot = path.join(this.stateDir, 'git-deps')
      const depsDir = path.join(depsRoot, `${mission.id}-${key}`)
      const cacheModules = path.join(depsDir, 'node_modules')
      if (!fs.existsSync(cacheModules)) {
        fs.mkdirSync(depsRoot, { recursive: true })
        const lockDir = `${depsDir}.lock`
        let locked = false
        for (let attempt = 0; attempt < 120 && !fs.existsSync(cacheModules); attempt += 1) {
          try { fs.mkdirSync(lockDir); locked = true; break } catch { await new Promise(resolve => setTimeout(resolve, 250)) }
        }
        if (locked) {
          try {
            if (!fs.existsSync(cacheModules)) {
              const staging = path.join(depsRoot, `.staging-${mission.id}-${key}-${process.pid}-${Math.random().toString(36).slice(2, 8)}`)
              fs.mkdirSync(staging, { recursive: true })
              fs.writeFileSync(path.join(staging, 'package.json'), JSON.stringify({ name: 'mission-tower-deps', version: '1.0.0', private: true, dependencies: installDependencies }, null, 2))
              await this.runExternal('npm', ['install', '--ignore-scripts', '--no-audit', '--no-fund', '--prefer-offline'], { cwd: staging, timeoutMs: 180000 })
              if (!fs.existsSync(cacheModules)) fs.renameSync(staging, depsDir)
              else fs.rmSync(staging, { recursive: true, force: true })
            }
          } finally { try { fs.rmSync(lockDir, { recursive: true, force: true }) } catch { /* ignore */ } }
        }
      }
      if (fs.existsSync(cacheModules)) {
        fs.symlinkSync(cacheModules, target, process.platform === 'win32' ? 'junction' : 'dir')
        return true
      }
    } catch { /* dependency preparation is best-effort; verification reports actual test results */ }
    return false
  }

  /** Fast-forward the user's local workspace after a successful local merge; never overwrite dirty work. */
  async syncLocalSource(mission, sha, branch) {
    if (mission.repo.provider !== 'local') return { synced: false, reason: 'not-local' }
    const source = path.resolve(mission.repo.path || '')
    if (!source || !fs.existsSync(path.join(source, '.git'))) return { synced: false, reason: 'not-git' }
    const status = await this.run(['-C', source, 'status', '--porcelain=v1'], { timeoutMs: 30000 })
    if (status.stdout.trim()) return { synced: false, reason: 'working-tree-dirty' }
    let current = ''
    try { current = (await this.run(['-C', source, 'symbolic-ref', '--short', 'HEAD'], { timeoutMs: 15000 })).stdout.trim() } catch { current = '' }
    if (current !== branch) return { synced: false, reason: `branch-mismatch:${current || 'detached'}` }
    await this.run(['-C', source, 'fetch', this.mirrorPath(mission), `refs/heads/${branch}`], { timeoutMs: 30000 })
    // Re-check the user's working tree immediately before the fast-forward; they may have switched branch or started editing.
    const statusAfter = await this.run(['-C', source, 'status', '--porcelain=v1'], { timeoutMs: 30000 })
    if (statusAfter.stdout.trim()) return { synced: false, reason: 'working-tree-dirty' }
    let currentAfter = ''
    try { currentAfter = (await this.run(['-C', source, 'symbolic-ref', '--short', 'HEAD'], { timeoutMs: 15000 })).stdout.trim() } catch { currentAfter = '' }
    if (currentAfter !== branch) return { synced: false, reason: `branch-mismatch:${currentAfter || 'detached'}` }
    const botName = this.config.forge?.github?.botName || 'mission-tower-bot'
    const botEmail = this.config.forge?.github?.botEmail || 'mission-tower-bot@users.noreply.github.com'
    try {
      await this.run(['-C', source, '-c', `user.name=${botName}`, '-c', `user.email=${botEmail}`, 'merge', '--ff-only', sha], { timeoutMs: 60000 })
    } catch { return { synced: false, reason: 'not-fast-forward' } }
    const head = (await this.run(['-C', source, 'rev-parse', 'HEAD'], { timeoutMs: 15000 })).stdout.trim()
    return { synced: head === sha, path: source, branch, sha: head }
  }

  /** Push a control-plane branch to its GitHub remote without exposing the token in argv or files. */
  async pushBranch(mission, branch, expectedHead) {
    if (mission.repo.provider !== 'github') return
    const mirror = this.mirrorPath(mission)
    const token = await this.githubToken()
    const head = (await this.run(['-C', mirror, 'rev-parse', `refs/heads/${branch}`], { timeoutMs: 30000 })).stdout.trim()
    if (expectedHead && head !== expectedHead) throw new TowerError('待推送分支 head 与验证证据不一致', 'PUSH_HEAD_MISMATCH')
    await this.run(['-C', mirror, 'push', 'origin', `refs/heads/${branch}:refs/heads/${branch}`], { timeoutMs: 120000, env: { GIT_ASKPASS: this.askpassPath, GIT_TERMINAL_PROMPT: '0', MT_GIT_TOKEN: token } })
  }

  /** Make a merged commit available locally (needed when GitHub creates a distinct merge commit). */
  async ensureCommit(mission, sha) {
    const mirror = this.mirrorPath(mission)
    try {
      await this.run(['-C', mirror, 'cat-file', '-e', `${sha}^{commit}`], { timeoutMs: 30000 })
      return
    } catch { /* fetch below */ }
    if (mission.repo.provider === 'github') {
      await this.prepareMirror(mission)
      try {
        await this.run(['-C', mirror, 'cat-file', '-e', `${sha}^{commit}`], { timeoutMs: 30000 })
        return
      } catch { /* try explicit fetch */ }
      const token = await this.githubToken()
      const authEnv = { GIT_ASKPASS: this.askpassPath, GIT_TERMINAL_PROMPT: '0', MT_GIT_TOKEN: token }
      await this.run(['-C', mirror, 'fetch', '--no-tags', 'origin', sha], { timeoutMs: 120000, env: authEnv, code: 'MERGED_COMMIT_UNAVAILABLE' })
      await this.run(['-C', mirror, 'cat-file', '-e', `${sha}^{commit}`], { timeoutMs: 30000, code: 'MERGED_COMMIT_UNAVAILABLE' })
      return
    }
    throw new TowerError(`找不到合并提交 ${sha}`, 'MERGED_COMMIT_UNAVAILABLE')
  }

  baseSha(mission) {
    const branch = mission.repo.defaultBranch || 'main'
    return this.run(['-C', this.mirrorPath(mission), 'rev-parse', `refs/heads/${branch}`], { timeoutMs: 30000 }).then(r => r.stdout.trim())
  }

  async createWorktree(mission, task, attemptId) {
    const { mirrorPath, baseSha } = await this.prepareMirror(mission)
    const suffix = String(attemptId).slice(-8)
    const branch = `mission-tower/${task.id}-${suffix}`
    const dir = path.join(this.worktreesRoot, mission.id, `${task.id}-${suffix}`)
    fs.mkdirSync(path.dirname(dir), { recursive: true })
    if (fs.existsSync(dir)) await this.removeWorktree(mission, dir)
    await this.run(['-C', mirrorPath, 'worktree', 'add', '-b', branch, dir, baseSha], { timeoutMs: 60000 })
    this.linkLocalDependencies(mission, dir)
    return { worktreePath: dir, branch, baseSha, mirrorPath }
  }

  async changedFiles(worktreePath) {
    const { stdout } = await this.run(['-C', worktreePath, 'status', '--porcelain=v1', '-z', '--untracked-files=all', '--no-renames'], { timeoutMs: 30000 })
    const files = []
    for (const entry of stdout.split('\0')) {
      if (!entry || entry.length < 4) continue
      const file = entry.slice(3)
      if (file) files.push(file.replace(/\\/g, '/'))
    }
    return [...new Set(files)]
  }

  /** Validate the staged index blobs (not the mutable worktree) before creating a commit. */
  async validateStaged(worktreePath, files, task, mission, opts = {}) {
    const env = opts.env || {}
    const deletedFiles = opts.deletedFiles || new Set()
    const scope = checkWriteScope(files, task, mission)
    if (!scope.ok) throw new TowerError(`变更命中策略：${scope.violations.map(v => `${v.path}（${v.reason}）`).join('；')}`, 'POLICY_SCOPE_VIOLATION', { violations: scope.violations })
    for (const file of files) {
      const { stdout } = await this.run(['-C', worktreePath, 'ls-files', '-s', '-z', '--', file], { timeoutMs: 30000, env })
      const entry = stdout.split('\0').find(item => item.length > 0)
      if (!entry) {
        if (deletedFiles.has(file)) continue
        throw new TowerError(`暂存对象缺失：${file}`, 'STAGED_OBJECT_INVALID')
      }
      const match = entry.match(/^(\d+) ([0-9a-f]+) \d+\t(.+)$/s)
      if (!match) throw new TowerError(`无法解析暂存对象：${file}`, 'STAGED_OBJECT_INVALID')
      const mode = match[1]
      const objectSha = match[2]
      if (mode === '120000') throw new TowerError(`不允许提交符号链接：${file}`, 'POLICY_SYMLINK')
      if (mode === '160000') throw new TowerError(`不允许提交子模块：${file}`, 'POLICY_GITLINK')
      const size = Number((await this.run(['-C', worktreePath, 'cat-file', '-s', objectSha], { timeoutMs: 30000, env })).stdout.trim())
      if (size > MAX_FILE_BYTES) throw new TowerError(`文件过大（>${MAX_FILE_BYTES} 字节）：${file}`, 'POLICY_FILE_TOO_LARGE')
      const buf = await this.runBuffer(['-C', worktreePath, 'cat-file', 'blob', objectSha], { timeoutMs: 30000, env })
      if (buf.includes(0) || !isUtf8(buf)) throw new TowerError(`不允许提交二进制文件：${file}`, 'POLICY_BINARY_FILE')
      const textContent = buf.toString('utf8')
      if (SECRET_PATTERN.test(textContent)) throw new TowerError(`变更疑似包含秘密凭据：${file}`, 'POLICY_SECRET_LEAK')
    }
  }

  /** Stage first, validate the exact staged index blobs, then commit without re-reading the worktree. */
  async collectAndCommit(mission, task, attempt, worktreePath, branch) {
    const privateDir = path.join(this.stateDir, 'private-index')
    fs.mkdirSync(privateDir, { recursive: true })
    const indexPath = path.join(privateDir, `${attempt.id}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}.index`)
    const indexEnv = { GIT_INDEX_FILE: indexPath }
    try {
      // Stage into a private index, validate it, and commit the same immutable tree object.
      await this.run(['-C', worktreePath, 'read-tree', 'HEAD'], { timeoutMs: 30000, env: indexEnv })
      await this.run(['-C', worktreePath, 'add', '-A', '--', '.'], { timeoutMs: 30000, env: indexEnv })
      const staged = await this.run(['-C', worktreePath, 'diff', '--cached', '--name-only', '-z', '--no-renames'], { timeoutMs: 30000, env: indexEnv })
      const files = [...new Set(staged.stdout.split('\0').filter(Boolean).map(file => file.replace(/\\/g, '/')))].sort()
      if (files.length === 0) return { changed: false, files: [], deletedFiles: [], summary: 'Worker 未产生任何文件改动' }
      const deletedOut = await this.run(['-C', worktreePath, 'diff', '--cached', '--diff-filter=D', '--name-only', '-z', '--no-renames'], { timeoutMs: 30000, env: indexEnv })
      const deletedFiles = deletedOut.stdout.split('\0').filter(Boolean).map(file => file.replace(/\\/g, '/')).sort()
      await this.validateStaged(worktreePath, files, task, mission, { env: indexEnv, deletedFiles: new Set(deletedFiles) })
      const treeSha = (await this.run(['-C', worktreePath, 'write-tree'], { timeoutMs: 30000, env: indexEnv })).stdout.trim()
      const message = `mission-tower(${task.id}): ${(task.title || '实现任务').slice(0, 120)}\n\nTask: ${task.id}\nAttempt: ${attempt.id}`
      const botName = this.config.forge?.github?.botName || 'mission-tower-bot'
      const botEmail = this.config.forge?.github?.botEmail || 'mission-tower-bot@users.noreply.github.com'
      const commitEnv = { ...indexEnv, GIT_AUTHOR_NAME: botName, GIT_AUTHOR_EMAIL: botEmail, GIT_COMMITTER_NAME: botName, GIT_COMMITTER_EMAIL: botEmail }
      const headSha = (await this.run(['-C', worktreePath, 'commit-tree', treeSha, '-p', 'HEAD', '-m', message], { timeoutMs: 30000, env: commitEnv })).stdout.trim()
      const baseSha = attempt.baseSha
      const currentHead = (await this.run(['-C', worktreePath, 'rev-parse', 'HEAD'], { timeoutMs: 30000 })).stdout.trim()
      if (currentHead !== baseSha) throw new TowerError('工作树 HEAD 已偏离可信基线', 'HEAD_MISMATCH')
      await this.run(['-C', worktreePath, 'update-ref', `refs/heads/${branch}`, headSha, baseSha], { timeoutMs: 30000, code: 'REF_CAS_FAILED' })
      const verifyHead = (await this.run(['-C', worktreePath, 'rev-parse', 'HEAD'], { timeoutMs: 30000 })).stdout.trim()
      if (verifyHead !== headSha) throw new TowerError('提交后分支 head 校验失败', 'COMMIT_VERIFY_FAILED')
      const statOut = (await this.run(['-C', worktreePath, 'diff', '--stat', `${baseSha}..${headSha}`], { timeoutMs: 30000 })).stdout.trim()
      const numstat = (await this.run(['-C', worktreePath, 'diff', '--numstat', `${baseSha}..${headSha}`], { timeoutMs: 30000 })).stdout.trim()
      return { changed: true, files, deletedFiles, headSha, branch, baseSha, diffStat: statOut, numstat, diffHash: sha256(files.join('\n') + headSha), summary: `${files.length} 个文件变更` }
    } finally {
      try { fs.rmSync(indexPath, { force: true }) } catch { /* ignore */ }
      try { fs.rmSync(`${indexPath}.lock`, { force: true }) } catch { /* ignore */ }
    }
  }

  async createVerifyWorktree(mission, change) {
    const mirror = this.mirrorPath(mission)
    const dir = path.join(this.verifyRoot, mission.id, `${change.id}-${Date.now().toString(36)}`)
    fs.mkdirSync(path.dirname(dir), { recursive: true })
    await this.run(['-C', mirror, 'worktree', 'add', '--detach', dir, change.headSha], { timeoutMs: 60000 })
    this.linkLocalDependencies(mission, dir)
    return dir
  }

  async removeWorktree(mission, worktreePath) {
    const resolved = path.resolve(worktreePath)
    const allowedRoots = [path.resolve(this.worktreesRoot), path.resolve(this.verifyRoot)]
    if (!allowedRoots.some(root => resolved.startsWith(root + path.sep))) return false
    const mirror = this.mirrorPath(mission)
    try { await this.run(['-C', mirror, 'worktree', 'remove', '--force', resolved], { timeoutMs: 30000 }) } catch { /* best effort */ }
    try { await this.run(['-C', mirror, 'worktree', 'prune'], { timeoutMs: 30000 }) } catch { /* best effort */ }
    if (fs.existsSync(resolved)) { try { fs.rmSync(resolved, { recursive: true, force: true }) } catch { /* best effort */ } }
    return !fs.existsSync(resolved)
  }

  async readFileAt(mission, sha, filePath) {
    const clean = String(filePath).replace(/\\/g, '/').replace(/^\/+/, '')
    if (clean.split('/').includes('..')) throw new TowerError('非法文件路径', 'PATH_INVALID')
    const { stdout } = await this.run(['-C', this.mirrorPath(mission), 'show', `${sha}:${clean}`], { timeoutMs: 30000 })
    return stdout
  }

  /** Atomic compare-and-swap fast-forward merge for the LocalGitProvider. */
  async mergeLocal(mission, change) {
    const mirror = this.mirrorPath(mission)
    const baseRef = `refs/heads/${change.baseRef}`
    const current = (await this.run(['-C', mirror, 'rev-parse', baseRef], { timeoutMs: 30000 })).stdout.trim()
    if (current !== change.baseSha) throw new TowerError('目标分支在验证后已前进，需要基于最新基线重验', 'MERGE_BEHIND')
    try {
      await this.run(['-C', mirror, 'merge-base', '--is-ancestor', current, change.headSha], { timeoutMs: 30000, code: 'MERGE_NOT_FAST_FORWARD' })
    } catch (error) {
      throw new TowerError('变更不是基线快进，拒绝合并', 'MERGE_NOT_FAST_FORWARD')
    }
    await this.run(['-C', mirror, 'update-ref', baseRef, change.headSha, current], { timeoutMs: 30000, code: 'MERGE_CAS_FAILED' })
    const after = (await this.run(['-C', mirror, 'rev-parse', baseRef], { timeoutMs: 30000 })).stdout.trim()
    if (after !== change.headSha) throw new TowerError('合并后重读目标分支失败', 'MERGE_READBACK_FAILED')
    return { merged: true, sha: change.headSha, baseSha: after }
  }
}

export { scrubbedEnv, SECRET_PATTERN }
