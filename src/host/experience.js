import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { timingSafeEqual } from 'node:crypto'
import { MIME } from './analytics.js'
import { safeMessage, truncate } from './util.js'

function tokenMatches(expected, supplied) {
  const a = Buffer.from(String(expected || ''))
  const b = Buffer.from(String(supplied || ''))
  return a.length === b.length && a.length > 0 && timingSafeEqual(a, b)
}

function probeSdk(missionId, token) {
  return `(function(){'use strict';
var cfg={missionId:${JSON.stringify(missionId)},token:${JSON.stringify(token)},ingest:'/ingest/'+encodeURIComponent(${JSON.stringify(missionId)})};
var sid='';try{sid=sessionStorage.getItem('__mt_sid')||('s_'+Math.random().toString(36).slice(2)+Date.now().toString(36));sessionStorage.setItem('__mt_sid',sid)}catch(e){sid='s_'+Date.now().toString(36)}
function send(type,name,value,data){try{fetch(cfg.ingest,{method:'POST',headers:{'content-type':'application/json'},keepalive:true,body:JSON.stringify({token:cfg.token,type:type,name:name,value:value,data:data||{},sessionId:sid,route:location.pathname})}).catch(function(){})}catch(e){}}
function track(name,value,data){send('event',name,value,data)}
function metric(name,value,data){send('metric',name,value,data)}
function feedback(f){var d=typeof f==='string'?{sentiment:'neutral',text:f}:(f||{});send('feedback',d.sentiment||'neutral',null,{sentiment:d.sentiment||'neutral',text:String(d.text||'').slice(0,1000)});renderPanel(true)}
function renderPanel(done){var p=document.getElementById('__mt_fb_panel');if(!p)return;if(done){p.innerHTML='<div style="padding:10px 12px;font-size:13px">已收到反馈，谢谢。</div>';setTimeout(function(){p.remove()},1800)}else{p.style.display='block';var ta=document.getElementById('__mt_fb_text');if(ta)ta.focus()}}
function mountFeedback(){if(document.getElementById('__mt_fb_dock'))return;var dock=document.createElement('div');dock.id='__mt_fb_dock';dock.style.cssText='position:fixed;right:16px;bottom:16px;z-index:2147483000;font:13px/1.4 system-ui,-apple-system,sans-serif';dock.innerHTML='<button id="__mt_fb_btn" type="button" style="border:0;border-radius:999px;padding:8px 14px;background:#1f2937;color:#fff;cursor:pointer;box-shadow:0 4px 16px rgba(0,0,0,.18)">体验反馈</button><div id="__mt_fb_panel" style="display:none;margin-top:8px;width:260px;background:#fff;color:#111827;border:1px solid #e5e7eb;border-radius:12px;box-shadow:0 8px 30px rgba(0,0,0,.18);overflow:hidden"><div style="padding:10px 12px;font-weight:600;border-bottom:1px solid #f3f4f6">此刻用起来怎么样？</div><div style="display:flex;gap:6px;padding:10px 12px"><button type="button" data-s="positive" style="flex:1;border:1px solid #d1fae5;background:#ecfdf5;color:#047857;border-radius:8px;padding:6px;cursor:pointer">顺手</button><button type="button" data-s="negative" style="flex:1;border:1px solid #fee2e2;background:#fef2f2;color:#b91c1c;border-radius:8px;padding:6px;cursor:pointer">不顺手</button></div><div style="padding:0 12px 10px;display:flex;gap:6px"><input id="__mt_fb_text" maxlength="500" placeholder="可选：说一句感受" style="flex:1;min-width:0;border:1px solid #d1d5db;border-radius:8px;padding:6px 8px;font:inherit"><button id="__mt_fb_send" type="button" style="border:0;border-radius:8px;padding:6px 10px;background:#111827;color:#fff;cursor:pointer">发送</button></div></div>';document.body.appendChild(dock);
dock.querySelector('#__mt_fb_btn').onclick=function(){var p=dock.querySelector('#__mt_fb_panel');p.style.display=p.style.display==='none'?'block':'none'};
dock.querySelectorAll('[data-s]').forEach(function(b){b.onclick=function(){feedback({sentiment:b.getAttribute('data-s'),text:(dock.querySelector('#__mt_fb_text')||{}).value||''})}});
dock.querySelector('#__mt_fb_send').onclick=function(){var ta=dock.querySelector('#__mt_fb_text');feedback({sentiment:'neutral',text:ta?ta.value:''})}}
window.MissionTower={track:track,metric:metric,feedback:feedback,send:send};
send('pageview',location.pathname,null,{title:document.title});
window.addEventListener('error',function(e){send('error',(e.message||'script error').slice(0,200),null,{message:String(e.message||'').slice(0,500),source:String(e.filename||'').slice(0,300),line:e.lineno||0})});
window.addEventListener('unhandledrejection',function(e){var m=(e.reason&&e.reason.message)||String(e.reason||'');send('error',('unhandled rejection: '+m).slice(0,200),null,{message:m.slice(0,500)})});
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mountFeedback);else mountFeedback();
})();`
}

/**
 * Self-hosted Experience Probe & preview surface. The probe token is write-only:
 * it can ingest signals for one mission and nothing else.
 */
export class ExperienceServer {
  constructor(service) {
    this.service = service
    this.config = service.config.experience
    this.server = null
    this.port = null
    this.rateBuckets = new Map()
  }

  async start() {
    if (this.server) return
    const listen = port => new Promise((resolve, reject) => {
      const server = http.createServer((req, res) => { void this.handle(req, res).catch(error => this.json(res, 500, { ok: false, error: safeMessage(error) })) })
      const onError = error => { server.removeListener('listening', onListening); reject(error) }
      const onListening = () => { server.removeListener('error', onError); this.server = server; this.port = server.address().port; resolve() }
      server.once('error', onError)
      server.once('listening', onListening)
      server.listen(port, this.config.host)
    })
    try {
      await listen(this.config.port)
    } catch (error) {
      if (error?.code === 'EADDRINUSE' && this.config.port !== 0) {
        // Zero-config friendly: another local service may own the default port; pick a free one.
        await listen(0)
      } else throw error
    }
    this.server.on('error', error => { try { this.service.ctx.logger?.warn?.(`dsh-mission-tower experience server: ${safeMessage(error)}`) } catch { /* ignore */ } })
  }

  async stop() {
    if (!this.server) return
    try { this.server.closeIdleConnections?.() } catch { /* optional */ }
    await new Promise(resolve => this.server.close(() => resolve()))
    try { this.server.closeAllConnections?.() } catch { /* optional */ }
    this.server = null
  }

  baseUrl() {
    if (this.config.publicBaseUrl) return this.config.publicBaseUrl
    const host = this.config.host === '0.0.0.0' || this.config.host === '::' ? '127.0.0.1' : this.config.host
    const safeHost = host.includes(':') && !host.startsWith('[') ? `[${host}]` : host
    return `http://${safeHost}:${this.port || this.config.port}`
  }

  json(res, status, body) {
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'access-control-allow-origin': '*', 'cache-control': 'no-store' })
    res.end(JSON.stringify(body))
  }

  async readJson(req) {
    return new Promise((resolve, reject) => {
      let size = 0
      const chunks = []
      let tooLarge = false
      req.on('data', chunk => {
        if (tooLarge) return
        size += chunk.length
        if (size > this.config.maxBodyBytes) {
          tooLarge = true
          const error = new Error('payload too large'); error.status = 413; reject(error); req.resume(); return
        }
        chunks.push(chunk)
      })
      req.on('end', () => {
        if (tooLarge) return
        try {
          const value = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')
          if (!value || typeof value !== 'object' || Array.isArray(value)) { const error = new Error('JSON body must be an object'); error.status = 400; reject(error); return }
          resolve(value)
        } catch { const error = new Error('invalid JSON'); error.status = 400; reject(error) }
      })
      req.on('error', reject)
    })
  }

  async handle(req, res) {
    if (req.method === 'OPTIONS') { res.writeHead(204, { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type', 'access-control-allow-methods': 'GET,POST,OPTIONS' }); res.end(); return }
    const url = new URL(req.url || '/', 'http://localhost')
    const pathname = url.pathname
    if (req.method === 'GET' && pathname === '/health') return this.json(res, 200, { ok: true, service: 'mission-tower-experience' })
    const ingest = pathname.match(/^\/(?:ingest|feedback)\/([^/]+)$/)
    if (req.method === 'POST' && ingest) {
      let missionId
      try { missionId = decodeURIComponent(ingest[1]) } catch { return this.json(res, 400, { ok: false, error: 'invalid mission id' }) }
      return this.handleIngest(req, res, missionId, pathname.startsWith('/feedback'))
    }
    if (req.method === 'GET' && pathname === '/probe.js') return this.handleProbe(res, url)
    const preview = pathname.match(/^\/preview\/([^/]+)(?:\/(.*))?$/)
    if (req.method === 'GET' && preview) {
      if (preview[2] === undefined && !pathname.endsWith('/')) {
        res.writeHead(308, { location: `${pathname}/${url.search}`, 'cache-control': 'no-store' })
        res.end()
        return
      }
      let missionId
      try { missionId = decodeURIComponent(preview[1]) } catch { return this.json(res, 400, { ok: false, error: 'invalid mission id' }) }
      return this.handlePreview(res, missionId, preview[2] || '')
    }
    return this.json(res, 404, { ok: false, error: 'not found' })
  }

  missionFor(missionId) {
    return this.service.store.get('mission', missionId)
  }

  async handleIngest(req, res, missionId, isFeedback) {
    let body
    try { body = await this.readJson(req) } catch (error) { return this.json(res, Number(error?.status) || 400, { ok: false, error: safeMessage(error) }) }
    const mission = this.missionFor(missionId)
    if (!mission) return this.json(res, 404, { ok: false, error: 'mission not found' })
    if (!tokenMatches(mission.probe?.token, body.token)) return this.json(res, 401, { ok: false, error: 'invalid probe token' })
    if (!mission.probe?.enabled) return this.json(res, 403, { ok: false, error: 'probe disabled' })
    const now = Date.now()
    if (this.rateBuckets.size > 200) {
      for (const [id, timestamps] of this.rateBuckets) if (!timestamps.some(t => now - t < 60000)) this.rateBuckets.delete(id)
    }
    const bucket = (this.rateBuckets.get(mission.id) || []).filter(timestamp => now - timestamp < 60000)
    if (bucket.length >= this.config.maxSignalsPerMinute) return this.json(res, 429, { ok: false, error: 'probe rate limit exceeded' })
    if (this.service.store.countSignals(mission.id) >= this.config.maxSignalsPerMission) return this.json(res, 429, { ok: false, error: 'probe signal quota exceeded' })
    bucket.push(now)
    this.rateBuckets.set(mission.id, bucket)
    let type = isFeedback ? 'feedback' : (body.type || 'event')
    const allowed = new Set(['pageview', 'event', 'error', 'performance', 'feedback', 'conversion', 'metric'])
    if (!allowed.has(type)) type = 'event'
    let data = body.data && typeof body.data === 'object' && !Array.isArray(body.data) ? { ...body.data } : {}
    if (isFeedback) {
      if (data.sentiment === undefined && typeof body.sentiment === 'string') data.sentiment = body.sentiment
      if (data.text === undefined && typeof body.text === 'string') data.text = body.text
      if (data.sentiment === undefined && typeof body.name === 'string' && ['positive', 'negative', 'neutral'].includes(body.name)) data.sentiment = body.name
      if (!['positive', 'negative', 'neutral'].includes(data.sentiment)) data.sentiment = 'neutral'
    }
    if (isFeedback && !data.sentiment) type = 'feedback'
    let cleanData = {}
    try {
      const serialized = JSON.stringify(data)
      cleanData = serialized.length > 4000 ? { truncated: true, preview: serialized.slice(0, 2000) } : JSON.parse(serialized)
    } catch { cleanData = {} }
    const signal = {
      type, name: truncate(String(body.name || ''), 200) || null,
      value: body.value !== null && body.value !== undefined && body.value !== '' && Number.isFinite(Number(body.value)) ? Number(body.value) : null,
      sessionId: truncate(String(body.sessionId || ''), 120) || null, route: truncate(String(body.route || ''), 300) || null,
      releaseId: this.currentReleaseId(mission), data: cleanData, createdAt: new Date().toISOString(),
    }
    const id = this.service.store.addSignal(mission.id, signal)
    this.service.store.metaSet('experience:latestSignalAt', signal.createdAt)
    return this.json(res, 200, { ok: true, id })
  }

  /** Release attribution is decided by the control plane pointer, never by the caller. */
  currentReleaseId(mission) {
    return this.service.releases.readPointer(mission).releaseId || null
  }

  handleProbe(res, url) {
    const mission = this.missionFor(url.searchParams.get('id') || '')
    if (!mission) { res.writeHead(404, { 'content-type': 'text/plain' }); res.end('mission not found'); return }
    if (!tokenMatches(mission.probe?.token, url.searchParams.get('token'))) { res.writeHead(401, { 'content-type': 'text/plain' }); res.end('unauthorized'); return }
    res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-store', 'access-control-allow-origin': '*' })
    res.end(probeSdk(mission.id, mission.probe.token))
  }

  async handlePreview(res, missionId, remainder) {
    const mission = this.missionFor(missionId)
    if (!mission) return this.json(res, 404, { ok: false, error: 'mission not found' })
    const release = this.service.releases.currentRelease(mission)
    if (!release) return this.json(res, 404, { ok: false, error: 'no active experience release' })
    const dir = this.service.releases.releaseDir(mission, release.id)
    let rel
    try { rel = decodeURIComponent(remainder || '').replace(/\\/g, '/').replace(/^\/+/, '') } catch { return this.json(res, 400, { ok: false, error: 'invalid path' }) }
    if (!rel || rel.endsWith('/')) rel = (rel || '') + (mission.experience?.entryPath || 'index.html')
    if (rel.split('/').some(part => part === '..' || part.startsWith('.') || part === 'node_modules')) return this.json(res, 400, { ok: false, error: 'invalid path' })
    let realDir
    try { realDir = fs.realpathSync(dir) } catch { return this.json(res, 404, { ok: false, error: 'release missing' }) }
    const target = path.resolve(realDir, rel)
    if (!target.startsWith(realDir + path.sep)) return this.json(res, 400, { ok: false, error: 'invalid path' })
    // Reject any symlink component so a repository/build artifact cannot expose files outside the release directory.
    let cursor = realDir
    let safe = true
    for (const segment of rel.split('/')) {
      cursor = path.join(cursor, segment)
      try { if (fs.lstatSync(cursor).isSymbolicLink()) { safe = false; break } } catch { safe = false; break }
    }
    if (!safe) return this.json(res, 404, { ok: false, error: 'not found' })
    let realTarget
    try { realTarget = fs.realpathSync(target) } catch { return this.json(res, 404, { ok: false, error: 'not found' }) }
    if (!realTarget.startsWith(realDir + path.sep) || !fs.statSync(realTarget).isFile()) return this.json(res, 404, { ok: false, error: 'not found' })
    const ext = path.extname(target).toLowerCase()
    const content = fs.readFileSync(realTarget)
    if (ext === '.html') {
      const sdkUrl = `/probe.js?id=${encodeURIComponent(mission.id)}&token=${encodeURIComponent(mission.probe.token)}&release=${encodeURIComponent(release.id)}`
      const injection = `<script>window.__MT_RELEASE__=${JSON.stringify(release.id)};</script><script src="${sdkUrl}"></script>`
      let html = content.toString('utf8')
      html = /<\/body>/i.test(html) ? html.replace(/<\/body>/i, injection + '</body>') : html + injection
      res.writeHead(200, { 'content-type': MIME['.html'], 'cache-control': 'no-store' })
      res.end(html)
      return
    }
    res.writeHead(200, { 'content-type': MIME[ext] || 'application/octet-stream', 'cache-control': 'no-store' })
    res.end(content)
  }
}
