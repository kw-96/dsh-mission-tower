import fs from 'node:fs'
import path from 'node:path'
import { spawn, spawnSync } from 'node:child_process'
import { matchGlob } from './policy.js'
import { canonicalJson, sha256, truncate, TowerError } from './util.js'

function scrubbedEnv(extra = {}) {
  const out = {}
  for (const [key, value] of Object.entries(process.env)) {
    if (value === undefined || key.startsWith('DSH_') || /(?:KEY|PASSWORD|SECRET|TOKEN|CREDENTIAL)/i.test(key)) continue
    out[key] = value
  }
  return { ...out, CI: '1', ...extra }
}

function killProcessTree(child) {
  if (!child || !child.pid) return
  try {
    if (process.platform === 'win32') {
      spawnSync('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' })
    } else {
      try { process.kill(-child.pid, 'SIGKILL') } catch { try { child.kill('SIGKILL') } catch { /* gone */ } }
    }
  } catch { /* best effort */ }
}

function limitedAppend(current, chunk, max = 12000) {
  if (current.length >= max) return current
  return (current + String(chunk)).slice(0, max)
}

function safeWorktreeFile(worktree, relativePath) {
  const clean = String(relativePath || '').replace(/\\/g, '/').replace(/^\.\//, '')
  if (!clean || clean.startsWith('/') || /^[A-Za-z]:\//.test(clean) || clean.split('/').includes('..') || clean.includes('\0')) return null
  let root
  try { root = fs.realpathSync(worktree) } catch { return null }
  let cursor = root
  for (const segment of clean.split('/')) {
    if (!segment || segment === '.') continue
    cursor = path.join(cursor, segment)
    try { if (fs.lstatSync(cursor).isSymbolicLink()) return null } catch { return null }
  }
  try {
    const real = fs.realpathSync(cursor)
    if (!real.startsWith(root + path.sep) || !fs.statSync(real).isFile()) return null
    return real
  } catch { return null }
}

/** Run one acceptance command in the verification checkout with a bounded deadline. */
export function runShellCommand(command, { cwd, timeoutMs = 60000, env } = {}) {
  return new Promise(resolve => {
    const started = Date.now()
    const isWin = process.platform === 'win32'
    const file = isWin ? (process.env.ComSpec || 'cmd.exe') : '/bin/sh'
    const args = isWin ? ['/d', '/s', '/c', command] : ['-c', command]
    const child = spawn(file, args, { cwd, env: scrubbedEnv(env), windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], detached: !isWin })
    let stdout = ''
    let stderr = ''
    let done = false
    const finish = (exitCode, timedOut = false) => {
      if (done) return
      done = true
      clearTimeout(timer)
      resolve({ passed: exitCode === 0 && !timedOut, exitCode, timedOut, stdout: truncate(stdout, 3000), stderr: truncate(stderr, 3000), durationMs: Date.now() - started })
    }
    const boundedTimeout = Math.min(2147483647, Math.max(1000, Number(timeoutMs) || 60000))
    const timer = setTimeout(() => { killProcessTree(child); finish(-1, true) }, boundedTimeout)
    child.stdout.on('data', chunk => { stdout = limitedAppend(stdout, chunk.toString()) })
    child.stderr.on('data', chunk => { stderr = limitedAppend(stderr, chunk.toString()) })
    child.on('error', error => { stderr += `\n${error.message}`; finish(-1) })
    child.on('close', code => { killProcessTree(child); finish(code ?? -1) })
  })
}

/** Deterministic gates + optional fresh-context independent verifier review. */
export class Verifier {
  constructor(service) {
    this.service = service
    this.git = service.gitBroker
  }

  async verify(mission, task, change) {
    const worktree = await this.git.createVerifyWorktree(mission, change)
    const gates = []
    try {
      await this.git.prepareNodeDependencies(mission, worktree)
      const criteria = Array.isArray(task.acceptanceCriteria) ? task.acceptanceCriteria : []
      let hasExecutableGate = false
      for (const [index, criterion] of criteria.entries()) {
        const gate = await this.runCriterion(worktree, change, criterion, index)
        if (criterion.verify) hasExecutableGate = true
        gates.push(gate)
      }
      for (const command of mission.verification?.commands || []) {
        if (criteria.some(item => item.verify?.type === 'command' && item.verify.command === command)) continue
        const result = await runShellCommand(command, { cwd: worktree, timeoutMs: 60000 })
        gates.push({ id: `project-${gates.length}`, label: `项目验证：${command}`, passed: result.passed, detail: `${result.stdout}${result.stderr ? '\n' + result.stderr : ''}`.trim(), exitCode: result.exitCode, durationMs: result.durationMs })
      }
      if (!hasExecutableGate) {
        const deleted = new Set(change.deletedFiles || [])
        const effectiveFiles = (change.files || []).filter(file => !deleted.has(file))
        gates.push({ id: 'file-changed', label: '产生可交付文件改动', passed: effectiveFiles.length > 0, detail: effectiveFiles.join(', ') || '没有任何非删除改动' })
      }
      if (this.service.config.verifier.agentEnabled) {
        gates.push(await this.runAgentReview(mission, task, change, worktree))
      }
      const passed = gates.length > 0 && gates.every(gate => gate.passed)
      return { passed, gates, headSha: change.headSha, verifierRuntimeVersion: `deterministic-v1${this.service.config.verifier.agentEnabled ? '+agent' : ''}`, ranAt: new Date().toISOString(), evidenceHash: sha256(canonicalJson({ headSha: change.headSha, gates })) }
    } finally {
      await this.git.removeWorktree(mission, worktree).catch(() => {})
    }
  }

  async runCriterion(worktree, change, criterion, index) {
    const verify = criterion.verify
    const base = { id: `gate-${index + 1}`, label: criterion.text || '验收条件' }
    if (!verify) return { ...base, passed: true, detail: '文本验收项（无可执行断言，由独立审查与变更证据共同佐证）', informational: true }
    if (verify.type === 'command') {
      const result = await runShellCommand(verify.command, { cwd: worktree, timeoutMs: verify.timeoutMs || 60000 })
      return { ...base, passed: result.passed, detail: `${result.stdout}${result.stderr ? '\n' + result.stderr : ''}`.trim(), exitCode: result.exitCode, durationMs: result.durationMs }
    }
    if (verify.type === 'fileExists') {
      const target = safeWorktreeFile(worktree, verify.path)
      const ok = !!target
      return { ...base, passed: ok, detail: ok ? `文件存在：${verify.path}` : `文件缺失：${verify.path}` }
    }
    if (verify.type === 'fileContains') {
      const target = safeWorktreeFile(worktree, verify.path)
      const ok = !!target && fs.readFileSync(target, 'utf8').includes(String(verify.text || ''))
      return { ...base, passed: ok, detail: ok ? `文件包含预期内容：${verify.path}` : `文件不满足：${verify.path}` }
    }
    if (verify.type === 'fileChanged') {
      const files = change.files || []
      const deleted = new Set(change.deletedFiles || [])
      const effective = verify.allowDeletes === true ? files : files.filter(file => !deleted.has(file))
      const matched = verify.pathPattern ? effective.filter(file => matchGlob(verify.pathPattern, file)) : effective
      const rawMin = Number(verify.minFiles)
      const minFiles = Number.isFinite(rawMin) ? Math.min(1000, Math.max(1, Math.floor(rawMin))) : 1
      const ok = matched.length >= minFiles
      return { ...base, passed: ok, detail: ok ? `已改动：${matched.join(', ')}` : `改动不足：需要 ${verify.pathPattern || '至少一个文件'}` }
    }
    return { ...base, passed: false, detail: `不支持的验收断言类型：${verify.type}` }
  }

  async runAgentReview(mission, task, change, worktree) {
    const prompt = [
      '你是任务塔的独立 Verifier，使用新鲜上下文对抗式审查这个变更。不要修改任何文件。',
      `任务：${task.title}\n说明：${task.description}`,
      `验收标准：\n${(task.acceptanceCriteria || []).map(item => '- ' + item.text).join('\n')}`,
      `确切的 head：${change.headSha}；改动文件：${(change.files || []).join(', ')}`,
      '只有发现会阻止交付的具体问题时才判定不通过。最后只输出一个 JSON：{"passed":true|false,"summary":"..."}',
    ].join('\n')
    try {
      const result = await this.service.workers.runPrompt({ worktree, prompt, timeoutMs: this.service.config.verifier.timeoutMs })
      const text = result.text || ''
      const match = text.match(/\{[\s\S]*\}/)
      let parsed = null
      if (match) { try { parsed = JSON.parse(match[0]) } catch { parsed = null } }
      const passed = result.ok && parsed?.passed === true
      return { id: 'independent-agent-review', label: '独立 Verifier 会话审查', passed, detail: truncate(parsed?.summary || text || '未返回可解析结论', 2000) }
    } catch (error) {
      return { id: 'independent-agent-review', label: '独立 Verifier 会话审查', passed: false, detail: `Verifier 运行失败：${error.message}` }
    }
  }
}

export { scrubbedEnv }
