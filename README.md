# 任务塔（dsh-mission-tower）

> 对 DeepSeek Harness 说一句想做什么，它就自动把产品做出来、验证、发布，并根据你的真实使用持续改进。
>
> **人类只做两件事：说一句话立项，实际使用并体验。**

## 立即上手

1. 打开 DSH 左侧栏的 **任务塔**。
2. 在输入框说一句想做什么，例如：“做一个记录每日专注事项的小工具”。
   - 已有项目？填上项目文件夹路径；**留空会自动新建项目**。
3. 点 **开始**。之后点 **打开体验** 直接使用即可；使用中觉得顺手/不顺手，点页面右下角即可反馈。

不需要写配置、填预算、选模型或审批任务、PR、发布。

## 它自动做什么

- 自动准备项目、理解意图、写代码、独立验证、合并并发布到体验页。
- 自动收集真实使用中的访问、错误、性能和你的轻量反馈。
- 自动从反馈中发现可改进点，继续生成任务、实现、验证、发布并观察效果。
- 指标回退时自动回滚到上一版；表现稳定时自动扩大授权范围；没有新工作时自动休息，等待新反馈。
- 默认零配置：自动识别 Node、DSH、数据目录和可用端口，本地直接跑通；复用 DSH 已有模型凭据，无需 GitHub 配置。

## 安装

要求 DSH `>=0.3.0-rc.2 <0.4.0`（在 0.3.0-rc.2 验证），Node.js ≥ 24。零外部依赖。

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

测试覆盖一句话立项与自动新建项目、零配置启动、完整交付闭环、体验信号→Finding→任务、护栏自动回滚、预算/失败熔断、暂停急停中止、自动升档、leader 接管、崩溃恢复、并发发布串行化、探针归属与限流、备份、ACP Worker、GitHub REST 适配器。

已在 32197 隔离 DSH 实例用真实 ACP + DeepSeek 模型 Worker 验收：从立项到发布、再到负面反馈驱动第二轮修复与发布，全程 0 次例行人工操作。

## 简短边界

- 默认本地 Git + 本地静态体验页；GitHub 推送/PR/Check/合并适配器已实现并通过 mock 测试，未在 32197 上连接真实 GitHub（该机无凭据）。
- 默认 `same-user` 软隔离，适合个人/隔离实例；真正无人值守的生产部署需使用独立低权 OS 账户、容器或 VM。
- 复刻/推导过程见 [docs/](./docs/)；插件详情见 [docs/DETAIL.md](./docs/DETAIL.md)。

[MIT](./LICENSE)
