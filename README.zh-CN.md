<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./docs/assets/logo-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="./docs/assets/logo-light.svg" />
  <img alt="Brickloom" src="./docs/assets/logo-light.svg" width="312" />
</picture>

<br />

**Schema-First AI 多页面可视化营销应用搭建平台 —— 从一句话需求到可上线多页站点，分钟级交付。**

[![Version](https://img.shields.io/badge/Version-0.0.5-0052FF)](./package.json)
[![CI](https://github.com/1397395039/brickloom/actions/workflows/ci.yml/badge.svg)](./.github/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![Node.js](https://img.shields.io/badge/Node.js-%E2%89%A520-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![pnpm](https://img.shields.io/badge/pnpm-%E2%89%A59-F69220?logo=pnpm&logoColor=white)](https://pnpm.io/)
[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-v4-06B6D4?logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![MCP](https://img.shields.io/badge/MCP-Ready-111111)](./docs/custom-bricks-and-mcp.md)

[English](./README.md) · **简体中文**

[快速开始](#快速开始) · [核心亮点](#核心亮点) · [接入 MCP](#接入-mcp-server) · [系统架构](./docs/architecture.md) · [接口与配置文档](./docs/api-reference.md)

</div>

<p align="center">
  <img src="./docs/assets/studio-demo.png" alt="Brickloom Studio 界面预览" width="100%" />
</p>

---

## 为什么做 Brickloom？

纯代码生成的 AI 建站工具虽然出图快，但产物结构脆弱，运营改一句文案、换一张商品图就容易破坏布局；传统拖拽搭建平台虽可控，却很难顺滑地融入 AI 编排与自定义代码组件。

**Brickloom** 采用 **Schema-First 协议优先架构**，把两者结合在一起：
- 每个积木由统一的 **Zod Schema** 驱动，同一套协议同时服务于 AI 结构化生成、可视化画布编辑（`@puckeditor/core`）、发布前校验与静态站点导出。
- 内置组件不够用时，可在 Studio 或 Cursor / Claude Code（通过 MCP）直接开发**真实 React/TSX 自定义积木**——自动完成 AST 安全审计、Oxlint 检查、独立编译与版本号管理，并在严格 CSP 的 `null-origin` iframe 沙箱中安全运行。

---

## 核心亮点

- **无限画布与多页面应用架构（`SiteDocument v2.0`）**：基于 `@xyflow/react` 无限画布打造，采用「单焦点可编辑画板（`PrimaryArtboardNode`）+ N 张 `React.memo` 轻量预览画板（`InactivePageArtboardNode`）」架构，支持 PC / 平板 / H5 预设、左右边缘无级拖拽调宽（`320–1920px`）、PC + H5 实时双画板对照、IndexedDB 全量项目与图片存储 + 50 步站点级跨页撤销/重做（`⌘Z`/`⇧⌘Z`），以及按 `W` 开启的 Figma 式按钮级原型连线与贝塞尔路由箭头（`page://<pageId>#<blockId>` / `page://__back__` / `#anchor`）。
- **高频画布交互、中英双语与社区市场**：白色液态玻璃底部 AI 指挥栏（`BottomAiDock`）、工作台中英文一键切换（`中 / EN`）、内置**社区积木与多页模板市场**（支持一键安装组件、套用多页模板与团队内分享发布）、三态右键菜单、跨页积木剪贴板（`⌘C`/`⌘V`/`⌘D`）、`⌥ + 拖拽` 克隆整页、多画板框选拖拽、8px 磁吸对齐线、一键整理与 `⌘K` 全局命令面板。
- **AI 多页面应用生成与跨页自主编排**：新增「多页应用」两阶段流式生成管线，一键规划 3~4 页互联站点、共享 `BrandThemeTokens`、自动注入 `SiteNavbar` 并绑定 `page://<pageId>` 路由（无 API Key 时自动降级为 3 页可交互演示站点）；同时保留三步引导建站、跨页多步 Tool-Calling 智能体（新增子页 `add_site_subpage`、跨页改按钮跳转 `update_site_link_target`、全站换肤 `update_site_theme`、批量改色、定制组件与 API 绑定）与整轮一键回滚。支持 **DeepSeek** 与任意 **OpenAI 兼容网关**。
- **OKLCH 品牌安全换肤**：上传品牌 Logo 自动提取主种子色，基于 OKLCH 色彩空间派生满足 **WCAG AA（≥ 4.5:1）** 对比度的全套 `--brick-*` 变量；内置 4 套商业预设风格（旗舰快闪风、高定画廊风、精密黑金风、东方茶室风），支持单块按钮与数字颜色独立覆写。
- **真实源码自定义积木与安全沙箱**：`@brick/compiler` 提供多阶段自动化编译门禁（TS AST 白名单与零注入审计 → TypeScript 语义检查 → Oxlint 门禁 → 隔离进程 Schema 提取 → `esbuild` + Tailwind v4 增量打包与 SHA-256 校验），支持 SemVer 多版本回滚与独立 iframe 沙箱渲染。
- **零内置第三方 React 组件库动态扩展**：支持在 Studio 运行期动态安装任意开源或私有 npm 组件库（如 `antd`、`antd-mobile`、`@arco-design/web-react`、`@douyinfe/semi-ui-19` 等），自动反射 `.d.ts` 生成属性面板与 `<Slot />` 嵌套插槽挂载至左侧组件栏，并同步开放源码工坊直接 `import`。
- **多规范动态 API 数据与规则引擎**：支持页面级与组件级 `apiBinding` 数据绑定，内置 **`auto` 智能自动识别**及 8 种主流协议适配（**企业通用 `code/msg/data`**、**Google JSON Style Guide / AIP-193**、**原生 REST / RFC 9457**、**JSend**、**JSON:API**、**GraphQL** 与**私有异构路径自定义映射**），支持声明式 `onDataLoad` / `onClick` / `onSubmit` 交互规则、CORS 安全代理及断网兜底快照。
- **5 维度上线前体检、Clean Path SPA 发布与全链路脱敏导出**：发布前自动执行 **Schema 契约**、**多页路由拓扑**（死链与重复 slug 阻断、孤儿页与失效 `#blockId` 告警，支持弹窗一键「定位修复」）、**素材外链**、**API 协议**与 **H5/WCAG 对比度** 5 维度 Preflight 体检，一键发布至**本地静态托管**（支持 Hash 与 Clean Path SPA 服务端 Rewrite、短链 `/s/:code`、局域网扫码二维码与原子回滚）、**Cloudflare Pages**、**Vercel**、**Netlify** 或 **OSS / CDN**，并支持统一密钥脱敏的离线单文件 HTML / React 19 + Vite 源码 ZIP 导出。
- **双向 Brick MCP Server（v2.0）**：接入 Cursor / Claude Code 后，既可检索物料、校验单页与多页站点（`validate_site_document`）、执行 5 维度体检发布，也可按规范生成组件脚手架、跑通编译审计并一键热发布至 Brick Studio。

---

## 快速开始

### 环境要求

- **Node.js** `>= 20`
- **pnpm** `>= 9`

### 1. 安装依赖与配置环境

```bash
git clone https://github.com/1397395039/brickloom.git
cd brickloom

pnpm install
cp apps/agent-server/.env.example apps/agent-server/.env
```

打开 `apps/agent-server/.env`，填入 `DEEPSEEK_API_KEY`（或 `OPENAI_API_KEY`）。

> **暂未配置 API Key？** 跳过此步也可直接启动体验——未配置模型 Key 时会自动降级为内置营销模板演示，完整支持可视化搭建、OKLCH 换肤、Mock API 联动、自定义源码组件编译沙箱与本地静态托管发布。

### 2. 启动开发环境

```bash
pnpm dev
```

启动后可访问：
- **Brick Studio 工作台**：`http://localhost:5173`
- **纯净页面预览**：`http://localhost:5173/#/preview`
- **Agent 与静态托管服务**：`http://localhost:8787`（健康检查：`/api/health`）

### 3. 或使用 Docker 一键自托管

```bash
cp apps/agent-server/.env.example apps/agent-server/.env
docker compose up -d --build
```

启动后直接访问 `http://localhost:5173`（或 `http://localhost:8787`）—— Studio 工作台、Agent API、动态扩展组件池与静态站点托管均集成在单容器内，并通过 `brickloom_data` 数据卷持久化保存。

---

## 内置营销积木（11 + 1）

| 组件名 | 分类 | 核心用途 |
| :--- | :--- | :--- |
| `SiteNavbar` | `navigation` | 多页面应用顶部吸顶导航栏，含品牌 Logo、站内跨页路由链接（`page://`）、主 CTA 与 H5 折叠菜单（每页最多 1 个） |
| `HeroPromo` | `hero` | 大促主视觉首屏，含品牌 Logo、主副标题、双转化按钮与视觉主图（每页最多 1 个） |
| `CountdownBar` | `promotion` | 实时跳秒倒计时横幅，营造秒杀与早鸟截止紧迫感 |
| `CouponStrip` | `promotion` | 票券形态领券栏，支持点击一键领取并复制优惠码 |
| `ProductShowcase` | `commerce` | 爆款商品橱窗，支持角标、划线原价、活动价与直达下单，自适应 H5/PC |
| `FeatureBento` | `info` | 非对称现代 Bento 网格，突出核心差异化卖点与数据背书 |
| `MarqueeReviews` | `social-proof` | 买家口碑跑马灯，循环滚动、悬浮暂停，强化转化信任 |
| `PricingTiers` | `commerce` | 多档位套餐/会员/礼盒权益对比卡，支持高亮推荐方案 |
| `LeadForm` | `conversion` | 基于 Shadcn Blocks + Base UI Form/Dialog 的留资预约表单，内置手机号校验与 Webhook 线索推送 |
| `FaqAccordion` | `info` | 基于 Shadcn Blocks + Base UI Accordion 的活动规则与常见问题折叠区 |
| `StickyBottomCta` | `conversion` | 移动端高转化吸底栏，含活动价、抢购按钮与 Base UI 微信客服弹窗（固定置于页尾） |
| `SectionSplit` | `layout` | 支持 Puck Slots 拖拽嵌套的双栏容器，PC 并排、H5 自动堆叠 |

---

## 接入 MCP Server

先在根目录执行全量构建：

```bash
pnpm build
```

在 Cursor 或 Claude Code 的 MCP 配置中加入：

```json
{
  "mcpServers": {
    "brick": {
      "command": "node",
      "args": ["/absolute/path/to/brickloom/packages/mcp-server/dist/bin.js"]
    }
  }
}
```

**内置 14 个双向 MCP Tools：**
- **物料发现与校验**：`search_bricks`、`get_brick_schemas`、`get_theme_tokens`、`validate_page_document`、`validate_site_document`
- **自定义组件开发与生命周期**：`get_brick_spec`、`scaffold_brick_component`、`validate_brick_component`、`publish_brick_component`、`list_custom_bricks`、`rollback_custom_brick`、`delete_custom_brick`
- **上线前体检与一键发布**：`preflight_page_document`、`deploy_page_document`（均同时支持 `site` 与 `document`）

完整规范与开发闭环详见 [自定义积木与 MCP 开发指南](./docs/custom-bricks-and-mcp.md)。

---

## Monorepo 结构

| 目录 | 包名 | 职责说明 |
| :--- | :--- | :--- |
| `packages/spec` | `@brick/spec` | 核心协议层：`SiteDocument v2.0` 与 `PageDocument`、`<BrickLink>` 路由解析与边提取、OKLCH/WCAG 换肤引擎、Puck 适配器、校验器、API 与发布协议 |
| `packages/compiler` | `@brick/compiler` | 自定义源码组件 4 阶段编译与安全门禁：AST 审计、Oxlint、隔离 `vm` 提取、`esbuild` + Tailwind v4 |
| `packages/bricks` | `@brick/bricks` | 11+1 响应式积木（含 `SiteNavbar` 与 `<BrickLink>` 导航运行时）、内置摄影底图映射、智能路由选择器、声明式与沙箱 iframe 渲染宿主、运行时数据注入 |
| `packages/mcp-server` | `@brick/mcp-server` | 双向 stdio MCP Server（`brick-mcp`），供外部 AI IDE 接入 |
| `apps/agent-server` | `@brick/agent-server` | Hono + Vercel AI SDK 服务端：模型网关、单页与多页 SSE 编排器、跨页修改 Agent、自定义组件仓库、API 代理、5 维度体检与静态托管 |
| `apps/studio` | `@brick/studio` | 无限画布 Brick Studio（`@xyflow/react`）、多页画板与路由连线、液态玻璃 AI 指挥栏、组件工坊、多页 HTML/Vite 导出器及 C 端 Hash 路由独立运行时壳 |

---

## 进阶文档

- [系统架构与编译发布流水线](./docs/architecture.md) — 架构图、OKLCH 换肤原理、4 阶段沙箱编译、Preflight 体检与静态站点装配
- [自定义积木与 MCP 开发指南](./docs/custom-bricks-and-mcp.md) — 依赖白名单、CSS Token 约定、零裸 `fetch` 沙箱边界与 MCP 热发布闭环
- [服务端接口与环境配置参考](./docs/api-reference.md) — 全部 HTTP / SSE 路由清单、云端发布环境变量与 Studio 快捷键

---

## 常用开发命令

```bash
pnpm dev          # 并行启动 agent-server (:8787) 与 studio (:5173)
pnpm lint         # 运行 Oxlint 静态与安全规则检查
pnpm lint:fix     # 自动修复 Oxlint 问题
pnpm typecheck    # 全仓库 6 个工作区 TypeScript 类型检查
pnpm test         # 运行 Vitest 单元测试与集成测试
pnpm build        # 全量构建（含独立 C 端 dist-runtime 运行时壳）
pnpm mcp          # 启动构建后的 Brick MCP Server（stdio）
```

---

## 路线图（Roadmap）

- [x] Schema-First 可视化搭建工作台（`@brick/spec` + `@puckeditor/core`）与 11+1 营销积木（含 `SiteNavbar` 与 `<BrickLink>`）
- [x] `@xyflow/react` 无限画布与多页面 `SiteDocument v2.0`：路由连线、三态右键菜单、跨页剪贴板、对齐磁吸与一键整理
- [x] 三步引导建站、两阶段 AI 多页应用生成管线与跨页 Tool-Calling Agent（DeepSeek / OpenAI 兼容网关）
- [x] Logo 自动取色 OKLCH 安全换肤引擎与 4 套商业预设
- [x] 自定义 React/TSX 积木 4 阶段编译审计、SemVer 版本回滚与 CSP iframe 沙箱
- [x] 多规范动态 API 数据绑定（`auto` / 企业规范 / Google JSON / REST / JSend / JSON:API / GraphQL / 自定义）、交互规则引擎与安全代理
- [x] 5 维度 Preflight 体检（含多页死链/重复 slug/孤儿页检查）、5 种发布渠道（本地托管 / Cloudflare Pages / Vercel / Netlify / OSS）与多页 Hash 路由 HTML/Vite ZIP 导出
- [x] 面向 Cursor / Claude Code 的双向 MCP Server
- [x] 零内置第三方 React 组件库动态接入（隔离 `npm-pool` + `.d.ts` 自动反射 + 插槽嵌套挂载）
- [x] Docker / `docker-compose` 一键自托管部署方案
- [x] Studio 工作台界面国际化（中英文切换）
- [x] 社区积木与多页活动模板市场
- [x] 可插拔多租户存储适配器（原子 JSON / Node 原生 `node:sqlite` / PostgreSQL）
- [x] 画板左右边缘无级调宽（`320–1920px`）、IndexedDB 全量持久化、50 步站点级撤销重做与 Clean Path SPA 托管重写

---

## 参与贡献

欢迎提交 Issue、建议或 Pull Request！本仓库采用**严格 Gitflow 分支规范**与 **Conventional Commits** 提交规范（本地 `.githooks/` 与 CI 双端强校验），完整说明请查看 [CONTRIBUTING.md](./CONTRIBUTING.md)。

1. 基于最新 `develop` 切出规范分支（`git checkout develop && git checkout -b feature/my-feature` 或 `bugfix/my-fix`）
2. 按 Conventional Commits 格式提交代码改动（如 `feat(studio): ...`、`fix(spec): ...`）并补充单元测试
3. 本地运行质量门禁确认全部通过：
   ```bash
   pnpm lint && pnpm typecheck && pnpm test
   ```
4. 提交 Pull Request 至 **`develop`** 分支（正式发版走 `release/<X.Y.Z>` → `main`，线上热修走 `hotfix/*` → `main` 与 `develop`）

---

## 致谢

本项目得益于以下优秀开源项目的生态支持：[Puck](https://github.com/measuredco/puck)、[React Flow](https://reactflow.dev/)、[Vercel AI SDK](https://github.com/vercel/ai)、[Hono](https://github.com/honojs/hono)、[Base UI](https://base-ui.com/)、[shadcn/ui](https://ui.shadcn.com/)、[Tailwind CSS](https://github.com/tailwindlabs/tailwindcss)、[Motion](https://github.com/motiondivision/motion)、[Oxlint](https://github.com/oxc-project/oxc) 以及 [Model Context Protocol](https://modelcontextprotocol.io/)。

---

## 开源协议

本项目基于 [MIT License](./LICENSE) 开源。
