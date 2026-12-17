# 任务塔（dsh-mission-tower）

> 面向 DeepSeek Harness（DSH）的自驱产品交付插件：**人类只负责立项和实际使用产品体验，其余交给系统自行运转**——从真实使用信号里发现问题，自主规划、实现、独立验证、合入、发布到可体验环境，再根据使用结果学习和决定下一步。

**当前状态：首版已实现（v0.1.0）。** 已在 **32197 隔离部署的 DSH 0.3.0-rc.2 web 实例**（`render205`，`~/dsh-rc-workhub`）完成真实 ACP Worker 的端到端闭环验收：UI 快速立项 → Worker 修改真实代码 → 独立验收 → 合并 → 发布体验面 → 观察窗采纳 → 真实错误/反馈信号生成 Finding → 自主创建任务 → 再次修复并发布 → Finding 关闭。全程未触碰本机桌面实例。

## 人类只做两件事

| 人类动作 | 频率 | 内容 |
|---|---|---|
| **立项** | 每个项目一次 | 说清初心、目标用户、北极星指标与体验入口，选择仓库与预算/授权上限/红线。系统一次预检后开始自治；运行期不需要审批任务、PR、合并或发布 |
| **体验** | 随时 | 打开体验面真实使用产品；右下角可一键“顺手 / 不顺手”或留一句感受。错误、页面访问、性能与反馈自动汇入系统 |

急停（暂停/恢复/停止）是唯一的非例行人工操作；超出当前授权的事项会作为非阻塞的「授权缺口」提示展示（首版不提供在线章程修订，相关任务保持停车）。

## 快速开始

要求：DSH `>=0.3.0-rc.2 <0.4.0`（已在 0.3.0-rc.2 上验证），Node.js ≥ 24（使用内置 `node:sqlite`，零外部依赖）。

**只在独立 DSH 实例或专用 profile 安装，不要在正在使用的桌面 profile 上开发/重载。**

```bash
# 在一个隔离的 DSH profile（例如测试实例的 web profile）中安装
dsh plugin --profile web add file:/path/to/dsh-mission-tower
# 或在隔离 PWA/常驻实例上创建专用 profile
dsh --profile mission-tower --from-default-profile web
dsh plugin --profile mission-tower add file:/path/to/dsh-mission-tower
```

在 profile 的 `cordis.patch.yml` 配置 Worker 与探针端口（完整示例见 [deploy/install-test-instance.sh](./deploy/install-test-instance.sh)）：

```yaml
- id: dsh-mission-tower
  config:
    stateDir: /home/me/.dsh/mission-tower
    autoTick: true
    tickIntervalMs: 1500
    worker:
      adapter: acp
      isolation: same-user          # 本地可丢弃试点；生产自驱应使用 external 信任域
      nodePath: /path/to/node
      dshBin: /path/to/@deepseek-ai/dsh/lib/bin.js
      dshHome: /home/me/.dsh/mission-tower/worker-home
      timeoutMs: 180000
    forge:
      defaultProvider: local        # 或 github（需配置凭据引用）
      github:
        tokenEnv: MISSION_TOWER_GITHUB_TOKEN
        credentialRef: MISSION_TOWER_GITHUB_TOKEN
    experience:
      host: 127.0.0.1
      port: 19393
    release:
      observationWindowMs: 5000
      rollbackOnGuardrail: true
```

重启该隔离实例后，在 DSH 左侧栏打开 **任务塔**。首次使用可点「快速演示立项」：插件会生成一个本地静态产品仓库（今日专注 · Focus Board，含一个真实待办计数缺陷）、启动真实 DSH ACP Worker 修复、独立验收、合并、发布并通过探针接收真实反馈。

### 在 32197 隔离实例部署

仓库自带 [deploy/deploy-test.ps1](./deploy/deploy-test.ps1) 与 [deploy/install-test-instance.sh](./deploy/install-test-instance.sh)：打包当前代码 → 上传 `render205`（gih-d-32197）→ 备份并把插件安装进 `~/dsh-rc-workhub/home/profiles/web` → 写入 Mission Tower 配置 → 重启隔离实例。脚本不会操作本机桌面 `desktop` profile。

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File deploy\deploy-test.ps1
```

访问地址与本次启动 token 在远端 `~/dsh-rc-workhub/logs/web.log`，可用 `ssh render205 "grep -o 'token=[A-Za-z0-9_-]*' ~/dsh-rc-workhub/logs/web.log | tail -1"` 获取。体验面预览绑定在远端 `127.0.0.1:19393`，需要公网体验时配置 `experience.host/publicBaseUrl` 与发布代理。

## 工作原理（首版已实现）

```text
人类立项/章程预检
      │
      ▼
策略引擎 + 预算熔断 + 自治授权（R0/R1/R2；R3 禁止/受限不入普通任务）
      │
      ▼
体验探针（访问/错误/性能/一键反馈）──► 去重 Finding ──► Experiment 实验卡
      │                                                    │
      ▼                                                    ▼
SQLite WAL 账本 ──► 调度器/租约 ──► 隔离工作树 ──► ACP Worker 编辑代码
                                                          │
控制面校验作用域/受保护路径/秘密/大文件 ◄────────────────┘
      │ 受控提交（无 shell Git、禁 hooks/filters）
      ▼
独立验证：验收命令 + 文件断言（可选新鲜上下文 ACP Verifier）+ 证据绑定 headSha
      │
      ▼
LocalGitProvider（离线/隔离）或 GitHub 适配器（PR/VerificationReporter Check/锁 head 合并）
      │
      ▼
Release Controller：不可变体验制品 → 原子指针切换 → 观察窗 → 护栏越线自动回滚 / 采纳并经验入库
      │
      └──────────────► 体验面继续使用，产生下一轮信号
```

### 已实现模块

| 模块 | 位置 | 职责 |
|---|---|---|
| Host 入口 / RPC | `index.js`、`src/host/rpc.js` | 启动控制面，注册 `/api/missiontower/*` 已认证 RPC |
| 账本 | `src/host/store.js` | SQLite WAL 单写事务；records/events/signals/ledger/leases；备份与原始信号保留期清理 |
| 立项与策略 | `src/host/charter.js`、`policy.js` | 确定性章程编译、校验、风险级别、受保护路径、作用域检查、预算状态 |
| 控制面 | `src/host/service.js` | 预检、启动、自动 tick、Attempt 调度、状态机恢复、预算熔断、自动升降档、Host 外急停文件、快照 |
| 租约/提交 | `src/host/git-broker.js` | 受管裸仓库/工作树；暂存后按 index blob 校验作用域/受保护路径/符号链接/大文件/二进制/秘密再提交；本地 CAS 快速合并、GitHub 分支推送（askpass，不落盘 token）；无 shell Git、禁 hooks/fsmonitor、隔离 Git 配置 |
| Worker 运行时 | `src/host/worker.js`、`acp-runtime.js` | `dsh --profile acp` NDJSON JSON-RPC 出进程驱动；拒绝所有权限请求；超时/取消清理进程；独立 Worker DSH_HOME 与禁用遥测的 overlay |
| 独立验证 | `src/host/verifier.js` | 在独立 detached 工作树运行验收命令/文件断言；可选新鲜上下文 ACP Verifier；证据绑定确切 head |
| Forge | `src/host/forge.js`、`github.js` | LocalGitProvider（离线/隔离，内联于 forge.js）；GitHub REST（PR、Check Run、锁 sha 合并、错误分类、token 脱敏） |
| 发布/回滚 | `src/host/release.js` | 从合并提交构建不可变制品、哈希目录、体验通道指针、观察窗、回滚到上一良好版本 |
| 体验闭环 | `src/host/experience.js`、`analytics.js`、`strategy.js` | 自托管 `probe.js` + 一键反馈控件 + preview 注入；信号聚合与 Finding；实验卡与任务生成；采纳/回滚/学习 |
| 演示试点 | `src/host/demo.js` | 生成离线 Focus Board 产品与真实 bug 修复任务，供隔离实例验收 |
| Mission Control UI | `client.js` | 侧栏入口「任务塔」：总览、立项向导、体验信号、任务与证据、发布、预注册自动升档、急停；无日常审批按钮 |
| 兼容与元数据 | `package.json`、`cordis.patch.yml`、`locale/`、`icon.svg`、`docs/DETAIL.md` | DSH bundle / Client 模块 / Plugin Manager 元数据 |

## 兼容的代码宿主

- **LocalGitProvider（默认，隔离验收使用）**：本地 Git 仓库路径；控制面克隆受管裸仓库、在 worktree 中让 Worker 修改、校验后提交，合并为单飞、锁 head 的 CAS 快速合并。无需任何 GitHub 凭据。
- **GitHub（已实现 REST 与受控推送）**：通过 `forge.defaultProvider: github` 并配置 `mission.repo.owner/repo` 与凭据引用（环境变量或 DSH credentials）启用。使用 GitHub App/PAT 的 `contents/pull_requests/checks` 能力创建 PR、签发 `mission-tower/verified` Check Run、带 `sha` 锁 head 合并；Git 认证通过临时 `GIT_ASKPASS` + 仅子进程内存环境变量完成，token 不写入参数/文件/账本。**在 32197 隔离实例上未连接真实 GitHub（该机没有 GitHub 凭据），该路径通过本地 mock HTTP 单元测试验证，接入真实仓库前需按你的仓库规则集与 App 权限做一次实测。**

## 测试与验收

```bash
node scripts/check.mjs          # manifest / locale / Client 注册 / 全部 JS 语法
node --test test/acp-runtime.test.mjs test/github.test.mjs test/core.test.mjs
```

当前 24 项自动化测试全部通过（Node 26.13 本机单元/集成测试，不启动 DSH 桌面实例）：

- 完整闭环：立项→构建→独立验证→合并→发布→观察→采纳；证据门禁与 preview 探针注入。
- 体验闭环：真实错误信号→去重 Finding→Experiment→自主任务→修复→发布→采纳→Finding resolved。
- 护栏越线：3 个 release 错误触发自动回滚、`outcome=rolled_back`、自治降档。
- 预算触顶自动暂停派发；受保护路径写入被策略拒绝；外部急停文件、人工暂停/恢复/停止持久化。
- 预注册证据达标后 R1→R2 自动升档；Host 重启回收丢失 Worker 租约并重新执行。
- 同一账本仅一个 leader；旧 Host 释放后新实例自动接管调度。
- 暂停/急停中止在途 Worker（不提交/合并/发布）；并发任务发布串行化且只保留一个 active 版本；探针 release 归属由服务端指针决定；账本一致性备份。
- ACP 协议（正常/权限拒绝/未知请求/上报 usage/错误/超时/取消）与 GitHub REST（错误分类、token 脱敏、锁 sha 合并、Check Run）单元测试。

**32197 隔离实例实测**（`render205` 的 `~/dsh-rc-workhub`，DSH 0.3.0-rc.2，端口 19392）：

- 通过 Mission Control 点击「快速演示立项」，真实 ACP + DeepSeek 模型 Worker 修复 `app.js` 的 `remainingCount`，独立验收 `node scripts/verify.mjs` 通过，合并、发布 v1，观察窗后 `adopted`；Mission Control 显示经证实改进 1、直通自治率 100%、例行人工动作 0。
- 体验端 preview 与 `probe.js` 可访问，探针注入、错误/性能/positive/negative 反馈写入均 200，错误 token 返回 401；页面真实勾选待办后计数从“还剩 2 项”更新为“还剩 1 项”。
- 注入真实负面反馈后，系统自动生成 Finding/Experiment 与第二项任务，真实 Worker 修改代码并发布 v2，观察后采纳，Finding 关闭；最终 2 项经证实改进、2 个发布（v1 superseded、v2 active）、0 例行人工动作。
- 重启隔离实例后插件自动恢复、状态与 UI 保持一致；`dsh-workhub` 仍在同一隔离 profile 中正常保留。

## 首版范围与诚实边界

- **硬隔离仍是部署前提**：默认/本次验收使用 `isolation: same-user`，UI 明确显示“同用户（软隔离）”警告；DSH 本地沙箱只限制写且不隔离读取/网络。真正无人值守生产需把 Worker/Verifier 放入独立低权 OS 账户/容器/VM，并在配置声明 `isolation: external`。
- **自主策略首版为确定性启发式**：立项章程编译、Finding→Experiment→Task 与优先级为确定性规则；尚未接入独立 LLM 战略规划角色，但 ACP Worker 与可选 ACP Verifier 是真实 DSH Agent。产品发现与多目标实验统计（A/B、holdout）留待后续阶段。
- **章程参数**：`maxNewTasksPerDay`、每日预算/CI 分钟、并发、每任务尝试次数、连续失败熔断与 `maxConsecutiveFailures` 均已生效；`explorationRatio` 作为后续实验平台的预留参数，首版尚未驱动探索配额或 A/B 实验。
- **预算硬限额**：控制面在派发前检查并在账本熔断；模型网关与 CI 账户侧独立硬限额是生产部署需要配置的外部执行点，插件不能替代网关侧限额。
- **GitHub 实时集成**：REST/推送/合并路径已实现并单测；未在隔离实例用真实 GitHub 凭据实测。生产使用请配置专用 GitHub App/最小权限与 checks-only 0 人工批准 Rulesets。
- **R3 永不自动化清单**（法律签署、实名、根凭据等）不进入任务；风险任务仅允许 R0/R1/R2，升级由预注册证据自动决定。
- 探针写入令牌只可写指定 Mission 的信号；不读取、不代理任何 DSH 桌面会话或凭据。

## 设计文档

设计阶段的研究与目标模型仍保留在以下文档中；实现范围与差异以本 README 为准：

| 文档 | 内容 |
|---|---|
| [可行性评估](./docs/01-feasibility.md) | 结论、DSH 真实能力与硬边界、GitHub 平台事实、外部研究证据、风险 |
| [目标架构](./docs/02-architecture.md) | 受托自治架构、控制面/执行面/体验面、模块与角色、数据模型、配置 |
| [路线图与验收](./docs/03-roadmap.md) | 自治范围阶梯、阶段验收、指标与一次性决策 |
| [自治运行模型](./docs/04-self-driving-loop.md) | 人类只立项与体验的章程、八阶段闭环、体验探针、反指标游戏、学习与度量 |
| [插件详情](./docs/DETAIL.md) | Plugin Manager 展示说明 |

## 变更记录

项目文件变更记录在 [logs/](./logs/) 目录，按日期命名。

## License

[MIT](./LICENSE)
