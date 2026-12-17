window.__ModuleLoader__.load({ id: 'dsh-mission-tower', factory(require) {'use strict'
const React=require('react')
if(!React||typeof React.createElement!=='function') throw new Error('dsh-mission-tower: missing react')
const h=React.createElement
const{useCallback,useEffect,useRef,useState}=React
const NS='missiontower'
const STYLE_ID='dsh-mission-tower-style'
const zh={'panel.label':'任务塔'}
const en={'panel.label':'Mission Tower'}
const CSS=`.mt-root{--t-bg:var(--dsw-alias-bg-base,#f4f6f9);--t-surface:var(--dsw-alias-bg-layer-1,#ffffff);--t-surface2:var(--dsw-alias-bg-layer-2,#eef2f7);--t-ink:var(--dsw-alias-label-primary,#182230);--t-ink2:var(--dsw-alias-label-secondary,#5c6a7d);--t-ink3:#5b6b7e;--t-border:var(--dsw-alias-border-l1,#e1e7ef);--t-border2:var(--dsw-alias-border-l2,#ccd6e2);--t-brand:var(--dsw-alias-brand-primary,#2458c6);--t-ok:var(--dsw-alias-state-success-primary,#157a4a);--t-warn:var(--dsw-alias-state-warn-primary,#9a5a06);--t-err:var(--dsw-alias-state-error-primary,#b42318);--t-shadow:0 1px 2px rgba(16,24,40,.04),0 10px 28px rgba(16,24,40,.05);--t-sans:system-ui,-apple-system,"Segoe UI","PingFang SC","Microsoft YaHei","Noto Sans SC",sans-serif;color-scheme:light;height:100%;overflow:auto;box-sizing:border-box;background:var(--t-bg);color:var(--t-ink);font-family:var(--t-sans);font-size:14px;line-height:1.5;text-align:left;-webkit-font-smoothing:antialiased}@media (prefers-color-scheme:dark){:root:not([data-theme="light"]):not([data-color-scheme="light"]):not(.light) .mt-root{--t-bg:var(--dsw-alias-bg-base,#0e1218);--t-surface:var(--dsw-alias-bg-layer-1,#151b24);--t-surface2:var(--dsw-alias-bg-layer-2,#1b2330);--t-ink:var(--dsw-alias-label-primary,#e7edf5);--t-ink2:var(--dsw-alias-label-secondary,#9ba9bd);--t-ink3:#7e8da2;--t-border:var(--dsw-alias-border-l1,#2a3545);--t-border2:var(--dsw-alias-border-l2,#3d4c61);--t-brand:var(--dsw-alias-brand-primary,#7aa7ff);--t-ok:var(--dsw-alias-state-success-primary,#5fd38d);--t-warn:var(--dsw-alias-state-warn-primary,#f0b35c);--t-err:var(--dsw-alias-state-error-primary,#ff8a80);--t-shadow:0 1px 2px rgba(0,0,0,.25),0 12px 30px rgba(0,0,0,.18);color-scheme:dark}}:root[data-theme="dark"] .mt-root,:root[data-color-scheme="dark"] .mt-root,[data-theme="dark"] .mt-root,[data-color-scheme="dark"] .mt-root,.dark .mt-root{--t-bg:var(--dsw-alias-bg-base,#0e1218);--t-surface:var(--dsw-alias-bg-layer-1,#151b24);--t-surface2:var(--dsw-alias-bg-layer-2,#1b2330);--t-ink:var(--dsw-alias-label-primary,#e7edf5);--t-ink2:var(--dsw-alias-label-secondary,#9ba9bd);--t-ink3:#7e8da2;--t-border:var(--dsw-alias-border-l1,#2a3545);--t-border2:var(--dsw-alias-border-l2,#3d4c61);--t-brand:var(--dsw-alias-brand-primary,#7aa7ff);--t-ok:var(--dsw-alias-state-success-primary,#5fd38d);--t-warn:var(--dsw-alias-state-warn-primary,#f0b35c);--t-err:var(--dsw-alias-state-error-primary,#ff8a80);--t-shadow:0 1px 2px rgba(0,0,0,.25),0 12px 30px rgba(0,0,0,.18);color-scheme:dark}.mt-root *{box-sizing:border-box}.mt-wrap{max-width:940px;margin:0 auto;padding:28px 28px 48px}.mt-bar{display:flex;align-items:center;gap:12px;margin-bottom:28px}.mt-mark{width:38px;height:38px;border-radius:11px;display:grid;place-items:center;background:var(--t-surface);border:1px solid var(--t-border);color:var(--t-brand);box-shadow:var(--t-shadow)}.mt-brand{font-size:19px;font-weight:700;letter-spacing:.01em;margin:0}.mt-bar-right{margin-left:auto;display:flex;align-items:center;gap:8px;flex-wrap:wrap;justify-content:flex-end}.mt-select{height:34px;max-width:190px;border-radius:9px;border:1px solid var(--t-border);background:var(--t-surface);color:var(--t-ink);padding:0 8px;font:inherit;font-size:13px}.mt-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;border:1px solid var(--t-border);background:var(--t-surface);color:var(--t-ink);border-radius:10px;padding:8px 14px;font:inherit;font-size:13px;font-weight:550;cursor:pointer;text-decoration:none;white-space:nowrap;transition:background .15s,border-color .15s,transform .1s}.mt-btn:hover:not(:disabled){border-color:var(--t-border2);background:var(--t-surface2)}.mt-btn:active:not(:disabled){transform:translateY(1px)}.mt-btn:disabled{opacity:.5;cursor:default}.mt-btn-primary{background:var(--t-brand);border-color:var(--t-brand);color:var(--dsw-alias-bg-base,#fff)}.mt-btn-primary:hover:not(:disabled){background:var(--t-brand);border-color:var(--t-brand);filter:brightness(1.06)}.mt-btn-ghost{background:transparent}.mt-btn-danger{color:var(--t-err);border-color:var(--t-border)}.mt-btn-lg{height:44px;padding:0 22px;font-size:14px;border-radius:12px}.mt-btn-sm{height:32px;padding:0 11px;border-radius:8px;font-size:12.5px}.mt-pill{display:inline-flex;align-items:center;gap:5px;height:24px;padding:0 9px;border-radius:999px;font-size:12px;font-weight:600;background:var(--t-surface2);color:var(--t-ink2);white-space:nowrap}.mt-pill.ok{color:var(--t-ok);background:rgba(21,122,74,.12);background:color-mix(in srgb,var(--t-ok) 12%,transparent)}.mt-pill.warn{color:var(--t-warn);background:rgba(154,90,6,.13);background:color-mix(in srgb,var(--t-warn) 13%,transparent)}.mt-pill.err{color:var(--t-err);background:rgba(180,35,24,.12);background:color-mix(in srgb,var(--t-err) 12%,transparent)}.mt-dot{width:6px;height:6px;border-radius:50%;background:currentColor;display:inline-block}.mt-center{min-height:calc(100vh - 190px);display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:20px 0 60px}.mt-center h2{font-size:30px;line-height:1.25;letter-spacing:-.02em;margin:0 0 10px;font-weight:720}.mt-center p.lead{margin:0 0 28px;color:var(--t-ink2);font-size:15px}.mt-form{width:100%;max-width:680px;text-align:left;background:var(--t-surface);border:1px solid var(--t-border);border-radius:18px;padding:18px;box-shadow:var(--t-shadow)}.mt-center .mt-form{background:transparent;border:0;box-shadow:none;padding:0;max-width:640px}.mt-input,.mt-textarea{width:100%;border:1px solid var(--t-border);background:var(--t-surface);color:var(--t-ink);border-radius:12px;padding:12px 14px;font:inherit;font-size:14.5px;outline:none;resize:vertical;transition:border-color .15s,box-shadow .15s}.mt-input::placeholder,.mt-textarea::placeholder{color:var(--t-ink3)}.mt-input:focus,.mt-textarea:focus{border-color:var(--t-brand);outline:2px solid var(--t-brand);outline-offset:1px;box-shadow:0 0 0 3px rgba(36,88,198,.16);box-shadow:0 0 0 3px color-mix(in srgb,var(--t-brand) 16%,transparent)}.mt-textarea{min-height:112px;line-height:1.6}.mt-chips{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-top:10px}.mt-chips-label{font-size:12px;color:var(--t-ink2);margin-right:2px}.mt-chip{display:inline-flex;align-items:center;gap:5px;border:1px solid var(--t-border);background:var(--t-surface);color:var(--t-ink);border-radius:999px;padding:5px 11px;font:inherit;font-size:12.5px;cursor:pointer;max-width:100%;white-space:normal;overflow-wrap:anywhere;text-align:left}.mt-chip:hover:not(:disabled){border-color:var(--t-border2);background:var(--t-surface2)}.mt-chip.active{border-color:var(--t-brand);color:var(--t-brand);background:rgba(36,88,198,.1);background:color-mix(in srgb,var(--t-brand) 10%,transparent)}.mt-chip:disabled{opacity:.55;cursor:default}.mt-chip-tag{font-size:10.5px;color:var(--t-ink3);font-weight:600;flex-shrink:0}.mt-chip.active .mt-chip-tag{color:var(--t-brand)}.mt-subinput{margin-top:10px}.mt-form-actions{display:flex;align-items:center;gap:10px;margin-top:14px;flex-wrap:wrap}.mt-form-hint{margin:12px 2px 0;color:var(--t-ink3);font-size:12.5px}.mt-error{margin:10px 0 0;color:var(--t-err);font-size:13px}.mt-banner{display:flex;align-items:center;gap:8px;padding:10px 13px;border-radius:11px;margin-bottom:12px;font-size:13px;background:var(--t-surface);border:1px solid var(--t-border);overflow-wrap:anywhere}.mt-banner.warn{color:var(--t-warn);border-color:#d9b880;border-color:color-mix(in srgb,var(--t-warn) 30%,var(--t-border))}.mt-banner.err{color:var(--t-err);border-color:#e0a8a2;border-color:color-mix(in srgb,var(--t-err) 30%,var(--t-border))}.mt-banner.info{color:var(--t-ink2)}.mt-hero{display:flex;align-items:center;gap:18px;background:var(--t-surface);border:1px solid var(--t-border);border-radius:18px;padding:22px 24px;box-shadow:var(--t-shadow);margin-bottom:14px}.mt-hero h2{margin:0 0 4px;font-size:22px;line-height:1.3;letter-spacing:-.015em}.mt-hero p{margin:0;color:var(--t-ink2);font-size:13.5px}.mt-hero .mt-actions{margin-left:auto;display:flex;gap:8px;align-items:center;flex-shrink:0}.mt-eyebrow{font-size:11.5px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--t-ink3);margin-bottom:5px}.mt-stats{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-bottom:14px}.mt-stat{background:var(--t-surface);border:1px solid var(--t-border);border-radius:14px;padding:14px 16px;min-width:0}.mt-stat b{display:block;font-size:23px;line-height:1.2;letter-spacing:-.02em;font-weight:720;margin-bottom:3px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.mt-stat span{font-size:12px;color:var(--t-ink2)}.mt-tabs{display:flex;gap:4px;margin:4px 0 14px;border-bottom:1px solid var(--t-border);padding-bottom:0}.mt-tab{border:0;background:transparent;color:var(--t-ink2);font:inherit;font-size:13.5px;font-weight:600;padding:9px 13px;border-radius:9px 9px 0 0;cursor:pointer;border-bottom:2px solid transparent;margin-bottom:-1px}.mt-tab:hover{color:var(--t-ink);background:rgba(238,242,247,.6);background:color-mix(in srgb,var(--t-surface) 60%,transparent)}.mt-tab.active{color:var(--t-ink);border-bottom-color:var(--t-brand)}.mt-select:focus-visible,.mt-btn:focus-visible,.mt-tab:focus-visible,.mt-chip:focus-visible{outline:2px solid var(--t-brand);outline-offset:1px}.mt-card{background:var(--t-surface);border:1px solid var(--t-border);border-radius:16px;padding:18px 20px;margin-bottom:12px}.mt-card h3{margin:0 0 12px;font-size:14px;font-weight:680;letter-spacing:.01em}.mt-muted{color:var(--t-ink2);font-size:13px;margin:0}.mt-empty{text-align:center;color:var(--t-ink3);padding:24px 10px;margin:0;font-size:13px}.mt-task{display:flex;align-items:flex-start;gap:10px;padding:10px 0;border-bottom:1px solid var(--t-border)}.mt-task:last-child{border-bottom:0;padding-bottom:0}.mt-task:first-child{padding-top:0}.mt-task-main{flex:1;min-width:0}.mt-task-title{font-size:13.5px;font-weight:560;line-height:1.55;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}.mt-task-sub{font-size:12px;color:var(--t-ink3);margin-top:2px}.mt-event{display:flex;gap:10px;padding:7px 0;font-size:13px;color:var(--t-ink2);align-items:baseline}.mt-event-time{margin-left:auto;flex-shrink:0;font-size:12px;color:var(--t-ink3);padding-left:12px}.mt-finding{display:flex;gap:10px;align-items:flex-start;padding:9px 0;border-bottom:1px solid var(--t-border);font-size:13.5px}.mt-finding:last-child{border-bottom:0;padding-bottom:0}.mt-finding-title{flex:1;line-height:1.5}.mt-event span:first-child,.mt-finding-title,.mt-kv span:last-child{min-width:0;overflow-wrap:anywhere}.mt-kv{display:flex;gap:16px;align-items:baseline;padding:6px 0;font-size:13px}.mt-kv>span:first-child{color:var(--t-ink2);width:78px;flex-shrink:0}.mt-kv code{font-family:ui-monospace,SFMono-Regular,Consolas,Menlo,monospace;font-size:12px;word-break:break-all;color:var(--t-ink2)}.mt-actions-row{display:flex;gap:8px;flex-wrap:wrap;margin-top:4px}.mt-details{margin-top:10px;font-size:13px;color:var(--t-ink2)}.mt-details summary{cursor:pointer;color:var(--t-ink2);font-size:12.5px;padding:4px 0}.mt-details .mt-kv{padding:4px 0}.mt-footer{margin-top:16px;text-align:center;color:var(--t-ink3);font-size:12px}.mt-modal-back{position:fixed;inset:0;background:rgba(8,12,20,.45);display:flex;align-items:center;justify-content:center;z-index:2147483000;padding:20px}.mt-modal{width:min(400px,92vw);background:var(--t-surface);color:var(--t-ink);border:1px solid var(--t-border);border-radius:16px;padding:20px;box-shadow:0 20px 60px rgba(0,0,0,.3)}.mt-modal h3{margin:0 0 6px;font-size:16px}.mt-modal p{margin:0 0 16px;color:var(--t-ink2);font-size:13px}.mt-modal-actions{display:flex;justify-content:flex-end;gap:8px}.mt-spinner{width:14px;height:14px;border:2px solid currentColor;border-right-color:transparent;border-radius:50%;display:inline-block;animation:mt-spin .8s linear infinite;flex-shrink:0}@keyframes mt-spin{to{transform:rotate(360deg)}}@media (prefers-reduced-motion:reduce){.mt-root *,.mt-root *::before,.mt-root *::after{animation:none!important;transition:none!important}.mt-spinner{animation:none!important}}@media(max-width:640px){.mt-wrap{padding:18px 16px 36px}.mt-bar{flex-wrap:wrap;margin-bottom:20px}.mt-bar-right{width:100%;margin-left:0;justify-content:flex-start}.mt-center h2{font-size:25px}.mt-hero{flex-direction:column;align-items:stretch;padding:18px}.mt-hero .mt-actions{margin-left:0}.mt-stats{grid-template-columns:1fr 1fr}.mt-stat b{font-size:20px}}`
const Icon=({name,size=16})=>{const paths={tower:['M12 2.2 19 7.4v2.3h-1.6v9.8H6.6V9.7H5V7.4L12 2.2Z','M10 12.8h4v2.2h-4Z'],plus:['M12 5v14','M5 12h14'],arrow:['M7 17 17 7','M9 7h8v8'],}
return h('svg',{width:size,height:size,viewBox:'0 0 24 24',fill:name==='tower'?'currentColor':'none',stroke:name==='tower'?'none':'currentColor',strokeWidth:2,strokeLinecap:'round',strokeLinejoin:'round','aria-hidden':'true'},(paths[name]||[]).map((d,i)=>h('path',{key:i,d})))
}
function relativeTime(iso){if(!iso) return ''
const ms=Date.now()-Date.parse(iso)
if(!Number.isFinite(ms)) return ''
if(ms<60000) return '刚刚'
if(ms<3600000) return `${Math.floor(ms / 60000)} 分钟前`
if(ms<86400000) return `${Math.floor(ms / 3600000)} 小时前`
return `${Math.floor(ms / 86400000)} 天前`
}
function truncate(value,max=90){const text=String(value||'')
return text.length>max?text.slice(0,max-1)+'…':text
}
const STOP={}
let modalSeq=0
const ACTIVE_TASK_STATES=['ready','building','verifying','merge_queued','releasing']
const FINDING_STATE={open:['待处理','warn'],tasked:['处理中','warn'],blocked:['已回退/受阻','warn'],resolved:['已解决','ok'],}
function syncSkipReason(reason){const r=String(reason||'')
if(r==='dirty'||r.startsWith('dirty:')||r.startsWith('working-tree-dirty')) return '工作区有未提交改动'
if(r==='branch-mismatch'||r.startsWith('branch-mismatch')) return '工作区分支已切换'
if(r==='not-fast-forward') return '工作区无法快进'
return '未自动同步'
}
function latestSyncEvent(events){let best=null
let bestKey=NaN
for(const event of events||[]){if(!event||(event.type!=='workspace/synced'&&event.type!=='workspace/sync_skipped')) continue
const rawId=event.id
const numId=rawId===null||rawId===undefined||rawId===''?NaN:Number(rawId)
const at=Date.parse(event.createdAt)
const key=Number.isFinite(numId)?numId:(Number.isFinite(at)?at:NaN)
if(!best){best=event;bestKey=key;continue}
if(Number.isFinite(key)&&Number.isFinite(bestKey)&&key>bestKey){best=event;bestKey=key}
}
return best
}
function transportText(raw,code){const sig=String(raw||'')+' '+String(code||'')
if(/timeout|timed out|ETIMEDOUT|AbortError|超时/i.test(sig)) return '请求超时，请重试'
if(/HTTP\s*401\b|\b401\b|unauthori[sz]ed|登录.*过期/i.test(sig)) return '登录已过期，请刷新页面后重试'
if(/HTTP\s*403\b|\b403\b|forbidden/i.test(sig)) return '没有权限，请检查账号权限'
if(/HTTP\s*5\d\d\b/i.test(sig)) return '任务塔暂时不可用，请稍后重试'
if(/transport failure|failed to fetch|network\s*error|networkerror|fetch failed|ECONNREFUSED|ENOTFOUND|socket hang up|ERR_NETWORK/i.test(sig)) return '无法连接任务塔，请检查连接后重试'
return ''
}
function Pill({tone,children}){return h('span',{className:'mt-pill '+(tone||'')},children)
}
function missionPill(mission,runtime){if(runtime?.externalStop) return{tone:'err',text:'外部急停'}
if(!mission) return{tone:'',text:'准备就绪'}
if(mission.status==='running') return{tone:'ok',text:'自动运行中'}
if(mission.status==='resting') return{tone:'',text:'自动待命'}
if(mission.status==='paused') return{tone:'warn',text:'已暂停'}
if(mission.status==='stopped') return{tone:'',text:'已停止'}
if(mission.status==='needs_setup') return{tone:'warn',text:'待准备'}
return{tone:'',text:'草稿'}
}
const TASK_STATE={ready:['排队中',''],building:['实现中','warn'],verifying:['验证中','warn'],merge_queued:['合并中','warn'],releasing:['发布中','warn'],observing:['观察中','warn'],closed:['已完成','ok'],blocked:['需关注','warn'],parked:['等待授权','warn'],failed:['失败','err'],}
function friendlyEvent(event,tasks,isInternal=false){const d=event.data||{}
const task=(tasks||[]).find(item=>item&&item.id===d.taskId)
const title=d.title||task?.title||''
const taskName=truncate(title||'一项任务',50)
const rollbackText=observed=>{const has=Object.prototype.hasOwnProperty.call(d,'restoredReleaseId')
if(!has) return observed?'发现体验回退，已自动回滚':'已自动回滚到上一版'
return d.restoredReleaseId?'已自动回滚到上一版':'已撤下问题版本，暂无可用体验页'
}
switch(event.type){case 'mission/launched':return '任务塔开始工作'
case 'mission/resting':return isInternal?'暂时没有新任务，任务塔在休息':'暂时没有新任务，任务塔在休息，等待新反馈'
case 'mission/resumed':return '发现新工作，继续自动运行'
case 'task/created':return `新任务：${truncate(title, 70)}`
case 'task/attempt_started':return '开始动手实现'
case 'change/created':return '代码写好了，开始独立验证'
case 'task/verified':return '独立验证通过'
case 'change/opened':return '已提交交付'
case 'change/merged':return '变更已自动合并'
case 'release/deployed':return `新版本已发布${d.version ? ' ' + d.version : ''}`
case 'task/observing':return '正在观察真实使用效果'
case 'release/observed':return d.verdict==='rolled_back'?rollbackText(true):'效果验证通过'
case 'release/rolled_back':return rollbackText(false)
case 'task/closed':return d.outcome==='rolled_back'?'已回滚并记录经验':d.outcome==='delivered_internal'?'项目优化已完成':'一项改进已完成'
case 'workspace/synced':return '改动已同步回你的工作区'
case 'workspace/sync_skipped':return `改动已合并，未同步到工作区：${syncSkipReason(d.reason)}`
case 'repo/inspected':return null
case 'finding/created':return `从体验中发现：${truncate(title, 60)}`
case 'experiment/created':return '开始尝试一项新改进'
case 'experiment/decided':return `实验结果：${d.outcome === 'adopted' ? '有效，已保留' : '效果不理想，已回退'}`
case 'task/retry':return '自动重试一次'
case 'task/aborted':return '已暂停当前尝试'
case 'task/blocked':return `一项任务需要关注：${taskName}`
case 'task/parked':return `任务等待授权：${taskName}`
case 'task/unparked':return `任务恢复排队：${taskName}`
case 'task/verification_failed':return `独立验证未通过：${taskName}`
case 'merge/unknown':return `合并结果待确认：${taskName}`
case 'merge/failed':return `合并失败，需要处理：${taskName}`
case 'release/failed':return `发布体验失败，需要处理：${taskName}`
case 'autonomy/ramped':return '系统表现稳定，自动扩大自主范围'
case 'autonomy/downgraded':return '检测到回退，自动收紧自主范围'
case 'budget/exceeded':return '今日预算用完，自动暂停'
case 'budget/resumed':return '预算已恢复，继续自动运行'
case 'emergency/pause':return '已暂停自动运行'
case 'emergency/resume':return '已恢复自动运行'
case 'emergency/stop':return '已停止自动运行'
default:return null
}
}
function CharterForm({api,onCreated,onCancel,hero,workspaces=[],initialProject=''}){const[intent,setIntent]=useState('')
const[repoPath,setRepoPath]=useState(initialProject)
const[busy,setBusy]=useState('')
const[error,setError]=useState('')
const textareaRef=useRef(null)
useEffect(()=>{if(hero&&textareaRef.current){const timer=setTimeout(()=>{try{textareaRef.current.focus()}catch{}},120)
return()=>clearTimeout(timer)
}
},[hero])
const start=async event=>{if(event) event.preventDefault()
if(!intent.trim()||busy) return
setBusy('start');setError('')
const input={intent:intent.trim()}
if(repoPath.trim()) input.repoPath=repoPath.trim()
try{const res=await api.call('createMission',{input,launch:true})
if(!res.ok){setError(res.message||'没能创建，请再试一次');return}
const mission=res.value&&res.value.mission
if(!mission){setError('没有收到立项结果，请重试');return}
onCreated(mission)
}catch(e){setError('没能创建，请再试一次')
}finally{setBusy('')
}
}
const demo=async()=>{if(busy) return
setBusy('demo');setError('')
try{const res=await api.call('createDemo',{})
if(!res.ok){setError(res.message||'演示创建失败，请重试');return}
const mission=res.value&&res.value.mission
if(!mission){setError('演示创建失败，请重试');return}
onCreated(mission)
}catch(e){setError('演示创建失败，请重试')
}finally{setBusy('')
}
}
const busyNow=!!busy
return h('form',{className:'mt-form',onSubmit:start},hero?null:h('div',{className:'mt-card-head',style:{marginBottom:'10px',display:'flex',alignItems:'center'}},h('h3',{style:{margin:0,fontSize:'16px'}},'新立项'),onCancel?h('button',{type:'button',className:'mt-btn mt-btn-ghost mt-btn-sm',style:{marginLeft:'auto'},onClick:onCancel,disabled:busyNow},'取消'):null),h('textarea',{ref:textareaRef,className:'mt-textarea',value:intent,disabled:busyNow,placeholder:'一句话说说你想做什么，例如：完善这个项目的说明文档，或做一个记录每日专注事项的小工具','aria-label':'想做什么',onChange:e=>setIntent(e.target.value),onKeyDown:e=>{if((e.ctrlKey||e.metaKey)&&e.key==='Enter') start(e)},}),workspaces.length?h('div',{className:'mt-chips',role:'group','aria-label':'DSH 工作区'},h('span',{className:'mt-chips-label'},'已有项目'),workspaces.map(workspace=>{const missing=workspace.exists===false
const active=repoPath.trim()===workspace.path
return h('button',{key:workspace.id,type:'button',disabled:busyNow||missing,title:missing?`路径不存在：${workspace.path}`:workspace.path,className:'mt-chip'+(active?' active':''),'aria-pressed':active,onClick:()=>{if(!missing) setRepoPath(active?'':workspace.path)},},workspace.title||workspace.path,missing?h('span',{className:'mt-chip-tag'},'路径不存在')
:workspace.github?h('span',{className:'mt-chip-tag'},'GitHub')
:workspace.hasIndexHtml?h('span',{className:'mt-chip-tag'},'可预览'):null)
})):null,h('input',{className:'mt-input mt-subinput',value:repoPath,disabled:busyNow,spellCheck:false,placeholder:'也可粘贴 GitHub 仓库链接或本地路径（留空新建项目）','aria-label':'已有项目路径或 GitHub 链接（可选）',onChange:e=>setRepoPath(e.target.value),}),h('div',{className:'mt-form-actions'},h('button',{type:'submit',className:'mt-btn mt-btn-primary mt-btn-lg',disabled:busyNow||!intent.trim()},busy==='start'?h('span',{className:'mt-spinner','aria-hidden':'true'}):null,busy==='start'?'正在开始…':'开始'),h('button',{type:'button',className:'mt-btn mt-btn-lg',disabled:busyNow,onClick:demo},busy==='demo'?h('span',{className:'mt-spinner','aria-hidden':'true'}):null,busy==='demo'?'正在准备示例…':'先看示例')),error?h('p',{className:'mt-error',role:'alert'},error):null,hero?h('p',{className:'mt-form-hint'},'已有项目会自动识别、验证并同步；新项目会自动实现并发布体验。'):null)
}
function Modal({title,text,confirmLabel,onConfirm,onCancel,busy}){const ref=useRef(null)
const descRef=useRef('')
if(!descRef.current) descRef.current='mt-modal-desc-'+(++modalSeq)
const liveRef=useRef({})
liveRef.current={busy,onCancel}
useEffect(()=>{const previous=typeof document!=='undefined'?document.activeElement:null
const node=ref.current
try{const first=node&&node.querySelector('button:not([disabled])')
if(first) first.focus()
else if(node) node.focus()
}catch{}
const onKey=e=>{const state=liveRef.current
if(e.key==='Escape'){if(!state.busy){e.preventDefault();state.onCancel()}
return
}
if(e.key!=='Tab'||!node) return
const items=Array.from(node.querySelectorAll('button:not([disabled]),[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])'))
if(!items.length){e.preventDefault();return}
const idx=items.indexOf(document.activeElement)
if(e.shiftKey){if(idx<=0){e.preventDefault();items[items.length-1].focus()}
}else if(idx===-1||idx===items.length-1){e.preventDefault();items[0].focus()
}
}
window.addEventListener('keydown',onKey)
return()=>{window.removeEventListener('keydown',onKey)
try{if(previous&&typeof previous.focus==='function') previous.focus()}catch{}
}
},[])
return h('div',{className:'mt-modal-back',onClick:e=>{if(e.target===e.currentTarget&&!busy) onCancel()}},h('div',{ref,className:'mt-modal',role:'alertdialog','aria-modal':'true','aria-label':title,'aria-describedby':descRef.current,tabIndex:-1},h('h3',null,title),h('p',{id:descRef.current},text),h('div',{className:'mt-modal-actions'},h('button',{type:'button',className:'mt-btn',onClick:onCancel,disabled:busy},'取消'),h('button',{type:'button',className:'mt-btn mt-btn-primary',onClick:onConfirm,disabled:busy},busy?'处理中…':(confirmLabel||'确定')))))
}
function MissionView({snap,onAction,onLaunch,onNew,busyAction,actionError}){const mission=snap.mission||{}
const runtime=snap.runtime||{}
const tasks=snap.tasks||[]
const findings=snap.findings||[]
const events=snap.events||[]
const signals=snap.signalsSummary||{}
const[tab,setTab]=useState('progress')
const[confirm,setConfirm]=useState(false)
const[busyLocal,setBusyLocal]=useState('')
const[error,setError]=useState('')
const tabRefs=useRef({})
const busyAll=!!busyLocal||!!busyAction
const runAction=async action=>{if(busyAll) return
setBusyLocal(action);setError('')
try{const result=await onAction(action)
if(result&&result.ok===false&&!result.silent) setError(result.message||'操作失败，请重试')
}catch(e){setError('操作失败，请重试')
}finally{setBusyLocal('');setConfirm(false)
}
}
const runLaunch=async()=>{if(busyAll||typeof onLaunch!=='function') return
setBusyLocal('launch');setError('')
try{const result=await onLaunch(mission.id)
if(result&&result.ok===false&&!result.silent) setError(result.message||'重新检查失败，请重试')
}catch(e){setError('重新检查失败，请重试')
}finally{setBusyLocal('')
}
}
const status=mission.status||''
const alive=status==='running'||status==='resting'
const isInternal=mission.experience?.type==='internal'||mission.experience?.type==='none'
const syncEvent=latestSyncEvent(events)
const syncSkipped=!!syncEvent&&(syncEvent.type==='workspace/sync_skipped'||syncEvent.data?.synced===false)
const skipReason=syncSkipped?syncSkipReason(syncEvent.data?.reason):''
const hasActiveTask=tasks.some(task=>ACTIVE_TASK_STATES.includes(task.state))
const hasAttention=tasks.some(task=>task.state==='blocked'||task.state==='failed')
const adopted=mission.metrics?.validatedImprovements??0
const completedCount=mission.metrics?.closed??tasks.filter(task=>task.state==='closed').length
const improvements=isInternal?completedCount:adopted
const resolvedCount=mission.metrics?.resolvedFindings??findings.filter(finding=>finding.status==='resolved').length
const rawUrl=typeof snap.config?.experienceUrl==='string'?snap.config.experienceUrl.trim():''
const urlOk=/^https?:\/\//i.test(rawUrl)
const releases=snap.releases||[]
const hasRelease=releases.some(release=>release&&(release.status==='active'||release.status==='observing'))
const canExperience=urlOk&&hasRelease
const canContinue=status==='resting'&&!hasActiveTask
const canPause=status==='running'||status==='resting'
const canResume=status==='paused'||status==='stopped'
const canStop=status==='running'||status==='resting'||status==='paused'
const tabs=isInternal?[['progress','进展'],['settings','设置']]:[['progress','进展'],['feedback','反馈'],['settings','设置']]
const activeTab=tabs.some(([id])=>id===tab)?tab:'progress'
const horizon=Number(mission.metrics?.autonomyHorizonDays||0)
const hours=horizon*24
const horizonText=horizon>=1?`${horizon.toFixed(horizon >= 10 ? 0 : 1)} 天`:hours>=1?`${Math.floor(hours)} 小时`:'刚刚开始'
const routine=mission.metrics?.routineHumanActions||0
const banners=[]
if(runtime.externalStop) banners.push({tone:'err',text:'外部急停生效中，解除后才会继续自动运行。'})
if(status==='needs_setup'){const failed=(mission.preflight?.checks||[]).filter(check=>check&&check.status==='fail')
banners.push({tone:'warn',text:failed.length
?'准备项未通过：'+failed.map(check=>`${check.label || check.id || '检查项'}：${truncate(check.detail || '未通过', 120)}`).join('；')
:'还差一点环境准备，请检查后重新启动。',})
}
if(syncSkipped) banners.push({tone:'warn',text:`改动已合并，未同步到工作区：${skipReason}。`})
if(status==='paused'){const reason=mission.pausedReason==='budget'?'今日预算用完，已自动暂停。':mission.pausedReason==='failures'?'连续失败，已自动暂停。':'已暂停自动运行。'
banners.push({tone:'warn',text:reason})
}
if(status==='stopped') banners.push({tone:'info',text:'已停止。点“继续自动运行”可恢复。'})
if(runtime.workerAvailable===false) banners.push({tone:'warn',text:'自动 Worker 暂时不可用，任务塔会继续等待。'})
if(runtime.experienceError) banners.push({tone:'warn',text:'体验页面暂时打不开，稍后会自动恢复。'})
const activity=[]
for(const event of events){const text=friendlyEvent(event,tasks,isInternal)
if(!text) continue
activity.push({key:event.id??('ev-'+activity.length),text,time:relativeTime(event.createdAt)})
if(activity.length>=6) break
}
const visibleTasks=tasks.slice(0,8)
const visibleFindings=findings.filter(finding=>['open','tasked','blocked'].includes(finding.status)).slice(0,6)
const totalFeedback=(signals.positiveFeedback||0)+(signals.negativeFeedback||0)
const showError=actionError||error
const idleDone=!hasActiveTask&&completedCount>0
const heroTitle=isInternal
?status==='needs_setup'?'待准备'
:status==='draft'?'未开始'
:status==='paused'?'已暂停自动运行'
:status==='stopped'?'已停止自动运行'
:hasAttention?'有任务需要处理'
:hasActiveTask?'正在自动优化'
:idleDone?(syncSkipped?'已合并，未同步到工作区':'已同步更新')
:alive?'已接入，准备优化':'优化完成'
:canExperience?'现在就可以用'
:status==='paused'?'已暂停自动运行'
:status==='stopped'?'已停止自动运行'
:'正在准备体验'
const heroSub=status==='needs_setup'
?'先处理未通过的准备项，再重新检查并启动。'
:isInternal
?(syncSkipped?`改动已合并，未同步到工作区：${skipReason}。`:mission.repo?.provider==='github'?'改动会通过真实测试验证，并自动提交 PR、检查与合并。':'改动会通过现有项目测试验证，并自动同步到你的工作区。')
:canExperience?'你在使用中的感受，会自动变成下一轮改进。'
:alive?'任务塔正在自动完成并发布，马上就好。'
:status==='paused'||status==='stopped'?'自动运行已暂停，可在设置中继续。':'体验页发布后会出现在这里。'
const launchButton=h('button',{type:'button',className:'mt-btn mt-btn-primary mt-btn-lg',disabled:busyAll,onClick:runLaunch},busyLocal==='launch'?h('span',{className:'mt-spinner','aria-hidden':'true'}):null,busyLocal==='launch'?'正在检查…':'重新检查并启动')
const continueSeed=mission.repo?.provider==='github'?(mission.repo?.slug?`https://github.com/${mission.repo.slug}`:''):(mission.repo?.path||'')
const showHeroLaunch=status==='needs_setup'&&activeTab!=='settings'
const heroActions=isInternal
?h('div',{className:'mt-actions'},showHeroLaunch?launchButton
:h('button',{type:'button',className:'mt-btn mt-btn-primary mt-btn-lg',disabled:busyAll||!canContinue,title:'基于同一项目发起下一轮立项',onClick:()=>{if(!busyAll&&canContinue&&typeof onNew==='function') onNew(continueSeed)},},'继续优化'))
:h('div',{className:'mt-actions'},showHeroLaunch?launchButton
:canExperience?h('a',{className:'mt-btn mt-btn-primary mt-btn-lg',href:rawUrl,target:'_blank',rel:'noreferrer'},'打开体验',h(Icon,{name:'arrow',size:15}))
:!urlOk?h('span',{className:'mt-muted'},'体验地址未配置为浏览器可达地址')
:h('span',{className:'mt-muted'},releases.length>0&&releases.every(release=>['rolled_back','failed'].includes(release.status))?'暂无可用体验页':'体验页准备中…'))
const handleTabKey=(fromId,e)=>{const index=tabs.findIndex(([id])=>id===fromId)
if(index<0) return
let nextId=null
if(e.key==='ArrowRight') nextId=tabs[(index+1)%tabs.length][0]
else if(e.key==='ArrowLeft') nextId=tabs[(index-1+tabs.length)%tabs.length][0]
else if(e.key==='Home') nextId=tabs[0][0]
else if(e.key==='End') nextId=tabs[tabs.length-1][0]
if(!nextId) return
e.preventDefault()
setTab(nextId)
const node=tabRefs.current[nextId]
if(node&&typeof node.focus==='function'){try{node.focus()}catch{}}
}
return h(React.Fragment,null,banners.map((b,i)=>h('div',{key:i,className:'mt-banner '+b.tone,role:'status'},b.text)),showError?h('div',{className:'mt-banner err',role:'alert'},showError):null,h('section',{className:'mt-hero'},h('div',{style:{minWidth:0}},h('div',{className:'mt-eyebrow'},(isInternal?'项目优化':'体验入口')+(mission.name?' · '+truncate(mission.name,24):'')),h('h2',null,heroTitle),h('p',null,heroSub)),heroActions),h('div',{className:'mt-stats'},h('div',{className:'mt-stat'},h('b',null,improvements),h('span',null,isInternal?'已完成优化':'已自主改进')),h('div',{className:'mt-stat'},h('b',null,horizonText),h('span',null,'持续自动运行')),h('div',{className:'mt-stat'},h('b',null,routine),h('span',null,'需要你操作'))),h('div',{className:'mt-tabs',role:'tablist'},tabs.map(([id,label])=>h('button',{key:id,id:'mt-tab-'+id,ref:node=>{tabRefs.current[id]=node},type:'button',role:'tab','aria-selected':activeTab===id,'aria-controls':'mt-panel-'+id,tabIndex:activeTab===id?0:-1,className:'mt-tab'+(activeTab===id?' active':''),onClick:()=>setTab(id),onKeyDown:e=>handleTabKey(id,e),},label))),h('div',{role:'tabpanel',id:'mt-panel-'+activeTab,'aria-labelledby':'mt-tab-'+activeTab},activeTab==='progress'?h(React.Fragment,null,h('div',{className:'mt-card'},h('h3',null,'任务'),visibleTasks.length===0?h('p',{className:'mt-empty'},'任务塔正在准备第一项工作…')
:visibleTasks.map(task=>{let label=TASK_STATE[task.state]?.[0]||task.state
let tone=TASK_STATE[task.state]?.[1]||''
if(task.state==='closed'&&task.outcome==='rolled_back'){label='已回退';tone='warn'}
const delivered=task.outcome==='delivered_internal'
?(isInternal?(syncSkipped?`已合并，未同步到工作区（${skipReason}）`:'已同步到项目'):'已完成')
:null
return h('div',{key:task.id,className:'mt-task'},h('div',{className:'mt-task-main'},h('div',{className:'mt-task-title'},task.title),task.outcome==='adopted'?h('div',{className:'mt-task-sub'},'已采纳')
:task.outcome==='rolled_back'?h('div',{className:'mt-task-sub'},'已回滚')
:delivered?h('div',{className:'mt-task-sub'},delivered):null),h(Pill,{tone},label))
})),h('div',{className:'mt-card'},h('h3',null,'最近动态'),activity.length===0?h('p',{className:'mt-empty'},'刚刚开始，马上会有进展。')
:activity.map(item=>h('div',{key:item.key,className:'mt-event'},h('span',null,item.text),h('span',{className:'mt-event-time'},item.time)))))
:null,!isInternal&&activeTab==='feedback'?h(React.Fragment,null,h('div',{className:'mt-card'},h('h3',null,'真实使用'),h('div',{className:'mt-stats',style:{marginBottom:0}},h('div',{className:'mt-stat',style:{border:0,padding:'4px 0',background:'transparent'}},h('b',null,signals.positiveFeedback||0),h('span',null,'顺手')),h('div',{className:'mt-stat',style:{border:0,padding:'4px 0',background:'transparent'}},h('b',null,signals.negativeFeedback||0),h('span',null,'不顺手')),h('div',{className:'mt-stat',style:{border:0,padding:'4px 0',background:'transparent'}},h('b',null,resolvedCount),h('span',null,'已解决'))),totalFeedback===0?h('p',{className:'mt-empty',style:{paddingBottom:4,paddingTop:8}},'还没有反馈。去体验页面用一用吧。'):null),h('div',{className:'mt-card'},h('h3',null,'正在关注'),visibleFindings.length===0?h('p',{className:'mt-empty'},'目前没有需要处理的问题。')
:visibleFindings.map(finding=>{const state=FINDING_STATE[finding.status]||[finding.status||'待处理','warn']
return h('div',{key:finding.id,className:'mt-finding'},h('span',{className:'mt-finding-title'},finding.title),h(Pill,{tone:state[1]},state[0]))
})))
:null,activeTab==='settings'?h(React.Fragment,null,h('div',{className:'mt-card'},h('h3',null,'自动运行'),h('div',{className:'mt-actions-row'},status==='needs_setup'?launchButton
:canPause?h('button',{type:'button',className:'mt-btn',disabled:busyAll,onClick:()=>runAction('pause')},busyLocal==='pause'?h('span',{className:'mt-spinner','aria-hidden':'true'}):null,busyLocal==='pause'?'暂停中…':'暂停')
:canResume?h('button',{type:'button',className:'mt-btn mt-btn-primary',disabled:busyAll,onClick:()=>runAction('resume')},busyLocal==='resume'?h('span',{className:'mt-spinner','aria-hidden':'true'}):null,busyLocal==='resume'?'恢复中…':'继续自动运行')
:null,canStop?h('button',{type:'button',className:'mt-btn mt-btn-danger',disabled:busyAll,onClick:()=>setConfirm(true)},'停止'):null)),h('div',{className:'mt-card'},h('h3',null,'项目'),h('div',{className:'mt-kv'},h('span',null,'文件夹'),h('code',null,mission.repo?.path||mission.repo?.slug||'—')),h('div',{className:'mt-kv'},h('span',null,'初心'),h('span',null,mission.intent)),h('details',{className:'mt-details'},h('summary',null,'高级信息'),h('div',{className:'mt-kv'},h('span',null,'每日额度'),h('span',null,`${mission.budgets?.dailyTokens || 0} tokens · ${mission.budgets?.dailyCiMinutes || 0} CI 分钟`)),h('div',{className:'mt-kv'},h('span',null,'自主范围'),h('span',null,`${mission.autonomy?.currentAllowance?.riskTier || 'R1'} · 上限 ${mission.autonomy?.maxRiskTier || 'R1'}`)),h('div',{className:'mt-kv'},h('span',null,'今日已用'),h('span',null,`${snap.budget?.spentTokens || 0} tokens`)))))
:null),confirm?h(Modal,{title:'停止自动运行？',text:'停止后任务塔不会再自动改进项目，你可以随时再继续。',confirmLabel:'停止',busy:busyLocal==='stop',onCancel:()=>setConfirm(false),onConfirm:()=>runAction('stop'),}):null)
}
function App({api}){const[snap,setSnap]=useState(null)
const[loading,setLoading]=useState(true)
const[error,setError]=useState('')
const[missionId,setMissionId]=useState(null)
const[showNew,setShowNew]=useState(false)
const[newProject,setNewProject]=useState('')
const[actionBusy,setActionBusy]=useState(false)
const[actionError,setActionError]=useState('')
const reqSeq=useRef(0)
const abortRef=useRef(null)
const inflightRef=useRef(false)
const mountedRef=useRef(true)
const selectedRef=useRef(null)
const actionLockRef=useRef(false)
useEffect(()=>{mountedRef.current=true
return()=>{mountedRef.current=false
reqSeq.current+=1
if(abortRef.current){try{abortRef.current.abort()}catch{}}
abortRef.current=null
inflightRef.current=false
}
},[])
const load=useCallback(async(id=missionId)=>{const seq=++reqSeq.current
if(abortRef.current){try{abortRef.current.abort()}catch{}}
const ctrl=typeof AbortController==='function'?new AbortController():null
abortRef.current=ctrl
inflightRef.current=true
let res
try{res=await api.call('state',id?{missionId:id}:{},ctrl?{signal:ctrl.signal}:{})
}catch(e){res={ok:false,code:'transport',message:'无法连接任务塔，请稍后再试'}
}
if(seq!==reqSeq.current||!mountedRef.current) return res
inflightRef.current=false
abortRef.current=null
if(res&&res.code==='aborted') return res
if(res&&res.ok){const next=res.value||null
setSnap(next)
const resolvedId=next?(next.selectedMissionId||next.mission?.id||null):null
selectedRef.current=resolvedId
if(id&&resolvedId!==id) setMissionId(resolvedId)
setError('')
setLoading(false)
}else{const msg=(res&&res.message)||'无法连接任务塔，请稍后再试'
setError(msg)
setSnap(prev=>{if(id&&prev){const shown=prev.selectedMissionId||prev.mission?.id||''
if(shown!==id) return null
}
return prev
})
setLoading(false)
}
return res
},[api,missionId])
useEffect(()=>{let disposed=false
const tick=()=>{if(disposed||!mountedRef.current||actionLockRef.current) return
if(inflightRef.current) return
load()
}
tick()
const timer=setInterval(tick,4000)
return()=>{disposed=true;clearInterval(timer)}
},[load])
const onCreated=useCallback(mission=>{setShowNew(false);setNewProject('');setActionError('');setError('')
selectedRef.current=mission.id
setMissionId(mission.id)
setSnap(null);setLoading(true)
load(mission.id)
},[load])
const onSelect=useCallback(id=>{if(!id||id===selectedRef.current) return
selectedRef.current=id
reqSeq.current+=1
if(abortRef.current){try{abortRef.current.abort()}catch{}}
abortRef.current=null
inflightRef.current=false
setActionError('');setError('');setShowNew(false);setMissionId(id)
},[])
const onAction=useCallback(async action=>{const targetId=snap?.mission?.id
if(!targetId||selectedRef.current!==targetId||actionLockRef.current) return{ok:false,silent:true}
actionLockRef.current=true
setActionBusy(true);setActionError('')
reqSeq.current+=1
if(abortRef.current){try{abortRef.current.abort()}catch{}}
abortRef.current=null
inflightRef.current=false
try{const res=await api.call('emergency',{missionId:targetId,action})
if(selectedRef.current!==targetId) return res&&res.ok?{ok:true}:{ok:false,silent:true}
if(!res||!res.ok){const msg=(res&&res.message)||'操作失败，请重试'
setActionError(msg)
return{ok:false,message:msg}
}
if(res.value&&res.value.mission){setSnap(res.value)
selectedRef.current=res.value.selectedMissionId||res.value.mission?.id||targetId
}
return{ok:true}
}catch(e){const msg='操作失败，请重试'
if(selectedRef.current===targetId) setActionError(msg)
return selectedRef.current===targetId?{ok:false,message:msg}:{ok:false,silent:true}
}finally{actionLockRef.current=false
setActionBusy(false)
}
},[api,snap])
const onLaunch=useCallback(async targetId=>{if(!targetId||selectedRef.current!==targetId||actionLockRef.current) return{ok:false,silent:true}
actionLockRef.current=true
setActionBusy(true);setActionError('')
try{const res=await api.call('launchMission',{id:targetId})
if(selectedRef.current!==targetId) return{ok:false,silent:true}
if(!res||!res.ok){const msg=(res&&res.message)||'重新检查失败，请重试'
setActionError(msg)
return{ok:false,message:msg}
}
const value=res.value||{}
const ready=!(value.ready===false||value.mission?.status==='needs_setup')
await load(targetId)
if(selectedRef.current!==targetId) return ready?{ok:true}:{ok:false,silent:true}
if(!ready){const msg='还有准备项未通过，请查看原因'
setActionError(msg)
return{ok:false,message:msg}
}
return{ok:true}
}catch(e){const msg='重新检查失败，请重试'
if(selectedRef.current===targetId) setActionError(msg)
return selectedRef.current===targetId?{ok:false,message:msg}:{ok:false,silent:true}
}finally{actionLockRef.current=false
setActionBusy(false)
}
},[api,load])
if(loading&&!snap) return h('div',{className:'mt-root'},h('div',{className:'mt-wrap'},h('div',{className:'mt-center',role:'status'},h('span',{className:'mt-spinner','aria-hidden':'true',style:{width:22,height:22}}),h('p',{className:'lead',style:{margin:'12px 0 0'}},'正在加载…'))))
if(!snap) return h('div',{className:'mt-root'},h('div',{className:'mt-wrap'},h('div',{className:'mt-center'},h('h2',null,'暂时连不上'),h('p',{className:'lead'},error||'请稍后再试'),h('button',{type:'button',className:'mt-btn mt-btn-primary',onClick:()=>{setError('');setLoading(true);load()}},'重试'))))
const missions=snap.missions||[]
const mission=snap.mission||null
const runtime=snap.runtime||{}
const pill=missionPill(mission,runtime)
const hasMission=!!mission
const currentId=snap.selectedMissionId||mission?.id||''
const selectValue=missionId||snap.selectedMissionId||mission?.id||''
const switching=!!missionId&&!!snap&&(snap.selectedMissionId||mission?.id||'')!==missionId
const navBusy=actionBusy||switching
return h('div',{className:'mt-root'},h('div',{className:'mt-wrap'},h('header',{className:'mt-bar'},h('div',{className:'mt-mark'},h(Icon,{name:'tower',size:20})),h('h1',{className:'mt-brand'},'任务塔'),h('div',{className:'mt-bar-right'},missions.length>1?h('select',{className:'mt-select',value:selectValue,'aria-label':'切换项目',disabled:navBusy,onChange:e=>onSelect(e.target.value)},missions.map(m=>h('option',{key:m.id,value:m.id},m.name))):null,hasMission?h(Pill,{tone:pill.tone},h('span',{className:'mt-dot'}),pill.text):null,hasMission&&!showNew?h('button',{type:'button',className:'mt-btn mt-btn-ghost mt-btn-sm',disabled:navBusy,onClick:()=>{if(!navBusy){setActionError('');setNewProject('');setShowNew(true)}},},h(Icon,{name:'plus',size:14}),'新立项'):null)),error&&snap?h('div',{className:'mt-banner err',role:'alert'},error):null,!hasMission?h('div',{className:'mt-center'},h('h2',null,'想让任务塔帮你优化什么？'),h('p',{className:'lead'},'选择已有项目，或说一句话新建。'),h(CharterForm,{api,onCreated,hero:true,workspaces:snap.workspaces||[]}))
:showNew?h('div',{style:{maxWidth:'680px',margin:'0 auto'}},h(CharterForm,{api,onCreated,onCancel:()=>setShowNew(false),workspaces:snap.workspaces||[],initialProject:newProject}))
:h(MissionView,{key:currentId,snap,onAction,onLaunch,onNew:seed=>{setActionError('');setNewProject(seed||'');setShowNew(true)},busyAction:actionBusy||switching,actionError,}),h('div',{className:'mt-footer'},'立项交给任务塔 · 你只需体验或验收')))
}
function MissionTowerPage({api}){return h(App,{api})
}
function SidebarIcon(){return h('span',{style:{display:'inline-flex',alignItems:'center',justifyContent:'center'}},h(Icon,{name:'tower',size:16}))
}
return{inject:['slots','locale'],apply(ctx){let disposeLocale=()=>{}
try{const maybeDispose=ctx.locale.register(NS,{zh,en});if(typeof maybeDispose==='function') disposeLocale=maybeDispose}catch{}
const t=ctx.locale.bind(NS)
const call=async(action,payload,options)=>{const opts=typeof options==='number'?{timeoutMs:options}:(options||{})
const connection=(()=>{try{if(typeof ctx.get==='function'){const value=ctx.get('connection');if(value!==undefined) return value}}catch{}
try{return ctx.connection}catch{return undefined}
})()
const rpc=connection&&connection.rpc?connection.rpc:(()=>{try{return typeof ctx.get==='function'?ctx.get('rpc'):undefined}catch{return undefined}})()
if(!rpc||typeof rpc.call!=='function') return{ok:false,code:'unavailable',message:'无法连接任务塔'}
const extSignal=opts.signal
if(extSignal&&extSignal.aborted) return{ok:false,code:'aborted',message:''}
const timeoutMs=Number.isFinite(Number(opts.timeoutMs))&&Number(opts.timeoutMs)>0?Number(opts.timeoutMs):20000
const ctrl=typeof AbortController==='function'?new AbortController():null
const abort=()=>{if(ctrl){try{ctrl.abort()}catch{}}}
let timer=null
let timedOut=false
let cancelled=false
let onAbort=null
const stop=new Promise(resolve=>{const fire=()=>{abort();resolve(STOP)}
timer=setTimeout(()=>{timedOut=true;fire()},timeoutMs)
if(extSignal&&typeof extSignal.addEventListener==='function'){onAbort=()=>{cancelled=true;fire()}
extSignal.addEventListener('abort',onAbort,{once:true})
}
})
try{const invocation=Promise.resolve().then(()=>rpc.call('/api','missiontower/'+action,payload===undefined?{}:payload,ctrl?ctrl.signal:undefined))
const result=await Promise.race([invocation,stop])
if(result===STOP) return timedOut?{ok:false,code:'timeout',message:'请求超时，请重试'}:{ok:false,code:'aborted',message:''}
if(result&&result.ok===true) return{ok:true,value:result.value}
const err=result&&result.error?result.error:{}
const raw=typeof err.message==='string'?err.message:''
const friendly=transportText(raw,err.code)
if(friendly&&friendly!==raw){try{console.warn('[mission-tower] '+action+': '+raw)}catch{}}
return{ok:false,code:err.code?String(err.code):'error',message:friendly||raw}
}catch(e){if(timedOut) return{ok:false,code:'timeout',message:'请求超时，请重试'}
if(cancelled) return{ok:false,code:'aborted',message:''}
const raw=e&&e.message?String(e.message):String(e||'')
const friendly=transportText(raw,e&&e.name)
if(friendly){try{console.warn('[mission-tower] '+action+': '+raw)}catch{}}
return{ok:false,code:e&&e.code?String(e.code):'transport',message:friendly||raw||'连接任务塔失败，请稍后重试'}
}finally{if(timer) clearTimeout(timer)
if(extSignal&&onAbort&&typeof extSignal.removeEventListener==='function'){try{extSignal.removeEventListener('abort',onAbort)}catch{}
}
}
}
const api={call}
const label=()=>{try{return t('panel.label')}catch{return zh['panel.label']}}
ctx.effect(()=>{if(typeof document==='undefined') return()=>{}
const previous=document.getElementById(STYLE_ID);if(previous) previous.remove()
const style=document.createElement('style');style.id=STYLE_ID;style.textContent=CSS;document.head.appendChild(style)
return()=>{style.remove()}
},'dsh-mission-tower: styles')
ctx.effect(()=>()=>{try{disposeLocale()}catch{}},'dsh-mission-tower: locale')
ctx.effect(()=>ctx.slots.inject('main',()=>ctx.slots.register({name:'main',key:'dsh-mission-tower',locale:NS,inject:()=>({api})},MissionTowerPage)),'dsh-mission-tower: main panel')
ctx.effect(()=>ctx.slots.inject('sidebar.panellist',()=>ctx.slots.register({name:'sidebar.panellist',id:'dsh-mission-tower',order:25,locale:NS,label},SidebarIcon)),'dsh-mission-tower: sidebar entry')
},}
},})
