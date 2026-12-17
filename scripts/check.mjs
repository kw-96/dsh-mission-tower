import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'

const root = path.resolve(import.meta.dirname, '..')
const errors = []
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))
if (pkg.name !== 'dsh-mission-tower') errors.push('package.json name 必须为 dsh-mission-tower')
if (!pkg.engines?.node || !/^>=?\s*24/.test(String(pkg.engines.node))) errors.push('package.json engines.node 必须声明 >=24')
if (Number(process.versions.node.split('.')[0]) < 24) errors.push(`当前 Node ${process.versions.node} 低于要求的 24`)
if (!pkg.exports?.['.'] || !pkg.exports?.['./client']) errors.push('package.json exports 缺少 . 或 ./client')
if (!pkg.dsh?.bundle?.patch) errors.push('package.json 缺少 dsh.bundle.patch')
if (Array.isArray(pkg.dsh?.client?.inject) && !pkg.dsh.client.inject.includes('@deepseek-ai/dsh-client-ui-sidebar')) errors.push('dsh.client.inject 缺少 sidebar 依赖')
for (const rel of ['index.js', 'client.js', 'cordis.patch.yml', 'icon.svg', 'locale/zh.json', 'locale/en.json', 'docs/DETAIL.md', 'docs/DETAIL.en.md']) {
  if (!fs.existsSync(path.join(root, rel))) errors.push(`缺少文件：${rel}`)
}
for (const rel of ['locale/zh.json', 'locale/en.json']) {
  try { JSON.parse(fs.readFileSync(path.join(root, rel), 'utf8')) } catch (error) { errors.push(`${rel} 不是合法 JSON：${error.message}`) }
}
if (fs.existsSync(path.join(root, 'client.js'))) {
  const client = fs.readFileSync(path.join(root, 'client.js'), 'utf8')
  if (!client.includes('window.__ModuleLoader__.load') || !client.includes("id: 'dsh-mission-tower'")) errors.push('client.js 缺少 DSH Client 模块注册')
  if (!client.includes("'missiontower/'")) errors.push('client.js 未通过 missiontower/ RPC 前缀通信')
  if (typeof globalThis.window === 'undefined') {
    try {
      const sandbox = { window: {} }
      sandbox.window.__ModuleLoader__ = { load(definition) { sandbox.loaded = definition } }
      const vm = await import('node:vm')
      vm.runInNewContext(client, { window: sandbox.window, console, setTimeout, clearTimeout, URLSearchParams, AbortController, Event: class {}, fetch: () => Promise.resolve() }, { filename: 'client.js' })
      if (!sandbox.loaded || sandbox.loaded.id !== 'dsh-mission-tower' || typeof sandbox.loaded.factory !== 'function') errors.push('client.js 未正确调用 __ModuleLoader__.load')
      else {
        const fakeReact = { createElement: () => null, useCallback: fn => fn, useEffect: () => {}, useMemo: fn => fn(), useRef: value => ({ current: value }), useState: value => [value, () => {}] }
        const mod = sandbox.loaded.factory(name => name === 'react' ? fakeReact : undefined)
        if (!mod || typeof mod.apply !== 'function' || !Array.isArray(mod.inject)) errors.push('client.js factory 未返回可注册模块')
      }
    } catch (error) { errors.push(`client.js 无法在沙箱加载：${error.message}`) }
  }
}

function walk(dir) {
  const out = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (['node_modules', '.git', '.scratch'].includes(entry.name)) continue
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) out.push(...walk(full))
    else if (/\.(?:m?js)$/.test(entry.name)) out.push(full)
  }
  return out
}
for (const file of walk(root)) {
  const rel = path.relative(root, file)
  const result = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' })
  if (result.status !== 0) errors.push(`语法检查失败 ${rel}：${(result.stderr || '').split('\n').slice(0, 4).join(' ')}`)
}
if (errors.length) {
  console.error(`check 失败（${errors.length}）：`)
  for (const error of errors) console.error(' - ' + error)
  process.exit(1)
}
console.log('check ok: manifest、locale、Client 注册与全部 JS 语法通过')
