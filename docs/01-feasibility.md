# 任务塔（dsh-mission-tower）可行性评估

> 评估日期：2026-12-17（第二轮，围绕“人类只立项和实际使用体验，其余由系统自行运转”的目标重做）。依据为 DSH 源码的只读查证、GitHub 官方文档、公开研究与实践；DSH 基线为 `kw-96/deepseek-harness@468f585`（`0.3.0-alpha.1`），PR 防护塔基线为 `kw-96/dsh-pr-tower@86c37f0`。本文的“源码确认”均为静态查证，未在目标环境动态运行验证。
>
> 注：本文是设计阶段的研究与可行性依据；首版插件已按此方向落地，已实现范围与诚实边界见 [README](../README.md)。

## 1. 结论

**这个目标可以做成一个真正的产品，但要把它定义为“受托自治的自驱产品交付系统”，而不是“一个会自己写代码、自己评审、自己合并、自己越做越好的超级会话”。**

可信形态是：人类用一次**立项**给出意图、目标用户、体验成败标准、预算、授权与红线；系统把章程变成可执行约束，自主运营“体验感知 → 判断 → 选择 → 规划 → 实现 → 独立验证 → 合并 → 发布 → 观察 → 学习”的闭环。人类之后只是像用户一样使用产品，系统从真实使用里找问题、做实验、交付改进。**人类不参与日常审批，风险控制靠预授权、独立验证、受控发布、自动回滚与审计，而不是靠不断问人。**

把几条承诺分开看：

| 承诺 | 判断 | 说明 |
|---|---|---|
| 立项后在明确授权与预算内，系统自主走完“信号→方案→实现→验证→合并→发布→观察”的闭环 | **工程可行，工作量大，评分约 7–8/10** | DSH 已有 Agent 生命周期、隔离 worktree、PR 状态与锁 head 合并、出进程 ACP/SDK 等原语；GitHub 有 App、Rulesets、auto-merge/merge queue、部署状态。缺口是耐久调度与账本、独立验证、发布控制、体验探针与权限隔离，全部要新建并实机验证 |
| 人类除立项与体验外不做例行动作，仍能持续可靠交付 | **可设计、有平台基础，评分约 7/10** | GitHub 合法路径是 0 个必需人工 review + 独立必需检查 + auto-merge/merge queue，而不是自我批准或 bypass。前提是立项时就把仓库、Bot、规则集、体验环境、回滚与预算配置成“自驱兼容”；不兼容的仓库直接不纳入 |
| 无人审核下长期保持中低风险可逆变更的质量 | **有希望但尚未被普遍证明，评分约 5–6/10** | 确定性测试、独立 Verifier、金丝雀与自动回滚能显著降低风险；但功能测试全绿不等于架构健康与长期可维护。已有全关人工审查后因维护性退化而回退的一手报告；必须用架构护栏、结果指标与试点数据校准 |
| 系统自主决定产品做什么并能持续做出用户喜欢的产品 | **部分可行、不能保证，评分约 3–4/10** | 系统可基于真实行为与反馈持续优化可观察的体验，也可用合成旅程做回归；但产品品味、真实采用、信任、付费意愿与非用户需求不能由模型闭门替代。用户“实际使用”是最终裁判，也是这个模式的必要输入 |
| 7×24 不间断运行 | **插件自身做不到，依赖部署，评分取决于运维** | DSH 没有内置守护进程，Host 退出/机器休眠时插件停止；需要独立常驻实例 + 外部 supervisor（Windows 服务/任务计划、systemd、容器重启策略等）以及插件的崩溃恢复设计 |

主观评分用于排序投入，不是精确预测。最关键的结论是：**“人类只立项和体验”在治理上成立的前提，是把原本靠人做的判断变成机器可执行的章程、可复核的证据、可逆的发布和真实的体验信号；任何一环缺失，系统要么跑偏，要么只能频繁找人。**

## 2. 目标与角色再定义

### 2.1 委托人 + 体验者

| 角色 | 做什么 | 不做什么 |
|---|---|---|
| 人类（委托人 / 体验者） | 立项：目的、目标用户、体验北极星与护栏、范围与非目标、授权、预算、红线、体验入口；之后实际使用产品；极少见地修订章程或急停 | 不写逐条需求、不分诊 Issue、不批准任务或主题、不看 PR、不点合并、不批准发布、不盯 CI、不替系统找每个 bug |
| 任务塔（受托系统） | 在章程内维护路线图与机会池、设计实验、拆解与实现、独立验证、合并、发布、观测、回滚、学习、复盘；对结果负责并留证据 | 不修改章程、预算、红线或权限；不发起未立项的新项目；不替用户定义什么算“好用”；不做未授权不可逆动作 |
| 真实使用 | 人类自然使用、留存或离开、自愿留下轻量感受 | 不需要为了让系统通过而按脚本测试；合成旅程与自动化是系统的责任 |

### 2.2 “只立项和体验”成立的三个必要条件

1. **可委托的意图**：立项必须把目的、目标用户与体验成败说清楚到能推导指标和验收；宽泛到无法判断的意图，系统只能猜。好的立项未必长，但一定有可观察的结果。
2. **可执行、不可自改的证据体系**：验收标准能落成测试/不变量/观测；门禁、评分器、CI 与阈值由验证方掌握；Builder 不能改考官、不能给自我报告盖章；绿灯与真实使用不一致时以护栏和回滚兜底。
3. **可观测、可更新、可回退的体验面**：人类使用的版本能被系统自动更新到新构建，遥测与反馈能回流，出了问题能在用户察觉前或刚察觉时退回健康版本。没有体验面的项目只能做工程任务，不能闭环地“感知体验”。

## 3. DSH 的真实能力与硬边界

以下均基于 DSH 源码仓库 `kw-96/deepseek-harness@468f585` 的只读查证，链接指向公开固定提交。

### 3.1 可直接利用的原语

| 能力 | 源码确认的事实 | 任务塔怎么用 | 必须知道的限制 |
|---|---|---|---|
| Agent 会话驱动 | [`ctx.agents.create/resume/get`](https://github.com/kw-96/deepseek-harness/blob/468f585/packages/core/agent/README.md) 返回持有生命周期的 `AgentHandle`；`agent.followup()` 发消息，`agent.cancel()` 取消，`whenIdle()` 等空闲，`handle.dispose()` 回收；`ctx.sessionQuery` 可读完整日志/turn/tool 事件；`sessionController` 提供 `prompt/state/wait/cancel/events`，但只在 Web 组合挂载 | 在控制面内做轻量角色；或作为出进程 Worker 的协议基础 | `prompt accepted` 只表示进入 inbox；`wait idle` 对冷会话无证明力；`turn/end=completed` 不等于验收通过；Agent 生命周期归创建者 fiber，取消不等于释放；preset 恢复按 Session 记录而非当前设置 |
| 出进程自动化：ACP | [`dsh-acp`](https://github.com/kw-96/deepseek-harness/blob/468f585/packages/acp/acp/README.md) 是 automation-only 的 stdio ACP 服务：`session/new`、`resume`、`list`、`close`、`set_config_option`、`prompt`、`cancel`；一个连接可并发多会话；`session/prompt` 等待根与后代活动、输出与持久化静止后才返回；权限提示可由客户端自动应答；不提供 DSH 特有 UI 卡片 | **隔离 Worker 与 Verifier 运行时的首选传输之一**：控制面按任务启动独立的 ACP Worker 运行时，一问一答、可取消、可恢复、结构化更新 | 不提供交互式 UI/计划卡片/终端；需要自己实现客户端、进程生命周期、工作树与证据收集；是否能在独立 OS 用户/容器内稳定运行需目标环境实测 |
| 出进程自动化：SDK | [`dsh-sdk-client`](https://github.com/kw-96/deepseek-harness/blob/468f585/packages/sdk/client/README.md) 可启动带指定 profile 的 DSH 子进程，经 stdio JSON-RPC `run()`、`resumeSession()`、监听通知；[`sdk-jsonrpc-server`](https://github.com/kw-96/deepseek-harness/blob/468f585/packages/sdk/server/README.md) 提供会话、审批请求、工作目录设置等；可配独立 `dshHome` | 另一种 Worker 运行时/测试驱动方式；也适合脚本化控制器 | 同样需自行控制进程/cwd/凭据/预算；版本绑定以当前源码为准 |
| Forge / GitHub | [`forge`](https://github.com/kw-96/deepseek-harness/blob/468f585/packages/experimental/forge/README.md) 注册 provider，批量轮询 PR 状态、diff、检查、评审线程；`markReady`；`merge(ref,{method,headSha})` 在 head 仍匹配时**即时直接合并**，结果区分 `stale`、`failed`、`unknown`、`unauthenticated`；支持更新分支、重跑检查与 `setAutoMerge`；[`forge-github`](https://github.com/kw-96/deepseek-harness/blob/468f585/packages/experimental/forge-github/README.md) 通过宿主 `gh` 工作 | 控制面的 PR 状态机、合并前预检与锁 head 直接合并（无原生队列时）；原生 auto-merge 仅作辅助 | experimental；只轮询、无 webhook；快照结果进程内、重启后重查；检查上下文只取前 100 个；`merge` 不入 merge queue，分支要求 merge queue 时 `setAutoMerge` 不可用，原生队列需独立 `gh`/API 入队适配器并重验 `merge_group` head；权威状态回读 GitHub |
| 隔离工作树 | [`worktree`](https://github.com/kw-96/deepseek-harness/blob/468f585/packages/experimental/worktree/README.md) 从本地提交/远端分支新建分支与独立 worktree，并让会话切入；归档时安全清理 | 控制面管理一任务一工作树；或自管 `git worktree` | linked worktree 的真实 `.git` 在 workspace 外：macOS/Linux 的动态 grant 覆盖整个 common Git dir（含 hooks/config）；**Windows 上 grant 不生效，`workspace-write` 下不能在 linked worktree 里 `git add/commit`**。因此建议 **Worker 只编辑/跑测试，由控制面在验证 diff 后代为提交到任务分支**，同时避免进入 DSH 的 Git 授权坑 |
| 持久化 | [`storageDomain`](https://github.com/kw-96/deepseek-harness/blob/468f585/packages/storage/storage-domain/README.md) 提供按记录 schema 校验、写确认耐久的 KV；普通文件可原子写 JSON | 小型状态记录，或自建单写事务账本 | 无跨表事务；默认 JSON 后端整文件重写且**无跨进程锁**；SQLite 后端不等待忙锁且同步阻塞；`domain/changed` 仅进程内。任务/租约/outbox 必须由插件自己在单写者下串行或用自有 SQLite 事务实现 |
| 插件 UI 与 RPC | Client 插件可注册 `sidebar.panellist` 与 `main` 面板、locale、样式；Host 与 Client 可用生成式 Typert Remote，或通用 [`connection.rpc.handle/fetch`](https://github.com/kw-96/deepseek-harness/blob/468f585/packages/client/connection/README.md)；内置 `shell.overlay` toast、Session 跳转等 | 立项向导、控制塔总览、体验信号、审计、急停 | 第三方面板不在 DSH Desktop 内置 analytics 覆盖内，任务塔需自建事件记录；无通用跨设备推送中心；内置 Like/Dislike 仅聊天消息可用，不应程序化代点 |
| 沙箱与权限预设 | 基础组合提供 `read-only`（只读 + ask）、`workspace-write`（写工作区 + ask）、`danger-full-access`（无沙箱 + never）。shell 子进程走 `bash/pwsh-sandbox`；文件工具写操作走 `fs-sandbox` | 需用 profile patch 自定义 `worker-confined = workspace-write + never`（shipped `workspace-write` 捆绑 `ask`），作为**防误伤**约束，并在 ACP 客户端拒绝一切权限请求 | **三平台都只限写（且 Windows 为 `partial`：hard link、AppContainer ACL 边界等）；读取与网络均不受限；Linux bwrap 有私有 PID namespace，macOS/Windows 不隔离进程可见性**。`never` 是拒绝所有审批请求而非允许一切；Host 插件/直接 Node/自写工具不受沙箱约束；`auto` review 是实验性逐调用模型风险分类，允许后以 Full access 执行、可能误放/误拒并额外耗 token，Worker 不应启用 |
| 凭据存储 | [`credentials-local`](https://github.com/kw-96/deepseek-harness/blob/468f585/packages/credentials/credentials-local/README.md) 用 OS 用户权限保护文件；Host 代码可调用 `gh`/`git` 并只用宿主登录态 | 控制面持有 Bot 身份与发布凭据 | 与 Worker 同一 OS 用户时，Worker 可读 `.credentials.yaml`、gh/git 配置、`~/.ssh`、`.env`；环境变量清理只是关键字启发式（丢掉名称含 `KEY`、`PASSWORD`、`SECRET`、`TOKEN` 的变量与全部 `DSH_*`），挡不住文件/keyring/`SSH_AUTH_SOCK` 等。**硬隔离必须在外部信任域实现** |
| 反馈与遥测 | DSH 有 [`message-feedback`](https://github.com/kw-96/deepseek-harness/blob/468f585/packages/feedback/message-feedback/README.md)、[`command-feedback`](https://github.com/kw-96/deepseek-harness/blob/468f585/packages/feedback/command-feedback/README.md)、[`otel`](https://github.com/kw-96/deepseek-harness/blob/468f585/packages/telemetry/otel/README.md)、`sessionQuery`、`tokenMeter`、sessionStats 等；基础组合默认挂载 `session-telemetry-otel`（`FEEDBACK_ONLY`，带默认采集地址）与默认开启的 `session-log-deepseek` | 任务塔自身执行统计用 `sessionQuery`/stats/tokenMeter 对账；产品体验遥测只用自建最小化探针 | message/session feedback 是受信调用方模型、无认证 actor；**新增/编辑任何 feedback（含人工 `/feedback`）都会触发截至该事件的完整规范会话前缀 OTel 导出**；`session-log-deepseek.enabled` 默认 true，随官方模型请求附带最长 8 MiB 未确认完整会话日志后缀（可含消息、工具参数/结果、路径）。专用 Host/Worker/Verifier profile 必须设非空 `DSH_TELEMETRY_DISABLED` 并设 `session-log-deepseek.enabled:false`，不把内置反馈当遥测；第三方插件面板不自动采集 |

### 3.2 不能用错“现成编排”

| 机制 | 为什么不能当任务塔的耐久调度器 |
|---|---|
| [`schedule`](https://github.com/kw-96/deepseek-harness/blob/468f585/packages/schedule/schedule/README.md) | Host 必须在运行；重启后重复任务只补最近一次；回执只表示到 inbox，不是模型完成；投递至少一次且无尝试/租约/重试语义。最多用于幂等心跳/摘要唤醒 |
| [`goal`](https://github.com/kw-96/deepseek-harness/blob/468f585/packages/goal/goal/README.md) + round-driver | 只推进同一 Session；恢复/fork 后 activation 解除需显式重新 arm；取消/卸载/达到上限会停；没有独立评估器，模型自报完成 |
| [`Ralph`](https://github.com/kw-96/deepseek-harness/blob/468f585/packages/experimental/tool-ralph/README.md) | 实验性、前台循环、全新 child 每轮只有有限交接；无后台任务/恢复/墙钟；普通 child 失败终止整个 run |
| [`workflow`](https://github.com/kw-96/deepseek-harness/blob/468f585/packages/workflow/workflow/README.md) | 一次任务内有界 fan-out；文档明确 foreground collection only、无 journaling/resume；重启不能续跑。可作实现/验证内部子流程 |
| `subagent` / `agent-team` | 绑定活父树/容量，满员直接拒绝而非排队；Agent Teams 共享 checkout，写作用域仅告警不阻断；不能跨进程恢复，不能作写锁或全局队列 |
| [`jobs`](https://github.com/kw-96/deepseek-harness/blob/468f585/packages/jobs/jobs/README.md) | 进程内内存注册表，属于 Agent 会话；Host 退出/owner dispose 即取消并丢失运行态；不排队、重启不恢复 |
| [`session-auto-resume`](https://github.com/kw-96/deepseek-harness/blob/468f585/packages/experimental/session-auto-resume/README.md) | experimental、默认关；只救普通 Session 最后被中断的 turn，不保证重试与副作用对账，one Host per home。不能当业务恢复 |

### 3.3 常驻部署、重启与多实例

- **可与桌面并存但必须隔离数据**：源码支持用非保留 profile 从 `web` 模板初始化（如 `dsh --profile tower --from-default-profile web`），以 `--no-open --host 127.0.0.1 --port 0` 或选定空闲 loopback 口运行；桌面占用的 `desktop` profile 由 Electron 管理。只换 profile 名不够：默认共用同一 `DSH_HOME` 下的 sessions/storages，而 storage-json 无跨进程锁；专用常驻实例应使用**独立 `DSH_HOME`**（独立 profile、Bot 凭据、sessions、账本、日志），并保证一 home 一 Host。
- **无内置守护**：DSH 无 `--daemon`/服务安装器；`headless` 是一次性任务，`sdk`/`acp` 为 stdio 服务；需外部 supervisor 负责开机启动、崩溃拉起、单实例与健康检查。桌面“关闭窗口”只是隐藏到托盘，真正 Quit/OS 关机/更新/fatal error 会终止，插件无权否决；CLI SIGTERM 只给约 5 秒优雅 dispose，超时强杀；Desktop 退出链路也有超时后 SIGKILL。**插件必须假设随时被杀。**
- **HMR 与升级**：Web 模板常开 HMR，运行中重载会卸载/重建插件并终止其 owned Agents；常驻自驱模式必须在 profile patch 中实际禁用 DSH 的 `hmr` 行（不是改一个不存在的内置布尔开关），或先把账本置为 draining 并等租约/工作安全落盘再升级。外部 supervisor 还需提供 Host 不可写的急停状态与停止/吊销凭据能力，不能只依赖 Host 自己的 UI。
- **远程访问**：专用 Web Host 的 URL/launch token 只给授权用户；跨机应经 TLS 反代并显式配置可信 host，不直接暴露 loopback 端口。
- **未动态验证**：以上来自 CLI/desktop/host 源码与 README，实际 Windows 服务/任务计划与容器/VM 托管、独立 `DSH_HOME` 启动、ACP Worker 在独立 OS 用户下运行都要在实施前做隔离验收。

### 3.4 硬边界清单

1. DSH 沙箱不提供读隔离、网络隔离或设备隔离；Linux bwrap 有私有 PID namespace，但 macOS/Windows 不隔离进程可见性；不是 VM/容器，也不是凭据/多租户边界。
2. 同 OS 用户的 Worker 能读取控制面可读的任何凭据与数据。要“Worker 拿不到 GitHub/部署/控制面凭据”，必须把 Worker 运行时放进独立低权限 OS 账户/容器/VM，不挂载宿主机凭据目录，限制网络出口；只给受限模型网关的短期限额令牌或本地代理（模型访问本身需要受限凭据，不能声称 Worker 完全无任何凭据）；控制面留在另一信任域。
3. 插件自身是受信代码，没有插件沙箱；控制面代码必须自己加固子进程（无 shell、清理环境、禁 hooks/filters、校验参数与路径）。
4. `workspace-write` 只是防误伤写边界；Windows 上是 `partial`；linked worktree 的 Git 写授权在 Windows 不生效。控制面代做 git commit/push 更稳。
5. `approval: never` 不是授权，而是遇到升级请求直接拒绝；不要让无人值守任务依赖 `ask` 或浏览器有人点同意。
6. 所有状态机、租约、幂等、outbox、对账、发布回滚、体验指标都是任务塔自己的职责，DSH 没有提供现成的自治交付平台。

## 4. PR 防护塔参照分析

[PR 防护塔](https://github.com/kw-96/dsh-pr-tower/tree/86c37f0) 是一个成功的窄域后台修复插件，可以借鉴工程骨架，但不能直接放大成任务塔：

**可复用模式**

- 薄 Host 入口 + `ctx.effect` 清理 + 延迟 RPC；Client 作为动态模块注册侧栏面板，轮询自己的 Host API 展示状态。
- 持久状态、任务创建时冻结执行身份/预算快照；每 tick 单飞协调；成功后以真实 Git 摘要交接；有界轮次/接力/冲突修复预算。
- Host 侧对 `gh`/`git` 的环境清理、无 shell `execFile`、禁 hooks/filters；合并前校验仓库/分支/base 归属，先 Ready 并重读 PR，再用 `--match-head-commit` 锁 head；失败重读权威状态分类 `unknown`/`stale`；合并确认 `merged=true` 后再记账。
- 可证明安全的清理：路径词法+realpath 检查、忽略项保护、HEAD 证明、lease 删除远端分支。

**不能照搬的根本假设**

- 触发源只有“已合入 PR”，没有立项、产品发现、PR 前独立验证、发布与体验反馈闭环。
- Host 只解析模型自报 `DONE` 就完成任务，不独立核验测试与验收；`done` 且无修复 PR 也会在 UI 显示完成。
- 同一工作区多个任务共享一个长对话 Session，靠提示词声明“历史别沿用”，上下文隔离不足；默认修复模式是 `danger-full-access`，权限边界主要靠提示词，自动合并只针对自己修复的 PR。
- 不拥有持久队列的多进程互斥；状态 JSON 无跨进程锁，内存先于落盘发布（写失败可能内存已脏）；`stop()` 不完整停止/drain 在途任务；无发布、遥测、实验与学习。
- 实现集中在约 2500 行的 `tower.js` 与 1500 行的 `client.js`，覆盖大量内部/experimental 服务；升级脆弱、DDL 与文档漂移已出现。

任务塔需要保留它的**持久状态机、最小单飞、权威重读、条件写、可证明清理、真实摘要交接**等方法，同时重写触发、角色与并发拓扑、完成门禁、权限模型、持久运行层，并新增产品闭环。

## 5. 原有六条构思逐项重评

### 5.1 GitHub 远程仓库与本地工作区配对：保留并升级为“可自驱性预检”

配对仍需要 GitHub host/`owner/repo`、目标分支、本地仓库根、Bot 身份、仓库策略。新增：Bot 权限清单、默认分支 Ruleset 是否 checks-only 且 0 人工批准、required checks 是否来自预期验证方、是否支持 auto-merge/merge queue（按计划与仓库类型）、Actions 费用预算、是否允许 workflow 无需人工批准即运行（App token vs `GITHUB_TOKEN`）。不兼容时在立项阶段解决或排除，不能让系统到了合并时才发现“平台要求人工批准”。

### 5.2 7×24 依据文档与目标，同工作区最多 5 个并行会话：可行，但隔离与调度要求更高

- 5 是资源上限不是目标；无就绪任务时应为 0。需要按任务 DAG、文件作用域租约、全局资源与机器预算调度，优先使用“控制面自有持久队列 + 隔离 Worker 运行时（ACP/SDK 子进程/容器）”，而不是把 5 个写手塞进同一 Host 的共享工作区和共享对话。
- Worker 没有 GitHub/部署凭据；控制面拥有提交、推送、合并、发布。每任务独立工作区/分支/会话/验证。
- 并行会增加 Git fetch/ref、缓存、端口、数据库迁移与 CI 争用，必须仓库级锁、独立构建缓存、临时端口与合并队列协调。

### 5.3 从 Issue 自动优化迭代：扩展为“真实使用信号驱动的持续发现”

Issue 只是信号来源之一，且不能由人每天分诊。系统要能读取崩溃/错误、性能、行为漏斗、轻量体验反馈、日志、合成旅程与研究；Issue 仍可为显式输入，但只处理可信作者/授权标签，正文、评论、链接、遥测里的文字一律是不可信数据，防提示注入。系统自主聚类、去重、量化、排序与实验；自产候选不再一律禁止，而是靠证据门槛、去重、预算、WIP 上限、结果裁决防自激。

### 5.4 自行寻找对标、完善 UI/UX 与算法：可行，但改成“研究→可证伪假设→小实验”

产品方向由立项意图约束，具体路线图归系统。研究可周期性扫描公开对标、行业实践与许可证信息，但外部代码不直接抄入；许可证、来源、安全与供应链检查由确定性策略执行。体验/UI/算法改动必须有基线、目标指标、护栏与回滚，并在真实使用或足够严格的合成/离线评测上验证。合成用户与 LLM Judge 只能做红队、假设筛选与回归，不能代替真实采用；探索预算、隔离子实验与停止规则防跑偏。

### 5.5 自评估、自迭代、自建 PR 并自动合并：升级为核心默认路径，包含发布与回滚

没有人工审 PR 后，必须由四层替代：**独立可执行门禁**（Builder 不可改考官）、**新鲜上下文只读 Verifier 与异质专业审查**、**平台强制合并规则与合并队列**、**灰度/金丝雀与自动回滚**。自动合并只在预授权且具备这些条件的仓库生效；发布同样自动，不可逆变更与无自动验证手段的变更是范围外（立项解决或不做），不是转成日常审批。全绿不等于长期健康，需要架构 fitness、复杂度/重复/依赖方向、变异测试、逃逸缺陷与回退率等护栏；全人工审查关闭后维护性退化的反面案例必须纳入设计。

### 5.6 “类 Super-agent”：保留多角色与持久状态，去掉单会话大脑

持久的是章程、账本、证据、知识、指标与决策，不是一段无限增长的对话。角色分离：体验分析、产品策略/规划、研究、构建、独立验证、发布/SRE、记忆整理；调度、预算、门禁、合并、发布由确定性控制面执行。每次执行从任务包与证据重建新鲜上下文，模型只在需要判断的节点被调用。

## 6. 外部证据：平台事实、工程实践与边界

### 6.1 GitHub 平台：自动合并可行，但必须按规则而不是绕过规则

| 主题 | 已查证事实（2026-12-17） | 设计含义 |
|---|---|---|
| 身份 | [GitHub App 安装令牌](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-an-installation-access-token-for-a-github-app)默认 1 小时过期，按安装时授予的权限与可选仓库收窄；fine-grained PAT 属于个人、组织可要求审批且官方列有功能缺口；classic PAT 权限粗；GITHUB_TOKEN 仅限当前仓库 job | 首选 GitHub App；长期自治不要用个人 wide-scope PAT |
| 权限拆分 | Git 写需 `contents`；改 `.github/workflows` 需额外 `workflows`；`actions`、`deployments`、`checks`/`statuses`、`administration` 各自独立（[权限表](https://docs.github.com/en/apps/creating-github-apps/registering-a-github-app/choosing-permissions-for-a-github-app)） | 至少四身份，且都是控制面持有、绝不发给实现 Worker：**ChangeAuthor**（写分支/开 PR）、**VerificationReporter**（只读代码+写 checks/statuses 的必需验证签名）、**Integrator-Release**（合并/部署状态）、**Discovery-Metrics**（读遥测+issues）。自治 App 不授 `administration`、`secrets`、`workflows` 写；平台层用预期来源 App 约束必需检查 |
| 自动合并规则 | [Rulesets](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/available-rules-for-rulesets) 可要求 PR 与必需状态检查而不要求任何人工 approval；required approvals 为 0 时无需人工 review；[auto-merge](https://docs.github.com/en/pull-requests/how-tos/merge-and-close-pull-requests/automatically-merging-a-pull-request) 等必需检查满足后自动合并；作者不能批自己的 PR，GitHub App/Copilot 无自批例外，不应把 bot 放入 bypass | 合法路径是 **checks-only + 0 required approvals + 独立必需检查 + auto-merge/merge queue**，不是自我批准。任务塔的独立验证必须成为 **VerificationReporter 对确切 head 签发的 Ruleset 必需检查**，否则原生 auto-merge 只看 CI，不会强制 Tower 对新 head 重验。ruleset 按目标分支生效，不会因作者是 bot 豁免；坚持人工 review 的既有 `main` 不能纳入全自治，除非组织层改策略 |
| 合并竞态 | [gh pr merge](https://cli.github.com/manual/gh_pr_merge) 支持 `--match-head-commit`；REST 合并带 `sha` 在 head 变化时拒绝；官方现推荐异步合并 API（2026），`enqueued` 不代表已合并，需查询最终 merged/[PR REST](https://docs.github.com/en/rest/pulls/pulls)；merge queue 以 `merge_group` 触发必需检查；strict up-to-date 防 base 漂移。DSH `forge.merge` 只做即时直接合并、不入队，分支要求 merge queue 时 `forge.setAutoMerge` 不可用 | 三条路径分开：控制面串行队列用 `forge.merge`/`gh --match-head-commit` 锁定最终 head 直接合并；原生 auto-merge 依赖 VerificationReporter 对每个 head 签发必需检查；原生 merge queue 需独立 gh/API 入队适配器，Tower 对整合后的 `merge_group` head 重新验证签发。合并后仍须重读确认，不把命令退出码或 `enqueued` 当成功 |
| 计划与可用性 | Rulesets 与 auto-merge 公开仓库 Free 可用（私有需 Pro/Team/Enterprise）；[merge queue](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/configuring-pull-request-merges/managing-a-merge-queue)适用于组织拥有的公开仓库或 Enterprise 云组织私有仓库，个人仓库不可假定可用；Actions 创建/更新 PR 的工作流需人工批准，而 GitHub App 创建的 PR 可自动运行 | 自驱预检按仓库所属与计划判定；个人仓库可 `--match-head-commit` 自管串行合并队列，但缺少平台级联合重验；能力不足时不宣称全自动 |
| Actions 成本与安全 | 2026 计费按包含计算用量美元额度：Free 约 $12 等值、公开仓库标准 runner 免费；产物/缓存另计；[Actions 安全](https://docs.github.com/en/actions/reference/security/secure-use)警告 `pull_request_target` 与不可信代码；[fork 审批](https://docs.github.com/en/actions/managing-workflow-runs-and-deployments/managing-workflow-runs/approving-workflow-runs-from-public-forks) | 事件驱动、取消过期运行、超时、路径感知测试；必需 workflow 避免被 path filter 跳过导致永久 pending；用 `merge_group` 触发；不要在校验不可信 PR 时给 secrets/写权限；自托管 runner 不作为廉价不可信执行环境 |

### 6.2 自主交付实践：有鼓舞性证据，也有明确的失败教训

| 来源 | 看到了什么 | 对任务塔的指导 |
|---|---|---|
| [OpenAI《Harness engineering》](https://openai.com/index/harness-engineering/)（第一方自述，未独立审计） | 团队约 5 个月从空仓库构建内部 beta，无人工手写代码；关键是把环境、反馈回路与约束做好：人类掌舵、Agent 执行；仓库是记录系统；架构/品味做成自定义 linter 与结构测试；每个 worktree 可启动应用、接入可观测与浏览器调试；人 QA 容量成了瓶颈 | 验证“受控环境下高度自动化交付”可行；任务塔要把环境、可观测、机械约束、可复现验证作为一等能力；也提醒上下文/文档要结构化，不能靠巨大提示词 |
| [StrongDM《Software Factories》](https://factory.strongdm.ai/)（强主张，第一方，未独立验证；见 [Simon Willison 摘要](https://simonwillison.net/2026/Feb/7/software-factory/)） | 自述代码不得人写、不得人审；担心 Agent 改测试/过拟合，因此把 E2E 用户故事放成外部 holdout scenarios，用“满足意图的轨迹比例”而非单一 green；搭建外部服务数字孪生做高频场景验证与故障注入 | 验收套件应由验证方掌控、在 Builder 可写域之外；多轨迹概率评估比单个绿勾更稳健；数字孪生保真度与 LLM Judge 偏差是风险，不可当真实用户 |
| [HumanLayer《Why Software Factories Fail》](https://github.com/humanlayer/advanced-context-engineering-for-coding-agents/blob/main/wsff.md)（有立场的作者自述） | 自述全关人工审查后反复出现难定位的严重问题、宕机与用户不满，最终重写并恢复代码审查；核心论点是模型被训练为让测试通过，而架构退化/维护成本延后显现 | 必须独立测量结构熵、回归率、回滚率、逃逸缺陷与长期维护成本；不能用局部绿灯代替系统健康。这是“全绿≠可维护”的直接反例 |
| [Netflix Kayenta](https://netflixtechblog.com/automated-canary-analysis-at-netflix-with-kayenta-3260bc7acc69) | 自动金丝雀分析：独立基线与金丝雀集群、数据验证与清洗、统计比较、评分，驱动 Spinnaker 推进或回滚 | 发布判断应是独立的取数—验数—统计—决策控制器，不是编码 Agent 看两眼监控；任务塔的 Release Controller 要有统计与数据质量门槛 |
| [karpathy/autoresearch](https://github.com/karpathy/autoresearch) | 单文件、固定预算、单一自动指标、评估器不可被 Agent 修改；每小时约十余次、整夜约百次实验 | 自驱循环在快反馈、可测、窄域极强；外推到多目标产品需更丰富信号与护栏；评估器必须不可被优化者改写 |
| [Darwin Gödel Machine](https://arxiv.org/abs/2505.22954)、[AlphaEvolve](https://deepmind.google/discover/blog/alphaevolve-a-gemini-powered-coding-agent-for-designing-advanced-algorithms/) | 在代码/算法基准上用自动评估器驱动自改进，分数显著提升；有 sandbox/人工监督边界 | 自修改只在可验证目标上被证明；不能让被优化者改评分器；任务塔自改必须走同样独立验证且治理代码受保护 |
| [GitHub Copilot cloud agent](https://docs.github.com/en/copilot/concepts/agents/cloud-agent/risks-and-mitigations) | 受限临时环境、限定分支/网络/凭据、内建安全扫描与第二意见，但官方仍要求人审与合并、不能自批 | 行业前沿默认仍保留人审；任务塔去掉人审必须用更强独立验证与发布回滚补偿，不能把厂商安全模型当已解决 |

### 6.3 验证、评测与模型局限

- **外部可执行反馈不可替代**：Huang 等 [ICLR 2024](https://arxiv.org/abs/2310.01798) 表明没有外部反馈时 LLM 的“自我纠正”可能无效甚至更差；因此独立 Verifier 要拿测试/运行证据，不是同模型再想一遍。异质模型/不同上下文可作补充（[GitHub Rubber Duck 实验](https://github.blog/ai-and-ml/github-copilot/github-copilot-cli-combines-model-families-for-a-second-opinion/)，厂商自评），但确定性门禁与真实观测才是硬依据。
- **测试武器化**：StrongDM 的担忧、Software Engineering 的 oracle 问题与 [Atlassian ASE 2025 代码评审研究](https://arxiv.org/abs/2510.05450) 都表明审查与测试既能发现问题也会漏掉设计/维护性问题。需要验收套件隔离、变异测试/属性测试、[变质测试](https://doi.org/10.1145/3143561)、旧版/多实现差分、架构不变量与逃逸缺陷回归。
- **基准是弱代理**：[SWE-bench Pro](https://arxiv.org/abs/2509.16941) 报告当时强模型仅约 23%，与热门 Verified 70%+ 反差大；[SWE-Bench Illusion](https://arxiv.org/abs/2506.12286) 与 [OpenAI 停止评估 SWE-bench Verified 的说明](https://openai.com/index/why-we-no-longer-evaluate-swe-bench-verified/)指出污染/测试缺陷/记忆；[Agentless](https://arxiv.org/abs/2407.01489) 说明受约束流水线可能比复杂 Agent 更便宜可靠。METR [2025 RCT](https://metr.org/blog/2025-07-10-early-2025-ai-experienced-os-dev-study/)中开发者完成熟悉仓库任务反而慢 19%，但事前预计快 24%、事后仍感觉快 20%；[2026 更新](https://metr.org/blog/2026-02-24-uplift-update/)承认后续数据存在选择偏差。**自报生产力与产出量不可信，必须度量真实交付与使用结果。**

### 6.4 发布治理、体验信号与反指标游戏

- **发布解耦与自动回滚**：CNCF [OpenFeature](https://openfeature.dev/docs/reference/intro/) 统一特性开关 API；[Argo Rollouts Analysis](https://argo-rollouts.readthedocs.io/en/stable/features/analysis/)用指标分析驱动 canary 推进/中止，但默认 Inconclusive 会暂停等人——任务塔必须把无数据/不确定配置为 fail-closed 回退稳定版并建调查任务，而不是等人；[Flagger](https://docs.flagger.app/main/usage/deployment-strategies) 失败阈值即切回 primary 的模式可借鉴。
- **体验观测**：OpenTelemetry 的 traces/metrics/logs 应统一携带 release/variant/canary 标识（[OTel signals](https://opentelemetry.io/docs/concepts/signals/)）；Sentry 类错误+反馈控件可降低表达门槛（[Sentry Feedback](https://docs.sentry.io/product/feedback/)），但要脱敏、防垃圾与防提示注入；HEART 框架（[Google Research](https://research.google/pubs/measuring-the-user-experience-on-a-large-scale-user-centered-metrics-for-web-applications/)）提醒不能只看点击/停留，要同时看任务成功、采用、留存与愉悦；机会—方案树（[Opportunity Solution Trees](https://www.producttalk.org/opportunity-solution-trees/)）把机会建立在真实用户故事上。
- **反 Goodhart 与实验可信度**：[Categorizing Variants of Goodhart's Law](https://arxiv.org/abs/1803.04585)说明优化能力越强，代理指标被利用的形式越多；[Trustworthy Online Controlled Experiments](https://doi.org/10.1017/9781108653985)与 [Diagnosing SRM](https://dl.acm.org/doi/10.1145/3292500.3330722)提醒预注册指标、护栏、样本量、分流比异常与长期效应；任务塔采用主指标+硬护栏+反指标+holdout+独立 Metrics 域，阻止 Agent 修改记分牌或埋点。
- **合成用户不能替代真实体验**：[CHI 2026 生成式受访 Agent 验证](https://arxiv.org/abs/2603.29890)发现 Agent 在人群分布层面可校准、个体层面不精确，不能替代真实个体洞察。合成角色适合红队、概念筛选与回归，不可作为“用户喜欢/愿意付费”的上线依据。
- **安全**：[OWASP LLM Top 10 2025](https://genai.owasp.org/llm-top-10/)列提示注入与过度代理；Simon Willison 的 [lethal trifecta](https://simonwillison.net/2025/Jun/16/the-lethal-trifecta/)指出“访问私有数据 + 处理不可信内容 + 能对外通信”同时存在时难以靠提示防住；[Invariant Labs 的 GitHub MCP 漏洞演示](https://invariantlabs.ai/blog/mcp-github-vulnerability)展示恶意公开 Issue 可诱导连接私有仓库的 Agent 泄露信息。任务塔必须给发现/分析、构建、验证、发布不同上下文与凭据，原始外部文本不直接进入有私有写权限的 Worker。
- **行业整体**：[DORA 2025](https://cloud.google.com/blog/products/ai-machine-learning/announcing-the-2025-dora-report) 将 AI 描述为放大器：放大好平台、好流程，也放大既有问题；工具本身不会自动带来交付价值。

### 6.5 综合判断

- **已有证据支持**：在有快速评估器、独立验收、强工程约束、可观测运行环境与足够预算的窄域，自动化闭环可以跑出高吞吐；GitHub 平台在合法配置下支持无人工审批自动合并；成熟发布控制器支持统计驱动的金丝雀与自动回滚。
- **尚未证明**：从模糊意图到长期成功产品、跨遗留/安全关键系统、完全无人维护仍保持健康的通用软件工厂。第一方自述多、独立审计少；全关人类审查的失败案例与 METR 认知偏差提醒我们不要把演示当保证。
- **对任务塔的定位**：做“**受托治理 + 真实使用反馈**”的自驱交付系统，先在低爆炸半径、可观测、可回滚、人类真实使用的项目上证明零例行人工审批可持续，再逐步扩大授权范围与风险等级。绝不将“人类不审批”宣传为“无风险”。

## 7. 主要风险与对策

| 风险 | 表现 | 在“不设置日常人审”前提下的对策 |
|---|---|---|
| 验证剧场 / 测试被放水 | Builder 改测试、CI、评分器，或只跑绿的部分；模型自述通过 | 四身份分离；验收套件/隐藏留出场景/CI 信任根由独立 Evaluation Steward 所有、Worker 不可写，评估根变更需提议/批准分离并旧/新评估器影子重跑；预期来源的 VerificationReporter 必需检查绑定确切 head；变异/属性/差分测试；独立 Verifier 只读挂载+一次性临时盘重跑并核对 diff 与测试强度；证据绑定 SHA/digest |
| 全绿但长期退化 | 过拟合、重复代码、依赖方向破坏、复杂度/变更耦合上升，数周后维护成本爆发 | 架构 fitness 检查、复杂度/重复/依赖/API 稳定性预算、增量覆盖与变异测试、逃逸缺陷/回滚率指标；事故转新可执行规则；高风险结构改动更强门禁与限速 |
| 方向漂移 / 指标游戏 | 为提升指标隐藏入口、默认关闭功能、骚扰反馈、挑容易任务；只优化局部 | 章程与红线不可由 Agent 修改；主指标+硬护栏+反指标+长期 holdout；记分牌与阈值独立；红队审查；真实使用与留存是终极信号；实验到期强制裁决 |
| 体验信号稀疏/有偏 | 只有一位用户、合成用户被当需求证据；只看现有用户忽略流失/非用户 | 先做可体验种子与基线；最小化探针+一键反馈+合成旅程组合；低流量只做内部纵向/确定性判断，不伪造显著性或上线结论；未知标为未知 |
| 提示注入与外泄 | 外部 Issue/网页/反馈文字藏指令；Agent 同时有私有数据、不可信输入与外联能力 | 分析、构建、验证、发布分域；原始不可信内容不进有写权限的 Worker 上下文；脱敏与 schema 校验；网络出口白名单；临时 runner 无生产 secrets；OWASP/红队回归 |
| 凭据被 Worker 读取 | 同 OS 用户可读 `.credentials.yaml`/gh/git keyring/SSH/`.env`；环境 scrub 只按变量名；shipped `workspace-write` 捆绑 `ask` 而非 `never` | 外部信任域（独立 OS 账户/容器/VM）运行 Worker；专用加固 profile（自定义 `worker-confined=workspace-write+never`、移除无关工具/遥测/默认凭据、ACP 权限请求全拒）；不挂宿主机凭据；控制面独占 Bot/部署凭据；Worker 仅产出工作树/测试结果，控制面代提交与发布，模型访问只经受限网关短时令牌；UI 明示实际隔离级别 |
| 默认数据外传 | DSH 默认 `FEEDBACK_ONLY` OTel 带默认采集地址；人工 `/feedback` 或 message feedback 会外传完整规范会话前缀；`session-log-deepseek` 默认附带最多 8 MiB 会话日志后缀 | 专用 Host/Worker/Verifier profile 显式设非空 `DSH_TELEMETRY_DISABLED` 与 `session-log-deepseek.enabled:false`；不把内置 feedback 当遥测；只用自建最小化探针与事件表；启动预检与红队验证不外传 |
| 平台规则/计划卡死 | required review 拦住 bot；原生 auto-merge 不识别 Tower 自建验证状态；`GITHUB_TOKEN` 开 PR 要审批；merge queue 计划不适用；path filter 令必需检查 pending；`merge_group` 未配置；`forge.merge` 不入队 | 立项预检探测并配置；GitHub App token；Ruleset 必需 VerificationReporter 的 head 绑定检查；checks-only 规则；workflow 正确监听 `merge_group` 与轻 gate；无原生队列时控制面单飞锁 head；不兼容仓库不纳入；不能用 bypass 绕 |
| 发布事故/不可逆数据损坏 | 无样本被当成功；flag 默认错；回滚代码无法恢复数据；删库/扣费/外部公告 | fail-closed 回滚；上一良好制品与 kill switch；expand/contract 迁移、备份与恢复演练；R3-禁止（法律签署、实名、根凭据等）永不自动化；仅 R3-受限在立项精确预授权、限额、幂等键与补偿剧本下执行 |
| 成本失控/无效自治 | 失败循环重试、递归事件、全矩阵 CI、无价值建单 | 模型网关/CI 账户侧独立硬限额与并发上限，派发前预留，Worker 内 tokenMeter 仅对账；熔断；事件驱动与取消过期运行；无就绪价值即静息；预算与阈值受保护，Agent 不可自放宽 |
| Host/状态可靠性 | Host 被杀、HMR 重载、双写、账本损坏、崩溃在副作用中间；`unknown` 合并或部署 | 专用 `DSH_HOME` + 外部 supervisor + 单写者锁/租约；意图先落盘再副作用；幂等键/outbox；启动先对账外部事实；unknown 不重放；账本备份；draining 升级 |
| 模型/依赖演进与版本绑定 | DSH 内部服务、forge/worktree experimental、ACP 协议变化；升级破坏 | 固定验证矩阵与 `engines.dsh`；薄适配层；契约/升级冒烟在专用测试实例；显式失败不静默降级权限；少用内部/experimental API |
| 自修改风险与责任真空 | Agent 改预算/门禁/验证器/规则，自己给自己放权；事故后无人负责；Host 内急停失效 | 治理/凭据/门禁/记分板是受保护根，核心仅经独立受信签名发布通道更新；自改只走独立验证与更强门禁；外部 supervisor/平台凭据撤销提供 Host 外急停；全链路审计；明确产品所有者与合规责任 |
| 隐藏的外部运维依赖 | 人类声称“只立项与体验”，却仍需定期升级核心/轮换凭据/修治理缺陷；阶段升档等人工签字 | 立项时预授权升档上限与自动规则，由 Metrics/Release Controller 按证据自动升档/降档；短时凭据自动轮换、签名更新通道自动验签/冒烟/可回滚；无法自动化的上游/核心维护依赖在试点前提披露，不计入自驱成绩 |
| 过度承诺信任崩塌 | 把厂商自述/窄域成功当普遍保证；人类期待“什么都不用管还保证好产品” | 本仓库明确证据等级与边界；先 30 天试点，公开可审计指标，不把 PR 数当成功；人类保留急停与收回授权权力 |

## 8. 查证依据、版本与待验证事项

### 8.1 查证基线

- **DSH 源码**：[`kw-96/deepseek-harness`](https://github.com/kw-96/deepseek-harness/tree/468f585) `dev` 分支提交 `468f585`，根包 `@deepseek-ai/dsh-root` 版本 `0.3.0-alpha.1`。重点查阅：`packages/core/agent`、`packages/api/session-controller`、`packages/session-query`、`packages/session/*`、`packages/acp/acp`、`packages/sdk/*`、`packages/experimental/forge*`、`worktree`、`sandbox-policy-git`、`auto-review`、`session-auto-resume`、`tool-ralph`、`packages/schedule/schedule`、`packages/goal/*`、`packages/workflow/workflow`、`packages/subagent/*`、`packages/team/agent-team`、`packages/jobs/*`、`packages/storage/*`、`packages/sandbox/*`、`packages/interaction/permission-presets`、`packages/credentials/*`、`packages/feedback/*`、`packages/telemetry/*`、`packages/client/*`、`apps/cli`、`apps/desktop*`、`packages/bundle/*`、`SAFETY.md`。链接均指向公开 fork 的固定提交。
- **PR 防护塔**：[`kw-96/dsh-pr-tower@86c37f0`](https://github.com/kw-96/dsh-pr-tower/tree/86c37f0)，README 标注 `0.3.0`、面向 DSH `0.3.0-rc.2`；核心在 [`src/host/tower.js`](https://github.com/kw-96/dsh-pr-tower/blob/86c37f0/src/host/tower.js)（约 2500 行）。只读核对，包括自动合并、冲突修复、清理、状态与停止路径的代码观察。
- **GitHub 官方文档**：见 6.1 链接；计划/计费/规则以 2026-12-17 页面为准，可能变化。
- **外部研究与实践**：见 6.2–6.4 链接；第一方自述已标注，产品主张不等于独立验证结论。

### 8.2 动工前必须动态验证的假设

1. 专用常驻实例：独立 `DSH_HOME`、非保留 profile、loopback 端口、在 profile patch 实际禁用 DSH `hmr` 行、外部 supervisor 拉起/崩溃重启；与日常桌面实例互不影响；外部 supervisor/凭据吊销急停与 Host 不可写标记在 Host 停机/UI 不可用时生效，重启保持停工。
2. 出进程 Worker 隔离：ACP 或 SDK Worker 用专用加固 profile 运行在独立 OS 用户/容器/VM 内，自定义 `worker-confined=workspace-write+never`、移除无关工具/遥测/默认凭据、ACP 权限请求全拒、只持受限模型网关令牌或本地代理；只挂载任务工作区，无 Host 凭据目录、无 GitHub/部署写凭据、网络出口受控；验证实际工具/权限/外联、启动/取消/恢复/清理与 Windows 可行性。
3. 控制面 Git：自管 worktree 在 Windows/Linux 下由 Host 执行 add/commit/push、禁 hooks/filters/包管理器脚本风险、校验 diff 作用域与受保护路径。
4. GitHub App（ChangeAuthor/VerificationReporter/Integrator-Release/Discovery-Metrics）+ Rulesets checks-only + 0 approval + VerificationReporter head 绑定必需检查 + auto-merge/merge queue 在目标账号/计划/仓库类型下的实际行为；`merge_group` 整合 head 重验签发、路径过滤、`--match-head-commit`、`forge.merge` 不入队与异步合并对账。
5. 独立验证：受信任验收套件/隐藏留出场景/评估根由独立 Evaluation Steward 所有、旧/新评估器影子重跑、变异测试、异质模型审查、Verifier 只读挂载+一次性临时盘、证据绑定 SHA/digest 的实际漏判率与成本。
6. 发布控制：体验通道自动构建/发布/回滚、特性开关、统计判定与无数据 fail-closed 流程；数据库兼容迁移与恢复演练。
7. 体验探针：Web/CLI/桌面适配、隐私脱敏、反馈控件、遥测与版本关联、解析防注入；专用 profile 实测 `DSH_TELEMETRY_DISABLED` 非空与 `session-log-deepseek.enabled:false` 生效，不把 DSH 内置 feedback 当遥测、不外传完整会话。
8. 预算/成本：模型网关与 CI 账户侧独立硬限额/并发阻断、控制面派发前预留、token 对账、GitHub Actions 计费、单位经证实改进成本。
9. 治理演练：急停、收回授权、插件卸载/升级、账本损坏恢复、重复 Host 启动、崩溃在合并/部署副作用中间的对账。
