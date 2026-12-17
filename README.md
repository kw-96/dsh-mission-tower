# 任务塔（dsh-mission-tower）

> 对已有 **GitHub 仓库**、**DSH 工作区**或本地项目，说一句想优化什么，任务塔自动实现、用项目现有测试/构建验证、合并并同步回项目。
>
> 也可以留空项目，一句话新建一个可体验的小产品。

## 立即上手（已有项目）

1. 打开 DSH 左侧栏的 **任务塔**。
2. 选择项目：
   - 点 **已有项目** 里的 DSH 工作区标签，例如 `pr-tower-demo`：优化后自动同步回本地工作区；
   - 或粘贴 GitHub 仓库链接（`https://github.com/owner/repo`、`owner/repo`）：走 PR、Check、合并到 GitHub；
   - 或填本地文件夹路径；留空则新建项目。
3. 用一句话说明想优化什么，点 **开始**。

之后任务塔会自动完成，你只需要验收或体验。

## 它会自动做什么

- **自动识别项目**：静态页面（有 `index.html`）进入体验预览与反馈闭环；代码/文档项目进入内部优化闭环，不强制网页预览。
- **自动识别验证方式**：优先使用 `scripts/verify.mjs`，其次使用项目 `package.json` 的 `test` / `build`；本地工作区已有的 `node_modules` 会自动复用。
- **自动实现与独立验证**：真实 ACP Worker 在隔离工作树改代码，控制面校验作用域/保护路径/秘密后提交，再在独立工作树跑验证。
- **自动交付**：
  - 本地 DSH 工作区 / 本地仓库：合并后自动快进同步回你的工作区（工作区有未提交改动时不会覆盖）。
  - GitHub 仓库：自动推送分支、创建 PR、签发验证 Check、锁 head 合并。
  - 静态体验项目：发布到体验页并注入轻量反馈控件；真实反馈继续驱动下一轮任务；观察窗至少收到 1 条真实信号才计为已验证改进（零样本为 `inconclusive`）；护栏回退自动回滚。
- **零配置**：自动识别 Node、DSH、数据目录、可用端口和 DSH 工作区列表；复用 DSH 已有模型凭据。

## GitHub 授权

任务塔优先使用本机 `gh auth login` 的登录状态；也可在 DSH 凭据或环境变量中配置 `MISSION_TOWER_GITHUB_TOKEN`。令牌只在内存中使用，不写入项目文件或日志。

## 安装

要求 DSH `>=0.3.0-rc.2 <0.4.0`（在 0.3.0-rc.2 验证），Node.js ≥ 24。零外部依赖。**仅换 profile 名不会隔离数据，请使用独立 `DSH_HOME` 的专用实例（或至少配置独立 `stateDir`）。**

```bash
dsh plugin --profile <专用profile> add file:/path/to/dsh-mission-tower
```

只需安装到**独立的 DSH 实例或专用 profile**，重启后打开「任务塔」即可。无需编辑 YAML 配置。

隔离测试实例（32197 / `render205`，不触碰桌面实例）：

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File deploy\deploy-test.ps1
```

访问地址与启动 token 在远端 `~/dsh-rc-workhub/logs/web.log`。

## 验证

```bash
node scripts/check.mjs
node --test test/*.test.mjs
```

测试覆盖已有项目识别/验证/回写、DSH 工作区发现、GitHub 链接识别、一句话新建、完整交付闭环、体验反馈→Finding→任务、自动回滚、熔断、暂停急停、自动升档、leader 接管、崩溃恢复、并发发布、探针、备份、ACP Worker 与 GitHub REST 适配器。

已在 32197 隔离 DSH 实例用真实 ACP + DeepSeek Worker 验收：
- 已有 DSH 样例仓库副本：只改 `README.md`，自动运行原有 45 项测试、合并并同步回工作区；
- 一句话新建静态项目：从零生成页面并发布，真实负面反馈自动驱动第二轮修复与发布；全程 0 次例行人工操作。

## 简短边界

- GitHub 路径已实现并通过 mock/单元测试；32197 测试机未连接真实 GitHub（无凭据），接入真实仓库前需按自己的分支保护规则做一次实测。
- 代码型已有项目每次立项完成一项优化（可用「继续优化」继续下一轮）；静态网页项目会从真实反馈持续自动迭代。
- 默认 `same-user` 软隔离，适合个人/隔离实例；真正无人值守的生产部署需使用独立低权 OS 账户、容器或 VM。
- 复刻/推导过程见 [docs/](./docs/)；插件详情见 [docs/DETAIL.md](./docs/DETAIL.md)。

[MIT](./LICENSE)
