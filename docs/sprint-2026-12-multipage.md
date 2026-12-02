# Brickloom 4 天冲刺迭代任务书（2026-12-02 周三 – 2026-12-05 周六）

> 本文件供「Brickloom 每日十点迭代冲刺」定时自动化任务跨天读取与状态同步。
> 每次运行请先检查下方 **冲刺进度总览**，只执行**第一个未勾选（`- [ ]`）的 Day**；若 4 天全部为 `- [x]`，立即汇报已完成并退出。

## 冲刺进度总览

- [x] **Day 1（2026-12-02 周三）**：多页面数据协议 + 按钮路由系统 + 多页画布平铺与路由连线 + 试玩/预览 Hash 路由
- [x] **Day 2（2026-12-03 周四）**：AI 多页应用生成管线 + 多页部署/导出 + 核心画布交互（右键菜单、跨页复制粘贴、框选对齐、一键整理）
- [x] **Day 3（2026-12-04 周五）**：白色液态玻璃设计体系全局统一 + 检查器分组减负 + AI 动效与空/异常态打磨 + 全链路验收
- [x] **Day 4（2026-12-05 周六）**：原型级按钮到模块精准连线 + 手动拖拽拉线绑定（跨页整页 / 跨页模块 / 同页模块）+ 改连/断开闭环

---

## 全局架构约定与边界（4 天严格遵守）

1. **多页画布架构**：采用「单焦点可编辑画板（`PrimaryArtboardNode` / `<Puck.Preview />`）+ N 张轻量预览画板（`InactivePageArtboardNode`）」，避免多 Puck 实例冲突与内存飙升；点击任意非激活页画板即可无缝切换 `activePageId`。
2. **统一路由协议**：
   - 站内页跳转：`page://<pageId>`（改 slug 不失效）
   - 站内页指定模块跳转：`page://<pageId>#<blockId>`（跳页后自动平滑滚动定位到目标模块，向下兼容 `page://<pageId>`）
   - 返回上一页：`page://__back__`
   - 页内锚点 / 同页模块：`#anchor` 或 `#<blockId>`
   - 外部链接：`https://...`
   - C 端运行时统一采用 **Hash 路由（`#/slug`）**，保证单文件 HTML、独立预览、本地部署及静态托管零配置不 404。
3. **单页零回归**：所有历史单页本地草稿、旧 `.schema.json` 与 5 套单页模板必须 100% 向下兼容，自动无损迁移为 1 页 `SiteDocument`。
4. **明确延后项（本周不做，防范围蔓延）**：
   - 画板左右边缘无级拖拽调宽（本周沿用 PC / 平板 / H5 预设与双画板对照）
   - 项目整库迁入 IndexedDB 与独立站点级多步历史栈（本周沿用防抖保存 + 现有 `assetDb` + 删页 Toast 一键撤销）
   - Clean Path 服务端 Rewrite
5. **每日收口门禁**：完成当天代码后必须运行 `pnpm typecheck`、`pnpm lint`、`pnpm test`（Day 3 与 Day 4 额外运行 `pnpm build`）全部退出码 0，勾选对应 Day，更新下方执行日志，并在本地创建 1 个规范 Commit（**不要自动 `git push`**，留待用户确认）。

---

## Day 1（2026-12-02 周三）：多页面底座、按钮路由与多页画布闭环

### 任务清单
1. **多页面数据协议与兼容迁移**（`packages/spec/src/site.ts`、`packages/spec/src/page.ts`、`packages/spec/src/index.ts`）：
   - 定义 `SitePageSchema`（`id`, `slug`, `title`, `isHome`, `document: PageDocument`, `canvasPosition: { x, y }`）与 `SiteDocumentSchema`（`version: '2.0'`, `name`, `homePageId`, `sharedTheme`, `sharedAssets`, `pages[]`）。
   - 提供链接目标解析工具 `parseBrickLinkTarget(url)`（识别 `page://<id>`、`page://__back__`、`#anchor`、`https://`）与路由提取工具 `extractSiteRouteEdges(site)`。
   - 提供 `migratePageToSiteDocument(doc)` 与 `normalizeSiteDocument(raw)`，保证旧单页草稿和旧 JSON 无损升级。
2. **统一 `<BrickLink>` 运行时与 `SiteNavbar` 导航积木**（`packages/bricks/src/`）：
   - 新增 `packages/bricks/src/runtime/NavigationContext.tsx` 与 `<BrickLink>`：编辑态阻止误跳转；试玩态/预览态/线上运行时处理站内页切换、返回上一页、页内锚点平滑滚动与外链安全打开。
   - 将现有 5 个含链接的积木全部切到 `<BrickLink>`：`HeroPromo`、`CountdownBar`、`StickyBottomCta`、`PricingTiers`、`ProductShowcase`。
   - 新增 `packages/bricks/src/blocks/site-navbar/`（`SiteNavbar`：Logo + 页面导航项 + 主 CTA 按钮 + H5 折叠菜单）并在 `packages/bricks/src/index.tsx` 与 `catalog.ts` 注册。
   - 升级 `packages/bricks/src/fields/RichFields.tsx` 中的 `UrlInputField`：通过 `StudioApiBridgeContext` 读取站点 `pages[]`，提供分组选择（站内页面 / 返回上一页 / 页内锚点 / 外部链接）并提示失效路由。
3. **多页项目存储、无限画布平铺与路由连线**（`apps/studio/src/`）：
   - 升级 `projectStore.ts` 支持 `site: SiteDocument`（旧 `StudioProjectRecord.document` 自动迁移）；升级 `canvasStore.ts` 支持 `activePageId`、`pagePositionsById`、`showRouteEdges`。
   - 在 `apps/studio/src/features/canvas/` 新增 `InactivePageArtboardNode.tsx`（轻量渲染非激活页，支持点击切编辑态）与 `RouteFlowEdge.tsx`（基于全站按钮 `page://` 引用自动渲染带按钮文案标签的贝塞尔箭头连线，可开关显隐）。
   - 在 `CanvasToolRail.tsx` 新增「页面（Pages）」面板：支持新建页、复制页、修改标题与 slug、设为主页、删除页。
4. **C 端试玩与预览路由器**（`apps/studio/src/runtime-entry.tsx`、`apps/studio/src/pages/PreviewPage.tsx`、`apps/studio/src/pages/StudioPage.tsx`）：
   - 支持 `window.__BRICK_BOOT__.site`（向下兼容单页 `doc`），内置轻量 Hash 路由（`#/slug`），支持浏览器前进/后退、切换自动滚顶、无效路由回落首页。
   - 打通画布互动试玩态（`⌘I`）与独立预览页中的真实点击跳页、返回上一页与当前路径面包屑。
5. **单测与验收**：
   - 新增 `packages/spec/src/__tests__/site.test.ts` 覆盖 v1→v2 迁移、链接解析、路由边提取与 slug 校验。
   - 运行 `pnpm typecheck`、`pnpm lint`、`pnpm test` 全部通过并提交本地 Commit。

---

## Day 2（2026-12-03 周四）：AI 多页面应用生成 + 核心画布交互补齐

### 任务清单
1. **AI 多页面生成管线**（`packages/spec/src/events.ts`、`apps/agent-server/src/orchestrator/`）：
   - 扩展 `AgentRunRequestSchema` 新增 `generationScope: 'auto' | 'single-page' | 'multi-page'` 与 `sitePages` 摘要；SSE 事件新增 `site_outline_ready`、`page_created`、`page_done`。
   - 新增 `apps/agent-server/src/orchestrator/build-site.ts`：两阶段规划（先输出全站 3~4 页大纲、共享 `BrandThemeTokens` 与路由映射表，再逐页流式生成积木，自动注入 `SiteNavbar` 并将各 CTA `ctaUrl` 绑定为 `page://<pageId>`；含无 API Key 时的多页演示模板降级兜底）。
   - 扩展 `apps/agent-server/src/orchestrator/patch-page.ts` 与 `routes/agent.ts` 支持跨页修改指令（新增子页、修改某按钮跳转目标、统一切换全站主题）。
   - 更新 `BottomAiDock.tsx` 与 `useAgentSession.ts`：模式下拉新增「多页应用」，流式在画布横向排列新画板并点亮路由连线，支持整轮一键回滚。
2. **多页发布体检与导出闭环**（`apps/agent-server/src/deploy/`、`apps/studio/src/features/exporter/`）：
   - `preflight.ts` 新增路由体检（指向已删除页面的死链为 `blocker`，无入口孤儿页为 `warning`，重复 slug 检查）。
   - `assembler.ts`、`export-builder.ts`、`exporters.ts` 升级支持多页面 `site.schema.json` 打包部署、单文件 HTML 与 Vite ZIP 多页导出。
3. **高频画布基础交互补齐**（`apps/studio/src/features/canvas/` & `studio-shell/`）：
   - 新增 `CanvasContextMenu.tsx`（画布空白处 / 画板标题栏 / 画板内区块三态右键菜单，画布缩放下坐标精准且做边界防溢出）。
   - 跨页剪贴板与快捷操作：`⌘C` / `⌘V` / `⌘D` 支持同页及跨页复制粘贴积木（自动重生成唯一 `id`）；`Alt + 拖拽` 画板标题条克隆整页；双击画板标题栏内联重命名 + 位置锁定；选中区块支持 `↑/↓` 切换与 `Alt + ↑/↓` 排序。
   - 多选框选（`Shift+Click` / 拖拽框选多画板批量拖动）、智能对齐辅助线（`AlignmentGuidesOverlay.tsx`，8px 磁吸 + 蓝色辅助线）、「一键整理画板」（横向流 / 网格排布）、`Shift+1`（适应全部画板）、`Shift+2`（聚焦选中画板/区块）、`⌘K` 搜页面飞镜跳转。
   - 更新 `ShortcutsDialog.tsx`，并为 `InactivePageArtboardNode` 做 `React.memo` 细粒度渲染优化。
4. **单测与验收**：
   - 补齐路由 Preflight、多页导出与画布多页布局单测。
   - 运行 `pnpm typecheck`、`pnpm lint`、`pnpm test` 全部通过并提交本地 Commit。

---

## Day 3（2026-12-04 周五）：白色液态玻璃视觉统一、体验精修与全链路验收

### 任务清单
1. **白色液态玻璃设计语言全局收敛**（`apps/studio/src/index.css` & `features/studio-shell/` & `projects/` & `publish/`）：
   - 在 `index.css` 沉淀统一白色液态玻璃 Design Tokens（表面层级、圆角阶梯、阴影深度、边框透明度、`tabular-nums`）。
   - 统一精修 `StudioHeader`、`CanvasToolRail`、`FloatingInspector`、`ProjectsModal`、`PublishModal`，使其与底部 `BottomAiDock` 保持一致的通透白色液态玻璃质感。
   - 优化 `StudioInspector` 信息架构：按「内容文案 / 跳转路由 / 样式排版 / 动态数据」清晰分组折叠，改善 1280px 笔记本屏幕下的面板避让与滚屏体验。
2. **AI 动效、统一反馈与空/异常态打磨**：
   - 多页流式生成时画板平滑入场 + 路由连线淡入；遵守 `prefers-reduced-motion`。
   - 建立统一 Toast / Action Snackbar 系统（保存提示、跨页粘贴提示、删除页面后支持一键撤销）。
   - 完善空白项目/空白页场景启动卡（「AI 一键生成 3 页营销活动」「AI 生成 4 页品牌官网」「拖入首个积木」），以及 LLM 超时、断网、失效路由、存储告警的清晰中文提示与一键重试。
   - 消除多页切换时的相机跳变，加固大文档保存防抖与键盘焦点环 / `aria-label` 可访问性。
3. **全链路验收与发版收口**：
   - 跑通 `pnpm typecheck`、`pnpm lint`、`pnpm test`、`pnpm build` 全部 0 warning / 0 error。
   - 整理最终交付总结与里程碑本地 Commit（不自动 `git push`，提示用户确认推送）。

---

## Day 4（2026-12-05 周六）：原型级按钮到模块精准连线与手动拖拽绑定（Figma Prototype 交互）

### 任务清单
1. **模块级路由协议与按钮元数据标注**（`packages/spec/src/site.ts`、`packages/bricks/src/runtime/NavigationContext.tsx` & 6 大含链接积木）：
   - 扩展 `parseBrickLinkTarget(url)` 与 `buildPageLinkUrl(pageId, targetBlockId?)`：支持 `page://<pageId>#<blockId>` 模块级目标（100% 向下兼容已有 `page://<pageId>`、`page://__back__`、`#anchor`、`https://`）。
   - 扩展 `SiteRouteEdge` 新增 `targetBlockId?: string` 与 `samePage?: boolean`：同时支持提取跨页按钮→目标模块/整页连线，以及同页按钮→同页具体模块（`#<blockId>`）连线；提供纯函数工具 `setBlockLinkByFieldPath(blocks, blockId, fieldPath, nextUrl)` 支持顶层属性（如 `ctaUrl` / `secondaryCtaUrl`）与嵌套数组属性（如 `products[0].buyUrl`、`tiers[1].ctaUrl`、`links[2].linkUrl`）的安全写入与清空。
   - 升级 `<BrickLink>` 支持 `linkFieldPath`（渲染为 `data-brick-link-field`）与所属 `data-brick-block-id` 标注，并在 `HeroPromo`、`CountdownBar`、`StickyBottomCta`、`PricingTiers`、`ProductShowcase`、`SiteNavbar` 全面透传字段路径。
   - 升级 C 端与试玩/预览路由（`NavigationContext`、`StudioPage.tsx`、`PreviewPage.tsx`、`runtime-entry.tsx`）：触发 `page://<pageId>#<blockId>` 时先切页再平滑滚动定位到目标 `[data-brick-id="<blockId>"]` 模块（找不到该模块时优雅回退页面顶部）；触发同页 `#<blockId>` 时直接平滑滚动定位。
2. **精准按钮起点与目标模块落点锚点系统**（`apps/studio/src/features/canvas/`）：
   - 新增 `routeAnchors.ts`，结合同源 iframe（激活画板 `#preview-frame` 与非激活画板预览 iframe）中的 `getBoundingClientRect()` + `ResizeObserver` / `MutationObserver`，实时测量每个按钮（`[data-brick-link-field]`）与每个目标模块（`[data-brick-id]`）相对画板左上角的精确坐标 `(x, y, width, height)`，并节流同步到画布锚点缓存（避免触发无关画板重渲染）。
   - 升级 `RouteFlowEdge.tsx` 与 `InfiniteCanvasWorkspace.tsx`：
     - 连线从源按钮本体右/左边缘正中出发（按源按钮与目标模块相对水平位置自动选择出线与入线侧，减少跨画板遮挡），落点精准指向目标模块边缘正中（未指定 `targetBlockId` 时指向目标画板标题下方边缘）。
     - 悬停某条连线或选中某个积木时，高亮关联连线并柔化其余无关连线；点击连线标签上的断开按钮 `×` 或选中连线按 `Delete`/`Backspace` 即可一键解绑该按钮路由。
3. **手动拖拽拉线绑定与改连交互（Figma Prototype 风格）**：
   - 新增 `RouteWiringOverlay.tsx`（画布坐标系覆盖层，随缩放/平移精准对齐）：
     - 在选中的积木或悬停的含链接按钮边缘（以及画布「连线模式」下所有按钮边缘）浮现克莱因蓝 `+` 拖拽锚点圆点（友好点击热区 + 精致圆点视觉）。
     - 按住按钮 `+` 锚点向外拖拽时，实时渲染跟随光标的弹性蓝色贝塞尔引导线；光标经过任意目标画板内的具体模块时高亮该模块蓝框并显示目标胶囊（如 `套餐定价 · 套餐权益对比卡` / `同页滚动 · 预约表单`），经过画板标题栏或空白处时高亮整页并显示 `跳转整页 · 套餐定价`。
     - 松手后自动把 `page://<targetPageId>#<targetBlockId>`、`page://<targetPageId>` 或 `#<targetBlockId>` 写回源按钮对应字段（含跨页按钮直接拉线），并通过 `StudioSnackbar` 提供一键撤销；支持拖动已有连线的箭头端点改连到其他模块或整页。
   - 同步升级检查器 `UrlInputField`（`packages/bricks/src/fields/RichFields.tsx`）：支持展示与选择「站内页面 → 具体模块」(`page://<pageId>#<blockId>`)，与画布手动拖线双向实时同步。
4. **体检兼容、单测与全量验收**：
   - 升级 `apps/agent-server/src/deploy/preflight.ts`：针对 `page://<pageId>#<blockId>`，目标页面不存在报 `blocker`，页面存在但目标模块被删报 `warning`（降级跳页顶部）。
   - 补齐 `packages/spec/src/__tests__/site.test.ts`（`page://<id>#<blockId>` 解析/构建、同页与跨页模块边提取、`setBlockLinkByFieldPath` 顶层与数组字段更新）、`preflight` 模块级路由测试及锚点几何计算单测。
   - 严格按顺序运行 `pnpm --filter @brick/spec build`、`pnpm --filter @brick/bricks build`、`pnpm typecheck`、`pnpm lint`、`pnpm test`、`pnpm build` 全部退出码 0，并提交本地 Commit（不自动 `git push`）。

---

## 每日执行记录

| 日期 | 状态 | Commit | 摘要 |
| --- | --- | --- | --- |
| 2026-12-01 (Day 1 试跑提前交付) | 已完成 | 本地提交 | 完成 SiteDocument v2.0 与 v1 无损迁移、BrickLink + SiteNavbar + 智能路由选择器、多页无限画布与 RouteFlowEdge、Pages 面板、PreviewPage/runtime Hash 路由；typecheck/lint/60 tests 全绿 |
| 2026-12-02 (Day 2) | 已完成 | 本地提交 | 完成 AI 多页生成管线（build-site + 跨页 patch + BottomAiDock 多页模式与整轮回滚）、多页路由体检与 HTML/Vite ZIP 导出、三态右键菜单、跨页剪贴板与快捷操作、8px 磁吸对齐辅助线、框选多画板与一键整理、⌘K 搜页面飞镜跳转；typecheck/lint(0w)/68 tests 全绿 |
| 2026-12-02 (Day 3 提前收口) | 已完成 | 本地提交 | 完成白色液态玻璃 Design Tokens 全局统一与头部/工具栏/弹窗精修、StudioInspector 四维分组折叠（文案/路由/样式/数据）与 1280px 窄屏避让、AI 流式入场动效（含 prefers-reduced-motion）、统一 Snackbar（保存/跨页粘贴/删页一键撤销）、空白画板三模式启动卡与超时/断网/失效路由/存储告警重试、切页相机零跳变与大文档自适应防抖；typecheck/lint(0w)/71 tests/build 全绿 |
| 2026-12-02 (Day 4 提前收口) | 已完成 | 本地提交 | 完成模块级路由协议（page://&lt;pageId&gt;#&lt;blockId&gt;、同页 #&lt;blockId&gt;、setBlockLinkByFieldPath）、BrickLink 及 6 大积木锚点透传与 C 端/试玩/预览跨页模块平滑滚动、同源 iframe 按钮/模块坐标实时测算（routeAnchors.ts）、精准贝塞尔连线与悬停/选中聚光灯+一键断开/Delete解绑+端点拖拽改连（RouteFlowEdge）、Figma Prototype 风格拖拽拉线浮层（RouteWiringOverlay）与「连线模式」+Snackbar一键撤销、检查器「站内页面→具体模块」选择器与 Preflight 模块级告警；typecheck/lint(0w)/77 tests/build 全绿 |
