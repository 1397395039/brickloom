# Brickloom AI Agent 协作与提交规范

任何在本仓库工作的 AI Agent（含 IDE Agent、CLI Agent 与定时迭代任务）都必须严格遵守以下 **Gitflow** 与质量门禁要求。

## 1. 严格 Gitflow 分支纪律

- **绝不直接向 `main` 或 `develop` 提交普通 commit**。本地 `.githooks/pre-commit` 会主动拦截此类操作；不得擅自设置 `GITFLOW_ALLOW_DIRECT=1` 绕过保护。
- **日常功能与缺陷改动**：
  1. 从最新 `develop` 切出临时分支：`feature/<kebab-case>`（新功能）或 `bugfix/<kebab-case>`（缺陷修复）。
  2. 在临时分支上完成编码、测试与提交。
  3. 仅在用户明确要求合入或按既定流程收口时，切回 `develop` 执行 `git merge --no-ff <branch>` 并删除临时分支。
- **发版与热修**：
  - 正式发版走 `release/<X.Y.Z>`（从 `develop` 切出 → 合入 `main` 打 `vX.Y.Z` 标签 → 回合并 `develop`）。
  - 线上紧急修复走 `hotfix/<name-or-version>`（从 `main` 切出 → 合入 `main` 打 patch 标签 → 回合并 `develop`）。
- **远端操作纪律**：除非用户明确要求，不要自动执行 `git push`；严禁对 `main` 或 `develop` 执行 force-push 或删除。

## 2. 提交信息规范（Conventional Commits）

- 格式：`<type>(<scope>): <subject>`（`scope` 可选，须小写 kebab-case；`subject` 支持中文或英文，不超过 120 字符，末尾不加句号）。
- 允许的 `type`：`feat`、`fix`、`docs`、`style`、`refactor`、`perf`、`test`、`build`、`ci`、`chore`、`revert`。
- 标题与正文之间必须保留一个空行。
- 校验规则唯一真源见 [scripts/gitflow/validate.mjs](./scripts/gitflow/validate.mjs) 与 [CONTRIBUTING.md](./CONTRIBUTING.md)。

## 3. 提交前质量门禁

在创建提交或合并前，确保对应检查全部通过（退出码 0）：

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm build   # 涉及跨包接口、导出构建或发版时必跑
```

## 4. 仓库结构速查

- `packages/spec`：页面与多页站点 Schema 契约（Zod）与路由工具
- `packages/compiler`：自定义 TSX 积木 4 阶段安全编译器
- `packages/bricks`：营销积木组件库与运行态路由/数据组件
- `packages/mcp-server`：面向外部 Agent 的 MCP Server
- `apps/agent-server`：Hono + AI SDK 后端、Preflight 与多云部署服务
- `apps/studio`：React 19 + Puck + React Flow 无限画布可视化工作台
- `scripts/gitflow`：本地 Hook 与 CI 共用的 Gitflow / Commit 校验脚本
