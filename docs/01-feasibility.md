# 任务塔（dsh-mission-tower）可行性评估

> 评估日期：2026-12-17。依据为本地 DSH 源码工作区与 `dsh-pr-tower` 仓库的只读查证，详见文末“查证依据与版本”。

## 1. 结论

**可以做，但应把它定义为“自治交付控制面”，而不是“一个会自己写代码、自己评审、自己合并的超级会话”。** 可靠形态是：确定性插件代码负责调度、预算、隔离、门禁与合并队列；模型只在被分配的任务里做规划、实现、评审和研究。

把两条承诺分开看：

| 承诺 | 判断 | 说明 |
|---|---|---|
| 7×24 从文档、目标和 Issue 自动产出经隔离验证的 PR，并按策略合入 | **工程上可行，风险可收敛** | PR 防护塔已证明大部分执行层机制：后台轮询、隔离 worktree、会话驱动、持久化恢复、锁定 head 的受控合并 |
| 完全无人、开放式的自我对标、无限自我改进、自行合并一切 | **不建议作为第一版承诺** | 瓶颈是可信验证、权限边界、产品判断、成本失控与合规，不是 DSH 能否启动会话 |

主观评分（10 分制，用于排序投入，不是精确预测）：

| 维度 | 评分 | 理由 |
|---|---|---|
| 工程可行性 | 8 | 调度、隔离、PR 流水线都有现成原语与可参照实现 |
| 受控 MVP 的落地确定性 | 9 | 范围可裁到单工作区、单写手、Draft PR、人工合并，几乎每项机制都有样本 |
| 无人值守全面自动合并 | 5 | 需要独立验证、合并队列、专用 Bot 身份、分支保护、回滚与长期稳定性数据 |
| 开放式“自主进化”作为生产承诺 | 2–3 | 产品方向、体验取舍与外部代码合规无法由模型可靠自决，度量也最难 |

## 2. DSH 已有什么（决定可行性）

以下能力截至 2026-12-17 在 DSH 源码中查证；多项仍属 experimental，接口可能演进。

| 能力 | 现状 | 对方案的意义 |
|---|---|---|
| [forge](https://github.com/kw-96/deepseek-harness/blob/468f585/packages/experimental/forge/README.md) / [forge-github](https://github.com/kw-96/deepseek-harness/blob/468f585/packages/experimental/forge-github/README.md)（experimental） | 批量读取 PR 状态、diff、检查结果、评审线程与可合并状态；`markReady`；`merge(ref, { method, headSha })` 只在 head 仍等于刚检查的 `headSha` 时合并，否则返回 `stale`；失败区分 `unauthenticated`、`failed`、`unknown`；`unknown` 要求先核对再重试；支持 `setAutoMerge`、`rerunChecks`、`updateBranch` | 合并队列与“只合并刚验证过的提交”可直接基于它，不必手写全部 GitHub 状态机 |
| [worktree](https://github.com/kw-96/deepseek-harness/blob/468f585/packages/experimental/worktree/README.md)、[tool-worktree](https://github.com/kw-96/deepseek-harness/blob/468f585/packages/experimental/tool-worktree/README.md)（experimental） | 从本地提交或远端跟踪分支（`fetch: true` 时只取指定分支）创建新分支与独立 worktree，让会话切进去；源 checkout 不动；所有写操作受现有沙箱策略约束 | 并行写任务的隔离原语；默认池为 `<仓库根>/.agents/worktrees/<名称>` |
| [webhook](https://github.com/kw-96/deepseek-harness/blob/468f585/packages/experimental/webhook/README.md)、[webhook-github](https://github.com/kw-96/deepseek-harness/blob/468f585/packages/experimental/webhook-github/README.md)（experimental） | GitHub 验签后转成规则回调；规则可返回 `WebhookSessionRequest`（workspacePath、title、prompt、agentPreset、permissionPreset、可选 model），运行时创建普通根会话并附到 Workspace | GitHub 事件入口；但它是进程内 fire-and-forget：不排队、不重放、不去重、不等待完成，重复投递会重复建会话，队列与幂等必须由插件自己拥有 |
| [goal-round-driver](https://github.com/kw-96/deepseek-harness/blob/468f585/packages/goal/goal-round-driver/README.md)、[Ralph](https://github.com/kw-96/deepseek-harness/blob/468f585/packages/experimental/ralph-bundle/README.md)、[workflow](https://github.com/kw-96/deepseek-harness/blob/468f585/packages/workflow/workflow/README.md)、subagent 系列 | 同会话目标续轮（有轮次上限）；Ralph 面向“人类明确请求的重复工作”，每轮用全新子代理；workflow 脚本化扇出；子代理委派 | 适合会话内长任务或一次性编排，**不是 7×24 守护进程**。goal 在会话恢复或 fork 后故意保持未武装，直到明确的人工授权恢复；取消、卸载、token 上限等都会使其停止 |
| [schedule](https://github.com/kw-96/deepseek-harness/blob/468f585/packages/schedule/schedule/README.md) | 宿主级持久化定时提醒，可投递到已有或新会话 | 任务跨重启保留，但 Host 必须存活才能投递；重启后周期性任务只补最近一次错过的触发。不能单独承担 7×24 |
| [agent-team](https://github.com/kw-96/deepseek-harness/blob/468f585/packages/team/agent-team/README.md) | 持久共享任务板、依赖、CAS 认领与重排、成员间消息 | **成员共享一个 checkout，写作用域重叠只做告警、从不阻断**；README 明确其不创建隔离工作目录、不跨进程协调。适合并行调研与只读评审，不适合 5 个并行写手 |
| [auto-review](https://github.com/kw-96/deepseek-harness/blob/468f585/packages/experimental/auto-review/README.md)（experimental，默认关闭） | 每次工具调用前由模型按请求评估是否放行，通过后以完整访问执行 | 只能作为额外一层软检查，不是确定性安全门禁；README 明确它可能放行不安全操作 |
| [session-auto-resume](https://github.com/kw-96/deepseek-harness/blob/468f585/packages/experimental/session-auto-resume/README.md)（experimental，默认关闭） | Host 重启后恢复被中断的普通会话并发送续跑消息；刚启动即崩溃时先等待人工决定 | 说明 DSH 的恢复语义需要显式处理崩溃循环；自主插件应自己拥有更严格的任务账本与幂等 |

## 3. PR 防护塔参照分析

本地 [PR 防护塔 README](https://github.com/kw-96/dsh-pr-tower/blob/86c37f0/README.md) 与核心实现 [tower.js](https://github.com/kw-96/dsh-pr-tower/blob/86c37f0/src/host/tower.js) 展示了一个相当完整的“执行底座”样本：

- 仓库与工作区配对，通过本机 `gh` 访问 GitHub；不读取 token，清理传给 `gh`/`git` 的环境变量，禁用 hooks 与过滤器。
- 每个任务独立 worktree 与分支，不碰用户 checkout。
- 后台轮询、幂等键去重、持久化任务状态、重启后恢复原会话与在途任务。
- 共享会话累计轮次上限、交接摘要、接力会话、执行身份配置快照、权限策略切换。
- 可选自动合并（默认关闭）：只合并自己的修复 PR，校验仓库、分支与 base，锁定刚刚检查的 head，尊重分支保护与必需检查；冲突或落后时在预算内自动修复并重试；校验失败、状态未决、head 变化分别处理；自循环跳过；合并后安全清理。

它和本构思不是同一个产品：

| 维度 | PR 防护塔 | 任务塔（本构思） |
|---|---|---|
| 触发 | 已合入的 PR（事后审查/修复） | 文档目标、Issue、周期性研究（事前主动开工） |
| 工作来源 | 外部已发生的变更 | 自己拆解目标、生成并排序任务 |
| 同工作区并发 | 强制串行，共用一个共享会话；全局 `maxConcurrentTasks` 仅 1–5 | 同工作区最多 5 个并行会话，各自独立 worktree 与上下文 |
| 自动合并 | 默认关闭，仅自己的修复 PR | 自评、自建 PR、按风险策略与合并队列合入 |
| 自我改进 | 无 | 评测、对标研究、候选任务池均属新增能力 |

可借鉴之处与需要改进的隐患：

1. **可借鉴**：凭据与 Git 子进程加固、worktree 生命周期与清理校验、轮次协议与交接、持久化和恢复、锁定 head 的合并、冲突修复预算、自循环跳过、执行身份快照。
2. **共享会话不能照搬**：防护塔同一工作区多个 PR 复用同一个会话历史；任务塔要并行 5 个写手，必须一任务一会话，上下文从任务与证据重建。
3. **内部服务契约较脆弱**：防护塔通过 `agents.create/resume`、`agentPresets.resolve/acquireScope/mount`、`permissionPresets`、`workingDirectory`、`sessionTitle`、`workspaceRegistry` 等宿主服务驱动会话；README 明确声明契约依赖 DSH `0.3.0-rc.2`，升级 DSH 后需先在测试实例验证。新插件应隔离兼容层并固定验证矩阵。
4. **权限边界是提示层的**：防护塔 README 自己说明，默认 `danger-full-access` + 自动同意时，“禁止合并”“禁止 push 目标分支”主要是提示词约束，Agent 仍可通过 shell 调用 `gh`。任务塔应把 GitHub 写权限收归控制面，Agent 沙箱里不持有可合并、可直推主分支的凭据。

## 4. 六条构思逐项评估

### 4.1 GitHub 远程仓库与本地工作区配对：可行，低风险

- 已有成熟做法，与防护塔同构。
- 配对记录应包含：GitHub host 与 `owner/repo`、目标分支、本地仓库根、DSH Workspace、使用的 GitHub 身份、允许与受保护的路径、风险策略。
- 所有自主任务从远端最新目标分支创建独立 worktree 与任务分支；用户日常 checkout 只作为仓库来源，永不作为自动写入目标。
- 多账号或多 host 需要显式绑定身份；`gh` 默认只有一个活动账号，这是防护塔的已知限制，新插件应在配对层就记录身份，避免串号。

### 4.2 7×24 依据目录内文档与目标、同工作区最多 5 个并行会话：可行，中等复杂度

- **7×24 的前提在插件之外**：DSH Host 必须常驻。需要系统服务、任务计划或守护进程负责开机自启、崩溃重启、休眠与网络恢复；插件提供健康状态、恢复、暂停与急停。
- **5 个并行会话 = 5 个独立根会话 + 5 个 worktree/分支**。不能用 Agent Teams 的 5 个 teammate 代替，也不能沿用防护塔“共享会话串行”的模型。每个任务从干净基线起步、独立上下文、独立验证。
- 需要真正的每工作区信号量与租约：**5 是上限不是目标，没有就绪任务时应当是 0 个会话**。还要计算机器级预算（CPU、内存、磁盘、CI 并发、模型配额）；五个 `node_modules` 与五套构建可能比模型更早成为瓶颈。
- 文档目标应拆成一棵可验证的任务 DAG：`目标 → 验收标准 → 任务 → 依赖 → 文件作用域 → 证据`。文档只是意图来源，不等于“无限开工授权”；要有人拥有的章程、非目标与受保护路径。
- **不要依赖内置 goal/ralph 承担重启后的续跑**：它们的保守停止是设计使然。防护塔已经示范正确做法——插件自己持久化任务与轮次，并用自己的驱动器恢复和续推。

### 4.3 24×7 根据 Issue 优化迭代：可行，中等复杂度

- 入口以**轮询为主、webhook 为辅**：webhook 实时但会丢、无重放；轮询加游标与定期全量对账可以自愈，本地机器也不需要公网入口。
- 必须有**持久收件箱与幂等键**，例如 `repo#issue号#内容版本`；状态至少区分：待分诊 → 需补充信息 → 就绪 → 已认领 → 实现中 → 待验证 → 合并队列 → 完成 / 失败 / 需人工。
- 分诊是模型该做判断的地方：是否清楚、是否与目标一致、验收标准是什么、涉及哪些模块、是否需要产品决策。模糊 Issue 自动留言提问并停住，不硬做。
- **Issue 是不可信输入**：只处理可信作者或带明确授权标签的 Issue；标题、正文、评论与链接内容都当数据不当指令；对单 Issue 轮次、每日新任务数、每日模型与 CI 预算设硬上限。
- 防止自产自销：不允许系统自动创建 Issue 再自动接单形成永动机；自生成的改进项只能进入有配额的候选池，经批准的主题才成为任务。

### 4.4 自行寻找对标项目、完善 UI/UX、前端、后端、算法：部分可行，风险最高

技术上可做，但应改写为**“对标研究 → 可验证提案 → 经批准的主题 → 受控任务”**，而不是“发现别人好就自动改自己并合并”。

- **产品方向不能外包给模型**：做什么、为谁做、哪些体验取舍，必须由人拥有的路线图与章程决定。
- **区分学思路与抄代码**：引用外部仓库源码前需要许可证与来源记录；更稳的是只产出需求规格、交互模式与验收标准，让实现方在自有架构内独立实现。
- **没有度量就没有自动改进**：性能基准、单元/集成/E2E、视觉回归、可访问性、包体积、错误率、启动时间；先有基线、阈值与复现方式，再谈“变好了”。没有客观度量的体验改造默认只出提案或 Draft PR，由人验收。
- 因此这条适合做“周期性研究通道”：产出带证据的对标报告与 ADR 提案，受频率与预算限制；不适合作为 7×24 主线任务。

### 4.5 自评估、自迭代、自建 PR 并合并：条件可行

防护塔已证明“锁定 head、尊重分支保护、Draft 优先、冲突修复、自循环防护”可以工程化。但自主开工场景没人先审核过变更，风险更高，需要补齐：

- **独立验证者**：实现者与评审者会话隔离，后者用新鲜上下文、只读权限，带着原始目标与验收标准做对抗式审查。同一模型在同一上下文里自评不能算门禁；确定性检查（typecheck、lint、单测、回归、基准、必需 CI）才是门禁。
- **合并队列**：目标分支串行合入；每个 PR 在最新基线上更新 → 重新跑门禁 → 锁 head → 合并 → 合并后验证。防护塔的自动合并围绕自己的修复 PR，不等于多写手并行后的整合队列。
- **真正的权限分离**：不要让拥有完全访问权限的 Agent 同时持有 GitHub 写权限。更硬的方案是 Agent 只在沙箱里改代码、提交本地任务分支；**push、开 PR、盯 checks、合入由插件的可信控制面用专用 Bot 身份完成**；分支保护禁止直推主分支并要求必需检查。这样“不许合并”是系统权限，不是提示词。
- **合并的硬门槛**：验收标准覆盖证明、新增回归测试、CI 在确切 head 上全绿、无未解决冲突、变更范围符合任务作用域、无越界文件、预算未超。若分支保护要求人工审核，同账号或 GitHub App 也不能给自己的 PR 批准，这类改动自然保留给人。
- **放权阶梯**：先全部 Draft PR 人工合并 → 只对低风险类别（补测试、文档、小 bug 修复带回归测试、依赖补丁）自动合并 → 逐步放宽。UI 重设计、公共 API 与架构、数据库变更、权限与发布相关改动永久保留人工。

### 4.6 “类 Super-agent”架构：组合可行，但不是现成一键能力

如果指的是“一个总控持续拆解目标、调度多个专才代理、靠记忆与评估自我改进”，DSH 的持久会话、子代理、任务板、目标轮次、workflow、timeline 足够组合出来。关键是不让“总控”变成一个永不结束的超长会话：

- **持久的是状态与记忆**（任务图、决策记录、路线图、基线、经验教训），不是对话历史。
- **每次执行从任务与证据重建上下文**：老会话到轮次上限就交接；每个任务从干净 worktree 开始。
- **规划者、执行者、验证者、整合者、研究者角色分离**，而不是一个会话全包。
- **调度是确定性的程序**：何时开工、开几个、用多少预算、能不能合并，由代码与策略决定；模型只在需要判断的节点被调用。

## 5. 主要风险与对策

| 风险 | 表现 | 对策 |
|---|---|---|
| 失控与成本膨胀 | 5 个会话 24 小时空转、重复尝试、频繁跑全量 CI | 每任务、每工作区、每日硬预算；轮次、交接、墙钟时间、token 与 CI 配额上限；无进展检测；无就绪任务即休眠；禁止为“显得忙”而造任务 |
| 自写自审自批 | 同一模型同一上下文宣布自己通过 | 独立 Verifier 会话；确定性门禁；必需 CI 在确切 head 上；低风险白名单自动合并；高风险永久人工 |
| 凭据与提示注入 | Issue、外部仓库、PR 评论诱导 Agent 泄露或越权 | 外部内容一律不可信；只认可信作者/标签；Agent 不持有 GitHub 写凭据；专用 Bot 最小权限；沙箱；状态、日志、模型上下文不出现 token |
| 并行冲突 | 多个写手改同一文件、迁移、锁文件、生成物；测试争用端口 | 一任务一 worktree；DAG 与文件作用域租约；共享全局文件强制串行；机器级并发预算；测试使用临时端口与独立缓存目录 |
| 质量回退 | 自动重构、体验改造或算法改动让指标变差 | 变更前基线与阈值；回归测试、基准、视觉回归、可访问性、包体积；feature flag 与回滚方案；没度量的改造只提案 |
| 循环自激 | 自己合的 PR 触发防护塔，修复 PR 再触发任务塔，Issue 自产自接 | 事件来源与幂等键；不同分支/标题/标签前缀；跳过自有 actor 与标签；同一时刻仅一方拥有合并权；人工收件箱消化僵局 |
| 目标漂移 | Agent 自行扩大范围、改写路线图或验收标准 | 章程、路线图、非目标、受保护路径归人所有；Agent 只能提案；Planner 不得修改章程；越界文件直接拒绝 |
| 崩溃与未知副作用 | 合并请求发出后进程崩溃，不知是否已合并；租约悬挂 | 事件溯源账本；幂等键；`unknown` 合并结果先向 GitHub 对账再重试；租约 TTL 与心跳；恢复时先对账再续跑 |
| DSH API 演进 | 宿主内部服务或 experimental 包签名变化导致插件失效 | 固定目标 DSH 版本与验证矩阵；隔离兼容适配层；在专用测试实例做升级冒烟；避免把实验 API 扩散到业务逻辑 |
| 合规与许可 | “参考”外部项目时抄入不兼容许可的代码或缺失署名 | 研究只产出规格与来源记录；代码复用前许可证扫描；来源与决策可追溯 |
| GitHub 限流与 CI 拥堵 | 轮询触发 Search API 限额、五路推送拖垮 CI | 轮询游标、退避、批量读检查；合并队列限流；任务预算包含 CI 分钟数；优先复用防护塔已验证的轮询节奏 |

## 6. 查证依据与版本

- **DSH 工作区**：[kw-96/deepseek-harness](https://github.com/kw-96/deepseek-harness/tree/468f585) 的 `dev` 分支提交 `468f585`，根包名 `@deepseek-ai/dsh-root`，本地版本 `0.3.0-alpha.1`。阅读的包 README 位于 `packages/experimental/*`、`packages/goal/*`、`packages/schedule/*`、`packages/team/*` 等目录，文中已逐项链接。
- **PR 防护塔**：[kw-96/dsh-pr-tower](https://github.com/kw-96/dsh-pr-tower/tree/86c37f0)，查证时本地分支工作树干净，最近提交 `86c37f0`（2026-12-17 12:09:51 +0800，合并自动冲突修复特性）。README 标注版本 `0.3.0`、面向 DSH `0.3.0-rc.2`；`package.json` 的 `engines.dsh` 为 `^0.3.0-rc.2`。核心实现位于 `src/host/tower.js`。
- **查阅方式**：只读；未安装、未修改任何 DSH profile、未改动 DSH 或防护塔源码。文中对“哪些能力可用”的判断来自源码文档，不等同于在所有已安装 DSH 版本上做过运行时验证。
