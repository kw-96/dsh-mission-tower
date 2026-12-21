# 任务塔（dsh-mission-tower）

> 对已有 **GitHub 仓库**、**DSH 工作区**或本地项目，用一句话说明想优化什么；任务塔自动实现、用项目现有测试或构建独立验证、合并并同步回项目。留空项目也可以一句话新建一个可体验的静态小产品。

[![npm](https://img.shields.io/npm/v/dsh-mission-tower.svg)](https://www.npmjs.com/package/dsh-mission-tower) [![license](https://img.shields.io/badge/license-MIT-green.svg)](https://github.com/kw-96/dsh-mission-tower/blob/main/LICENSE)

![任务塔主界面](https://raw.githubusercontent.com/kw-96/dsh-mission-tower/main/assets/screenshot-1.png)

## 安装

要求 **DeepSeek Harness `>=0.3.0-rc.2 <0.4.0`**（已在 0.3.0-rc.2 实测）与 **Node.js ≥ 24**。零 npm 运行时依赖、无需构建步骤。

- **DSH 插件市场（dshmarket）**：市场收录后可在「发现」页搜索 **任务塔** 或 `dsh-mission-tower`，按卡片提示安装并启用。
- **npm 包**：在 DSH 的 **Plugins → Add plugin** 填入 `dsh-mission-tower@0.1.2`，或执行：

  ```bash
  dsh plugin --profile <专用profile> add dsh-mission-tower@0.1.2
  ```

  pnpm 在首次发布后的前 24 小时内可能仍解析不到最新版，此时请写明确版本号；之后可以直接用 `dsh-mission-tower` 获取最新版。
- **GitHub 源码**：`dsh plugin --profile <专用profile> add github:kw-96/dsh-mission-tower`
- **预构建包**：[Releases](https://github.com/kw-96/dsh-mission-tower/releases) 提供 `dsh-mission-tower-0.1.2.tgz`，可在 **Plugins → Add plugin** 中安装。

> 仅给 profile 换名字不会隔离数据。建议安装到**独立 `DSH_HOME` 的专用实例**，或至少为它配置独立的 `stateDir`；不要和正在使用的桌面 profile 共用自治账本。安装后打开左侧栏的 **任务塔**，无需手写 YAML。

## 快速开始

1. 打开 DSH 左侧栏的 **任务塔**。
2. 选择要迭代的项目：
   - **已有项目**：点选已发现的 DSH 工作区标签（例如本地工作区项目）；优化完成后自动快进同步回本地工作区，有未提交改动时不会覆盖；
   - 或粘贴 GitHub 链接（`https://github.com/owner/repo`、`owner/repo`）：走分支、PR、验证 Check、锁 head 合并；
   - 或填本地文件夹路径；留空则自动新建 Git 项目。
3. 用一句话描述目标，点 **开始**。之后查看进展；静态体验项目可直接点 **打开体验**，你的实际反馈会成为下一轮改进证据。

![一句话新建项目](https://raw.githubusercontent.com/kw-96/dsh-mission-tower/main/assets/screenshot-3.png)

## 它会自动做什么

- **识别项目与验证方式**：有 `index.html` 的静态项目进入体验预览与反馈闭环；代码/文档项目进入内部优化闭环。优先使用 `scripts/verify.mjs` / `scripts/verify.js`，其次读取 `package.json` 的 `test` / `build` 及包管理器（npm / pnpm / yarn）；本地工作区已有 `node_modules` 会被复用。
- **独立实现与验证**：通过 DSH ACP 调用模型，在受管工作树中修改；控制面检查写作用域、受保护路径、二进制/秘密与符号链接，再在独立工作树运行项目原有验证命令。验证不可执行时不会只靠文本验收通过。
- **自动交付**：本地工作区自动快进同步（脏工作区或分支不匹配时如实回报 `skipped`）；GitHub 走 PR、Reporter Check 与锁定 head 的合并；静态体验发布到本机预览服务并注入轻量反馈控件。
- **证据驱动改进**：真实使用中的错误、负面反馈、指标与页面访问形成 Finding，进而生成、验证并发布下一轮改动。观察窗至少收到 **1 条真实信号** 才计为已验证改进，零样本记为 `inconclusive`；护栏越线会回滚并降档自治权限，违规版本不会被采纳。
- **可靠控制面**：单 leader 租约、预算派发前预留、连续失败熔断与人工恢复、暂停/急停中止在途 Worker、崩溃后回收中断任务、合并/发布对账与幂等修复。
- **零配置**：自动探测 DSH、Node、数据目录、可用预览端口与 DSH 工作区，复用 DSH 已有模型凭据。

![真实静态体验预览与反馈入口](https://raw.githubusercontent.com/kw-96/dsh-mission-tower/main/assets/screenshot-2.png)

## 数据、权限与边界

- **工作目录**：默认状态与账本在 `~/.dsh/mission-tower`（或 `DSH_HOME/mission-tower`）；本地受管项目、Git 镜像、发布制品都在该目录内部。关闭插件会停止调度与预览服务，账本、项目改动与发布制品保留。
- **预览与探针**：静态体验由本机 `127.0.0.1:19393` 提供服务（端口被占用时自动改用可用端口）。探针只向该插件自己的本地 ingest 接口发送页面访问、错误、性能与反馈；反馈数据保存在本机账本中，不会由插件额外上传到第三方遥测服务。打开静态体验页会加载该本地探针。
- **模型与 GitHub**：执行任务时，项目提示与受管工作树中的相关文件会通过 DSH ACP 发送给你配置的模型提供方；GitHub 路径会访问 GitHub API 与 Git 远端。GitHub 凭据来自本机 `gh auth login`，或 DSH 凭据 / 环境变量 `MISSION_TOWER_GITHUB_TOKEN`，只在内存中使用，不写入项目文件或日志。
- **隔离等级**：默认 `same-user` 是**软隔离**（独立 Git 工作树、写作用域与受保护路径检查、受管 Git 提交/验证），不是内核级安全沙箱；Worker 仍以同一 OS 用户运行。无人值守的生产用途请放到独立低权 OS 账户、容器或 VM 中，或使用外部信任域。
- **验证范围如实说明**：GitHub 写入路径已通过适配器/单元测试与 mock 验证，但尚未在真实 GitHub 仓库写入实测；首次连接真实仓库前请按自己的分支保护规则试一次。真实 ACP Worker、一句话新建静态项目、反馈驱动发布、已有本地工作区优化与回写已在隔离 DSH 0.3.0-rc.2 CLI 实例中跑通；DSH 桌面端 0.3.0-rc.3 打包运行时的 ACP 入口解析与 `initialize` 握手已在隔离临时 `DSH_HOME` 验证。
- **项目形态**：代码/文档型已有项目每次立项完成一项优化，可在任务休息后点 **继续优化** 继续下一轮；静态网页项目会从真实反馈持续迭代（受预算、护栏与自治授权约束）。

## 进阶配置

默认无需配置。需要时可以在 DSH 插件配置中覆盖：`stateDir`、`tickIntervalMs`、`release.observationWindowMs`、`release.minSampleSignals`、`release.rollbackOnGuardrail`、`experience.host` / `experience.port`、`forge.github.tokenEnv` / `credentialRef`、`worker.adapter` 等。配置值有有限数值与枚举校验，非法值不会静默生效为危险默认值。

## 验证

```bash
node scripts/check.mjs
node --test test/*.test.mjs
```

- `scripts/check.mjs`：manifest、locale/detail 文档、预览图、screenshots、Client 沙箱加载与语法检查。
- 48 项测试覆盖：已有项目识别/验证/回写、DSH 工作区发现、GitHub 输入与合并对账、一句话新建、完整交付闭环、反馈 → Finding → 任务、最小样本门槛、护栏回滚、熔断与恢复、暂停/急停、自动升档、leader 接管、崩溃恢复、并发发布、探针校验与限流、备份、Git 安全、发布完整性、Worker/ACP、桌面端 ACP 入口解析与优先级、UI 回归。

## 更多文档

- 插件详情：[English](https://github.com/kw-96/dsh-mission-tower/blob/main/docs/DETAIL.md) · [中文](https://github.com/kw-96/dsh-mission-tower/blob/main/docs/DETAIL.zh.md)
- 版本记录：[CHANGELOG.md](https://github.com/kw-96/dsh-mission-tower/blob/main/CHANGELOG.md)
- 质量修复清单：[docs/BUGFIXES-2026-12-18.md](https://github.com/kw-96/dsh-mission-tower/blob/main/docs/BUGFIXES-2026-12-18.md)
- 设计与研究文档：[docs/](https://github.com/kw-96/dsh-mission-tower/tree/main/docs)

[MIT](./LICENSE)
