# Custom Bricks & Bidirectional MCP Guide

Brickloom allows developers and external AI coding assistants (Cursor, Claude Code, etc.) to author, verify, and hot-publish real **React 19 / TSX** marketing bricks directly into Brickloom Studio.

---

## 1. Connecting the Brick MCP Server

Build all packages from the repository root:

```bash
pnpm build
```

Add the server to your IDE's MCP configuration (replace with your local absolute path):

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

### Exposed MCP Tools

#### Builder Discovery & Page Validation
| Tool | Description |
| :--- | :--- |
| `search_bricks` | Search available bricks by keyword, `category`, or `viewport` (`h5` / `pc`) |
| `get_brick_schemas` | Fetch full JSON Schema and `defaultProps` for selected brick names |
| `get_theme_tokens` | Return the 4 commercial theme presets, `--brick-*` CSS variables, and `art://` tokens |
| `validate_page_document` | Run two-layer validation (Zod structure + marketing semantic guardrails) on a `PageDocument` |

#### Custom Component Authoring & Publishing
| Tool | Description |
| :--- | :--- |
| `get_brick_spec` | Return the full custom brick specification, import whitelist, token rules, and security boundaries |
| `scaffold_brick_component` | Generate compliant starter `schema.ts` and `index.tsx` files for a new brick |
| `validate_brick_component` | Run AST audit + Oxlint + isolated schema extraction + `esbuild`/Tailwind v4 compilation; returns structured diagnostics for self-healing |
| `publish_brick_component` | Publish a validated custom brick with SemVer versioning to the local Brick Server (`http://127.0.0.1:8787` by default) |
| `list_custom_bricks` | List all published custom & external bricks from Brick Server |
| `rollback_custom_brick` | Roll back a code-backed custom brick to a previous SemVer version |
| `delete_custom_brick` | Delete a custom brick by ID or component name |
| `preflight_page_document` | Run the 4-dimension preflight readiness audit on a `PageDocument` |
| `deploy_page_document` | One-click assemble and publish a `PageDocument` to Local Host or Cloud Providers |

### Recommended AI IDE Workflow

1. Call `get_brick_spec` to load all constraints.
2. Call `scaffold_brick_component` to generate starter `schema.ts` and `index.tsx`.
3. Implement your interactive UI and layout.
4. Call `validate_brick_component` and fix any reported diagnostics until `ok: true`.
5. Call `publish_brick_component` — the component immediately appears in Brick Studio, Preview, and Static Deployments.

---

## 2. Custom Brick Source Contract

Every code-backed custom brick consists of two files:

### `schema.ts`
- Pure TypeScript + Zod. **Only `zod` and `@brick/spec` imports are allowed** (no React or DOM imports).
- Must extend `baseBrickPropsSchema` (inherits `visibility`, `buttonBgColor`, `buttonTextColor`, `numberColor`, and `apiBinding`).
- Must export a `BrickCatalogEntry` containing `meta`, `propsSchema`, `defaultProps`, and optional `fieldHints`.

### `index.tsx`
- React 19 functional component exporting a PascalCase named export matching `meta.name` (or `default` export).
- Root element should apply `visibilityClassName(visibility)` and use Tailwind v4 container queries (`@container`, `@2xl:...`) so the brick adapts seamlessly to both H5 (375px) and PC (1280px).
- Recommended helper: `resolveBrickColors({ buttonBgColor, buttonTextColor, numberColor })` for automatic per-block button and metric color overrides.

---

## 3. Allowed Imports (AST Whitelist)

| File | Allowed Specifiers |
| :--- | :--- |
| `schema.ts` | `zod`, `@brick/spec` |
| `index.tsx` | `react`, `react/jsx-runtime`, `lucide-react`, `@base-ui/react` (and subpaths like `@base-ui/react/dialog`), `class-variance-authority`, `tailwind-merge`, `motion/react`, `clsx`, `@brick/spec`, `zod`, `./schema`, `./schema.js`, `./schema.ts` |

`@base-ui/react` and `motion/react` are detected automatically during AST audit and lazily injected into the iframe sandbox only when used.

---

## 4. Theme CSS Variables

Never hardcode brand backgrounds or primary colors; consume Brick theme tokens so Logo auto-theming works out of the box:

- **Brand**: `--brick-primary`, `--brick-primary-hover`, `--brick-on-primary`, `--brick-primary-tint`, `--brick-accent`
- **Surface & Borders**: `--brick-surface`, `--brick-surface-elevated`, `--brick-border`
- **Typography & Radius**: `--brick-text`, `--brick-text-muted`, `--brick-radius`, `--brick-radius-lg`, `--brick-font-display`, `--brick-font-body`

---

## 5. Sandbox Security Boundaries

The AST auditor and CSP sandbox enforce:
- **Zero code injection**: No `eval`, `new Function`, dynamic `import()`, `require`, `dangerouslySetInnerHTML`, `<script>`, `<iframe>`, `innerHTML`, or `javascript:` URLs.
- **Zero host escape**: No `document.cookie`, `window.top`, `window.parent`, `window.opener`, `localStorage`, `sessionStorage`, or `indexedDB`.
- **Zero raw network calls**: No `fetch`, `XMLHttpRequest`, `WebSocket`, `EventSource`, or `navigator.sendBeacon`. Dynamic data and actions are injected by the host runtime via component-level `apiBinding`.
