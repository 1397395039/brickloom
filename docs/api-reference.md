# Server API, Configuration & Shortcuts Reference

Default backend address: `http://localhost:8787`.  
During local development, Vite (`apps/studio/vite.config.ts`) proxies `/api`, `/p/`, and `/s/` to `BRICK_SERVER_URL` (defaults to `http://localhost:8787`).

---

## 1. Environment Variables

Template file: [apps/agent-server/.env.example](../apps/agent-server/.env.example)

### LLM Gateway
| Variable | Default | Description |
| :--- | :--- | :--- |
| `DEEPSEEK_API_KEY` | — | DeepSeek API key (used first when configured) |
| `DEEPSEEK_BASE_URL` | `https://api.deepseek.com/v1` | DeepSeek API base URL |
| `DEEPSEEK_MODEL` | `deepseek-chat` | Default DeepSeek model ID |
| `OPENAI_API_KEY` | — | Optional OpenAI or OpenAI-compatible gateway API key |
| `OPENAI_BASE_URL` | `https://api.openai.com/v1` | Optional OpenAI-compatible base URL |
| `OPENAI_MODEL` | `gpt-4o-mini` | Optional OpenAI-compatible model ID |

### Server & Frontend Proxy
| Variable | Default | Description |
| :--- | :--- | :--- |
| `PORT` | `8787` | Port for `@brick/agent-server` |
| `PUBLIC_BASE_URL` | — | Optional public base URL for deployed links, short links, and QR codes (auto-detects LAN IP for QR codes when unset) |
| `BRICK_SERVER_URL` | `http://localhost:8787` | Optional Vite dev proxy target for `apps/studio` |
| `BRICK_ADMIN_TOKEN` | — | Optional admin Bearer / `X-Brick-Token` secret protecting management, compile, deploy, marketplace, npm-pool, and leads export APIs |
| `BRICK_CORS_ORIGINS` | `localhost` ports | Comma-separated allowed CORS origins (allows `Authorization`, `X-Brick-Token`, and `X-Brick-Tenant`) |
| `BRICK_TRUST_PROXY` | `0` | Set to `1` behind a trusted reverse proxy (Nginx / Cloudflare) for accurate per-IP rate limiting |
| `BRICK_SERVE_STUDIO` | `0` | Set to `1` in Docker/production to serve built `apps/studio/dist` from the same `:8787` server |

### Pluggable Multi-Tenant Storage Adapter
| Variable | Default | Description |
| :--- | :--- | :--- |
| `BRICK_STORAGE_DRIVER` | `json` | KV storage backend: `json` (atomic file store), `sqlite` (Node built-in `node:sqlite` WAL DB), or `postgres` (`pg.Pool`) |
| `BRICK_SQLITE_PATH` | `data/brickloom.sqlite` | File path for SQLite storage when `BRICK_STORAGE_DRIVER=sqlite` |
| `DATABASE_URL` | — | PostgreSQL connection string when `BRICK_STORAGE_DRIVER=postgres` |
| `BRICK_DEFAULT_TENANT` | `default` | Fallback tenant namespace when `X-Brick-Tenant` request header is omitted |

### Optional Cloud Deploy Providers
Leave blank to use the built-in **Local Static Host**.

| Provider | Required Variables |
| :--- | :--- |
| **Cloudflare Pages** | `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_PAGES_PROJECT` |
| **Vercel Static** | `VERCEL_TOKEN`, `VERCEL_PROJECT_NAME` |
| **Netlify Drop** | `NETLIFY_AUTH_TOKEN`, `NETLIFY_SITE_ID` |
| **OSS / CDN** | `OSS_BUCKET`, `OSS_ENDPOINT`, `OSS_ACCESS_KEY_ID`, `OSS_ACCESS_KEY_SECRET` (optional `OSS_PUBLIC_BASE_URL`) |

---

## 2. HTTP & SSE API Endpoints

### Agent & Brick Catalog
| Method & Path | Description |
| :--- | :--- |
| `GET /api/health` | Service health check, active LLM gateway status, and storage driver telemetry |
| `GET /api/bricks?q=` | List built-in + persisted custom bricks and theme presets |
| `POST /api/agent/recommend-bricks` | Recommend an ordered brick stack for a campaign goal & prompt |
| `POST /api/agent/run` | SSE stream for single-page / multi-page generation (`build`) or cross-page autonomous tool-calling edits (`patch`) |

### Community Brick & Multi-Page Template Marketplace
| Method & Path | Description |
| :--- | :--- |
| `GET /api/marketplace/items?kind=all\|brick\|template&q=` | List curated official & tenant-scoped (`X-Brick-Tenant`) community bricks and multi-page templates |
| `POST /api/marketplace/install-brick` | Install a community brick into the local custom brick catalog (`{ itemId }`) |
| `POST /api/marketplace/publish` | Publish a custom brick or multi-page `SiteDocument` template to the current tenant's marketplace |

### Custom Bricks & Code Sandbox
| Method & Path | Description |
| :--- | :--- |
| `GET /api/custom-bricks` | List all saved custom bricks (declarative & code-backed) |
| `POST /api/custom-bricks/generate` | AI-generate a declarative custom brick draft |
| `POST /api/custom-bricks` | Validate and save a declarative custom brick |
| `DELETE /api/custom-bricks/:id` | Delete a custom brick |
| `POST /api/custom-bricks/scaffold` | Generate starter `schema.ts` and `index.tsx` templates |
| `POST /api/custom-bricks/compile` | Run 4-stage compilation & security diagnostics without persisting |
| `POST /api/custom-bricks/code` | Compile, audit, and publish a versioned code-backed custom brick |
| `GET /api/custom-bricks/code/:name/versions` | List published SemVer versions of a code brick |
| `POST /api/custom-bricks/code/:name/rollback` | Roll back active version of a code brick |
| `GET /api/custom-bricks/code/:name/versions/:version/bundle.js` | Serve compiled sandbox component bundle |
| `GET /api/custom-bricks/code/:name/versions/:version/style.css` | Serve compiled incremental Tailwind v4 CSS |
| `GET /api/custom-bricks/code/:name/versions/:version/source` | Fetch archived `schema.ts`, `index.tsx`, and `manifest.json` |
| `GET /api/sandbox/runtime/:chunkFile` | Serve pre-compiled sandbox vendor chunks (`core.js`, `base-ui.js`, `motion.js`) |

### Dynamic External NPM UI Packages (`npm-pool`)
| Method & Path | Description |
| :--- | :--- |
| `GET /api/npm-pool/packages` | List installed external React UI packages and mounted components |
| `POST /api/npm-pool/install` | Safely install (`--ignore-scripts`) and `.d.ts`-introspect any npm React package |
| `POST /api/npm-pool/mount` | Tree-shake ESM bundles and mount selected components onto Studio's left sidebar |
| `POST /api/npm-pool/eject` | Generate editable `schema.ts` + `index.tsx` wrapper source for an external component |
| `DELETE /api/npm-pool/packages/:encodedName` | Uninstall an external package and remove its mounted components |
| `GET /api/npm-pool/:pkgKey/comp/:compFile` | Serve pre-built external component ESM chunk |
| `GET /api/npm-pool/:pkgKey/style.css` | Serve `@layer external-pack` scoped package stylesheet |

### Leads & Offline Exports
| Method & Path | Description |
| :--- | :--- |
| `POST /api/leads/submit` | Public C-end lead submission with server-side webhook relay & SSRF protection |
| `GET /api/leads/:siteId` | List collected leads for a deployed site |
| `GET /api/leads/:siteId/export.csv` | Export leads as formula-sanitized UTF-8 CSV |
| `POST /api/export/standalone-html` | Build a credential-sanitized, 100% offline single-file HTML export (single or multi-page `SiteDocument`) |
| `POST /api/export/vite-zip` | Export a credential-sanitized React 19 + Vite source project bundle with multi-page `#blockId` routing & code bricks |

### Multi-Protocol Dynamic API Data Sources & Proxy
| Method & Path | Description |
| :--- | :--- |
| `GET /api/mock/enterprise-campaign?format=enterprise-code\|rest-plain\|jsend\|json-api\|graphql\|custom` | Built-in multi-company specification mock (`&scenario=error` for error envelope testing, `&brick=<BrickName>` for component mock) |
| `GET /api/mock/google-campaign?scenario=flash-sale\|vip-launch\|sold-out` | Built-in Google JSON Style Guide campaign mock (supports `?error=404\|403` for AIP-193 error testing) |
| `GET /api/mock/google-brick?brick=<BrickName>` | Built-in component-scoped Google JSON mock endpoint |
| `POST /api/proxy/api-data` (alias `POST /api/proxy/google-api`) | Safe server-side CORS proxy for external merchant APIs across all supported protocols (blocks cloud metadata hosts such as `169.254.169.254`) |

### Preflight, Deployment & Static Site Hosting
| Method & Path | Description |
| :--- | :--- |
| `GET /api/deploy/providers` | List all 5 deploy providers and whether their env vars are configured |
| `POST /api/deploy/preflight` | Run 5-dimension preflight audit (accepts `site` or `document`) and return readiness score + blockers/warnings |
| `POST /api/deploy/publish` | Assemble static site (supports `routingMode: 'hash' \| 'clean'`) and publish to the selected provider |
| `GET /api/deploy/sites` | List all deployed sites and version history |
| `GET /api/deploy/sites/:siteId/versions/:versionId/schema` | Fetch archived `SiteDocument` / `PageDocument` snapshot for a specific release |
| `POST /api/deploy/sites/:siteId/rollback` | Atomically roll back a site to a previous version |
| `DELETE /api/deploy/sites/:siteId` | Delete a deployed site |
| `GET /p/:slug/*` | Serve the active version of a locally hosted static site (supports Clean Path SPA rewrite with `<base href>` injection) |
| `GET /p/:slug/v/:versionId/*` | Serve a specific historical version snapshot (with Clean Path SPA rewrite) |
| `GET /s/:shortCode` | 302 short-link redirect (increments visit counter) |

---

## 3. Multi-Protocol API Response Contracts

Dynamic page and component data sources support `responseProtocol`:
- `auto` (default): Automatically detects and normalizes any of the formats below
- `enterprise-code`: Domestic & microservice status-code envelopes (`{ code: 0, msg: "ok", data: { ..., list/rows/records: [] } }`, `errno/errmsg`, `success: true/false`)
- `google-json`: Google JSON Style Guide & AIP-193 (`{ apiVersion: "1.0", data: { fields, items, interactions }, error }`)
- `rest-plain`: Direct REST JSON objects or top-level arrays, with RFC 9457 Problem Details error support
- `jsend`: JSend `{ status: "success" | "fail" | "error", data }`
- `json-api`: JSON:API v1.0/v1.1 `{ data: [{ id, type, attributes, relationships }], included, meta, errors }`
- `graphql`: GraphQL `{ data: { ... }, errors: [...] }` (auto-unwraps Relay `edges[].node` / `nodes`)
- `custom`: Custom path adapter (`customAdapter: { dataPath, itemsPath, codePath, successValues, messagePath }`)

Example Google JSON payload with remote `interactions`:

```json
{
  "apiVersion": "1.0",
  "data": {
    "kind": "brick#pageConfig",
    "fields": {
      "hero.headline": "Flash Sale — Save ¥80 Today",
      "inventory.remaining": 23
    },
    "items": [],
    "interactions": [
      {
        "id": "rule-low-stock",
        "enabled": true,
        "trigger": "onDataLoad",
        "condition": { "field": "inventory.remaining", "operator": "lt", "value": 50 },
        "actions": [
          { "type": "setColor", "target": "*", "prop": "buttonBgColor", "value": "#E11D48" }
        ]
      }
    ]
  }
}
```

Supported interaction actions: `setProp`, `setColor`, `toggleBlock`, `setAction`, `toast`, `openUrl`, `copyText`, `scrollTo`, and `webhook`.

---

## 4. Brick Studio Keyboard Shortcuts

> On Windows / Linux, replace `⌘` with `Ctrl`.

| Shortcut | Action |
| :--- | :--- |
| `⌘ K` | Open Spotlight Command Palette (search bricks, jump pages/blocks, open Marketplace, switch language) |
| `W` | Toggle Prototype Wire Mode (drag blue `+` anchors to bind buttons to pages or specific `#blockId` modules) |
| `⌘ I` | Switch between canvas edit mode and interactive play mode |
| `⌘ Z` / `⇧ ⌘ Z` | Site-level 50-step Undo / Redo across pages, routes, and blocks |
| `V` / `H` / `Space` | Select tool / Hand pan tool / Temporary pan |
| `⌘ 0` / `⌘ 1` / `⇧ 1` / `⇧ 2` | Fit all artboards / Reset 100% zoom / Frame all / Frame selected page |
| `⌘ C` / `⌘ V` / `⌘ D` | Cross-page block copy, paste, and duplicate |
| `↑` / `↓` & `⌥ ↑` / `⌥ ↓` | Select sibling block / Reorder block up or down |
| `⌫` | Delete selected block or selected route edge |
| `⌘ /` | Open keyboard shortcuts reference dialog |
| `Esc` | Exit wire mode, close modal, or clear selection |
