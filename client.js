/**
 * dsh-mission-tower — browser half (hand-authored, zero-build dynamic module).
 *
 * Registers the “任务塔 / Mission Tower” left-sidebar entry and root main panel.
 * The panel is a human mission-control surface, not an approval queue: humans
 * charter a mission, experience the product, and keep emergency controls only.
 * All Host calls go through connection.rpc.call('/api', 'missiontower/' + action).
 */
window.__ModuleLoader__.load({
  id: 'dsh-mission-tower',
  factory(require) {
    'use strict'
    const React = require('react')
    if (!React || typeof React.createElement !== 'function') {
      throw new Error('dsh-mission-tower: the browser module table did not provide react')
    }
    const h = React.createElement
    const { useCallback, useEffect, useMemo, useRef, useState } = React

    const NS = 'missiontower'
    const POLL_INTERVAL_MS = 4500
    const STYLE_ID = 'dsh-mission-tower-style'

    const zh = {
      'panel.title': '任务塔',
      'panel.label': '任务塔',
      'panel.subtitle': '人类只立项与体验 · 系统自主发现、交付、验证与发布',
      'panel.eyebrow': 'MISSION CONTROL',
      'header.refresh': '刷新',
      'header.refreshing': '刷新中…',
      'header.refreshTip': '重新读取任务塔状态；面板每 4.5 秒也会自动刷新。',
      'header.tick': '推进 tick',
      'header.ticking': '推进中…',
      'header.tickTip': '手动推进一次调度 tick：立即检查待办、体验信号与发布状态；不会绕过预算、授权或急停。',
      'header.lastTick': '最近调度：{time}',
      'header.tickCount': '第 {n} 次调度',
      'header.updatedAt': '状态读取于 {time}',
      'header.pollError': '自动刷新失败：{message}',
      'header.workerTip': 'Worker 状态：{detail}',
      'header.isolationTip': '适配器：{adapter} · 隔离：{isolation}',
      'header.missionSelect': '切换 Mission',
      'header.notLeader': '当前 Host 实例不是 leader，仅只读展示状态。',
      'status.running': '运行中',
      'status.resting': '静息',
      'status.idle': '静息',
      'status.paused': '已暂停',
      'status.stopped': '已停止',
      'status.externalStop': '外部急停',
      'status.draft': '待启动',
      'status.needsSetup': '预检未就绪',
      'worker.ready': 'Worker 就绪',
      'worker.notReady': 'Worker 未就绪',
      'worker.unknown': 'Worker 状态未知',
      'isolation.label': '隔离模式',
      'isolation.value': '隔离：{mode}',
      'isolation.sameUser': '同用户（软隔离）',
      'isolation.external': '外部信任域',
      'isolation.container': '容器',
      'isolation.vm': '虚拟机',
      'isolation.osAccount': '独立账户',
      'isolation.unknown': '未知',
      'isolation.sameUserTip': '同用户软隔离不等同于硬隔离信任域，只建议用于本地可丢弃的试点仓库。',
      'tab.overview': '总览',
      'tab.create': '立项',
      'tab.signals': '体验信号',
      'tab.tasks': '任务与证据',
      'tab.releases': '发布',
      'tab.aria': '任务塔视图',
      'common.retry': '重试',
      'common.cancel': '取消',
      'common.close': '关闭',
      'common.confirm': '确认',
      'common.copy': '复制',
      'common.copied': '已复制',
      'common.copyFailed': '复制失败，请手动选择文本复制。',
      'common.loading': '加载中…',
      'common.never': '从未',
      'common.unknown': '未知',
      'common.viewEvidence': '查看证据',
      'common.openExperience': '打开体验入口',
      'common.dismiss': '关闭提示',
      'common.notAvailable': '—',
      'load.loading': '正在读取任务塔状态…',
      'load.error': '无法加载任务塔状态：{message}',
      'load.retry': '重试加载',
      'error.unavailable': '无法连接任务塔 Host（RPC 服务不可用）。请确认插件 Host 已启用后重试。',
      'error.transport': '与任务塔 Host 通信失败：{message}',
      'error.withMessage': '操作失败：{message}',
      'error.unknown': '操作失败，请稍后重试。',
      'error.notFound': '未找到对应的记录，可能已被移除。',
      'error.missionNotFound': '找不到该 Mission，可能已被移除。',
      'error.missionStopped': '该 Mission 已停止，不能直接重新启动；请重新立项或由 Host 侧恢复授权。',
      'error.externalStop': '外部急停已生效，面板内操作被锁定。',
      'error.intentRequired': '请填写项目初心 / 意图。',
      'error.charterInvalid': '立项内容不完整，请检查后重试。',
      'error.repoInvalid': '仓库配置无效：本地仓库请填写绝对路径，GitHub 请填写 owner/repo。',
      'error.experienceInvalid': '体验入口路径不合法。',
      'error.riskTier': '风险等级必须是 R0、R1 或 R2；R3 不会进入自治任务。',
      'error.storeUnavailable': '任务塔账本暂不可用，请稍后重试。',
      'banner.refreshFailed': '刷新失败：{message}',
      'banner.tickDone': '已手动推进一次调度（累计第 {n} 次）。',
      'banner.tickWarn': '已推进调度，但最近一次调度报告了错误：{message}',
      'banner.preflightPass': '预检通过，可以立项并启动自治。',
      'banner.preflightWarn': '预检完成，但有需要关注或未通过的检查项。',
      'banner.created': '立项草稿已保存。查看预检结果后，点击“启动自治”。',
      'banner.launched': '已启动自治，系统将按章程与预算自主推进。',
      'banner.launchedNotReady': '预检仍有未通过项，暂未启动自治。请根据检查项处理后重试。',
      'banner.missionResumedByLaunch': '该 Mission 已重新启动。',
      'banner.demoDone': '已创建并启动本地静态演示立项。',
      'banner.demoNotReady': '演示立项已创建，但预检未完全通过，尚未启动。',
      'banner.pause': '已暂停自治：不再派发新工作，账本与现场保留。',
      'banner.resume': '已恢复自治：系统将继续自主推进。',
      'banner.stop': '已停止全部运行，状态已持久化，不会自动恢复。',
      'banner.actionDone': '操作已完成。',
      'banner.formInvalid': '请先修正表单中标出的字段。',
      'banner.evidenceMissing': '找不到该任务，可能已被移除。',
      'overview.noMission.title': '还没有立项',
      'overview.noMission.lead': '你只需要说清想做什么、为谁而做，然后像真实用户一样使用产品；选题、实现、验证、合并、发布与回滚交给任务塔。',
      'overview.noMission.step1Title': '立项',
      'overview.noMission.step1Text': '写下初心、目标用户、北极星指标与预算授权；预检一次说清边界。',
      'overview.noMission.step2Title': '体验',
      'overview.noMission.step2Text': '直接使用产品；顺手或不顺手都可以留一句，遥测、错误与性能自动汇成信号。',
      'overview.noMission.step3Title': '自治',
      'overview.noMission.step3Text': '系统从真实信号里发现问题，独立验证、自动合并、渐进发布并观察回滚。',
      'overview.noMission.cta': '开始立项',
      'overview.intent': '初心 / 意图',
      'overview.targetUsers': '目标用户',
      'overview.experience': '体验入口',
      'overview.experienceFallback': '由系统按立项意图准备首个可体验切片。',
      'overview.repo': '仓库',
      'overview.repoLocal': '本地仓库',
      'overview.repoGithub': 'GitHub 仓库',
      'overview.branch': '分支 {branch}',
      'overview.budgetSummary': '每日 {tokens} tokens · {ci} CI 分钟',
      'overview.autonomySummary': '授权上限 {tier} · 自动升档{ramp}',
      'overview.autonomyTitle': '自治授权',
      'overview.autoRampOn': '已开启',
      'overview.autoRampOff': '已关闭',
      'overview.currentAllowance': '当前允许 {tier} · 暴露 {exposure}%',
      'overview.northStar': '北极星指标',
      'overview.northStarDirectionUp': '增 · 越高越好',
      'overview.northStarDirectionDown': '减 · 越低越好',
      'overview.northStarUnit': '单位：{unit}',
      'overview.northStarNoData': '尚未定义北极星指标',
      'overview.northStarHint': '用真实使用是否变好来裁判成果；合并与发布数量不算改进。',
      'overview.metric.validatedImprovements': '经证实改进',
      'overview.metric.validatedHint': '经真实使用验证有效的 adopted / iterate；不把 PR 或发布数当成果。',
      'overview.metric.straightThroughRate': '直通自治率',
      'overview.metric.straightThroughHint': '从计划到验证全程无例行人工动作的常规工作占比。',
      'overview.metric.autonomyHorizon': '自治地平线',
      'overview.metric.autonomyHorizonHint': '连续自主运行天数；一旦有人工干预会重新起算。',
      'overview.metric.days': '{n} 天',
      'overview.metric.tokenBudget': '今日 token 预算',
      'overview.metric.tokenUsed': '已用 {spent} / {limit}',
      'overview.metric.tokenHint': '今日已用 / 每日上限；触顶后自动暂停派发。',
      'overview.metric.failedRollback': '失败 / 回滚',
      'overview.metric.failedBreakdown': '受阻或失败 {failed} · 已回滚 {rollbacks}',
      'overview.metric.routineHuman': '例行人工动作',
      'overview.metric.routineHumanHint': '运行期人工干预（含急停操作）；日常审批不应成为常态。',
      'overview.metric.noSamples': '尚无足够样本',
      'overview.metric.noData': '暂无数据',
      'overview.stage.title': '当前阶段',
      'overview.stage.waiting': '待启动：完成预检后启动自治，系统才会开始调度。',
      'overview.stage.needsSetup': '预检未就绪：请先处理未通过的检查项，再启动自治。',
      'overview.stage.resting': '静息：没有达到证据门槛的就绪工作，系统保持克制并等待新信号。',
      'overview.stage.paused': '已暂停：不派发新工作，保留现场，可随时恢复。',
      'overview.stage.pausedBudget': '预算暂停：今日额度已触顶，系统停止派发；额度恢复后自动继续。',
      'overview.stage.stopped': '已停止：调度已停止，不会自动恢复。',
      'overview.stage.externalStop': '外部急停：Host 之外的控制点已生效，面板不能自行解除。',
      'overview.stage.discovery': '发现：从真实体验信号中聚类摩擦、错误与机会。',
      'overview.stage.planning': '规划：把机会转成带证据的实验卡与可验证任务。',
      'overview.stage.building': '实现：隔离 Worker 正在受控工作树中构建变更。',
      'overview.stage.verifying': '验证：独立 Verifier 与门禁针对确切 head 校验。',
      'overview.stage.releasing': '发布：把已合并制品自动发布到体验面。',
      'overview.stage.observing': '观察：等待真实使用样本，按护栏自动保留或回滚。',
      'overview.stage.running': '自主推进中：系统正在按章程与体验信号推进下一步。',
      'overview.events': '最近事件',
      'overview.events.count': '{n} 条记录',
      'overview.events.empty': '还没有事件。系统推进、验证或观察后，会在这里留下可追溯的轨迹。',
      'overview.budget.title': '今日预算与熔断',
      'overview.budget.tokens': 'Token 用量',
      'overview.budget.ci': 'CI 分钟用量',
      'overview.budget.used': '{spent} / {limit}',
      'overview.budget.remaining': '剩余 {value}',
      'overview.budget.breaker': '熔断状态',
      'overview.budget.breakerClosed': '正常',
      'overview.budget.breakerOpen': '已熔断',
      'overview.budget.breakerWarn': '预警',
      'overview.budget.breakerHalfOpen': '半开恢复中',
      'overview.budget.breakerUnknown': '未知（{raw}）',
      'overview.budget.exceededTitle': '预算已触顶，系统已暂停派发',
      'overview.budget.exceededText': '今日用量已达到预算上限。请等待额度重置，或由 Host 侧调整部署预算；任务塔不会超额调度。',
      'overview.budget.warnTitle': '今日预算已使用 {percent}%',
      'overview.budget.warnText': '接近预算上限；触顶后系统会自动暂停新的派发。',
      'overview.budget.breakerAlertTitle': '预算熔断已触发：{state}',
      'overview.budget.breakerAlertText': '只读告警：在额度恢复或部署侧处理前，系统不会继续产生新的模型或 CI 消耗。',
      'overview.emergency.title': '急停与收回授权',
      'overview.emergency.desc': '只在方向走偏、出现异常或需要收回授权时使用；日常任务、合并与发布不需要你审批。',
      'overview.emergency.pause': '暂停自治',
      'overview.emergency.resume': '恢复自治',
      'overview.emergency.pausing': '暂停中…',
      'overview.emergency.resuming': '恢复中…',
      'overview.emergency.stop': '停止全部',
      'overview.emergency.stopping': '停止中…',
      'overview.emergency.pauseTip': '暂停后不再派发新工作，保留账本与现场，可随时恢复。',
      'overview.emergency.resumeTip': '恢复调度，系统将从现有状态继续推进。',
      'overview.emergency.stopTip': '停止全部 Mission 的调度与在途推进，状态持久化且不会自动恢复。',
      'overview.emergency.budgetPaused': '预算触顶自动暂停中；额度恢复后会自动继续，也可由 Host 侧调整预算。',
      'overview.emergency.stoppedNote': '已停止的 Mission 不能在此恢复，请重新立项或由 Host 侧恢复授权。',
      'overview.emergency.draftNote': '该立项尚未启动自治，请先在“立项”页查看预检并启动。',
      'overview.emergency.locked': '外部急停生效期间，面板内的急停控制不可修改。',
      'overview.emergency.foot': '人类只做两件事：立项与真实体验。任务、验证、合并、发布与回滚由系统在章程内自主闭环。',
      'overview.externalStop.title': '外部急停已生效',
      'overview.externalStop.text': 'Host 之外的急停控制点已触发，任务塔停止推进且面板内不能解除。请由外部 supervisor 或凭据撤销流程恢复后重启 Host。',
      'overview.workerUnavailable': 'Worker 当前不可用：{detail}。系统不会在 Worker 不可用时派发实现任务。',
      'overview.lastError': '最近调度错误：{message}',
      'overview.leaderOnly': '当前 Host 实例未持有 leader 租约，因此不会推进调度。',
      'overview.draft.title': '该立项尚未启动自治',
      'overview.draft.desc': '启动后系统才会按章程与预算开始调度；后续任务、PR 与发布不需要你审批。',
      'overview.draft.cta': '启动自治',
      'overview.footNote': '控制面只读展示证据与裁决；没有任务审批、PR 批准、人工合并或发版审批按钮。',
      'signals.title': '体验信号',
      'signals.subtitle': '真实使用、错误、反馈与性能共同决定下一步；模型模拟只用于提出假设，不能替代真实使用。',
      'signals.links.title': '体验入口与探针',
      'signals.links.experience': '体验入口',
      'signals.links.snippet': '探针脚本地址',
      'signals.links.ingest': '探针上报地址',
      'signals.links.latest': '最近信号',
      'signals.links.count': '已采集 {n} 条信号',
      'signals.links.privacy': '探针链接可能包含仅用于该 Mission 的写入令牌；这里只读展示，不写入本地存储，也不会写死任何令牌。请勿分享或公开。',
      'signals.links.none': '尚未生成体验入口或探针地址。启动自治且探针服务可用后，这里会出现体验入口、探针脚本与上报地址。',
      'signals.summary.title': '信号概览',
      'signals.summary.empty': '尚无信号摘要。发布到体验面并产生真实使用后，这里会出现总数、错误、反馈与性能统计。',
      'signals.total': '信号总数',
      'signals.error': '错误',
      'signals.negativeFeedback': '负面反馈',
      'signals.positiveFeedback': '正面反馈',
      'signals.feedback': '反馈',
      'signals.performance': '性能信号',
      'signals.p95': '95 分位交互时延',
      'signals.pageview': '页面访问',
      'signals.event': '交互事件',
      'signals.conversion': '转化',
      'signals.metric': '自定义指标',
      'signals.lastSignal': '最近信号：{time}',
      'signals.findings.title': '发现',
      'signals.findings.count': '{n} 项',
      'signals.findings.empty': '暂无发现。体验信号中出现错误、负面反馈或摩擦时，系统会自动聚合并保留证据。',
      'signals.findings.evidence': '证据 {n}',
      'signals.findings.created': '记录于 {time}',
      'signals.experiments.title': '实验与学习',
      'signals.experiments.count': '{n} 项',
      'signals.experiments.empty': '暂无实验。系统把值得验证的机会预注册为实验卡，到期必须裁决；只有经真实使用证实的改进才计入成果。',
      'signals.experiments.hypothesis': '假设',
      'signals.experiments.primaryMetric': '主指标：{metric}',
      'signals.experiments.status': '状态',
      'signals.experiments.outcome': '裁决',
      'signals.kind.error': '错误',
      'signals.kind.feedback': '反馈',
      'signals.kind.friction': '摩擦',
      'signals.kind.opportunity': '机会',
      'signals.kind.ux': '体验',
      'signals.kind.risk': '风险',
      'signals.kind.performance': '性能',
      'signals.kind.other': '其他',
      'signals.severity.critical': '严重',
      'signals.severity.high': '高',
      'signals.severity.medium': '中',
      'signals.severity.low': '低',
      'signals.severity.info': '提示',
      'signals.status.open': '待处理',
      'signals.status.tasked': '已转任务',
      'signals.status.resolved': '已解决',
      'signals.status.blocked': '受阻',
      'signals.status.triaged': '已分诊',
      'signals.status.investigating': '调查中',
      'signals.status.dismissed': '已忽略',
      'signals.status.closed': '已关闭',
      'signals.experiment.planned': '已规划',
      'signals.experiment.running': '进行中',
      'signals.experiment.decided': '已裁决',
      'signals.experiment.closed': '已结束',
      'signals.experiment.learned': '已学习',
      'signals.outcome.adopted': '已采纳',
      'signals.outcome.iterate': '继续迭代',
      'signals.outcome.rejected': '已放弃',
      'signals.outcome.rolled_back': '已回滚',
      'signals.outcome.inconclusive': '证据不足',
      'signals.outcome.pending': '待观察',
      'signals.outcome.delivered_internal': '内部交付',
      'tasks.title': '任务与证据',
      'tasks.subtitle': '人类不审批任务、PR 或合并；这里只读查看系统如何自主推进与验证。需要时可在顶部手动推进一次 tick。',
      'tasks.empty': '还没有任务',
      'tasks.emptyHint': '启动自治后，系统会把首个目标或真实体验信号转成任务，并在隔离工作区实现、独立验证、自动合并与发布。',
      'tasks.searchPlaceholder': '搜索任务标题、描述或错误…',
      'tasks.searchAria': '搜索任务',
      'tasks.clearSearch': '清除搜索',
      'tasks.noMatch': '没有符合条件的任务',
      'tasks.noMatchHint': '试试更换关键词或清除筛选。',
      'tasks.clearFilters': '清除筛选',
      'tasks.group.queued': '排队',
      'tasks.group.implementing': '实现中',
      'tasks.group.verifying': '验证中',
      'tasks.group.readyToRelease': '待发布',
      'tasks.group.done': '已完成',
      'tasks.group.attention': '需处理 / 其他',
      'tasks.group.empty': '暂无任务',
      'tasks.attempts': '尝试 {n} 次',
      'tasks.acceptanceCount': '验收 {n} 项',
      'tasks.priority': '优先级 {n}',
      'tasks.riskLabel': '风险 {tier}',
      'tasks.source': '来源：{source}',
      'tasks.lastError': '最近错误：{message}',
      'tasks.viewEvidence': '查看证据',
      'tasks.viewEvidenceAria': '查看任务“{title}”的证据',
      'tasks.pr': 'PR #{number}',
      'tasks.changes.title': '变更与 PR',
      'tasks.changes.count': '{n} 条',
      'tasks.changes.empty': '暂无变更记录。Worker 在隔离工作区完成实现后，控制面会记录改动文件、head 与 PR。',
      'tasks.changes.files': '{n} 个文件',
      'tasks.changes.noFiles': '未记录文件列表',
      'tasks.changes.task': '关联任务',
      'tasks.changes.unknownTask': '未知任务',
      'tasks.changes.prState': 'PR {state}',
      'tasks.changes.head': 'head {sha}',
      'tasks.changes.moreFiles': '另有 {n} 个文件',
      'tasks.changes.openPr': '打开 PR',
      'tasks.state.ready': '排队就绪',
      'tasks.state.queued': '排队中',
      'tasks.state.building': '实现中',
      'tasks.state.running': '运行中',
      'tasks.state.verifying': '验证中',
      'tasks.state.rejected': '验证未通过',
      'tasks.state.merge_queued': '待合并',
      'tasks.state.releasing': '发布中',
      'tasks.state.observing': '观察中',
      'tasks.state.closed': '已完成',
      'tasks.state.delivered_internal': '内部交付',
      'tasks.state.failed': '失败',
      'tasks.state.blocked': '受阻',
      'tasks.state.parked': '已停放',
      'tasks.state.cancelled': '已取消',
      'tasks.state.retry': '重试中',
      'tasks.changeState.committed': '已提交',
      'tasks.changeState.rejected': '验证未通过',
      'tasks.changeState.open': 'PR 开放中',
      'tasks.changeState.merged': '已合并',
      'tasks.changeState.released': '已发布',
      'tasks.source.bootstrap': '立项种子',
      'tasks.source.finding': '体验发现',
      'tasks.source.system': '系统自主',
      'tasks.evidence.title': '任务证据',
      'tasks.evidence.description': '任务说明',
      'tasks.evidence.descriptionEmpty': '未记录任务说明。',
      'tasks.evidence.acceptance': '验收标准',
      'tasks.evidence.acceptanceEmpty': '未记录验收标准。',
      'tasks.evidence.verifyCommand': '验证命令：{command}',
      'tasks.evidence.verifyFile': '文件存在：{path}',
      'tasks.evidence.verifyOther': '验证方式：{value}',
      'tasks.evidence.verifyNone': '文本验收项，无自动验证断言',
      'tasks.evidence.gates': 'Gate 与验证结果',
      'tasks.evidence.gatesEmpty': '尚未记录 Gate 结果；任务进入独立验证后会绑定确切 head 写入证据。',
      'tasks.evidence.changes': '关联变更',
      'tasks.evidence.changesEmpty': '暂无关联变更。',
      'tasks.evidence.events': '相关事件',
      'tasks.evidence.eventsEmpty': '暂无相关事件。',
      'tasks.evidence.lastError': '最近错误',
      'tasks.evidence.meta': '元信息',
      'tasks.evidence.source': '来源',
      'tasks.evidence.created': '创建于',
      'tasks.evidence.updated': '更新于',
      'tasks.evidence.attemptCount': '已尝试',
      'tasks.evidence.priority': '优先级',
      'tasks.evidence.risk': '风险等级',
      'tasks.evidence.state': '状态',
      'tasks.evidence.head': '绑定 head',
      'tasks.evidence.files': '变更文件',
      'tasks.evidence.diffStat': 'Diff 摘要',
      'tasks.evidence.noPatch': '控制面记录的是改动文件与 diff 摘要，不含完整补丁正文。',
      'tasks.evidence.taskPrefix': '任务',
      'tasks.evidence.closeAria': '关闭任务证据',
      'tasks.evidence.verdictOutcome': '裁决结果',
      'tasks.evidence.evidenceTime': '验证时间',
      'tasks.evidence.verifierVersion': '验证器版本',
      'tasks.evidence.evidenceHash': '证据哈希',
      'tasks.gate.passed': '通过',
      'tasks.gate.failed': '未通过',
      'tasks.gate.informational': '文本项',
      'tasks.gate.exitCode': '退出码 {code}',
      'tasks.gate.duration': '耗时 {ms} 毫秒',
      'tasks.additions': '+{n}',
      'tasks.deletions': '−{n}',
      'tasks.outcomePrefix': '裁决',
      'tasks.modal.taskId': 'ID：{id}',
      'releases.title': '发布与体验观察',
      'releases.listTitle': '发布记录',
      'releases.rolloutLabel': '放量比例',
      'releases.subtitle': '合并不等于改善；变更到达体验面、经过真实使用观察且护栏不退化，才会记为经证实改进。',
      'releases.empty': '还没有发布记录',
      'releases.emptyHint': '当变更通过独立验证并合入后，系统会自动把确切制品发布到体验面，经过观察窗后自动裁决，无需人工发版审批。',
      'releases.emptyCta': '查看任务与证据',
      'releases.experienceTitle': '体验入口',
      'releases.experienceLink': '打开体验入口',
      'releases.noExperienceUrl': '尚未提供体验入口地址。',
      'releases.rollout': '放量 {n}%',
      'releases.version': '版本',
      'releases.statusLabel': '状态',
      'releases.verdictLabel': '裁决',
      'releases.deployedAt': '发布时间：{time}',
      'releases.createdAt': '创建时间：{time}',
      'releases.observingUntil': '观察至 {time}',
      'releases.rollbackReason': '回滚原因：{reason}',
      'releases.endedAt': '结束于 {time}',
      'releases.events.title': '最近发布事件',
      'releases.events.count': '{n} 条记录',
      'releases.events.empty': '暂无发布事件。',
      'releases.status.created': '待发布',
      'releases.status.building': '构建中',
      'releases.status.ready': '已就绪',
      'releases.status.observing': '观察中',
      'releases.status.active': '已发布',
      'releases.status.published': '已发布',
      'releases.status.released': '已发布',
      'releases.status.deployed': '已发布',
      'releases.status.superseded': '已被替代',
      'releases.status.rolled_back': '已回滚',
      'releases.status.failed': '发布失败',
      'releases.status.cancelled': '已取消',
      'releases.badge.published': '已发布',
      'releases.badge.observing': '观察中',
      'releases.badge.rolledBack': '已回滚',
      'releases.badge.pending': '待发布',
      'releases.badge.superseded': '已被新版本替代',
      'releases.badge.failed': '发布失败',
      'releases.verdict.adopted': '已采纳',
      'releases.verdict.iterate': '继续迭代',
      'releases.verdict.rejected': '已放弃',
      'releases.verdict.rolled_back': '已回滚',
      'releases.verdict.inconclusive': '证据不足',
      'releases.verdict.pending': '待裁决',
      'releases.verdict.none': '待观察裁决',
      'releases.meta.version': '版本 {version}',
      'releases.meta.commit': 'commit {sha}',
      'releases.meta.artifact': '制品 {digest}',
      'gaps.title': '授权缺口（非阻塞）',
      'gaps.count': '{n} 项',
      'gaps.note': '这些事项超出当前授权范围，系统会把相关方向停放到旁路，其他工作继续运行。这不是日常审批，也不会阻塞整个任务；只在你想扩大授权时关注。',
      'gaps.code': '原因码：{code}',
      'gaps.created': '记录于 {time}',
      'form.title': '立一个新任务',
      'form.subtitle': '一次说清想做什么、为谁而做、怎样算好；其余交给系统在授权与预算内自主闭环。运行期不需要你审批任务、PR 或发布。',
      'form.section.mission': '使命与用户',
      'form.section.missionHint': '这是系统判断“该不该做、是否偏离方向”的章程依据。',
      'form.name': '项目名',
      'form.namePlaceholder': '例如：今日专注',
      'form.intent': '初心 / 意图',
      'form.intentPlaceholder': '想为用户带来什么改变？为什么值得做？',
      'form.targetUsers': '目标用户',
      'form.targetUsersPlaceholder': '例如：希望用一张轻量清单管理每日重点的个人使用者',
      'form.section.northStar': '北极星与体验入口',
      'form.section.northStarHint': '用北极星判断真实使用是否变好；说明人类会从哪里进入、完成什么核心旅程。',
      'form.northStarLabel': '北极星指标名',
      'form.northStarLabelPlaceholder': '例如：核心任务完成率',
      'form.northStarUnit': '单位',
      'form.northStarUnitPlaceholder': '例如：%、毫秒、次',
      'form.northStarDirection': '方向',
      'form.northStarDirectionAria': '北极星优化方向',
      'form.direction.increase': '增 · 越高越好',
      'form.direction.decrease': '减 · 越低越好',
      'form.experienceDescription': '体验入口说明',
      'form.experienceDescriptionPlaceholder': '例如：用户打开首页即可看到待办清单与剩余数量，勾选完成项后汇总实时更新；右下角可一键反馈顺手或不顺手。',
      'form.section.repo': '仓库与首个目标',
      'form.section.repoHint': '系统会在受管副本与隔离工作区中工作，不直接在你的未提交工作区上试错。',
      'form.repoType': '仓库类型',
      'form.repoType.local': '本地路径（local）',
      'form.repoType.github': 'GitHub 仓库（owner/repo）',
      'form.repoPath': '本地仓库路径',
      'form.repoPathPlaceholder': '例如 C:\\projects\\my-product 或 /home/me/my-product',
      'form.repoSlug': 'GitHub 仓库',
      'form.repoSlugPlaceholder': 'owner/repo，例如 acme/my-product',
      'form.defaultBranch': '默认分支',
      'form.defaultBranchPlaceholder': 'main',
      'form.initialGoal': '首个目标（可选）',
      'form.initialGoalPlaceholder': '留空则由系统根据北极星与真实信号自主选题；填写后作为首个种子任务。',
      'form.initialGoalHint': '首个目标只是起点，不是一次性指令；后续由系统根据真实体验信号持续迭代。',
      'form.advanced.summary': '高级设置 · 授权与预算',
      'form.advanced.defaults': '默认 R1 · 每日 50 万 token · 每日 60 CI 分钟 · 并行 2 · 每任务最多尝试 2 次',
      'form.advanced.hint': '这些是一次性授权上限；运行期系统会在上限内按预注册证据自动升档并审计，不会逐项找你审批。',
      'form.maxRiskTier': '可授权的最高风险等级',
      'form.risk.R0': 'R0 · 仅文档与无运行影响',
      'form.risk.R1': 'R1 · 可逆行为改动（推荐）',
      'form.risk.R2': 'R2 · 较高影响但可逆',
      'form.maxRiskHint': 'R3 禁止或受限动作不会进入自治任务；越界事项会进入授权缺口，而不是阻塞其他工作。',
      'form.dailyTokens': '每日 token 预算',
      'form.dailyTokensHint': '1–1,000,000,000；触顶后自动暂停派发。',
      'form.dailyCiMinutes': '每日 CI 分钟',
      'form.dailyCiMinutesHint': '1–100,000 分钟；触顶后自动暂停派发。',
      'form.maxParallel': '最大并行任务数',
      'form.maxParallelHint': '1–5；并发越高，消耗与影响面越大。',
      'form.maxAttempts': '每任务最大尝试次数',
      'form.maxAttemptsHint': '1–5；超过后进入需处理，不无界重试。',
      'form.northStarMetric': '北极星指标标识（可选）',
      'form.northStarMetricPlaceholder': 'core_task_success_rate',
      'form.northStarMetricHint': '用于埋点与实验口径的机器标识；留空使用 core_task_success_rate。',
      'form.action.preflightOnly': '仅预检',
      'form.action.preflightOnlyBusy': '预检中…',
      'form.action.preflightOnlyTip': '只运行预检并展示结果，不创建任何记录。',
      'form.action.create': '预检并立项',
      'form.action.createBusy': '正在立项…',
      'form.action.createTip': '保存为立项草稿并展示预检结果；确认后再点击“启动自治”。',
      'form.action.launch': '启动自治',
      'form.action.launchBusy': '正在启动…',
      'form.action.reset': '清空表单',
      'form.quickDemo.title': '只想先看看效果？',
      'form.quickDemo.desc': '快速演示由 Host 自动创建一个本地静态演示立项并启动自治（今日专注 · Focus Board），无需填写表单。',
      'form.quickDemo.button': '快速演示立项',
      'form.quickDemo.busy': '正在创建演示…',
      'form.checks.title': '预检结果',
      'form.checks.titleCreated': '立项草稿已保存',
      'form.checks.ready': '可以启动',
      'form.checks.notReady': '需先处理',
      'form.checks.passed': '预检通过',
      'form.checks.notPassed': '预检未完全通过',
      'form.checks.passedNotCreated': '预检通过，尚未创建立项。点击“预检并立项”保存草稿。',
      'form.checks.failedNotCreated': '预检未完全通过，尚未创建立项。请根据下列提示调整表单或部署配置。',
      'form.checks.createdSummary': '“{name}”已保存为草稿。确认无误后点击“启动自治”，系统会在授权与预算内自动开始调度；后续任务、PR 与发布不需要你审批。',
      'form.checks.readyCreatedSummary': '“{name}”的预检已通过并保存为草稿。点击“启动自治”后，系统会开始自主推进。',
      'form.checks.launchDisabledHint': '正在处理上一项操作，请稍候…',
      'form.checks.notReadyLaunchHint': '仍有未通过的预检项；处理后可重新点击“启动自治”复检。',
      'form.checks.summary': '{pass} 项通过 · {warn} 项提醒 · {fail} 项未通过',
      'form.checks.empty': '没有返回预检项。',
      'form.checks.aria': '预检检查项',
      'form.checks.status.pass': '通过',
      'form.checks.status.warn': '提醒',
      'form.checks.status.fail': '未通过',
      'form.error.summary': '请先修正表单中标出的字段。',
      'form.error.name': '请填写项目名。',
      'form.error.nameLong': '项目名不能超过 120 个字符。',
      'form.error.intent': '请填写初心 / 意图。',
      'form.error.targetUsers': '请填写目标用户。',
      'form.error.northStarLabel': '请填写北极星指标名。',
      'form.error.northStarUnit': '请填写指标单位。',
      'form.error.experienceDescription': '请填写体验入口说明。',
      'form.error.repo': '请填写仓库路径或 owner/repo。',
      'form.error.repoLocalAbsolute': '本地仓库需填写绝对路径（例如 C:\\repo 或 /home/me/repo）。',
      'form.error.repoGithubSlug': 'GitHub 仓库需为 owner/repo 形式，例如 acme/my-product。',
      'form.error.defaultBranch': '请填写默认分支。',
      'form.error.risk': '风险等级必须是 R0、R1 或 R2。',
      'form.error.dailyTokens': '每日 token 预算需为 1–1,000,000,000 的整数。',
      'form.error.dailyCiMinutes': '每日 CI 分钟需为 1–100,000 的整数。',
      'form.error.maxParallel': '最大并行需为 1–5 的整数。',
      'form.error.maxAttempts': '每任务最大尝试次数需为 1–5 的整数。',
      'confirm.cancel': '取消',
      'confirm.stop.title': '停止全部运行？',
      'confirm.stop.text': '这会立即停止任务塔的全部调度与在途推进，并持久化“已停止”状态；系统不会自动恢复。运行现场会保留，之后需要重新立项或由 Host 侧恢复授权才能继续。',
      'confirm.stop.confirm': '确认停止全部',
      'unit.ms': '毫秒',
      'unit.msShort': '毫秒',
      'time.justNow': '刚刚',
      'time.minutesAgo': '{n} 分钟前',
      'time.hoursAgo': '{n} 小时前',
      'time.daysAgo': '{n} 天前',
      'event.mission/created': '立项已创建',
      'event.mission/launched': '自治已启动',
      'event.mission/paused': '自治已暂停',
      'event.mission/resumed': '自治已恢复',
      'event.mission/resting': '进入静息',
      'event.mission/stopped': '运行已停止',
      'event.mission/updated': '立项已更新',
      'event.task/created': '任务已创建',
      'event.task/state': '任务状态变化',
      'event.task/attempt_started': '开始一次隔离尝试',
      'event.task/verified': '任务验证通过',
      'event.task/verification_failed': '独立验证未通过',
      'event.task/failed': '任务失败',
      'event.task/retry': '任务重新排队',
      'event.task/retried': '任务重新排队',
      'event.task/blocked': '任务受阻',
      'event.task/parked': '任务已停放',
      'event.task/closed': '任务已收尾',
      'event.task/observing': '新版本进入观察中',
      'event.change/created': '变更已记录',
      'event.change/opened': 'PR 已创建',
      'event.change/merged': '变更已合并',
      'event.change/updated': '变更已更新',
      'event.change/rejected': '变更被拒绝',
      'event.merge/failed': '合并不通过',
      'event.release/created': '发布已创建',
      'event.release/deployed': '已发布到体验面',
      'event.release/observed': '发布观察完成',
      'event.release/rolled_back': '发布已自动回滚',
      'event.release/failed': '发布失败',
      'event.finding/created': '发现新问题或机会',
      'event.experiment/created': '实验已预注册',
      'event.experiment/decided': '实验已裁决',
      'event.signal/ingested': '收到体验信号',
      'event.lesson/recorded': '经验已记录',
      'event.emergency/pause': '急停：暂停自治',
      'event.emergency/resume': '急停：恢复自治',
      'event.emergency/stop': '急停：停止全部',
      'event.emergency': '急停操作',
      'event.preflight': '预检',
      'event.preflight/passed': '预检通过',
      'event.preflight/failed': '预检未通过',
      'event.budget/exceeded': '预算触顶，自动暂停',
      'event.budget/resumed': '预算恢复',
      'event.autonomy/ramped': '自治授权自动升档',
      'event.autonomy/downgraded': '自治授权自动降档',
      'event.detail.name': '“{name}”',
      'event.detail.attempt': '第 {n} 次尝试',
      'event.detail.gates': '{passed}/{total} 项门禁通过',
      'event.detail.files': '{n} 个文件',
      'event.detail.evidence': '证据 {n} 条',
      'event.detail.head': 'head {sha}',
      'event.detail.version': '版本 {version}',
      'event.detail.outcome': '裁决：{outcome}',
      'event.detail.risk': '授权至 {tier}',
      'event.detail.exposure': '暴露 {percent}%',
      'event.detail.reason': '原因：{reason}',
      'event.detail.restored': '已恢复到版本 {version}',
      'reason.attempt_lost': 'Worker 中断，租约已回收',
      'reason.verification_failed': '独立验证未通过',
      'reason.verify_or_open_failed': '验证或建单失败',
      'reason.merge_failed': '合并不通过',
      'reason.rollback_guardrail': '护栏触发自动回滚',
    }

    const en = {
      'panel.title': 'Mission Tower',
      'panel.label': 'Mission Tower',
      'panel.subtitle': 'Humans charter and experience · the system discovers, delivers, verifies, and ships',
      'panel.eyebrow': 'MISSION CONTROL',
      'header.refresh': 'Refresh',
      'header.refreshing': 'Refreshing…',
      'header.refreshTip': 'Reload Mission Tower state; the panel also polls automatically every 4.5 seconds.',
      'header.tick': 'Advance tick',
      'header.ticking': 'Advancing…',
      'header.tickTip': 'Manually run one scheduler tick: check ready work, experience signals, and releases now. Budgets, authority, and emergency stops are still enforced.',
      'header.lastTick': 'Last tick: {time}',
      'header.tickCount': 'Tick #{n}',
      'header.updatedAt': 'State read at {time}',
      'header.pollError': 'Auto-refresh failed: {message}',
      'header.workerTip': 'Worker status: {detail}',
      'header.isolationTip': 'Adapter: {adapter} · Isolation: {isolation}',
      'header.missionSelect': 'Switch mission',
      'header.notLeader': 'This Host instance does not hold the leader lease and is read-only.',
      'status.running': 'Running',
      'status.resting': 'Resting',
      'status.idle': 'Resting',
      'status.paused': 'Paused',
      'status.stopped': 'Stopped',
      'status.externalStop': 'External stop',
      'status.draft': 'Ready to launch',
      'status.needsSetup': 'Setup required',
      'worker.ready': 'Worker ready',
      'worker.notReady': 'Worker unavailable',
      'worker.unknown': 'Worker status unknown',
      'isolation.label': 'Isolation',
      'isolation.value': 'Isolation: {mode}',
      'isolation.sameUser': 'Same user (soft)',
      'isolation.external': 'External trust domain',
      'isolation.container': 'Container',
      'isolation.vm': 'Virtual machine',
      'isolation.osAccount': 'OS account',
      'isolation.unknown': 'Unknown',
      'isolation.sameUserTip': 'Same-user soft isolation is not a hard trust boundary; use it only for disposable local pilots.',
      'tab.overview': 'Overview',
      'tab.create': 'New mission',
      'tab.signals': 'Experience signals',
      'tab.tasks': 'Tasks & evidence',
      'tab.releases': 'Releases',
      'tab.aria': 'Mission Tower views',
      'common.retry': 'Retry',
      'common.cancel': 'Cancel',
      'common.close': 'Close',
      'common.confirm': 'Confirm',
      'common.copy': 'Copy',
      'common.copied': 'Copied',
      'common.copyFailed': 'Copy failed; select the text and copy it manually.',
      'common.loading': 'Loading…',
      'common.never': 'Never',
      'common.unknown': 'Unknown',
      'common.viewEvidence': 'View evidence',
      'common.openExperience': 'Open experience',
      'common.dismiss': 'Dismiss message',
      'common.notAvailable': '—',
      'load.loading': 'Loading Mission Tower state…',
      'load.error': 'Could not load Mission Tower state: {message}',
      'load.retry': 'Retry loading',
      'error.unavailable': 'Mission Tower Host is unreachable (RPC service unavailable). Make sure the Host plugin is enabled, then retry.',
      'error.transport': 'Communication with Mission Tower Host failed: {message}',
      'error.withMessage': 'Action failed: {message}',
      'error.unknown': 'The action failed. Please try again.',
      'error.notFound': 'The record was not found; it may have been removed.',
      'error.missionNotFound': 'This mission could not be found; it may have been removed.',
      'error.missionStopped': 'This mission is stopped and cannot be relaunched here. Create a new mission or restore authority on the Host side.',
      'error.externalStop': 'External stop is active; panel actions are locked.',
      'error.intentRequired': 'Describe the mission intent.',
      'error.charterInvalid': 'The mission charter is incomplete; check it and retry.',
      'error.repoInvalid': 'Invalid repository: use an absolute local path or GitHub owner/repo.',
      'error.experienceInvalid': 'The experience entry path is invalid.',
      'error.riskTier': 'Risk tier must be R0, R1, or R2; R3 never enters autonomous tasks.',
      'error.storeUnavailable': 'The Mission Tower ledger is unavailable. Please try again shortly.',
      'banner.refreshFailed': 'Refresh failed: {message}',
      'banner.tickDone': 'Scheduler tick advanced (tick #{n}).',
      'banner.tickWarn': 'Tick advanced, but the last scheduler pass reported: {message}',
      'banner.preflightPass': 'Preflight passed. You can create the mission and launch autonomy.',
      'banner.preflightWarn': 'Preflight finished, but some checks need attention or did not pass.',
      'banner.created': 'Draft mission saved. Review the preflight checks, then choose “Launch autonomy”.',
      'banner.launched': 'Autonomy launched. The system will proceed from the charter and budgets.',
      'banner.launchedNotReady': 'Preflight still has failing checks, so autonomy was not launched. Resolve them and retry.',
      'banner.missionResumedByLaunch': 'The mission has been relaunched.',
      'banner.demoDone': 'The local static demo mission was created and launched.',
      'banner.demoNotReady': 'The demo mission was created, but preflight did not fully pass, so it is not running yet.',
      'banner.pause': 'Autonomy paused: no new work is dispatched; state and evidence are kept.',
      'banner.resume': 'Autonomy resumed: the system will continue from its current state.',
      'banner.stop': 'Everything has been stopped and persisted. It will not resume automatically.',
      'banner.actionDone': 'Action completed.',
      'banner.formInvalid': 'Fix the highlighted fields before continuing.',
      'banner.evidenceMissing': 'That task could not be found; it may have been removed.',
      'overview.noMission.title': 'No mission yet',
      'overview.noMission.lead': 'Just describe what you want, for whom, and then use the product like a real user. Mission Tower handles discovery, implementation, verification, merging, releases, and rollbacks.',
      'overview.noMission.step1Title': 'Charter',
      'overview.noMission.step1Text': 'Write the intent, target users, north star, and budget authority; preflight clarifies the boundaries once.',
      'overview.noMission.step2Title': 'Experience',
      'overview.noMission.step2Text': 'Use the product directly. Leave a note if it feels smooth or not; telemetry, errors, and performance become signals.',
      'overview.noMission.step3Title': 'Autonomy',
      'overview.noMission.step3Text': 'The system finds issues from real signals, verifies independently, merges, ships progressively, and rolls back on guardrail violations.',
      'overview.noMission.cta': 'Create a mission',
      'overview.intent': 'Intent',
      'overview.targetUsers': 'Target users',
      'overview.experience': 'Experience surface',
      'overview.experienceFallback': 'The system will prepare the first usable slice from the charter intent.',
      'overview.repo': 'Repository',
      'overview.repoLocal': 'Local repository',
      'overview.repoGithub': 'GitHub repository',
      'overview.branch': 'Branch {branch}',
      'overview.budgetSummary': '{tokens} tokens/day · {ci} CI minutes/day',
      'overview.autonomySummary': 'Authority ceiling {tier} · Auto-ramp {ramp}',
      'overview.autonomyTitle': 'Autonomous authority',
      'overview.autoRampOn': 'on',
      'overview.autoRampOff': 'off',
      'overview.currentAllowance': 'Current allowance {tier} · Exposure {exposure}%',
      'overview.northStar': 'North star',
      'overview.northStarDirectionUp': 'Increase · higher is better',
      'overview.northStarDirectionDown': 'Decrease · lower is better',
      'overview.northStarUnit': 'Unit: {unit}',
      'overview.northStarNoData': 'No north star defined yet',
      'overview.northStarHint': 'Real improvement in use is the judge; merged PRs and release counts are not outcomes.',
      'overview.metric.validatedImprovements': 'Validated improvements',
      'overview.metric.validatedHint': 'Adopted or iterating changes validated by real use—not PR or release counts.',
      'overview.metric.straightThroughRate': 'Straight-through autonomy',
      'overview.metric.straightThroughHint': 'Share of in-charter work that went from plan to verification with zero routine human actions.',
      'overview.metric.autonomyHorizon': 'Autonomy horizon',
      'overview.metric.autonomyHorizonHint': 'Days of continuous autonomy; any human intervention restarts the count.',
      'overview.metric.days': '{n} days',
      'overview.metric.tokenBudget': "Today's token budget",
      'overview.metric.tokenUsed': '{spent} / {limit} used',
      'overview.metric.tokenHint': 'Used today / daily cap; dispatch pauses automatically at the cap.',
      'overview.metric.failedRollback': 'Failures / rollbacks',
      'overview.metric.failedBreakdown': '{failed} blocked or failed · {rollbacks} rolled back',
      'overview.metric.routineHuman': 'Routine human actions',
      'overview.metric.routineHumanHint': 'Runtime human interventions, including emergency actions; routine approvals should never become normal.',
      'overview.metric.noSamples': 'Not enough samples yet',
      'overview.metric.noData': 'No data yet',
      'overview.stage.title': 'Current stage',
      'overview.stage.waiting': 'Ready to launch: launch autonomy after preflight, and scheduling begins.',
      'overview.stage.needsSetup': 'Setup required: resolve failing preflight checks, then launch autonomy.',
      'overview.stage.resting': 'Resting: no ready work clears the evidence bar; the system waits for new signals.',
      'overview.stage.paused': 'Paused: no new work is dispatched; state is kept and can be resumed.',
      'overview.stage.pausedBudget': 'Budget pause: today’s cap was reached and dispatch stopped; it resumes automatically once capacity returns.',
      'overview.stage.stopped': 'Stopped: scheduling is halted and will not resume automatically.',
      'overview.stage.externalStop': 'External stop: a control outside the Host is active; the panel cannot clear it.',
      'overview.stage.discovery': 'Discovery: clustering frictions, errors, and opportunities from real signals.',
      'overview.stage.planning': 'Planning: turning opportunities into registered experiments and verifiable tasks.',
      'overview.stage.building': 'Building: an isolated Worker is producing changes in a controlled worktree.',
      'overview.stage.verifying': 'Verifying: independent gates validate the exact head.',
      'overview.stage.releasing': 'Releasing: automatically shipping the merged artifact to the experience surface.',
      'overview.stage.observing': 'Observing: collecting real usage and auto-promoting or rolling back against guardrails.',
      'overview.stage.running': 'Autonomously running: advancing from the charter and experience signals.',
      'overview.events': 'Recent events',
      'overview.events.count': '{n} records',
      'overview.events.empty': 'No events yet. Traceable activity appears here as the system advances, verifies, or observes.',
      'overview.budget.title': "Today's budget & breaker",
      'overview.budget.tokens': 'Token usage',
      'overview.budget.ci': 'CI minutes',
      'overview.budget.used': '{spent} / {limit}',
      'overview.budget.remaining': '{value} remaining',
      'overview.budget.breaker': 'Breaker',
      'overview.budget.breakerClosed': 'Normal',
      'overview.budget.breakerOpen': 'Tripped',
      'overview.budget.breakerWarn': 'Warning',
      'overview.budget.breakerHalfOpen': 'Half-open',
      'overview.budget.breakerUnknown': 'Unknown ({raw})',
      'overview.budget.exceededTitle': 'Budget cap reached; dispatch is paused',
      'overview.budget.exceededText': 'Today’s usage has reached the cap. Wait for the quota to reset or adjust deployment budgets on the Host; Mission Tower will not overspend.',
      'overview.budget.warnTitle': '{percent}% of today’s budget used',
      'overview.budget.warnText': 'Approaching the cap; new dispatch pauses automatically when the cap is reached.',
      'overview.budget.breakerAlertTitle': 'Budget breaker tripped: {state}',
      'overview.budget.breakerAlertText': 'Read-only alert: no new model or CI spend happens until capacity returns or the deployment is adjusted.',
      'overview.emergency.title': 'Emergency & withdrawing authority',
      'overview.emergency.desc': 'Use only when direction drifts, something looks wrong, or you need to withdraw authority. Routine tasks, merges, and releases need no approval.',
      'overview.emergency.pause': 'Pause autonomy',
      'overview.emergency.resume': 'Resume autonomy',
      'overview.emergency.pausing': 'Pausing…',
      'overview.emergency.resuming': 'Resuming…',
      'overview.emergency.stop': 'Stop everything',
      'overview.emergency.stopping': 'Stopping…',
      'overview.emergency.pauseTip': 'Stop dispatching new work while keeping ledgers and state; resume at any time.',
      'overview.emergency.resumeTip': 'Resume dispatch from the current state.',
      'overview.emergency.stopTip': 'Stop scheduling and in-flight progress for all missions; persisted and never resumed automatically.',
      'overview.emergency.budgetPaused': 'Automatically paused at the budget cap; it resumes once capacity returns, or adjust budgets on the Host.',
      'overview.emergency.stoppedNote': 'A stopped mission cannot be resumed here. Create a new mission or restore authority on the Host side.',
      'overview.emergency.draftNote': 'This mission has not launched autonomy yet. Review preflight on the New mission tab and launch it there.',
      'overview.emergency.locked': 'Emergency controls cannot be changed in the panel while an external stop is active.',
      'overview.emergency.foot': 'Humans do two things only: charter and experience. Tasks, verification, merges, releases, and rollbacks close the loop inside the charter.',
      'overview.externalStop.title': 'External stop is active',
      'overview.externalStop.text': 'A control outside the Host triggered a stop. Mission Tower halts and the panel cannot clear it. Restore via the external supervisor or credential revocation flow, then restart the Host.',
      'overview.workerUnavailable': 'Worker is unavailable: {detail}. Implementation tasks will not be dispatched without a Worker.',
      'overview.lastError': 'Last tick error: {message}',
      'overview.leaderOnly': 'This Host instance does not hold the leader lease, so it will not advance scheduling.',
      'overview.draft.title': 'This mission has not launched autonomy',
      'overview.draft.desc': 'Once launched, the system schedules from the charter and budgets. Subsequent tasks, PRs, and releases need no approval.',
      'overview.draft.cta': 'Launch autonomy',
      'overview.footNote': 'The control plane shows evidence and verdicts read-only; there are no task approval, PR approval, manual merge, or release approval buttons.',
      'signals.title': 'Experience signals',
      'signals.subtitle': 'Real usage, errors, feedback, and performance drive next steps; model simulation only proposes hypotheses and cannot replace real use.',
      'signals.links.title': 'Experience surface & probe',
      'signals.links.experience': 'Experience URL',
      'signals.links.snippet': 'Probe snippet URL',
      'signals.links.ingest': 'Probe ingest URL',
      'signals.links.latest': 'Latest signal',
      'signals.links.count': '{n} signals collected',
      'signals.links.privacy': 'Probe links may embed a write token for this mission only. They are displayed read-only, never stored locally, and never hard-coded. Do not share them.',
      'signals.links.none': 'No experience URL or probe is available yet. Once autonomy is launched and the probe service is up, the experience URL, snippet, and ingest URL appear here.',
      'signals.summary.title': 'Signal overview',
      'signals.summary.empty': 'No signal summary yet. After a release reaches real users, totals, errors, feedback, and performance appear here.',
      'signals.total': 'Total signals',
      'signals.error': 'Errors',
      'signals.negativeFeedback': 'Negative feedback',
      'signals.positiveFeedback': 'Positive feedback',
      'signals.feedback': 'Feedback',
      'signals.performance': 'Performance signals',
      'signals.p95': 'p95 interaction latency',
      'signals.pageview': 'Page views',
      'signals.event': 'Interaction events',
      'signals.conversion': 'Conversions',
      'signals.metric': 'Custom metrics',
      'signals.lastSignal': 'Latest signal: {time}',
      'signals.findings.title': 'Findings',
      'signals.findings.count': '{n}',
      'signals.findings.empty': 'No findings yet. Errors, negative feedback, or friction in experience signals are clustered with evidence automatically.',
      'signals.findings.evidence': '{n} evidence',
      'signals.findings.created': 'Recorded {time}',
      'signals.experiments.title': 'Experiments & learning',
      'signals.experiments.count': '{n}',
      'signals.experiments.empty': 'No experiments yet. The system registers promising opportunities as experiment cards and must decide them at expiry; only improvements proven in real use count as outcomes.',
      'signals.experiments.hypothesis': 'Hypothesis',
      'signals.experiments.primaryMetric': 'Primary metric: {metric}',
      'signals.experiments.status': 'Status',
      'signals.experiments.outcome': 'Outcome',
      'signals.kind.error': 'Error',
      'signals.kind.feedback': 'Feedback',
      'signals.kind.friction': 'Friction',
      'signals.kind.opportunity': 'Opportunity',
      'signals.kind.ux': 'UX',
      'signals.kind.risk': 'Risk',
      'signals.kind.performance': 'Performance',
      'signals.kind.other': 'Other',
      'signals.severity.critical': 'Critical',
      'signals.severity.high': 'High',
      'signals.severity.medium': 'Medium',
      'signals.severity.low': 'Low',
      'signals.severity.info': 'Info',
      'signals.status.open': 'Open',
      'signals.status.tasked': 'Tasked',
      'signals.status.resolved': 'Resolved',
      'signals.status.blocked': 'Blocked',
      'signals.status.triaged': 'Triaged',
      'signals.status.investigating': 'Investigating',
      'signals.status.dismissed': 'Dismissed',
      'signals.status.closed': 'Closed',
      'signals.experiment.planned': 'Planned',
      'signals.experiment.running': 'Running',
      'signals.experiment.decided': 'Decided',
      'signals.experiment.closed': 'Closed',
      'signals.experiment.learned': 'Learned',
      'signals.outcome.adopted': 'Adopted',
      'signals.outcome.iterate': 'Iterate',
      'signals.outcome.rejected': 'Rejected',
      'signals.outcome.rolled_back': 'Rolled back',
      'signals.outcome.inconclusive': 'Inconclusive',
      'signals.outcome.pending': 'Observing',
      'signals.outcome.delivered_internal': 'Internal delivery',
      'tasks.title': 'Tasks & evidence',
      'tasks.subtitle': 'Humans do not approve tasks, PRs, or merges. This read-only view shows how the system advances and verifies; use Advance tick at the top if needed.',
      'tasks.empty': 'No tasks yet',
      'tasks.emptyHint': 'Once autonomy is launched, the first goal or real experience signals become tasks that are built in isolation, independently verified, merged, and released.',
      'tasks.searchPlaceholder': 'Search task title, description, or error…',
      'tasks.searchAria': 'Search tasks',
      'tasks.clearSearch': 'Clear search',
      'tasks.noMatch': 'No tasks match',
      'tasks.noMatchHint': 'Try another keyword or clear the filters.',
      'tasks.clearFilters': 'Clear filters',
      'tasks.group.queued': 'Queued',
      'tasks.group.implementing': 'Building',
      'tasks.group.verifying': 'Verifying',
      'tasks.group.readyToRelease': 'Ready to release',
      'tasks.group.done': 'Done',
      'tasks.group.attention': 'Needs attention / Other',
      'tasks.group.empty': 'No tasks',
      'tasks.attempts': '{n} attempts',
      'tasks.acceptanceCount': '{n} acceptance criteria',
      'tasks.priority': 'Priority {n}',
      'tasks.riskLabel': 'Risk {tier}',
      'tasks.source': 'Source: {source}',
      'tasks.lastError': 'Last error: {message}',
      'tasks.viewEvidence': 'View evidence',
      'tasks.viewEvidenceAria': 'View evidence for task “{title}”',
      'tasks.pr': 'PR #{number}',
      'tasks.changes.title': 'Changes & PRs',
      'tasks.changes.count': '{n}',
      'tasks.changes.empty': 'No changes yet. After a Worker finishes in an isolated worktree, the control plane records changed files, head, and PRs.',
      'tasks.changes.files': '{n} files',
      'tasks.changes.noFiles': 'No file list recorded',
      'tasks.changes.task': 'Task',
      'tasks.changes.unknownTask': 'Unknown task',
      'tasks.changes.prState': 'PR {state}',
      'tasks.changes.head': 'head {sha}',
      'tasks.changes.moreFiles': '+{n} more files',
      'tasks.changes.openPr': 'Open PR',
      'tasks.state.ready': 'Ready',
      'tasks.state.queued': 'Queued',
      'tasks.state.building': 'Building',
      'tasks.state.running': 'Running',
      'tasks.state.verifying': 'Verifying',
      'tasks.state.rejected': 'Verification failed',
      'tasks.state.merge_queued': 'Merge queued',
      'tasks.state.releasing': 'Releasing',
      'tasks.state.observing': 'Observing',
      'tasks.state.closed': 'Closed',
      'tasks.state.delivered_internal': 'Internal delivery',
      'tasks.state.failed': 'Failed',
      'tasks.state.blocked': 'Blocked',
      'tasks.state.parked': 'Parked',
      'tasks.state.cancelled': 'Cancelled',
      'tasks.state.retry': 'Retrying',
      'tasks.changeState.committed': 'Committed',
      'tasks.changeState.rejected': 'Verification failed',
      'tasks.changeState.open': 'PR open',
      'tasks.changeState.merged': 'Merged',
      'tasks.changeState.released': 'Released',
      'tasks.source.bootstrap': 'Charter seed',
      'tasks.source.finding': 'Experience finding',
      'tasks.source.system': 'System',
      'tasks.evidence.title': 'Task evidence',
      'tasks.evidence.description': 'Description',
      'tasks.evidence.descriptionEmpty': 'No task description recorded.',
      'tasks.evidence.acceptance': 'Acceptance criteria',
      'tasks.evidence.acceptanceEmpty': 'No acceptance criteria recorded.',
      'tasks.evidence.verifyCommand': 'Verify command: {command}',
      'tasks.evidence.verifyFile': 'File exists: {path}',
      'tasks.evidence.verifyOther': 'Verification: {value}',
      'tasks.evidence.verifyNone': 'Descriptive criterion without an automated verifier',
      'tasks.evidence.gates': 'Gates & verification',
      'tasks.evidence.gatesEmpty': 'No gate results recorded yet. Independent verification binds evidence to the exact head.',
      'tasks.evidence.changes': 'Related changes',
      'tasks.evidence.changesEmpty': 'No related changes.',
      'tasks.evidence.events': 'Related events',
      'tasks.evidence.eventsEmpty': 'No related events.',
      'tasks.evidence.lastError': 'Last error',
      'tasks.evidence.meta': 'Metadata',
      'tasks.evidence.source': 'Source',
      'tasks.evidence.created': 'Created',
      'tasks.evidence.updated': 'Updated',
      'tasks.evidence.attemptCount': 'Attempts',
      'tasks.evidence.priority': 'Priority',
      'tasks.evidence.risk': 'Risk tier',
      'tasks.evidence.state': 'State',
      'tasks.evidence.head': 'Bound head',
      'tasks.evidence.files': 'Changed files',
      'tasks.evidence.diffStat': 'Diff summary',
      'tasks.evidence.noPatch': 'The control plane records changed files and diff summaries, not full patch bodies.',
      'tasks.evidence.taskPrefix': 'Task',
      'tasks.evidence.closeAria': 'Close task evidence',
      'tasks.evidence.verdictOutcome': 'Outcome',
      'tasks.evidence.evidenceTime': 'Verified at',
      'tasks.evidence.verifierVersion': 'Verifier version',
      'tasks.evidence.evidenceHash': 'Evidence hash',
      'tasks.gate.passed': 'Passed',
      'tasks.gate.failed': 'Failed',
      'tasks.gate.informational': 'Informational',
      'tasks.gate.exitCode': 'Exit code {code}',
      'tasks.gate.duration': '{ms} ms',
      'tasks.additions': '+{n}',
      'tasks.deletions': '−{n}',
      'tasks.outcomePrefix': 'Outcome',
      'tasks.modal.taskId': 'ID: {id}',
      'releases.title': 'Releases & experience observation',
      'releases.listTitle': 'Release history',
      'releases.rolloutLabel': 'Rollout',
      'releases.subtitle': 'Merging is not improvement. A change counts only after it reaches the experience surface, is observed in real use, and keeps guardrails intact.',
      'releases.empty': 'No releases yet',
      'releases.emptyHint': 'After a change passes independent verification and merges, the system automatically deploys the exact artifact to the experience surface and decides its verdict after the observation window. No human release approval is needed.',
      'releases.emptyCta': 'View tasks & evidence',
      'releases.experienceTitle': 'Experience entry',
      'releases.experienceLink': 'Open experience',
      'releases.noExperienceUrl': 'No experience URL is available yet.',
      'releases.rollout': 'Rollout {n}%',
      'releases.version': 'Version',
      'releases.statusLabel': 'Status',
      'releases.verdictLabel': 'Verdict',
      'releases.deployedAt': 'Deployed: {time}',
      'releases.createdAt': 'Created: {time}',
      'releases.observingUntil': 'Observing until {time}',
      'releases.rollbackReason': 'Rollback reason: {reason}',
      'releases.endedAt': 'Ended: {time}',
      'releases.events.title': 'Recent release events',
      'releases.events.count': '{n} records',
      'releases.events.empty': 'No release events yet.',
      'releases.status.created': 'Pending release',
      'releases.status.building': 'Building',
      'releases.status.ready': 'Ready',
      'releases.status.observing': 'Observing',
      'releases.status.active': 'Published',
      'releases.status.published': 'Published',
      'releases.status.released': 'Released',
      'releases.status.deployed': 'Deployed',
      'releases.status.superseded': 'Superseded',
      'releases.status.rolled_back': 'Rolled back',
      'releases.status.failed': 'Release failed',
      'releases.status.cancelled': 'Cancelled',
      'releases.badge.published': 'Published',
      'releases.badge.observing': 'Observing',
      'releases.badge.rolledBack': 'Rolled back',
      'releases.badge.pending': 'Pending release',
      'releases.badge.superseded': 'Superseded by a newer release',
      'releases.badge.failed': 'Release failed',
      'releases.verdict.adopted': 'Adopted',
      'releases.verdict.iterate': 'Iterate',
      'releases.verdict.rejected': 'Rejected',
      'releases.verdict.rolled_back': 'Rolled back',
      'releases.verdict.inconclusive': 'Inconclusive',
      'releases.verdict.pending': 'Pending',
      'releases.verdict.none': 'Awaiting observation verdict',
      'releases.meta.version': 'Version {version}',
      'releases.meta.commit': 'commit {sha}',
      'releases.meta.artifact': 'Artifact {digest}',
      'gaps.title': 'Authorization gaps (non-blocking)',
      'gaps.count': '{n}',
      'gaps.note': 'These items are outside current authority, so the system parks the affected direction while other work continues. This is not a routine approval and does not block the mission; check only when you want to widen authority.',
      'gaps.code': 'Code: {code}',
      'gaps.created': 'Recorded {time}',
      'form.title': 'Create a mission',
      'form.subtitle': 'Describe once what to build, for whom, and what good looks like. The system closes the loop autonomously within authority and budgets; routine tasks, PRs, and releases need no approval.',
      'form.section.mission': 'Mission & users',
      'form.section.missionHint': 'This charter basis tells the system what to pursue and whether it is drifting.',
      'form.name': 'Project name',
      'form.namePlaceholder': 'e.g. Focus Board',
      'form.intent': 'Intent',
      'form.intentPlaceholder': 'What change should this create for users, and why does it matter?',
      'form.targetUsers': 'Target users',
      'form.targetUsersPlaceholder': 'e.g. People who manage daily priorities with a light checklist',
      'form.section.northStar': 'North star & experience surface',
      'form.section.northStarHint': 'Use the north star to judge whether real use improves; describe where humans enter and the core journey they complete.',
      'form.northStarLabel': 'North star metric',
      'form.northStarLabelPlaceholder': 'e.g. Core task completion rate',
      'form.northStarUnit': 'Unit',
      'form.northStarUnitPlaceholder': 'e.g. %, ms, count',
      'form.northStarDirection': 'Direction',
      'form.northStarDirectionAria': 'North star direction',
      'form.direction.increase': 'Increase · higher is better',
      'form.direction.decrease': 'Decrease · lower is better',
      'form.experienceDescription': 'Experience entry description',
      'form.experienceDescriptionPlaceholder': 'e.g. On the home page users see their checklist and remaining count; checking an item updates the summary. A feedback control sits in the corner.',
      'form.section.repo': 'Repository & first goal',
      'form.section.repoHint': 'The system works on a managed mirror and isolated worktrees, never directly on your uncommitted working tree.',
      'form.repoType': 'Repository type',
      'form.repoType.local': 'Local path (local)',
      'form.repoType.github': 'GitHub repository (owner/repo)',
      'form.repoPath': 'Local repository path',
      'form.repoPathPlaceholder': 'e.g. C:\\projects\\my-product or /home/me/my-product',
      'form.repoSlug': 'GitHub repository',
      'form.repoSlugPlaceholder': 'owner/repo, e.g. acme/my-product',
      'form.defaultBranch': 'Default branch',
      'form.defaultBranchPlaceholder': 'main',
      'form.initialGoal': 'First goal (optional)',
      'form.initialGoalPlaceholder': 'Leave empty for the system to pick from the north star and real signals; if provided, it becomes the first seed task.',
      'form.initialGoalHint': 'The first goal is only a starting point, not a one-off instruction; later iterations come from real experience signals.',
      'form.advanced.summary': 'Advanced · Authority & budgets',
      'form.advanced.defaults': 'Defaults: R1 · 500k tokens/day · 60 CI min/day · 2 parallel · 2 attempts/task',
      'form.advanced.hint': 'These are one-time authority ceilings. At runtime the system auto-ramps within them from pre-registered evidence and audits each change; you are not asked to approve step by step.',
      'form.maxRiskTier': 'Maximum authorized risk tier',
      'form.risk.R0': 'R0 · Docs only, no runtime impact',
      'form.risk.R1': 'R1 · Reversible behavior changes (recommended)',
      'form.risk.R2': 'R2 · Higher impact but reversible',
      'form.maxRiskHint': 'R3 forbidden or restricted actions never enter autonomous tasks; out-of-scope items become authorization gaps instead of blocking other work.',
      'form.dailyTokens': 'Daily token budget',
      'form.dailyTokensHint': '1–1,000,000,000; dispatch pauses automatically at the cap.',
      'form.dailyCiMinutes': 'Daily CI minutes',
      'form.dailyCiMinutesHint': '1–100,000 minutes; dispatch pauses automatically at the cap.',
      'form.maxParallel': 'Maximum parallel tasks',
      'form.maxParallelHint': '1–5; higher parallelism means more spend and blast radius.',
      'form.maxAttempts': 'Maximum attempts per task',
      'form.maxAttemptsHint': '1–5; beyond this a task needs attention instead of retrying forever.',
      'form.northStarMetric': 'North star metric key (optional)',
      'form.northStarMetricPlaceholder': 'core_task_success_rate',
      'form.northStarMetricHint': 'Machine key for analytics and experiments; leave empty to use core_task_success_rate.',
      'form.action.preflightOnly': 'Preflight only',
      'form.action.preflightOnlyBusy': 'Running preflight…',
      'form.action.preflightOnlyTip': 'Run preflight and show results without creating any record.',
      'form.action.create': 'Preflight & create mission',
      'form.action.createBusy': 'Creating mission…',
      'form.action.createTip': 'Save a draft mission and show preflight checks; launch it afterwards.',
      'form.action.launch': 'Launch autonomy',
      'form.action.launchBusy': 'Launching…',
      'form.action.reset': 'Reset form',
      'form.quickDemo.title': 'Just want to see it work?',
      'form.quickDemo.desc': 'Quick demo has the Host create and launch a local static demo mission (Focus Board) automatically, with no form needed.',
      'form.quickDemo.button': 'Quick demo mission',
      'form.quickDemo.busy': 'Creating demo…',
      'form.checks.title': 'Preflight checks',
      'form.checks.titleCreated': 'Draft mission saved',
      'form.checks.ready': 'Ready to launch',
      'form.checks.notReady': 'Needs attention',
      'form.checks.passed': 'Preflight passed',
      'form.checks.notPassed': 'Preflight did not fully pass',
      'form.checks.passedNotCreated': 'Preflight passed, but nothing has been created yet. Choose “Preflight & create mission” to save a draft.',
      'form.checks.failedNotCreated': 'Preflight did not fully pass and nothing has been created yet. Adjust the form or deployment from the notes below.',
      'form.checks.createdSummary': '“{name}” is saved as a draft. Choose “Launch autonomy” to start scheduling within authority and budgets; later tasks, PRs, and releases need no approval from you.',
      'form.checks.readyCreatedSummary': '“{name}” passed preflight and is saved as a draft. Choose “Launch autonomy” to start the autonomous loop.',
      'form.checks.launchDisabledHint': 'Another action is in progress; please wait…',
      'form.checks.notReadyLaunchHint': 'Failing checks remain; after resolving them you can choose “Launch autonomy” again to recheck.',
      'form.checks.summary': '{pass} passed · {warn} warnings · {fail} failed',
      'form.checks.empty': 'No checks were returned.',
      'form.checks.aria': 'Preflight checks',
      'form.checks.status.pass': 'Passed',
      'form.checks.status.warn': 'Warning',
      'form.checks.status.fail': 'Failed',
      'form.error.summary': 'Fix the highlighted fields before continuing.',
      'form.error.name': 'Enter a project name.',
      'form.error.nameLong': 'Project name must be 120 characters or fewer.',
      'form.error.intent': 'Describe the mission intent.',
      'form.error.targetUsers': 'Enter the target users.',
      'form.error.northStarLabel': 'Enter the north star metric name.',
      'form.error.northStarUnit': 'Enter the metric unit.',
      'form.error.experienceDescription': 'Describe the experience entry.',
      'form.error.repo': 'Enter a repository path or owner/repo.',
      'form.error.repoLocalAbsolute': 'Local repository must be an absolute path (e.g. C:\\repo or /home/me/repo).',
      'form.error.repoGithubSlug': 'GitHub repository must be owner/repo, e.g. acme/my-product.',
      'form.error.defaultBranch': 'Enter the default branch.',
      'form.error.risk': 'Risk tier must be R0, R1, or R2.',
      'form.error.dailyTokens': 'Daily token budget must be an integer from 1 to 1,000,000,000.',
      'form.error.dailyCiMinutes': 'Daily CI minutes must be an integer from 1 to 100,000.',
      'form.error.maxParallel': 'Maximum parallel tasks must be an integer from 1 to 5.',
      'form.error.maxAttempts': 'Maximum attempts per task must be an integer from 1 to 5.',
      'confirm.cancel': 'Cancel',
      'confirm.stop.title': 'Stop everything?',
      'confirm.stop.text': 'This immediately stops all Mission Tower scheduling and in-flight progress and persists the stopped state; it will not resume automatically. Work state is kept, but continuing later requires a new mission or restoring authority on the Host side.',
      'confirm.stop.confirm': 'Stop everything',
      'unit.ms': 'ms',
      'unit.msShort': 'ms',
      'time.justNow': 'just now',
      'time.minutesAgo': '{n}m ago',
      'time.hoursAgo': '{n}h ago',
      'time.daysAgo': '{n}d ago',
      'event.mission/created': 'Mission created',
      'event.mission/launched': 'Autonomy launched',
      'event.mission/paused': 'Autonomy paused',
      'event.mission/resumed': 'Autonomy resumed',
      'event.mission/resting': 'Entered rest',
      'event.mission/stopped': 'Runtime stopped',
      'event.mission/updated': 'Mission updated',
      'event.task/created': 'Task created',
      'event.task/state': 'Task state changed',
      'event.task/attempt_started': 'Isolated attempt started',
      'event.task/verified': 'Task verified',
      'event.task/verification_failed': 'Independent verification failed',
      'event.task/failed': 'Task failed',
      'event.task/retry': 'Task requeued',
      'event.task/retried': 'Task requeued',
      'event.task/blocked': 'Task blocked',
      'event.task/parked': 'Task parked',
      'event.task/closed': 'Task closed',
      'event.task/observing': 'New release observing',
      'event.change/created': 'Change recorded',
      'event.change/opened': 'PR opened',
      'event.change/merged': 'Change merged',
      'event.change/updated': 'Change updated',
      'event.change/rejected': 'Change rejected',
      'event.merge/failed': 'Merge failed',
      'event.release/created': 'Release created',
      'event.release/deployed': 'Deployed to experience surface',
      'event.release/observed': 'Release observation finished',
      'event.release/rolled_back': 'Release automatically rolled back',
      'event.release/failed': 'Release failed',
      'event.finding/created': 'Finding created',
      'event.experiment/created': 'Experiment registered',
      'event.experiment/decided': 'Experiment decided',
      'event.signal/ingested': 'Experience signal ingested',
      'event.lesson/recorded': 'Lesson recorded',
      'event.emergency/pause': 'Emergency: pause autonomy',
      'event.emergency/resume': 'Emergency: resume autonomy',
      'event.emergency/stop': 'Emergency: stop everything',
      'event.emergency': 'Emergency action',
      'event.preflight': 'Preflight',
      'event.preflight/passed': 'Preflight passed',
      'event.preflight/failed': 'Preflight failed',
      'event.budget/exceeded': 'Budget cap reached; paused automatically',
      'event.budget/resumed': 'Budget restored',
      'event.autonomy/ramped': 'Authority auto-ramped',
      'event.autonomy/downgraded': 'Authority auto-downgraded',
      'event.detail.name': '“{name}”',
      'event.detail.attempt': 'attempt #{n}',
      'event.detail.gates': '{passed}/{total} gates passed',
      'event.detail.files': '{n} files',
      'event.detail.evidence': '{n} evidence items',
      'event.detail.head': 'head {sha}',
      'event.detail.version': 'version {version}',
      'event.detail.outcome': 'Outcome: {outcome}',
      'event.detail.risk': 'authorized to {tier}',
      'event.detail.exposure': 'exposure {percent}%',
      'event.detail.reason': 'Reason: {reason}',
      'event.detail.restored': 'Restored to version {version}',
      'reason.attempt_lost': 'Worker interrupted; lease reclaimed',
      'reason.verification_failed': 'Independent verification failed',
      'reason.verify_or_open_failed': 'Verification or PR creation failed',
      'reason.merge_failed': 'Merge did not pass',
      'reason.rollback_guardrail': 'Guardrail triggered an automatic rollback',
    }

    const CSS = `
.mt-root{
  --mt-bg:var(--dsw-alias-bg-base,#f4f6f9);
  --mt-surface:var(--dsw-alias-bg-layer-1,#ffffff);
  --mt-surface-2:var(--dsw-alias-bg-layer-2,#eef2f7);
  --mt-ink:var(--dsw-alias-label-primary,#182230);
  --mt-ink-2:var(--dsw-alias-label-secondary,#5c6a7d);
  --mt-ink-3:#8491a3;
  --mt-border:var(--dsw-alias-border-l1,#e1e7ef);
  --mt-border-2:var(--dsw-alias-border-l2,#ccd6e2);
  --mt-brand:var(--dsw-alias-brand-primary,#2458c6);
  --mt-brand-ink:var(--dsw-alias-bg-base,#ffffff);
  --mt-ok:var(--dsw-alias-state-success-primary,#157a4a);
  --mt-warn:var(--dsw-alias-state-warn-primary,#9a5a06);
  --mt-err:var(--dsw-alias-state-error-primary,#b42318);
  --mt-on-danger:var(--dsw-alias-bg-base,#ffffff);
  --mt-shadow:0 1px 2px rgba(16,24,40,.04),0 10px 28px rgba(16,24,40,.05);
  --mt-shadow-sm:0 1px 2px rgba(16,24,40,.05);
  --mt-mono:ui-monospace,SFMono-Regular,Consolas,"Liberation Mono",Menlo,monospace;
  --mt-sans:system-ui,-apple-system,"Segoe UI","PingFang SC","Hiragino Sans GB","Microsoft YaHei","Noto Sans SC",sans-serif;
  color-scheme:light;
  height:100%;overflow:auto;box-sizing:border-box;background:var(--mt-bg);color:var(--mt-ink);
  font-family:var(--mt-sans);font-size:14px;line-height:1.5;text-align:left;
  -webkit-font-smoothing:antialiased;text-rendering:optimizeLegibility;
}
@media (prefers-color-scheme:dark){
  :root:not([data-theme="light"]):not([data-color-scheme="light"]):not(.light) .mt-root{
    --mt-bg:var(--dsw-alias-bg-base,#0e1218);
    --mt-surface:var(--dsw-alias-bg-layer-1,#151b24);
    --mt-surface-2:var(--dsw-alias-bg-layer-2,#1b2330);
    --mt-ink:var(--dsw-alias-label-primary,#e7edf5);
    --mt-ink-2:var(--dsw-alias-label-secondary,#9ba9bd);
    --mt-ink-3:#7e8da2;
    --mt-border:var(--dsw-alias-border-l1,#2a3545);
    --mt-border-2:var(--dsw-alias-border-l2,#3d4c61);
    --mt-brand:var(--dsw-alias-brand-primary,#7aa7ff);
    --mt-brand-ink:var(--dsw-alias-bg-base,#0b1220);
    --mt-ok:var(--dsw-alias-state-success-primary,#5fd38d);
    --mt-warn:var(--dsw-alias-state-warn-primary,#f0b35c);
    --mt-err:var(--dsw-alias-state-error-primary,#ff8a80);
    --mt-on-danger:var(--dsw-alias-bg-base,#2b0908);
    --mt-shadow:0 1px 2px rgba(0,0,0,.25),0 12px 30px rgba(0,0,0,.18);
    --mt-shadow-sm:0 1px 2px rgba(0,0,0,.25);
    color-scheme:dark;
  }
}
:root[data-theme="dark"] .mt-root,
:root[data-color-scheme="dark"] .mt-root,
[data-theme="dark"] .mt-root,
[data-color-scheme="dark"] .mt-root,
.dark .mt-root,
.mt-root[data-theme="dark"]{
  --mt-bg:var(--dsw-alias-bg-base,#0e1218);
  --mt-surface:var(--dsw-alias-bg-layer-1,#151b24);
  --mt-surface-2:var(--dsw-alias-bg-layer-2,#1b2330);
  --mt-ink:var(--dsw-alias-label-primary,#e7edf5);
  --mt-ink-2:var(--dsw-alias-label-secondary,#9ba9bd);
  --mt-ink-3:#7e8da2;
  --mt-border:var(--dsw-alias-border-l1,#2a3545);
  --mt-border-2:var(--dsw-alias-border-l2,#3d4c61);
  --mt-brand:var(--dsw-alias-brand-primary,#7aa7ff);
  --mt-brand-ink:var(--dsw-alias-bg-base,#0b1220);
  --mt-ok:var(--dsw-alias-state-success-primary,#5fd38d);
  --mt-warn:var(--dsw-alias-state-warn-primary,#f0b35c);
  --mt-err:var(--dsw-alias-state-error-primary,#ff8a80);
  --mt-on-danger:var(--dsw-alias-bg-base,#2b0908);
  --mt-shadow:0 1px 2px rgba(0,0,0,.25),0 12px 30px rgba(0,0,0,.18);
  --mt-shadow-sm:0 1px 2px rgba(0,0,0,.25);
  color-scheme:dark;
}
.mt-root *,.mt-root *::before,.mt-root *::after{box-sizing:border-box}
.mt-root button,.mt-root input,.mt-root select,.mt-root textarea{font-family:inherit}
.mt-root a{color:inherit}
.mt-svg{display:block;flex:none}
.mt-wrap{max-width:1200px;margin:0 auto;padding:26px 30px 64px}
.mt-header{display:flex;align-items:flex-start;justify-content:space-between;gap:18px;flex-wrap:wrap;margin-bottom:4px}
.mt-brand{display:flex;align-items:flex-start;gap:12px;min-width:0}
.mt-mark{width:44px;height:44px;border-radius:13px;display:grid;place-items:center;flex:none;color:var(--mt-brand);background:color-mix(in srgb,var(--mt-brand) 11%,var(--mt-surface));border:1px solid color-mix(in srgb,var(--mt-brand) 25%,var(--mt-border));box-shadow:inset 0 1px 0 color-mix(in srgb,#fff 35%,transparent)}
.mt-eyebrow{font-size:10.5px;line-height:1.2;font-weight:750;letter-spacing:.13em;color:var(--mt-brand);margin-bottom:3px}
.mt-title{margin:0;font-size:24px;line-height:1.22;font-weight:690;letter-spacing:-.02em}
.mt-sub{margin:4px 0 0;font-size:13px;color:var(--mt-ink-2);line-height:1.5}
.mt-headerSide{display:flex;flex-direction:column;align-items:flex-end;gap:9px;min-width:0}
.mt-headActions{display:flex;align-items:center;gap:8px;flex-wrap:wrap;justify-content:flex-end}
.mt-headMeta{display:flex;align-items:center;gap:10px;flex-wrap:wrap;justify-content:flex-end;font-size:12px;color:var(--mt-ink-2)}
.mt-select.mt-select--compact{height:34px;min-width:170px;max-width:280px;font-size:12.5px}
.mt-statusRow{display:flex;align-items:center;gap:7px;flex-wrap:wrap;margin-top:12px}
.mt-statusRow--end{justify-content:flex-end;margin-top:0}
.mt-pill{display:inline-flex;align-items:center;gap:5px;height:24px;padding:0 9px;border-radius:999px;font-size:11.5px;font-weight:650;line-height:1;white-space:nowrap;border:1px solid var(--mt-border);background:var(--mt-surface);color:var(--mt-ink-2);max-width:100%}
.mt-pill--ok{color:var(--mt-ok);background:color-mix(in srgb,var(--mt-ok) 9%,transparent);border-color:color-mix(in srgb,var(--mt-ok) 32%,transparent)}
.mt-pill--warn{color:var(--mt-warn);background:color-mix(in srgb,var(--mt-warn) 9%,transparent);border-color:color-mix(in srgb,var(--mt-warn) 34%,transparent)}
.mt-pill--err{color:var(--mt-err);background:color-mix(in srgb,var(--mt-err) 9%,transparent);border-color:color-mix(in srgb,var(--mt-err) 34%,transparent)}
.mt-pill--brand{color:var(--mt-brand);background:color-mix(in srgb,var(--mt-brand) 9%,transparent);border-color:color-mix(in srgb,var(--mt-brand) 32%,transparent)}
.mt-pill--dim{color:var(--mt-ink-2);background:var(--mt-surface-2);border-color:var(--mt-border)}
.mt-pill--sm{height:21px;padding:0 7px;font-size:11px}
.mt-dot{width:7px;height:7px;border-radius:50%;background:currentColor;flex:none}
.mt-dot--pulse{animation:mt-pulse 2.2s ease-in-out infinite}
.mt-btn{appearance:none;border:1px solid var(--mt-border-2);background:var(--mt-surface);color:var(--mt-ink);font-size:13px;font-weight:630;height:34px;padding:0 12px;border-radius:9px;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:6px;white-space:nowrap;text-decoration:none;transition:background .15s,border-color .15s,color .15s,box-shadow .15s;box-shadow:var(--mt-shadow-sm)}
.mt-btn:hover:not(:disabled){border-color:color-mix(in srgb,var(--mt-brand) 48%,var(--mt-border-2));background:var(--mt-surface-2)}
.mt-btn:focus-visible,.mt-tab:focus-visible,.mt-chip:focus-visible,.mt-input:focus-visible,.mt-select:focus-visible,.mt-textarea:focus-visible,.mt-link:focus-visible,.mt-x:focus-visible,.mt-advanced summary:focus-visible{outline:2px solid var(--mt-brand);outline-offset:2px}
.mt-btn:disabled{opacity:.5;cursor:not-allowed;box-shadow:none}
.mt-btn--primary{background:var(--mt-brand);border-color:var(--mt-brand);color:var(--mt-brand-ink)}
.mt-btn--primary:hover:not(:disabled){background:color-mix(in srgb,var(--mt-brand) 88%,var(--mt-ink));border-color:color-mix(in srgb,var(--mt-brand) 88%,var(--mt-ink))}
.mt-btn--danger{color:var(--mt-err);border-color:color-mix(in srgb,var(--mt-err) 34%,var(--mt-border));background:color-mix(in srgb,var(--mt-err) 6%,var(--mt-surface))}
.mt-btn--danger:hover:not(:disabled){background:color-mix(in srgb,var(--mt-err) 12%,var(--mt-surface));border-color:color-mix(in srgb,var(--mt-err) 52%,var(--mt-border))}
.mt-btn--dangerSolid{background:var(--mt-err);border-color:var(--mt-err);color:var(--mt-on-danger)}
.mt-btn--dangerSolid:hover:not(:disabled){background:color-mix(in srgb,var(--mt-err) 88%,var(--mt-ink));border-color:color-mix(in srgb,var(--mt-err) 88%,var(--mt-ink))}
.mt-btn--ghost{border-color:transparent;background:transparent;box-shadow:none;color:var(--mt-ink-2)}
.mt-btn--ghost:hover:not(:disabled){color:var(--mt-ink);background:var(--mt-surface-2);border-color:transparent}
.mt-btn--sm{height:28px;padding:0 9px;font-size:12px;border-radius:7px}
.mt-btn--icon{width:32px;height:32px;padding:0}
.mt-x{appearance:none;border:0;background:transparent;color:var(--mt-ink-2);cursor:pointer;width:26px;height:26px;border-radius:6px;display:inline-grid;place-items:center;flex:none;padding:0}
.mt-x:hover{color:var(--mt-ink);background:var(--mt-surface-2)}
.mt-link{color:var(--mt-brand);text-decoration:none;font-weight:620;display:inline-flex;align-items:center;gap:4px;overflow-wrap:anywhere}
.mt-link:hover{text-decoration:underline}
.mt-spinner{width:12px;height:12px;border-radius:50%;border:2px solid currentColor;border-right-color:transparent;display:inline-block;flex:none;animation:mt-spin .8s linear infinite}
.mt-tabs{display:flex;gap:2px;border-bottom:1px solid var(--mt-border);margin:20px 0 18px;overflow-x:auto;scrollbar-width:none}
.mt-tabs::-webkit-scrollbar{display:none}
.mt-tab{appearance:none;border:0;border-bottom:2px solid transparent;margin-bottom:-1px;background:transparent;color:var(--mt-ink-2);font-size:13.5px;font-weight:650;line-height:1.2;padding:10px 14px;cursor:pointer;border-radius:8px 8px 0 0;display:inline-flex;align-items:center;gap:7px;white-space:nowrap;flex:none;transition:color .15s,background .15s}
.mt-tab:hover{color:var(--mt-ink);background:color-mix(in srgb,var(--mt-surface) 55%,transparent)}
.mt-tab[aria-selected="true"]{color:var(--mt-ink);border-bottom-color:var(--mt-brand)}
.mt-tab[aria-selected="true"] .mt-tabIcon{color:var(--mt-brand)}
.mt-tabIcon{display:inline-flex;color:var(--mt-ink-3)}
.mt-count{font-size:11px;min-width:19px;height:19px;padding:0 6px;border-radius:999px;display:inline-flex;align-items:center;justify-content:center;background:var(--mt-surface-2);color:var(--mt-ink-2);font-weight:650;font-variant-numeric:tabular-nums}
.mt-banner{display:flex;align-items:flex-start;justify-content:space-between;gap:10px;padding:10px 12px;border:1px solid var(--mt-border);border-radius:11px;margin-bottom:12px;background:var(--mt-surface);font-size:13px;line-height:1.55;box-shadow:var(--mt-shadow-sm)}
.mt-bannerBody{display:flex;align-items:flex-start;gap:9px;flex:1;min-width:0;overflow-wrap:anywhere}
.mt-bannerIcon{display:inline-flex;margin-top:1px;flex:none}
.mt-bannerText{flex:1;min-width:0}
.mt-bannerTitle{font-weight:660;margin-right:4px}
.mt-banner--err{border-color:color-mix(in srgb,var(--mt-err) 34%,var(--mt-border));background:color-mix(in srgb,var(--mt-err) 6%,var(--mt-surface))}
.mt-banner--err .mt-bannerIcon,.mt-banner--err .mt-bannerTitle{color:var(--mt-err)}
.mt-banner--warn{border-color:color-mix(in srgb,var(--mt-warn) 36%,var(--mt-border));background:color-mix(in srgb,var(--mt-warn) 7%,var(--mt-surface))}
.mt-banner--warn .mt-bannerIcon,.mt-banner--warn .mt-bannerTitle{color:var(--mt-warn)}
.mt-banner--ok{border-color:color-mix(in srgb,var(--mt-ok) 32%,var(--mt-border));background:color-mix(in srgb,var(--mt-ok) 6%,var(--mt-surface))}
.mt-banner--ok .mt-bannerIcon,.mt-banner--ok .mt-bannerTitle{color:var(--mt-ok)}
.mt-banner--info{border-color:color-mix(in srgb,var(--mt-brand) 26%,var(--mt-border));background:color-mix(in srgb,var(--mt-brand) 5%,var(--mt-surface))}
.mt-banner--info .mt-bannerIcon,.mt-banner--info .mt-bannerTitle{color:var(--mt-brand)}
.mt-card{background:var(--mt-surface);border:1px solid var(--mt-border);border-radius:14px;padding:18px 20px;margin-bottom:14px;box-shadow:var(--mt-shadow)}
.mt-cardHead{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:12px}
.mt-cardTitle{font-size:15px;font-weight:665;letter-spacing:-.005em;line-height:1.35;margin:0;display:flex;align-items:center;gap:7px;flex-wrap:wrap}
.mt-cardSub{font-size:12.5px;color:var(--mt-ink-2);margin-top:3px;line-height:1.55}
.mt-muted{color:var(--mt-ink-2)}
.mt-faint{color:var(--mt-ink-3)}
.mt-small{font-size:12px}
.mt-tiny{font-size:11px}
.mt-mono{font-family:var(--mt-mono)}
.mt-strong{font-weight:650}
.mt-nowrap{white-space:nowrap}
.mt-tabular{font-variant-numeric:tabular-nums}
.mt-wrapAny{overflow-wrap:anywhere}
.mt-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.mt-row--between{justify-content:space-between}
.mt-row--end{justify-content:flex-end}
.mt-col{display:flex;flex-direction:column;gap:8px;min-width:0}
.mt-spacer{flex:1}
.mt-hr{height:1px;border:0;background:var(--mt-border);margin:14px 0}
.mt-code{font-family:var(--mt-mono);font-size:12px;padding:2px 6px;border-radius:6px;background:var(--mt-surface-2);border:1px solid var(--mt-border);overflow-wrap:anywhere}
.mt-url{display:block;font-family:var(--mt-mono);font-size:12px;line-height:1.55;padding:8px 10px;border-radius:8px;background:var(--mt-surface-2);border:1px solid var(--mt-border);color:var(--mt-ink);overflow-wrap:anywhere;word-break:break-all}
.mt-empty{text-align:center;padding:40px 22px;border:1px dashed var(--mt-border-2);border-radius:14px;background:color-mix(in srgb,var(--mt-surface) 55%,transparent)}
.mt-empty--compact{padding:20px 14px;border-radius:11px}
.mt-emptyIcon{width:46px;height:46px;border-radius:14px;display:inline-grid;place-items:center;margin-bottom:12px;background:var(--mt-surface);border:1px solid var(--mt-border);color:var(--mt-ink-2);box-shadow:var(--mt-shadow-sm)}
.mt-emptyTitle{font-size:15px;font-weight:660;margin-bottom:6px}
.mt-emptyText{font-size:13px;color:var(--mt-ink-2);max-width:590px;margin:0 auto;line-height:1.65}
.mt-emptyActions{margin-top:16px;display:flex;justify-content:center;gap:8px;flex-wrap:wrap}
.mt-loadingCard{padding:48px 24px;text-align:center;color:var(--mt-ink-2)}
.mt-loadingCard .mt-spinner{width:20px;height:20px;border-width:2.5px;margin-bottom:12px;color:var(--mt-brand)}
/* hero */
.mt-hero{padding:22px 24px;background:var(--mt-surface);background:linear-gradient(135deg,color-mix(in srgb,var(--mt-brand) 7%,var(--mt-surface)) 0%,var(--mt-surface) 48%)}
.mt-heroTop{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap;margin-bottom:6px}
.mt-heroName{margin:0;font-size:21px;line-height:1.3;font-weight:685;letter-spacing:-.015em;overflow-wrap:anywhere}
.mt-heroGrid{display:grid;grid-template-columns:minmax(0,1.3fr) minmax(240px,.8fr);gap:22px;align-items:start;margin-top:12px}
.mt-heroIntent{margin:0;font-size:13.5px;line-height:1.68;color:var(--mt-ink-2);white-space:pre-wrap;overflow-wrap:anywhere}
.mt-metaGrid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px 18px;margin-top:15px;padding-top:14px;border-top:1px solid var(--mt-border)}
.mt-metaLabel{font-size:11px;font-weight:700;letter-spacing:.05em;color:var(--mt-ink-3);margin-bottom:3px}
.mt-metaValue{font-size:13px;line-height:1.55;color:var(--mt-ink);overflow-wrap:anywhere}
.mt-metaValue .mt-pill{margin-top:2px}
.mt-northstar{position:relative;overflow:hidden;border-radius:13px;padding:16px 17px;background:var(--mt-surface);border:1px solid color-mix(in srgb,var(--mt-brand) 27%,var(--mt-border));box-shadow:0 8px 24px color-mix(in srgb,var(--mt-brand) 8%,transparent)}
.mt-northstar::after{content:"";position:absolute;right:-32px;top:-32px;width:122px;height:122px;border-radius:50%;border:1px solid color-mix(in srgb,var(--mt-brand) 20%,transparent);box-shadow:0 0 0 18px color-mix(in srgb,var(--mt-brand) 5%,transparent);pointer-events:none}
.mt-northstarInner{position:relative;z-index:1}
.mt-northstarLabel{display:flex;align-items:center;gap:6px;font-size:11.5px;font-weight:720;letter-spacing:.06em;color:var(--mt-brand);margin-bottom:7px}
.mt-northstarValue{font-size:20px;line-height:1.32;font-weight:680;letter-spacing:-.01em;overflow-wrap:anywhere}
.mt-northstarMeta{display:flex;gap:6px;flex-wrap:wrap;margin-top:9px}
.mt-northstarHint{font-size:11.5px;line-height:1.55;color:var(--mt-ink-2);margin-top:11px}
/* metrics */
.mt-metrics{display:grid;grid-template-columns:repeat(auto-fit,minmax(166px,1fr));gap:11px;margin-bottom:14px}
.mt-metric{background:var(--mt-surface);border:1px solid var(--mt-border);border-radius:12px;padding:14px 15px;box-shadow:var(--mt-shadow-sm);min-width:0}
.mt-metricLabel{font-size:12px;font-weight:650;color:var(--mt-ink-2);line-height:1.35}
.mt-metricValue{font-size:25px;font-weight:700;line-height:1.2;letter-spacing:-.025em;margin-top:7px;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
.mt-metricValue--small{font-size:19px;letter-spacing:-.01em}
.mt-metricUnit{font-size:12.5px;font-weight:600;color:var(--mt-ink-2);letter-spacing:0;margin-left:3px}
.mt-metricHint{font-size:11.5px;line-height:1.5;color:var(--mt-ink-3);margin-top:6px}
.mt-progress{height:6px;border-radius:999px;background:color-mix(in srgb,var(--mt-ink) 9%,var(--mt-surface));overflow:hidden;margin-top:8px}
.mt-progressBar{height:100%;border-radius:inherit;background:var(--mt-brand);transition:width .25s ease}
.mt-progressBar--ok{background:var(--mt-ok)}
.mt-progressBar--warn{background:var(--mt-warn)}
.mt-progressBar--err{background:var(--mt-err)}
.mt-cols{display:grid;grid-template-columns:minmax(0,1.3fr) minmax(0,.9fr);gap:14px;align-items:start}
.mt-cols>div{min-width:0}
/* timeline */
.mt-timeline{display:flex;flex-direction:column}
.mt-eventRow{display:grid;grid-template-columns:22px minmax(0,1fr) auto;gap:9px;padding:9px 0;border-bottom:1px solid color-mix(in srgb,var(--mt-border) 68%,transparent);align-items:start}
.mt-eventRow:first-child{padding-top:2px}
.mt-eventRow:last-child{border-bottom:0;padding-bottom:2px}
.mt-eventDot{width:22px;height:22px;border-radius:7px;display:grid;place-items:center;background:color-mix(in srgb,var(--mt-brand) 9%,var(--mt-surface));color:var(--mt-brand);margin-top:1px}
.mt-eventDotInner{width:6px;height:6px;border-radius:50%;background:currentColor}
.mt-eventRow--ok .mt-eventDot{color:var(--mt-ok);background:color-mix(in srgb,var(--mt-ok) 10%,var(--mt-surface))}
.mt-eventRow--warn .mt-eventDot{color:var(--mt-warn);background:color-mix(in srgb,var(--mt-warn) 10%,var(--mt-surface))}
.mt-eventRow--err .mt-eventDot{color:var(--mt-err);background:color-mix(in srgb,var(--mt-err) 10%,var(--mt-surface))}
.mt-eventRow--dim .mt-eventDot{color:var(--mt-ink-3);background:var(--mt-surface-2)}
.mt-eventTitle{font-size:13px;font-weight:640;line-height:1.45;overflow-wrap:anywhere}
.mt-eventDetail{font-size:12px;color:var(--mt-ink-2);line-height:1.5;margin-top:2px;overflow-wrap:anywhere}
.mt-eventTime{font-size:11.5px;color:var(--mt-ink-3);white-space:nowrap;padding-top:3px;font-variant-numeric:tabular-nums}
.mt-stageBox{display:flex;align-items:flex-start;gap:9px;padding:10px 12px;margin-bottom:12px;border:1px solid color-mix(in srgb,var(--mt-brand) 24%,var(--mt-border));border-radius:10px;background:color-mix(in srgb,var(--mt-brand) 5%,var(--mt-surface))}
.mt-stageIcon{display:inline-flex;color:var(--mt-brand);margin-top:1px;flex:none}
.mt-stageLabel{font-size:11px;font-weight:720;letter-spacing:.05em;color:var(--mt-brand);margin-bottom:2px}
.mt-stageText{font-size:13px;line-height:1.55;color:var(--mt-ink);overflow-wrap:anywhere}
/* budget + emergency */
.mt-budgetRow{margin-top:12px}
.mt-budgetRow:first-of-type{margin-top:2px}
.mt-budgetLabel{display:flex;justify-content:space-between;align-items:baseline;gap:8px;font-size:12.5px;flex-wrap:wrap}
.mt-budgetLabel strong{font-weight:650}
.mt-budgetNums{color:var(--mt-ink-2);font-variant-numeric:tabular-nums;font-size:12px}
.mt-emergencyCard{border-color:color-mix(in srgb,var(--mt-err) 18%,var(--mt-border));background:var(--mt-surface);background:linear-gradient(180deg,color-mix(in srgb,var(--mt-err) 4%,var(--mt-surface)),var(--mt-surface) 58%)}
.mt-emergencyDesc{font-size:12.5px;color:var(--mt-ink-2);line-height:1.6;margin:0}
.mt-emergencyActions{display:flex;gap:8px;flex-wrap:wrap;margin-top:14px}
.mt-emergencyNote{font-size:12px;line-height:1.55;color:var(--mt-ink-2);margin-top:10px}
.mt-emergencyFoot{font-size:11.5px;line-height:1.55;color:var(--mt-ink-3);margin-top:10px;padding-top:10px;border-top:1px solid var(--mt-border)}
.mt-heroEmpty{padding:38px 28px 34px;text-align:center;background:var(--mt-surface);background:linear-gradient(160deg,color-mix(in srgb,var(--mt-brand) 8%,var(--mt-surface)) 0%,var(--mt-surface) 52%)}
.mt-heroEmpty .mt-mark{width:54px;height:54px;border-radius:16px;margin:0 auto 14px}
.mt-heroEmptyTitle{font-size:20px;font-weight:685;letter-spacing:-.015em;margin:0 0 7px}
.mt-heroEmptyLead{font-size:13.5px;line-height:1.7;color:var(--mt-ink-2);max-width:650px;margin:0 auto}
.mt-steps{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;max-width:790px;margin:22px auto 0;text-align:left}
.mt-step{padding:12px 13px;border-radius:11px;background:var(--mt-surface);border:1px solid var(--mt-border);box-shadow:var(--mt-shadow-sm)}
.mt-stepNum{font-family:var(--mt-mono);font-size:11px;font-weight:700;color:var(--mt-brand)}
.mt-stepTitle{font-size:13px;font-weight:660;margin-top:4px}
.mt-stepText{font-size:12px;line-height:1.55;color:var(--mt-ink-2);margin-top:3px}
.mt-gaps{border:1px solid color-mix(in srgb,var(--mt-warn) 30%,var(--mt-border));border-radius:14px;background:color-mix(in srgb,var(--mt-warn) 6%,var(--mt-surface));padding:13px 15px;margin-bottom:14px}
.mt-gapsHead{display:flex;align-items:center;gap:7px;flex-wrap:wrap;color:var(--mt-warn);font-size:13.5px;font-weight:670}
.mt-gapsNote{font-size:12px;line-height:1.58;color:var(--mt-ink-2);margin-top:5px}
.mt-gapList{display:grid;gap:7px;margin-top:10px}
.mt-gapItem{background:var(--mt-surface);border:1px solid var(--mt-border);border-radius:10px;padding:9px 11px}
.mt-gapTitle{font-size:13px;font-weight:650;overflow-wrap:anywhere}
.mt-gapDesc{font-size:12px;line-height:1.55;color:var(--mt-ink-2);margin-top:2px;overflow-wrap:anywhere;white-space:pre-wrap}
.mt-gapMeta{font-size:11px;color:var(--mt-ink-3);margin-top:4px;display:flex;gap:10px;flex-wrap:wrap}
/* signals */
.mt-summaryGrid{display:grid;grid-template-columns:repeat(auto-fit,minmax(148px,1fr));gap:10px}
.mt-summaryCard{background:var(--mt-surface);border:1px solid var(--mt-border);border-radius:11px;padding:12px 13px;box-shadow:var(--mt-shadow-sm);min-width:0}
.mt-summaryLabel{font-size:12px;font-weight:620;color:var(--mt-ink-2);line-height:1.35}
.mt-summaryValue{font-size:22px;font-weight:700;line-height:1.2;letter-spacing:-.02em;margin-top:5px;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
.mt-summaryValue--text{font-size:17px;letter-spacing:-.01em}
.mt-summaryDetail{font-size:11px;color:var(--mt-ink-3);margin-top:4px;line-height:1.45;overflow-wrap:anywhere}
.mt-linkRows{display:flex;flex-direction:column}
.mt-linkRow{display:grid;grid-template-columns:128px minmax(0,1fr) auto;gap:10px;align-items:center;padding:9px 0;border-bottom:1px solid color-mix(in srgb,var(--mt-border) 65%,transparent)}
.mt-linkRow:last-child{border-bottom:0;padding-bottom:2px}
.mt-linkName{font-size:12px;font-weight:650;color:var(--mt-ink-2)}
.mt-linkMain{min-width:0;display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.mt-linkMain .mt-url{flex:1;min-width:180px}
.mt-privacyNote{font-size:11.5px;line-height:1.55;color:var(--mt-ink-3);margin-top:10px}
.mt-itemList{display:grid;gap:9px}
.mt-item{border:1px solid var(--mt-border);border-radius:11px;padding:13px 14px;background:var(--mt-surface);min-width:0}
.mt-itemHead{display:flex;justify-content:space-between;align-items:flex-start;gap:10px;flex-wrap:wrap}
.mt-itemTitle{font-size:14px;font-weight:650;line-height:1.45;overflow-wrap:anywhere;min-width:0;flex:1}
.mt-itemSummary{font-size:13px;line-height:1.6;color:var(--mt-ink-2);margin-top:5px;overflow-wrap:anywhere;white-space:pre-wrap}
.mt-itemMeta{display:flex;align-items:center;gap:7px;flex-wrap:wrap;margin-top:9px;font-size:11.5px;color:var(--mt-ink-3)}
.mt-tag{display:inline-flex;align-items:center;gap:4px;height:23px;padding:0 7px;border-radius:6px;border:1px solid var(--mt-border);background:var(--mt-surface-2);color:var(--mt-ink-2);font-size:11.5px;font-weight:600;white-space:nowrap}
.mt-hypothesis{border-left:2px solid color-mix(in srgb,var(--mt-brand) 42%,var(--mt-border));padding-left:10px;margin-top:8px;font-size:13px;line-height:1.6;color:var(--mt-ink-2);overflow-wrap:anywhere}
.mt-hypothesisLabel{font-size:11px;font-weight:700;letter-spacing:.04em;color:var(--mt-ink-3);display:block;margin-bottom:2px}
/* tasks board */
.mt-taskTools{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:13px}
.mt-search{display:flex;align-items:center;gap:6px;flex:1 1 260px;max-width:430px;min-width:200px}
.mt-search .mt-input{flex:1;min-width:0}
.mt-board{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;align-items:start;margin-bottom:16px}
.mt-column{background:color-mix(in srgb,var(--mt-surface-2) 58%,transparent);border:1px solid var(--mt-border);border-radius:13px;padding:9px;min-width:0;display:flex;flex-direction:column;gap:8px}
.mt-columnHead{display:flex;align-items:center;gap:7px;padding:3px 3px 4px}
.mt-columnDot{width:7px;height:7px;border-radius:50%;background:var(--mt-ink-3);flex:none}
.mt-column--implementing .mt-columnDot{background:var(--mt-brand)}
.mt-column--verifying .mt-columnDot{background:var(--mt-brand);box-shadow:0 0 0 3px color-mix(in srgb,var(--mt-brand) 15%,transparent)}
.mt-column--readyToRelease .mt-columnDot{background:var(--mt-warn)}
.mt-column--done .mt-columnDot{background:var(--mt-ok)}
.mt-column--attention .mt-columnDot{background:var(--mt-err)}
.mt-columnTitle{font-size:12px;font-weight:720;letter-spacing:.02em;color:var(--mt-ink-2)}
.mt-column .mt-count{margin-left:auto}
.mt-columnEmpty{border:1px dashed var(--mt-border-2);border-radius:9px;padding:15px 8px;text-align:center;font-size:12px;color:var(--mt-ink-3)}
.mt-taskCard{background:var(--mt-surface);border:1px solid var(--mt-border);border-radius:10px;padding:10px 11px;box-shadow:var(--mt-shadow-sm);min-width:0}
.mt-taskTop{display:flex;align-items:flex-start;justify-content:space-between;gap:6px}
.mt-taskTitle{font-size:13px;font-weight:650;line-height:1.48;overflow-wrap:anywhere;min-width:0;flex:1}
.mt-taskMeta{display:flex;align-items:center;gap:5px;flex-wrap:wrap;margin-top:7px}
.mt-taskMetaText{font-size:11.5px;color:var(--mt-ink-2);white-space:nowrap}
.mt-taskError{margin-top:7px;padding:6px 8px;border-radius:7px;border:1px solid color-mix(in srgb,var(--mt-err) 20%,transparent);background:color-mix(in srgb,var(--mt-err) 7%,transparent);color:var(--mt-err);font-size:11.5px;line-height:1.48;overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
.mt-taskFoot{display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap;margin-top:9px}
.mt-taskUpdates{font-size:11px;color:var(--mt-ink-3);white-space:nowrap}
.mt-changesList{display:flex;flex-direction:column}
.mt-changeRow{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:11px 0;border-bottom:1px solid color-mix(in srgb,var(--mt-border) 68%,transparent)}
.mt-changeRow:first-child{padding-top:2px}
.mt-changeRow:last-child{border-bottom:0;padding-bottom:2px}
.mt-changeMain{flex:1 1 300px;min-width:0}
.mt-changeTitle{display:flex;align-items:center;gap:6px;flex-wrap:wrap;font-size:13px;font-weight:650;overflow-wrap:anywhere}
.mt-changeSub{font-size:11.5px;color:var(--mt-ink-3);margin-top:4px;display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.mt-files{display:flex;flex-wrap:wrap;gap:5px;margin-top:7px}
.mt-fileChip{font-family:var(--mt-mono);font-size:11px;line-height:1.35;padding:3px 6px;border-radius:6px;background:var(--mt-surface-2);border:1px solid var(--mt-border);color:var(--mt-ink-2);max-width:100%;overflow-wrap:anywhere}
.mt-fileChip strong{font-weight:650;color:var(--mt-ok);margin-left:4px}
.mt-fileChip del{text-decoration:none;color:var(--mt-err);margin-left:3px}
.mt-diffStat{font-family:var(--mt-mono);font-size:11.5px;line-height:1.55;color:var(--mt-ink-2);white-space:pre-wrap;overflow-wrap:anywhere;background:var(--mt-surface-2);border:1px solid var(--mt-border);border-radius:8px;padding:8px 10px;margin-top:7px;max-height:160px;overflow:auto}
/* forms */
.mt-formSectionHead{margin-bottom:14px}
.mt-formSectionTitle{font-size:15px;font-weight:665;margin:0;display:flex;align-items:center;gap:7px}
.mt-formSectionHint{font-size:12.5px;color:var(--mt-ink-2);line-height:1.55;margin:4px 0 0}
.mt-formGrid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px 16px}
.mt-field{display:flex;flex-direction:column;gap:5px;min-width:0}
.mt-field--full{grid-column:1/-1}
.mt-label{font-size:12.5px;font-weight:650;color:var(--mt-ink);line-height:1.4}
.mt-req{color:var(--mt-err);margin-left:2px}
.mt-hint{font-size:12px;line-height:1.5;color:var(--mt-ink-2);overflow-wrap:anywhere}
.mt-fieldError{font-size:12px;line-height:1.45;color:var(--mt-err);display:flex;align-items:flex-start;gap:4px;overflow-wrap:anywhere}
.mt-input,.mt-select,.mt-textarea{width:100%;border:1px solid var(--mt-border-2);border-radius:9px;background:var(--mt-surface);color:var(--mt-ink);font-size:13.5px;outline:none;min-width:0;box-shadow:inset 0 1px 1px color-mix(in srgb,var(--mt-ink) 4%,transparent);transition:border-color .15s,box-shadow .15s}
.mt-input,.mt-select{height:38px;padding:0 11px}
.mt-textarea{padding:9px 11px;min-height:90px;line-height:1.6;resize:vertical}
.mt-textarea--short{min-height:68px}
.mt-input::placeholder,.mt-textarea::placeholder{color:var(--mt-ink-3);opacity:1}
.mt-input:focus,.mt-select:focus,.mt-textarea:focus{border-color:var(--mt-brand);box-shadow:0 0 0 3px color-mix(in srgb,var(--mt-brand) 14%,transparent)}
.mt-input[aria-invalid="true"],.mt-select[aria-invalid="true"],.mt-textarea[aria-invalid="true"]{border-color:var(--mt-err);box-shadow:0 0 0 3px color-mix(in srgb,var(--mt-err) 11%,transparent)}
.mt-input:disabled,.mt-select:disabled,.mt-textarea:disabled{opacity:.6;background:var(--mt-surface-2);cursor:not-allowed}
.mt-advanced{background:var(--mt-surface);border:1px solid var(--mt-border);border-radius:14px;margin-bottom:14px;box-shadow:var(--mt-shadow);overflow:hidden}
.mt-advanced>summary{list-style:none;cursor:pointer;padding:15px 18px;display:flex;align-items:center;gap:10px;user-select:none}
.mt-advanced>summary::-webkit-details-marker{display:none}
.mt-advanced>summary:hover{background:color-mix(in srgb,var(--mt-surface-2) 48%,transparent)}
.mt-advancedIcon{color:var(--mt-brand);display:inline-flex}
.mt-advancedSummary{flex:1;min-width:0}
.mt-advancedTitle{font-size:14px;font-weight:660;line-height:1.4}
.mt-advancedSub{font-size:12px;color:var(--mt-ink-2);line-height:1.5;margin-top:2px;overflow-wrap:anywhere}
.mt-chevron{color:var(--mt-ink-3);display:inline-flex;transition:transform .18s ease}
.mt-advanced[open] .mt-chevron{transform:rotate(90deg)}
.mt-advancedBody{padding:16px 18px 18px;border-top:1px solid var(--mt-border)}
.mt-advancedHint{font-size:12px;line-height:1.58;color:var(--mt-ink-2);background:var(--mt-surface-2);border:1px solid var(--mt-border);border-radius:9px;padding:9px 11px;margin-bottom:14px}
.mt-formActions{display:flex;align-items:center;justify-content:flex-end;gap:8px;flex-wrap:wrap;margin:2px 0 14px}
.mt-formActionsHint{font-size:12px;color:var(--mt-ink-2);margin-right:auto;line-height:1.5}
.mt-demoCard{display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap;padding:14px 16px;margin-bottom:14px;border-radius:12px;border:1px dashed color-mix(in srgb,var(--mt-brand) 36%,var(--mt-border));background:color-mix(in srgb,var(--mt-brand) 4%,var(--mt-surface));box-shadow:none}
.mt-demoText{flex:1;min-width:220px}
.mt-demoTitle{font-size:13.5px;font-weight:660;display:flex;align-items:center;gap:6px}
.mt-demoDesc{font-size:12px;line-height:1.55;color:var(--mt-ink-2);margin-top:3px}
.mt-checks{background:var(--mt-surface);border:1px solid var(--mt-border);border-radius:14px;padding:18px 20px;margin-bottom:14px;box-shadow:var(--mt-shadow)}
.mt-checksHead{display:flex;align-items:flex-start;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:10px}
.mt-checkSummary{font-size:12px;color:var(--mt-ink-2);margin-top:4px}
.mt-checkList{display:grid;gap:6px;margin-top:10px}
.mt-checkRow{display:grid;grid-template-columns:22px minmax(0,1fr) auto;gap:9px;align-items:start;padding:9px 10px;border:1px solid var(--mt-border);border-radius:10px;background:var(--mt-surface)}
.mt-checkRow--warn{border-color:color-mix(in srgb,var(--mt-warn) 30%,var(--mt-border));background:color-mix(in srgb,var(--mt-warn) 5%,var(--mt-surface))}
.mt-checkRow--fail{border-color:color-mix(in srgb,var(--mt-err) 30%,var(--mt-border));background:color-mix(in srgb,var(--mt-err) 5%,var(--mt-surface))}
.mt-checkIcon{width:22px;height:22px;border-radius:50%;display:grid;place-items:center;flex:none;margin-top:1px;background:var(--mt-surface-2);color:var(--mt-ink-2)}
.mt-checkIcon--pass{background:color-mix(in srgb,var(--mt-ok) 12%,transparent);color:var(--mt-ok)}
.mt-checkIcon--warn{background:color-mix(in srgb,var(--mt-warn) 13%,transparent);color:var(--mt-warn)}
.mt-checkIcon--fail{background:color-mix(in srgb,var(--mt-err) 12%,transparent);color:var(--mt-err)}
.mt-checkLabel{font-size:13px;font-weight:650;line-height:1.45;overflow-wrap:anywhere}
.mt-checkDetail{font-size:12px;color:var(--mt-ink-2);line-height:1.5;margin-top:2px;overflow-wrap:anywhere;white-space:pre-wrap}
.mt-createdSummary{font-size:13px;line-height:1.6;color:var(--mt-ink-2);margin:0 0 10px;overflow-wrap:anywhere}
.mt-createdSummary strong{color:var(--mt-ink)}
.mt-checkActions{display:flex;align-items:center;justify-content:flex-end;gap:8px;flex-wrap:wrap;margin-top:14px}
.mt-checkHint{font-size:12px;line-height:1.5;color:var(--mt-ink-2);margin-right:auto;max-width:520px}
/* modal */
.mt-backdrop{position:fixed;inset:0;z-index:1400;background:rgba(8,12,20,.55);display:flex;align-items:center;justify-content:center;padding:24px;backdrop-filter:blur(2px)}
.mt-modal{width:min(500px,100%);max-height:calc(100vh - 48px);overflow:auto;background:var(--mt-surface);color:var(--mt-ink);border:1px solid var(--mt-border-2);border-radius:16px;padding:20px 22px;box-shadow:0 24px 72px rgba(0,0,0,.32);outline:none}
.mt-modal--wide{width:min(840px,100%)}
.mt-modalHead{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;margin-bottom:8px}
.mt-modalTitle{margin:0;font-size:17px;font-weight:685;letter-spacing:-.01em;line-height:1.4;overflow-wrap:anywhere}
.mt-modalSub{font-size:12px;color:var(--mt-ink-2);margin-top:3px;overflow-wrap:anywhere}
.mt-modalText{font-size:13px;line-height:1.68;color:var(--mt-ink-2);margin:4px 0 0;white-space:pre-wrap;overflow-wrap:anywhere}
.mt-modalActions{display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap;margin-top:18px}
.mt-evidenceMeta{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:8px}
.mt-evidenceMetaItem{background:var(--mt-surface-2);border:1px solid var(--mt-border);border-radius:9px;padding:8px 9px;min-width:0}
.mt-evidenceMetaLabel{font-size:10.5px;font-weight:700;letter-spacing:.04em;color:var(--mt-ink-3);margin-bottom:2px}
.mt-evidenceMetaValue{font-size:12px;line-height:1.45;color:var(--mt-ink);overflow-wrap:anywhere}
.mt-evidenceBlock{margin-top:16px;min-width:0}
.mt-evidenceTitle{font-size:11.5px;font-weight:720;letter-spacing:.05em;color:var(--mt-ink-2);margin:0 0 7px;display:flex;align-items:center;gap:6px}
.mt-evidenceText{font-size:13px;line-height:1.65;color:var(--mt-ink);white-space:pre-wrap;overflow-wrap:anywhere;margin:0}
.mt-criterionList{list-style:none;padding:0;margin:0;display:grid;gap:7px}
.mt-criterion{display:grid;grid-template-columns:21px minmax(0,1fr);gap:8px;align-items:start}
.mt-criterionIndex{width:21px;height:21px;border-radius:6px;display:grid;place-items:center;font-family:var(--mt-mono);font-size:10.5px;font-weight:700;color:var(--mt-ink-2);background:var(--mt-surface-2);border:1px solid var(--mt-border);margin-top:1px}
.mt-criterionText{font-size:13px;line-height:1.55;overflow-wrap:anywhere}
.mt-criterionVerify{font-size:11.5px;line-height:1.5;color:var(--mt-ink-3);margin-top:2px;overflow-wrap:anywhere}
.mt-subCard{border:1px solid var(--mt-border);border-radius:10px;padding:10px 11px;background:color-mix(in srgb,var(--mt-surface-2) 36%,var(--mt-surface));margin-top:8px;min-width:0}
.mt-subCard:first-of-type{margin-top:0}
.mt-gate{border:1px solid var(--mt-border);border-radius:9px;padding:9px 10px;background:var(--mt-surface);margin-top:6px;min-width:0}
.mt-gate:first-of-type{margin-top:0}
.mt-gateHead{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.mt-gateLabel{font-size:12.5px;font-weight:650;line-height:1.45;overflow-wrap:anywhere;min-width:0;flex:1}
.mt-gateDetail{font-size:12px;line-height:1.55;color:var(--mt-ink-2);margin-top:4px;white-space:pre-wrap;overflow-wrap:anywhere;max-height:150px;overflow:auto}
.mt-gateMeta{font-size:11px;color:var(--mt-ink-3);margin-top:4px;display:flex;gap:8px;flex-wrap:wrap}
.mt-errorBox{border:1px solid color-mix(in srgb,var(--mt-err) 28%,var(--mt-border));background:color-mix(in srgb,var(--mt-err) 6%,var(--mt-surface));border-radius:9px;padding:9px 11px;font-size:12.5px;line-height:1.6;white-space:pre-wrap;overflow-wrap:anywhere}
.mt-errorBoxTitle{display:block;font-weight:660;color:var(--mt-err);margin-bottom:2px}
.mt-evidenceEmpty{font-size:12.5px;color:var(--mt-ink-2);line-height:1.55;margin:0}
.mt-srOnly{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
@keyframes mt-spin{to{transform:rotate(360deg)}}
@keyframes mt-pulse{0%,100%{opacity:1}50%{opacity:.45}}
@media (max-width:980px){
  .mt-board{grid-template-columns:repeat(2,minmax(0,1fr))}
  .mt-cols{grid-template-columns:1fr}
}
@media (max-width:820px){
  .mt-heroGrid{grid-template-columns:1fr}
  .mt-steps{grid-template-columns:1fr}
  .mt-headerSide{align-items:flex-start;width:100%}
  .mt-headActions,.mt-headMeta{justify-content:flex-start}
}
@media (max-width:680px){
  .mt-wrap{padding:18px 15px 48px}
  .mt-title{font-size:22px}
  .mt-card,.mt-checks,.mt-hero{padding:15px 14px}
  .mt-formGrid{grid-template-columns:1fr}
  .mt-board{grid-template-columns:1fr}
  .mt-metaGrid{grid-template-columns:1fr}
  .mt-linkRow{grid-template-columns:1fr;gap:5px}
  .mt-tab{padding:9px 10px;font-size:13px}
  .mt-backdrop{padding:12px}
  .mt-modal{padding:17px 15px;max-height:calc(100vh - 24px)}
  .mt-formActions .mt-btn{flex:1 1 auto}
  .mt-eventRow{grid-template-columns:22px minmax(0,1fr)}
  .mt-eventTime{grid-column:2;padding-top:0}
}
@media (prefers-reduced-motion:reduce){
  .mt-root *,.mt-root *::before,.mt-root *::after{animation-duration:.001ms !important;animation-iteration-count:1 !important;transition-duration:.001ms !important}
}
`

    function hasKey(dict, key) {
      return Object.prototype.hasOwnProperty.call(dict, key)
    }

    function makeTranslator(provided) {
      return function translate(key) {
        let value
        if (typeof provided === 'function') {
          try { value = provided(key) } catch { value = undefined }
        }
        if (value === undefined || value === null || value === '') value = zh[key]
        if (value === undefined || value === null) value = en[key]
        return value === undefined || value === null ? key : String(value)
      }
    }

    function formatText(template, vars) {
      return String(template).replace(/\{(\w+)\}/g, (_, key) => vars && vars[key] !== undefined && vars[key] !== null ? String(vars[key]) : '')
    }

    function tpl(t, key, vars) {
      const value = t(key)
      return formatText(value === undefined || value === null ? key : value, vars)
    }

    function asArray(value) {
      return Array.isArray(value) ? value : []
    }

    function firstNumber() {
      for (let i = 0; i < arguments.length; i += 1) {
        const value = arguments[i]
        if (value !== null && value !== undefined && value !== '' && typeof value !== 'boolean') {
          const n = Number(value)
          if (Number.isFinite(n)) return n
        }
      }
      return null
    }

    function formatNumber(value, digits) {
      if (value === null || value === undefined || value === '') return '—'
      const n = Number(value)
      if (!Number.isFinite(n)) return String(value)
      const opts = digits !== undefined ? { maximumFractionDigits: digits } : { maximumFractionDigits: 2 }
      try { return n.toLocaleString(undefined, opts) } catch { return String(n) }
    }

    function formatPercentRatio(value) {
      if (value === null || value === undefined || value === '') return null
      const n = Number(value)
      if (!Number.isFinite(n)) return null
      const pct = n <= 1 ? n * 100 : n
      return Math.round(Math.max(0, Math.min(100, pct)) * 10) / 10
    }

    function clampPercent(value) {
      if (value === null || value === undefined || value === '') return null
      const n = Number(value)
      if (!Number.isFinite(n)) return null
      return Math.max(0, Math.min(100, Math.round(n * 10) / 10))
    }

    function shortSha(value, length) {
      const text = String(value || '')
      if (!text) return ''
      const len = length || 7
      return text.length > len ? text.slice(0, len) : text
    }

    function shortId(value) {
      const text = String(value || '')
      if (text.length <= 18) return text
      return text.slice(0, 10) + '…' + text.slice(-4)
    }

    function parseTime(value) {
      if (value === null || value === undefined || value === '') return NaN
      if (typeof value === 'number') return value < 1e12 ? value * 1000 : value
      const time = Date.parse(String(value))
      return Number.isFinite(time) ? time : NaN
    }

    function fullTime(value) {
      if (value === null || value === undefined || value === '') return ''
      const time = parseTime(value)
      if (!Number.isFinite(time)) return String(value)
      try { return new Date(time).toLocaleString() } catch { return new Date(time).toISOString() }
    }

    function relativeTime(value, t) {
      if (!value) return t('common.never')
      const time = parseTime(value)
      if (!Number.isFinite(time)) return String(value)
      const diff = Math.max(0, Date.now() - time)
      if (diff < 45000) return t('time.justNow')
      const minutes = Math.floor(diff / 60000)
      if (minutes < 60) return tpl(t, 'time.minutesAgo', { n: Math.max(1, minutes) })
      const hours = Math.floor(minutes / 60)
      if (hours < 24) return tpl(t, 'time.hoursAgo', { n: hours })
      return tpl(t, 'time.daysAgo', { n: Math.floor(hours / 24) })
    }

    function hasChinese(text) {
      return /[\u3400-\u9fff]/.test(String(text || ''))
    }

    function humanError(res, t) {
      const code = res && res.code ? String(res.code) : ''
      const message = res && res.message ? String(res.message).trim() : ''
      if (code === 'unavailable') return t('error.unavailable')
      if (code === 'transport') return message ? tpl(t, 'error.transport', { message }) : t('error.unavailable')
      if (/Mission 不存在|MISSION_NOT_FOUND/.test(message)) return t('error.missionNotFound')
      if (/已停止的 Mission|MISSION_STOPPED/.test(message)) return t('error.missionStopped')
      if (/请填写项目初心|CHARTER_INTENT_REQUIRED/.test(message)) return t('error.intentRequired')
      if (/GitHub 仓库需要 owner\/repo|CHARTER_REPO_INVALID|本地仓库需要提供绝对路径/.test(message)) return t('error.repoInvalid')
      if (/风险等级必须是 R0|POLICY_RISK_TIER/.test(message)) return t('error.riskTier')
      if (/体验入口路径不合法|CHARTER_EXPERIENCE_INVALID/.test(message)) return t('error.experienceInvalid')
      if (/立项内容不能为空|CHARTER_INVALID/.test(message)) return t('error.charterInvalid')
      if (/账本不可用|STORE_UNAVAILABLE/.test(message)) return t('error.storeUnavailable')
      if (/外部急停/.test(message)) return t('error.externalStop')
      if (message && hasChinese(message)) return message
      if (message) return tpl(t, 'error.withMessage', { message })
      return t('error.unknown')
    }

    function truthyFlag(value) {
      if (value === true) return true
      if (value === null || value === undefined || value === false) return false
      if (typeof value === 'string') return value !== '' && value !== '0' && value.toLowerCase() !== 'false'
      if (typeof value === 'object') {
        if (value.active === false || value.present === false || value.enabled === false) return false
        return value.active === true || value.present === true || value.enabled === true || Boolean(value.at || value.reason || value.file)
      }
      return Boolean(value)
    }

    function safeHttpUrl(value) {
      const text = typeof value === 'string' ? value.trim() : ''
      if (!text) return ''
      try {
        const parsed = new URL(text)
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return ''
        return parsed.href
      } catch {
        return ''
      }
    }

    function normalizeSnapshot(raw) {
      const source = raw && typeof raw === 'object' ? raw : {}
      const missions = asArray(source.missions).filter(item => item && typeof item === 'object')
      const selectedRaw = source.selectedMissionId || ''
      const configured = source.mission && typeof source.mission === 'object' ? source.mission : null
      let mission = configured
      if (!mission) mission = missions.find(item => item.id === selectedRaw) || missions[0] || null
      const config = Object.assign({ workerAdapter: '', workerIsolation: '', forgeProvider: '', experienceUrl: '', probeIngestUrl: '', tickIntervalMs: 0 }, source.config && typeof source.config === 'object' ? source.config : {})
      const runtime = Object.assign({ running: false, tickCount: 0, lastTickAt: null, lastError: '', workerAvailable: null, workerDetail: '', externalStop: false }, source.runtime && typeof source.runtime === 'object' ? source.runtime : {})
      const budget = Object.assign({ spentTokens: 0, dailyTokens: 0, spentCiMinutes: 0, dailyCiMinutes: 0, breakerState: 'closed', breakerReason: '' }, source.budget && typeof source.budget === 'object' ? source.budget : {})
      const probe = Object.assign({ snippetUrl: '', ingestUrl: '', latestSignalAt: null, eventCount: 0 }, source.probe && typeof source.probe === 'object' ? source.probe : {})
      return Object.assign({}, source, {
        now: source.now || new Date().toISOString(),
        config,
        runtime,
        missions,
        mission,
        selectedMissionId: (mission && mission.id) || selectedRaw || '',
        tasks: asArray(source.tasks),
        findings: asArray(source.findings),
        experiments: asArray(source.experiments),
        changes: asArray(source.changes),
        releases: asArray(source.releases),
        gaps: asArray(source.gaps),
        leases: asArray(source.leases),
        events: asArray(source.events),
        signalsSummary: source.signalsSummary === undefined ? {} : source.signalsSummary,
        budget,
        probe,
      })
    }

    const TASK_GROUPS = ['queued', 'implementing', 'verifying', 'readyToRelease', 'done', 'attention']
    const TASK_GROUP_TONE = { queued: 'dim', implementing: 'brand', verifying: 'brand', readyToRelease: 'warn', done: 'ok', attention: 'err' }
    const TASK_STATE_GROUPS = {
      ready: 'queued', queued: 'queued', pending: 'queued', planned: 'queued', created: 'queued', todo: 'queued', new: 'queued', retry: 'queued', scheduled: 'queued',
      building: 'implementing', implementing: 'implementing', running: 'implementing', in_progress: 'implementing', 'in-progress': 'implementing', executing: 'implementing', leased: 'implementing', claimed: 'implementing', active: 'implementing', coding: 'implementing',
      verifying: 'verifying', verification: 'verifying', validating: 'verifying', testing: 'verifying', reviewing: 'verifying', checking: 'verifying', in_verification: 'verifying',
      merge_queued: 'readyToRelease', releasing: 'readyToRelease', observing: 'readyToRelease', verified: 'readyToRelease', ready_to_release: 'readyToRelease', ready_for_release: 'readyToRelease', ready_to_merge: 'readyToRelease', awaiting_release: 'readyToRelease', publishing: 'readyToRelease', deployed: 'readyToRelease', merged: 'readyToRelease',
      closed: 'done', done: 'done', completed: 'done', delivered: 'done', delivered_internal: 'done', adopted: 'done', released: 'done',
      failed: 'attention', blocked: 'attention', parked: 'attention', cancelled: 'attention', canceled: 'attention', rejected: 'attention', error: 'attention', needs_attention: 'attention', stalled: 'attention', abandoned: 'attention', timed_out: 'attention',
    }

    function taskGroupOf(task) {
      const state = String((task && task.state) || '').toLowerCase()
      return TASK_STATE_GROUPS[state] || 'attention'
    }

    function localizedOrRaw(prefix, raw, t) {
      const value = raw === null || raw === undefined ? '' : String(raw)
      if (!value) return '—'
      const key = prefix + value
      if (hasKey(zh, key) || hasKey(en, key)) return t(key)
      return value
    }

    function taskStateLabel(state, t) {
      return localizedOrRaw('tasks.state.', state ? String(state).toLowerCase() : '', t)
    }

    function changeStateLabel(state, t) {
      return localizedOrRaw('tasks.changeState.', state ? String(state).toLowerCase() : '', t)
    }

    function changeStateTone(state) {
      const value = String(state || '').toLowerCase()
      if (value === 'rejected' || value === 'failed' || value === 'closed') return 'err'
      if (value === 'merged' || value === 'released') return 'ok'
      if (value === 'open' || value === 'committed') return 'brand'
      return 'dim'
    }

    function outcomeLabel(outcome, t) {
      if (!outcome) return '—'
      const raw = String(outcome)
      if (/^[a-z0-9_]+$/i.test(raw)) {
        const key = 'signals.outcome.' + raw.toLowerCase()
        if (hasKey(zh, key) || hasKey(en, key)) return t(key)
      }
      return raw
    }

    function outcomeTone(outcome) {
      const value = String(outcome || '').toLowerCase()
      if (value === 'adopted' || value === 'delivered_internal') return 'ok'
      if (value === 'iterate') return 'brand'
      if (value === 'rejected' || value === 'rolled_back') return 'err'
      if (value === 'inconclusive') return 'warn'
      return 'dim'
    }

    function verdictLabel(verdict, t) {
      if (!verdict) return t('releases.verdict.none')
      const raw = String(verdict)
      if (/^[a-z0-9_]+$/i.test(raw)) {
        const key = 'releases.verdict.' + raw.toLowerCase()
        if (hasKey(zh, key) || hasKey(en, key)) return t(key)
      }
      return raw
    }

    function verdictTone(verdict) {
      const value = String(verdict || '').toLowerCase()
      if (value === 'adopted') return 'ok'
      if (value === 'iterate') return 'brand'
      if (value === 'rolled_back' || value === 'rejected') return 'err'
      if (value === 'inconclusive') return 'warn'
      return 'dim'
    }

    function severityLabel(severity, t) {
      if (!severity) return t('signals.kind.other')
      return localizedOrRaw('signals.severity.', String(severity).toLowerCase(), t)
    }

    function severityTone(severity) {
      const value = String(severity || '').toLowerCase()
      if (value === 'critical' || value === 'high') return 'err'
      if (value === 'medium') return 'warn'
      if (value === 'low') return 'brand'
      return 'dim'
    }

    function findingStatusLabel(status, t) {
      return localizedOrRaw('signals.status.', String(status || '').toLowerCase(), t)
    }

    function findingStatusTone(status) {
      const value = String(status || '').toLowerCase()
      if (value === 'resolved' || value === 'closed') return 'ok'
      if (value === 'blocked') return 'warn'
      if (value === 'open') return 'brand'
      if (value === 'tasked' || value === 'triaged' || value === 'investigating') return 'brand'
      return 'dim'
    }

    function kindLabel(kind, t) {
      if (!kind) return t('signals.kind.other')
      const key = 'signals.kind.' + String(kind).toLowerCase()
      return hasKey(zh, key) || hasKey(en, key) ? t(key) : String(kind)
    }

    function experimentStatusLabel(status, t) {
      return localizedOrRaw('signals.experiment.', String(status || '').toLowerCase(), t)
    }

    function experimentStatusTone(status) {
      const value = String(status || '').toLowerCase()
      if (value === 'running') return 'brand'
      if (value === 'planned') return 'dim'
      if (value === 'decided' || value === 'closed' || value === 'learned') return 'ok'
      return 'dim'
    }

    function friendlySource(source, t) {
      const raw = String(source || '')
      if (!raw) return '—'
      if (raw === 'bootstrap') return t('tasks.source.bootstrap')
      if (raw.startsWith('finding:')) return t('tasks.source.finding')
      if (raw === 'system' || raw.startsWith('signal')) return t('tasks.source.system')
      return raw
    }

    function isolationLabel(mode, t) {
      const raw = String(mode || '')
      if (!raw) return t('isolation.unknown')
      const map = { 'same-user': 'isolation.sameUser', external: 'isolation.external', container: 'isolation.container', vm: 'isolation.vm', 'os-account': 'isolation.osAccount' }
      return map[raw] ? t(map[raw]) : raw
    }

    function isolationTone(mode) {
      const raw = String(mode || '')
      if (raw === 'same-user') return 'warn'
      if (raw === 'external' || raw === 'container' || raw === 'vm' || raw === 'os-account') return 'ok'
      return 'dim'
    }

    function breakerInfo(rawState, t) {
      const raw = String(rawState || '').toLowerCase()
      if (!raw || raw === 'closed' || raw === 'normal' || raw === 'ok' || raw === 'none' || raw === 'reset') return { label: t('overview.budget.breakerClosed'), tone: 'ok', open: false, raw }
      if (raw === 'open' || raw === 'tripped' || raw === 'halted' || raw === 'blocked' || raw === 'exceeded' || raw === 'triggered') return { label: t('overview.budget.breakerOpen'), tone: 'err', open: true, raw }
      if (raw === 'half_open' || raw === 'half-open' || raw === 'recovering') return { label: t('overview.budget.breakerHalfOpen'), tone: 'warn', open: false, raw }
      if (raw === 'warn' || raw === 'warning' || raw === 'soft') return { label: t('overview.budget.breakerWarn'), tone: 'warn', open: false, raw }
      return { label: tpl(t, 'overview.budget.breakerUnknown', { raw: rawState }), tone: 'warn', open: false, raw }
    }

    function releaseStatusInfo(release, t) {
      const status = String((release && release.status) || '').toLowerCase()
      const verdict = String((release && release.verdict) || '').toLowerCase()
      const hasRollback = Boolean(release && (release.rolledBackAt || release.rollbackAt || release.rollbackReason)) || ['rolled_back', 'rolledback', 'rolled-back', 'reverted', 'rollback'].includes(status) || verdict === 'rolled_back'
      const statusKnown = status && (hasKey(zh, 'releases.status.' + status) || hasKey(en, 'releases.status.' + status))
      const rawLabel = statusKnown ? t('releases.status.' + status) : (status || '')
      if (hasRollback) return { badge: t('releases.badge.rolledBack'), tone: 'err', statusLabel: rawLabel || t('releases.status.rolled_back') }
      if (['failed', 'failed_release', 'error'].includes(status)) return { badge: t('releases.badge.failed'), tone: 'err', statusLabel: rawLabel || status }
      if (['observing', 'canary', 'monitoring', 'rolling_out', 'deploying', 'awaiting_observation'].includes(status)) return { badge: t('releases.badge.observing'), tone: 'brand', statusLabel: rawLabel || status }
      if (['superseded', 'replaced'].includes(status)) return { badge: t('releases.badge.superseded'), tone: 'dim', statusLabel: rawLabel || status }
      if (['active', 'published', 'released', 'deployed', 'completed', 'done'].includes(status)) return { badge: t('releases.badge.published'), tone: 'ok', statusLabel: rawLabel || status }
      if (release && release.deployedAt && !status) return { badge: t('releases.badge.observing'), tone: 'brand', statusLabel: rawLabel }
      return { badge: t('releases.badge.pending'), tone: 'dim', statusLabel: rawLabel || status || t('releases.badge.pending') }
    }

    function parseNumstat(text) {
      const map = {}
      if (typeof text !== 'string' || !text.trim()) return map
      for (const line of text.split(/\r?\n/)) {
        const parts = line.split('\t')
        if (parts.length < 3) continue
        const additions = parts[0] === '-' ? null : Number(parts[0])
        const deletions = parts[1] === '-' ? null : Number(parts[1])
        let file = parts.slice(2).join('\t').trim()
        if (file.startsWith('"') && file.endsWith('"')) file = file.slice(1, -1)
        map[file] = { additions: Number.isFinite(additions) ? additions : null, deletions: Number.isFinite(deletions) ? deletions : null }
      }
      return map
    }

    function changedFilesOf(change) {
      const stats = parseNumstat(change && change.numstat)
      const raw = asArray(change && change.files)
      return raw.map(item => {
        if (typeof item === 'string') {
          const stat = stats[item] || null
          return { path: item, additions: stat ? stat.additions : null, deletions: stat ? stat.deletions : null }
        }
        if (item && typeof item === 'object') {
          const file = String(item.path || item.filename || item.file || item.name || '')
          const stat = stats[file] || null
          const additions = firstNumber(item.additions, item.added, stat && stat.additions)
          const deletions = firstNumber(item.deletions, item.deleted, stat && stat.deletions)
          return { path: file || '—', additions, deletions }
        }
        return { path: String(item), additions: null, deletions: null }
      }).filter(item => item.path)
    }

    function criterionText(item) {
      if (typeof item === 'string') return { text: item, verify: null }
      if (item && typeof item === 'object') return { text: String(item.text || item.title || item.label || ''), verify: item.verify || null }
      return { text: String(item || ''), verify: null }
    }

    function describeVerify(verify, t) {
      if (!verify) return t('tasks.evidence.verifyNone')
      if (typeof verify === 'string') return verify
      if (typeof verify !== 'object') return String(verify)
      if (verify.type === 'command') return tpl(t, 'tasks.evidence.verifyCommand', { command: verify.command || '' })
      if (verify.type === 'fileExists') return tpl(t, 'tasks.evidence.verifyFile', { path: verify.path || '' })
      if (verify.type === 'fileContains') return tpl(t, 'tasks.evidence.verifyOther', { value: 'fileContains · ' + (verify.path || '') + (verify.text ? ' · ' + verify.text : '') })
      if (verify.type === 'fileChanged') return tpl(t, 'tasks.evidence.verifyOther', { value: 'fileChanged · ' + (verify.pathPattern || '*') })
      if (verify.type) return tpl(t, 'tasks.evidence.verifyOther', { value: String(verify.type) })
      try { return tpl(t, 'tasks.evidence.verifyOther', { value: JSON.stringify(verify) }) } catch { return tpl(t, 'tasks.evidence.verifyOther', { value: String(verify) }) }
    }

    function normalizeGate(gate, fallbackLabel, extra) {
      const base = extra || {}
      if (gate === null || gate === undefined) return null
      if (typeof gate === 'string') {
        const lower = gate.toLowerCase()
        return Object.assign({ label: gate, passed: lower === 'passed' || lower === 'pass' || lower === 'ok' ? true : null, detail: '', informational: false }, base)
      }
      if (typeof gate !== 'object') return null
      let passed = null
      if (typeof gate.passed === 'boolean') passed = gate.passed
      else if (typeof gate.ok === 'boolean') passed = gate.ok
      else if (typeof gate.success === 'boolean') passed = gate.success
      else {
        const status = String(gate.status || gate.result || '').toLowerCase()
        if (['passed', 'pass', 'ok', 'success', 'succeeded', 'green'].includes(status)) passed = true
        else if (['failed', 'fail', 'error', 'rejected', 'red'].includes(status)) passed = false
      }
      const label = gate.label || gate.name || gate.title || gate.gate || gate.id || fallbackLabel || 'Gate'
      const detail = gate.detail || gate.message || gate.reason || gate.summary || gate.error || (gate.informational && gate.passed === true ? '' : '')
      return Object.assign({
        label: String(label),
        passed,
        detail: detail === null || detail === undefined ? '' : String(detail),
        exitCode: gate.exitCode,
        durationMs: gate.durationMs,
        informational: gate.informational === true,
        verifierRole: gate.verifierRole || gate.verifier || '',
        headSha: gate.headSha || '',
      }, base)
    }

    function extractGates(task, changes, t) {
      const out = []
      const pushList = (list, source, change) => {
        if (!Array.isArray(list)) {
          if (list && typeof list === 'object' && (list.passed !== undefined || list.ok !== undefined || list.status !== undefined || list.label || list.name)) list = [list]
          else return
        }
        for (const raw of list) {
          const gate = normalizeGate(raw, t('tasks.evidence.gates'), Object.assign({ source }, change ? { changeId: change.id } : {}))
          if (gate) out.push(gate)
        }
      }
      const pushEvidence = (evidence, source, change) => {
        if (!evidence || typeof evidence !== 'object') return
        if (Array.isArray(evidence.gates) && evidence.gates.length > 0) {
          pushList(evidence.gates, source, change)
        } else if (typeof evidence.passed === 'boolean') {
          const gate = normalizeGate(evidence, t('tasks.evidence.gates'), Object.assign({ source }, change ? { changeId: change.id } : {}))
          if (gate) out.push(gate)
        }
      }
      if (task) {
        pushList(task.gates, t('tasks.evidence.taskPrefix'))
        pushList(task.gateResults, t('tasks.evidence.taskPrefix'))
        pushList(task.checks, t('tasks.evidence.taskPrefix'))
        if (task.verification && typeof task.verification === 'object') pushEvidence(task.verification, t('tasks.evidence.taskPrefix'))
        if (task.evidence && typeof task.evidence === 'object') pushEvidence(task.evidence, t('tasks.evidence.taskPrefix'))
      }
      for (const change of asArray(changes)) {
        pushList(change.gates, t('tasks.changes.title'), change)
        pushList(change.gateResults, t('tasks.changes.title'), change)
        pushList(change.checks, t('tasks.changes.title'), change)
        if (change.evidence && typeof change.evidence === 'object') pushEvidence(change.evidence, t('tasks.changes.title'), change)
      }
      return out
    }

    function taskRelatedChanges(task, changes) {
      if (!task) return []
      return asArray(changes).filter(change => change && (change.taskId === task.id || (task.changeId && change.id === task.changeId)))
    }

    const EVENT_ERROR_RE = /(rolled_back|failed|blocked|parked|verification_failed|exceeded|downgraded|rejected|cancelled|canceled|error)/i
    const EVENT_OK_RE = /(launched|resumed|resting|verified|opened|merged|deployed|observed|closed|ramped|lesson\/recorded|preflight\/passed|signal\/ingested|change\/created)/i

    function eventTone(type) {
      const value = String(type || '')
      if (value === 'emergency/pause' || value === 'emergency/stop') return 'err'
      if (EVENT_ERROR_RE.test(value)) return 'err'
      if (value.includes('emergency')) return 'warn'
      if (value.startsWith('task/attempt_started') || value.startsWith('finding/') || value.startsWith('experiment/')) return 'brand'
      if (EVENT_OK_RE.test(value)) return 'ok'
      return 'brand'
    }

    function reasonText(reason, t) {
      if (!reason) return ''
      const raw = String(reason)
      const key = 'reason.' + raw
      if (hasKey(zh, key) || hasKey(en, key)) return t(key)
      return raw
    }

    function compactEventData(data) {
      if (!data || typeof data !== 'object') return ''
      const keys = Object.keys(data)
      if (keys.length === 0) return ''
      const out = []
      for (const key of keys) {
        if (out.length >= 4) break
        const value = data[key]
        if (value === null || value === undefined || typeof value === 'object' || typeof value === 'function') continue
        const text = String(value).trim()
        if (!text) continue
        out.push(key + '=' + (text.length > 48 ? text.slice(0, 47) + '…' : text))
      }
      return out.join(' · ')
    }

    function eventLabel(type, t) {
      const raw = String(type || '')
      if (!raw) return '—'
      if (hasKey(zh, 'event.' + raw) || hasKey(en, 'event.' + raw)) return t('event.' + raw)
      if (raw.startsWith('emergency/')) return t('event.emergency') + ' · ' + raw.slice('emergency/'.length)
      if (raw.startsWith('preflight/')) return t('event.preflight') + ' · ' + raw.slice('preflight/'.length)
      return raw
    }

    function eventDetail(event, t) {
      const type = String((event && event.type) || '')
      const data = event && event.data && typeof event.data === 'object' ? event.data : {}
      const parts = []
      const push = value => {
        if (value === null || value === undefined) return
        const text = String(value).trim()
        if (text) parts.push(text)
      }
      if (data.title) push(data.title)
      else if (data.name && (type.startsWith('mission/') || type.startsWith('preflight/') || type.startsWith('signal/'))) push(tpl(t, 'event.detail.name', { name: data.name }))
      if (type === 'mission/launched' && data.autonomy && typeof data.autonomy === 'object') {
        const tier = data.autonomy.maxRiskTier || (data.autonomy.currentAllowance && data.autonomy.currentAllowance.riskTier)
        if (tier) push(tpl(t, 'event.detail.risk', { tier }))
      }
      if (type === 'task/attempt_started' && data.generation !== undefined) push(tpl(t, 'event.detail.attempt', { n: data.generation }))
      if (Array.isArray(data.gates) && data.gates.length > 0) {
        const passed = data.gates.filter(gate => gate && gate.passed === true).length
        push(tpl(t, 'event.detail.gates', { passed, total: data.gates.length }))
      }
      if (data.version) push(tpl(t, 'event.detail.version', { version: data.version }))
      if (data.verdict) push(tpl(t, 'event.detail.outcome', { outcome: verdictLabel(data.verdict, t) }))
      else if (data.outcome) push(tpl(t, 'event.detail.outcome', { outcome: outcomeLabel(data.outcome, t) }))
      if (Array.isArray(data.files)) push(tpl(t, 'event.detail.files', { n: data.files.length }))
      if (type === 'finding/created') {
        if (data.kind) push(kindLabel(data.kind, t))
        if (data.evidenceCount !== undefined) push(tpl(t, 'event.detail.evidence', { n: data.evidenceCount }))
      }
      if (data.headSha) push(tpl(t, 'event.detail.head', { sha: shortSha(data.headSha) }))
      if (data.mergedSha && data.mergedSha !== data.headSha) push(tpl(t, 'event.detail.head', { sha: shortSha(data.mergedSha) }))
      if (type.startsWith('autonomy/')) {
        if (data.riskTier) push(tpl(t, 'event.detail.risk', { tier: data.riskTier }))
        if (data.exposurePercent !== undefined) push(tpl(t, 'event.detail.exposure', { percent: data.exposurePercent }))
      }
      if (type === 'budget/exceeded') {
        if (data.spentTokens !== undefined) push(formatNumber(data.spentTokens) + ' tokens')
        if (data.spentCiMinutes !== undefined) push(formatNumber(data.spentCiMinutes) + ' CI min')
      }
      if (data.failed) push(data.failed)
      if (data.reason) push(tpl(t, 'event.detail.reason', { reason: reasonText(data.reason, t) }))
      if (data.error && !data.reason) push(data.error)
      if (data.detail && data.detail !== data.reason) push(data.detail)
      if (parts.length === 0) {
        if (data.message) push(data.message)
        else if (data.summary) push(data.summary)
        else if (data.state) push(taskStateLabel(data.state, t))
        else if (data.prUrl) push(data.prUrl)
        else if (data.action) push(data.action)
        else push(compactEventData(data))
      }
      return parts.join(' · ')
    }

    const SIGNAL_KEY_MAP = {
      total: 'signals.total', count: 'signals.total', signals: 'signals.total', eventCount: 'signals.total',
      error: 'signals.error', errors: 'signals.error', errorCount: 'signals.error', error_count: 'signals.error',
      feedback: 'signals.feedback', feedbackCount: 'signals.feedback', feedback_count: 'signals.feedback',
      negativeFeedback: 'signals.negativeFeedback', negative_feedback: 'signals.negativeFeedback',
      positiveFeedback: 'signals.positiveFeedback', positive_feedback: 'signals.positiveFeedback',
      performance: 'signals.performance', perf: 'signals.performance',
      p95LatencyMs: 'signals.p95', p95_latency_ms: 'signals.p95', latency: 'signals.p95', p95: 'signals.p95',
      pageview: 'signals.pageview', pageviews: 'signals.pageview', page_view: 'signals.pageview',
      event: 'signals.event', events: 'signals.event',
      conversion: 'signals.conversion', conversions: 'signals.conversion',
      metric: 'signals.metric', metrics: 'signals.metric',
    }

    function signalLabelFor(key, fallbackLabel, t) {
      if (fallbackLabel) return String(fallbackLabel)
      const mapped = SIGNAL_KEY_MAP[key]
      if (mapped) return t(mapped)
      return String(key || t('signals.total'))
    }

    function signalSummaryCards(raw, t) {
      const cards = []
      const seen = new Set()
      const add = (key, label, value, detail) => {
        const baseKey = String(key || label || ('item' + cards.length))
        let unique = baseKey
        let i = 2
        while (seen.has(unique)) { unique = baseKey + '#' + i; i += 1 }
        seen.add(unique)
        cards.push({ key: unique, label: label || baseKey, value: value === undefined || value === null || value === '' ? '—' : String(value), detail: detail ? String(detail) : '' })
      }
      if (Array.isArray(raw)) {
        raw.forEach((item, index) => {
          if (item === null || item === undefined) return
          if (typeof item === 'number' || typeof item === 'string') { add('item' + index, t('signals.total'), String(item)); return }
          if (typeof item !== 'object') return
          const rawKey = item.key || item.type || item.name || item.metric || item.id || ('item' + index)
          const label = signalLabelFor(rawKey, item.label, t)
          if (item.count !== undefined) add(rawKey + index, label, formatNumber(item.count), item.detail || item.description)
          else if (item.total !== undefined) add(rawKey + index, label, formatNumber(item.total), item.detail || item.description)
          else if (item.value !== undefined) {
            const unit = item.unit ? ' ' + item.unit : ''
            add(rawKey + index, label, (typeof item.value === 'number' ? formatNumber(item.value, 2) : String(item.value)) + unit, item.detail || item.description)
          } else if (item.errorCount !== undefined || item.byType) {
            add(rawKey + index, t('signals.error'), formatNumber(item.errorCount || (item.byType && item.byType.error) || 0))
          } else add(rawKey + index, label, '—', item.detail || item.description)
        })
        return cards
      }
      if (!raw || typeof raw !== 'object') return cards
      const byType = raw.byType && typeof raw.byType === 'object' ? raw.byType : (raw.counts && typeof raw.counts === 'object' ? raw.counts : null)
      const total = firstNumber(raw.total, raw.count, raw.eventCount, raw.signals, raw.totalCount)
      if (total !== null) add('total', t('signals.total'), formatNumber(total))
      const errorCount = firstNumber(raw.errorCount, raw.errors, raw.error_count, byType && byType.error)
      if (errorCount !== null) add('error', t('signals.error'), formatNumber(errorCount))
      const neg = firstNumber(raw.negativeFeedback, raw.negative_feedback)
      const pos = firstNumber(raw.positiveFeedback, raw.positive_feedback)
      if (neg !== null || pos !== null) {
        if (neg !== null) add('negative', t('signals.negativeFeedback'), formatNumber(neg))
        if (pos !== null) add('positive', t('signals.positiveFeedback'), formatNumber(pos))
      } else if (byType && byType.feedback !== undefined) add('feedback', t('signals.feedback'), formatNumber(byType.feedback))
      else {
        const fb = firstNumber(raw.feedback, raw.feedbackCount, raw.feedback_count)
        if (fb !== null) add('feedback', t('signals.feedback'), formatNumber(fb))
      }
      const p95 = firstNumber(raw.p95LatencyMs, raw.p95_latency_ms, raw.p95)
      if (p95 !== null) add('p95', t('signals.p95'), formatNumber(p95, 1) + ' ' + t('unit.msShort'))
      else {
        const perf = firstNumber(raw.p95, raw.latency, raw.performance, raw.performanceCount)
        if (perf !== null) add('performance', t('signals.performance'), formatNumber(perf))
      }
      if (byType) {
        const skip = new Set(['error', 'errors', 'feedback', 'pageview', 'event', 'performance', 'conversion', 'metric'])
        if (byType.performance !== undefined && p95 !== null) add('performanceCount', t('signals.performance'), formatNumber(byType.performance))
        for (const key of Object.keys(byType)) {
          if (skip.has(key)) continue
          if (typeof byType[key] === 'number') add('type:' + key, signalLabelFor(key, '', t), formatNumber(byType[key]))
        }
        for (const key of ['pageview', 'event', 'conversion', 'metric']) {
          if (byType[key] !== undefined && typeof byType[key] === 'number') add('type:' + key, signalLabelFor(key, '', t), formatNumber(byType[key]))
        }
      }
      if (cards.length === 0) {
        for (const key of Object.keys(raw)) {
          const value = raw[key]
          if (typeof value === 'number') add(key, signalLabelFor(key, '', t), formatNumber(value))
        }
      }
      return cards
    }

    function SvgIcon(props) {
      const size = Number.isFinite(props && props.size) ? props.size : 16
      const children = props && props.children ? props.children : null
      return h('svg', {
        className: 'mt-svg' + (props && props.className ? ' ' + props.className : ''),
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
        strokeWidth: (props && props.strokeWidth) || 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true', focusable: 'false',
      }, children)
    }

    function TowerGlyph(props) {
      const size = Number.isFinite(props && props.size) ? props.size : 26
      return h(SvgIcon, { size, strokeWidth: 1.7 },
        h('circle', { cx: 12, cy: 7.3, r: 3.5 }),
        h('circle', { cx: 12, cy: 7.3, r: 1.15, fill: 'currentColor', stroke: 'none' }),
        h('path', { d: 'M8.6 11.3L6.1 17.6h11.8l-2.5-6.3' }),
        h('path', { d: 'M7.8 14.8h8.4' }),
        h('path', { d: 'M4.6 20.1h14.8' }))
    }

    function SidebarIcon(props) {
      const size = props && Number.isFinite(props.size) ? props.size : 18
      return h(SvgIcon, { size, strokeWidth: 1.65 }, h(TowerGlyphPaths))
    }

    function TowerGlyphPaths() {
      return h(React.Fragment, null,
        h('circle', { cx: 12, cy: 7.3, r: 3.5 }),
        h('circle', { cx: 12, cy: 7.3, r: 1.15, fill: 'currentColor', stroke: 'none' }),
        h('path', { d: 'M8.6 11.3L6.1 17.6h11.8l-2.5-6.3' }),
        h('path', { d: 'M7.8 14.8h8.4' }),
        h('path', { d: 'M4.6 20.1h14.8' }))
    }

    function IconRefresh(props) { return h(SvgIcon, props, h('path', { d: 'M20 11a8 8 0 0 0-14.3-4.3L4 8.5' }), h('path', { d: 'M4 4v4.5h4.5' }), h('path', { d: 'M4 13a8 8 0 0 0 14.3 4.3L20 15.5' }), h('path', { d: 'M20 20v-4.5h-4.5' })) }
    function IconPlay(props) { return h(SvgIcon, props, h('path', { d: 'M8 5.2v13.6L19 12z', fill: 'currentColor', stroke: 'none' })) }
    function IconPause(props) { return h(SvgIcon, props, h('path', { d: 'M8.5 5.5v13' }), h('path', { d: 'M15.5 5.5v13' })) }
    function IconStop(props) { return h(SvgIcon, props, h('rect', { x: 6, y: 6, width: 12, height: 12, rx: 2.2, fill: 'currentColor', stroke: 'none' })) }
    function IconTarget(props) { return h(SvgIcon, props, h('circle', { cx: 12, cy: 12, r: 7.5 }), h('circle', { cx: 12, cy: 12, r: 3.4 }), h('circle', { cx: 12, cy: 12, r: 0.9, fill: 'currentColor', stroke: 'none' })) }
    function IconCheck(props) { return h(SvgIcon, props, h('path', { d: 'M5 12.6l4.3 4.3L19 7' })) }
    function IconCheckCircle(props) { return h(SvgIcon, props, h('circle', { cx: 12, cy: 12, r: 8.5 }), h('path', { d: 'M8.2 12.4l2.7 2.7 4.9-5.4' })) }
    function IconAlert(props) { return h(SvgIcon, props, h('path', { d: 'M12 4.2l8.7 15.1H3.3z' }), h('path', { d: 'M12 9.3v4.5' }), h('circle', { cx: 12, cy: 16.5, r: 0.8, fill: 'currentColor', stroke: 'none' })) }
    function IconInfo(props) { return h(SvgIcon, props, h('circle', { cx: 12, cy: 12, r: 8.5 }), h('path', { d: 'M12 11v5' }), h('circle', { cx: 12, cy: 7.9, r: 0.9, fill: 'currentColor', stroke: 'none' })) }
    function IconX(props) { return h(SvgIcon, props, h('path', { d: 'M6 6l12 12' }), h('path', { d: 'M18 6L6 18' })) }
    function IconCopy(props) { return h(SvgIcon, props, h('rect', { x: 8, y: 8, width: 11, height: 11, rx: 2 }), h('path', { d: 'M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2' })) }
    function IconExternal(props) { return h(SvgIcon, props, h('path', { d: 'M14 4h6v6' }), h('path', { d: 'M20 4l-9 9' }), h('path', { d: 'M18 13v5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h5' })) }
    function IconChevronRight(props) { return h(SvgIcon, props, h('path', { d: 'M9 5l7 7-7 7' })) }
    function IconSearch(props) { return h(SvgIcon, props, h('circle', { cx: 11, cy: 11, r: 6.4 }), h('path', { d: 'M16 16l4.6 4.6' })) }
    function IconShield(props) { return h(SvgIcon, props, h('path', { d: 'M12 3.2l7 2.7v5.5c0 4.4-2.8 7.8-7 9.7-4.2-1.9-7-5.3-7-9.7V5.9z' }), h('path', { d: 'M9 12.2l2.2 2.2 4-4.4' })) }
    function IconClock(props) { return h(SvgIcon, props, h('circle', { cx: 12, cy: 12, r: 8.5 }), h('path', { d: 'M12 7.5V12l3 1.8' })) }
    function IconSliders(props) { return h(SvgIcon, props, h('path', { d: 'M4 7h8' }), h('path', { d: 'M16 7h4' }), h('circle', { cx: 14, cy: 7, r: 2 }), h('path', { d: 'M4 17h4' }), h('path', { d: 'M12 17h8' }), h('circle', { cx: 10, cy: 17, r: 2 })) }
    function IconInbox(props) { return h(SvgIcon, props, h('path', { d: 'M4 13l3-8h10l3 8v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z' }), h('path', { d: 'M4 13h5l1.4 2.4h3.2L15 13h5' })) }
    function IconGauge(props) { return h(SvgIcon, props, h('path', { d: 'M4.5 17a8 8 0 1 1 15 0' }), h('path', { d: 'M12 14l3.5-4' }), h('circle', { cx: 12, cy: 14, r: 1.2, fill: 'currentColor', stroke: 'none' })) }
    function IconRocket(props) { return h(SvgIcon, props, h('path', { d: 'M12 3.2c3.4 1.6 5.3 4.6 5.3 8.2l-2.1 3.1H8.8l-2.1-3.1c0-3.6 1.9-6.6 5.3-8.2z' }), h('circle', { cx: 12, cy: 9.4, r: 1.5 }), h('path', { d: 'M8.8 14.5L6.4 17l2.6.5' }), h('path', { d: 'M15.2 14.5L17.6 17l-2.6.5' }), h('path', { d: 'M10.5 18.6c.4 1.1 1 1.9 1.5 2.4.5-.5 1.1-1.3 1.5-2.4' })) }
    function IconList(props) { return h(SvgIcon, props, h('path', { d: 'M8 6h12' }), h('path', { d: 'M8 12h12' }), h('path', { d: 'M8 18h12' }), h('circle', { cx: 4, cy: 6, r: 0.9, fill: 'currentColor', stroke: 'none' }), h('circle', { cx: 4, cy: 12, r: 0.9, fill: 'currentColor', stroke: 'none' }), h('circle', { cx: 4, cy: 18, r: 0.9, fill: 'currentColor', stroke: 'none' })) }
    function IconSignal(props) { return h(SvgIcon, props, h('path', { d: 'M4 18v-4' }), h('path', { d: 'M9 18V9' }), h('path', { d: 'M14 18V6' }), h('path', { d: 'M19 18V10' })) }
    function IconLock(props) { return h(SvgIcon, props, h('rect', { x: 5, y: 10.5, width: 14, height: 9.5, rx: 2.2 }), h('path', { d: 'M8 10.5V8a4 4 0 0 1 8 0v2.5' })) }
    function IconSpark(props) { return h(SvgIcon, props, h('path', { d: 'M12 3l1.7 5.3L19 10l-5.3 1.7L12 17l-1.7-5.3L5 10l5.3-1.7z' }), h('path', { d: 'M18.5 15.5l.7 2.3 2.3.7-2.3.7-.7 2.3-.7-2.3-2.3-.7 2.3-.7z' })) }

    function Spinner() {
      return h('span', { className: 'mt-spinner', 'aria-hidden': 'true' })
    }

    function Pill(props) {
      const cls = 'mt-pill' + (props.tone ? ' mt-pill--' + props.tone : '') + (props.small ? ' mt-pill--sm' : '') + (props.className ? ' ' + props.className : '')
      return h('span', { className: cls, title: props.title || undefined },
        props.dot ? h('span', { className: 'mt-dot' + (props.pulse ? ' mt-dot--pulse' : ''), 'aria-hidden': 'true' }) : null,
        props.children)
    }

    function Banner(props) {
      const tone = props.tone || 'info'
      const icon = tone === 'ok' ? h(IconCheckCircle, { size: 16 }) : tone === 'err' || tone === 'warn' ? h(IconAlert, { size: 16 }) : h(IconInfo, { size: 16 })
      return h('div', { className: 'mt-banner mt-banner--' + tone, role: tone === 'err' ? 'alert' : 'status' },
        h('div', { className: 'mt-bannerBody' },
          h('span', { className: 'mt-bannerIcon' }, icon),
          h('div', { className: 'mt-bannerText' },
            props.title ? h('strong', { className: 'mt-bannerTitle' }, props.title) : null,
            props.text ? h('span', null, props.text) : null,
            props.children || null)),
        props.onClose ? h('button', { type: 'button', className: 'mt-x', 'aria-label': props.closeLabel || 'Close', onClick: props.onClose }, h(IconX, { size: 14 })) : null)
    }

    function Progress(props) {
      const value = Number.isFinite(Number(props.value)) ? Number(props.value) : 0
      const max = Number.isFinite(Number(props.max)) && Number(props.max) > 0 ? Number(props.max) : 0
      const pct = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0
      return h('div', {
        className: 'mt-progress', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': max || 0,
        'aria-valuenow': Math.min(value, max || value), 'aria-label': props.label || undefined,
      }, h('div', { className: 'mt-progressBar' + (props.tone ? ' mt-progressBar--' + props.tone : ''), style: { width: pct + '%' } }))
    }

    function EmptyState(props) {
      return h('div', { className: 'mt-empty' + (props.compact ? ' mt-empty--compact' : '') },
        props.icon ? h('div', { className: 'mt-emptyIcon' }, props.icon) : null,
        h('div', { className: 'mt-emptyTitle' }, props.title),
        props.text ? h('p', { className: 'mt-emptyText' }, props.text) : null,
        props.actions ? h('div', { className: 'mt-emptyActions' }, props.actions) : null)
    }

    function Field(props) {
      const child = props.children
      return h('div', { className: 'mt-field' + (props.full ? ' mt-field--full' : '') },
        h('label', { className: 'mt-label', htmlFor: props.id }, props.label, props.required ? h('span', { className: 'mt-req', 'aria-hidden': 'true' }, '*') : null),
        child,
        props.error ? h('div', { className: 'mt-fieldError', id: 'mt-err-' + props.errorKey, role: 'alert' }, h(IconAlert, { size: 13 }), h('span', null, props.error)) : null,
        props.hint ? h('div', { className: 'mt-hint', id: props.hintId || undefined }, props.hint) : null)
    }

    function CopyButton(props) {
      const copied = props.copied === true
      return h('button', {
        type: 'button', className: 'mt-btn mt-btn--sm', onClick: props.onClick,
        title: props.title || (copied ? props.t('common.copied') : props.t('common.copy')),
      }, copied ? h(IconCheck, { size: 13 }) : h(IconCopy, { size: 13 }), copied ? props.t('common.copied') : props.t('common.copy'))
    }

    function ExternalAnchor(props) {
      const href = props.href || ''
      if (!href) return h('span', { className: 'mt-muted mt-small' }, props.fallback || '')
      return h('a', { className: 'mt-link ' + (props.className || ''), href, target: '_blank', rel: 'noopener noreferrer' },
        props.children || props.label, h(IconExternal, { size: 13 }))
    }

    function ModalShell(props) {
      const dialogRef = useRef(null)
      const onCloseRef = useRef(props.onClose)
      onCloseRef.current = props.onClose
      const initialRef = props.initialFocusRef
      useEffect(() => {
        const previous = typeof document !== 'undefined' ? document.activeElement : null
        const dialog = dialogRef.current
        const initial = initialRef && initialRef.current ? initialRef.current : dialog
        if (initial && typeof initial.focus === 'function') {
          try { initial.focus({ preventScroll: true }) } catch { try { initial.focus() } catch { /* ignore */ } }
        }
        const onKeyDown = event => {
          if (event.key === 'Escape') {
            event.preventDefault()
            event.stopPropagation()
            if (typeof onCloseRef.current === 'function') onCloseRef.current()
            return
          }
          if (event.key !== 'Tab' || !dialogRef.current) return
          const nodes = dialogRef.current.querySelectorAll('button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')
          const list = Array.prototype.slice.call(nodes)
          if (list.length === 0) { event.preventDefault(); if (dialogRef.current) dialogRef.current.focus(); return }
          const first = list[0]
          const last = list[list.length - 1]
          const active = document.activeElement
          if (event.shiftKey && (active === first || active === dialogRef.current)) {
            event.preventDefault()
            try { last.focus() } catch { /* ignore */ }
          } else if (!event.shiftKey && active === last) {
            event.preventDefault()
            try { first.focus() } catch { /* ignore */ }
          }
        }
        document.addEventListener('keydown', onKeyDown, true)
        return () => {
          document.removeEventListener('keydown', onKeyDown, true)
          if (previous && previous !== document.body && typeof previous.focus === 'function') {
            try { previous.focus({ preventScroll: true }) } catch { try { previous.focus() } catch { /* ignore */ } }
          }
        }
      }, [])
      return h('div', {
        className: 'mt-backdrop',
        onClick: event => { if (event.target === event.currentTarget && typeof onCloseRef.current === 'function') onCloseRef.current() },
      }, h('div', {
        ref: dialogRef, className: 'mt-modal' + (props.wide ? ' mt-modal--wide' : ''),
        role: props.role || 'dialog', 'aria-modal': 'true', 'aria-labelledby': props.labelledBy,
        'aria-describedby': props.describedBy, tabIndex: -1,
      }, props.children))
    }

    function ConfirmDialog(props) {
      const cancelRef = useRef(null)
      const state = props.state || {}
      const disabled = props.busy === true || state.disabled === true
      return h(ModalShell, { role: 'alertdialog', labelledBy: 'mt-confirm-title', describedBy: 'mt-confirm-desc', onClose: props.onCancel, initialFocusRef: cancelRef },
        h('h2', { className: 'mt-modalTitle', id: 'mt-confirm-title' }, state.title || props.t('common.confirm')),
        h('p', { className: 'mt-modalText', id: 'mt-confirm-desc' }, state.text || ''),
        h('div', { className: 'mt-modalActions' },
          h('button', { ref: cancelRef, type: 'button', className: 'mt-btn', autoFocus: true, onClick: props.onCancel }, state.cancelLabel || props.t('common.cancel')),
          h('button', {
            type: 'button', className: 'mt-btn ' + (state.tone === 'danger' ? 'mt-btn--dangerSolid' : 'mt-btn--primary'),
            disabled, onClick: () => { if (!disabled) props.onConfirm() },
          }, state.confirmLabel || props.t('common.confirm'))))
    }

    function EventRow(props) {
      const event = props.event || {}
      const t = props.t
      const tone = eventTone(event.type)
      const detail = eventDetail(event, t)
      return h('div', { className: 'mt-eventRow mt-eventRow--' + tone },
        h('span', { className: 'mt-eventDot', 'aria-hidden': 'true' }, h('span', { className: 'mt-eventDotInner' })),
        h('div', { style: { minWidth: 0 } },
          h('div', { className: 'mt-eventTitle' }, eventLabel(event.type, t)),
          detail ? h('div', { className: 'mt-eventDetail' }, detail) : null),
        h('span', { className: 'mt-eventTime', title: fullTime(event.createdAt) }, relativeTime(event.createdAt, t)))
    }

    function GateList(props) {
      const gates = props.gates || []
      const t = props.t
      if (gates.length === 0) return h('p', { className: 'mt-evidenceEmpty' }, t('tasks.evidence.gatesEmpty'))
      return h('div', null, gates.map((gate, index) => {
        const tone = gate.passed === true ? (gate.informational ? 'brand' : 'ok') : gate.passed === false ? 'err' : 'dim'
        const label = gate.passed === true ? (gate.informational ? t('tasks.gate.informational') : t('tasks.gate.passed')) : gate.passed === false ? t('tasks.gate.failed') : t('common.unknown')
        const meta = []
        if (gate.changeId) meta.push(shortId(gate.changeId))
        if (gate.exitCode !== undefined && gate.exitCode !== null) meta.push(tpl(t, 'tasks.gate.exitCode', { code: gate.exitCode }))
        if (Number.isFinite(Number(gate.durationMs))) meta.push(tpl(t, 'tasks.gate.duration', { ms: formatNumber(gate.durationMs) }))
        if (gate.headSha) meta.push(tpl(t, 'event.detail.head', { sha: shortSha(gate.headSha) }))
        return h('div', { key: gate.id || gate.label + ':' + index, className: 'mt-gate' },
          h('div', { className: 'mt-gateHead' },
            h(Pill, { tone, small: true }, label),
            h('span', { className: 'mt-gateLabel' }, gate.label || 'Gate')),
          gate.detail ? h('div', { className: 'mt-gateDetail' }, gate.detail) : null,
          meta.length > 0 ? h('div', { className: 'mt-gateMeta' }, meta.map((item, i) => h('span', { key: i }, item))) : null)
      }))
    }

    function ChangeDetailCard(props) {
      const change = props.change || {}
      const t = props.t
      const files = changedFilesOf(change)
      const prHref = safeHttpUrl(change.prUrl)
      const evidence = change.evidence && typeof change.evidence === 'object' ? change.evidence : null
      const meta = []
      if (change.headSha) meta.push(tpl(t, 'event.detail.head', { sha: shortSha(change.headSha, 10) }))
      if (change.baseRef) meta.push('base ' + change.baseRef)
      if (change.branch) meta.push(shortId(change.branch))
      if (change.provider) meta.push(String(change.provider))
      const evidenceMeta = []
      if (evidence) {
        if (evidence.headSha) evidenceMeta.push(t('tasks.evidence.head') + ' ' + shortSha(evidence.headSha, 10))
        if (evidence.verifierRuntimeVersion) evidenceMeta.push(t('tasks.evidence.verifierVersion') + ' ' + evidence.verifierRuntimeVersion)
        if (evidence.ranAt) evidenceMeta.push(t('tasks.evidence.evidenceTime') + ' ' + fullTime(evidence.ranAt))
        if (evidence.evidenceHash) evidenceMeta.push(t('tasks.evidence.evidenceHash') + ' ' + shortSha(evidence.evidenceHash, 12))
      }
      return h('div', { className: 'mt-subCard' },
        h('div', { className: 'mt-row mt-row--between' },
          h('div', { className: 'mt-row' },
            h(Pill, { tone: changeStateTone(change.state), small: true }, changeStateLabel(change.state, t)),
            change.prState ? h(Pill, { tone: changeStateTone(change.prState), small: true }, tpl(t, 'tasks.changes.prState', { state: changeStateLabel(change.prState, t) })) : null,
            Number.isFinite(Number(change.prNumber)) ? h('span', { className: 'mt-small mt-strong' }, tpl(t, 'tasks.pr', { number: change.prNumber })) : null),
          prHref ? h(ExternalAnchor, { href: prHref, label: t('tasks.changes.openPr'), className: 'mt-small' }) : null),
        meta.length > 0 ? h('div', { className: 'mt-changeSub' }, meta.map((item, i) => h('span', { key: i }, item))) : null,
        change.prUrl ? h('div', { style: { marginTop: '6px' } }, h('span', { className: 'mt-url' }, change.prUrl)) : null,
        h('div', { className: 'mt-evidenceBlock', style: { marginTop: '10px' } },
          h('div', { className: 'mt-evidenceTitle' }, t('tasks.evidence.files')),
          files.length > 0
            ? h('div', { className: 'mt-files' }, files.map((file, index) => h('span', { key: file.path + ':' + index, className: 'mt-fileChip' },
              file.path,
              file.additions !== null ? h('strong', null, tpl(t, 'tasks.additions', { n: file.additions })) : null,
              file.deletions !== null ? h('del', null, tpl(t, 'tasks.deletions', { n: file.deletions })) : null)))
            : h('p', { className: 'mt-evidenceEmpty' }, t('tasks.changes.noFiles'))),
        change.diffStat ? h('div', { className: 'mt-evidenceBlock', style: { marginTop: '10px' } },
          h('div', { className: 'mt-evidenceTitle' }, t('tasks.evidence.diffStat')),
          h('div', { className: 'mt-diffStat' }, String(change.diffStat))) : null,
        evidenceMeta.length > 0 ? h('div', { className: 'mt-gateMeta', style: { marginTop: '9px' } }, evidenceMeta.map((item, i) => h('span', { key: i }, item))) : null,
        change.rollbackReason ? h('div', { className: 'mt-errorBox', style: { marginTop: '8px' } }, change.rollbackReason) : null)
    }

    function EvidenceDialog(props) {
      const task = props.task
      const t = props.t
      const closeRef = useRef(null)
      if (!task) return null
      const relatedChanges = asArray(props.changes)
      const relatedEvents = asArray(props.events)
      const criteria = asArray(task.acceptanceCriteria).map(criterionText)
      const gates = extractGates(task, relatedChanges, t)
      const stateTone = TASK_GROUP_TONE[taskGroupOf(task)] || 'dim'
      const metaItems = [
        { label: t('tasks.evidence.state'), node: h(Pill, { tone: stateTone, small: true }, taskStateLabel(task.state, t)) },
        { label: t('tasks.evidence.risk'), node: String(task.riskTier || '—') },
        { label: t('tasks.evidence.attemptCount'), node: formatNumber(task.attemptCount || 0) + (task.maxAttempts !== undefined ? ' / ' + formatNumber(task.maxAttempts) : '') },
        { label: t('tasks.evidence.priority'), node: formatNumber(task.priority !== undefined ? task.priority : 0) },
        { label: t('tasks.evidence.source'), node: friendlySource(task.source, t) },
        { label: t('tasks.evidence.created'), node: h('span', { title: fullTime(task.createdAt) }, relativeTime(task.createdAt, t)) },
        { label: t('tasks.evidence.updated'), node: h('span', { title: fullTime(task.updatedAt) }, relativeTime(task.updatedAt, t)) },
      ]
      if (task.outcome) metaItems.push({ label: t('tasks.evidence.verdictOutcome'), node: h(Pill, { tone: outcomeTone(task.outcome), small: true }, outcomeLabel(task.outcome, t)) })
      return h(ModalShell, { wide: true, role: 'dialog', labelledBy: 'mt-evidence-title', onClose: props.onClose, initialFocusRef: closeRef },
        h('div', { className: 'mt-modalHead' },
          h('div', { style: { minWidth: 0 } },
            h('div', { className: 'mt-eyebrow' }, t('tasks.evidence.title')),
            h('h2', { className: 'mt-modalTitle', id: 'mt-evidence-title' }, task.title || '—'),
            h('div', { className: 'mt-modalSub' }, tpl(t, 'tasks.modal.taskId', { id: task.id || '—' }))),
          h('button', { ref: closeRef, type: 'button', className: 'mt-btn mt-btn--ghost mt-btn--icon', 'aria-label': t('tasks.evidence.closeAria'), title: t('common.close'), onClick: props.onClose }, h(IconX, { size: 16 }))),
        h('div', { className: 'mt-evidenceMeta' }, metaItems.map((item, index) => h('div', { key: index, className: 'mt-evidenceMetaItem' },
          h('div', { className: 'mt-evidenceMetaLabel' }, item.label),
          h('div', { className: 'mt-evidenceMetaValue' }, item.node)))),
        h('div', { className: 'mt-evidenceBlock' },
          h('div', { className: 'mt-evidenceTitle' }, t('tasks.evidence.description')),
          h('p', { className: 'mt-evidenceText' }, task.description || t('tasks.evidence.descriptionEmpty'))),
        task.lastError ? h('div', { className: 'mt-evidenceBlock' },
          h('div', { className: 'mt-evidenceTitle' }, t('tasks.evidence.lastError')),
          h('div', { className: 'mt-errorBox' }, task.lastError)) : null,
        h('div', { className: 'mt-evidenceBlock' },
          h('div', { className: 'mt-evidenceTitle' }, t('tasks.evidence.acceptance'), h('span', { className: 'mt-count' }, String(criteria.length))),
          criteria.length > 0
            ? h('ol', { className: 'mt-criterionList' }, criteria.map((criterion, index) => h('li', { key: index, className: 'mt-criterion' },
              h('span', { className: 'mt-criterionIndex' }, String(index + 1).padStart(2, '0')),
              h('div', null,
                h('div', { className: 'mt-criterionText' }, criterion.text || '—'),
                h('div', { className: 'mt-criterionVerify' }, describeVerify(criterion.verify, t))))))
            : h('p', { className: 'mt-evidenceEmpty' }, t('tasks.evidence.acceptanceEmpty'))),
        h('div', { className: 'mt-evidenceBlock' },
          h('div', { className: 'mt-evidenceTitle' }, t('tasks.evidence.gates'), h('span', { className: 'mt-count' }, String(gates.length))),
          h(GateList, { gates, t })),
        h('div', { className: 'mt-evidenceBlock' },
          h('div', { className: 'mt-evidenceTitle' }, t('tasks.evidence.changes'), h('span', { className: 'mt-count' }, String(relatedChanges.length))),
          relatedChanges.length > 0
            ? h('div', null, relatedChanges.map((change, index) => h(ChangeDetailCard, { key: change.id || ('chg:' + index), change, t })),
              h('p', { className: 'mt-privacyNote' }, t('tasks.evidence.noPatch')))
            : h('p', { className: 'mt-evidenceEmpty' }, t('tasks.evidence.changesEmpty'))),
        h('div', { className: 'mt-evidenceBlock' },
          h('div', { className: 'mt-evidenceTitle' }, t('tasks.evidence.events'), h('span', { className: 'mt-count' }, String(relatedEvents.length))),
          relatedEvents.length > 0
            ? h('div', { className: 'mt-timeline' }, relatedEvents.map((event, index) => h(EventRow, { key: (event && event.id !== undefined ? event.id : 'evt') + ':' + index, event, t })))
            : h('p', { className: 'mt-evidenceEmpty' }, t('tasks.evidence.eventsEmpty'))),
        h('div', { className: 'mt-modalActions' },
          h('button', { type: 'button', className: 'mt-btn', onClick: props.onClose }, t('common.close'))))
    }

    const DEFAULT_FORM = {
      name: '', intent: '', targetUsers: '',
      northStarLabel: '', northStarMetric: 'core_task_success_rate', northStarUnit: '%', northStarDirection: 'increase',
      experienceDescription: '',
      repoType: 'local', repoPath: '', repoSlug: '', defaultBranch: 'main',
      initialGoal: '',
      maxRiskTier: 'R1', dailyTokens: '500000', dailyCiMinutes: '60', maxParallel: '2', maxAttemptsPerTask: '2',
    }
    const REQUIRED_FIELD_ORDER = ['name', 'intent', 'targetUsers', 'northStarLabel', 'northStarUnit', 'experienceDescription', 'repo', 'defaultBranch', 'maxRiskTier', 'dailyTokens', 'dailyCiMinutes', 'maxParallel', 'maxAttemptsPerTask']

    function defaultForm() {
      return Object.assign({}, DEFAULT_FORM)
    }

    function strictInt(raw) {
      const text = String(raw === null || raw === undefined ? '' : raw).trim()
      if (!/^\d+$/.test(text)) return NaN
      return Number(text)
    }

    function validateForm(form, t) {
      const errors = {}
      const trim = value => String(value === null || value === undefined ? '' : value).trim()
      const name = trim(form.name)
      if (!name) errors.name = t('form.error.name')
      else if (name.length > 120) errors.name = t('form.error.nameLong')
      if (!trim(form.intent)) errors.intent = t('form.error.intent')
      if (!trim(form.targetUsers)) errors.targetUsers = t('form.error.targetUsers')
      if (!trim(form.northStarLabel)) errors.northStarLabel = t('form.error.northStarLabel')
      if (!trim(form.northStarUnit)) errors.northStarUnit = t('form.error.northStarUnit')
      if (!trim(form.experienceDescription)) errors.experienceDescription = t('form.error.experienceDescription')
      if (form.repoType === 'github') {
        const slug = trim(form.repoSlug)
        if (!slug) errors.repo = t('form.error.repo')
        else if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(slug) || slug.split('/').some(part => part === '.' || part === '..')) errors.repo = t('form.error.repoGithubSlug')
      } else {
        const repoPath = trim(form.repoPath)
        if (!repoPath) errors.repo = t('form.error.repo')
        else if (!/^([A-Za-z]:[\\/]|\\\\|\/)/.test(repoPath)) errors.repo = t('form.error.repoLocalAbsolute')
      }
      if (!trim(form.defaultBranch)) errors.defaultBranch = t('form.error.defaultBranch')
      if (!['R0', 'R1', 'R2'].includes(form.maxRiskTier)) errors.maxRiskTier = t('form.error.risk')
      const dailyTokens = strictInt(form.dailyTokens)
      if (!Number.isInteger(dailyTokens) || dailyTokens < 1 || dailyTokens > 1000000000) errors.dailyTokens = t('form.error.dailyTokens')
      const dailyCiMinutes = strictInt(form.dailyCiMinutes)
      if (!Number.isInteger(dailyCiMinutes) || dailyCiMinutes < 1 || dailyCiMinutes > 100000) errors.dailyCiMinutes = t('form.error.dailyCiMinutes')
      const maxParallel = strictInt(form.maxParallel)
      if (!Number.isInteger(maxParallel) || maxParallel < 1 || maxParallel > 5) errors.maxParallel = t('form.error.maxParallel')
      const maxAttemptsPerTask = strictInt(form.maxAttemptsPerTask)
      if (!Number.isInteger(maxAttemptsPerTask) || maxAttemptsPerTask < 1 || maxAttemptsPerTask > 5) errors.maxAttemptsPerTask = t('form.error.maxAttempts')
      return errors
    }

    function buildCharterInput(form) {
      const trim = value => String(value === null || value === undefined ? '' : value).trim()
      const branch = trim(form.defaultBranch) || 'main'
      const repo = form.repoType === 'github'
        ? { provider: 'github', slug: trim(form.repoSlug), defaultBranch: branch }
        : { provider: 'local', path: trim(form.repoPath), defaultBranch: branch }
      const name = trim(form.name)
      return {
        name,
        intent: trim(form.intent),
        targetUsers: trim(form.targetUsers),
        northStar: {
          label: trim(form.northStarLabel),
          metric: trim(form.northStarMetric) || 'core_task_success_rate',
          unit: trim(form.northStarUnit),
          direction: form.northStarDirection === 'decrease' ? 'decrease' : 'increase',
        },
        experience: {
          type: 'static-site', title: name || '体验面',
          description: trim(form.experienceDescription), entryPath: 'index.html',
        },
        repo,
        initialGoal: trim(form.initialGoal),
        maxRiskTier: form.maxRiskTier,
        autonomy: { maxRiskTier: form.maxRiskTier },
        budgets: {
          dailyTokens: strictInt(form.dailyTokens),
          dailyCiMinutes: strictInt(form.dailyCiMinutes),
          maxParallel: strictInt(form.maxParallel),
          maxAttemptsPerTask: strictInt(form.maxAttemptsPerTask),
        },
      }
    }

    function normalizeChecks(checks) {
      return asArray(checks).map((check, index) => {
        const raw = check && typeof check === 'object' ? check : { label: String(check || '') }
        const rawStatus = String(raw.status || '').toLowerCase()
        let status = 'warn'
        if (['pass', 'passed', 'ok', 'success'].includes(rawStatus) || raw.ok === true) status = 'pass'
        else if (['fail', 'failed', 'error', 'blocked'].includes(rawStatus) || raw.ok === false) status = 'fail'
        else if (['warn', 'warning', 'attention'].includes(rawStatus)) status = 'warn'
        return {
          id: raw.id || ('check-' + index),
          label: raw.label || raw.name || raw.id || '—',
          status,
          detail: raw.detail === null || raw.detail === undefined ? '' : String(raw.detail),
        }
      })
    }

    function checkCounts(checks) {
      const counts = { pass: 0, warn: 0, fail: 0 }
      for (const check of asArray(checks)) if (counts[check.status] !== undefined) counts[check.status] += 1
      return counts
    }

    function missionStatusInfo(mission, runtime, externalStop, t) {
      if (externalStop) return { key: 'externalStop', label: t('status.externalStop'), tone: 'err', pulse: false }
      const status = String((mission && mission.status) || '').toLowerCase()
      if (status === 'paused') return { key: 'paused', label: t('status.paused'), tone: 'warn', pulse: false }
      if (status === 'stopped') return { key: 'stopped', label: t('status.stopped'), tone: 'dim', pulse: false }
      if (status === 'draft') return { key: 'draft', label: t('status.draft'), tone: 'brand', pulse: false }
      if (status === 'needs_setup') return { key: 'needsSetup', label: t('status.needsSetup'), tone: 'warn', pulse: false }
      if (!mission) return { key: 'idle', label: t('status.idle'), tone: 'dim', pulse: false }
      if (status === 'resting') return { key: 'resting', label: t('status.resting'), tone: 'brand', pulse: false }
      if (status === 'running') return { key: 'running', label: t('status.running'), tone: 'ok', pulse: true }
      if (status) return { key: status, label: status, tone: 'dim', pulse: false }
      return runtime && runtime.running === false
        ? { key: 'stopped', label: t('status.stopped'), tone: 'dim', pulse: false }
        : { key: 'idle', label: t('status.idle'), tone: 'dim', pulse: false }
    }

    function currentStageText(mission, tasks, changes, releases, experiments, externalStop, runtime, t) {
      if (externalStop) return t('overview.stage.externalStop')
      const status = String((mission && mission.status) || '').toLowerCase()
      if (status === 'draft') return t('overview.stage.waiting')
      if (status === 'needs_setup') return t('overview.stage.needsSetup')
      if (status === 'paused') return mission && mission.pausedReason === 'budget' ? t('overview.stage.pausedBudget') : t('overview.stage.paused')
      if (status === 'stopped') return t('overview.stage.stopped')
      if (status === 'resting') return t('overview.stage.resting')
      const phase = String((mission && (mission.phase || mission.stage)) || '').toLowerCase()
      if (phase && (hasKey(zh, 'overview.stage.' + phase) || hasKey(en, 'overview.stage.' + phase))) return t('overview.stage.' + phase)
      const taskStates = asArray(tasks).map(task => String((task && task.state) || '').toLowerCase())
      if (taskStates.includes('building') || taskStates.includes('implementing')) return t('overview.stage.building')
      if (taskStates.includes('verifying')) return t('overview.stage.verifying')
      if (taskStates.includes('merge_queued') || taskStates.includes('releasing')) return t('overview.stage.releasing')
      if (taskStates.includes('observing') || asArray(releases).some(release => String((release && release.status) || '').toLowerCase() === 'observing')) return t('overview.stage.observing')
      if (asArray(experiments).some(exp => String((exp && exp.status) || '').toLowerCase() === 'running') || taskStates.includes('ready')) return t('overview.stage.building')
      if (asArray(changes).some(change => ['open', 'committed'].includes(String((change && change.state) || '').toLowerCase()))) return t('overview.stage.verifying')
      if (runtime && runtime.running === false) return t('overview.stage.stopped')
      return t('overview.stage.running')
    }

    function sortedEventsNewest(events) {
      return asArray(events).map((event, index) => ({ event, index })).sort((a, b) => {
        const ta = parseTime(a.event && a.event.createdAt)
        const tb = parseTime(b.event && b.event.createdAt)
        const na = Number.isFinite(ta) ? ta : 0
        const nb = Number.isFinite(tb) ? tb : 0
        if (nb !== na) return nb - na
        const ida = Number(a.event && a.event.id)
        const idb = Number(b.event && b.event.id)
        if (Number.isFinite(ida) && Number.isFinite(idb) && idb !== ida) return idb - ida
        return b.index - a.index
      }).map(item => item.event)
    }

    function relatedEventsForTask(task, relatedChanges, taskEvents) {
      if (!task) return []
      const changeIds = new Set(asArray(relatedChanges).map(change => change && change.id).filter(Boolean))
      const matched = asArray(taskEvents).filter(event => {
        const data = event && event.data && typeof event.data === 'object' ? event.data : {}
        if (data.taskId === task.id) return true
        if (data.task && (data.task === task.id || data.task.id === task.id)) return true
        if (data.changeId && changeIds.has(data.changeId)) return true
        if (data.releaseId && task.releaseId && data.releaseId === task.releaseId) return true
        if (data.id === task.id && String(event.type || '').startsWith('task/')) return true
        return false
      })
      return sortedEventsNewest(matched)
    }

    function focusFirstInvalidWithErrors(errors, form) {
      const first = REQUIRED_FIELD_ORDER.find(key => errors[key])
      if (!first || typeof document === 'undefined') return
      let fieldId = 'mt-field-' + first
      if (first === 'repo') fieldId = form && form.repoType === 'github' ? 'mt-field-repoSlug' : 'mt-field-repoPath'
      const timer = setTimeout(() => {
        try {
          const el = document.getElementById(fieldId)
          if (el && typeof el.focus === 'function') el.focus()
        } catch { /* focus is best effort */ }
      }, 0)
      return timer
    }

    function GapsNotice(props) {
      const gaps = asArray(props.gaps)
      const t = props.t
      if (gaps.length === 0) return null
      return h('div', { className: 'mt-gaps', role: 'status' },
        h('div', { className: 'mt-gapsHead' },
          h(IconAlert, { size: 16 }),
          h('span', null, t('gaps.title')),
          h('span', { className: 'mt-count' }, String(gaps.length))),
        h('div', { className: 'mt-gapsNote' }, t('gaps.note')),
        h('div', { className: 'mt-gapList' }, gaps.map((gap, index) => h('div', { key: gap.id || ('gap-' + index), className: 'mt-gapItem' },
          h('div', { className: 'mt-gapTitle' }, gap.title || gap.code || ('Gap ' + (index + 1))),
          gap.description ? h('div', { className: 'mt-gapDesc' }, gap.description) : null,
          h('div', { className: 'mt-gapMeta' },
            gap.code ? h('span', { className: 'mt-mono' }, tpl(t, 'gaps.code', { code: gap.code })) : null,
            gap.createdAt ? h('span', { title: fullTime(gap.createdAt) }, tpl(t, 'gaps.created', { time: relativeTime(gap.createdAt, t) })) : null)))))
    }

    function TaskCard(props) {
      const task = props.task || {}
      const t = props.t
      const group = taskGroupOf(task)
      const tone = TASK_GROUP_TONE[group] || 'dim'
      const criteria = asArray(task.acceptanceCriteria).length
      const related = asArray(props.changes)
      const openPr = related.find(change => change && change.prUrl)
      const updated = relativeTime(task.updatedAt || task.createdAt, t)
      return h('div', { className: 'mt-taskCard' },
        h('div', { className: 'mt-taskTop' },
          h('div', { className: 'mt-taskTitle' }, task.title || '—'),
          h(Pill, { tone: tone === 'dim' ? 'dim' : tone, small: true }, taskStateLabel(task.state, t))),
        h('div', { className: 'mt-taskMeta' },
          h('span', { className: 'mt-tag' }, String(task.riskTier || '—')),
          h('span', { className: 'mt-taskMetaText' }, tpl(t, 'tasks.attempts', { n: Number(task.attemptCount) || 0 })),
          h('span', { className: 'mt-taskMetaText' }, tpl(t, 'tasks.acceptanceCount', { n: criteria })),
          task.outcome ? h(Pill, { tone: outcomeTone(task.outcome), small: true }, outcomeLabel(task.outcome, t)) : null),
        task.lastError ? h('div', { className: 'mt-taskError', title: String(task.lastError) }, String(task.lastError)) : null,
        h('div', { className: 'mt-taskFoot' },
          h('span', { className: 'mt-taskUpdates', title: fullTime(task.updatedAt || task.createdAt) }, updated),
          h('div', { className: 'mt-row' },
            openPr && safeHttpUrl(openPr.prUrl)
              ? h('a', { className: 'mt-link mt-tiny', href: safeHttpUrl(openPr.prUrl), target: '_blank', rel: 'noopener noreferrer', onClick: event => event.stopPropagation() }, openPr.prNumber ? tpl(t, 'tasks.pr', { number: openPr.prNumber }) : t('tasks.changes.openPr'), h(IconExternal, { size: 12 }))
              : openPr && (openPr.prNumber || openPr.prUrl) ? h('span', { className: 'mt-tag mt-tiny', title: openPr.prUrl || undefined }, openPr.prNumber ? tpl(t, 'tasks.pr', { number: openPr.prNumber }) : t('tasks.changes.openPr')) : null,
            h('button', {
              type: 'button', className: 'mt-btn mt-btn--sm', onClick: () => props.onOpen(task.id),
              'aria-label': tpl(t, 'tasks.viewEvidenceAria', { title: task.title || task.id || '' }),
            }, t('tasks.viewEvidence')))))
    }

    function MissionTowerPage(props) {
      const t = useMemo(() => makeTranslator(props.t), [props.t])
      const apiRef = useRef(props.api || {})
      if (props.api) apiRef.current = props.api
      const api = apiRef.current

      const [snap, setSnap] = useState(null)
      const [selectedId, setSelectedId] = useState('')
      const [tab, setTab] = useState('overview')
      const [loading, setLoading] = useState(true)
      const [bootKey, setBootKey] = useState(0)
      const [loadError, setLoadError] = useState('')
      const [pollError, setPollError] = useState('')
      const [banner, setBanner] = useState(null)
      const [busy, setBusy] = useState('')
      const [form, setForm] = useState(defaultForm)
      const [formErrors, setFormErrors] = useState({})
      const [checkResult, setCheckResult] = useState(null)
      const [confirmState, setConfirmState] = useState(null)
      const [evidenceTaskId, setEvidenceTaskId] = useState(null)
      const [taskQuery, setTaskQuery] = useState('')
      const [copiedKey, setCopiedKey] = useState('')

      const aliveRef = useRef(true)
      const busyRef = useRef('')
      const selectedIdRef = useRef('')
      const requestSeqRef = useRef(0)
      const pollInFlightRef = useRef(false)
      const copyTimerRef = useRef(null)
      const checksRef = useRef(null)

      const notify = useCallback((tone, text) => {
        if (aliveRef.current) setBanner({ tone: tone || 'info', text: String(text || '') })
      }, [])

      const applySnapshot = useCallback(raw => {
        const ns = normalizeSnapshot(raw)
        if (!aliveRef.current) return ns
        setSnap(ns)
        setLoadError('')
        const nextId = ns.selectedMissionId || (ns.mission && ns.mission.id) || ''
        if (nextId !== selectedIdRef.current) {
          selectedIdRef.current = nextId
          setSelectedId(nextId)
        }
        return ns
      }, [])

      const requestState = useCallback(async missionId => {
        const seq = ++requestSeqRef.current
        const payload = missionId ? { missionId } : {}
        const res = await api.call('state', payload)
        if (!aliveRef.current || seq !== requestSeqRef.current) return { stale: true }
        if (res && res.ok && res.value) {
          const ns = applySnapshot(res.value)
          setPollError('')
          return { ok: true, snapshot: ns }
        }
        return { ok: false, res: res || { ok: false } }
      }, [api, applySnapshot])

      const poll = useCallback(async () => {
        if (pollInFlightRef.current || !aliveRef.current) return
        pollInFlightRef.current = true
        try {
          const res = await requestState(selectedIdRef.current || '')
          if (!aliveRef.current || res.stale) return
          if (!res.ok) {
            const message = humanError(res.res, t)
            if (aliveRef.current) setPollError(message)
          }
        } catch (error) {
          if (aliveRef.current) setPollError(error && error.message ? String(error.message) : t('error.unknown'))
        } finally {
          pollInFlightRef.current = false
        }
      }, [requestState, t])

      useEffect(() => {
        aliveRef.current = true
        let active = true
        setLoading(true)
        setLoadError('')
        const seq = ++requestSeqRef.current
        ;(async () => {
          try {
            const res = await api.call('state', selectedIdRef.current ? { missionId: selectedIdRef.current } : {})
            if (!active || seq !== requestSeqRef.current) return
            if (res && res.ok && res.value) {
              applySnapshot(res.value)
              setPollError('')
              setLoadError('')
            } else {
              setLoadError(tpl(t, 'load.error', { message: humanError(res || { ok: false }, t) }))
            }
          } catch (error) {
            if (active) setLoadError(tpl(t, 'load.error', { message: error && error.message ? String(error.message) : t('error.unknown') }))
          } finally {
            if (active) setLoading(false)
          }
        })()
        const timer = setInterval(() => { void poll() }, POLL_INTERVAL_MS)
        return () => {
          active = false
          aliveRef.current = false
          clearInterval(timer)
          if (copyTimerRef.current) {
            clearTimeout(copyTimerRef.current)
            copyTimerRef.current = null
          }
        }
      }, [api, bootKey, applySnapshot, poll, t])

      useEffect(() => {
        if (!checkResult || !checkResult.stamp || !checksRef.current) return
        try {
          if (typeof checksRef.current.scrollIntoView === 'function') checksRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
        } catch { /* scrolling is best effort */ }
      }, [checkResult])

      const runBusy = useCallback(async (key, fn) => {
        if (busyRef.current) return undefined
        busyRef.current = key
        if (aliveRef.current) setBusy(key)
        try {
          return await fn()
        } catch (error) {
          const message = error && error.message ? String(error.message) : t('error.unknown')
          if (aliveRef.current) setBanner({ tone: 'err', text: hasChinese(message) ? message : tpl(t, 'error.withMessage', { message }) })
          return undefined
        } finally {
          busyRef.current = ''
          if (aliveRef.current) setBusy('')
        }
      }, [t])

      const onRefresh = useCallback(() => {
        if (busyRef.current) return
        void runBusy('refresh', async () => {
          const res = await requestState(selectedIdRef.current || '')
          if (res.stale) return
          if (!res.ok) {
            const message = tpl(t, 'banner.refreshFailed', { message: humanError(res.res, t) })
            if (aliveRef.current) {
              setBanner({ tone: 'err', text: message })
              if (!snap) setLoadError(tpl(t, 'load.error', { message: humanError(res.res, t) }))
            }
          }
        })
      }, [runBusy, requestState, t, snap])

      const onTick = useCallback(() => {
        if (busyRef.current) return
        void runBusy('tick', async () => {
          const res = await api.call('tick', {})
          if (!res || !res.ok) { if (aliveRef.current) setBanner({ tone: 'err', text: humanError(res || { ok: false }, t) }); return }
          const value = res.value && typeof res.value === 'object' ? res.value : {}
          if (value.ok === false) { if (aliveRef.current) setBanner({ tone: 'err', text: humanError({ code: value.code, message: value.message || value.error }, t) }); return }
          let ns = null
          if (Array.isArray(value.missions) || value.runtime || value.config) {
            const matchesSelection = !selectedIdRef.current || value.selectedMissionId === selectedIdRef.current || asArray(value.missions).length <= 1 || !asArray(value.missions).some(item => item.id === selectedIdRef.current)
            if (matchesSelection) ns = applySnapshot(value)
            else {
              const refreshed = await requestState(selectedIdRef.current)
              ns = refreshed.ok ? refreshed.snapshot : applySnapshot(value)
            }
          } else {
            const refreshed = await requestState(selectedIdRef.current || '')
            ns = refreshed.ok ? refreshed.snapshot : null
          }
          if (!aliveRef.current || !ns) return
          const runtime = ns.runtime || {}
          if (runtime.lastError) setBanner({ tone: 'warn', text: tpl(t, 'banner.tickWarn', { message: String(runtime.lastError) }) })
          else setBanner({ tone: 'ok', text: tpl(t, 'banner.tickDone', { n: runtime.tickCount || 0 }) })
        })
      }, [api, applySnapshot, requestState, runBusy, t])

      const patchField = useCallback((key, value) => {
        setForm(prev => Object.assign({}, prev, { [key]: value }))
        setFormErrors(prev => {
          if (!prev[key] && !(key === 'repoType' && prev.repo)) return prev
          const next = Object.assign({}, prev)
          delete next[key]
          if (key === 'repoType') delete next.repo
          return next
        })
        setCheckResult(prev => prev && prev.kind === 'preflight' ? null : prev)
      }, [])

      const validateBeforeCall = useCallback(() => {
        const errors = validateForm(form, t)
        setFormErrors(errors)
        if (Object.keys(errors).length > 0) {
          notify('err', t('banner.formInvalid'))
          focusFirstInvalidWithErrors(errors, form)
          return false
        }
        return true
      }, [form, notify, t])

      const onPreflightOnly = useCallback(() => {
        if (busyRef.current) return
        if (!validateBeforeCall()) return
        void runBusy('preflight', async () => {
          const res = await api.call('preflight', { input: buildCharterInput(form) })
          if (!aliveRef.current) return
          if (!res || !res.ok) { setBanner({ tone: 'err', text: humanError(res || { ok: false }, t) }); return }
          const value = res.value && typeof res.value === 'object' ? res.value : {}
          const checks = normalizeChecks(value.checks)
          const ready = typeof value.ready === 'boolean' ? value.ready : checks.every(check => check.status !== 'fail')
          setCheckResult({ kind: 'preflight', checks, ready, checkedAt: value.checkedAt || null, stamp: Date.now() })
          setBanner({ tone: ready ? 'ok' : 'warn', text: ready ? t('banner.preflightPass') : t('banner.preflightWarn') })
        })
      }, [api, form, runBusy, t, validateBeforeCall])

      const onCreateMission = useCallback(event => {
        if (event && typeof event.preventDefault === 'function') event.preventDefault()
        if (busyRef.current) return
        if (!validateBeforeCall()) return
        void runBusy('create', async () => {
          const res = await api.call('createMission', { input: buildCharterInput(form), launch: false })
          if (!aliveRef.current) return
          if (!res || !res.ok) { setBanner({ tone: 'err', text: humanError(res || { ok: false }, t) }); return }
          const value = res.value && typeof res.value === 'object' ? res.value : {}
          const mission = value.mission && typeof value.mission === 'object' ? value.mission : null
          const checks = normalizeChecks(value.checks)
          const ready = typeof value.ready === 'boolean' ? value.ready : checks.every(check => check.status !== 'fail')
          setCheckResult({ kind: 'created', mission, checks, ready, checkedAt: null, stamp: Date.now() })
          setBanner({ tone: ready ? 'ok' : 'warn', text: t('banner.created') })
          if (mission && mission.id) {
            const refreshed = await requestState(mission.id)
            if (refreshed && refreshed.ok && aliveRef.current) selectedIdRef.current = mission.id
          }
        })
      }, [api, form, requestState, runBusy, t, validateBeforeCall])

      const onLaunchMission = useCallback((id, opts) => {
        if (!id || busyRef.current) return Promise.resolve(false)
        return runBusy('launch', async () => {
          const res = await api.call('launchMission', { id })
          if (!aliveRef.current) return false
          if (!res || !res.ok) { setBanner({ tone: 'err', text: humanError(res || { ok: false }, t) }); return false }
          const value = res.value && typeof res.value === 'object' ? res.value : {}
          const mission = value.mission && typeof value.mission === 'object' ? value.mission : null
          const checks = normalizeChecks(value.checks)
          const ready = typeof value.ready === 'boolean' ? value.ready : checks.every(check => check.status !== 'fail')
          const missionId = (mission && mission.id) || id
          if (opts && opts.fromCreate) {
            setCheckResult(prev => prev && prev.kind === 'created' ? Object.assign({}, prev, { mission: mission || prev.mission, checks, ready, stamp: (prev.stamp || 0) + 1 }) : prev)
          }
          const refreshed = await requestState(missionId)
          if (!aliveRef.current) return false
          if (!ready) {
            setBanner({ tone: 'warn', text: t('banner.launchedNotReady') })
            return false
          }
          if (!refreshed || !refreshed.ok) {
            // Even if the follow-up read is delayed, the launch RPC succeeded; polling will catch up.
          }
          setCheckResult(null)
          setEvidenceTaskId(null)
          setTab('overview')
          setBanner({ tone: 'ok', text: t('banner.launched') })
          return true
        })
      }, [api, requestState, runBusy, t])

      const onCreateDemo = useCallback(() => {
        if (busyRef.current) return
        void runBusy('demo', async () => {
          const res = await api.call('createDemo', {})
          if (!aliveRef.current) return
          if (!res || !res.ok) { setBanner({ tone: 'err', text: humanError(res || { ok: false }, t) }); return }
          const value = res.value && typeof res.value === 'object' ? res.value : {}
          const mission = value.mission && typeof value.mission === 'object' ? value.mission : null
          const checks = normalizeChecks(value.checks)
          const ready = typeof value.ready === 'boolean' ? value.ready : checks.every(check => check.status !== 'fail')
          const id = mission && mission.id
          if (id) await requestState(id)
          if (!aliveRef.current) return
          if (!ready) {
            setCheckResult({ kind: 'created', mission, checks, ready: false, stamp: Date.now() })
            setBanner({ tone: 'warn', text: t('banner.demoNotReady') })
            return
          }
          setCheckResult(null)
          setFormErrors({})
          setEvidenceTaskId(null)
          setTab('overview')
          setBanner({ tone: 'ok', text: t('banner.demoDone') })
        })
      }, [api, requestState, runBusy, t])

      const onResetForm = useCallback(() => {
        if (busyRef.current) return
        setForm(defaultForm())
        setFormErrors({})
        setCheckResult(null)
      }, [])

      const onChangeMission = useCallback(async event => {
        const id = event && event.target ? event.target.value : ''
        if (!id || busyRef.current || id === selectedIdRef.current) return
        busyRef.current = 'switch'
        if (aliveRef.current) setBusy('switch')
        const previous = selectedIdRef.current
        selectedIdRef.current = id
        setSelectedId(id)
        setEvidenceTaskId(null)
        setTaskQuery('')
        setBanner(null)
        try {
          const res = await requestState(id)
          if (res.stale) return
          if (!res.ok) {
            selectedIdRef.current = previous
            if (aliveRef.current) {
              setSelectedId(previous)
              setBanner({ tone: 'err', text: humanError(res.res, t) })
            }
          }
        } catch (error) {
          selectedIdRef.current = previous
          if (aliveRef.current) {
            setSelectedId(previous)
            setBanner({ tone: 'err', text: tpl(t, 'error.withMessage', { message: error && error.message ? String(error.message) : t('error.unknown') }) })
          }
        } finally {
          busyRef.current = ''
          if (aliveRef.current) setBusy('')
        }
      }, [requestState, t])

      const performEmergency = useCallback((action, missionId) => {
        if (busyRef.current) return
        void runBusy(action, async () => {
          const payload = action === 'stop' ? { action: 'stop' } : { missionId, action }
          const res = await api.call('emergency', payload)
          if (!aliveRef.current) return
          if (!res || !res.ok) { setBanner({ tone: 'err', text: humanError(res || { ok: false }, t) }); return }
          const value = res.value && typeof res.value === 'object' ? res.value : null
          if (action === 'stop') {
            const refreshed = await requestState(selectedIdRef.current || '')
            if ((!refreshed || !refreshed.ok) && value) applySnapshot(value)
          } else if (value && (Array.isArray(value.missions) || value.runtime || value.config)) {
            applySnapshot(value)
          } else {
            const refreshed = await requestState(selectedIdRef.current || (value && value.id) || '')
            if ((!refreshed || !refreshed.ok) && value) applySnapshot(value)
          }
          if (!aliveRef.current) return
          const key = action === 'pause' ? 'banner.pause' : action === 'resume' ? 'banner.resume' : 'banner.stop'
          setBanner({ tone: 'ok', text: t(key) })
        })
      }, [api, applySnapshot, requestState, runBusy, t])

      const requestStopAll = useCallback(() => {
        if (busyRef.current) return
        setConfirmState({
          title: t('confirm.stop.title'),
          text: t('confirm.stop.text'),
          confirmLabel: t('confirm.stop.confirm'),
          cancelLabel: t('confirm.cancel'),
          tone: 'danger',
          onConfirm: () => { performEmergency('stop') },
        })
      }, [performEmergency, t])

      const onConfirmDialog = useCallback(() => {
        const current = confirmState
        setConfirmState(null)
        if (current && typeof current.onConfirm === 'function') current.onConfirm()
      }, [confirmState])

      const copyToClipboard = useCallback(async (text, key) => {
        const value = String(text || '')
        let ok = false
        try {
          if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
            await navigator.clipboard.writeText(value)
            ok = true
          }
        } catch { ok = false }
        if (!ok && typeof document !== 'undefined') {
          try {
            const area = document.createElement('textarea')
            area.value = value
            area.setAttribute('readonly', '')
            area.style.position = 'fixed'
            area.style.left = '-9999px'
            area.style.top = '0'
            document.body.appendChild(area)
            area.select()
            ok = typeof document.execCommand === 'function' && document.execCommand('copy')
            area.remove()
          } catch { ok = false }
        }
        if (!aliveRef.current) return
        if (ok) {
          setCopiedKey(key)
          if (copyTimerRef.current) clearTimeout(copyTimerRef.current)
          copyTimerRef.current = setTimeout(() => {
            copyTimerRef.current = null
            if (aliveRef.current) setCopiedKey('')
          }, 2200)
        } else {
          setBanner({ tone: 'warn', text: t('common.copyFailed') })
        }
      }, [t])

      const switchTab = useCallback(next => {
        if (next === tab) return
        setTab(next)
        setBanner(null)
        setEvidenceTaskId(null)
        if (next !== 'create') setFormErrors({})
      }, [tab])

      const onOpenEvidence = useCallback(id => {
        if (id) setEvidenceTaskId(id)
      }, [])

      const missions = snap ? snap.missions : []
      const tasks = snap ? snap.tasks : []
      const findings = snap ? snap.findings : []
      const experiments = snap ? snap.experiments : []
      const changes = snap ? snap.changes : []
      const releases = snap ? snap.releases : []
      const gaps = snap ? snap.gaps : []
      const events = snap ? snap.events : []
      const mission = snap ? (snap.mission || missions.find(item => item.id === snap.selectedMissionId) || missions.find(item => item.id === selectedId) || missions[0] || null) : null
      const currentMissionId = (mission && mission.id) || selectedId || (snap && snap.selectedMissionId) || ''
      const runtime = snap ? snap.runtime : {}
      const config = snap ? snap.config : {}
      const budget = snap ? snap.budget : {}
      const probe = snap ? snap.probe : {}
      const externalStop = truthyFlag(runtime.externalStop)
      const workerAvailable = runtime.workerAvailable
      const statusInfo = missionStatusInfo(mission, runtime, externalStop, t)
      const isolationMode = config.workerIsolation || ''
      const selectedValue = selectedId || (snap && snap.selectedMissionId) || ''

      const renderOverview = () => {
        if (!mission) {
          return h(React.Fragment, null,
            externalStop ? h(Banner, { tone: 'err', title: t('overview.externalStop.title'), text: t('overview.externalStop.text') }) : null,
            runtime.leader === false ? h(Banner, { tone: 'warn', text: t('overview.leaderOnly') }) : null,
            h('div', { className: 'mt-card mt-heroEmpty' },
              h('div', { className: 'mt-mark' }, h(TowerGlyph, { size: 30 })),
              h('h2', { className: 'mt-heroEmptyTitle' }, t('overview.noMission.title')),
              h('p', { className: 'mt-heroEmptyLead' }, t('overview.noMission.lead')),
              h('div', { className: 'mt-steps' },
                [['01', 'step1'], ['02', 'step2'], ['03', 'step3']].map(pair => h('div', { key: pair[1], className: 'mt-step' },
                  h('div', { className: 'mt-stepNum' }, pair[0]),
                  h('div', { className: 'mt-stepTitle' }, t('overview.noMission.' + pair[1] + 'Title')),
                  h('div', { className: 'mt-stepText' }, t('overview.noMission.' + pair[1] + 'Text'))))),
              h('div', { className: 'mt-emptyActions' },
                h('button', { type: 'button', className: 'mt-btn mt-btn--primary', onClick: () => setTab('create') }, h(IconSpark, { size: 15 }), t('overview.noMission.cta')),
                h('button', { type: 'button', className: 'mt-btn', disabled: busy !== '', 'aria-busy': busy === 'demo' ? 'true' : 'false', onClick: onCreateDemo },
                  busy === 'demo' ? h(Spinner) : h(IconPlay, { size: 13 }), busy === 'demo' ? t('form.quickDemo.busy') : t('form.quickDemo.button')))))
        }
        const ns = mission.northStar && typeof mission.northStar === 'object' ? mission.northStar : {}
        const metrics = mission.metrics && typeof mission.metrics === 'object' ? mission.metrics : {}
        const autonomy = mission.autonomy && typeof mission.autonomy === 'object' ? mission.autonomy : {}
        const missionBudgets = mission.budgets && typeof mission.budgets === 'object' ? mission.budgets : {}
        const repo = mission.repo && typeof mission.repo === 'object' ? mission.repo : {}
        const exp = mission.experience && typeof mission.experience === 'object' ? mission.experience : {}
        const repoProvider = String(repo.provider || repo.type || '').toLowerCase()
        const repoText = repoProvider === 'github' ? (repo.slug || [repo.owner, repo.repo].filter(Boolean).join('/')) : (repo.path || repo.root || '')
        const defaultBranch = repo.defaultBranch || 'main'
        const tokenLimit = firstNumber(budget.dailyTokens, missionBudgets.dailyTokens, 0) || 0
        const tokenSpent = firstNumber(budget.spentTokens, 0) || 0
        const ciLimit = firstNumber(budget.dailyCiMinutes, missionBudgets.dailyCiMinutes, 0) || 0
        const ciSpent = firstNumber(budget.spentCiMinutes, 0) || 0
        const tokenPct = tokenLimit > 0 ? (tokenSpent / tokenLimit) * 100 : 0
        const ciPct = ciLimit > 0 ? (ciSpent / ciLimit) * 100 : 0
        const breaker = breakerInfo(budget.breakerState || mission.breakerState || 'closed', t)
        const budgetExceeded = budget.exceeded === true || breaker.open || (tokenLimit > 0 && tokenSpent >= tokenLimit) || (ciLimit > 0 && ciSpent >= ciLimit)
        const budgetNear = !budgetExceeded && (tokenPct >= 80 || ciPct >= 80)
        const statusRaw = String(mission.status || '').toLowerCase()
        const isDraft = statusRaw === 'draft' || statusRaw === 'needs_setup'
        const validated = firstNumber(metrics.validatedImprovements, metrics.adopted, 0) || 0
        const straightPct = formatPercentRatio(metrics.straightThroughRate)
        const horizon = firstNumber(metrics.autonomyHorizonDays, 0) || 0
        const derivedFailed = tasks.filter(task => ['failed', 'blocked', 'parked'].includes(String((task && task.state) || '').toLowerCase())).length
        const failedCount = firstNumber(metrics.blocked, metrics.failed, metrics.failedTasks, metrics.failedCount, derivedFailed)
        const derivedRollbacks = releases.filter(release => String((release && release.status) || '').toLowerCase() === 'rolled_back' || String((release && release.verdict) || '').toLowerCase() === 'rolled_back').length
        const rollbackCount = firstNumber(metrics.rolledBack, metrics.rollbackCount, derivedRollbacks)
        const routineHuman = firstNumber(metrics.routineHumanActions, mission.humanInterventions, 0) || 0
        const tokenTone = budgetExceeded || tokenPct >= 100 ? 'err' : tokenPct >= 80 ? 'warn' : ''
        const ciTone = (ciLimit > 0 && ciSpent >= ciLimit) ? 'err' : ciPct >= 80 ? 'warn' : ''
        const metricCards = [
          {
            key: 'validated', label: t('overview.metric.validatedImprovements'), value: formatNumber(validated),
            hint: t('overview.metric.validatedHint'), accent: true,
          },
          {
            key: 'straight', label: t('overview.metric.straightThroughRate'),
            value: straightPct === null ? '—' : formatNumber(straightPct, 1) + '%',
            hint: straightPct === null ? t('overview.metric.noSamples') : t('overview.metric.straightThroughHint'),
          },
          {
            key: 'horizon', label: t('overview.metric.autonomyHorizon'),
            value: tpl(t, 'overview.metric.days', { n: formatNumber(horizon, 2) }),
            hint: t('overview.metric.autonomyHorizonHint'),
          },
          {
            key: 'tokens', label: t('overview.metric.tokenBudget'),
            value: tokenLimit > 0 ? tpl(t, 'overview.metric.tokenUsed', { spent: formatNumber(tokenSpent), limit: formatNumber(tokenLimit) }) : '—',
            valueSmall: true, hint: t('overview.metric.tokenHint'),
            extra: h(Progress, { value: tokenSpent, max: tokenLimit, tone: tokenTone, label: t('overview.metric.tokenBudget') }),
          },
          {
            key: 'failed', label: t('overview.metric.failedRollback'),
            value: formatNumber(failedCount) + ' / ' + formatNumber(rollbackCount),
            valueSmall: true, hint: tpl(t, 'overview.metric.failedBreakdown', { failed: formatNumber(failedCount), rollbacks: formatNumber(rollbackCount) }),
          },
          {
            key: 'human', label: t('overview.metric.routineHuman'), value: formatNumber(routineHuman),
            hint: t('overview.metric.routineHumanHint'),
          },
        ]
        const nsDown = String(ns.direction || '').toLowerCase() === 'decrease'
        const nsHasData = Boolean(ns.label || ns.metric)
        const northStarPanel = h('div', { className: 'mt-northstar' },
          h('div', { className: 'mt-northstarInner' },
            h('div', { className: 'mt-northstarLabel' }, h(IconTarget, { size: 15 }), t('overview.northStar')),
            h('div', { className: 'mt-northstarValue' }, nsHasData ? (ns.label || ns.metric) : t('overview.northStarNoData')),
            h('div', { className: 'mt-northstarMeta' },
              nsHasData ? h(Pill, { tone: nsDown ? 'brand' : 'ok', small: true }, nsDown ? t('overview.northStarDirectionDown') : t('overview.northStarDirectionUp')) : null,
              ns.unit ? h('span', { className: 'mt-tag' }, tpl(t, 'overview.northStarUnit', { unit: ns.unit })) : null,
              ns.metric && ns.metric !== (ns.label || '') ? h('span', { className: 'mt-tag mt-mono' }, ns.metric) : null),
            h('div', { className: 'mt-northstarHint' }, t('overview.northStarHint'))))
        const experienceText = exp.description || t('overview.experienceFallback')
        const alerts = []
        if (externalStop) alerts.push(h(Banner, { key: 'externalStop', tone: 'err', title: t('overview.externalStop.title'), text: t('overview.externalStop.text') }))
        if (runtime.leader === false) alerts.push(h(Banner, { key: 'leader', tone: 'warn', text: t('overview.leaderOnly') }))
        if (runtime.lastError) alerts.push(h(Banner, { key: 'lastError', tone: 'err', text: tpl(t, 'overview.lastError', { message: String(runtime.lastError) }) }))
        if (workerAvailable === false) alerts.push(h(Banner, { key: 'worker', tone: 'warn', text: tpl(t, 'overview.workerUnavailable', { detail: runtime.workerDetail || t('common.unknown') }) }))
        if (breaker.open) {
          alerts.push(h(Banner, {
            key: 'breaker', tone: 'err', title: tpl(t, 'overview.budget.breakerAlertTitle', { state: breaker.label }),
            text: t('overview.budget.breakerAlertText') + (budget.breakerReason ? ' ' + budget.breakerReason : ''),
          }))
        } else if (budgetExceeded) {
          alerts.push(h(Banner, { key: 'budgetExceeded', tone: 'err', title: t('overview.budget.exceededTitle'), text: t('overview.budget.exceededText') }))
        } else if (budgetNear) {
          const maxPct = Math.round(Math.max(tokenPct, ciPct))
          alerts.push(h(Banner, { key: 'budgetNear', tone: 'warn', title: tpl(t, 'overview.budget.warnTitle', { percent: maxPct }), text: t('overview.budget.warnText') }))
        } else if (breaker.tone === 'warn') {
          alerts.push(h(Banner, { key: 'breakerWarn', tone: 'warn', title: tpl(t, 'overview.budget.breakerAlertTitle', { state: breaker.label }), text: t('overview.budget.breakerAlertText') }))
        }
        const stageText = currentStageText(mission, tasks, changes, releases, experiments, externalStop, runtime, t)
        const recentEvents = sortedEventsNewest(events).slice(0, 10)
        const isPaused = statusRaw === 'paused'
        const isBudgetPaused = isPaused && mission.pausedReason === 'budget'
        const canPause = !externalStop && (statusRaw === 'running' || statusRaw === 'resting')
        const canResume = !externalStop && isPaused && !isBudgetPaused
        const controlAction = isPaused ? 'resume' : 'pause'
        const controlEnabled = isPaused ? canResume : canPause
        const controlBusy = busy === controlAction
        const allStopped = missions.length > 0 && missions.every(item => String((item && item.status) || '').toLowerCase() === 'stopped')
        const canStop = !externalStop && missions.length > 0 && !allStopped
        const controlLabel = controlBusy
          ? t(controlAction === 'pause' ? 'overview.emergency.pausing' : 'overview.emergency.resuming')
          : t(controlAction === 'pause' ? 'overview.emergency.pause' : 'overview.emergency.resume')
        let controlTip
        if (externalStop) controlTip = t('overview.emergency.locked')
        else if (isPaused) controlTip = isBudgetPaused ? t('overview.emergency.budgetPaused') : t('overview.emergency.resumeTip')
        else if (canPause) controlTip = t('overview.emergency.pauseTip')
        else if (statusRaw === 'draft' || statusRaw === 'needs_setup') controlTip = t('overview.emergency.draftNote')
        else controlTip = t('overview.emergency.stoppedNote')
        const stopTip = externalStop ? t('overview.emergency.locked') : t('overview.emergency.stopTip')
        const emergencyNotes = []
        if (externalStop) emergencyNotes.push(t('overview.emergency.locked'))
        if (isBudgetPaused) emergencyNotes.push(t('overview.emergency.budgetPaused'))
        if (statusRaw === 'stopped') emergencyNotes.push(t('overview.emergency.stoppedNote'))
        if (statusRaw === 'draft' || statusRaw === 'needs_setup') emergencyNotes.push(t('overview.emergency.draftNote'))
        return h(React.Fragment, null,
          h(GapsNotice, { gaps, t }),
          alerts,
          h('div', { className: 'mt-card mt-hero' },
            h('div', { className: 'mt-heroTop' },
              h('div', { style: { minWidth: 0 } },
                h('div', { className: 'mt-row', style: { marginBottom: '6px' } },
                  h(Pill, { tone: statusInfo.tone, dot: true, pulse: statusInfo.pulse }, statusInfo.label),
                  repoProvider ? h(Pill, { tone: 'dim' }, repoProvider === 'github' ? t('overview.repoGithub') : t('overview.repoLocal')) : null,
                  mission.autonomy && mission.autonomy.maxRiskTier ? h(Pill, { tone: 'brand' }, tpl(t, 'tasks.riskLabel', { tier: mission.autonomy.maxRiskTier })) : null),
                h('h2', { className: 'mt-heroName' }, mission.name || '—')),
              autonomy.currentAllowance ? h('div', { className: 'mt-row mt-row--end' },
                h(Pill, { tone: 'dim' }, tpl(t, 'overview.currentAllowance', {
                  tier: autonomy.currentAllowance.riskTier || '—',
                  exposure: autonomy.currentAllowance.exposurePercent !== undefined ? autonomy.currentAllowance.exposurePercent : '—',
                }))) : null),
            h('div', { className: 'mt-heroGrid' },
              h('div', { style: { minWidth: 0 } },
                h('p', { className: 'mt-heroIntent' }, mission.intent || '—'),
                h('div', { className: 'mt-metaGrid' },
                  h('div', null,
                    h('div', { className: 'mt-metaLabel' }, t('overview.targetUsers')),
                    h('div', { className: 'mt-metaValue' }, mission.targetUsers || '—')),
                  h('div', null,
                    h('div', { className: 'mt-metaLabel' }, t('overview.experience')),
                    h('div', { className: 'mt-metaValue' }, experienceText)),
                  h('div', null,
                    h('div', { className: 'mt-metaLabel' }, t('overview.repo')),
                    h('div', { className: 'mt-metaValue' }, h('div', { className: 'mt-mono mt-small', style: { marginBottom: '4px' } }, repoText || '—'),
                      h('div', { className: 'mt-row' },
                        h(Pill, { tone: 'dim', small: true }, tpl(t, 'overview.branch', { branch: defaultBranch })),
                        h('span', { className: 'mt-tiny mt-muted' }, tpl(t, 'overview.budgetSummary', {
                          tokens: formatNumber(firstNumber(missionBudgets.dailyTokens, tokenLimit, 0) || 0),
                          ci: formatNumber(firstNumber(missionBudgets.dailyCiMinutes, ciLimit, 0) || 0),
                        }))))),
                  h('div', null,
                    h('div', { className: 'mt-metaLabel' }, t('overview.autonomyTitle')),
                    h('div', { className: 'mt-metaValue' }, tpl(t, 'overview.autonomySummary', {
                      tier: autonomy.maxRiskTier || '—',
                      ramp: autonomy.autoRamp === false ? t('overview.autoRampOff') : t('overview.autoRampOn'),
                    }))))),
              northStarPanel)),
          h('div', { className: 'mt-metrics' }, metricCards.map(card => h('div', { key: card.key, className: 'mt-metric' },
            h('div', { className: 'mt-metricLabel' }, card.label),
            h('div', { className: 'mt-metricValue' + (card.valueSmall ? ' mt-metricValue--small' : '') }, card.value),
            card.extra || null,
            h('div', { className: 'mt-metricHint' }, card.hint)))),
          isDraft ? h('div', { className: 'mt-card' },
            h('div', { className: 'mt-row mt-row--between' },
              h('div', { style: { minWidth: 0, flex: '1 1 280px' } },
                h('div', { className: 'mt-cardTitle' }, h(IconRocket, { size: 16 }), t('overview.draft.title')),
                h('div', { className: 'mt-cardSub' }, t('overview.draft.desc'))),
              h('button', {
                type: 'button', className: 'mt-btn mt-btn--primary', disabled: busy !== '',
                'aria-busy': busy === 'launch' ? 'true' : 'false',
                onClick: () => { void onLaunchMission(mission.id, {}) },
              }, busy === 'launch' ? h(Spinner) : h(IconPlay, { size: 13 }), busy === 'launch' ? t('form.action.launchBusy') : t('overview.draft.cta')))) : null,
          h('div', { className: 'mt-cols' },
            h('div', { className: 'mt-card', style: { marginBottom: 0 } },
              h('div', { className: 'mt-cardHead' },
                h('div', null,
                  h('h3', { className: 'mt-cardTitle' }, h(IconClock, { size: 16 }), t('overview.events')),
                  h('div', { className: 'mt-cardSub' }, tpl(t, 'overview.events.count', { n: events.length })))),
              h('div', { className: 'mt-stageBox' },
                h('span', { className: 'mt-stageIcon' }, h(IconGauge, { size: 16 })),
                h('div', { style: { minWidth: 0 } },
                  h('div', { className: 'mt-stageLabel' }, t('overview.stage.title')),
                  h('div', { className: 'mt-stageText' }, stageText))),
              recentEvents.length > 0
                ? h('div', { className: 'mt-timeline' }, recentEvents.map((event, index) => h(EventRow, { key: (event && event.id !== undefined ? event.id : 'evt') + ':' + index, event, t })))
                : h('div', { className: 'mt-empty mt-empty--compact' }, h('div', { className: 'mt-emptyText' }, t('overview.events.empty')))),
            h('div', { style: { minWidth: 0 } },
              h('div', { className: 'mt-card' },
                h('div', { className: 'mt-cardHead' },
                  h('h3', { className: 'mt-cardTitle' }, h(IconGauge, { size: 16 }), t('overview.budget.title')),
                  h(Pill, { tone: breaker.tone, dot: true }, breaker.label)),
                h('div', { className: 'mt-budgetRow' },
                  h('div', { className: 'mt-budgetLabel' },
                    h('strong', null, t('overview.budget.tokens')),
                    h('span', { className: 'mt-budgetNums' }, tpl(t, 'overview.budget.used', { spent: formatNumber(tokenSpent), limit: tokenLimit > 0 ? formatNumber(tokenLimit) : '—' }))),
                  h(Progress, { value: tokenSpent, max: tokenLimit, tone: tokenTone, label: t('overview.budget.tokens') }),
                  tokenLimit > 0 ? h('div', { className: 'mt-tiny mt-faint', style: { marginTop: '4px' } }, tpl(t, 'overview.budget.remaining', { value: formatNumber(Math.max(0, tokenLimit - tokenSpent)) })) : null),
                h('div', { className: 'mt-budgetRow' },
                  h('div', { className: 'mt-budgetLabel' },
                    h('strong', null, t('overview.budget.ci')),
                    h('span', { className: 'mt-budgetNums' }, tpl(t, 'overview.budget.used', { spent: formatNumber(ciSpent), limit: ciLimit > 0 ? formatNumber(ciLimit) : '—' }))),
                  h(Progress, { value: ciSpent, max: ciLimit, tone: ciTone, label: t('overview.budget.ci') }),
                  ciLimit > 0 ? h('div', { className: 'mt-tiny mt-faint', style: { marginTop: '4px' } }, tpl(t, 'overview.budget.remaining', { value: formatNumber(Math.max(0, ciLimit - ciSpent)) })) : null),
                budget.breakerReason ? h('div', { className: 'mt-emergencyNote' }, String(budget.breakerReason)) : null),
              h('div', { className: 'mt-card mt-emergencyCard' },
                h('div', { className: 'mt-cardHead', style: { marginBottom: '6px' } },
                  h('h3', { className: 'mt-cardTitle' }, h(IconShield, { size: 16 }), t('overview.emergency.title'))),
                h('p', { className: 'mt-emergencyDesc' }, t('overview.emergency.desc')),
                h('div', { className: 'mt-emergencyActions' },
                  h('button', {
                    type: 'button', className: 'mt-btn', disabled: busy !== '' || !controlEnabled, title: controlTip, 'aria-busy': controlBusy ? 'true' : 'false',
                    onClick: () => { if (controlAction === 'pause') performEmergency('pause', mission.id); else performEmergency('resume', mission.id) },
                  }, controlBusy ? h(Spinner) : controlAction === 'pause' ? h(IconPause, { size: 14 }) : h(IconPlay, { size: 13 }), controlLabel),
                  h('button', {
                    type: 'button', className: 'mt-btn mt-btn--danger', disabled: busy !== '' || !canStop, title: stopTip, 'aria-busy': busy === 'stop' ? 'true' : 'false',
                    onClick: requestStopAll,
                  }, busy === 'stop' ? h(Spinner) : h(IconStop, { size: 13 }), busy === 'stop' ? t('overview.emergency.stopping') : t('overview.emergency.stop'))),
                emergencyNotes.map((note, index) => h('div', { key: index, className: 'mt-emergencyNote' }, note)),
                h('div', { className: 'mt-emergencyFoot' }, t('overview.emergency.foot'))))))
      }

      const renderChecks = () => {
        if (!checkResult) return null
        const checks = asArray(checkResult.checks)
        const counts = checkCounts(checks)
        const ready = checkResult.ready === true
        const created = checkResult.kind === 'created' && checkResult.mission && checkResult.mission.id ? checkResult.mission : null
        const overallTone = counts.fail > 0 || !ready ? 'warn' : 'ok'
        const launchBusy = busy === 'launch'
        return h('div', { className: 'mt-checks', ref: checksRef, role: 'region', 'aria-label': t('form.checks.aria') },
          h('div', { className: 'mt-checksHead' },
            h('div', { style: { minWidth: 0 } },
              h('h3', { className: 'mt-cardTitle' }, h(IconShield, { size: 16 }), created ? t('form.checks.titleCreated') : t('form.checks.title')),
              h('div', { className: 'mt-checkSummary' }, tpl(t, 'form.checks.summary', { pass: counts.pass, warn: counts.warn, fail: counts.fail }))),
            h(Pill, { tone: overallTone, dot: true }, counts.fail > 0 || !ready ? t('form.checks.notReady') : t('form.checks.ready'))),
          created
            ? h('p', { className: 'mt-createdSummary' }, tpl(t, ready ? 'form.checks.readyCreatedSummary' : 'form.checks.createdSummary', { name: created.name || '—' }))
            : h('p', { className: 'mt-createdSummary' }, ready ? t('form.checks.passedNotCreated') : t('form.checks.failedNotCreated')),
          checks.length > 0
            ? h('div', { className: 'mt-checkList' }, checks.map(check => h('div', { key: check.id, className: 'mt-checkRow mt-checkRow--' + check.status },
              h('span', { className: 'mt-checkIcon mt-checkIcon--' + check.status, 'aria-hidden': 'true' },
                check.status === 'pass' ? h(IconCheck, { size: 13 }) : check.status === 'fail' ? h(IconX, { size: 13 }) : h(IconAlert, { size: 13 })),
              h('div', { style: { minWidth: 0 } },
                h('div', { className: 'mt-checkLabel' }, check.label),
                check.detail ? h('div', { className: 'mt-checkDetail' }, check.detail) : null),
              h(Pill, { tone: check.status === 'pass' ? 'ok' : check.status === 'fail' ? 'err' : 'warn', small: true }, t('form.checks.status.' + check.status)))))
            : h('div', { className: 'mt-empty mt-empty--compact' }, h('div', { className: 'mt-emptyText' }, t('form.checks.empty'))),
          created ? h('div', { className: 'mt-checkActions' },
            !ready ? h('span', { className: 'mt-checkHint' }, t('form.checks.notReadyLaunchHint')) : h('span', { className: 'mt-checkHint' }, ''),
            h('button', {
              type: 'button', className: 'mt-btn mt-btn--primary', disabled: busy !== '',
              'aria-busy': launchBusy ? 'true' : 'false', title: !ready ? t('form.checks.notReadyLaunchHint') : t('form.action.launch'),
              onClick: () => { if (busyRef.current) return; void onLaunchMission(created.id, { fromCreate: true }) },
            }, launchBusy ? h(Spinner) : h(IconPlay, { size: 13 }), launchBusy ? t('form.action.launchBusy') : t('form.action.launch'))) : null)
      }

      const renderCreate = () => {
        const formBusy = busy !== ''
        const errorKeys = Object.keys(formErrors)
        const repoError = formErrors.repo
        const fieldDisabled = formBusy
        return h(React.Fragment, null,
          h('div', { className: 'mt-card' },
            h('div', { className: 'mt-cardHead', style: { marginBottom: 0 } },
              h('div', { style: { minWidth: 0 } },
                h('h2', { className: 'mt-cardTitle', style: { fontSize: '19px', letterSpacing: '-.015em' } }, h(IconSpark, { size: 18 }), t('form.title')),
                h('p', { className: 'mt-cardSub', style: { maxWidth: '760px', fontSize: '13px' } }, t('form.subtitle'))))),
          h('div', { className: 'mt-demoCard' },
            h('div', { className: 'mt-demoText' },
              h('div', { className: 'mt-demoTitle' }, h(IconPlay, { size: 13 }), t('form.quickDemo.title')),
              h('div', { className: 'mt-demoDesc' }, t('form.quickDemo.desc'))),
            h('button', {
              type: 'button', className: 'mt-btn', disabled: formBusy, 'aria-busy': busy === 'demo' ? 'true' : 'false',
              onClick: onCreateDemo,
            }, busy === 'demo' ? h(Spinner) : h(IconSpark, { size: 14 }), busy === 'demo' ? t('form.quickDemo.busy') : t('form.quickDemo.button'))),
          h('form', { className: 'mt-form', noValidate: true, onSubmit: onCreateMission, 'aria-label': t('form.title') },
            errorKeys.length > 0 ? h(Banner, { tone: 'err', text: t('form.error.summary') }) : null,
            h('div', { className: 'mt-card' },
              h('div', { className: 'mt-formSectionHead' },
                h('h3', { className: 'mt-formSectionTitle' }, h(IconTarget, { size: 16 }), t('form.section.mission')),
                h('p', { className: 'mt-formSectionHint' }, t('form.section.missionHint'))),
              h('div', { className: 'mt-formGrid' },
                h(Field, { id: 'mt-field-name', label: t('form.name'), required: true, errorKey: 'name', error: formErrors.name },
                  h('input', {
                    id: 'mt-field-name', className: 'mt-input', type: 'text', value: form.name, placeholder: t('form.namePlaceholder'),
                    maxLength: 160, disabled: fieldDisabled, autoComplete: 'off',
                    'aria-invalid': formErrors.name ? 'true' : undefined, 'aria-describedby': formErrors.name ? 'mt-err-name' : undefined,
                    onChange: event => patchField('name', event.target.value),
                  })),
                h(Field, { id: 'mt-field-targetUsers', label: t('form.targetUsers'), required: true, errorKey: 'targetUsers', error: formErrors.targetUsers },
                  h('input', {
                    id: 'mt-field-targetUsers', className: 'mt-input', type: 'text', value: form.targetUsers, placeholder: t('form.targetUsersPlaceholder'),
                    disabled: fieldDisabled, autoComplete: 'off',
                    'aria-invalid': formErrors.targetUsers ? 'true' : undefined, 'aria-describedby': formErrors.targetUsers ? 'mt-err-targetUsers' : undefined,
                    onChange: event => patchField('targetUsers', event.target.value),
                  })),
                h(Field, { id: 'mt-field-intent', label: t('form.intent'), required: true, errorKey: 'intent', error: formErrors.intent, full: true },
                  h('textarea', {
                    id: 'mt-field-intent', className: 'mt-textarea', value: form.intent, placeholder: t('form.intentPlaceholder'),
                    rows: 4, style: { minHeight: '104px' }, disabled: fieldDisabled,
                    'aria-invalid': formErrors.intent ? 'true' : undefined, 'aria-describedby': formErrors.intent ? 'mt-err-intent' : undefined,
                    onChange: event => patchField('intent', event.target.value),
                  })))),
            h('div', { className: 'mt-card' },
              h('div', { className: 'mt-formSectionHead' },
                h('h3', { className: 'mt-formSectionTitle' }, h(IconGauge, { size: 16 }), t('form.section.northStar')),
                h('p', { className: 'mt-formSectionHint' }, t('form.section.northStarHint'))),
              h('div', { className: 'mt-formGrid' },
                h(Field, { id: 'mt-field-northStarLabel', label: t('form.northStarLabel'), required: true, errorKey: 'northStarLabel', error: formErrors.northStarLabel, full: true },
                  h('input', {
                    id: 'mt-field-northStarLabel', className: 'mt-input', type: 'text', value: form.northStarLabel, placeholder: t('form.northStarLabelPlaceholder'),
                    maxLength: 160, disabled: fieldDisabled,
                    'aria-invalid': formErrors.northStarLabel ? 'true' : undefined, 'aria-describedby': formErrors.northStarLabel ? 'mt-err-northStarLabel' : undefined,
                    onChange: event => patchField('northStarLabel', event.target.value),
                  })),
                h(Field, { id: 'mt-field-northStarUnit', label: t('form.northStarUnit'), required: true, errorKey: 'northStarUnit', error: formErrors.northStarUnit },
                  h('input', {
                    id: 'mt-field-northStarUnit', className: 'mt-input', type: 'text', value: form.northStarUnit, placeholder: t('form.northStarUnitPlaceholder'),
                    maxLength: 40, disabled: fieldDisabled,
                    'aria-invalid': formErrors.northStarUnit ? 'true' : undefined, 'aria-describedby': formErrors.northStarUnit ? 'mt-err-northStarUnit' : undefined,
                    onChange: event => patchField('northStarUnit', event.target.value),
                  })),
                h(Field, { id: 'mt-field-northStarDirection', label: t('form.northStarDirection') },
                  h('select', {
                    id: 'mt-field-northStarDirection', className: 'mt-select', value: form.northStarDirection, disabled: fieldDisabled,
                    'aria-label': t('form.northStarDirectionAria'), onChange: event => patchField('northStarDirection', event.target.value),
                  },
                    h('option', { value: 'increase' }, t('form.direction.increase')),
                    h('option', { value: 'decrease' }, t('form.direction.decrease')))),
                h(Field, { id: 'mt-field-experienceDescription', label: t('form.experienceDescription'), required: true, errorKey: 'experienceDescription', error: formErrors.experienceDescription, full: true },
                  h('textarea', {
                    id: 'mt-field-experienceDescription', className: 'mt-textarea', value: form.experienceDescription, placeholder: t('form.experienceDescriptionPlaceholder'),
                    rows: 4, style: { minHeight: '96px' }, disabled: fieldDisabled,
                    'aria-invalid': formErrors.experienceDescription ? 'true' : undefined, 'aria-describedby': formErrors.experienceDescription ? 'mt-err-experienceDescription' : undefined,
                    onChange: event => patchField('experienceDescription', event.target.value),
                  })))),
            h('div', { className: 'mt-card' },
              h('div', { className: 'mt-formSectionHead' },
                h('h3', { className: 'mt-formSectionTitle' }, h(IconList, { size: 16 }), t('form.section.repo')),
                h('p', { className: 'mt-formSectionHint' }, t('form.section.repoHint'))),
              h('div', { className: 'mt-formGrid' },
                h(Field, { id: 'mt-field-repoType', label: t('form.repoType') },
                  h('select', {
                    id: 'mt-field-repoType', className: 'mt-select', value: form.repoType, disabled: fieldDisabled,
                    onChange: event => patchField('repoType', event.target.value),
                  },
                    h('option', { value: 'local' }, t('form.repoType.local')),
                    h('option', { value: 'github' }, t('form.repoType.github')))),
                h(Field, { id: 'mt-field-defaultBranch', label: t('form.defaultBranch'), required: true, errorKey: 'defaultBranch', error: formErrors.defaultBranch },
                  h('input', {
                    id: 'mt-field-defaultBranch', className: 'mt-input', type: 'text', value: form.defaultBranch, placeholder: t('form.defaultBranchPlaceholder'),
                    disabled: fieldDisabled, autoComplete: 'off',
                    'aria-invalid': formErrors.defaultBranch ? 'true' : undefined, 'aria-describedby': formErrors.defaultBranch ? 'mt-err-defaultBranch' : undefined,
                    onChange: event => patchField('defaultBranch', event.target.value),
                  })),
                form.repoType === 'github'
                  ? h(Field, { id: 'mt-field-repoSlug', label: t('form.repoSlug'), required: true, errorKey: 'repo', error: repoError, full: true },
                    h('input', {
                      id: 'mt-field-repoSlug', className: 'mt-input mt-mono', type: 'text', value: form.repoSlug, placeholder: t('form.repoSlugPlaceholder'),
                      spellCheck: false, autoCapitalize: 'off', disabled: fieldDisabled, autoComplete: 'off',
                      'aria-invalid': repoError ? 'true' : undefined, 'aria-describedby': repoError ? 'mt-err-repo' : undefined,
                      onChange: event => patchField('repoSlug', event.target.value),
                    }))
                  : h(Field, { id: 'mt-field-repoPath', label: t('form.repoPath'), required: true, errorKey: 'repo', error: repoError, full: true },
                    h('input', {
                      id: 'mt-field-repoPath', className: 'mt-input mt-mono', type: 'text', value: form.repoPath, placeholder: t('form.repoPathPlaceholder'),
                      spellCheck: false, autoCapitalize: 'off', disabled: fieldDisabled, autoComplete: 'off',
                      'aria-invalid': repoError ? 'true' : undefined, 'aria-describedby': repoError ? 'mt-err-repo' : undefined,
                      onChange: event => patchField('repoPath', event.target.value),
                    })),
                h(Field, { id: 'mt-field-initialGoal', label: t('form.initialGoal'), errorKey: 'initialGoal', full: true, hint: t('form.initialGoalHint') },
                  h('textarea', {
                    id: 'mt-field-initialGoal', className: 'mt-textarea mt-textarea--short', value: form.initialGoal, placeholder: t('form.initialGoalPlaceholder'),
                    rows: 3, disabled: fieldDisabled, onChange: event => patchField('initialGoal', event.target.value),
                  })))),
            h('details', { className: 'mt-advanced' },
              h('summary', null,
                h('span', { className: 'mt-advancedIcon' }, h(IconSliders, { size: 17 })),
                h('span', { className: 'mt-advancedSummary' },
                  h('span', { className: 'mt-advancedTitle', style: { display: 'block' } }, t('form.advanced.summary')),
                  h('span', { className: 'mt-advancedSub', style: { display: 'block' } }, t('form.advanced.defaults'))),
                h('span', { className: 'mt-chevron' }, h(IconChevronRight, { size: 16 }))),
              h('div', { className: 'mt-advancedBody' },
                h('div', { className: 'mt-advancedHint' }, t('form.advanced.hint')),
                h('div', { className: 'mt-formGrid' },
                  h(Field, { id: 'mt-field-maxRiskTier', label: t('form.maxRiskTier'), errorKey: 'maxRiskTier', error: formErrors.maxRiskTier, hint: t('form.maxRiskHint') },
                    h('select', {
                      id: 'mt-field-maxRiskTier', className: 'mt-select', value: form.maxRiskTier, disabled: fieldDisabled,
                      'aria-invalid': formErrors.maxRiskTier ? 'true' : undefined,
                      onChange: event => patchField('maxRiskTier', event.target.value),
                    },
                      h('option', { value: 'R0' }, t('form.risk.R0')),
                      h('option', { value: 'R1' }, t('form.risk.R1')),
                      h('option', { value: 'R2' }, t('form.risk.R2')))),
                  h(Field, { id: 'mt-field-northStarMetric', label: t('form.northStarMetric'), hint: t('form.northStarMetricHint') },
                    h('input', {
                      id: 'mt-field-northStarMetric', className: 'mt-input mt-mono', type: 'text', value: form.northStarMetric, placeholder: t('form.northStarMetricPlaceholder'),
                      spellCheck: false, disabled: fieldDisabled, onChange: event => patchField('northStarMetric', event.target.value),
                    })),
                  h(Field, { id: 'mt-field-dailyTokens', label: t('form.dailyTokens'), errorKey: 'dailyTokens', error: formErrors.dailyTokens, hint: t('form.dailyTokensHint') },
                    h('input', {
                      id: 'mt-field-dailyTokens', className: 'mt-input mt-tabular', type: 'number', min: 1, max: 1000000000, step: 1,
                      value: form.dailyTokens, disabled: fieldDisabled,
                      'aria-invalid': formErrors.dailyTokens ? 'true' : undefined, 'aria-describedby': formErrors.dailyTokens ? 'mt-err-dailyTokens' : undefined,
                      onChange: event => patchField('dailyTokens', event.target.value),
                    })),
                  h(Field, { id: 'mt-field-dailyCiMinutes', label: t('form.dailyCiMinutes'), errorKey: 'dailyCiMinutes', error: formErrors.dailyCiMinutes, hint: t('form.dailyCiMinutesHint') },
                    h('input', {
                      id: 'mt-field-dailyCiMinutes', className: 'mt-input mt-tabular', type: 'number', min: 1, max: 100000, step: 1,
                      value: form.dailyCiMinutes, disabled: fieldDisabled,
                      'aria-invalid': formErrors.dailyCiMinutes ? 'true' : undefined, 'aria-describedby': formErrors.dailyCiMinutes ? 'mt-err-dailyCiMinutes' : undefined,
                      onChange: event => patchField('dailyCiMinutes', event.target.value),
                    })),
                  h(Field, { id: 'mt-field-maxParallel', label: t('form.maxParallel'), errorKey: 'maxParallel', error: formErrors.maxParallel, hint: t('form.maxParallelHint') },
                    h('input', {
                      id: 'mt-field-maxParallel', className: 'mt-input mt-tabular', type: 'number', min: 1, max: 5, step: 1,
                      value: form.maxParallel, disabled: fieldDisabled,
                      'aria-invalid': formErrors.maxParallel ? 'true' : undefined, 'aria-describedby': formErrors.maxParallel ? 'mt-err-maxParallel' : undefined,
                      onChange: event => patchField('maxParallel', event.target.value),
                    })),
                  h(Field, { id: 'mt-field-maxAttemptsPerTask', label: t('form.maxAttempts'), errorKey: 'maxAttemptsPerTask', error: formErrors.maxAttemptsPerTask, hint: t('form.maxAttemptsHint') },
                    h('input', {
                      id: 'mt-field-maxAttemptsPerTask', className: 'mt-input mt-tabular', type: 'number', min: 1, max: 5, step: 1,
                      value: form.maxAttemptsPerTask, disabled: fieldDisabled,
                      'aria-invalid': formErrors.maxAttemptsPerTask ? 'true' : undefined, 'aria-describedby': formErrors.maxAttemptsPerTask ? 'mt-err-maxAttemptsPerTask' : undefined,
                      onChange: event => patchField('maxAttemptsPerTask', event.target.value),
                    }))))),
            h('div', { className: 'mt-formActions' },
              h('span', { className: 'mt-formActionsHint' }, t('form.action.createTip')),
              h('button', { type: 'button', className: 'mt-btn mt-btn--ghost', disabled: formBusy, onClick: onResetForm }, t('form.action.reset')),
              h('button', {
                type: 'button', className: 'mt-btn', disabled: formBusy, title: t('form.action.preflightOnlyTip'),
                'aria-busy': busy === 'preflight' ? 'true' : 'false', onClick: onPreflightOnly,
              }, busy === 'preflight' ? h(Spinner) : h(IconSearch, { size: 14 }), busy === 'preflight' ? t('form.action.preflightOnlyBusy') : t('form.action.preflightOnly')),
              h('button', {
                type: 'submit', className: 'mt-btn mt-btn--primary', disabled: formBusy, title: t('form.action.createTip'),
                'aria-busy': busy === 'create' ? 'true' : 'false',
              }, busy === 'create' ? h(Spinner) : h(IconCheck, { size: 14 }), busy === 'create' ? t('form.action.createBusy') : t('form.action.create')))),
          renderChecks())
      }

      const renderSignals = () => {
        if (!mission) {
          return h(EmptyState, {
            icon: h(IconSignal, { size: 22 }), title: t('overview.noMission.title'), text: t('overview.noMission.lead'),
            actions: h('button', { type: 'button', className: 'mt-btn mt-btn--primary', onClick: () => setTab('create') }, h(IconSpark, { size: 15 }), t('overview.noMission.cta')),
          })
        }
        const expUrl = String(config.experienceUrl || '')
        const probeSnippet = String((probe && probe.snippetUrl) || '')
        const probeIngest = String((probe && probe.ingestUrl) || config.probeIngestUrl || '')
        const hasLinks = Boolean(expUrl || probeSnippet || probeIngest)
        const latestSignalAt = (probe && probe.latestSignalAt) || null
        const eventCount = firstNumber(probe && probe.eventCount, budget && budget.totalSignals, 0) || 0
        const linkRow = (key, name, url, opts) => {
          const options = opts || {}
          const safe = safeHttpUrl(url)
          return h('div', { key, className: 'mt-linkRow' },
            h('span', { className: 'mt-linkName' }, name),
            h('div', { className: 'mt-linkMain' },
              options.open && safe ? h('a', { className: 'mt-link mt-small', href: safe, target: '_blank', rel: 'noopener noreferrer' }, options.openLabel || t('common.openExperience'), h(IconExternal, { size: 13 })) : null,
              h('span', { className: 'mt-url' }, url)),
            h(CopyButton, { t, copied: copiedKey === key, onClick: () => { void copyToClipboard(url, key) }, title: t('common.copy') }))
        }
        const summaryCards = signalSummaryCards(snap ? snap.signalsSummary : null, t)
        if (summaryCards.length === 0 && eventCount > 0) summaryCards.push({ key: 'probeTotal', label: t('signals.total'), value: formatNumber(eventCount), detail: '' })
        return h(React.Fragment, null,
          h('div', { style: { marginBottom: '14px' } },
            h('h2', { style: { margin: '0 0 4px', fontSize: '18px', fontWeight: 685, letterSpacing: '-.012em' } }, t('signals.title')),
            h('p', { style: { margin: 0, fontSize: '13px', lineHeight: 1.6, color: 'var(--mt-ink-2)', maxWidth: '840px' } }, t('signals.subtitle'))),
          h('div', { className: 'mt-card' },
            h('div', { className: 'mt-cardHead' },
              h('div', null,
                h('h3', { className: 'mt-cardTitle' }, h(IconSignal, { size: 16 }), t('signals.links.title')),
                h('div', { className: 'mt-cardSub' }, tpl(t, 'signals.links.count', { n: formatNumber(eventCount) }))),
              h('div', { className: 'mt-row' },
                latestSignalAt ? h('span', { className: 'mt-tag', title: fullTime(latestSignalAt) }, tpl(t, 'signals.lastSignal', { time: relativeTime(latestSignalAt, t) })) : null)),
            hasLinks
              ? h('div', { className: 'mt-linkRows' },
                expUrl ? linkRow('url:exp', t('signals.links.experience'), expUrl, { open: true, openLabel: t('common.openExperience') }) : null,
                probeSnippet ? linkRow('url:snippet', t('signals.links.snippet'), probeSnippet) : null,
                probeIngest ? linkRow('url:ingest', t('signals.links.ingest'), probeIngest) : null,
                h('div', { className: 'mt-privacyNote' }, t('signals.links.privacy')))
              : h('div', { className: 'mt-empty mt-empty--compact' },
                h('p', { className: 'mt-emptyText' }, t('signals.links.none')),
                h('div', { className: 'mt-privacyNote' }, t('signals.links.privacy')))),
          h('div', { className: 'mt-card' },
            h('div', { className: 'mt-cardHead' },
              h('h3', { className: 'mt-cardTitle' }, h(IconGauge, { size: 16 }), t('signals.summary.title'))),
            summaryCards.length > 0
              ? h('div', { className: 'mt-summaryGrid' }, summaryCards.map(card => h('div', { key: card.key, className: 'mt-summaryCard' },
                h('div', { className: 'mt-summaryLabel' }, card.label),
                h('div', { className: 'mt-summaryValue' + (String(card.value).length > 8 ? ' mt-summaryValue--text' : '') }, card.value),
                card.detail ? h('div', { className: 'mt-summaryDetail' }, card.detail) : null)))
              : h('div', { className: 'mt-empty mt-empty--compact' }, h('div', { className: 'mt-emptyText' }, t('signals.summary.empty')))),
          h('div', { className: 'mt-card' },
            h('div', { className: 'mt-cardHead' },
              h('h3', { className: 'mt-cardTitle' }, h(IconAlert, { size: 16 }), t('signals.findings.title'),
                h('span', { className: 'mt-count' }, String(findings.length)))),
            findings.length > 0
              ? h('div', { className: 'mt-itemList' }, findings.map((finding, index) => h('div', { key: finding.id || ('finding-' + index), className: 'mt-item' },
                h('div', { className: 'mt-itemHead' },
                  h('div', { className: 'mt-itemTitle' }, finding.title || '—'),
                  h('div', { className: 'mt-row' },
                    finding.severity ? h(Pill, { tone: severityTone(finding.severity), small: true }, severityLabel(finding.severity, t)) : null,
                    finding.status ? h(Pill, { tone: findingStatusTone(finding.status), small: true }, findingStatusLabel(finding.status, t)) : null)),
                finding.summary ? h('div', { className: 'mt-itemSummary' }, String(finding.summary)) : null,
                h('div', { className: 'mt-itemMeta' },
                  finding.kind ? h('span', { className: 'mt-tag' }, kindLabel(finding.kind, t)) : null,
                  h('span', { className: 'mt-tag' }, tpl(t, 'signals.findings.evidence', { n: Number(finding.evidenceCount) || 0 })),
                  finding.createdAt ? h('span', { title: fullTime(finding.createdAt) }, tpl(t, 'signals.findings.created', { time: relativeTime(finding.createdAt, t) })) : null))))
              : h('div', { className: 'mt-empty mt-empty--compact' }, h('div', { className: 'mt-emptyText' }, t('signals.findings.empty')))),
          h('div', { className: 'mt-card' },
            h('div', { className: 'mt-cardHead' },
              h('h3', { className: 'mt-cardTitle' }, h(IconSpark, { size: 16 }), t('signals.experiments.title'),
                h('span', { className: 'mt-count' }, String(experiments.length)))),
            experiments.length > 0
              ? h('div', { className: 'mt-itemList' }, experiments.map((experiment, index) => h('div', { key: experiment.id || ('experiment-' + index), className: 'mt-item' },
                h('div', { className: 'mt-itemHead' },
                  h('div', { className: 'mt-itemTitle' }, experiment.title || '—'),
                  h('div', { className: 'mt-row' },
                    experiment.status ? h(Pill, { tone: experimentStatusTone(experiment.status), small: true }, experimentStatusLabel(experiment.status, t)) : null,
                    experiment.outcome
                      ? h(Pill, { tone: outcomeTone(experiment.outcome), small: true }, outcomeLabel(experiment.outcome, t))
                      : h(Pill, { tone: 'dim', small: true }, t('signals.outcome.pending')))),
                experiment.hypothesis ? h('div', { className: 'mt-hypothesis' },
                  h('span', { className: 'mt-hypothesisLabel' }, t('signals.experiments.hypothesis')),
                  String(experiment.hypothesis)) : null,
                experiment.primaryMetric ? h('div', { className: 'mt-itemMeta' },
                  h('span', { className: 'mt-tag mt-mono' }, tpl(t, 'signals.experiments.primaryMetric', { metric: experiment.primaryMetric }))) : null)))
              : h('div', { className: 'mt-empty mt-empty--compact' }, h('div', { className: 'mt-emptyText' }, t('signals.experiments.empty')))))
      }

      const renderTasks = () => {
        if (!mission) {
          return h(EmptyState, {
            icon: h(IconList, { size: 22 }), title: t('overview.noMission.title'), text: t('overview.noMission.lead'),
            actions: h('button', { type: 'button', className: 'mt-btn mt-btn--primary', onClick: () => setTab('create') }, h(IconSpark, { size: 15 }), t('overview.noMission.cta')),
          })
        }
        const query = taskQuery.trim().toLowerCase()
        const filtered = query ? tasks.filter(task => {
          if (!task) return false
          const linked = taskRelatedChanges(task, changes)
          const haystack = [
            task.id, task.title, task.description, task.lastError, task.source, task.state, task.riskTier,
            ...linked.map(change => [change.id, change.prNumber, change.prUrl, change.headSha, changedFilesOf(change).map(file => file.path).join(' ')].join(' ')),
          ].join(' ').toLowerCase()
          return haystack.includes(query)
        }) : tasks
        const groups = {}
        for (const group of TASK_GROUPS) groups[group] = []
        for (const task of filtered) {
          const group = taskGroupOf(task)
          ;(groups[group] || groups.attention).push(task)
        }
        return h(React.Fragment, null,
          h('div', { style: { marginBottom: '14px' } },
            h('h2', { style: { margin: '0 0 4px', fontSize: '18px', fontWeight: 685, letterSpacing: '-.012em' } }, t('tasks.title')),
            h('p', { style: { margin: 0, fontSize: '13px', lineHeight: 1.6, color: 'var(--mt-ink-2)', maxWidth: '860px' } }, t('tasks.subtitle'))),
          h(GapsNotice, { gaps, t }),
          tasks.length === 0
            ? h('div', { className: 'mt-card' }, h(EmptyState, { compact: false, icon: h(IconList, { size: 22 }), title: t('tasks.empty'), text: t('tasks.emptyHint') }))
            : h(React.Fragment, null,
              h('div', { className: 'mt-taskTools' },
                h('div', { className: 'mt-search' },
                  h(IconSearch, { size: 15 }),
                  h('input', {
                    className: 'mt-input', type: 'search', value: taskQuery, placeholder: t('tasks.searchPlaceholder'),
                    'aria-label': t('tasks.searchAria'), onChange: event => setTaskQuery(event.target.value),
                  }),
                  taskQuery ? h('button', { type: 'button', className: 'mt-btn mt-btn--sm mt-btn--ghost', onClick: () => setTaskQuery('') }, t('tasks.clearSearch')) : null)),
              filtered.length === 0
                ? h('div', { className: 'mt-card' }, h(EmptyState, {
                  compact: true, icon: h(IconSearch, { size: 22 }), title: t('tasks.noMatch'), text: t('tasks.noMatchHint'),
                  actions: h('button', { type: 'button', className: 'mt-btn', onClick: () => setTaskQuery('') }, t('tasks.clearFilters')),
                }))
                : h('div', { className: 'mt-board', role: 'list' }, TASK_GROUPS.map(group => h('div', {
                  key: group, className: 'mt-column mt-column--' + group, 'data-status-group': group, role: 'listitem',
                },
                  h('div', { className: 'mt-columnHead' },
                    h('span', { className: 'mt-columnDot', 'aria-hidden': 'true' }),
                    h('span', { className: 'mt-columnTitle' }, t('tasks.group.' + group)),
                    h('span', { className: 'mt-count' }, String(groups[group].length))),
                  groups[group].length > 0
                    ? groups[group].map(task => h(TaskCard, {
                      key: task.id || task.title || 'task', task, t, changes: taskRelatedChanges(task, changes), onOpen: onOpenEvidence,
                    }))
                    : h('div', { className: 'mt-columnEmpty' }, t('tasks.group.empty')))))),
          h('div', { className: 'mt-card' },
            h('div', { className: 'mt-cardHead' },
              h('h3', { className: 'mt-cardTitle' }, h(IconList, { size: 16 }), t('tasks.changes.title'),
                h('span', { className: 'mt-count' }, String(changes.length)))),
            changes.length === 0
              ? h('div', { className: 'mt-empty mt-empty--compact' }, h('div', { className: 'mt-emptyText' }, t('tasks.changes.empty')))
              : h('div', { className: 'mt-changesList' }, changes.map((change, index) => {
                const files = changedFilesOf(change)
                const prHref = safeHttpUrl(change.prUrl)
                const task = tasks.find(item => item && item.id === change.taskId) || null
                return h('div', { key: change.id || ('change-' + index), className: 'mt-changeRow' },
                  h('div', { className: 'mt-changeMain' },
                    h('div', { className: 'mt-changeTitle' },
                      h('span', null, task ? task.title : (change.taskTitle || t('tasks.changes.unknownTask'))),
                      h(Pill, { tone: changeStateTone(change.state), small: true }, changeStateLabel(change.state, t)),
                      change.prState ? h(Pill, { tone: changeStateTone(change.prState), small: true }, tpl(t, 'tasks.changes.prState', { state: changeStateLabel(change.prState, t) })) : null),
                    h('div', { className: 'mt-changeSub' },
                      change.id ? h('span', { className: 'mt-mono' }, shortId(change.id)) : null,
                      change.headSha ? h('span', { className: 'mt-mono' }, tpl(t, 'tasks.changes.head', { sha: shortSha(change.headSha) })) : null,
                      h('span', null, tpl(t, 'tasks.changes.files', { n: files.length }))),
                    files.length > 0
                      ? h('div', { className: 'mt-files' },
                        files.slice(0, 8).map((file, fileIndex) => h('span', { key: file.path + ':' + fileIndex, className: 'mt-fileChip' },
                          file.path,
                          file.additions !== null ? h('strong', null, tpl(t, 'tasks.additions', { n: file.additions })) : null,
                          file.deletions !== null ? h('del', null, tpl(t, 'tasks.deletions', { n: file.deletions })) : null)),
                        files.length > 8 ? h('span', { className: 'mt-fileChip' }, tpl(t, 'tasks.changes.moreFiles', { n: files.length - 8 })) : null)
                      : h('div', { className: 'mt-tiny mt-faint', style: { marginTop: '6px' } }, t('tasks.changes.noFiles'))),
                  h('div', { className: 'mt-row', style: { alignItems: 'center' } },
                    prHref
                      ? h(ExternalAnchor, { href: prHref, label: change.prNumber ? tpl(t, 'tasks.pr', { number: change.prNumber }) : t('tasks.changes.openPr'), className: 'mt-small' })
                      : change.prNumber || change.prUrl
                        ? h('span', { className: 'mt-tag', title: change.prUrl || undefined }, change.prNumber ? tpl(t, 'tasks.pr', { number: change.prNumber }) : t('tasks.changes.openPr'))
                        : null,
                    task ? h('button', { type: 'button', className: 'mt-btn mt-btn--sm', onClick: () => onOpenEvidence(task.id) }, t('tasks.viewEvidence')) : null))
              }))))
      }

      const renderReleases = () => {
        if (!mission) {
          return h(EmptyState, {
            icon: h(IconRocket, { size: 22 }), title: t('overview.noMission.title'), text: t('overview.noMission.lead'),
            actions: h('button', { type: 'button', className: 'mt-btn mt-btn--primary', onClick: () => setTab('create') }, h(IconSpark, { size: 15 }), t('overview.noMission.cta')),
          })
        }
        const expUrl = String(config.experienceUrl || '')
        const expHref = safeHttpUrl(expUrl)
        const releaseEvents = sortedEventsNewest(events.filter(event => event && String(event.type || '').startsWith('release/')))
        return h(React.Fragment, null,
          h('div', { style: { marginBottom: '14px' } },
            h('h2', { style: { margin: '0 0 4px', fontSize: '18px', fontWeight: 685, letterSpacing: '-.012em' } }, t('releases.title')),
            h('p', { style: { margin: 0, fontSize: '13px', lineHeight: 1.6, color: 'var(--mt-ink-2)', maxWidth: '860px' } }, t('releases.subtitle'))),
          h('div', { className: 'mt-card' },
            h('div', { className: 'mt-cardHead', style: { marginBottom: 0 } },
              h('div', { style: { minWidth: 0, flex: '1 1 320px' } },
                h('h3', { className: 'mt-cardTitle' }, h(IconExternal, { size: 16 }), t('releases.experienceTitle')),
                expUrl ? h('div', { style: { marginTop: '8px' } }, h('span', { className: 'mt-url' }, expUrl)) : h('div', { className: 'mt-cardSub' }, t('releases.noExperienceUrl'))),
              h('div', { className: 'mt-row' },
                expHref ? h('a', { className: 'mt-btn mt-btn--primary mt-btn--sm', href: expHref, target: '_blank', rel: 'noopener noreferrer' }, h(IconExternal, { size: 13 }), t('releases.experienceLink')) : null,
                expUrl ? h(CopyButton, { t, copied: copiedKey === 'url:release-exp', onClick: () => { void copyToClipboard(expUrl, 'url:release-exp') } }) : null))),
          h('div', { className: 'mt-card' },
            h('div', { className: 'mt-cardHead' },
              h('h3', { className: 'mt-cardTitle' }, h(IconRocket, { size: 16 }), t('releases.listTitle'),
                h('span', { className: 'mt-count' }, String(releases.length)))),
            releases.length === 0
              ? h('div', { className: 'mt-empty' },
                h('div', { className: 'mt-emptyIcon' }, h(IconRocket, { size: 22 })),
                h('div', { className: 'mt-emptyTitle' }, t('releases.empty')),
                h('p', { className: 'mt-emptyText' }, t('releases.emptyHint')),
                h('div', { className: 'mt-emptyActions' },
                  h('button', { type: 'button', className: 'mt-btn', onClick: () => setTab('tasks') }, t('releases.emptyCta'))))
              : h('div', { className: 'mt-itemList' }, releases.map((release, index) => {
                const info = releaseStatusInfo(release, t)
                const rollout = clampPercent(release.rolloutPercent)
                const verdict = release.verdict || ''
                const deployedAt = release.deployedAt || null
                const createdAt = release.createdAt || null
                const endedAt = release.endedAt || null
                const observationUntil = release.observationUntil || release.observeUntil || null
                const commitSha = release.commitSha || release.headSha || ''
                const artifactDigest = release.artifactDigest || release.digest || ''
                const rollbackReason = release.rollbackReason || ''
                return h('div', { key: release.id || ('release-' + index), className: 'mt-item', style: { padding: '14px 15px' } },
                  h('div', { className: 'mt-itemHead' },
                    h('div', { style: { minWidth: 0, flex: '1 1 320px' } },
                      h('div', { className: 'mt-row' },
                        h('span', { className: 'mt-itemTitle', style: { flex: 'none' } }, release.version || '—'),
                        h(Pill, { tone: info.tone, dot: true }, info.badge),
                        h(Pill, { tone: info.tone === 'brand' ? 'brand' : info.tone === 'ok' ? 'ok' : info.tone === 'err' ? 'err' : 'dim', small: true }, info.statusLabel),
                        h(Pill, { tone: verdictTone(verdict), small: true }, verdictLabel(verdict, t))),
                      h('div', { className: 'mt-changeSub' },
                        deployedAt ? h('span', { title: fullTime(deployedAt) }, tpl(t, 'releases.deployedAt', { time: relativeTime(deployedAt, t) })) : null,
                        !deployedAt && createdAt ? h('span', { title: fullTime(createdAt) }, tpl(t, 'releases.createdAt', { time: relativeTime(createdAt, t) })) : null,
                        observationUntil && info.badge === t('releases.badge.observing') ? h('span', { title: fullTime(observationUntil) }, tpl(t, 'releases.observingUntil', { time: fullTime(observationUntil) })) : null,
                        endedAt ? h('span', { title: fullTime(endedAt) }, tpl(t, 'releases.endedAt', { time: relativeTime(endedAt, t) })) : null,
                        commitSha ? h('span', { className: 'mt-mono' }, tpl(t, 'releases.meta.commit', { sha: shortSha(commitSha) })) : null,
                        artifactDigest ? h('span', { className: 'mt-mono', title: artifactDigest }, tpl(t, 'releases.meta.artifact', { digest: shortSha(artifactDigest, 10) })) : null)),
                    h('div', { style: { minWidth: '150px', flex: '0 1 190px' } },
                      h('div', { className: 'mt-budgetLabel' },
                        h('span', { className: 'mt-small mt-muted' }, t('releases.rolloutLabel')),
                        h('strong', { className: 'mt-small' }, rollout === null ? '—' : tpl(t, 'releases.rollout', { n: formatNumber(rollout) }))),
                      h(Progress, {
                        value: rollout === null ? 0 : rollout, max: 100,
                        tone: info.tone === 'err' ? 'err' : info.tone === 'ok' ? 'ok' : info.tone === 'brand' ? 'warn' : '',
                        label: t('releases.rolloutLabel'),
                      }))),
                  rollbackReason ? h('div', { className: 'mt-errorBox', style: { marginTop: '9px' } }, tpl(t, 'releases.rollbackReason', { reason: rollbackReason })) : null)
              }))),
          h('div', { className: 'mt-card' },
            h('div', { className: 'mt-cardHead' },
              h('h3', { className: 'mt-cardTitle' }, h(IconClock, { size: 16 }), t('releases.events.title'),
                h('span', { className: 'mt-count' }, String(releaseEvents.length)))),
            releaseEvents.length > 0
              ? h('div', { className: 'mt-timeline' }, releaseEvents.slice(0, 16).map((event, index) => h(EventRow, { key: (event && event.id !== undefined ? event.id : 'rel-evt') + ':' + index, event, t })))
              : h('div', { className: 'mt-empty mt-empty--compact' }, h('div', { className: 'mt-emptyText' }, t('releases.events.empty')))))
      }

      const tabDefs = [
        { id: 'overview', label: t('tab.overview'), icon: IconGauge, count: 0 },
        { id: 'create', label: t('tab.create'), icon: IconSpark, count: 0 },
        { id: 'signals', label: t('tab.signals'), icon: IconSignal, count: findings.length + experiments.length },
        { id: 'tasks', label: t('tab.tasks'), icon: IconList, count: tasks.length },
        { id: 'releases', label: t('tab.releases'), icon: IconRocket, count: releases.length },
      ]
      const evidenceTask = evidenceTaskId ? tasks.find(item => item && item.id === evidenceTaskId) || null : null
      const evidenceTaskChanges = evidenceTask ? taskRelatedChanges(evidenceTask, changes) : []
      const evidenceTaskEvents = evidenceTask ? relatedEventsForTask(evidenceTask, evidenceTaskChanges, events) : []
      const renderTabPanel = () => {
        if (loading && !snap) {
          return h('div', { className: 'mt-card mt-loadingCard', role: 'status', 'aria-live': 'polite' }, h(Spinner), h('div', null, t('load.loading')))
        }
        if (loadError && !snap) {
          return h('div', { className: 'mt-card' },
            h(Banner, { tone: 'err', text: loadError }),
            h('div', { className: 'mt-row mt-row--end' },
              h('button', { type: 'button', className: 'mt-btn mt-btn--primary', onClick: () => setBootKey(key => key + 1) }, h(IconRefresh, { size: 14 }), t('load.retry'))))
        }
        if (!snap) {
          return h('div', { className: 'mt-card mt-loadingCard', role: 'status', 'aria-live': 'polite' }, h(Spinner), h('div', null, t('load.loading')))
        }
        const content = tab === 'create' ? renderCreate()
          : tab === 'signals' ? renderSignals()
            : tab === 'tasks' ? renderTasks()
              : tab === 'releases' ? renderReleases()
                : renderOverview()
        return h(React.Fragment, null,
          h('div', { className: 'mt-tabs', role: 'tablist', 'aria-label': t('tab.aria') },
            tabDefs.map(def => {
              const Icon = def.icon
              return h('button', {
                key: def.id, id: 'mt-tab-' + def.id, type: 'button', role: 'tab', className: 'mt-tab',
                'aria-selected': tab === def.id ? 'true' : 'false', 'aria-controls': 'mt-panel-' + def.id,
                onClick: () => switchTab(def.id),
              }, h('span', { className: 'mt-tabIcon' }, h(Icon, { size: 15 })), def.label,
                def.count > 0 ? h('span', { className: 'mt-count' }, String(def.count)) : null)
            })),
          h('div', { role: 'tabpanel', id: 'mt-panel-' + tab, 'aria-labelledby': 'mt-tab-' + tab }, content))
      }
      const statusPills = snap ? [
        h(Pill, { key: 'status', tone: statusInfo.tone, dot: true, pulse: statusInfo.pulse }, statusInfo.label),
        h(Pill, {
          key: 'isolation', tone: isolationTone(isolationMode),
          title: (isolationMode === 'same-user' ? t('isolation.sameUserTip') + ' · ' : '') + tpl(t, 'header.isolationTip', { adapter: config.workerAdapter || '—', isolation: isolationLabel(isolationMode, t) }),
        }, tpl(t, 'isolation.value', { mode: isolationLabel(isolationMode, t) })),
        h(Pill, {
          key: 'worker', tone: workerAvailable === true ? 'ok' : workerAvailable === false ? 'warn' : 'dim',
          title: runtime.workerDetail ? tpl(t, 'header.workerTip', { detail: runtime.workerDetail }) : undefined,
        }, workerAvailable === true ? t('worker.ready') : workerAvailable === false ? t('worker.notReady') : t('worker.unknown')),
      ] : []
      const modal = confirmState
        ? h(ConfirmDialog, {
          state: confirmState, onCancel: () => setConfirmState(null), onConfirm: onConfirmDialog,
          busy: busy === 'stop', t,
        })
        : evidenceTask
          ? h(EvidenceDialog, {
            task: evidenceTask, changes: evidenceTaskChanges, events: evidenceTaskEvents,
            onClose: () => setEvidenceTaskId(null), t,
          })
          : null
      const tickDisabled = !snap || busy !== '' || externalStop
      const tickTitle = t('header.tickTip') + (externalStop ? ' ' + t('overview.emergency.locked') : '')
      return h('div', { className: 'mt-root' },
        h('div', { className: 'mt-wrap' },
          h('div', { className: 'mt-header' },
            h('div', { style: { minWidth: 0 } },
              h('div', { className: 'mt-brand' },
                h('div', { className: 'mt-mark' }, h(TowerGlyph, { size: 26 })),
                h('div', { style: { minWidth: 0 } },
                  h('div', { className: 'mt-eyebrow' }, t('panel.eyebrow')),
                  h('h1', { className: 'mt-title' }, t('panel.title')),
                  h('p', { className: 'mt-sub' }, t('panel.subtitle')))),
              snap ? h('div', { className: 'mt-statusRow' }, statusPills) : null),
            h('div', { className: 'mt-headerSide' },
              h('div', { className: 'mt-headActions' },
                snap && missions.length > 1 ? h(React.Fragment, null,
                  h('label', { className: 'mt-srOnly', htmlFor: 'mt-mission-select' }, t('header.missionSelect')),
                  h('select', {
                    id: 'mt-mission-select', className: 'mt-select mt-select--compact', value: selectedValue,
                    disabled: busy !== '' || loading, title: t('header.missionSelect'), 'aria-label': t('header.missionSelect'),
                    onChange: onChangeMission,
                  }, missions.map(item => h('option', { key: item.id, value: item.id }, (item.name || item.id || '—') + (item.status ? ' · ' + missionStatusInfo(item, runtime, false, t).label : ''))))) : null,
                h('button', {
                  type: 'button', className: 'mt-btn', disabled: busy !== '' || loading, title: t('header.refreshTip'),
                  'aria-busy': busy === 'refresh' ? 'true' : 'false', onClick: onRefresh,
                }, busy === 'refresh' ? h(Spinner) : h(IconRefresh, { size: 14 }), busy === 'refresh' ? t('header.refreshing') : t('header.refresh')),
                h('button', {
                  type: 'button', className: 'mt-btn mt-btn--primary', disabled: tickDisabled, title: tickTitle,
                  'aria-busy': busy === 'tick' ? 'true' : 'false', onClick: onTick,
                }, busy === 'tick' ? h(Spinner) : h(IconPlay, { size: 13 }), busy === 'tick' ? t('header.ticking') : t('header.tick'))),
              snap ? h('div', { className: 'mt-headMeta' },
                runtime.lastTickAt ? h('span', { title: fullTime(runtime.lastTickAt) }, tpl(t, 'header.lastTick', { time: relativeTime(runtime.lastTickAt, t) })) : null,
                h('span', null, tpl(t, 'header.tickCount', { n: runtime.tickCount || 0 })),
                h('span', { title: fullTime(snap.now) }, tpl(t, 'header.updatedAt', { time: relativeTime(snap.now, t) }))) : null)),
          pollError && snap ? h(Banner, {
            tone: 'warn', text: tpl(t, 'header.pollError', { message: pollError }),
            onClose: () => setPollError(''), closeLabel: t('common.dismiss'),
          }) : null,
          banner ? h(Banner, { tone: banner.tone, text: banner.text, onClose: () => setBanner(null), closeLabel: t('common.dismiss') }) : null,
          renderTabPanel()),
        modal)
    }

    function errCode(error) {
      return error && error.code ? String(error.code) : 'error'
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        // Locale dictionaries are owned by the Client locale service.
        let disposeLocale = () => {}
        try {
          const maybeDispose = ctx.locale.register(NS, { zh, en })
          if (typeof maybeDispose === 'function') disposeLocale = maybeDispose
        } catch (error) {
          // Keep the panel usable with the embedded fallback dictionary if registration fails.
        }

        const t = ctx.locale.bind(NS)

        const call = async (action, payload) => {
          const connection = (() => {
            try { if (typeof ctx.get === 'function') { const value = ctx.get('connection'); if (value !== undefined) return value } } catch { /* optional */ }
            try { return ctx.connection } catch { return undefined }
          })()
          const rpc = connection && connection.rpc ? connection.rpc : (() => { try { return typeof ctx.get === 'function' ? ctx.get('rpc') : undefined } catch { return undefined } })()
          if (!rpc || typeof rpc.call !== 'function') return { ok: false, code: 'unavailable', message: 'connection.rpc is unavailable' }
          try {
            const result = await rpc.call('/api', 'missiontower/' + action, payload === undefined ? {} : payload)
            if (result && result.ok === true) return { ok: true, value: result.value }
            const error = result && result.error ? result.error : {}
            return { ok: false, code: errCode(error), message: error.message || '' }
          } catch (error) {
            return { ok: false, code: error && error.code ? String(error.code) : 'transport', message: error && error.message ? error.message : String(error) }
          }
        }
        const api = { call }
        const label = () => { try { return t('panel.label') } catch { return zh['panel.label'] } }

        // Own style element; removed when the Client module unloads.
        ctx.effect(() => {
          if (typeof document === 'undefined') return () => {}
          const previous = document.getElementById(STYLE_ID)
          if (previous) previous.remove()
          const style = document.createElement('style')
          style.id = STYLE_ID
          style.textContent = CSS
          document.head.appendChild(style)
          return () => { style.remove() }
        }, 'dsh-mission-tower: styles')

        ctx.effect(() => () => { try { disposeLocale() } catch { /* ignore */ } }, 'dsh-mission-tower: locale')

        ctx.effect(() => ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main',
          key: 'dsh-mission-tower',
          locale: NS,
          inject: () => ({ api }),
        }, MissionTowerPage)), 'dsh-mission-tower: main panel')

        ctx.effect(() => ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist',
          id: 'dsh-mission-tower',
          order: 25,
          locale: NS,
          label,
        }, SidebarIcon)), 'dsh-mission-tower: sidebar entry')
      },
    }
  },
})
