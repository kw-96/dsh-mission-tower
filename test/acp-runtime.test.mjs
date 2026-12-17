import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, rm, writeFile, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runAcpAttempt } from '../src/host/acp-runtime.js'

const root = await mkdtemp(join(tmpdir(), 'acp-runtime-'))
const worktree = join(root, 'worktree')
const dshHome = join(root, 'dsh-home')
const patchFile = join(root, 'extra.patch.yml')
const fakeBin = join(root, 'fake-acp.mjs')
await mkdir(worktree)
await mkdir(dshHome)
await writeFile(patchFile, '# fake patch\n')
after(() => rm(root, { recursive: true, force: true }))

const fakeSource = String.raw`
import fs from 'node:fs'
import readline from 'node:readline'

const mode = process.env.FAKE_ACP_MODE || 'normal'
const statePath = process.env.FAKE_ACP_STATE
const state = {
  pid: process.pid,
  argv: process.argv.slice(2),
  cwd: process.cwd(),
  home: process.env.DSH_HOME,
  telemetry: process.env.DSH_TELEMETRY_DISABLED,
}
const save = () => fs.writeFileSync(statePath, JSON.stringify(state))
save()
const send = value => process.stdout.write(JSON.stringify(value) + '\n')
let nextServerId = 100
let sessionId = ''
const waiting = new Map()
const ask = (method, params) => new Promise(resolve => {
  const id = nextServerId++
  waiting.set(id, resolve)
  send({ jsonrpc: '2.0', id, method, params })
})
const sendUpdate = update => send({ jsonrpc: '2.0', method: 'session/update', params: { sessionId, update } })

async function handlePrompt(message) {
  if (mode === 'hang' || mode === 'abort') {
    sendUpdate({ sessionUpdate: 'tool_call', toolCallId: 'call-1', kind: 'execute', status: 'in_progress', title: 'TITLE_SHOULD_NOT_LEAK', rawInput: { secret: 'RAW_SHOULD_NOT_LEAK' } })
    return
  }
  sendUpdate({ sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: '你好，' } })
  sendUpdate({ sessionUpdate: 'agent_thought_chunk', content: { type: 'text', text: 'HIDDEN_THOUGHT' } })
  const permission = await ask('session/request_permission', { sessionId, toolCall: { toolCallId: 'call-1', title: 'TITLE_SHOULD_NOT_LEAK', rawInput: { secret: 'RAW_SHOULD_NOT_LEAK' } } })
  state.permissionReply = permission.result
  const unknown = await ask('fake/unknown', {})
  state.unknownReply = unknown.error
  save()
  sendUpdate({ sessionUpdate: 'tool_call', toolCallId: 'call-1', kind: 'read', status: 'completed', title: 'TITLE_SHOULD_NOT_LEAK' })
  sendUpdate({ sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: '世界！' } })
  if (mode === 'max_tokens') sendUpdate({ sessionUpdate: 'usage_update', used: 42, size: 1000 })
  save()
  send({ jsonrpc: '2.0', id: message.id, result: { stopReason: mode === 'max_tokens' ? 'max_tokens' : 'end_turn' } })
}

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity })
rl.on('line', line => {
  if (!line.trim()) return
  const message = JSON.parse(line)
  if (message.method === undefined && waiting.has(message.id)) {
    const resolve = waiting.get(message.id)
    waiting.delete(message.id)
    resolve(message)
    return
  }
  if (message.method === 'initialize') {
    if (mode === 'protocol') {
      send({ jsonrpc: '2.0', id: message.id, error: { code: -32000, message: '初始化失败' } })
      return
    }
    process.stdout.write('fake plain stdout line\n')
    process.stderr.write('fake stderr line\n')
    send({ jsonrpc: '2.0', id: message.id, result: { protocolVersion: 1, agentInfo: { name: 'fake', model: 'fake-model' } } })
  } else if (message.method === 'session/new') {
    state.newParams = message.params
    sessionId = 'sess-' + mode
    save()
    send({ jsonrpc: '2.0', id: message.id, result: { sessionId, configOptions: [] } })
  } else if (message.method === 'session/prompt') {
    state.promptParams = message.params
    save()
    handlePrompt(message).catch(error => {
      state.error = String(error)
      save()
      process.exit(1)
    })
  } else if (message.method === 'session/cancel') {
    state.cancelSessionId = message.params?.sessionId
    save()
  } else if (message.method === 'session/close') {
    state.closeParams = message.params
    save()
    send({ jsonrpc: '2.0', id: message.id, result: {} })
  }
})
rl.on('close', () => { if (mode !== 'hang') process.exit(0) })
if (mode === 'hang') {
  setInterval(() => {}, 1000)
  process.on('SIGTERM', () => {})
}
`
await writeFile(fakeBin, fakeSource)

function isAlive(pid) {
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return error.code !== 'ESRCH'
  }
}

const readState = async name => JSON.parse(await readFile(join(root, name + '.json'), 'utf8'))
const baseOptions = (name, mode, extra = {}) => ({
  nodePath: process.execPath,
  dshBin: fakeBin,
  dshHome,
  worktree,
  prompt: '请用中文回答',
  timeoutMs: 3000,
  startupTimeoutMs: 3000,
  env: { ...process.env, FAKE_ACP_STATE: join(root, name + '.json'), FAKE_ACP_MODE: mode },
  ...extra,
})

test('ACP 正常会话：拒绝权限、收集文本并估算 token', async () => {
  const onLog = []
  const extraArgs = ['--extra', 'extra-value']
  const env = {
    ...baseOptions('happy', 'normal').env,
    DSH_HOME: '/caller/wrong',
    DSH_TELEMETRY_DISABLED: '',
  }
  const options = baseOptions('happy', 'normal', { extraArgs, env, patchFile, onLog: line => onLog.push(line) })
  const result = await runAcpAttempt(options)
  const state = await readState('happy')

  assert.equal(result.ok, true)
  assert.equal(result.stopReason, 'end_turn')
  assert.equal(result.text, '你好，世界！')
  assert.equal(result.model, 'fake-model')
  assert.equal(result.usage.tokens, Math.max(1, Math.ceil((options.prompt + result.text).length / 4)))
  assert.deepEqual(result.logs, onLog)
  assert(result.logs.some(line => line.includes('fake plain stdout line')))
  assert(result.logs.some(line => line.includes('fake stderr line')))
  assert(result.logs.some(line => line.includes('[tool_call]')))
  assert(!JSON.stringify(result.logs).includes('SHOULD_NOT_LEAK'))
  assert(!JSON.stringify(result.logs).includes('HIDDEN_THOUGHT'))
  assert.deepEqual(state.argv, ['--profile', 'acp', '--patch', patchFile, ...extraArgs])
  assert.equal(state.cwd, worktree)
  assert.equal(state.home, dshHome)
  assert.equal(state.telemetry, '1')
  assert.equal(env.DSH_HOME, '/caller/wrong')
  assert.equal(env.DSH_TELEMETRY_DISABLED, '')
  assert.deepEqual(state.newParams, { cwd: worktree, mcpServers: [] })
  assert.deepEqual(state.promptParams, { sessionId: 'sess-normal', prompt: [{ type: 'text', text: options.prompt }] })
  assert.deepEqual(state.permissionReply, { outcome: { outcome: 'cancelled' } })
  assert.equal(state.unknownReply.code, -32601)
  assert.deepEqual(state.closeParams, { sessionId: 'sess-normal' })
  assert.equal(isAlive(state.pid), false)
})

test('非 end_turn 返回 ok=false，并采用上报的 usage', async () => {
  const result = await runAcpAttempt(baseOptions('max', 'max_tokens'))
  assert.equal(result.ok, false)
  assert.equal(result.stopReason, 'max_tokens')
  assert.equal(result.text, '你好，世界！')
  assert.deepEqual(result.usage, { tokens: 42 })
})

test('JSON-RPC 错误响应抛出 ACP_PROTOCOL 并清理进程', async () => {
  await assert.rejects(
    runAcpAttempt(baseOptions('protocol', 'protocol')),
    error => error.code === 'ACP_PROTOCOL' && error.message.includes('初始化失败'),
  )
  const state = await readState('protocol')
  assert.equal(isAlive(state.pid), false)
})

test('超时发送会话取消并杀掉挂起的子进程', async () => {
  const options = baseOptions('hang', 'hang', { timeoutMs: 80 })
  await assert.rejects(runAcpAttempt(options), error => error.code === 'ACP_TIMEOUT' && error.message.includes('超时'))
  const state = await readState('hang')
  assert.equal(state.cancelSessionId, 'sess-hang')
  assert.equal(isAlive(state.pid), false)
})

test('AbortSignal 发送 session/cancel 并抛出 ABORTED', async () => {
  const controller = new AbortController()
  let triggered = false
  const options = baseOptions('abort', 'abort', {
    timeoutMs: 5000,
    signal: controller.signal,
    onLog: line => {
      if (!triggered && line.includes('[tool_call]')) {
        triggered = true
        controller.abort()
      }
    },
  })
  await assert.rejects(runAcpAttempt(options), error => error.code === 'ABORTED' && error.message.includes('取消'))
  assert.equal(triggered, true)
  const state = await readState('abort')
  assert.equal(state.cancelSessionId, 'sess-abort')
  assert.equal(isAlive(state.pid), false)
})
