<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./docs/assets/logo-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="./docs/assets/logo-light.svg" />
  <img alt="Brickloom" src="./docs/assets/logo-light.svg" width="312" />
</picture>

<br />

**Schema-First AI & Visual Multi-Page Marketing App Builder — from prompt to production in minutes.**

[![Version](https://img.shields.io/badge/Version-0.0.6-0052FF)](./package.json)
[![CI](https://github.com/1397395039/brickloom/actions/workflows/ci.yml/badge.svg)](./.github/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![Node.js](https://img.shields.io/badge/Node.js-%E2%89%A520-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![pnpm](https://img.shields.io/badge/pnpm-%E2%89%A59-F69220?logo=pnpm&logoColor=white)](https://pnpm.io/)
[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-v4-06B6D4?logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![MCP](https://img.shields.io/badge/MCP-Ready-111111)](./docs/custom-bricks-and-mcp.md)

**English** · [简体中文](./README.zh-CN.md)

[Quick Start](#quick-start) · [Highlights](#key-highlights) · [MCP Server](#mcp-server) · [Architecture](./docs/architecture.md) · [API Docs](./docs/api-reference.md)

</div>

<p align="center">
  <img src="./docs/assets/studio-demo.png" alt="Brickloom Studio Preview" width="100%" />
</p>

---

## Why Brickloom?

Raw AI page generators produce fragile, hard-to-maintain JSX that breaks the moment marketers want to tweak a headline or swap a product photo. Traditional drag-and-drop builders give you control, but feel slow and rigid.

**Brickloom** bridges the gap with a **Schema-First architecture**:
- Every building block is backed by a strict **Zod schema** that powers AI generation, visual editing (`@puckeditor/core`), runtime validation, and static export from a single source of truth.
- Need a bespoke widget beyond the built-in blocks? Author real **React/TSX custom bricks** (in Studio or directly from Cursor/Claude Code via MCP) — compiled, security-audited, versioned, and rendered inside an isolated `null-origin` iframe sandbox.

---

## Key Highlights

- **Infinite Canvas & Multi-Page App Architecture (`SiteDocument v2.0`)** — Powered by `@xyflow/react` infinite canvas with a single focused editable artboard (`PrimaryArtboardNode`) + N lightweight `React.memo` sibling page artboards (`InactivePageArtboardNode`), PC / Tablet / H5 presets, stepless left/right edge artboard resizing (`320–1920px`), live PC + H5 dual-artboard comparison, IndexedDB full-site persistence + 50-step site-level Undo/Redo (`⌘Z`/`⇧⌘Z`), and Figma-style prototype drag wiring (`W`) with Bézier routing arrows (`RouteFlowEdge`) derived from `<BrickLink>` (`page://<pageId>#<blockId>` / `page://__back__` / `#anchor` / external URLs).
- **High-Frequency Canvas Interactions & Bilingual Studio** — White liquid-glass bottom AI dock (`BottomAiDock`), English / Chinese UI switcher (`中 / EN`), built-in **Community Brick & Multi-Page Template Marketplace**, 3-state right-click context menu, cross-page block clipboard (`⌘C` / `⌘V` / `⌘D`), `Alt + Drag` page cloning, double-click inline rename & artboard lock, `Shift + Click` / marquee multi-artboard drag, 8px magnetic alignment guides, one-click horizontal / grid tidy layout, and `⌘K` spotlight search.
- **AI Multi-Page Generation & Cross-Page Orchestration** — Two-stage SSE multi-page planner (`Multi-Page App` mode) that architects 3–4 interconnected pages with shared `BrandThemeTokens`, auto-injected `SiteNavbar`, and `page://<pageId>` CTA routes (plus offline 3-page demo fallback without an API key), alongside a 3-step guided wizard, multi-step tool-calling agent (supporting `add_site_subpage`, `update_site_link_target`, `update_site_theme`, recoloring, reordering, custom brick authoring, and API binding), and 1-click full-site rollback. Supports **DeepSeek** and any **OpenAI-compatible** gateway.
- **OKLCH Brand Auto-Theming** — Upload a brand logo to extract its seed color and derive a **WCAG AA (≥ 4.5:1)** CSS token palette across 4 commercial presets (`promo-vitality`, `minimal-editorial`, `tech-noir`, `fresh-craft`), plus per-block button and metric color overrides.
- **Sandboxed Custom React/TSX Bricks** — Multi-stage compiler gate (`@brick/compiler`): TypeScript AST import & security audit → semantic TypeScript check → Oxlint → isolated child-process schema extraction → `esbuild` + Tailwind CSS v4 bundling with SHA-256 integrity hashing, SemVer rollback, and strict CSP iframe execution.
- **Zero-Preset External React UI Library Extension** — Dynamically install any public or private npm React library (`antd`, `antd-mobile`, `@arco-design/web-react`, `@douyinfe/semi-ui-19`, etc.) at runtime, auto-introspect `.d.ts` props & `<Slot />` dropzones onto the left sidebar, and unlock direct `import` in the Code Workbench.
- **Multi-Protocol Dynamic API & Rules Engine** — Page-level and per-block API binding with **`auto` detection** across **Enterprise `code/msg/data`**, **Google JSON Style Guide / AIP-193**, **Plain REST / RFC 9457**, **JSend**, **JSON:API**, **GraphQL**, and **Custom Path Adapters**, complete with declarative `onDataLoad` / `onClick` / `onSubmit` rules, CORS proxy, and offline `fallbackResponse` snapshots.
- **5-Dimension Preflight Audit, Clean Path SPA Deploy & Sanitized Export** — Automated preflight checks across **Schema**, **Multi-Page Routing** (dead `page://` links & duplicate slugs as blockers, orphan pages & missing `#blockId` targets as warnings, with one-click locate-and-fix), **Assets**, **API**, and **H5/WCAG** before publishing to **Built-in Local Static Hosting** (Hash or Clean Path SPA rewrite, instant URL, short link `/s/:code`, LAN QR code, atomic rollback), **Cloudflare Pages**, **Vercel**, **Netlify**, or **OSS/CDN** — or exporting credential-sanitized multi-page standalone HTML / React 19 + Vite ZIP projects.
- **Bidirectional MCP Server (v2.0)** — Let Cursor or Claude Code discover bricks, validate single-page or multi-page `SiteDocument v2.0` sites (`validate_site_document`), run 5-dim preflight & deployment, scaffold & compile custom components, and hot-publish them into Brick Studio.

---

## Quick Start

### Prerequisites

- **Node.js** `>= 20`
- **pnpm** `>= 9`

### 1. Install & Configure

```bash
git clone https://github.com/1397395039/brickloom.git
cd brickloom

pnpm install
cp apps/agent-server/.env.example apps/agent-server/.env
```

Open `apps/agent-server/.env` and set your `DEEPSEEK_API_KEY` (or `OPENAI_API_KEY`).

> **No API key yet?** You can skip this step and launch immediately — Brickloom automatically falls back to built-in marketing templates so you can still explore the visual editor, OKLCH theming, mock Google APIs, custom brick sandbox, and local static deployment.

### 2. Run Locally

```bash
pnpm dev
```

This starts both services concurrently:
- **Brick Studio**: `http://localhost:5173`
- **Clean Preview**: `http://localhost:5173/#/preview`
- **Agent & Static Host Server**: `http://localhost:8787` (health check at `/api/health`)

### 3. Or Run with Docker (One Command)

```bash
cp apps/agent-server/.env.example apps/agent-server/.env
docker compose up -d --build
```

Open `http://localhost:5173` (or `http://localhost:8787`) — Brick Studio, Agent API, dynamic npm UI pool, and local static hosting all run inside a single container backed by a persistent `brickloom_data` volume.

---

## Built-in Bricks (11 + 1)

| Brick | Category | Purpose |
| :--- | :--- | :--- |
| `SiteNavbar` | `navigation` | Sticky multi-page header with brand logo, inter-page route links (`page://`), primary CTA, and H5 collapsible drawer (max 1/page) |
| `HeroPromo` | `hero` | Above-the-fold campaign hero with brand logo, dual CTAs, and product visual (max 1/page) |
| `CountdownBar` | `promotion` | Live ticking countdown banner for flash sales and early-bird deadlines |
| `CouponStrip` | `promotion` | Interactive voucher cards with one-click claim and code copy |
| `ProductShowcase` | `commerce` | Responsive product grid with badges, strike-through pricing, and buy links |
| `FeatureBento` | `info` | Asymmetric modern Bento grid highlighting product differentiators |
| `MarqueeReviews` | `social-proof` | Infinite-scrolling customer review marquee with pause-on-hover |
| `PricingTiers` | `commerce` | Multi-tier plan/bundle comparison cards with highlighted recommendation |
| `LeadForm` | `conversion` | Shadcn Blocks + Base UI Form & Dialog with phone validation and webhook forwarding (Feishu/WeCom/HTTP) |
| `FaqAccordion` | `info` | Collapsible rules & FAQ accordion powered by Shadcn Blocks + Base UI Accordion |
| `StickyBottomCta` | `conversion` | Mobile-first sticky conversion bar with pricing, CTA, and Base UI WeChat dialog (pinned last) |
| `SectionSplit` | `layout` | Two-column responsive container with Puck Slots drag-and-drop nesting |

---

## MCP Server

Build the monorepo first:

```bash
pnpm build
```

Then register `@brick/mcp-server` in your Cursor or Claude Code MCP configuration:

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

**Available MCP Tools (14 total):**
- **Discovery & Validation**: `search_bricks`, `get_brick_schemas`, `get_theme_tokens`, `validate_page_document`, `validate_site_document`
- **Custom Brick Authoring & Lifecycle**: `get_brick_spec`, `scaffold_brick_component`, `validate_brick_component`, `publish_brick_component`, `list_custom_bricks`, `rollback_custom_brick`, `delete_custom_brick`
- **Preflight & Deployment**: `preflight_page_document`, `deploy_page_document` (both accept `site` or `document`)

See the [Custom Bricks & MCP Guide](./docs/custom-bricks-and-mcp.md) for the full authoring contract and security rules.

---

## Monorepo Structure

| Workspace | Package | Responsibility |
| :--- | :--- | :--- |
| `packages/spec` | `@brick/spec` | Core protocol: `SiteDocument v2.0` & `PageDocument` schemas, `<BrickLink>` route parser/extractor, OKLCH/WCAG theme engine, Puck adapter, validators, API & deploy specs |
| `packages/compiler` | `@brick/compiler` | 4-stage custom brick pipeline: AST audit, Oxlint gate, isolated `vm` schema extraction, `esbuild` + Tailwind v4 |
| `packages/bricks` | `@brick/bricks` | 11+1 responsive bricks (incl. `SiteNavbar` & `<BrickLink>` navigation runtime), built-in art visual resolver, smart route picker, declarative & sandboxed iframe renderers, runtime data provider |
| `packages/mcp-server` | `@brick/mcp-server` | Bidirectional stdio MCP server (`brick-mcp`) for external AI IDEs |
| `apps/agent-server` | `@brick/agent-server` | Hono + Vercel AI SDK backend: LLM gateway, single-page & multi-page SSE orchestrators, cross-page patcher, custom brick registry, API proxy, 5-dimension preflight & deploy host |
| `apps/studio` | `@brick/studio` | Infinite-canvas Brick Studio (`@xyflow/react`), multi-page artboards & route edges, liquid-glass AI dock, custom brick workbench, multi-page HTML/Vite exporters, and standalone Hash-routed C-end runtime shell |

---

## Documentation

- [Architecture & Compiler Pipeline](./docs/architecture.md) — System diagram, OKLCH theming, 4-stage sandbox compilation, preflight checks & static site assembly
- [Custom Bricks & MCP Guide](./docs/custom-bricks-and-mcp.md) — Dependency whitelist, CSS token contract, zero-fetch sandbox rules, and MCP workflow
- [Server API & Configuration Reference](./docs/api-reference.md) — All HTTP/SSE endpoints, environment variables (LLM & cloud deploy providers), and Studio keyboard shortcuts

---

## Development Scripts

```bash
pnpm dev          # Start agent-server (:8787) and studio (:5173) together
pnpm lint         # Run Oxlint static & security rules across all workspaces
pnpm lint:fix     # Auto-fix Oxlint issues
pnpm typecheck    # TypeScript type-checking across all 6 workspaces
pnpm test         # Run Vitest unit & integration test suites
pnpm build        # Full production build (including standalone dist-runtime shell)
pnpm mcp          # Start the built Brick MCP Server over stdio
```

---

## Roadmap

- [x] Schema-First visual editor (`@brick/spec` + `@puckeditor/core`) & 11+1 responsive bricks (`SiteNavbar` + `<BrickLink>`)
- [x] Infinite canvas workspace (`@xyflow/react`) with multi-page `SiteDocument v2.0`, Bézier route edges, alignment guides, 3-state context menu & cross-page clipboard
- [x] Guided 3-step AI builder, two-phase AI multi-page site pipeline & cross-page autonomous tool-calling agent (DeepSeek / OpenAI-compatible)
- [x] OKLCH WCAG-safe logo auto-theming & 4 commercial presets
- [x] 4-stage custom React/TSX brick compiler, SemVer versioning & CSP iframe sandbox
- [x] Multi-protocol dynamic API data binding (`auto` / Enterprise / Google JSON / REST / JSend / JSON:API / GraphQL / Custom), interaction rules & CORS proxy
- [x] 5-dimension preflight audit (incl. multi-page routing audit), 5 deployment providers (Local / Cloudflare Pages / Vercel / Netlify / OSS) & multi-page Hash-routed HTML/Vite ZIP export
- [x] Bidirectional MCP Server for Cursor & Claude Code
- [x] Dynamic third-party React UI library extension (`npm-pool` + `.d.ts` reflection + Puck `<Slot />` nesting)
- [x] Docker & `docker-compose` one-command self-hosting setup
- [x] Studio UI internationalization (English / Chinese switcher)
- [x] Community brick & multi-page campaign template marketplace
- [x] Pluggable multi-tenant storage adapters (Atomic JSON / Node `node:sqlite` / PostgreSQL)
- [x] Stepless artboard resizing (`320–1920px`), IndexedDB full-site persistence, 50-step site Undo/Redo & Clean Path SPA hosting rewrite

---

## Contributing

Contributions are welcome! This repository follows **strict Gitflow** and **Conventional Commits** enforced by both local `.githooks/` and GitHub Actions CI. See [CONTRIBUTING.md](./CONTRIBUTING.md) for the complete guide.

1. Sync `develop` and branch from it (`git checkout develop && git checkout -b feature/my-feature` or `bugfix/my-fix`)
2. Make your changes with Conventional Commits (`feat(studio): ...`, `fix(spec): ...`) and add tests where appropriate
3. Verify quality gates pass locally:
   ```bash
   pnpm lint && pnpm typecheck && pnpm test
   ```
4. Open a Pull Request targeting **`develop`** (releases merge via `release/<X.Y.Z>` → `main`, emergency fixes via `hotfix/*` → `main` & `develop`)

---

## Acknowledgements

Brickloom builds upon great open-source projects including [Puck](https://github.com/measuredco/puck), [React Flow](https://reactflow.dev/), [Vercel AI SDK](https://github.com/vercel/ai), [Hono](https://github.com/honojs/hono), [Base UI](https://base-ui.com/), [shadcn/ui](https://ui.shadcn.com/), [Tailwind CSS](https://github.com/tailwindlabs/tailwindcss), [Motion](https://github.com/motiondivision/motion), [Oxlint](https://github.com/oxc-project/oxc), and the [Model Context Protocol](https://modelcontextprotocol.io/).

---

## License

Released under the [MIT License](./LICENSE).
