# 贡献与 Gitflow 协作规范（Contributing Guide）

欢迎参与 **Brickloom** 开发！本仓库严格遵循 **Gitflow 分支模型** 与 **Conventional Commits 1.0.0** 提交规范，并通过本地 `.githooks/` 与 GitHub Actions `gitflow-guard` 实现双端一致的自动化门禁。

---

## 1. Gitflow 分支模型

```mermaid
flowchart LR
  D["develop（日常集成）"] -->|切出| F["feature/*"]
  D -->|切出| B["bugfix/*"]
  F -->|"--no-ff 合并"| D
  B -->|"--no-ff 合并"| D
  D -->|切出| R["release/X.Y.Z"]
  R -->|"--no-ff 合并 + tag vX.Y.Z"| M["main（生产发布）"]
  R -->|"--no-ff 回合并"| D
  M -->|切出| H["hotfix/*"]
  H -->|"--no-ff 合并 + tag vX.Y.Z"| M
  H -->|"--no-ff 回合并"| D
```

### 分支角色与命名规则

| 分支类型 | 命名格式 | 切出起点 | 合入目标 | 生命周期 | 说明 |
| --- | --- | --- | --- | --- | --- |
| **生产分支** | `main` | — | 仅接收 `release/*`、`hotfix/*` | 永久保护 | 始终保持可发布状态，每次发版打 `vX.Y.Z` 标签；**禁止直接提交与强推** |
| **开发分支** | `develop` | `main` | 接收 `feature/*`、`bugfix/*`、`release/*`、`hotfix/*`、`main` | 永久保护 | 日常开发集成分支；**禁止直接提交与强推** |
| **特性分支** | `feature/<kebab-case>` | `develop` | `develop` | 合并后删除 | 新功能开发，允许二级路径如 `feature/studio/canvas-snap` |
| **缺陷分支** | `bugfix/<kebab-case>` | `develop` | `develop`（或当前 `release/*`） | 合并后删除 | 非线上紧急缺陷修复 |
| **发版分支** | `release/<X.Y.Z>` | `develop` | `main` 与 `develop` | 发版后删除 | 仅做版本号更新、发版文档与 RC 缺陷修复，禁止新增新特性 |
| **热修分支** | `hotfix/<name-or-version>` | `main` | `main` 与 `develop`（若有活跃 `release/*` 同步合入） | 修复后删除 | 线上紧急故障修复，合入 `main` 后打 patch 标签 |

> 所有临时分支名称均使用**小写字母、数字与连字符（kebab-case）**，禁止使用 `feat/*`、`fix/*`、`dev` 等非 Gitflow 前缀。

---

## 2. 标准开发与发版流程

### 2.1 新功能开发（`feature/*`）

```bash
# 1. 从最新的 develop 切出特性分支
git checkout develop
git pull origin develop
git checkout -b feature/my-feature

# 2. 按 Conventional Commits 规范开发与提交
git add <files>
git commit -m "feat(studio): 新增画布对齐辅助线"

# 3. 提交前通过本地质量门禁
pnpm lint && pnpm typecheck && pnpm test

# 4. 通过 PR 合入 develop，或在本地以 --no-ff 合并后清理临时分支
git checkout develop
git merge --no-ff feature/my-feature
git branch -d feature/my-feature
```

### 2.2 非紧急缺陷修复（`bugfix/*`）

```bash
git checkout develop
git pull origin develop
git checkout -b bugfix/fix-route-slug

# 开发、补充回归测试并提交
git commit -m "fix(spec): 修复重复 slug 校验边界条件"

# 合并回 develop 并删除临时分支
git checkout develop
git merge --no-ff bugfix/fix-route-slug
git branch -d bugfix/fix-route-slug
```

### 2.3 正式发版（`release/<X.Y.Z>`）

```bash
# 1. 从 develop 切出 release 分支
git checkout develop
git pull origin develop
git checkout -b release/0.1.0

# 2. 更新 package.json 版本号、更新变更文档并跑全量门禁
pnpm lint && pnpm typecheck && pnpm test && pnpm build
git commit -am "chore(release): prepare v0.1.0"

# 3. 合并到 main 并打 SemVer 附注标签
git checkout main
git pull origin main
git merge --no-ff release/0.1.0
git tag -a v0.1.0 -m "Release v0.1.0"

# 4. 回合并到 develop，保持双长期分支同步
git checkout develop
git merge --no-ff release/0.1.0

# 5. 删除临时发版分支并推送（由维护者确认后执行）
git branch -d release/0.1.0
git push origin main develop --follow-tags
```

### 2.4 线上紧急热修（`hotfix/*`）

```bash
# 1. 直接从 main 切出热修分支
git checkout main
git pull origin main
git checkout -b hotfix/0.1.1

# 2. 修复问题、补充回归单测并更新版本号
pnpm lint && pnpm typecheck && pnpm test && pnpm build
git commit -am "fix(compiler): 修复沙箱导入校验遗漏问题"

# 3. 合并回 main 并打 patch 标签
git checkout main
git merge --no-ff hotfix/0.1.1
git tag -a v0.1.1 -m "Hotfix v0.1.1"

# 4. 回合并到 develop（若存在活跃 release/* 分支也需同步合并）
git checkout develop
git merge --no-ff hotfix/0.1.1

# 5. 删除热修分支并推送
git branch -d hotfix/0.1.1
git push origin main develop --follow-tags
```

---

## 3. 提交信息规范（Conventional Commits）

所有非自动合并提交均须遵循格式：

```text
<type>(<scope>): <subject>

[可选正文 body，与标题之间必须保留一个空行]

[可选页脚 footer，如 BREAKING CHANGE: ... 或 Closes #123]
```

### 允许的 `type`

| Type | 说明 |
| --- | --- |
| `feat` | 新增功能 |
| `fix` | 修复缺陷 |
| `docs` | 仅修改文档（README、设计文档、注释等） |
| `style` | 不影响代码逻辑的格式调整（空格、排版等） |
| `refactor` | 既非新功能也非修 Bug 的代码重构 |
| `perf` | 性能优化 |
| `test` | 新增或修正测试用例 |
| `build` | 构建系统、打包脚本或外部依赖变更 |
| `ci` | CI 配置与自动化脚本变更 |
| `chore` | 工程杂项、发版脚本、工具配置（不改业务源码） |
| `revert` | 回滚历史提交 |

### 推荐的 `scope`（可选，需小写 kebab-case）

- 工作区包名：`spec`、`compiler`、`bricks`、`studio`、`agent-server`、`mcp-server`
- 领域模块：`multipage`、`deploy`、`theme`、`canvas`、`api`、`ci`、`docs`、`deps`、`release`、`workflow`

### 校验细则

- `subject` 支持**中文或英文**，简洁描述本次改动；
- 标题行建议 `≤ 72` 字符（硬上限 `120` 字符），末尾**不要**加句号（`.` 或 `。`）；
- 存在正文时，标题与正文之间必须保留一个空行；
- 破坏性变更可在冒号前添加 `!`（如 `feat(spec)!: 调整 SiteDocument 字段结构`）并在页脚注明 `BREAKING CHANGE:`；
- 标准 Git `Merge ...`、`Revert "..."`、`fixup!`、`squash!` 提交会自动放行。

---

## 4. 本地 Git Hooks 与 CI 门禁

本仓库内置零额外依赖的校验脚本（[scripts/gitflow/validate.mjs](./scripts/gitflow/validate.mjs)）与 [.githooks/](./.githooks/)，执行 `pnpm install` 时会通过 `prepare` 脚本自动启用；也可以手动激活：

```bash
git config core.hooksPath .githooks
```

启用后自动生效的本地防线：

1. **`pre-commit`**：禁止在 `main` 和 `develop` 上直接提交普通 commit；校验当前工作分支命名符合 Gitflow。
2. **`commit-msg`**：校验 Conventional Commits 格式；在合并提交时同步校验合并来源分支方向（例如禁止将 `feature/*` 直接合并进 `main`）。
3. **`pre-push`**：禁止删除或强推 `main` / `develop`；校验推送分支名与 SemVer 标签（`vX.Y.Z`）。

远端 GitHub Actions（[.github/workflows/ci.yml](./.github/workflows/ci.yml)）在每次 Pull Request 中会自动运行 `gitflow-guard`，对 **PR 分支流向**、**PR 标题** 以及 **PR 内全部提交记录** 执行与本地完全一致的校验。

---

## 5. GitHub 远端仓库保护建议

首次将 `develop` 推送到远端后，建议仓库管理员在 GitHub Settings → Branches 完成以下保护配置：

1. 将本地 `develop` 推送至远端：`git push -u origin develop`。
2. （推荐）将仓库默认分支或常规 PR 默认目标分支设为 `develop`。
3. 为 `main` 和 `develop` 配置 Branch Protection Rules：
   - 开启 **Require a pull request before merging**；
   - 开启 **Require status checks to pass before merging**，勾选 `Gitflow & Commit Convention Guard` 与 `Lint, Build, Typecheck & Test`；
   - 保持 **Allow force pushes** 与 **Allow deletions** 为关闭状态。
