import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'

const root = path.resolve(import.meta.dirname, '..')
const errors = []
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))
if (pkg.name !== 'dsh-mission-tower') errors.push('package.json name 必须为 dsh-mission-tower')
if (!pkg.exports?.['.'] || !pkg.exports?.['./client']) errors.push('package.json exports 缺少 . 或 ./client')
if (!pkg.dsh?.bundle?.patch) errors.push('package.json 缺少 dsh.bundle.patch')
if (Array.isArray(pkg.dsh?.client?.inject) && !pkg.dsh.client.inject.includes('@deepseek-ai/dsh-client-ui-sidebar')) errors.push('dsh.client.inject 缺少 sidebar 依赖')
for (const rel of ['index.js', 'client.js', 'cordis.patch.yml', 'icon.svg', 'locale/zh-CN.json', 'locale/en-US.json']) {
  if (!fs.existsSync(path.join(root, rel))) errors.push(`缺少文件：${rel}`)
}
for (const rel of ['locale/zh-CN.json', 'locale/en-US.json']) {
  try { JSON.parse(fs.readFileSync(path.join(root, rel), 'utf8')) } catch (error) { errors.push(`${rel} 不是合法 JSON：${error.message}`) }
}
const client = fs.readFileSync(path.join(root, 'client.js'), 'utf8')
if (!client.includes('window.__ModuleLoader__.load') || !client.includes("id: 'dsh-mission-tower'")) errors.push('client.js 缺少 DSH Client 模块注册')
if (!client.includes("'missiontower/'")) errors.push('client.js 未通过 missiontower/ RPC 前缀通信')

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
