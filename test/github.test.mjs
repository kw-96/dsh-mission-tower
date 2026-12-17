import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { GitHubClient, GitHubError } from '../src/host/github.js'

const TOKEN = 'mock-token-SECRET-42'
const HEAD = '1111111111111111111111111111111111111111'
const MERGE = '2222222222222222222222222222222222222222'
const PR_URL = 'https://github.com/acme/widgets/pull/42'
const RUN_URL = 'https://github.com/acme/widgets/runs/9001'

function reply(res, status, data, headers = {}) {
  if (res.destroyed) return
  res.writeHead(status, { 'content-type': 'application/json', ...headers })
  res.end(JSON.stringify(data))
}

async function withServer(handler, run) {
  const requests = []
  const server = http.createServer(async (req, res) => {
    let raw = ''
    for await (const chunk of req) raw += chunk
    const record = { method: req.method, path: req.url, headers: req.headers, raw, body: raw ? JSON.parse(raw) : null }
    requests.push(record)
    handler(record, res)
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const baseUrl = `http://127.0.0.1:${server.address().port}`
  const make = (options = {}) => new GitHubClient({ apiBaseUrl: baseUrl, token: TOKEN, ...options })
  try {
    return await run({ make, requests, baseUrl })
  } finally {
    server.closeAllConnections()
    await new Promise(resolve => server.close(resolve))
  }
}

function assertHeaders(req) {
  assert.equal(req.headers.authorization, `Bearer ${TOKEN}`)
  assert.equal(req.headers.accept, 'application/vnd.github+json')
  assert.equal(req.headers['x-github-api-version'], '2022-11-28')
  assert.equal(req.headers['user-agent'], 'dsh-mission-tower')
}

async function rejection(promise) {
  try {
    await promise
  } catch (error) {
    return error
  }
  assert.fail('预期 Promise 被拒绝')
}

test('成功映射、请求头与请求体', async () => {
  const routes = {
    'GET /repos/acme/widgets': [200, { full_name: 'acme/widgets', default_branch: 'main', private: true, permissions: { admin: false, push: true }, extra: 'ignored' }],
    'GET /repos/acme/widgets/git/ref/heads/main': [200, { ref: 'refs/heads/main', object: { sha: HEAD, type: 'commit' } }],
    'POST /repos/acme/widgets/pulls': [201, { number: 42, html_url: PR_URL, node_id: 'PR_kwDO42', state: 'open', head: { sha: HEAD, ref: 'mission/42' }, base: { ref: 'main' } }],
    'GET /repos/acme/widgets/pulls/42': [200, { number: 42, html_url: PR_URL, state: 'open', merged: false, merged_at: null, merge_commit_sha: null, head: { sha: HEAD, ref: 'mission/42' }, base: { ref: 'main' }, draft: false, mergeable: null, mergeable_state: 'unknown', body: 'ignored' }],
    'POST /repos/acme/widgets/check-runs': [201, { id: 9001, html_url: RUN_URL, status: 'completed', conclusion: 'success', name: 'ignored' }],
    'POST /repos/acme/widgets/issues/42/comments': [201, { id: 77, html_url: `${PR_URL}#issuecomment-77`, body: '已验收' }],
    [`GET /repos/acme/widgets/commits/${HEAD}/check-runs`]: [200, { total_count: 1, check_runs: [{ id: 9001, name: 'mission-verifier', head_sha: HEAD, status: 'completed', conclusion: 'success', html_url: RUN_URL, external_id: 'verify:42' }] }],
  }
  await withServer((req, res) => reply(res, ...(routes[`${req.method} ${req.path.split('?')[0]}`] ?? [404, { message: 'not found' }])), async ({ make, requests }) => {
    const gh = make()
    assert.deepEqual(await gh.getRepo('acme', 'widgets'), { fullName: 'acme/widgets', defaultBranch: 'main', private: true, permissions: { admin: false, push: true } })
    assert.deepEqual(await gh.getRef('acme', 'widgets', 'main'), { ref: 'refs/heads/main', sha: HEAD })
    assert.equal(requests.at(-1).path, '/repos/acme/widgets/git/ref/heads/main')
    assert.deepEqual(await gh.createPullRequest('acme', 'widgets', { title: '任务 42', body: '自动交付', head: 'mission/42', base: 'main' }), { number: 42, url: PR_URL, nodeId: 'PR_kwDO42', state: 'open', headSha: HEAD, baseRef: 'main' })
    assert.deepEqual(requests.at(-1).body, { title: '任务 42', body: '自动交付', head: 'mission/42', base: 'main', draft: false })
    assert.deepEqual(await gh.getPullRequest('acme', 'widgets', 42), { number: 42, url: PR_URL, state: 'open', merged: false, mergedAt: null, mergeCommitSha: null, headSha: HEAD, baseRef: 'main', headRef: 'mission/42', draft: false, mergeable: null, mergeableState: 'unknown' })
    const checkInput = { name: 'mission-verifier', headSha: HEAD, conclusion: 'success', title: '验收通过', summary: '全部断言通过', externalId: 'verify:42' }
    assert.deepEqual(await gh.createCheckRun('acme', 'widgets', checkInput), { id: 9001, htmlUrl: RUN_URL, status: 'completed', conclusion: 'success' })
    assert.deepEqual(requests.at(-1).body, { name: 'mission-verifier', head_sha: HEAD, status: 'completed', conclusion: 'success', output: { title: '验收通过', summary: '全部断言通过' }, external_id: 'verify:42' })
    assert.deepEqual(await gh.addComment('acme', 'widgets', 42, '已验收'), { id: 77, url: `${PR_URL}#issuecomment-77`, body: '已验收' })
    assert.deepEqual(requests.at(-1).body, { body: '已验收' })
    const runs = await gh.listCheckRuns('acme', 'widgets', HEAD)
    assert.equal(runs.totalCount, 1)
    assert.deepEqual(runs.checkRuns, [{ id: 9001, name: 'mission-verifier', headSha: HEAD, status: 'completed', conclusion: 'success', htmlUrl: RUN_URL, externalId: 'verify:42' }])
    assert.equal(requests.length, 7)
    for (const req of requests) assertHeaders(req)
    for (const req of requests.filter(item => item.method !== 'GET')) assert.equal(req.headers['content-type'], 'application/json')
    assert.equal(JSON.stringify(gh).includes(TOKEN), false)
  })
})

test('HTTP 错误分类与 token 脱敏', async () => {
  const cases = [
    [401, 'UNAUTHENTICATED', 'Bad credentials'],
    [403, 'FORBIDDEN', 'Resource not accessible by integration'],
    [403, 'RATE_LIMITED', 'Request forbidden by policy', { 'x-ratelimit-remaining': '0' }],
    [403, 'RATE_LIMITED', 'You have exceeded a secondary rate limit'],
    [429, 'RATE_LIMITED', 'Too many requests'],
    [404, 'NOT_FOUND', 'Not Found'],
    [422, 'VALIDATION', 'Validation Failed'],
    [500, 'UNKNOWN', 'Server Error'],
  ]
  for (const [status, code, text, headers] of cases) {
    await withServer((req, res) => reply(res, status, { message: `${text}: ${TOKEN}`, token: TOKEN }, headers), async ({ make, requests }) => {
      const error = await rejection(make().getRepo('acme', 'widgets'))
      assert.ok(error instanceof GitHubError)
      assert.equal(error.code, code)
      assert.equal(error.status, status)
      assert.ok(error.message.includes(text))
      assert.ok(!error.message.includes(TOKEN))
      assert.ok(!error.message.includes(encodeURIComponent(TOKEN)))
      assert.ok(!JSON.stringify(error).includes(TOKEN))
      assert.ok(!String(error.stack).includes(TOKEN))
      assert.ok(error.message.includes('[redacted]'))
      assert.equal(requests.length, 1)
    })
  }
})

test('空 token 允许构造，请求前抛 UNAUTHENTICATED 且不暴露令牌', async () => {
  await withServer((req, res) => reply(res, 200, {}), async ({ baseUrl, requests }) => {
    for (const token of ['', '   ', undefined]) {
      const gh = new GitHubClient({ apiBaseUrl: baseUrl, token })
      const error = await rejection(gh.getRepo('acme', 'widgets'))
      assert.ok(error instanceof GitHubError)
      assert.equal(error.code, 'UNAUTHENTICATED')
      assert.equal(error.status, 0)
      assert.equal(JSON.stringify(gh).includes(TOKEN), false)
    }
    assert.equal(requests.length, 0)
    const gh = new GitHubClient({ apiBaseUrl: baseUrl, token: TOKEN })
    assert.equal(JSON.stringify(gh).includes(TOKEN), false)
    assert.equal(JSON.stringify(gh).includes('Bearer'), false)
  })
})

test('createCheckRun 校验 conclusion/status 且不发非法请求', async () => {
  await withServer((req, res) => reply(res, 201, { id: 2, html_url: 'https://example.test/runs/2', status: req.body.status, conclusion: null }), async ({ make, requests }) => {
    const gh = make()
    for (const input of [
      { name: 'verify', headSha: HEAD, conclusion: 'passed' },
      { name: 'verify', headSha: HEAD },
      { name: 'verify', headSha: HEAD, conclusion: 'success', status: 'in_progress' },
      { name: 'verify', headSha: HEAD, status: 'done' },
    ]) {
      const error = await rejection(gh.createCheckRun('acme', 'widgets', input))
      assert.equal(error.code, 'VALIDATION')
      assert.equal(error.status, 0)
    }
    assert.equal(requests.length, 0)
    const run = await gh.createCheckRun('acme', 'widgets', { name: 'verify', headSha: HEAD, status: 'in_progress', title: '进行中', summary: '等待外部检查' })
    assert.deepEqual(run, { id: 2, htmlUrl: 'https://example.test/runs/2', status: 'in_progress', conclusion: null })
    assert.deepEqual(requests[0].body, { name: 'verify', head_sha: HEAD, status: 'in_progress', output: { title: '进行中', summary: '等待外部检查' } })
  })
})

test('merge 锁定 sha、不带 bypass、不重试，409 映射 CONFLICT', async () => {
  let mergeStatus = 200
  await withServer((req, res) => {
    if (mergeStatus === 200) reply(res, 200, { merged: true, sha: MERGE, message: 'Pull Request successfully merged' })
    else reply(res, mergeStatus, { message: `Head branch was modified: ${TOKEN}` })
  }, async ({ make, requests }) => {
    const gh = make()
    const result = await gh.mergePullRequest('acme', 'widgets', 42, { sha: HEAD, commitTitle: '合入 PR #42', bypass: true, merge_method: 'bypass' })
    assert.deepEqual(result, { merged: true, sha: MERGE, message: 'Pull Request successfully merged' })
    assert.equal(requests[0].method, 'PUT')
    assert.equal(requests[0].path, '/repos/acme/widgets/pulls/42/merge')
    assert.deepEqual(requests[0].body, { sha: HEAD, merge_method: 'merge', commit_title: '合入 PR #42' })
    assert.equal(requests[0].raw.includes('bypass'), false)
    assertHeaders(requests[0])
    await gh.mergePullRequest('acme', 'widgets', 42, { sha: HEAD, mergeMethod: 'squash' })
    assert.deepEqual(requests[1].body, { sha: HEAD, merge_method: 'squash' })
    for (const bad of [{}, { sha: '   ' }, { sha: HEAD, mergeMethod: 'fast-forward' }]) {
      const error = await rejection(gh.mergePullRequest('acme', 'widgets', 42, bad))
      assert.equal(error.code, 'VALIDATION')
    }
    assert.equal(requests.length, 2)
    mergeStatus = 409
    const error = await rejection(gh.mergePullRequest('acme', 'widgets', 42, { sha: HEAD }))
    assert.ok(error instanceof GitHubError)
    assert.equal(error.code, 'CONFLICT')
    assert.equal(error.status, 409)
    assert.ok(!error.message.includes(TOKEN))
    assert.equal(requests.length, 3)
  })
})

test('超时与外部 signal 合并生效并映射 NETWORK', async () => {
  await withServer((req, res) => {
    setTimeout(() => reply(res, 200, { full_name: 'acme/widgets', default_branch: 'main', private: false }), 200)
  }, async ({ make, requests }) => {
    const timeoutError = await rejection(make({ timeoutMs: 30 }).getRepo('acme', 'widgets'))
    assert.ok(timeoutError instanceof GitHubError)
    assert.equal(timeoutError.code, 'NETWORK')
    assert.equal(timeoutError.status, 0)
    assert.ok(!timeoutError.message.includes(TOKEN))
    const gh = make({ timeoutMs: 5000 })
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 30)
    const started = Date.now()
    const aborted = await rejection(gh.getRepo('acme', 'widgets', { signal: controller.signal }))
    clearTimeout(timer)
    assert.equal(aborted.code, 'NETWORK')
    assert.ok(Date.now() - started < 1500)
    const preAborted = new AbortController()
    preAborted.abort()
    const direct = await rejection(gh.getPullRequest('acme', 'widgets', 42, preAborted.signal))
    assert.equal(direct.code, 'NETWORK')
    const payloadAbort = new AbortController()
    setTimeout(() => payloadAbort.abort(), 20)
    const viaInput = await rejection(gh.createPullRequest('acme', 'widgets', { title: 't', body: 'b', head: 'h', base: 'main', signal: payloadAbort.signal }))
    assert.equal(viaInput.code, 'NETWORK')
    assert.ok(requests.length >= 1)
  })
})
