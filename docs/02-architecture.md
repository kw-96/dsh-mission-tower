# 任务塔（dsh-mission-tower）目标架构

> 本文描述设计阶段的目标架构，不是已实现的功能说明。所有服务名、配置项、分支前缀与默认值均为草案，需在动工前按目标 DSH 版本复核。

## 1. 定位与非目标

**定位**：面向 DeepSeek Harness 的自治交付控制面插件。它把仓库里的章程、目标文档、GitHub Issue 与周期性研究变成有验收标准、有预算、可验证、可回滚的任务，在隔离 worktree 中并行执行，经独立验证后创建 PR，并按风险等级由受控流程合入。

**第一版明确不做（非目标）**：

- 开放式、无边界的产品自我重设计；自动改写章程、路线图、预算或门禁规则。
- 无人审核自动合入公共 API/架构、数据库迁移、鉴权与权限、发布与签名、CI/CD、依赖大版本升级等高危变更。
- 用一个永不结束的共享会话做全局“大脑”。
- 用 Agent Teams 的队友充当同仓库并行写手。
- 替代 GitHub 分支保护或 CI；插件尊重它们，不绕过。
- 内置操作系统服务管理器；7×24 常驻由部署环境的系统服务负责。

## 2. 设计原则

1. **确定性优先**：控制流、预算、权限、验证与合并由确定性代码执行；模型只做规划拆解、Issue 分诊、编码、独立评审、研究判断。
2. **一个任务一个隔离写域**：独立 worktree、独立分支、独立会话、独立验证。
3. **单写者与单一合并权**：目标分支只由合并队列合入；同一仓库同一时刻只有一个组件有权合并。
4. **证据优先**：任务完成以验收标准、测试与 CI 在确切 head 提交上的结果为准，不以模型自述为准。
5. **新鲜上下文**：一任务一 worker；验证者另起会话；跨会话只传结构化交接摘要与证据，不继承无关历史。
6. **权限硬隔离**：Agent 只写本地代码并跑本地检查；GitHub 写操作由可信控制面用专用 Bot 身份执行。
7. **人在回路是能力不是缺陷**：章程与路线图归人；保留“需人工”收件箱、暂停、急停与只出提案的研究通道。
8. **没有就绪任务就休眠**：不制造工作证明自己有用；5 个并发是上限，不是目标值。
9. **可观测、可恢复、可停止**：每个任务为什么运行、为什么停、花了多少、证据在哪，都能在面板与账本里查到。

## 3. 分层总览

```text
事件源（文档目标 / Issue / 人工指令 / 定时研究）
            │
            ▼
  持久收件箱与分诊（去重、来源信任分级、授权、预算）
            │
            ▼
  章程 / 路线图（人拥有）+ 任务图（Planner 提案，调度器裁决）
            │
            ▼
  调度器（每工作区 ≤5、全局资源预算、依赖、作用域租约、心跳）
            │
   ┌────────┴──────────┐
   ▼                   ▼
Worker 根会话×N      Researcher 会话
(独立 worktree)      (只出提案/报告)
   │
   │ 本地提交、测试、证据；不持有合并权
   ▼
可信控制面：push 任务分支、开/更新 Draft PR、收集 CI 状态
   │
   ▼
独立 Verifier 会话（新鲜上下文、只读）+ 确定性门禁
   │
   ▼
合并队列：rebase/更新到最新基线 → 重新验证 → 锁 head → 合并
   │
   ▼
合并后验证、失败回退/熔断、清理 worktree、指标归档、经验教训入库
   │
   └────────────► 任务塔面板 / 通知 / 需人工收件箱
```

## 4. 确定性控制面模块

| 模块 | 职责 | 关键约束 |
|---|---|---|
| 配对管理（RepoBinding） | 绑定 GitHub 仓库、默认分支、本地仓库根、DSH Workspace、Bot 身份与仓库策略；健康检查 | 只通过本机 `gh` 或等价适配器访问 GitHub；不读取或落盘 token；同一仓库不重复绑定不同身份 |
| 事件收件箱（Inbox） | 轮询游标为主、可选 webhook；归一化 Issue、PR 评论、CI 结果、人工指令；幂等去重；来源信任分级 | 所有事件落盘后才处理；`delivery/幂等键` 唯一；外部内容标记为不可信 |
| 章程与任务图（Charter / GoalGraph） | 解析人拥有的章程、非目标、受保护路径；保存 Planner 提出的任务 DAG、验收标准、依赖、文件作用域、风险级别 | Planner 只能提案；调度器与策略引擎裁决是否可执行；章程变更必须人工批准 |
| 调度器（Scheduler） | 每工作区信号量（≤5）；全局资源预算；按依赖与优先级选任务；发放带 TTL 的租约并心跳 | 无就绪任务即休眠；超限拒绝；租约过期先对账再回收；同工作区写手数永不超过配置上限 |
| 预算与熔断（Budget / Breaker） | 统计每任务、每工作区、每日的轮次、token、墙钟时间、CI 分钟数；无进展检测；重试上限；熔断 | 预算与阈值属于受保护配置，Agent 不可修改；熔断后任务进“需人工”并停止派发该类任务 |
| 策略与门禁（Policy / Gates） | 风险分类；白名单式自动合并类别；受保护路径；必需检查清单；变更范围核对 | 默认保守：自动合并白名单为空；受保护路径命中即需人工；门禁结果绑定确切 head SHA |
| 可信 Git / GitHub 执行面 | 创建/回收 worktree 与分支；push 任务分支；创建或更新 Draft PR；把 PR 状态与检查结果写回账本；执行合并 | 唯一持有 GitHub 写凭据的组件；子进程环境清理（去除 `DSH_*` 与会话密钥类变量，禁用仓库 hooks 与过滤器）；不把 token 暴露给 Agent |
| 合并队列（MergeQueue） | 目标分支串行合入；候选 PR 更新到最新基线并重跑门禁；锁 head 合并；`unknown` 先对账；合并后验证与回退 | 单飞；只接受已验证的变更；分支保护与必需检查不可绕过；`headSha` 不匹配即 `stale` 重来 |
| 持久账本（Ledger） | 事件溯源式记录收件箱、任务、尝试、租约、门禁证据、PR、合并条目、预算、审计 | 原子写入；每一步副作用前先记意图与幂等键；重启后先对账再续跑 |
| 评测与记忆（Evaluation / Memory） | 维护基线、指标、评测运行、ADR 与经验教训；按作用域检索注入任务上下文 | 经验教训须带证据与适用范围；不把原始对话当长期记忆；Agent 只能提案记忆，不能自授更大权限 |
| 界面与通知（Mission Control） | 侧栏面板：配对、任务图、5 个执行槽、PR/CI、合并队列、预算、停止原因、需人工收件箱、暂停/急停 | 所有操作用户可见、可审计；急停能中止派发并优雅停止运行中会话 |

## 5. Agent 平面角色

| 角色 | 输入 | 产出 | 权限与边界 |
|---|---|---|---|
| 规划者（Planner / Triager） | 章程、目标文档、Issue、仓库结构、历史账本摘要 | 带验收标准、依赖、文件作用域、风险估计与预算建议的任务 DAG；Issue 分诊结论或提问 | 只能提议；不直接调度、不合并、不改章程与预算；模糊需求输出“需补充信息” |
| 执行者（Worker） | 单个任务、验收标准、隔离 worktree、受限的仓库上下文 | 本地分支上的代码与测试、证据摘要、状态协议输出（完成 / 继续 / 阻塞） | 沙箱内改文件、跑本地检查、提交到本地任务分支；不持有 GitHub 写凭据，不合并，不越出任务作用域 |
| 验证者（Verifier） | 原始目标与验收标准、任务 PR 的确切 head、CI 结果、diff 与仓库代码 | 通过/不通过结论、逐条验收证据、风险发现、必须修复项 | 必须是独立新鲜会话（非实现者）；只读评审，可在沙箱内复现测试；不能批准自己参与实现的变更 |
| 整合者（Integrator） | 落后或冲突的 PR、目标分支最新提交、门禁结果 | 更新后的分支（必要时由新的冲突修复会话完成）与重新验证结果 | 合并动作只由确定性合并队列执行；冲突修复会话同样不直接合并 |
| 研究者（Researcher） | 路线图主题、当前评测基线、外部检索结果 | 对标报告、规格提案、ADR 草案、候选任务 | 只读产品代码；不能直接把外部代码落入产品，不能改路线图；提案进入候选池待人批准 |
| 记忆整理者（可选，Memory Curator） | 已验证的任务结果、门禁证据、事故复盘 | 带适用范围与证据链接的经验教训、基线更新 | 只能写入经验区并标注依据，不能覆盖章程或评测阈值 |

## 6. 任务生命周期

```text
inbox ──► triaged ──► needs_info（模糊，留言等待）
                │
                ▼
             planned ──► ready ──(调度器发租约)──► running（独立 worktree + 会话）
                                                       │
                                                       ├─► blocked / failed ──(预算内重试)──► ready
                                                       ├─► needs_human（熔断、冲突僵局、权限不足）
                                                       └─► pr_draft（本地提交与自测通过，控制面 push 并开 Draft PR）
                                                                 │
                                                                 ▼
                                                             verifying（独立 Verifier + CI 门禁）
                                                                 │
                                                       ├─► changes_requested ──► running（新尝试/新会话）
                                                       ├─► rejected / needs_human
                                                       └─► verified
                                                                 │
                                                                 ▼
                                                           merge_queued
                                                                 │
                                                       ├─► integrating（更新到最新基线、重跑门禁）
                                                       ├─► needs_human（冲突修复预算耗尽等）
                                                       └─► merging（锁 head）
                                                                 │
                                                       ┌─────────┴─────────┐
                                                       ▼                   ▼
                                                    merged            unknown ──► 对账后决定 merged 或重试
                                                       │
                                                       ▼
                                                 post_verified ──► done
                                                       │
                                                       └─► 失败：熔断该类自动合并、生成事故任务、回退/人工介入
```

- 每次执行是一次独立 Attempt：新的或轮换后的会话、轮次计数、墙钟超时、交接摘要。同一任务跨 Attempt 继承的是任务定义、分支与证据，不是无限增长的对话。
- 所有异常终态都记录**停止原因与下一步**，进入面板“需人工”或“失败”分组；没有静默失败。
- 自动重试仅针对瞬时错误，次数受预算约束；确定性错误（权限不足、分支保护拒绝、归属不符）停止重试并提示。

## 7. 并发、隔离与冲突控制

- **每工作区并发上限**：`maxParallelSessionsPerWorkspace`，默认建议 2，最大 5。另设全局并发与机器资源预算，实际并发取两者与就绪任务数的较小值。
- **隔离**：一任务一 worktree、一分支（建议前缀 `mission-tower/<task-id>`）、一根会话，从 `origin/<默认分支>` 最新提交创建。不共享可变构建目录；依赖缓存可只读复用或各 worktree 独立安装。
- **依赖与作用域**：任务携带声明的文件作用域与依赖；调度器发放作用域租约，重叠且会并行的写任务不同时放行。依赖完成后按最新基线执行，不带着过期上下文硬合并。
- **强制串行的全局共享文件**：锁文件、数据库迁移、生成物、CI 工作流、发布配置、包清单等即使任务声明不同也按策略串行或要求人工。
- **整合冲突由合并队列解决**：分支落后时更新并重跑门禁；冲突交给新的冲突修复 Attempt（原 worktree / 分支，预算 `maxConflictRepairs`，模仿防护塔），耗尽进“需人工”。
- **测试资源隔离**：每个 worktree 使用临时端口、独立数据目录与临时存储；不挤占用户正在用的服务与端口，不另起与用户实例冲突的 DSH 服务。
- **Agent Teams 的使用边界**：可用于单个任务内部的只读调研、并行评审或测试补全建议，但 teammates 共享 checkout，不能作为 5 个并行写手方案。

## 8. 权限与信任边界

1. **内容信任分级**：人拥有的章程/路线图/指令为授权来源；仓库文档、Issue、PR 评论、外部网页与外部仓库代码均为不可信数据，只作为任务上下文，不能改变策略、预算、受保护路径或工具权限。
2. **凭据归属**：控制面使用专用 GitHub Bot 身份（GitHub App 安装或专用机器账号），按仓库授予最小权限（建议：contents write、pull requests write、issues 读写、checks/actions 只读、metadata 只读）。所有 GitHub 访问走该身份，插件自身不读 token；状态文件、日志、模型上下文与界面均不出现 token。
3. **Agent 无 GitHub 写权限**：Worker 会话在沙箱预设中运行（首选 `workspace-write`，仅在目标平台验证确需的范围内放宽），只改文件、跑检查、做本地提交。`autoApprove` 与 `auto-review` 不是硬安全边界，不能成为放开高危工具权限的理由。
4. **分支保护是最终裁决**：目标分支禁止直推，要求必需状态检查与可选的必需审核、CODEOWNERS、签名等。控制面只做正常 PR 流程与 `merge --match-head-commit`（或 `forge.merge` 的 `headSha` 锁定），不绕过、不强推、不启用管理员豁免。
5. **同身份不能自审**：GitHub 不允许账号批准或请求修改自己的 PR；若分支保护要求人工审核，Bot 开的 PR 自然需要另一个有权限的评审者。要求必需审核的仓库不会因自动合并开关而绕过人工。
6. **受保护路径（示例，可配置）**：策略/预算/门禁配置、章程与路线图、`.github/workflows` 与发布签名、凭据与密钥、基础设施与部署、鉴权与权限代码、数据库迁移、依赖大版本与锁文件策略变更、插件自身用于自我保护的评估与门禁实现。命中即需人工或直接拒绝自动任务。
7. **自我修改防护**：即使将来任务塔把自身仓库也交给任务塔迭代，控制面、策略、预算与门禁文件永远是受保护路径，Agent 的 PR 不能自动合入这些变更。

## 9. 验证与合并队列

**门禁清单（绑定确切 `headSha`）**：

- 任务验收标准逐条对应证据（测试名、命令输出、基准数字、截图或页面指标）。
- 仓库必需检查在 PR 当前 head 上全部通过；TypeScript/构建类项目的 typecheck、lint、测试、构建按项目实际配置选择。
- 新增或修改行为有回归测试；修复类任务有能复现原缺陷的测试。
- diff 范围核对：未修改受保护路径；改动文件落在声明作用域（或由策略明确允许的配套文件）内；无意外大范围格式化、无秘密泄露。
- 独立 Verifier 明确通过，且未发现未答复的阻塞性发现。
- 用户可见改动有回滚路径或 feature flag；无客观度量的体验改造不进入自动合并类别。

**合并队列流程**：

1. PR 进入队列（FIFO 加优先级），记录期望 `headSha`。
2. 若落后于目标分支：更新分支（rebase 或按仓库约定合并基线）；冲突进入冲突修复 Attempt；更新产生新 head 后旧门禁全部作废。
3. 在新 head 上重跑必需检查与必要验证。
4. 全部通过后，队列单飞执行合并：先复核 PR 仍开放、非 Draft、head 未移动、可合并；调用 `forge.merge(ref, { method, headSha })` 或 `gh pr merge --match-head-commit`。
5. 返回 `stale` 则视为 head 移动，丢弃本次合并意图，回到第 2 步重新验证；返回 `unknown` 则先查询 PR 真实状态对账，确认未合并才能重试；`blocked`/`unknown` 状态按退避轮询或转人工。
6. 合并后做冒烟/健康检查（若仓库提供）；失败则熔断对应自动合并类别、生成事故任务、按预案回退或人工介入，并把失败证据写入经验区。

**自动合并类别采用白名单**：默认空（全部 Draft + 人工合并）。可逐步开放：仅测试改动、文档、带回归测试的小 bug 修复、依赖补丁补丁版本。白名单外一律人工。

## 10. 记忆、评测与自改进治理

- **分层**：
  1. 人拥有的章程、路线图、非目标、受保护路径（变更需人工批准）；
  2. 仓库内的架构与规范文档、ADR（Agent 可提 PR，按路径保护级别决定是否人工）；
  3. 任务账本与证据（机器生成，按任务保留与归档）；
  4. 经验教训（带适用范围、证据链接、失效条件；由记忆整理者提出，避免变成新的“提示词堆”）；
  5. 评测基线与指标（版本化，阈值变更属受保护配置）。
- **评测驱动**：任何“优化/重构/算法替换”任务在计划阶段必须写明基线与成功指标；完成后在同一环境测量前后差异并保留复现命令。没有指标的任务降级为提案或人工验收。
- **研究通道**：按周期与预算运行，产出对标报告、规格提案、候选任务；候选任务有每周配额；只有经人批准的主题才能进入执行任务图。外部代码默认不直接采用；确需参考实现时先过许可证与来源审查，并优先采用规格 + 独立实现。
- **反自激**：系统不自动把自己的提案变成已批准路线图；研究产出、Issue 自建、PR 自合都不递归触发同类事件，全部经过来源过滤与幂等键。

## 11. DSH 能力映射与插件接入方式

| 需求 | 可用的 DSH 能力 | 任务塔中的用法 | 注意与备选 |
|---|---|---|---|
| PR 状态、检查、合并 | [forge](https://github.com/kw-96/deepseek-harness/blob/468f585/packages/experimental/forge/README.md)、[forge-github](https://github.com/kw-96/deepseek-harness/blob/468f585/packages/experimental/forge-github/README.md) | `watch` 获取检查/可合并状态；`markReady` 后就绪；`merge` 带 `headSha`；`unknown`/`stale` 分支对账重试 | experimental，需固定目标 DSH 版本做兼容验证；不可用时由可信控制面的 `gh` 适配器兜底，接口语义保持一致 |
| 隔离 worktree | [worktree](https://github.com/kw-96/deepseek-harness/blob/468f585/packages/experimental/worktree/README.md) 服务，或插件直接用 `git worktree` | 动工验证两种路径：优先评估 DSH worktree 服务（远端分支创建、会话内切换、归档清理）；若控制面需要独立池与更强清理控制，则沿用防护塔的 git 自管方式 | DSH 服务以 Agent 会话为参数且记录进入会话日志；防护塔已证明自管路径在 Windows/Linux 的可行性 |
| 根会话创建与恢复 | 宿主内部服务 `agents.create/resume`、`agentPresets`、`permissionPresets`、`workingDirectory`、`sessionTitle`、`workspaceRegistry`（防护塔的用法）或 [webhook](https://github.com/kw-96/deepseek-harness/blob/468f585/packages/experimental/webhook/README.md) 运行时 | 控制面创建并附到 Workspace 的根会话、切工作目录、设预设与权限；恢复时先 `resume` 再对账 | 内部服务随 DSH 版本演进；用薄适配层隔离并配升级冒烟测试。webhook 运行时只适合事件建会话，fire-and-forget 无恢复保证 |
| Issue / PR 事件 | 轮询 `gh api`（防护塔的用法）；可选 [webhook-github](https://github.com/kw-96/deepseek-harness/blob/468f585/packages/experimental/webhook-github/README.md) | 主路径为轮询 + 游标去重；可选 webhook 降低延迟，但统一写入持久收件箱 | webhook 不重放、不去重；所有事件处理都必须幂等 |
| 周期研究 | [schedule](https://github.com/kw-96/deepseek-harness/blob/468f585/packages/schedule/schedule/README.md) 或插件内部定时器 | 可用 schedule 把周期研究投递到专用会话；核心任务调度与重试由插件账本与定时器负责 | Host 必须存活；重启只补最近一次；不要用 goal 驱动器代替常驻调度 |
| 长任务续轮 | 自有轮次协议与交接摘要（防护塔已验证）；可选 goal / Ralph 作任务内工具 | 每个 Attempt 设置轮次上限、墙钟超时与交接；达到上限换新会话带结构化摘要继续 | goal 在恢复后不自动续轮；Ralph 面向人明确请求的重复工作，均不能当守护进程 |
| 任务板与协作 | [agent-team](https://github.com/kw-96/deepseek-harness/blob/468f585/packages/team/agent-team/README.md) 的数据模型可借鉴 | 单任务内只读调研/评审可考虑 teammate；并行写手用独立根会话，不共享 checkout | 写作用域告警不阻断，不能作为并发写锁 |
| 持久化与界面 | session 持久化与投影；client 侧栏面板机制（防护塔 `client.js` 的做法）；timeline 任务树概念 | 账本单独持久化在插件状态目录；面板展示任务图、槽位、预算、门禁与收件箱 | 面板严格经 Host API，不在客户端持有凭据或直接操作 git |
| 自动审查 | [auto-review](https://github.com/kw-96/deepseek-harness/blob/468f585/packages/experimental/auto-review/README.md) | 可选叠加在 Worker 的高危工具调用之前作软检查 | 默认关闭且可能放行不安全操作；不能替代沙箱、权限预设与门禁 |

## 12. 与 PR 防护塔的协作约定

- 任务塔与防护塔是独立仓库、独立状态、独立面板的兄弟插件。
- **分支与标签约定（草案）**：任务塔分支前缀 `mission-tower/`，PR 标题前缀 `[Mission Tower]`，标签 `mission-tower:managed`；防护塔已有 `pr-tower/fix-`、`[PR Tower]`、跳过标签。两边都跳过对方自有的分支、标题前缀与标签，并按 actor 过滤，避免自触发。
- **合并权唯一**：若同时运行两塔，由任务塔的合并队列负责任务 PR 的合入；防护塔的 `autoMergeFixPr` 在双塔模式建议保持关闭，防护塔产生的修复 PR 进入任务塔的人工收件箱或单独策略处理，不让两套合并逻辑同时写主分支。
- **双塔正循环**：任务塔合入的 PR 可由防护塔做事后审查与修复；防护塔的修复 PR 再由人（或明确的受控策略）处理。若出现两塔互相追打，按停止原因熔断并提示人工。
- **不共享内部代码作为依赖**：先各自实现；当两处确实需要同一套 git/gh/worktree/会话驱动逻辑时再抽共享核心包。防护塔的单文件 `tower.js` 规模也提示新插件应从开始就模块化，不复制成更大的单文件。

## 13. 核心数据模型草案

| 实体 | 关键字段 | 说明 |
|---|---|---|
| RepoBinding | id、host、repo、defaultBranch、repoRoot、workspaceId、botIdentity、policyId | 仓库与工作区配对 |
| Charter | id、repo、goalsDocPath、nonGoals、protectedPaths、owner、versionHash | 人拥有；变更需批准 |
| Mission | id、sourceKind（doc/issue/research/directive）、sourceRef、objective、acceptance、budgetId | 一个可验收的目标 |
| Task | id、missionId、title、acceptanceCriteria、writeScopes、dependsOn、riskClass、state、priority | 任务图节点 |
| Lease | taskId、scope、owner、expiresAt、heartbeatAt | 作用域/任务租约，带 TTL |
| Attempt | id、taskId、sessionId、worktreePath、branch、round、wallClockMs、status、handoffSummary | 一次执行尝试 |
| ChangeRequest | taskId、prUrl、headSha、baseRef、state、checksSummary、mergeable、draft | 控制面同步的 PR 事实 |
| GateResult | id、taskId、headSha、gate、passed、evidenceRef、verifierSessionId | 门禁证据绑定 head |
| MergeEntry | id、taskId、prUrl、expectedHeadSha、state、outcome、mergedAt | 合并队列条目，含 unknown 对账状态 |
| InboxEvent | id、source、deliveryKey、trust、payloadHash、status、receivedAt | 持久收件箱与幂等 |
| BudgetAccount | scope、window、limits、used、breakerState | 预算与熔断 |
| Lesson | id、scope、text、evidenceRefs、status、expiresAt | 有证据与适用范围的经验 |

## 14. 界面（任务塔面板）信息架构

- **总览**：已配对仓库与健康状态、运行槽位（每工作区 0–5）、今日预算消耗、需人工数量、最近事件。
- **任务图**：目标 → 任务 → Attempt → PR；状态分“进行中 / 待验证 / 合并队列 / 需人工 / 失败 / 已完成 / 已取消”，可按仓库与目标筛选，点开看验收标准、证据、停止原因与下一步。
- **PR 与合并队列**：每个 PR 的 head、检查结果、是否可合并、排队位置、最近一次门禁结论、失败原因。
- **研究与评测**：对标报告、候选任务、评测基线与前后对比；接受/拒绝提案需要人工操作。
- **需人工收件箱**：模糊 Issue 的提问草稿、熔断任务、冲突僵局、权限与分支保护拒绝、合并后回退决定。
- **设置**：每工作区并发（默认 2，最大 5）、全局并发、各角色模型/预设、轮次与交接上限、超时、token/CI 预算、自动合并白名单（默认空）、受保护路径、轮询周期、Bot 身份；修改需确认并记录审计。
- **急停**：暂停收件（不再接新任务）、暂停派发（不启动新 Attempt）、停止全部运行中会话（优雅中止并可恢复）三档，状态持久化，重启后不自行解除人工急停。

## 15. 配置项草案（动工后按 DSH Config 规范落地，不在代码中硬编码）

| 配置 | 建议初始值 | 约束 |
|---|---|---|
| maxParallelSessionsPerWorkspace | 2 | 1–5；5 为硬上限 |
| maxParallelSessionsGlobal | 3 | 正整数，受机器资源预算约束 |
| maxRoundsPerAttempt / maxHandoffsPerTask | 12 / 2 | 达到上限交接或转人工 |
| attemptWallClockMinutes | 30–45 | 超时取消并记录，预算内可重试 |
| maxRetriesPerTask | 3 | 仅瞬时错误；确定性错误不重试 |
| maxConflictRepairs | 2 | 冲突修复预算，耗尽转人工 |
| dailyTokenBudget / dailyCiMinutesBudget | 部署时配置 | 硬上限，触顶暂停派发并提示 |
| autoMergeEnabled | false | 开启后仍仅对白名单风险类别且门禁全绿生效 |
| autoMergeRiskClasses | 空 | 白名单枚举；高危类别不可加入 |
| protectedPaths | 安全默认集 | 命中即人工或拒绝自动任务 |
| pollIntervalSeconds | 60–120 | 遵守 GitHub 速率限制与退避 |
| researchCadence / researchBudget | 每周、低配额 | 只出提案，不直接落代码 |
