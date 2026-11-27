# System Architecture & Pipelines

This document describes the internal architecture of **Brickloom**, including the monorepo dependency graph, OKLCH theming engine, 4-stage custom component sandbox compiler, and static site preflight & publishing pipeline.

---

## 1. High-Level Architecture

```mermaid
flowchart LR
  subgraph Client["Frontend & Runtime"]
    Studio["apps/studio<br/>Brick Studio Editor (:5173)"]
    Runtime["apps/studio (dist-runtime)<br/>Standalone C-end Runtime Shell"]
  end

  subgraph Server["Agent & Hosting Backend"]
    Agent["apps/agent-server<br/>Hono API / SSE Agent / Static Host (:8787)"]
  end

  subgraph Core["Shared Core Packages"]
    Spec["packages/spec<br/>Brick Protocol / OKLCH / Validators / API Spec"]
    Bricks["packages/bricks<br/>10+1 Bricks / Sandbox Host / Runtime Provider"]
    Compiler["packages/compiler<br/>AST Audit / Oxlint / VM / esbuild + TW4"]
  end

  subgraph External["External Ecosystem"]
    IDE["Cursor / Claude Code"]
    MCP["packages/mcp-server<br/>Bidirectional MCP Server"]
    LLM["DeepSeek / OpenAI-Compatible"]
    Cloud["Local Host / Cloudflare Pages<br/>Vercel / Netlify / OSS"]
  end

  Studio --> Spec
  Studio --> Bricks
  Studio <-->|"HTTP / SSE"| Agent
  Agent --> Spec
  Agent --> Bricks
  Agent --> Compiler
  Agent --> LLM
  Agent --> Runtime
  Agent --> Cloud
  IDE <-->|"MCP stdio"| MCP
  MCP --> Spec
  MCP --> Bricks
  MCP --> Compiler
  MCP -.->|"publish_brick_component"| Agent
```

---

## 2. Schema-First Protocol (`@brick/spec`)

- **Single Source of Truth**: Each brick declares a pure TypeScript/Zod `BrickCatalogEntry` (`meta`, `propsSchema`, `defaultProps`, optional `fieldHints`) with zero React/DOM dependencies so `@brick/bricks/catalog` can be imported directly in Node.js (`agent-server` and `mcp-server`).
- **Thin Puck Adapter**: `puck-adapter.ts` converts Zod schemas to `@puckeditor/core` field definitions and maps bi-directionally between `PageDocument` and Puck editor state.
- **Two-Layer Validation**:
  - **Layer 1 (Schema)**: Validates every block's props against its catalog Zod schema and strips hallucinated external image URLs (replacing them with uploaded `asset://` items or built-in `art://` tokens).
  - **Layer 2 (Semantic Guardrails)**: Enforces marketing UX constraints such as `maxPerPage` (e.g. max 1 `HeroPromo`), `mustBeLast` (`StickyBottomCta`), headline length warnings for 375px viewports, and conversion block presence checks.

---

## 3. OKLCH Brand Auto-Theming

When a user uploads a logo or chooses a seed hex color:
1. Studio extracts the dominant brand seed color client-side (`colorExtractor.ts`).
2. `generateSafeThemeFromSeed` in `packages/spec/src/theme.ts` converts colors in **OKLCH** space and pairs them with one of 4 architectural commercial presets:
   - `promo-vitality` — Pure gallery white + high-contrast Klein blue
   - `minimal-editorial` — Cool plaster white + restrained ink serif
   - `tech-noir` — Matte obsidian dark + precision hairline borders
   - `fresh-craft` — Celadon mist + deep pine green
3. Foreground/background contrast is verified against **WCAG AA (≥ 4.5:1)** and exported as `--brick-*` CSS variables.

---

## 4. Four-Stage Custom Brick Compiler (`@brick/compiler`)

Real React/TSX custom bricks (`schema.ts` + `index.tsx`) pass through `compileBrickComponent` before preview or persistence:

1. **TypeScript AST Audit (`ast-audit.ts`)**:
   - Enforces a strict import whitelist (`react`, `lucide-react`, `@base-ui/react` & subpaths, `class-variance-authority`, `tailwind-merge`, `motion/react`, `clsx`, `@brick/spec`, `zod`, `./schema`).
   - Rejects dangerous APIs (`eval`, `Function`, `fetch`, `XMLHttpRequest`, `WebSocket`, `document.cookie`, `window.top/parent`, `localStorage`, `innerHTML`, etc.).
   - Verifies Brick contract adherence (`baseBrickPropsSchema`, exported component name matching `meta.name`).
2. **Oxlint Gate (`oxlint-runner.ts`)**:
   - Runs workspace `.oxlintrc.json` rules including React Hooks checks with 0-error enforcement.
3. **Isolated Schema Extraction (`schema-extractor.ts`)**:
   - Evaluates `schema.ts` in an isolated Node `vm` context (only after AST security checks pass) to extract `BrickMeta`, JSON Schema, `defaultProps`, and `fieldHints`.
4. **Bundle & CSS Build (`bundle-builder.ts` + `css-compiler.ts`)**:
   - Bundles the component into a self-contained sandbox `bundle.mjs` via `esbuild`.
   - Compiles incremental Tailwind CSS v4 styles via `@tailwindcss/node`.
   - Computes a SHA-256 integrity hash across source and bundle artifacts.

At runtime, `SandboxBrickHost` loads the pre-built sandbox vendor chunks (`core.js`, plus optional `base-ui.js` / `motion.js`) and mounts the component inside a `null-origin` iframe with a strict Content Security Policy.

---

## 5. Preflight Audit & Static Site Publishing

Before publishing any page via `/api/deploy/publish`:

1. **Preflight Audit (`apps/agent-server/src/deploy/preflight.ts`)** evaluates 4 dimensions and computes a readiness score (blocking deployment if any `blocker` exists):
   - **Schema & Code Bricks**: Validates `PageDocument` and confirms version-locked code brick bundles exist on disk.
   - **Assets & Links**: Checks `art://` tokens, inline image sizes, and probes external image/action URLs for reachability.
   - **Google API Connectivity**: Validates configured page-level and component-level Google JSON Style Guide endpoints and bound field paths.
   - **H5 & WCAG Contrast**: Audits theme and per-block button contrast ratios plus mobile visibility (`h5-only` / `all`).
2. **Static Site Assembler (`apps/agent-server/src/deploy/assembler.ts`)**:
   - Ensures the standalone C-end runtime shell (`apps/studio/dist-runtime`) is built.
   - Externalizes inline `data:image/*` Base64 uploads into content-hashed files under `assets/media/`.
   - Copies campaign photography assets under `assets/campaigns/` and rewrites `art://` paths cleanly.
   - Packages version-locked custom code brick artifacts (`bundle.mjs` + `style.css`) and required sandbox vendor chunks (`assets/sandbox/`).
   - Injects flash-free SSR `--brick-*` CSS variables and `window.__BRICK_BOOT__` into `index.html`, and archives `page.schema.json` for rollback/restore.
3. **Deploy Providers (`apps/agent-server/src/deploy/providers.ts`)**:
   - Built-in **Local Static Host** (`/p/:slug/`, `/p/:slug/v/:versionId/`, `/s/:shortCode`, LAN QR URL, atomic rollback)
   - **Cloudflare Pages** (Direct Upload API)
   - **Vercel Static** (Deployments v13 API)
   - **Netlify Drop** (File Digest API)
   - **Aliyun OSS / S3-Compatible Object Storage**
