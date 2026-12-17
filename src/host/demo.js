import fs from 'node:fs'
import path from 'node:path'

const APP_JS = `export function remainingCount(tasks) {
  // 缺陷：把已完成任务也计入了待完成数量
  return tasks.length
}

export function seedTasks() {
  return [
    { id: 't1', title: '整理今日待办', done: true },
    { id: 't2', title: '完成一次深度专注', done: false },
    { id: 't3', title: '记录一句复盘', done: false },
  ]
}

export function renderApp(doc = document) {
  const list = doc.getElementById('task-list')
  const summary = doc.getElementById('summary')
  if (!list || !summary) return
  const tasks = doc.defaultView?.__mtTasks || seedTasks()
  list.innerHTML = tasks.map(task => '<li class="' + (task.done ? 'done' : '') + '"><label><input type="checkbox" ' + (task.done ? 'checked' : '') + ' data-id="' + task.id + '"> ' + task.title + '</label></li>').join('')
  summary.textContent = '还剩 ' + remainingCount(tasks) + ' 项待完成'
  list.querySelectorAll('input[type=checkbox]').forEach(box => {
    box.addEventListener('change', () => {
      const id = box.getAttribute('data-id')
      tasks.forEach(task => { if (task.id === id) task.done = box.checked })
      doc.defaultView.__mtTasks = tasks
      renderApp(doc)
    })
  })
}

if (typeof document !== 'undefined') {
  document.addEventListener('DOMContentLoaded', () => renderApp(document))
}
`

const INDEX_HTML = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>今日专注 · Focus Board</title>
  <style>
    :root { color-scheme: light; font-family: system-ui, -apple-system, "Segoe UI", "Noto Sans SC", sans-serif; }
    body { margin: 0; background: #f7f4ed; color: #24211c; min-height: 100vh; display: grid; place-items: center; }
    main { width: min(560px, 92vw); background: #fffdf8; border: 1px solid #e8dfcf; border-radius: 20px; padding: 28px; box-shadow: 0 18px 60px rgba(76, 60, 35, .10); }
    h1 { margin: 0 0 6px; font-size: 30px; letter-spacing: -.02em; }
    .sub { margin: 0 0 22px; color: #776d5c; }
    #task-list { list-style: none; padding: 0; margin: 0 0 18px; display: grid; gap: 8px; }
    #task-list li { padding: 11px 12px; border-radius: 10px; background: #f8f3ea; }
    #task-list li.done { opacity: .55; text-decoration: line-through; }
    #summary { font-weight: 650; color: #2c5f45; margin: 0 0 12px; }
    .hint { font-size: 13px; color: #8a8170; line-height: 1.6; }
  </style>
</head>
<body>
  <main>
    <h1>今日专注</h1>
    <p class="sub">把今天最重要的事，放进一张轻量清单。</p>
    <div id="app"></div>
    <ul id="task-list"></ul>
    <p id="summary" aria-live="polite">加载中…</p>
    <p class="hint">这个页面是任务塔的体验面：真实使用与反馈会形成下一轮改进的证据。右下角可以一键留下感受。</p>
  </main>
  <script type="module" src="./app.js"></script>
</body>
</html>
`

const VERIFY_JS = `import assert from 'node:assert/strict'
import { remainingCount } from '../app.js'
import fs from 'node:fs'

assert.equal(remainingCount([{ done: true }, { done: false }, { done: false }]), 2, '应只统计未完成任务')
assert.equal(remainingCount([]), 0, '空清单应为 0')
assert.equal(remainingCount([{ done: false }]), 1, '单个未完成任务应为 1')
assert.ok(fs.existsSync(new URL('../index.html', import.meta.url)), '体验入口必须存在')
console.log('verify ok: remainingCount 与体验入口符合验收')
`

const README = `# 今日专注 · Focus Board

一个用于任务塔隔离验收的轻量静态体验产品。核心入口为 \`index.html\`，验证命令为 \`node scripts/verify.mjs\`。
`

/** Create the local demo product repository used by the isolated acceptance mission. */
export async function prepareDemoRepo(service) {
  const demoRoot = path.join(service.config.stateDir, 'demo')
  fs.mkdirSync(demoRoot, { recursive: true })
  const repoDir = fs.mkdtempSync(path.join(demoRoot, `focus-board-${Date.now().toString(36)}-`))
  fs.mkdirSync(path.join(repoDir, 'scripts'), { recursive: true })
  fs.writeFileSync(path.join(repoDir, 'index.html'), INDEX_HTML)
  fs.writeFileSync(path.join(repoDir, 'app.js'), APP_JS)
  fs.writeFileSync(path.join(repoDir, 'scripts', 'verify.mjs'), VERIFY_JS)
  fs.writeFileSync(path.join(repoDir, 'README.md'), README)
  const git = service.gitBroker
  await git.run(['init', '-b', 'main', '.'], { cwd: repoDir })
  await git.run(['add', '-A'], { cwd: repoDir })
  await git.run(['-c', 'user.name=Mission Tower Demo', '-c', 'user.email=demo@local', 'commit', '--no-verify', '-m', 'chore: seed Focus Board experience'], { cwd: repoDir })
  return repoDir
}

export function demoCharterInput(repoDir) {
  return {
    name: '今日专注 · 自驱体验试点',
    intent: '为每天使用待办清单的人提供一个离线可用的轻量专注看板，让用户打开就能看到今天还剩多少件事要做，并清楚知道哪些已经完成。',
    targetUsers: '希望用一张轻量清单管理每日重点的个人使用者',
    northStar: { metric: 'core_task_completion_rate', label: '核心任务理解与完成率', unit: '%', direction: 'increase' },
    guardrails: [
      { metric: 'error_count', max: 2, label: '体验面错误数' },
      { metric: 'negative_feedback', max: 2, label: '负面体验反馈数' },
      { metric: 'p95_latency_ms', max: 1500, label: '95 分位交互时延（毫秒）' },
    ],
    repo: { provider: 'local', path: repoDir, defaultBranch: 'main' },
    experience: { type: 'static-site', title: '今日专注', entryPath: 'index.html' },
    verification: { commands: ['node scripts/verify.mjs'] },
    initialGoal: '体验面“今日专注”的待办汇总显示了错误的数量：它把已完成的任务也算作待完成。请修复 app.js 中的 remainingCount 逻辑，使汇总只统计未完成任务；保留现有交互、页面结构与文案，并运行 node scripts/verify.mjs 验证。',
    initialAcceptance: [{ text: '未完成待办计数只统计未完成任务，node scripts/verify.mjs 通过', verify: { type: 'command', command: 'node scripts/verify.mjs', timeoutMs: 30000 } }],
    writeScopes: ['app.js', 'index.html', 'scripts/**', 'README.md'],
    autonomy: { maxRiskTier: 'R1', autoRamp: true, maxExposurePercent: 100 },
    budgets: { dailyTokens: 120000, dailyCiMinutes: 30, maxParallel: 1, maxAttemptsPerTask: 2, maxOpenTasks: 4, maxNewTasksPerDay: 5 },
  }
}
