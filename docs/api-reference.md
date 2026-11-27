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
| `GET /api/health` | Service health check and active LLM gateway status |
| `GET /api/bricks?q=` | List built-in + persisted custom bricks and theme presets |
| `POST /api/agent/recommend-bricks` | Recommend an ordered brick stack for a campaign goal & prompt |
| `POST /api/agent/run` | SSE stream for two-stage page generation (`build`) or autonomous tool-calling edits (`patch`) |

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

### Google JSON Style Guide Data Sources & Proxy
| Method & Path | Description |
| :--- | :--- |
| `GET /api/mock/google-campaign?scenario=flash-sale\|vip-launch\|sold-out` | Built-in page-level campaign mock (supports `?error=404\|403` for AIP-193 error testing) |
| `GET /api/mock/google-brick?brick=<BrickName>` | Built-in component-scoped mock endpoint |
| `POST /api/proxy/google-api` | Safe server-side CORS proxy for external Google-protocol endpoints (blocks cloud metadata hosts such as `169.254.169.254`) |

### Preflight, Deployment & Static Site Hosting
| Method & Path | Description |
| :--- | :--- |
| `GET /api/deploy/providers` | List all 5 deploy providers and whether their env vars are configured |
| `POST /api/deploy/preflight` | Run 4-dimension preflight audit and return readiness score + blockers/warnings |
| `POST /api/deploy/publish` | Assemble static site and publish to the selected provider |
| `GET /api/deploy/sites` | List all deployed sites and version history |
| `GET /api/deploy/sites/:siteId/versions/:versionId/schema` | Fetch archived `page.schema.json` snapshot for a specific release |
| `POST /api/deploy/sites/:siteId/rollback` | Atomically roll back a site to a previous version |
| `DELETE /api/deploy/sites/:siteId` | Delete a deployed site |
| `GET /p/:slug/*` | Serve the active version of a locally hosted static site |
| `GET /p/:slug/v/:versionId/*` | Serve a specific historical version snapshot |
| `GET /s/:shortCode` | 302 short-link redirect (increments visit counter) |

---

## 3. Google API Response Contract

Dynamic page and component data sources follow the Google JSON Style Guide:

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
| `⌘ \` | Toggle left navigator panel |
| `⌘ .` | Toggle right inspector panel |
| `⌘ K` | Focus brick library quick search |
| `⌘ I` | Switch between canvas edit mode and interactive play mode |
| `⌘ Z` / `⇧ ⌘ Z` | Undo / Redo canvas action |
| `⌫` | Delete selected block |
| `Esc` | Close modal or clear focus |
