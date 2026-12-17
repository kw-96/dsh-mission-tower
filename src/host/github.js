const API_VERSION = '2022-11-28'
const CONCLUSIONS = new Set(['action_required', 'cancelled', 'failure', 'neutral', 'success', 'skipped', 'stale', 'timed_out'])
const CHECK_STATUSES = new Set(['queued', 'in_progress', 'completed', 'waiting', 'requested', 'pending'])
const MERGE_METHODS = new Set(['merge', 'squash', 'rebase'])

/** GitHub REST 错误；只携带分类码、HTTP 状态（本地/网络错误为 0）与已脱敏消息，不含请求头或凭据。 */
export class GitHubError extends Error {
  constructor(message, code = 'UNKNOWN', status = 0) {
    super(message)
    this.name = 'GitHubError'
    this.code = code
    this.status = status
  }
}

const enc = value => encodeURIComponent(String(value))
// 分支/引用名保留路径分隔符，其余字符逐段编码。
const encPath = value => String(value).split('/').map(encodeURIComponent).join('/')

/** 兼容尾部 `{ signal }` 选项与直接传入 AbortSignal。 */
function readSignal(value) {
  if (!value) return undefined
  if (value instanceof AbortSignal) return value
  return value.signal instanceof AbortSignal ? value.signal : undefined
}

function classify(status, headers, message) {
  if (status === 401) return 'UNAUTHENTICATED'
  if (status === 429) return 'RATE_LIMITED'
  if (status === 403) {
    const limited = headers?.get?.('x-ratelimit-remaining') === '0'
      || headers?.has?.('retry-after')
      || /rate limit|abuse detection/i.test(message)
    return limited ? 'RATE_LIMITED' : 'FORBIDDEN'
  }
  if (status === 404) return 'NOT_FOUND'
  if (status === 409) return 'CONFLICT'
  // GitHub returns 405 for a PR that cannot be merged in its current state
  // (already merged / not mergeable); callers read the PR back to disambiguate.
  if (status === 405) return 'CONFLICT'
  if (status === 422) return 'VALIDATION'
  return 'UNKNOWN'
}

/**
 * GitHub REST 适配器（仅用 Node 内置 fetch）。令牌由调用方从凭据解析后传入并存于私有字段，
 * 只用于 Authorization 头，不落盘、不记录日志、不进入错误消息或任何返回值。
 * 所有公开方法都可接收可选的尾部 `{ signal }` 或 AbortSignal（载荷对象内的 `signal` 亦可），
 * 与单次请求超时合并生效；不自动重试写请求，merge 不支持 bypass。
 */
export class GitHubClient {
  #baseUrl
  #token
  #fetch
  #timeoutMs
  #userAgent

  /**
   * @param {object} [options]
   * @param {string} [options.apiBaseUrl='https://api.github.com'] REST API 根地址。
   * @param {string} [options.token] 访问令牌；允许为空以便构造，但发起请求前会抛 UNAUTHENTICATED。
   * @param {typeof fetch} [options.fetchImpl] 可注入的 fetch 实现。
   * @param {number} [options.timeoutMs=30000] 单次请求含响应体读取的总超时，超时映射 NETWORK。
   * @param {string} [options.userAgent='dsh-mission-tower'] User-Agent 请求头。
   */
  constructor({ apiBaseUrl = 'https://api.github.com', token, fetchImpl = globalThis.fetch, timeoutMs = 30000, userAgent = 'dsh-mission-tower' } = {}) {
    this.#baseUrl = String(apiBaseUrl || 'https://api.github.com').replace(/\/+$/, '')
    this.#token = token == null ? '' : String(token).trim()
    this.#fetch = typeof fetchImpl === 'function' ? fetchImpl : globalThis.fetch
    const timeout = Number(timeoutMs)
    this.#timeoutMs = Number.isFinite(timeout) && timeout > 0 ? Math.min(2147483647, Math.max(1, Math.floor(timeout))) : 30000
    this.#userAgent = String(userAgent || 'dsh-mission-tower')
  }

  /** 去掉令牌（含 URL 编码形式）与常见 GitHub 令牌样式，并限制错误消息长度。 */
  #clean(text) {
    let value = String(text ?? '')
    if (this.#token) {
      for (const secret of new Set([this.#token, encodeURIComponent(this.#token)])) value = value.split(secret).join('[redacted]')
    }
    value = value.replace(/\b(?:gh[pousr]_[A-Za-z0-9_]{4,}|github_pat_[A-Za-z0-9_]{4,})\b/g, '[redacted]')
    return value.length > 500 ? `${value.slice(0, 499)}…` : value
  }

  async #request(method, path, { body, signal } = {}) {
    if (!this.#token) throw new GitHubError('缺少 GitHub 访问令牌，无法发起请求', 'UNAUTHENTICATED', 0)
    const timeout = new AbortController()
    let timedOut = false
    const timer = setTimeout(() => {
      timedOut = true
      timeout.abort()
    }, this.#timeoutMs)
    const combined = signal ? AbortSignal.any([signal, timeout.signal]) : timeout.signal
    try {
      const headers = {
        Authorization: `Bearer ${this.#token}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': API_VERSION,
        'User-Agent': this.#userAgent,
      }
      if (body !== undefined) headers['Content-Type'] = 'application/json'
      let res
      let raw
      try {
        res = await this.#fetch(`${this.#baseUrl}${path}`, {
          method,
          headers,
          signal: combined,
          redirect: 'error',
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        })
        raw = res.status === 204 ? '' : await res.text()
      } catch (error) {
        if (timedOut) throw new GitHubError(`GitHub API 请求超时（${this.#timeoutMs}ms）`, 'NETWORK', 0)
        if (signal?.aborted) throw new GitHubError('GitHub API 请求已取消', 'NETWORK', 0)
        throw new GitHubError(`GitHub API 网络请求失败: ${this.#clean(error?.message ?? String(error))}`, 'NETWORK', 0)
      }
      let data
      if (raw) {
        try { data = JSON.parse(raw) } catch { data = undefined }
      }
      if (!res.ok) {
        const notice = data && typeof data === 'object' && typeof data.message === 'string' ? data.message : raw
        const base = String(notice || '').trim() || res.statusText || '请求失败'
        throw new GitHubError(`GitHub API ${res.status}: ${this.#clean(base)}`, classify(res.status, res.headers, base), res.status)
      }
      if (res.status === 204 || !raw) return {}
      if (data === undefined || data === null || typeof data !== 'object' || Array.isArray(data)) {
        throw new GitHubError('GitHub API 返回了无法解析或非对象的 JSON 响应', 'UNKNOWN', res.status)
      }
      return data
    } finally {
      clearTimeout(timer)
    }
  }

  /** 读取仓库元数据。@returns {Promise<{fullName:string, defaultBranch:string, private:boolean, permissions?:object}>} */
  async getRepo(owner, repo, options = {}) {
    const d = await this.#request('GET', `/repos/${enc(owner)}/${enc(repo)}`, { signal: readSignal(options) })
    const result = { fullName: d.full_name, defaultBranch: d.default_branch, private: Boolean(d.private) }
    if (d.permissions && typeof d.permissions === 'object') result.permissions = d.permissions
    return result
  }

  /** 读取分支 head 引用（branch 不含 refs/heads/ 前缀）。@returns {Promise<{ref:string, sha:string}>} */
  async getRef(owner, repo, branch, options = {}) {
    const d = await this.#request('GET', `/repos/${enc(owner)}/${enc(repo)}/git/ref/heads/${encPath(branch)}`, { signal: readSignal(options) })
    return { ref: d.ref, sha: d.object?.sha ?? d.sha }
  }

  /** 新建 PR，draft 默认 false。@returns {Promise<{number:number, url:string, nodeId:string, state:string, headSha:string, baseRef:string}>} */
  async createPullRequest(owner, repo, input = {}, options = {}) {
    const { title, body, head, base, draft = false } = input
    const d = await this.#request('POST', `/repos/${enc(owner)}/${enc(repo)}/pulls`, {
      signal: readSignal(options) ?? readSignal(input),
      body: { title, body: body ?? '', head, base, draft: Boolean(draft) },
    })
    return { number: d.number, url: d.html_url, nodeId: d.node_id, state: d.state, headSha: d.head?.sha, baseRef: d.base?.ref }
  }

  /** 读取 PR 权威状态；mergeable 可能为 null（GitHub 尚在计算），调用方应等待后重读。 */
  async getPullRequest(owner, repo, number, options = {}) {
    const d = await this.#request('GET', `/repos/${enc(owner)}/${enc(repo)}/pulls/${enc(number)}`, { signal: readSignal(options) })
    return {
      number: d.number, url: d.html_url, state: d.state, merged: d.merged === true,
      mergedAt: d.merged_at ?? null, mergeCommitSha: d.merge_commit_sha ?? null,
      headSha: d.head?.sha ?? null, baseRef: d.base?.ref ?? null, headRef: d.head?.ref ?? null,
      draft: d.draft === true, mergeable: d.mergeable ?? null, mergeableState: d.mergeable_state ?? null,
    }
  }

  /** 创建 Check Run；completed（默认）必须带合法 conclusion，非 completed 不允许带 conclusion。非法值本地抛 VALIDATION 且不发请求。 */
  async createCheckRun(owner, repo, input = {}, options = {}) {
    const { name, headSha, status = 'completed', conclusion, title = '', summary = '', externalId } = input
    if (!CHECK_STATUSES.has(status)) throw new GitHubError('检查运行的 status 不合法', 'VALIDATION', 0)
    if (status === 'completed' && !CONCLUSIONS.has(conclusion)) throw new GitHubError('完成的检查必须提供合法的 conclusion', 'VALIDATION', 0)
    if (status !== 'completed' && conclusion != null) throw new GitHubError('仅 completed 检查允许提供 conclusion', 'VALIDATION', 0)
    const body = {
      name, head_sha: headSha, status, ...(status === 'completed' ? { conclusion } : {}),
      output: { title: title ?? '', summary: summary ?? '' },
      ...(externalId == null ? {} : { external_id: String(externalId) }),
    }
    const d = await this.#request('POST', `/repos/${enc(owner)}/${enc(repo)}/check-runs`, { signal: readSignal(options) ?? readSignal(input), body })
    return { id: d.id, htmlUrl: d.html_url, status: d.status, conclusion: d.conclusion ?? null }
  }

  /**
   * 以锁定的 head sha 合并 PR；只发送 sha、merge_method 与可选 commit_title，忽略任何多余/绕过参数。
   * 409 抛 CONFLICT，由调用方重新读取 PR 判断 stale/blocked；不自动重试。
   */
  async mergePullRequest(owner, repo, number, input = {}, options = {}) {
    const { sha, mergeMethod = 'merge', commitTitle } = input
    const lockedSha = typeof sha === 'string' ? sha.trim() : ''
    if (!lockedSha) throw new GitHubError('合并必须提供锁定的 head sha', 'VALIDATION', 0)
    if (!MERGE_METHODS.has(mergeMethod)) throw new GitHubError('mergeMethod 仅支持 merge、squash 或 rebase', 'VALIDATION', 0)
    const body = { sha: lockedSha, merge_method: mergeMethod, ...(commitTitle ? { commit_title: commitTitle } : {}) }
    const d = await this.#request('PUT', `/repos/${enc(owner)}/${enc(repo)}/pulls/${enc(number)}/merge`, { signal: readSignal(options) ?? readSignal(input), body })
    return { merged: d.merged === true, sha: d.sha ?? null, message: this.#clean(d.message ?? '') }
  }

  /** 在 PR/Issue 下追加评论。@returns {Promise<{id:number, url:string, body:string}>} */
  async addComment(owner, repo, issueNumber, body, options = {}) {
    const d = await this.#request('POST', `/repos/${enc(owner)}/${enc(repo)}/issues/${enc(issueNumber)}/comments`, { signal: readSignal(options), body: { body } })
    return { id: d.id, url: d.html_url, body: d.body }
  }

  /** 列出某个提交/引用上的 Check Runs。@returns {Promise<{totalCount:number, checkRuns:Array<object>}>} */
  async listCheckRuns(owner, repo, ref, options = {}) {
    const runs = []
    let totalCount = 0
    for (let page = 1; page <= 10; page += 1) {
      const d = await this.#request('GET', `/repos/${enc(owner)}/${enc(repo)}/commits/${encPath(ref)}/check-runs?per_page=100&page=${page}`, { signal: readSignal(options) })
      totalCount = Number(d.total_count ?? totalCount) || totalCount
      const batch = Array.isArray(d.check_runs) ? d.check_runs : []
      runs.push(...batch)
      if (runs.length >= totalCount || batch.length < 100) break
    }
    return {
      totalCount,
      checkRuns: runs.map(run => ({
        id: run.id, name: run.name, headSha: run.head_sha, status: run.status,
        conclusion: run.conclusion ?? null, htmlUrl: run.html_url, externalId: run.external_id ?? null,
      })),
    }
  }
}
