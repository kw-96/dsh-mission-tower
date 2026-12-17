# 任务塔（dsh-mission-tower）目标架构

> 本文描述目标架构与设计约束；首版已实现模块与边界见 [README](../README.md)，尚未实现的路线图能力继续作为演进目标。所有服务名、配置项、分支前缀与默认值以目标 DSH 版本复核为准。运行模型与治理规则见[自治运行模型](./04-self-driving-loop.md)，可行性依据与硬边界见[可行性评估](./01-feasibility.md)，阶段与验收见[路线图与验收](./03-roadmap.md)。

## 1. 定位、目标与非目标

**定位**：面向 DeepSeek Harness 的常驻自驱产品交付系统。人类只做两件事——**立项**与**实际使用产品进行体验**；系统在《任务章程》授予的目标、预算、权限与红线内，自主完成体验感知、产品策略、规划、实现、独立验证、合并、发布、观测、回滚与学习。

**非目标**：

- 不用一个永不结束的共享会话当“全局大脑”；不把 Agent Teams 队友或同工作区共享会话当并行写手。
- 不让系统修改《任务章程》、预算上限、红线、权限范围、门禁规则、验收套件、评测指标口径或审计机制。
- 不绕过 GitHub 分支保护、不自我批准、不使用 bypass/`--admin`、不直推受保护目标分支。
- 不把人类变成日常审批者、分诊员、QA 或发布经理；没有常态化的“等待人工批准”状态。
- 不宣称能保证任何项目成功，不用合成用户/LLM Judge 代替真实使用，不做开放式、无预算的自我重写。
- 不内置操作系统服务管理器；常驻由外部 supervisor 托管。R3-禁止类（法律签署、实名、根凭据等，见 §6）永不自动化；仅 R3-受限类在立项明确授权、限额、剧本与演练后才在自治范围。

## 2. 设计原则

1. **受托自治**：人类一次性授予有限、可审计的自治；在此之内默认自驱，系统无需逐事请示，也不能自我扩权。
2. **体验结果是唯一完成标准**：交付单位是到达体验面、被真实使用并验证效果的改进，不是合并的 PR 或生成的功能。
3. **证据优先、独立验证**：确定性门禁、独立 Verifier、专业审查与运行观测共同构成证据；实现者自述不是证据。
4. **可逆优先、渐进暴露**：默认特性开关、金丝雀、兼容迁移、上一已知良好版本与自动回滚；不可逆动作尽量排除在自治之外。
5. **新鲜上下文、一任务一写域**：每个 Attempt 独立上下文、工作域、分支与预算；跨尝试只传递结构化任务包、真实产物与证据。
6. **单写者与单一合并权**：账本内状态只有控制面能写；目标分支只有合并队列能合入；同一时刻只有一方拥有某一仓库的合并权。
7. **硬隔离**：Worker 运行在没有控制面凭据的独立信任域；控制面独占 Bot、Git、发布凭据与全部外部写操作。
8. **可观测、可恢复、可停止**：任何结论可追溯到证据；任何外部副作用有意图、幂等键、回执与对账；急停持久化且优先于自动恢复。
9. **有预算的静息**：5 个并行是上限不是目标；没有达到证据门槛的就绪工作就静息，不制造工作。
10. **不可信输入、最小权限、最小数据**：Issue、网页、反馈、遥测、PR 代码都是数据不是指令；只采集完成体验闭环所需的最少数据。

## 3. 总体架构：五个平面

```text
┌──────────────────────────── 人类 ────────────────────────────┐
│  立项（一次性《任务章程》）                实际使用 / 轻量感受  │
└───────────────┬──────────────────────────────────▲───────────┘
                │ 章程                             │ 体验
                ▼                                  │
┌─────────────────────────── 体验面（产品运行时）──────────────────────────┐
│  体验通道 / 金丝雀 / 生产   ←── 自动发布、特性开关、回滚 ──┐              │
│  Experience Probe：RUM / OTel / 错误 / 行为事件 / 应用内反馈 │              │
└─────────────────────────────┬───────────────────────────────┼──────────────┘
                              │ 只写探针令牌                   │ 部署/回滚
                              ▼                               │
┌────────────── 受托控制面（专用常驻 DSH Host 内的插件）──────────┴────────────┐
│ 立项编译器 │ 章程与授权策略 │ 体验感知与分析 │ 产品策略／实验 │
│ 调度器／租约 │ 预算与熔断 │ 验证编排 │ 合并队列 │ 发布控制器 │
│ 持久账本＋Outbox │ 证据与知识 │ 指标与裁决 │ 审计 │ Mission Control UI │
│ 持 Bot/GitHub/部署/探针管理凭据（只在服务账户信任域，永不进 Worker）          │
└───────┬───────────────────────────────────────────────┬─────────────────────┘
        │ ACP / SDK 出进程协议（任务包/取消/结果）           │ 受信任写：Git 提交、push、PR、合并、发布
        ▼                                               ▼
┌──────────────── 执行面（隔离运行时池）──────────────┐  ┌────────── 交付基础设施 ──────────┐
│ Worker Runtime（低权 OS 账户/容器/VM，无 GitHub 凭据）│  │ GitHub App / Rulesets / CI /      │
│ Verifier Runtime（只读、新鲜上下文）                  │  │ 合并队列 / Artifact Registry /   │
│ Builder 只编辑文件、跑测试；控制面校验 diff 后代提交   │  │ 部署目标 / Feature Flags / 观测   │
└────────────────────────────────────────────────────┘  └───────────────────────────────────┘
```

- **体验面**：人类实际使用的产品入口，必须可被自动更新到新构建，并装有最小化探针。Web 优先，CLI/桌面/服务由适配器接入。
- **受托控制面（Tower Host）**：运行在专用常驻 DSH 实例里的 Host 插件 + 自管持久库/子进程。所有确定性策略、状态机、账本与外部写操作都在这里。它本身是受信代码，必须严格校验从 Worker、体验面与外部输入返回的一切数据。
- **执行面**：实际写代码/测试/验证的 DSH 运行时，运行在独立低权限信任域（容器/VM/独立 OS 账户），由控制面经 ACP（或 SDK）出进程驱动。Worker 只拿任务工作区与结构化任务包，不拿任何 GitHub/部署/控制面凭据。
- **交付基础设施**：GitHub App、Rulesets、CI、合并队列、制品库、部署目标、特性开关与指标后端；由控制面编排。
- **人类界面**：控制面自带的 Mission Control 面板/页面（DSH Client 插件或专用 Host 自己的 Web 界面），负责立项、只读审计、体验摘要与急停；不等于日常审批。

### 3.1 两种部署拓扑

| 拓扑 | 说明 | 适用与诚实标注 |
|---|---|---|
| **B. 硬隔离部署（目标形态）** | 专用服务账户运行 Tower Host；每个 Worker/Verifier 运行时在独立 OS 账户/容器/VM，以只读输入+隔离工作区挂载运行，不挂宿主凭据目录，网络出口受控；控制面用 ACP/SDK 出进程驱动；体验产品部署在预授权环境 | 所有真正无人值守的自驱任务；UI 明示隔离模式与探针范围 |
| A. 单用户单机模式 | Tower Host 与 Agent 同为日常用户，仅靠 DSH `workspace-write` 与提示词/工具策略分隔 | **只提供逻辑与防误伤隔离，不是凭据硬边界**；只能用于低爆炸半径、本地、可丢弃项目或开发试验，不得向用户宣称“Worker 拿不到高权凭据”。产品默认与文档推荐 B |

### 3.2 常驻运行与恢复

- **专用实例**：独立 `DSH_HOME`、非保留 profile（如从 `web` 模板初始化 `mission-tower`）、关闭 HMR、仅 loopback 或受 TLS 反代保护；使用自己的 Bot 凭据与 storages，不共享日常桌面 DSH 的 sessions/storages。
- **外部 supervisor**：Windows 服务/任务计划、systemd、容器 restart policy 等负责开机启动、崩溃拉起、单实例与资源限制。插件在 `ctx.effect` 中只做可被强杀时的 crash-only 清理与状态落盘。
- **单写者**：账本目录文件锁/SQLite 事务保证同一时刻仅一个调度/合并 leader；第二个实例启动即拒绝接单并报告。
- **启动恢复**：加载并校验账本 → 获取 leader 锁 → 对账外部事实（Git 分支、PR/检查/合并、发布/部署、体验指标）→ 回收过期租约与孤儿工作区 → 续跑或安全放弃未完成 Attempt。坚持先查证后行动。
- **关闭/升级**：draining 状态停止接单与新副作用 → 通知 Worker 取消/等待有界时间 → 落盘在途意图与检查点 → 释放；升级不做运行中热重载；外部 supervisor 重启后对账。

### 3.3 自动升档、持续运维与外部依赖

- **运行期升档不等人签字**：人类在立项时一次授权最终上限（可到哪些风险等级/环境/用户暴露比例/预算），并预注册自动升档规则。可信的 Release / Trust Controller 在独立 Metrics 域确认证据（如连续无护栏事故的天数、门禁与回滚演练通过、变更失败率/逃逸缺陷/成本达标）后，**自动在授权上限内**扩大风险类别、环境或流量；触发护栏则自动降档/回滚。每次升降档写审计并只读通知人类。路线图阶段 1–3 是产品研发里程碑与试点验收，不是运行期逐次审批；不具备某能力的阶段只在现有能力边界内运行。
- **持续运维尽量自动化**：GitHub App 安装令牌等短时凭据自动轮换；部署用 OIDC 短时凭据；外部密钥管理器按预授权轮换探针/网关令牌。GitHub App 私钥与治理核心更新走独立受信的构建/签名发布流水线，Host 自动安装通过签名校验、冒烟与可回滚验证的版本；无可用签名通道时冻结核心版本并在试点前提披露。
- **残余外部依赖要诚实列出**：操作系统/DSH/模型服务的上游更新与故障、网络、机器硬件、证书/账号生命周期、治理核心缺陷修复，最终都依赖外部世界。部署可用预授权自动更新与外部 supervisor 把人工介入降到最低，但不能宣称插件消除了一切外部维护。30 天试点必须要么自动化这些依赖，要么在启动前声明并接受为残余风险。
- **Host 不可写的急停控制点**：外部 supervisor 的停止/禁用状态，以及 GitHub App 暂停/卸载、部署凭据撤销、模型网关令牌禁用等平台侧操作，均可独立于 Tower Host 生效。Host 启动时检查外部急停标记；若为停止则强制只读/停工，直到人类或有权限的恢复流程显式解除。

## 4. 控制面模块

| 模块 | 职责 | 关键约束与实现要点 |
|---|---|---|
| **立项与章程（Charter Compiler / Registry）** | 自然语言意图→结构化《任务章程》草案；仓库/环境扫描；一次性确认；版本化存储、只读展示、修订提案 | 只有人类可确认与修改；章程带内容哈希；系统只读消费；变更生成新版本 |
| **授权与策略引擎（Policy / Authority）** | 把章程授权转成机器可执行的能力范围：允许仓库/分支/路径/环境、风险与可逆性分级、受保护路径、依赖与许可证规则、网络/数据边界 | 纯确定性函数 + 默认拒绝；所有副作用前求值；Agent 输出与工具调用不能修改策略；未知动作拒绝或进授权缺口 |
| **持久账本、Outbox 与审计（Ledger）** | 事件/状态、Attempt、租约、证据、预算、决策、意图与回执的持久记录；写入外部副作用前落意图与幂等键 | 单写者；事务（建议自有 SQLite WAL，或 DSH storageDomain + 单进程串行且不跨进程共享）；追加式审计；定期备份与恢复演练 |
| **调度器与租约（Scheduler）** | 按优先级/依赖/预算调度任务；发放带 TTL 的 Attempt 租约与 fencing token；作用域租约、仓库级锁、资源槽位；回收过期租约 | 并发上限分层（工作区默认 2、最大 5；全局受限）；无就绪任务即休眠；调度决定可重放；不依赖 DSH schedule/goal 当队列 |
| **预算与熔断（Budget / Breaker）** | 计量 token、CI/分钟或金额、模型/基础设施费用、墙钟、重试与 WIP；预算水位与熔断；主题级/仓库级停派发 | 预算与阈值受保护，Agent 不可改；**模型网关与 CI 账户侧设独立硬限额/并发上限，派发前预留额度，Worker 自报用量只作对账**；触顶暂停并通知，不无限重试；事故/回归/成本异常自动熔断 |
| **体验感知（Experience Sensing）** | 接收探针写入、存储原始事件（短期）、归一化/去重/去标识、版本与实验关联、聚合指标、Finding 生成 | 探针只写令牌；数据不可信；采样/保留/删除策略；聚合与原始分层；独立 Metrics 域拥有口径 |
| **产品策略与实验（Product Strategy / Experiments）** | 机会—假设树、路线图、实验卡、优先级评审、探索配额、实验裁决 | 路线图归系统；目标/护栏/阈值版本化且 Agent 只读；结果到期必须裁决；预测校准与反自激规则 |
| **规划与任务图（Planner）** | 实验→方案→任务 DAG、写入作用域、验收标准、证据计划、回滚计划 | 任务必须可独立验证；不超出实验卡范围；接受分层审查与拒绝返工 |
| **验证编排（Verification Orchestrator）** | 汇总确定性 CI/测试、独立 Verifier、专业审查与发布后观测；签发/拒绝 GateResult；由 VerificationReporter 向确切 head 签发 required status/check | 验收集与 CI 定义来自受信任根；实现者可提交实现级测试，但评估根变更须由独立 Evaluation Steward 走**两个独立且提议/批准分离的评估维护者会话/角色 + 旧/新双版本影子重跑**；证据绑定提交与制品 digest；红灯/缺失/unknown 不放行 |
| **Git / GitHub 执行面（Git Broker）** | 管理受控工作树、校验并提交 diff、推送任务分支、创建/更新 PR、查询状态、维护合并队列 | 唯一持有 GitHub 写凭据；Worker 不持有；无 shell、清理环境、禁 hooks/filters；提交前校验路径作用域、受保护路径、大文件与二进制；不直推保护分支 |
| **合并队列（Merge Queue）** | 串行整合：更新到最新基线→在最终 head 重跑门禁并由 VerificationReporter 签发必需检查→合并→权威重读确认；失败恢复与冲突任务 | 三条路径：GitHub 原生 auto-merge、原生 merge queue（`merge_group` 整合 head 须重新验证签发）、无原生队列时的控制面单飞锁 head 合并；`forge.merge` 只会即时直接合并、不入队；“已入队/enqueued”不等于已合并 |
| **发布控制器（Release Controller）** | 构建/取制品、版本与变更记录、发布/部署到预授权环境、特性开关、分阶段放量、观察、自动推广/暂停/回滚；按预注册证据自动升档/降档 | 与编码 Agent 隔离；按预先声明的成功/回滚条件做确定性统计判断；无数据/不确定 fail-closed；不可逆迁移按 §6 R3 预授权与演练 |
| **指标与结果（Metrics / Outcome）** | 拥有主指标、护栏、反指标、holdout 与实验评估口径；检测数据质量/SRM/埋点异常；输出裁决依据 | 定义与阈值独立、只追加版本；Agent 不可改记分牌；对低样本明确给出“证据不足” |
| **知识与记忆（Knowledge）** | 产品知识、ADR、约束、证据链接的经验、playbook、历史决策；按角色检索注入 | 分层、带适用范围与失效条件；不把原始对话当记忆；Agent 只能提议，不能改章程/预算/门禁 |
| **界面与通知（Mission Control）** | 立项向导、只读总览、体验指标与信号摘要、证据钻取、授权缺口与急停；RPC/事件流 | 对外只读/低摩擦反馈/急停等少量人类动作；无日常审批收件箱；急停状态持久化 |
| **健康与运维（Health）** | 单实例锁、心跳、看门狗探测点、draining 状态、备份、自检（磁盘空间/内存/凭据到期/时钟） | supervisor 负责拉起；备份损坏可恢复；凭据/平台能力到期产生运维告警而非伪装成审批 |

## 5. Agent 平面角色

| 角色 | 输入 | 产出 | 权限与边界 |
|---|---|---|---|
| **体验分析师（Experience Analyst）** | 脱敏遥测、错误、行为漏斗、轻量反馈、合成旅程、Issue | 带证据的 Finding、影响估计、机会候选 | 只读产品遥测与公开/脱敏数据；不能读私有写凭据；原始文本视为不可信；不直接改代码 |
| **产品策略师 / 规划者（Strategist / Planner）** | 章程、Finding、机会树、历史实验、代码库地图 | 路线图、实验卡、优先级、任务 DAG、验收标准 | 只产出计划与任务包；不能修改章程/预算/指标口径；不直接发布/合并 |
| **研究者（Researcher）** | 公开对标、许可证、新交互/技术可能、实验缺口 | 带来源与许可证提示的研究报告、可证伪假设 | 只读外部与产品资料；不直接搬外部代码；不接触私有凭据；受研究预算限制 |
| **构建者（Builder / Worker）** | 已冻结的任务包、验收标准、干净工作区、所需上下文 | 工作树改动、测试运行证据、提交说明、风险与未决项 | 独立运行时专用受限 profile、无 GitHub/部署/控制面凭据（仅受限模型访问令牌或本地代理）；只编辑任务作用域与跑测试；不能改受保护评估根/门禁/记分牌；控制面代提交 |
| **独立验证者（Verifier）** | 原始任务/验收、确切提交与制品、diff、可信测试与观测 | 逐条验收证据、通过/拒绝结论、复现脚本、发现清单 | 必须新鲜会话、非实现者；源码/制品只读挂载，在独立一次性临时盘/沙箱运行测试，不能改实现、原仓库、评估根或弱化测试；红灯一票否决；只签发绑定 head/digest 的结论 |
| **专业审查者 / 红队（Specialists）** | 按风险分派的提交、设计、指标与数据 | 安全、隐私、可访问性、性能、UX、反指标游戏、架构 fitness 报告 | 与实现者/验证者不同上下文；异质模型/工具优先；只是证据层之一，不能绕门禁 |
| **评估维护者（Evaluation Steward）** | 验收集/隐藏留出场景/不变量/CI 信任根/门禁版本、逃逸缺陷与变异结果 | 版本化的评估变更提案、双版本影子对比报告、新评估根版本 | 独立于实现者与验证该补丁的会话；不能写产品实现；评估根变更需独立复核（提议者不批准）并同时运行旧、新评估器；Threshold/记分牌变更同属受保护流程 |
| **发布 / SRE 角色（Release Engineer）** | 已验证制品、发布计划、运行指标、事故 | 发布/回滚剧本、环境检查、事故诊断、复盘与护栏提案 | 实际合并/部署/回滚动作由确定性发布控制器执行；角色只产出与验算，不持凭据 |
| **记忆整理者（Memory Curator，可选）** | 已裁决实验、事故复盘、门禁证据、决策记录 | 带证据与适用范围的经验、ADR、基线更新建议 | 只写入知识区；不能覆盖章程/阈值/原始证据；受保护策略不归它 |

**角色隔离规则**：提出假设、实现变更、验证变更、批准指标口径、执行合并/发布必须由不同会话/角色/权限完成；同一模型重复采样或同一 Agent 换提示词不构成独立验证。所有角色共享的是任务塔持久账本与结构化知识，不共享一条无限增长的个人对话。

## 6. 自治授权与风险分级

治理分两层，均为 Agent 不可修改的受保护根：

1. **部署层安全不变量（安装/立项时一次性决定）**：可信控制面与 Worker 的信任域、凭据保管方式、单写者锁、审计日志、受保护治理代码、探针隐私底线、平台能力预检、自动升档上限与证据规则、签名更新通道、外部急停点。
2. **任务层《任务章程》（人类立项时一次性确认）**：目的、目标用户、体验北极星与护栏、范围与非目标、体验面、自治授权、预算、红线、成功/停止条件、修订规则。

**可授予系统的权限**：管理指定仓库内的分支/PR、合入目标分支、发版与部署到预授权环境、创建/修改项目文档与路线图、修改源码/实现级测试/依赖（受许可证与安全策略）、运行实验、调整任务优先级与内部调度参数（在不突破预算/门槛/受保护参数的前提下）。受保护评估根（验收集、隐藏/留出场景、门禁定义、CI 信任根、指标口径与阈值）不由普通实现流程修改，只能由独立 Evaluation Steward 按受保护评估变更流程演进：提议者与批准者分离、旧/新评估器影子重跑、保留旧版本对照、记录逃逸缺陷与变异结果。

**永不由普通实现/验证流程或任何单一 Agent 自行授予或执行的权限**：修改章程/预算上限/红线/自治范围；修改策略引擎、门禁定义、验收集、隐藏留出场景、CI 信任根、指标口径/阈值、审计与凭据处理代码（受保护路径；仅独立 Evaluation Steward 按提议/批准分离的双角色流程或受信签名发布通道更新）；新增仓库/环境/付费资源/外部账号；绕过平台保护。

**按可逆性与影响选择验证与发布强度，而不是选择“找谁审批”**：

| 等级 | 例子 | 自治路径（默认无需人类） |
|---|---|---|
| R0 无运行行为影响 | 文档、注释、非运行元数据、仅开发者阅读的说明 | 适用的文档/链接检查与轻量独立核对后自动合入；标记 `delivered_internal`，不发布用户版本、不计体验改进。测试、CI、开发工具不属 R0，按 R1 走完整门禁 |
| R1 可逆行为改动 | 普通功能、文案、样式、非破坏性修复，带开关或可回退部署 | 全门禁 + 体验通道/小流量；指标护栏通过后自动扩大 |
| R2 较高影响但可逆 | 核心路径、性能敏感、数据格式非破坏性扩展、鉴权周边逻辑、较大重构 | 更强独立验证/专业审查 + 特性开关 + 更小步长金丝雀 + 自动回滚 + 架构不变量 |
| R3-禁止（永不自动化） | 法律签署/合同承诺、实名/KYC、开设或变更银行/支付账户、根凭据与组织管理员权限、平台强制人工审核、无授权的公开对外声明 | 系统永不执行；可以准备草稿/方案，但必须由具法人资格的人类或受信流程完成，不进入“等待审批”的任务队列 |
| R3-受限（预授权方可自动化） | 指定范围内的常规付款、预授权数据保留策略执行的删除、破坏性迁移清理、限额内云资源购买 | 默认不做；只有立项列明精确对象、金额/频率上限、收款方、幂等键、备份、演练、补偿剧本并通过验证的特定操作才可自动执行，否则进入 `parked_out_of_authority` 并继续其他工作 |

风险分级不是“转人工审批”的同义词：高风险可逆变更靠更严格证据与运行护栏自动完成；绝对不可自动化清单不因预授权而解禁；受限不可逆事项若未在立项满足条件，属于范围问题，不阻塞其余任务。

## 7. 生命周期与状态机

**Mission（章程级）**：`drafting → launch_check → chartered → running ⇄ resting → paused_by_human / stopped / concluded`；运行中可产生 `charter_amendment_proposed`（不阻塞其余工作，等待人类愿意时处理）与 `authorization_gap`。

**工作项（从信号到学习）**：

```text
signal → finding → opportunity → hypothesis/experiment
       → planned → ready → building → verifying
       → (changes_requested → building)* → verified
       → merge_queued → merging → merged
       → building_artifact → releasing → canary/soaking
       → observing → closed

lifecycle=closed 时记录 outcome：
  adopted | iterate | rejected | rolled_back | inconclusive → learned（有效学习）
构建/发布/部署失败 → failed_release → 对账后重试或转新尝试/回滚 → incident_review/learned
运行护栏触发 → auto_rollback → rolled_back → incident_review → 新任务/learned
R0 文档类：verified → delivered_internal（engineering_done，不计体验改进）
```

**生命周期与结果分开记录**：`closed/learned` 表示流程收尾；`outcome` 表示是否真的带来正面效果。只有 `outcome=adopted` 或达到预注册正阈值的 `iterate` 才计入“经证实改进”；`rejected/rolled_back/inconclusive` 只算有效学习或失败实验，不能统计成改进；R0 只计工程交付。构建/发布/部署失败进入 `failed_release` 并对账/重试或回滚，不算完成；只有运行期护栏触发才走 `auto_rollback → rolled_back`。

异常终态/旁路：`parked_out_of_authority`、`parked_insufficient_evidence`、`blocked_technical`、`failed_budget`、`cancelled`。**系统状态机不存在 `waiting_for_human_approval` 这一常规状态；** 真正需要人类改变授权的进入 `authorization_gap`，不占据调度槽或阻塞其他工作。授权缺口只能由策略引擎按固定原因码签发，记录范围与持续时间并接受独立审计；长期阻塞核心旅程的缺口单独告警，不能当作正常静息。

**Attempt 状态**：`leased → running → (result_submitted) → accepted | rejected | timed_out | cancelled | lost`。租约带 TTL、心跳与 fencing token；过期后旧 Attempt 的任何结果/副作用被拒收。

**外部副作用日志（Outbox）**：每条 push/PR/merge/deploy/rollback/迁移/发布动作先写 `intent`（幂等键、期望 head/digest/版本、授权依据），执行后记录 `confirmed`/`failed`/`unknown`；`unknown` 必须先向外部权威查询对账，不允许直接重放。合并、部署、回滚、指标变更都必须有对应的幂等标识或核对回执（PR 号、head SHA、部署 ID、制品 digest、release ID）。

## 8. 隔离、并发与执行模型

### 8.1 一次 Attempt 的流程

1. 调度器选择就绪任务，冻结任务快照（目标、作用域、预算、模型路由、验证要求、策略版本），写入租约与 Attempt。
2. 控制面准备干净基线：获取目标分支最新提交，创建独立任务分支与工作域（可自管 `git worktree`，不依赖 DSH worktree 的权限 grant）；仓库级短锁防止并发 fetch/ref 冲突。
3. 控制面在隔离运行时（低权 OS 账户/容器/VM）用**专用加固 profile** 启动该 Attempt 的 DSH ACP/SDK 会话，只给任务包、代码上下文与受限工作区。Worker profile 从最小组合派生：自定义权限 preset `worker-confined = workspace-write + never`（shipped preset 只有 `workspace-write + ask` 与 `danger-full-access + never`，必须由 profile patch 自行定义）；移除 web fetch/搜索、插件管理、调度、遥测/feedback、默认凭据存储等无关工具与能力；ACP 客户端对任何 `session/request_permission` 一律拒绝；不启用 auto-review；不注入任何 GitHub/部署/控制面凭据，模型只经受限模型网关的短时、限额、仅推理令牌或本地代理访问。实际生效工具清单、权限 preset、审批策略与外联目标由启动预检记录并在 S2/S8 实测。
4. Worker 编辑文件、运行允许的本地检查、产出结构化结果与工作树改动；**不改共享 `.git`，不 push、不建 PR**。
5. 控制面回收结果：校验任务作用域、禁止路径、符号链接/路径逃逸、大文件/二进制/秘密/依赖与许可证；以无 shell、禁 hooks/filters/fsmonitor 的 Git 客户端把 diff 提交到任务分支（提交者可为 Bot 或经核验的 Worker 补丁）；生成变更摘要与证据索引。
6. 可信 CI 在 GitHub-hosted/隔离 runner 上对确切提交运行必需检查；独立 Verifier 在全新受限运行时核对验收标准、diff、测试强度与复现（源码/制品只读挂载，仅在独立一次性临时盘/沙箱运行测试，结果经专用通道回传，不能改原仓库或生产数据）；专业审查按风险叠加。
7. 全部通过后进入合并队列；任何失败回到新的 Attempt/新工作域或按假设重新规划，旧租约作废。

### 8.2 并发、作用域与资源共享

- **并发上限**：每工作区默认 2、最大 5；另设全局并发、模型 RPM/TPM、CI 并发与机器资源预算，实际并发为就绪高价值任务数与预算的较小值。无就绪任务为 0。
- **文件作用域租约**：任务声明写入目录/模块；重叠作用域不同时并行；锁文件、迁移、生成物、CI/发布配置、包清单等全局共享文件强制串行或由专用整合任务处理。
- **仓库级锁**：同一仓库的 fetch/ref 变更、共享构建缓存清理、环境部署按资源加锁；不同 worktree 独立依赖安装/构建缓存或只读缓存。
- **测试隔离**：临时端口、独立数据库/数据目录、临时存储、随机账号与清理；不挤占用户正在使用的服务或 DSH 桌面实例。
- **Worker 池**：优先每 Attempt 启动全新隔离运行时并在结束后销毁；恢复时按账本重新拉起新尝试，旧 Attempt 由租约/fencing 隔离。Worker 运行时的会话日志只作执行证据，控制面账本才是真相。

### 8.3 硬隔离现实

DSH 0.3.x 的本地沙箱只限制写文件（Windows 还是 partial），不限制读取与网络；Linux 的 bwrap 使用私有 PID namespace 隐藏宿主进程，而 macOS/Windows 不隔离进程可见性，三平台都不是凭据/多租户边界。同 OS 用户可读宿主机凭据，因此架构把**“硬隔离”定义在 DSH 之外的信任域**：独立 OS 账户/容器/VM、无宿主凭据挂载、无 GitHub 写网络出口（仅模型网关受控访问）、独立工作目录与临时存储；控制面通过 ACP/SDK 的 stdio 管道驱动它，只让它访问任务工作区。实现时需提供隔离模式探测并在 UI/审计中记录实际生效级别；单用户单机软隔离模式只允许明确标注的本地试验。

## 9. 信任边界、凭据与安全

### 9.1 信任域与最小权限

| 信任域 | 可做 | 不可做 / 不持有 |
|---|---|---|
| 人类（Owner） | 立项、修订章程、急停、收回授权、使用产品 | 不被要求日常审批或写代码 |
| 受托控制面（Tower Host） | 读章程/账本/指标；调度；提交、PR、合并、发布；管理凭据引用 | 不能改章程/预算/红线；不把原始秘密写日志/模型上下文；不信任 Worker 自报 |
| 构建 Worker | 在任务工作区读写代码、跑受限测试、产结果；经受限模型网关访问模型 | 无 GitHub/部署/控制面凭据；仅持受限模型访问令牌或走本地代理；无宿主 HOME/SSH/keyring；不访问其他项目；不能改受保护评估根与记分板 |
| 独立 Verifier / 专业审查 | 只读代码/证据/制品，在一次性临时盘/沙箱运行受信任测试，签发报告 | 不能改实现、原仓库、评估根、CI；无发布/合并凭据 |
| 发布执行器 | 取已认证制品、切换流量/开关/部署、回滚 | 不接受未经签名的验证结果；不修改规则集/门禁；不凭模型自述放量 |
| 体验面 / 探针 | 产品运行时；探针只写事件 | 探针令牌不能读控制面/触发部署；产品运行时无控制面凭据 |
| 外部输入 | Issue、PR、网页、反馈、遥测文字、外部代码 | 一律是不可信数据；不直接成为 Worker 指令或策略修改 |

### 9.2 GitHub 身份与权限

- **首选 GitHub App**（短时安装令牌、仓库级最小权限），不用个人 wide-scope PAT。平台身份与实现角色严格分开：它们都是控制面持有的 Bot，绝不发给实现 Worker。最小可行起步可先用一个只含必需权限的 App；随自驱范围扩大到多仓库或生产环境，按职责拆为 **ChangeAuthor（变更提交）/ VerificationReporter（验证签发）/ Integrator-Release（合并与发布）/ Discovery-Metrics（发现与度量）** 四个 App 或等效的独立执行身份与令牌范围：ChangeAuthor 只写任务分支与 PR；VerificationReporter 只读代码+写 checks/statuses；Integrator-Release 负责合并与部署状态；Discovery-Metrics 读遥测+写 issues/报告。
- 任何普通自治身份（包括 ChangeAuthor、Worker）都不授予 `administration`、secrets 管理或 `workflows` 写权限。引导/升级 CI 工作流的受保护配置只能由独立的受信 Bootstrapper 或 Evaluation Steward 流程以限范围短时授权完成（签名、审计、可回滚），或者在立项预检时由部署者一次性配置好；没有该受信通道时不得把“自动补 CI 工作流”当普通引导任务。私钥放在服务账户保护的密钥库，运行时只换短时 token 在内存使用。
- CI 内使用最小权限 `GITHUB_TOKEN` 做只读检查；创建/更新 PR 必须用 App 令牌（否则 GitHub Actions 可能停在人工批准）；多身份审批不得用同身份自批；不使用 bypass。

### 9.3 分支保护与平台预检

- 目标分支规则：要求 PR；必需状态检查包含来自 **VerificationReporter** 的 `mission-tower/verified`（绑定确切 head 与验收/制品 digest）以及项目受信任 CI 检查，限定预期来源 App，strict up-to-date；禁止强推与删除；不要求人工 approvals（至少自驱目标分支为 0）；按需线性历史。任何新提交/更新都会改变 head，因缺少该 head 的新签名而不能合并。原生 auto-merge 与 merge queue 都以此为前提；原生 merge queue 还需对 `merge_group` 整合 head 重新验证并签发检查。个人仓库无原生 merge queue 时由控制面做单飞串行队列并以锁 head 方式合并，仍启用必需检查，并如实记录平台保证弱于原生队列。
- 若既有仓库要求人工 review 或组织政策禁止无审合并：**不绕过，判定该仓库不自驱兼容**；需组织层变更规则后才可纳入。本清单在立项预检与每次启动时复查。
- 合并前验证证据绑定确切 head；任何新提交使旧证据失效；合并后重读 `merged`、合并提交/内容进入目标分支，再触发构建与部署验证。

### 9.4 输入注入、数据与供应链

- 原始 Issue/网页/反馈/遥测文本先进入分析域（无私有写权限、无生产外联），脱敏并按 schema 提取为 Finding/证据引用；制造任务时只向 Builder 提供经过编排器净化与最小化的任务规格，不把原始不可信文本直接塞入有代码写权限的 Worker 上下文。
- 构建/验证不可信 PR 的 CI 不挂生产 secrets、尽量无外网或 allowlist；不使用不安全 `pull_request_target` checkout；Actions 依赖与第三方工具固定版本/提交；依赖新增、锁文件、工作流变更按 R2/受保护路径加强审查。
- 探针与反馈：应用内反馈文字/语音视为不可信输入；最小化采集、保留期、可关闭；任务塔自有反馈只存自己的最小化事件表，不读取、不程序化调用 DSH 内置 feedback 作遥测。详见 §9.6。

### 9.5 受保护路径与自保护

策略引擎、章程/预算/阈值数据、门禁与验收集、隐藏/留出评估集、CI 信任根、评测口径、凭据处理、审计、账本 schema、发布控制与探针管理接口均为受保护路径：Worker 不能改；系统自改进只能改已授权上层模块（UI、提示词、检索、拆分策略等）且走更强门禁。评估根的日常演进由独立 Evaluation Steward 按受保护评估变更流程完成（提议与批准分离、旧/新评估器影子重跑、版本追加）；实现补丁的 Worker/Builder 与验证它的会话都不能修改或批准该补丁的评估根。治理/凭据核心代码的更新只能来自独立受信的构建与签名发布流水线，运行时自动安装前须验签、冒烟并可回滚；没有该通道时核心缺陷修复属于外部维护者依赖，不能宣称全自驱。

### 9.6 DSH 默认数据外传与专用 profile 加固

- **实测默认风险**：`dsh-base` 默认挂载 `session-telemetry-otel`（`mode=FEEDBACK_ONLY`，带默认采集地址）；新增/编辑 message feedback 或记录 session feedback（包括人工使用 `/feedback`）会释放截至该事件的完整规范会话前缀，含上下文与原始备注，**不只是程序代点**。另有独立默认开启的 `session-log-deepseek`：向官方模型端点请求时附带最长 8 MiB 的未确认完整会话日志后缀，可含消息、工具参数/结果与工作区路径。
- **专用 Host / Worker / Verifier profile 必须显式关闭**：在启动环境设置非空 `DSH_TELEMETRY_DISABLED`（任意值含 `0`/`false` 都会禁用，启动器相应 patch 掉遥测行）并在 profile patch 中设置 `session-log-deepseek.enabled: false`；专用 profile 默认一律关闭，仅当立项明确批准该上传时才启用。启动预检验证两项实际生效。任务塔不把 DSH 内置 feedback 或 session 日志上传当作体验遥测，产品体验信号只用自托管、最小化的 Experience Probe 与自建事件表。
- **Worker 模型访问**：Worker 仅经受控模型网关使用短时、限额、仅推理的令牌或本地代理，不把宿主 `.credentials.yaml`、默认凭据存储、GitHub/部署凭据挂入；网关侧做权威用量计量与硬限额，Worker 内 `tokenMeter` 只作对账证据。

## 10. 体验感知子系统

- **探针形态**：Experience Probe 提供 Web RUM/事件 SDK、应用内一键反馈控件、`/health` 与版本标识，以及 CLI/桌面日志适配器；数据发往任务塔自托管采集端点，使用只写探针令牌并限流。服务端/后端优先复用 OpenTelemetry 导出器。
- **事件模式**：匿名会话/设备哈希、时间、`releaseId`/commit、变体/开关、路由/功能、事件类型、耗时、错误类别、结果状态；默认不采集输入正文、按键、剪贴板、密码、精确位置等。埋点 schema 版本化，变更由 Metrics 域与独立验证管理，Builder 不能悄悄改变定义或口径。
- **数据流**：探针写入 → 入口校验/限流 → 原始表（短保留、本地优先）→ 归一化/去重/关联版本与实验 → 聚合指标/漏斗 → Finding。所有聚合可回查脱敏样本；指标计算可重放。
- **合成旅程**：在预览/体验等价环境跑核心用户旅程、视觉回归、可访问性、性能预算、离线和错误注入；作为发布前阻断与回归补充，不能冒充真实采用。
- **隐私治理**：采集内容、目的、保留期、导出/删除路径在立项与产品中透明；支持本地模式、采样、关闭；只允许 Metrics/Experience Analyst 读取必要字段，审计记录访问。

## 11. 验证、合并、发布与回滚

### 11.1 证据链

每个变更的证据包绑定：`charterVersion`、`experimentVersion`、`taskSpecHash`、`baseSha`、`headSha`、`artifactDigest`、`acceptanceSuiteHash`、`gateDefinitionVersion`、`verifierRuntimeVersion`、签名身份、原始输出/截图/日志引用、成本。任何一项变化使受影响证据失效。Evidence 只追加，不覆盖。

### 11.2 独立验证

- 验收套件、隐藏/留出场景、不变量、评分器、门禁定义与 CI 信任根存放于 Builder/Worker 不可写的受信任位置，由独立 **Evaluation Steward** 拥有；实现补丁的 Worker/提交它的控制面不能修改或批准该补丁的评估根。实现者可在自己的任务变更里新增/修改**实现级测试**（随代码一起由完整门禁与旧/新评估根验证），也可向评估维护者提交**评估变更提案**；评估根变更必须由不同会话的评估维护者复核，提议者不批准，并同时运行旧、新评估器做影子对比，保留旧版本与变异结果后再切换到新版本。应用该补丁的验证会话不能顺手把它的考题改掉。
- 确定性层：构建、类型、lint、单测、属性/变异/差分测试、集成/E2E、安全/许可证/秘密扫描、迁移与恢复演练、性能与可访问性预算、架构 fitness（依赖方向、复杂度、重复、公共 API 稳定性）。
- 语义层：新鲜只读 Verifier 按验收标准逐条复现并检查 diff 作用域、测试强度与未决项；专业审查者按风险增加；可用异质模型提高多样性，但只算证据层之一。
- 运行层：发布到体验面后真实遥测、合成旅程、护栏与误差/延迟统计；这是最终裁判的一部分。

### 11.3 合并队列与三条落地路径

前提：已验证证据绑定 PR 当前 head/digest，PR 由控制面用 ChangeAuthor 创建并记录权威 provenance；VerificationReporter 对确切 head 签发 Ruleset 必需的 `mission-tower/verified` 检查（绑定验收集/制品 digest、验证器版本与签名）。**任何新提交、更新分支或 merge queue 生成的整合 head 都没有旧签名，因此不能靠旧证据合并。**

1. **GitHub 原生 auto-merge**：控制面对当前 head 完成验证并签发必需检查后启用 auto-merge（不要求人工 review）；GitHub 在全部规则与必需检查满足时合并。新提交会让必需检查重新变 pending，直到 Tower 验证新 head 并签发。合并后重读。
2. **GitHub 原生 merge queue**：通过独立的 `gh`/API 入队适配器加入队列（**`forge.merge` 是即时直接合并，不会入队；分支要求 merge queue 时 `forge.setAutoMerge` 不可用**）。必需 workflow 监听 `merge_group`，Tower 必须对 merge queue 生成的整合 head 重跑同一验收集并签发必需的 `mission-tower/verified` 检查；`enqueued` 仅表示受理，不是已合并，最终仍需重读 `merged` 与目标分支内容。
3. **个人仓库无原生队列时的控制面单飞串行队列**：若 PR 落后先更新/重放并产生新 head；对最终 head 重跑全部必需检查与独立验证并签发检查；全部通过后用 `forge.merge(ref,{ method, headSha })` 或 `gh pr merge --match-head-commit <sha>`（REST 带 `sha`）锁 head 即时合并；失败返回 `stale`/`failed`/`unknown` 时按 §7 Outbox 规则对账，不重放未知写操作。平台保证弱于原生 merge queue，必须如实记录。
4. **失败分类**：冲突/落后→有界冲突修复任务或重排；检查失败→回到实现/验证；`unknown/stale`→先对账；不绕过保护、不无限重试。必需 workflow 不能因 path filter 而跳过使检查永久 pending，可用轻量 gate job 明确报告成功/跳过，并验证关键套件确实执行而非被跳过。
5. **合并后确认**：重读 `merged`、合并提交 SHA、目标分支内容/树与 PR 变更一致，确认主分支 CI 状态；触发不可变制品构建与发布。

### 11.4 发布控制器与回滚

- **制品不可变**：构建一次，部署到各环境用 digest 标识；验证、签名、部署的是同一 digest；保留 SBOM/来源与上一已知良好版本。
- **体验通道自动更新**：早期人类使用的就是内部/体验通道；通过后自动推给体验面。扩大生产时按预先声明的步骤放量（如内部→1%→5%→25%→50%→100%，具体可配）。
- **统计与数据质量**：每步检查样本量、观察窗、分流比/数据缺失、主指标与硬护栏；无数据、不确定、超时按 fail-closed 回退稳定版或停在已验证范围，不生造成功，也不等人点。借鉴 Kayenta 的独立基线/数据验证/统计比较，但不要求外部 SaaS。
- **自动回滚**：异常先关闭特性开关/切回上一稳定制品/回滚部署，再验证健康指标；回退本身走受审计的发布执行器。代码回滚不能恢复已删数据，所以数据库用 expand/contract、先备份、恢复演练；破坏性操作受 §6 R3 约束。
- **完成定义**：合并≠发布成功；发布≠体验改善。到达体验面并通过观察窗后，工作项生命周期进入 `closed/learned`；outcome 记录为 adopted / iterate / rejected / rolled_back / inconclusive。只有 adopted 或达到预注册正阈值的 iterate 计入经证实改进；其余只计有效学习/失败实验。R0 文档类走 `delivered_internal`，只计工程交付。

## 12. DSH 能力映射与适配边界

| 需求 | 采用的 DSH 能力/方式 | 适配与限制 |
|---|---|---|
| 常驻 Host | 独立 `DSH_HOME` + 非保留 profile（从 `web` 模板）、loopback/反代；在 profile patch 中实际禁用 DSH `hmr` 行 | DSH 无守护；外部 supervisor 必需；插件崩溃/被强杀后靠账本恢复；不与桌面共享 sessions/storages；`host.hmr:false` 是任务塔草案语义，落地必须禁用 DSH 的 hmr 插件行并验证 |
| 任务状态/调度/队列 | 任务塔自有持久库/单写者/租约/outbox + 定时器 | 不使用 schedule/goal/Ralph/workflow/jobs/agent-team 作为耐久队列；它们最多是一 Attempt 内部的执行工具 |
| Worker / Verifier 运行时 | 隔离信任域内的专用加固 profile（从 `acp-app` 或最小 base 派生，如 `tower-worker`/`tower-verifier`），经 ACP（首选）或 SDK 出进程驱动；自定义 `worker-confined = workspace-write + never` preset，移除 web/插件管理/调度/遥测/默认凭据存储等无关能力；Verifier 只读挂载源码/制品+一次性临时盘 | shipped `workspace-write` 捆绑 `ask`、`danger-full-access` 才配 `never`，`acp` 默认继承全量工具与遥测、`sdk-minimal` 默认 `danger-full-access`，因此必须显式加固而不是直接启动默认 profile；ACP 客户端对所有 `session/request_permission` 拒绝；实测生效工具清单、审批策略、外联目标与凭据范围 |
| 模型访问与余额 | Worker 仅经专用模型网关的短时、限额、仅推理令牌或本地代理；网关与 CI 账户侧独立硬限额/并发，控制面派发前预留预算 | Worker 内 `tokenMeter` 仅作对账证据，不是权威计费或硬限额执行点；宿主 `.credentials.yaml` 与长期模型 key 不挂入 Worker；网关负责权威计量与阻断 |
| 会话驱动与观察 | `ctx.agents` 的 `AgentHandle`（控制面内受信角色）或 ACP 客户端；`sessionQuery`、`sessionStats`、`tokenMeter` 读执行证据/用量 | 真正完成以账本/证据为准；`accepted`/`idle`/`completed` 非验收；要自己管理 ownership、preset、审批与 dispose |
| Git 工作树 | 自管 `git worktree`/分支或 worktree 服务 | Windows workspace-write 不能在 linked worktree 提交，控制面代提交；禁 hooks/filters/环境注入；校验路径与 diff |
| PR/合并 | `forge`/`forge-github` 或加固的 `gh` 客户端；VerificationReporter 必需检查；原生 auto-merge/merge queue 与 GitHub API；控制面单飞串行队列兜底 | `forge` 是 experimental、只轮询、快照进程内、检查上下文可能截断（前 100 个）；`forge.merge` 只做即时 head 锁定直接合并、不入队，`setAutoMerge` 在要求 merge queue 的分支不可用。原生 merge queue 需独立 gh/API 入队适配器并覆盖 `merge_group`；权威判定回读 GitHub，unknown 对账自管 |
| 持久存储 | 自有 SQLite WAL/事务账本（或 storageDomain 单写者 + 串行） | storageDomain 无跨表事务、JSON 无跨进程锁、SQLite 无忙等；避免两个 Host 写同一数据目录；one Host per home |
| 配置 | 部署级 Cordis/Host 配置（路径、端口、模型路由、Transport、supervisor 接口、Worker/Verifier profile patch、遥测关闭、外部急停与签名更新）+ 插件自有章程/预算存储 | 业务章程/预算/目标权限不放通用 settings 表单让 Agent 可改；只人类/受信部署流程写入；运行期升降档由预注册策略自动执行并审计；升级验证实际生效的 profile 配置 |
| 界面/RPC | DSH 双面插件：client `main`/`sidebar.panellist` 面板 + Host `connection.rpc.handle('/mission-tower')` 或生成式 Remote；SSE/长轮询读快照 | 自己的 Host 独立 origin；日常桌面默认不共享 sessions；需要认证；不要开无鉴权端口；自建面板使用事件埋点 |
| 探针与体验遥测 | 自建 Experience Probe + 采集端点；可复用 OpenTelemetry 格式 | DSH 默认 `FEEDBACK_ONLY` OTel 带默认采集地址，人工 `/feedback` 或 message feedback 都会触发完整规范会话前缀外传；`session-log-deepseek` 默认随官方模型请求附带最多 8 MiB 会话日志后缀。专用 profile 须 `DSH_TELEMETRY_DISABLED` 非空并设 `enabled:false`，不混用内置 feedback；第三方面板不在内置 analytics，任务塔自建最小化面板埋点 |
| 测试/构建/发布 | 控制面触发 GitHub-hosted CI/隔离 runner、制品库、部署适配器、特性开关 SDK/服务 | CI 计费/限额、自托管 runner 安全风险；Actions 工作流不配 secrets 给不可信代码；发布控制独立于编码 Agent |
| 兼容性 | 薄适配层封装 DSH/forge/ACP 版本差异；固定 `engines.dsh` 与验证矩阵 | 0.3.x 为预发布/实验 API；升级在专用实例做冒烟，显式失败不静默放宽权限 |

## 13. 核心数据模型草案

| 实体 | 关键字段 | 说明 |
|---|---|---|
| MissionCharter | id、version、hash、intent、personas、northStar、guardrails、scope、nonGoals、experienceSurface、authorityGrantId、budgetAccountId、redlines、successStop、amendmentRule | 人类所有，系统只读 |
| AuthorityGrant | id、allowedRepos/Branches、protectedPaths、envTargets、riskTiers、licensePolicy、permissionsVersion | 由章程编译，策略引擎消费 |
| BudgetAccount | scope、window、limits、used、remaining、breakerState、updatedAt | token/费用/CI/时间/并发/重试 |
| ExperienceSignal | id、source、releaseId、variant、anonymousSession、eventType、metrics、occurredAt、rawRef/privacy | 最小化、可过期原始层 |
| MetricDefinition | id、version、type、numerator/denominator、owner、guardrail/counter/holdout、thresholds | 独立 Metrics 域，Agent 只读 |
| Finding | id、title、evidenceRefs、impact、severity、confidence、attribution、dedupeKey、status | 带证据的问题/机会 |
| Opportunity | id、parentGoal、jobsToBeDone、findings、hypotheses、priority | 机会树节点 |
| Hypothesis / ExperimentCard | id、opportunityId、claim、primaryMetric、guardrails、baseline、MDE、window、decisionRule、rolloutPlan、budget、status、decision | 预注册，到期必须裁决 |
| Task | id、experimentId、title、acceptanceCriteria、writeScopes、dependsOn、riskTier、reversibility、state、estimate | DAG 节点 |
| Attempt | id、taskId、generation/fencingToken、runtimeId、worktreeRef、branch、leaseId、baseSha、budget、status、resultSummary、handoffRef | 一次隔离执行 |
| Lease | id、scope（task/attempt/file/repo）、owner、expiresAt、heartbeatAt | 过期回收+对账 |
| ChangeSet | id、taskId、attemptId、baseSha、headSha、diffHash、files、artifactId | 控制面提交的候选变更 |
| ChangeRequest | id、repo、number、url、headSha、baseRef、state、checksSummary、mergeable、evidenceRef | PR 权威镜像 |
| GateResult / Evidence | id、changeId、headSha、artifactDigest、gate、verifierRole、passed、signature、logRef、acceptanceTrace | 只追加，绑定确切版本 |
| MergeEntry | id、changeId、expectedHeadSha、queuePosition、state、attempts、mergedAt、mergeCommitSha、unknownReason | 串行合并与对账 |
| Artifact / Release | id、commitSha、digest、sbom、version、env、releaseId、rolloutState、previousKnownGood | 不可变制品与发布记录 |
| Deployment / Observation | id、releaseId、env、status、rolloutPercent、metricsWindow、verdict、rollbackAt | 发布观测与自动回滚 |
| Incident | id、trigger、evidence、rollbackRef、rootCause、correctiveTasks、newGuardrailIds | 事故→新护栏闭环 |
| Lesson / DecisionRecord | id、scope、text、evidenceRefs、validUntil、status；decision、alternatives、reason、outcome | 经验与可追溯决策 |
| OutboxIntent | id、kind、idempotencyKey、expectedState、policyBasis、status、resultRef、reconciledAt | 外部副作用意图与回执 |
| AuthorizationGap / CharterAmendment | id、kind、description、blockedScope、options、status | 罕见、非阻塞的授权/章程事项 |

## 14. 界面：Mission Control

- **立项向导（低频、一次性）**：一句话意图或表单 → 扫描仓库/环境 → 生成章程草案与可自驱性预检结果（运行常驻、GitHub 规则、Bot 权限、体验面、探针、验证基线、隔离模式、预算）→ 确认后进入运行。缺失项若可由系统补齐（埋点、CI、回滚脚本）列为引导任务；平台/权限不满足直接提示需一次解决或换仓库。
- **运行总览（只读为主）**：Mission 状态与自治地平线、当前闭环阶段、今日预算与熔断状态、进行中的任务/PR/合并/发布/金丝雀、真实体验北极星与护栏曲线、近期经证实改进与回滚事故、系统先于人类发现的问题比例。
- **证据钻取**：任何 Finding/任务/发布都可展开证据链（信号→实验卡→任务→提交→门禁→审查→合并→部署→观测→裁决）；展示实际隔离模式与门禁版本，不隐藏失败与“证据不足”。
- **体验信号**：系统聚类后的主要摩擦与机会、已采纳/放弃的实验、可选的反馈摘要；人类可以一键表达感受，但没有任何必填评分或逐项确认。
- **人类仅有的两类入口**：授权缺口/章程修订（极少，明确不阻塞运行）；急停与授权收回（面板内暂停接单、暂停派发、停止运行中 Attempt、整体停用并持久化；外部 supervisor 停止/杀进程树 + GitHub App 暂停/卸载、部署凭据撤销、模型网关令牌禁用的 Host 外断路器，重启后检查外部急停标记且不自动解除）。旧草案的“需人工收件箱”改成“授权缺口”说明，不承载日常审批。
- **产品内反馈控件**（与被体验的产品一体）：一键“顺手/不顺手/有个想法”+可选文字/语音；自动附带当前版本、页面与最近错误上下文（经脱敏告知）；无需账号或表单。

## 15. 配置项草案（部署级与章程级分开）

| 配置 | 建议初始值 | 说明 |
|---|---|---|
| host.profile / home | `mission-tower` / 独立目录 | 专用常驻实例、独立 DSH_HOME；不与 desktop 共享 |
| host.listen | `127.0.0.1:0` 或空闲 loopback 口 | `--no-open`；跨机走 TLS 反代与可信 host |
| host.hmr | 关闭 DSH `hmr` 插件行（profile patch） | 常驻期间禁止自动热重载；升级走 draining；启动预检确认实际关闭 |
| supervisor | 外部服务/任务计划 | 开机启动、崩溃拉起、单实例、日志轮转 |
| externalKillSwitch | supervisor 控制点 + 平台凭据吊销 + Host 不可写状态标记 | 不依赖 Host/UI 存活；启动检查外部标记，停工不自动解除 |
| update.channel | 签名版本 + 冒烟 + 自动回滚；无则冻结核心版本并披露 | 治理/凭据核心更新不来自自写 Worker；残余外部维护依赖需列明 |
| worker.transport / profile | `acp`（备选 `sdk`）；专用 `tower-worker` / `tower-verifier` 加固 profile | 自定义 `worker-confined = workspace-write + never`；移除无关工具/遥测/默认凭据；ACP 权限请求全部拒绝；出进程驱动 |
| worker.isolation | `container` / `vm` / `os-account`（目标）；`same-user` 仅软隔离试验 | 记录实际模式并在 UI 明示；默认拒绝把 same-user 当硬隔离 |
| worker.maxParallelPerWorkspace | 2（1–5） | 5 是硬上限，不是目标 |
| worker.maxParallelGlobal / repoLocks | 3 / true | 受机器、模型与 CI 资源约束；仓库级短锁 |
| worker.leaseTtlSeconds / heartbeat | 60–120 / 20 | 过期先对账再回收；fencing token 拒收旧结果 |
| worker.maxRoundsPerAttempt / attemptWallClockMinutes | 12 / 30–45 | 到限交接或换新尝试；无进展检测 |
| attempt.maxRetries / maxCost | 3 / 章程预算 | 仅瞬时错误重试；确定性错误换方案或停 |
| autonomy.mergeMode | `native-auto-merge`、`native-merge-queue` 或 `serialized-control-plane` | 仅预检通过的仓库启用；不 bypass；VerificationReporter 必需检查覆盖 PR head 与 `merge_group`；无原生队列时单飞锁 head |
| autonomy.releaseMode | `experience-channel-first` | 自动发布到体验/内部通道；生产按章程授权渐进放量 |
| autonomy.maxRiskTier / exposure / autoRamp | 立项时一次授权上限与预注册证据阈值；`autoRamp=true` | 运行期由 Release/Trust Controller 在授权上限内自动升降档并审计，不逐次求人；越上限进入授权缺口 |
| verification.requiredGates | build/type/lint/unit/integration/security/license/e2e/visual/a11y/perf（按项目） | 受保护；Builder 不可改；证据绑定 SHA/digest |
| verification.requiredCheck | `mission-tower/verified`，来自 VerificationReporter App | Ruleset 必需；绑定确切 head/验收集/制品 digest；新 head 无签名不可合并 |
| verification.mutationScoreMin / architectureFitness | 按项目基线设定 | 防测试放水与长期退化；由 Metrics/Architecture 域拥有 |
| release.progression / observationWindow / minSamples | 如内部→1%→5%→25%→50%→100%；窗口按流量 | 无数据/不确定 fail-closed；自动回滚触发阈值预注册 |
| release.autoRollback | true | 立即关开关/切回上一稳定制品并验证 |
| telemetry.probeEnabled / sampling / retentionDays / redaction | true、按量采样、原始短期（如 7–30 天）、默认无内容 | 本地优先、可关闭、透明；只写探针令牌；专用 DSH profile `DSH_TELEMETRY_DISABLED` 非空、`session-log-deepseek.enabled:false` |
| budget.dailyTokens / dailyUsd / dailyCiMinutes / maxOpenPrs | 按部署与章程配置；模型网关/CI 账户侧独立硬限额；派发前预留 | 端点侧权威阻断，账本计量、Worker 自报只作对账；触顶暂停与通知；受保护 |
| research/exploration 配额 | 如总预算的 10–20%（可配） | 只做可证伪实验，不直接产出生产代码 |
| governance.protectedPaths / immutableCharter | 默认安全集 | 策略/凭据/账本/验收集/CI/指标口径/发布控制等；Agent 不可改 |
| modelRouting（各角色） | Planner/Worker/Verifier/Reviewer 可不同模型；Worker 只走受限模型网关短期令牌/代理 | 验证者与实现者尽量异质；模型不可用不静默降级绕过；网关做权威配额 |

## 16. 与其他插件协作与反自激

- 与 [PR 防护塔](https://github.com/kw-96/dsh-pr-tower/tree/86c37f0) 是兄弟插件，独立仓库、状态与面板。任务塔使用分支前缀 `mission-tower/`、PR 标题前缀 `[Mission Tower]`、标签 `mission-tower:managed`（草案）；两边跳过对方自有分支/标题/标签与 actor。双方同时安装时，任务塔的任务 PR 合入权归任务塔合并队列；防护塔不对任务塔管理的 PR 启用自动修复/自动合并，或将其跳过。若防护塔产生的修复 PR 进入任务系统，以新的 Finding/任务统一走同一合并权，不允许两个自动合并器同时写目标分支。
- **反自激**：事件来源与幂等键唯一；系统处理的事件/产生的分支/PR 带 provenance；不把自己的输出当新用户输入无限递归；自动候选进入统一证据门槛与预算池；预算/熔断限制总产出；跨插件循环由“单一合并权 + 来源过滤 + 自激检测熔断”阻断。
