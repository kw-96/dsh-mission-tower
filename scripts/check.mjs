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
for (const rel of ['index.js', 'client.js', 'cordis.patch.yml', 'icon.svg', 'locale/zh.json', 'locale/en.json', 'docs/DETAIL.md', 'docs/DETAIL.zh.md', 'docs/preview.svg', 'assets/icon.png', 'screenshots.json', 'CHANGELOG.md', 'README.md']) {
  if (!fs.existsSync(path.join(root, rel))) errors.push(`缺少文件：${rel}`)
}
const locales = {}
for (const lang of ['zh', 'en']) {
  const rel = `locale/${lang}.json`
  try { locales[lang] = JSON.parse(fs.readFileSync(path.join(root, rel), 'utf8')) } catch (error) { errors.push(`${rel} 不是合法 JSON：${error.message}`) }
}
if (locales.en?.meta?.detail !== 'docs/DETAIL.md') errors.push('locale/en.json meta.detail 必须指向 docs/DETAIL.md')
if (locales.zh?.meta?.detail !== 'docs/DETAIL.zh.md') errors.push('locale/zh.json meta.detail 必须指向 docs/DETAIL.zh.md')
for (const lang of ['zh', 'en']) {
  for (const key of ['title', 'description']) {
    const value = locales[lang]?.meta?.[key]
    const minimum = key === 'title' ? 2 : 12
    if (typeof value !== 'string' || value.trim().length < minimum) errors.push(`locale/${lang}.json meta.${key} 缺失或过短`)
  }
}
for (const detail of ['docs/DETAIL.md', 'docs/DETAIL.zh.md']) {
  const file = path.join(root, detail)
  if (!fs.existsSync(file)) continue
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/).map(line => line.trim()).filter(Boolean)
  if (lines.length !== 1) { errors.push(`${detail} 必须恰好包含一行预览图（当前 ${lines.length} 行）`); continue }
  const match = lines[0].match(/^!\[[^\]]+\]\(([^)]+)\)$/)
  if (!match) { errors.push(`${detail} 预览行必须是单个 Markdown 图片`); continue }
  if (match[1].startsWith('/') || match[1].includes('..') || /^[a-z]+:/i.test(match[1])) errors.push(`${detail} 预览图必须是文档旁相对路径`)
  else if (!fs.existsSync(path.resolve(path.dirname(file), match[1]))) errors.push(`${detail} 引用的预览图不存在：${match[1]}`)
}
const previewFile = path.join(root, 'docs/preview.svg')
if (fs.existsSync(previewFile)) {
  const svg = fs.readFileSync(previewFile, 'utf8')
  if (!/width="640"/.test(svg) || !/height="300"/.test(svg) || !/viewBox="0 0 640 300"/.test(svg)) errors.push('docs/preview.svg 尺寸必须为 640×300')
  if (/<script|<foreignObject|<text|<style|\son[a-z]+\s*=|\bhref\s*=\s*["']https?:/i.test(svg)) errors.push('docs/preview.svg 含禁止的脚本/文字/外链/事件属性')
  if (Buffer.byteLength(svg) > 1024 * 1024) errors.push('docs/preview.svg 超过 1 MiB')
}
try {
  const screenshots = JSON.parse(fs.readFileSync(path.join(root, 'screenshots.json'), 'utf8'))
  const list = Array.isArray(screenshots) ? screenshots : Array.isArray(screenshots?.screenshots) ? screenshots.screenshots : null
  if (!list || list.length < 1 || list.length > 8) errors.push('screenshots.json 必须列出 1 到 8 张截图')
  else for (const rel of list) {
    if (typeof rel !== 'string' || rel.startsWith('/') || rel.split('/').includes('..')) { errors.push(`screenshots.json 路径非法：${rel}`); continue }
    const file = path.join(root, rel)
    if (!fs.existsSync(file)) { errors.push(`screenshots.json 图片不存在：${rel}`); continue }
    const bytes = fs.readFileSync(file)
    if (!/\.(?:png|jpe?g|webp)$/i.test(rel)) errors.push(`截图格式不支持：${rel}`)
    if (bytes.length === 0 || bytes.length > 5 * 1024 * 1024) errors.push(`截图大小异常：${rel}`)
  }
} catch (error) { errors.push(`screenshots.json 无法解析：${error.message}`) }
const rasterIcon = path.join(root, 'assets/icon.png')
if (fs.existsSync(rasterIcon)) {
  const bytes = fs.readFileSync(rasterIcon)
  if (bytes.readUInt32BE(0) !== 0x89504e47 || bytes.readUInt32BE(16) !== 512 || bytes.readUInt32BE(20) !== 512) errors.push('assets/icon.png 必须是 512×512 PNG')
  if (bytes.length > 256 * 1024) errors.push('assets/icon.png 超过 256 KiB')
}
for (const required of ['docs', 'locale', 'assets', 'screenshots.json', 'CHANGELOG.md', 'README.md', 'LICENSE', 'icon.svg']) {
  if (!Array.isArray(pkg.files) || !pkg.files.includes(required)) errors.push(`package.json files 缺少 ${required}`)
}
if (!pkg.exports?.['./locale/*.json'] || !pkg.exports?.['./icon']) errors.push('package.json exports 缺少 ./locale/*.json 或 ./icon')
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
