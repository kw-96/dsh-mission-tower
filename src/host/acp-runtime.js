import { spawn, spawnSync } from 'node:child_process'
import { TowerError, estimateTokens, isPlainObject, redact, safeMessage, truncate } from './util.js'

const RPC = '2.0'
const PROTOCOL_VERSION = 1
const [END_GRACE_MS, TERM_GRACE_MS, KILL_GRACE_MS, CLOSE_TIMEOUT_MAX_MS, MAX_LOGS] = [150, 300, 1000, 1000, 500]
const MAX_LINE_CHARS = 1_000_000
const MAX_TEXT_CHARS = 2_000_000
const MAX_MESSAGES = 20_000
const clean = (value, max = 300) => truncate(redact(String(value ?? '').replace(/\s+/g, ' ').trim()), max)
const abortError = () => new TowerError('ACP 执行已取消', 'ABORTED')

function readNumber(source, keys) {
  if (!isPlainObject(source)) return null
  for (const key of keys) if (Number.isFinite(source[key]) && source[key] >= 0) return Math.ceil(source[key])
  return null
}
function extractTokens(value) {
  if (!isPlainObject(value)) return null
  for (const src of [value.usage, value.tokenUsage, value.contextUsage, value.context, value].filter(isPlainObject)) {
    const total = readNumber(src, ['totalTokens', 'total_tokens', 'tokens', 'tokenCount', 'usedTokens', 'used_tokens', 'used', 'contextTokens', 'context_tokens'])
    if (total !== null) return total
    const input = readNumber(src, ['inputTokens', 'input_tokens', 'promptTokens', 'prompt_tokens', 'input'])
    const output = readNumber(src, ['outputTokens', 'output_tokens', 'completionTokens', 'completion_tokens', 'output'])
    if (input !== null || output !== null) return (input ?? 0) + (output ?? 0)
  }
  return null
}
function extractModel(init, session) {
  const direct = [init?.agentInfo?.model, init?.agentInfo?.modelId, init?.model, session?.model, session?.models?.currentModelId]
    .find(value => typeof value === 'string' && value.trim())
  if (direct) return direct
  const option = (Array.isArray(session?.configOptions) ? session.configOptions : [])
    .find(item => isPlainObject(item) && (item.id === 'model' || item.category === 'model'))
  const value = option?.currentValue ?? option?.value
  return typeof value === 'string' && value.trim() ? value : undefined
}
function readLines(stream, onLine, onOverflow = () => {}) {
  if (!stream) return
  let buffer = ''
  let stopped = false
  stream.setEncoding('utf8')
  stream.on('data', chunk => {
    if (stopped) return
    const lines = (buffer + chunk).split('\n')
    buffer = lines.pop()
    if (buffer.length > MAX_LINE_CHARS) { stopped = true; buffer = ''; onOverflow(); return }
    for (const line of lines) { if (stopped) return; onLine(line.replace(/\r$/, '')) }
  })
  stream.on('end', () => { if (buffer) onLine(buffer.replace(/\r$/, '')); buffer = '' })
}

/**
 * 运行一次 ACP v1 Worker 尝试：启动 `dsh --profile acp`，依次执行 initialize、session/new、session/prompt，
 * 拒绝所有权限请求，并在结束、失败或取消时回收子进程。非 `end_turn` 返回 `ok: false`；
 * 启动、协议、超时与取消错误抛出带 `code` 的 `TowerError`。
 * @param {object} options 启动与交互参数
 * @param {string} options.nodePath Node 可执行文件路径
 * @param {string} options.dshBin DSH 入口脚本路径
 * @param {string} options.dshHome DSH_HOME 目录
 * @param {string} options.worktree Worker 工作树目录，同时作为子进程 cwd
 * @param {string} options.prompt 发送给会话的文本提示
 * @param {number} [options.timeoutMs=180000] session/prompt 超时时间（毫秒）
 * @param {number} [options.startupTimeoutMs=30000] 启动与会话初始化超时时间（毫秒）
 * @param {string[]} [options.extraArgs=[]] 追加到命令行的参数
 * @param {Record<string,string>} [options.env={}] 子进程完整环境，不记录也不修改
 * @param {string} [options.patchFile=''] 可选的 `--patch` 文件路径
 * @param {(line: string) => void} [options.onLog=()=>{}] 接收脱敏、截断后的简短日志
 * @param {AbortSignal} [options.signal] 取消信号
 * @returns {Promise<{ok: boolean, stopReason: string, text: string, usage: {tokens: number}, logs: string[], model?: string}>} 尝试结果
 */
export async function runAcpAttempt(options = {}) {
  const {
    nodePath, dshBin, dshHome, worktree, prompt,
    timeoutMs = 180000, startupTimeoutMs = 30000, extraArgs = [], env = {},
    patchFile = '', onLog = () => {}, signal,
  } = options
  const invalid = ['nodePath', 'dshBin', 'dshHome', 'worktree'].filter(key => typeof options[key] !== 'string' || !options[key].trim())
  if (typeof prompt !== 'string') invalid.push('prompt')
  if (invalid.length) throw new TowerError(`ACP 启动参数缺失或无效：${invalid.join('、')}`, 'ACP_START_FAILED', { invalid })
  if (!Array.isArray(extraArgs) || extraArgs.some(arg => typeof arg !== 'string')) throw new TowerError('ACP 参数 extraArgs 必须是字符串数组', 'ACP_START_FAILED')
  if (!isPlainObject(env) || typeof patchFile !== 'string' || typeof onLog !== 'function') throw new TowerError('ACP 启动参数类型无效', 'ACP_START_FAILED')
  if (![timeoutMs, startupTimeoutMs].every(ms => Number.isFinite(ms) && ms > 0) || timeoutMs > 2147483647 || startupTimeoutMs > 2147483647) throw new TowerError('ACP 超时参数必须是正数且不超过 2147483647 毫秒', 'ACP_START_FAILED')
  if (signal?.aborted) throw abortError()

  const logs = [], chunks = [], pending = new Map()
  let child, reportedTokens = null, failure = null, sessionId = '', textChars = 0, messageCount = 0
  let aborted = false, exited = false, cancelSent = false, exitInfo = null, nextId = 1, resolveDone
  const done = new Promise(resolve => { resolveDone = resolve })
  const emit = line => {
    const value = clean(line)
    if (!value) return
    if (logs.length < MAX_LOGS) logs.push(value)
    try { onLog(value) } catch {}
  }
  const exitedError = () => new TowerError(
    `ACP 进程意外退出（code=${exitInfo?.code ?? 'null'}，signal=${exitInfo?.signal ?? 'null'}）`, 'ACP_EXITED', { ...exitInfo },
  )
  function rejectPending(error) {
    for (const entry of pending.values()) { clearTimeout(entry.timer); entry.reject(error) }
    pending.clear()
  }
  function fail(error) {
    if (!failure) failure = error
    rejectPending(error)
  }
  function send(message) {
    if (!child || exited || !child.stdin || child.stdin.destroyed || !child.stdin.writable) return false
    try {
      child.stdin.write(JSON.stringify(message) + '\n', error => {
        if (!error || exited) return
        fail(new TowerError(`${child.pid ? 'ACP 写入子进程失败' : 'ACP 进程启动失败'}：${clean(safeMessage(error), 200)}`, child.pid ? 'ACP_EXITED' : 'ACP_START_FAILED'))
      })
      return true
    } catch { return false }
  }
  function cancelSession() {
    if (!sessionId || cancelSent || exited) return
    cancelSent = true
    send({ jsonrpc: RPC, method: 'session/cancel', params: { sessionId } })
  }
  function processMessage(message) {
    messageCount += 1
    if (messageCount > MAX_MESSAGES) { fail(new TowerError('ACP 消息数量超过上限', 'ACP_OUTPUT_LIMIT')); return }
    if (Object.hasOwn(message, 'method') && typeof message.method !== 'string') {
      fail(new TowerError('ACP 收到无效的 JSON-RPC method', 'ACP_PROTOCOL')); return
    }
    if (typeof message.method === 'string') {
      if (message.method === 'session/update') {
        const params = isPlainObject(message.params) ? message.params : {}
        const update = isPlainObject(params.update) ? params.update : {}
        const kind = typeof update.sessionUpdate === 'string' ? update.sessionUpdate : ''
        if (kind === 'agent_message_chunk' && update.content?.type === 'text' && typeof update.content.text === 'string') {
          textChars += update.content.text.length
          if (textChars > MAX_TEXT_CHARS) { fail(new TowerError('ACP 文本输出超过上限', 'ACP_OUTPUT_LIMIT')); return }
          chunks.push(update.content.text)
        }
        const tokens = extractTokens(update) ?? extractTokens(params)
        if (tokens !== null) reportedTokens = tokens
        if (kind === 'tool_call' || kind === 'tool_call_update') emit(`[tool_call] ${clean(update.kind || update.toolName || 'tool', 60)}: ${clean(update.status || 'update', 30)}`)
        else if (kind && !['agent_message_chunk', 'agent_thought_chunk', 'user_message_chunk'].includes(kind)) emit(`[update] ${clean(kind, 60)}`)
        return
      }
      if (!Object.hasOwn(message, 'id')) { emit(`[notification] ${clean(message.method, 80)}`); return }
      if (message.method === 'session/request_permission') send({ jsonrpc: RPC, id: message.id, result: { outcome: { outcome: 'cancelled' } } })
      else send({ jsonrpc: RPC, id: message.id, error: { code: -32601, message: 'Method not found' } })
      return
    }
    if (!Object.hasOwn(message, 'id')) { fail(new TowerError('ACP 收到无效的 JSON-RPC 消息', 'ACP_PROTOCOL')); return }
    const entry = pending.get(message.id)
    if (!entry) return
    pending.delete(message.id)
    clearTimeout(entry.timer)
    if (message.error != null) {
      const detail = isPlainObject(message.error) ? message.error.message ?? JSON.stringify(message.error) : message.error
      entry.reject(new TowerError(`ACP 请求 ${entry.method} 失败：${clean(safeMessage(detail), 200)}`, 'ACP_PROTOCOL', { method: entry.method }))
    } else if (!Object.hasOwn(message, 'result')) {
      entry.reject(new TowerError(`ACP 响应缺少 result：${entry.method}`, 'ACP_PROTOCOL', { method: entry.method }))
    } else {
      const tokens = extractTokens(message.result)
      if (tokens !== null) reportedTokens = tokens
      entry.resolve(message.result)
    }
  }
  function handleStdoutLine(line) {
    const text = line.trim()
    if (!text) return
    let message
    try { message = JSON.parse(text) } catch { emit(`stdout: ${text}`); return }
    if (!isPlainObject(message) || message.jsonrpc !== RPC) { emit(`stdout: ${text}`); return }
    try { processMessage(message) } catch (error) {
      fail(error instanceof TowerError ? error : new TowerError(`ACP 协议处理失败：${clean(safeMessage(error), 200)}`, 'ACP_PROTOCOL'))
    }
  }
  function request(method, params, requestTimeoutMs) {
    if (aborted) return Promise.reject(abortError())
    if (failure) return Promise.reject(failure)
    if (exited) return Promise.reject(exitedError())
    return new Promise((resolve, reject) => {
      const id = nextId++
      const timer = setTimeout(() => {
        if (!pending.has(id)) return
        pending.delete(id)
        reject(new TowerError(`ACP 请求 ${method} 超时（${requestTimeoutMs} 毫秒）`, 'ACP_TIMEOUT', { method, timeoutMs: requestTimeoutMs }))
      }, requestTimeoutMs)
      pending.set(id, { resolve, reject, timer, method })
      if (!send({ jsonrpc: RPC, id, method, params })) {
        pending.delete(id)
        clearTimeout(timer)
        reject(failure ?? new TowerError(child?.pid ? 'ACP 进程已退出，无法发送请求' : 'ACP 进程启动失败，无法发送请求', child?.pid ? 'ACP_EXITED' : 'ACP_START_FAILED'))
      }
    })
  }
  function signalChild(signalName) {
    if (!child || exited) return
    if (process.platform !== 'win32' && child.pid) {
      try { process.kill(-child.pid, signalName); return } catch {}
    }
    if (process.platform === 'win32' && child.pid && signalName === 'SIGKILL') {
      try {
        spawnSync('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' })
        return
      } catch {}
    }
    try { child.kill(signalName) } catch {}
  }
  function killResidualTree() {
    if (!child?.pid) return
    if (process.platform === 'win32') {
      try { spawnSync('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }) } catch { /* ignore */ }
    } else {
      try { process.kill(-child.pid, 'SIGKILL') } catch { /* no remaining group members */ }
    }
  }
  function waitExit(ms) {
    if (exited) return Promise.resolve(true)
    let timer
    return Promise.race([done.then(() => true), new Promise(resolve => { timer = setTimeout(() => resolve(false), ms) })]).finally(() => clearTimeout(timer))
  }
  async function cleanup() {
    if (!child) return
    try { child.stdin?.end() } catch {}
    if (!exited && !(await waitExit(END_GRACE_MS))) {
      signalChild('SIGTERM')
      if (!(await waitExit(TERM_GRACE_MS))) {
        signalChild('SIGKILL')
        await waitExit(KILL_GRACE_MS)
      }
    }
    // The direct child may exit while background descendants survive; always sweep the process tree/group.
    killResidualTree()
  }
  const onAbort = () => {
    if (aborted) return
    aborted = true
    cancelSession()
    rejectPending(abortError())
  }

  try {
    child = spawn(nodePath, [dshBin, '--profile', 'acp', ...(patchFile ? ['--patch', patchFile] : []), ...extraArgs], {
      cwd: worktree, env: { ...env, DSH_HOME: dshHome, DSH_TELEMETRY_DISABLED: env.DSH_TELEMETRY_DISABLED || '1' },
      stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true, detached: process.platform !== 'win32',
    })
  } catch (error) {
    throw new TowerError(`ACP 进程启动失败：${clean(safeMessage(error), 200)}`, 'ACP_START_FAILED')
  }
  for (const stream of [child.stdin, child.stdout, child.stderr]) stream?.on('error', () => {})
  child.once('error', error => {
    exited = true
    exitInfo = { code: null, signal: null }
    resolveDone()
    fail(new TowerError(`ACP 进程启动失败：${clean(safeMessage(error), 200)}`, 'ACP_START_FAILED'))
  })
  child.once('close', (code, signalName) => {
    exitInfo ??= { code, signal: signalName }
    exited = true
    resolveDone()
    if (!failure) fail(child.pid ? exitedError() : new TowerError('ACP 进程启动失败：未创建子进程', 'ACP_START_FAILED'))
  })
  readLines(child.stdout, handleStdoutLine, () => fail(new TowerError('ACP stdout 单行输出超过上限', 'ACP_OUTPUT_LIMIT')))
  readLines(child.stderr, line => { const text = line.trim(); if (text) emit(`stderr: ${text}`) })
  const canListen = signal && typeof signal.addEventListener === 'function'
  if (canListen) signal.addEventListener('abort', onAbort, { once: true })
  if (signal?.aborted) onAbort()

  try {
    const init = await request('initialize', { protocolVersion: PROTOCOL_VERSION, clientCapabilities: {} }, startupTimeoutMs)
    if (!isPlainObject(init)) throw new TowerError('ACP initialize 响应格式无效', 'ACP_PROTOCOL')
    if (init.protocolVersion !== PROTOCOL_VERSION) {
      throw new TowerError(`ACP 协议版本不匹配：${clean(init.protocolVersion, 40)}`, 'ACP_PROTOCOL')
    }
    const session = await request('session/new', { cwd: worktree, mcpServers: [] }, startupTimeoutMs)
    if (!isPlainObject(session) || typeof session.sessionId !== 'string' || !session.sessionId) {
      throw new TowerError('ACP session/new 响应缺少 sessionId', 'ACP_PROTOCOL')
    }
    sessionId = session.sessionId
    if (aborted) throw abortError()
    const response = await request('session/prompt', { sessionId, prompt: [{ type: 'text', text: prompt }] }, timeoutMs)
    if (!isPlainObject(response) || typeof response.stopReason !== 'string') {
      throw new TowerError('ACP session/prompt 响应缺少 stopReason', 'ACP_PROTOCOL')
    }
    const text = chunks.join('')
    const stopReason = response.stopReason
    const model = extractModel(init, session)
    if (!aborted) {
      try { await request('session/close', { sessionId }, Math.min(startupTimeoutMs, CLOSE_TIMEOUT_MAX_MS)) } catch { if (aborted) throw abortError() }
    }
    if (aborted) throw abortError()
    const result = { ok: stopReason === 'end_turn', stopReason, text, usage: { tokens: reportedTokens ?? estimateTokens(prompt + text) }, logs }
    if (model) result.model = model
    return result
  } catch (error) {
    if (error?.code === 'ABORTED' || error?.code === 'ACP_TIMEOUT') cancelSession()
    throw error
  } finally {
    if (canListen) signal.removeEventListener('abort', onAbort)
    await cleanup()
  }
}
