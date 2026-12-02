## Gitflow Branch Type / 分支类型

> PR 标题需符合 Conventional Commits：`<type>(<scope>): <subject>`（如 `feat(studio): 新增路由连线拖拽`）

- [ ] `feature/*` → `develop`（新功能开发）
- [ ] `bugfix/*` → `develop`（非线上紧急缺陷修复）
- [ ] `release/*` → `main`（正式发版，合并后需打 `vX.Y.Z` tag 并回合并 `develop`）
- [ ] `hotfix/*` → `main`（线上紧急修复，合并后需打 patch tag 并回合并 `develop`）
- [ ] `release/*` / `hotfix/*` / `main` → `develop`（发版或热修回合并）

## Summary / 改动说明

- 

## Verification / 验证清单

- [ ] 遵循严格 Gitflow 分支流向，且所有提交信息通过 Conventional Commits 校验
- [ ] `pnpm lint` (0 errors)
- [ ] `pnpm typecheck` (all 6 workspaces pass)
- [ ] `pnpm test` (Vitest unit & integration tests pass)
- [ ] Verified in Brick Studio (`http://localhost:5173`) if UI changed
