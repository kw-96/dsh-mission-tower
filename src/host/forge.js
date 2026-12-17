import fs from 'node:fs'
import path from 'node:path'
import { GitHubClient, GitHubError } from './github.js'
import { newId, nowIso, safeMessage, TowerError, truncate } from './util.js'

/**
 * LocalGitProvider: a credential-free forge for offline pilots and the isolated
 * acceptance instance. PRs are recorded changes; merge is an atomic
 * compare-and-swap fast-forward on the managed bare repo.
 */
export class LocalForge {
  constructor({ service, mission }) {
    this.service = service
    this.mission = mission
    this.kind = 'local'
  }

  async preflight() {
    const repoPath = path.resolve(this.mission.repo.path || '')
    if (!fs.existsSync(repoPath)) return { ok: false, detail: `本地仓库不存在：${repoPath}` }
    if (!fs.existsSync(path.join(repoPath, '.git'))) return { ok: false, detail: `不是 Git 仓库：${repoPath}` }
    return { ok: true, detail: `LocalGitProvider · ${repoPath}` }
  }

  async prepare() {
    return this.service.gitBroker.prepareMirror(this.mission)
  }

  async openChangeRequest(change, task, evidence) {
    const seq = Number(this.service.store.metaGet('local-pr-seq', 0)) + 1
    this.service.store.metaSet('local-pr-seq', seq)
    return {
      number: seq, url: `local://${this.mission.id}/pull/${seq}`, state: 'open', draft: false,
      headSha: change.headSha, baseRef: change.baseRef, provider: 'local',
      reporterCheck: { name: 'mission-tower/verified', conclusion: evidence.passed ? 'success' : 'failure', headSha: change.headSha },
    }
  }

  async mergeChangeRequest(change, { expectedHeadSha }) {
    if (change.prState && change.prState !== 'open') throw new TowerError('变更请求不是打开状态', 'MERGE_NOT_OPEN')
    if (expectedHeadSha !== change.headSha) throw new TowerError('head 已变化，拒绝合并', 'MERGE_STALE')
    const result = await this.service.gitBroker.mergeLocal(this.mission, change)
    try {
      const localSync = await this.service.gitBroker.syncLocalSource(this.mission, result.sha, change.baseRef)
      result.localSync = localSync
      this.service.event(this.mission.id, localSync.synced ? 'workspace/synced' : 'workspace/sync_skipped', { ...localSync, taskId: change.taskId, changeId: change.id })
    } catch (error) {
      result.localSync = { synced: false, reason: safeMessage(error) }
      this.service.event(this.mission.id, 'workspace/sync_skipped', { ...result.localSync, taskId: change.taskId, changeId: change.id })
    }
    return result
  }

  async getPullRequest(change) {
    const mirror = this.service.gitBroker.mirrorPath(this.mission)
    const baseRef = `refs/heads/${change.baseRef || this.mission.repo.defaultBranch || 'main'}`
    let merged = false
    try {
      await this.service.gitBroker.run(['-C', mirror, 'merge-base', '--is-ancestor', change.headSha, baseRef], { timeoutMs: 30000 })
      merged = true
    } catch { merged = false }
    return { state: merged ? 'merged' : 'open', merged, headSha: change.headSha, baseRef: change.baseRef, mergeCommitSha: merged ? change.headSha : null }
  }
}

/**
 * GitHubForge: GitHub App/PAT REST adapter for real repositories. Tokens are
 * resolved in memory by the service and never persisted or logged.
 */
export class GitHubForge {
  constructor({ service, mission, client }) {
    this.service = service
    this.mission = mission
    this.client = client
    this.kind = 'github'
  }

  async preflight() {
    try {
      const repo = await this.client.getRepo(this.mission.repo.owner, this.mission.repo.repo)
      if (repo.defaultBranch && this.mission.repo.defaultBranch && repo.defaultBranch !== this.mission.repo.defaultBranch) {
        return { ok: false, detail: `GitHub 默认分支已变为 ${repo.defaultBranch}（当前配置 ${this.mission.repo.defaultBranch}），请重新立项以刷新分支` }
      }
      return { ok: true, detail: `GitHub · ${repo.fullName}（默认分支 ${repo.defaultBranch}）` }
    } catch (error) {
      return { ok: false, detail: `GitHub 不可用：${safeMessage(error, 240)}` }
    }
  }

  async prepare() {
    return this.service.gitBroker.prepareMirror(this.mission)
  }

  async openChangeRequest(change, task, evidence) {
    const owner = this.mission.repo.owner
    const repo = this.mission.repo.repo
    await this.service.gitBroker.pushBranch(this.mission, change.branch, change.headSha)
    const existing = change.prNumber
      ? { number: change.prNumber, url: change.prUrl, headSha: change.headSha, baseRef: change.baseRef }
      : await this.client.createPullRequest(owner, repo, {
        title: `[Mission Tower] ${truncate(task.title, 120)}`,
        body: `Autonomous change from Mission Tower.\n\nTask: ${task.id}\nHead: ${change.headSha}\n\n${truncate(task.description, 3000)}`,
        head: change.branch, base: change.baseRef, draft: false,
      })
    // Persist the PR identity before issuing the reporter check so retries/crashes never orphan it.
    const prUrl = existing.url || `https://github.com/${owner}/${repo}/pull/${existing.number}`
    this.service.store.update('change', change.id, current => ({ ...current, prNumber: existing.number, prUrl, provider: 'github' }))
    let check = null
    try {
      const externalId = `${change.id}:${change.headSha}`
      const desiredConclusion = evidence.passed ? 'success' : 'failure'
      let existingCheck = null
      try {
        const listed = await this.client.listCheckRuns(owner, repo, change.headSha)
        existingCheck = (listed.checkRuns || []).find(run => run.name === 'mission-tower/verified' && run.externalId === externalId && run.conclusion === desiredConclusion) || null
      } catch { /* listing is an optimization; create is still safe */ }
      check = existingCheck || await this.client.createCheckRun(owner, repo, {
        name: 'mission-tower/verified', headSha: change.headSha, status: 'completed', conclusion: desiredConclusion,
        title: evidence.passed ? '独立验证通过' : '独立验证未通过',
        summary: truncate((evidence.gates || []).map(gate => `${gate.passed ? 'PASS' : 'FAIL'} ${gate.label}`).join('\n'), 2000),
        externalId,
      })
    } catch (error) {
      throw new TowerError(`VerificationReporter 签发检查失败：${safeMessage(error, 240)}`, 'REPORTER_CHECK_FAILED')
    }
    return { number: existing.number, url: prUrl, state: 'open', draft: false, headSha: change.headSha, baseRef: change.baseRef, provider: 'github', reporterCheck: { id: check.id, name: 'mission-tower/verified', conclusion: check.conclusion } }
  }

  async mergeChangeRequest(change, { expectedHeadSha }) {
    const owner = this.mission.repo.owner
    const repo = this.mission.repo.repo
    if (!change.prNumber) throw new TowerError('缺少 GitHub PR 编号', 'MERGE_NO_PR')
    try {
      const result = await this.client.mergePullRequest(owner, repo, change.prNumber, { sha: expectedHeadSha, mergeMethod: 'merge', commitTitle: `[Mission Tower] ${truncate(change.taskTitle || 'verified change', 100)}` })
      let pr = null
      try { pr = await this.client.getPullRequest(owner, repo, change.prNumber) } catch { /* readback optional; merge result authoritative */ }
      const merged = result.merged === true || pr?.merged === true
      const sha = result.merged === true ? (result.sha || (pr?.merged ? pr.mergeCommitSha : null)) : (pr?.merged ? pr.mergeCommitSha : null)
      if (!merged) throw new TowerError('合并没有被确认', 'MERGE_UNCONFIRMED')
      if (!sha) throw new TowerError('合并已成功但未取得合并提交 SHA，等待对账', 'MERGE_UNKNOWN')
      return { merged: true, sha }
    } catch (error) {
      if (error instanceof GitHubError && (error.code === 'CONFLICT' || error.code === 'VALIDATION')) {
        let pr = null
        try { pr = await this.client.getPullRequest(owner, repo, change.prNumber) } catch { throw new TowerError('合并结果未知，无法读取 PR 对账', 'MERGE_UNKNOWN') }
        if (pr?.merged) {
          if (pr.headSha !== expectedHeadSha || (pr.baseRef && pr.baseRef !== change.baseRef)) throw new TowerError('PR 的 head/base 与已验证变更不一致', 'MERGE_STALE')
          if (!pr.mergeCommitSha) throw new TowerError('合并已成功但缺少 mergeCommitSha', 'MERGE_UNKNOWN')
          return { merged: true, sha: pr.mergeCommitSha }
        }
        if (pr && pr.headSha !== expectedHeadSha) throw new TowerError('合并前 head 发生变化', 'MERGE_STALE')
        if (pr?.baseRef && pr.baseRef !== change.baseRef) throw new TowerError('PR base 分支发生变化', 'MERGE_STALE')
        throw new TowerError('GitHub 拒绝合并（保护规则/冲突/权限）', 'MERGE_BLOCKED')
      }
      if (error instanceof GitHubError && (error.code === 'NETWORK' || error.code === 'UNKNOWN')) {
        throw new TowerError('合并结果未知，需要向 GitHub 对账', 'MERGE_UNKNOWN')
      }
      throw error
    }
  }

  async getPullRequest(change) {
    if (!change.prNumber) return { state: 'open', merged: false, headSha: change.headSha, baseRef: change.baseRef, mergeCommitSha: null }
    const pr = await this.client.getPullRequest(this.mission.repo.owner, this.mission.repo.repo, change.prNumber)
    return { state: pr.merged ? 'merged' : pr.state, merged: pr.merged, headSha: pr.headSha, baseRef: pr.baseRef, mergeCommitSha: pr.mergeCommitSha }
  }
}

export async function resolveGitHubToken(service) {
  const cfg = service.config.forge.github
  if (typeof service.resolveGitHubToken === 'function') return service.resolveGitHubToken(cfg.tokenEnv, cfg.credentialRef)
  return service.resolveSecret(cfg.tokenEnv, cfg.credentialRef)
}

export async function createForge(service, mission) {
  const provider = mission.repo.provider || 'local'
  if (provider === 'local') return new LocalForge({ service, mission })
  if (provider === 'github') {
    const token = await resolveGitHubToken(service)
    if (!token) {
      const ref = service.config.forge.github.credentialRef || 'MISSION_TOWER_GITHUB_TOKEN'
      throw new TowerError(`未配置 GitHub 凭据引用 ${ref}`, 'GITHUB_NO_TOKEN')
    }
    const client = new GitHubClient({ apiBaseUrl: service.config.forge.github.apiBaseUrl, token })
    return new GitHubForge({ service, mission, client })
  }
  throw new TowerError(`不支持的仓库提供方：${provider}`, 'FORGE_UNSUPPORTED')
}
