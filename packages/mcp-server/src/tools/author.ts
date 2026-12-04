import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  compileBrickComponent,
  scaffoldBrickComponent as compilerScaffoldBrickComponent,
  type CompileBrickResult,
  type ScaffoldBrickParams,
  type ScaffoldBrickResult,
} from '@brick/compiler';
import {
  BUILTIN_ART_TOKENS,
  THEME_PRESETS,
  type DeployProviderId,
} from '@brick/spec';
import {
  fetchCustomBricksFromServer,
  getBrickServerBaseUrl,
  getBrickServerHeaders,
} from '../catalog-loader.js';

export function getBrickSpecDocument(): string {
  return `# Brick Frontend 自定义营销积木开发规范 (v2.1 — 真实代码沙箱 & 全链路 MCP 版)

所有接入 Brick Studio 的 React/TSX 积木组件将经过 **AST 白名单审计 → TypeScript 语义类型检查 → Oxlint 校验 → 隔离进程 Schema 求值 → esbuild + Tailwind v4 增量编译 → SHA-256 完整性校验 & null-origin iframe 安全沙箱渲染** 完整流水线，必须严格遵守以下契约：

## 1. 文件结构约定
每个积木需提供两份核心源码：
- \`schema.ts\`：纯 TypeScript + Zod，导出 \`propsSchema\`（必须扩展自 \`baseBrickPropsSchema\`）和具名 \`BrickCatalogEntry\`（包含 \`meta\`、\`propsSchema\`、\`defaultProps\`、可选 \`fieldHints\`）。**仅允许导入 \`zod\` 与 \`@brick/spec\`，禁止导入 React 或 DOM API**。
- \`index.tsx\`：React 19 函数组件，导出与 \`meta.name\` 同名的具名大驼峰组件（或 default export），使用 Tailwind CSS v4 与 \`var(--brick-*)\` 主题变量完成视觉呈现。

## 2. 依赖白名单（AST 强制门禁）
- \`react\` (React 19, 支持 \`useState\` / \`useMemo\` / \`useEffect\` 等 Hooks)
- \`lucide-react\` (统一线性图标)
- \`@base-ui/react\` 及子路径（如 \`@base-ui/react/dialog\`、\`@base-ui/react/accordion\`、\`@base-ui/react/tabs\`，无样式无障碍交互原语，搭配 Tailwind 实现 Shadcn Blocks 风格，按需注入沙箱）
- \`class-variance-authority\` / \`tailwind-merge\` (Shadcn 风格组件变体与 Tailwind 类名合并)
- \`motion/react\` (轻量动效，按需注入沙箱)
- \`clsx\` (条件类名拼接)
- \`@brick/spec\` (\`baseBrickPropsSchema\`, \`visibilityClassName\`, \`resolveBrickColors\`)
- \`zod\` (Schema 定义)
- \`./schema\` / \`./schema.js\` (引用同组件类型与 Schema)

## 3. 主题 Token 与色板协议（禁止硬编码品牌色）
必须消费以下 CSS 变量，确保商家上传 Logo 后自动换肤生效：
- 主色与反色：\`var(--brick-primary)\`, \`var(--brick-primary-hover)\`, \`var(--brick-on-primary)\`, \`var(--brick-primary-tint)\`, \`var(--brick-accent)\`
- 表面与边框：\`var(--brick-surface)\`, \`var(--brick-surface-elevated)\`, \`var(--brick-border)\`
- 文字与圆角：\`var(--brick-text)\`, \`var(--brick-text-muted)\`, \`var(--brick-radius)\`, \`var(--brick-radius-lg)\`
- 字体族：\`var(--brick-font-display)\`, \`var(--brick-font-body)\`
- Shadcn 语义令牌：\`var(--background)\`, \`var(--foreground)\`, \`var(--card)\`, \`var(--primary)\`, \`var(--primary-foreground)\`, \`var(--muted)\`, \`var(--border)\`, \`var(--radius)\`（已与 \`--brick-*\` 自动同步派生）
- 推荐调用 \`resolveBrickColors({ buttonBgColor, buttonTextColor, numberColor })\`，自动支持单块按钮色与数字/价格色覆写。

## 4. 安全沙箱与网络边界
- 根节点必须应用 \`visibilityClassName(props.visibility)\`，并推荐使用 \`@container\` 响应 H5 (375px) 与 PC (1280px)。
- 严禁使用 \`eval\`、\`new Function\`、动态 \`import()\`、\`require()\`、\`Reflect\`、\`Proxy\`、\`globalThis\`、\`document.cookie\`、\`window.top\`、\`window.parent\`、\`localStorage\`、\`dangerouslySetInnerHTML\`、\`<script>\`、\`<iframe>\` 或 \`javascript:\` 伪协议。
- **零裸 \`fetch\` 边界**：沙箱组件禁止直接调用 \`fetch\` / \`XMLHttpRequest\` / \`WebSocket\`，动态数据与点击交互由宿主 \`RuntimeBrickWrapper\` 通过组件级 \`apiBinding\` 协议统一注入与派发。
- **多页面路由与原型连线契约**：含跳转链接的营销按钮支持使用统一协议 \`page://<pageId>\`（整页跳转）、\`page://<pageId>#<blockId>\`（跨页并平滑滚动到目标模块）、\`page://__back__\`（返回上一页）、\`#<blockId>\`（同页模块平滑滚动）或 \`https://...\`（外链）；内置与声明式积木统一经 \`<BrickLink linkFieldPath="ctaUrl">\` 输出 \`data-brick-link-field\` 以接入无限画布拖拽连线。
- 内置可控视觉素材令牌：${BUILTIN_ART_TOKENS.join(', ')}。
- 预设风格列表：${Object.keys(THEME_PRESETS).join(', ')}。

## 5. 开发、治理与发布全闭环
1. 调用 \`scaffold_brick_component\` 生成 \`basic\` 或 \`interactive\`（含 Base UI Dialog + CVA + twMerge）脚手架；
2. 编写业务交互与视觉后，调用 \`validate_brick_component\` 运行完整编译与安全审计；
3. 调用 \`publish_brick_component\` 推送至 Brick Studio 组件库，并通过 \`list_custom_bricks\` / \`rollback_custom_brick\` / \`delete_custom_brick\` 管理版本生命周期；
4. 组装单页或 \`SiteDocument v2.0\` 多页站点后，调用 \`validate_page_document\` / \`validate_site_document\`、\`preflight_page_document\`（5 维度含多页路由体检）与 \`deploy_page_document\` 完成上线。
`;
}

/**
 * Delegates to `@brick/compiler`'s single-source scaffold generator so Studio Workbench
 * and MCP clients share identical escaping and Base UI / Tailwind v4 templates.
 */
export function scaffoldBrickComponent(params: ScaffoldBrickParams): ScaffoldBrickResult {
  return compilerScaffoldBrickComponent(params);
}

export interface BrickComplianceResult {
  passed: boolean;
  contractErrors: string[];
  securityErrors: string[];
  importErrors: string[];
  schemaErrors: string[];
  buildErrors: string[];
  warnings: string[];
  oxlintOutput: string;
  compileTimeMs: number;
  bundleSizeBytes: number;
  meta?: CompileBrickResult['meta'];
}

/**
 * Validates & dry-compiles candidate Brick component source files using the full `@brick/compiler`
 * pipeline: AST import whitelist + security audit + TypeScript typecheck + Oxlint + isolated Schema
 * extraction + esbuild sandbox bundling + Tailwind v4 CSS extraction.
 */
export async function validateBrickComponent(params: {
  schemaSource: string;
  componentSource: string;
  workspaceRoot?: string;
}): Promise<BrickComplianceResult> {
  const defaultRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');
  const root = params.workspaceRoot ?? defaultRoot;
  const poolDir = resolve(root, 'apps/agent-server/data/npm-pool');
  let extraAllowedPackages: Set<string> | undefined;
  let npmPoolWorkspaceDir: string | undefined;
  try {
    const { readFile } = await import('node:fs/promises');
    const raw = await readFile(resolve(poolDir, 'registry.json'), 'utf8');
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      extraAllowedPackages = new Set(
        parsed.map((p: any) => String(p?.packageName || '')).filter(Boolean),
      );
      npmPoolWorkspaceDir = resolve(poolDir, 'workspace');
    }
  } catch {
    // Optional npm-pool not initialized yet
  }

  const compiled = await compileBrickComponent({
    schemaSource: params.schemaSource,
    componentSource: params.componentSource,
    workspaceRoot: root,
    extraAllowedPackages,
    npmPoolWorkspaceDir,
  });

  return {
    passed: compiled.ok,
    contractErrors: compiled.diagnostics.contractErrors,
    securityErrors: compiled.diagnostics.securityErrors,
    importErrors: compiled.diagnostics.importErrors,
    schemaErrors: compiled.diagnostics.schemaErrors,
    buildErrors: compiled.diagnostics.buildErrors,
    warnings: compiled.diagnostics.warnings,
    oxlintOutput: compiled.diagnostics.oxlintOutput,
    compileTimeMs: compiled.compileTimeMs,
    bundleSizeBytes: compiled.bundleSizeBytes,
    meta: compiled.meta,
  };
}

/**
 * Compiles and publishes a validated custom component directly into the running Brick Agent Server
 * so it hot-loads into Brick Studio's component library and Puck canvas immediately.
 */
export async function publishBrickComponentToServer(params: {
  schemaSource: string;
  componentSource: string;
  version?: string;
  changelog?: string;
  serverUrl?: string;
  workspaceRoot?: string;
}): Promise<{
  ok: boolean;
  publishedToServer: boolean;
  version?: string;
  name?: string;
  bundleUrl?: string;
  error?: string;
  validation?: BrickComplianceResult;
}> {
  const validation = await validateBrickComponent({
    schemaSource: params.schemaSource,
    componentSource: params.componentSource,
    workspaceRoot: params.workspaceRoot,
  });

  if (!validation.passed) {
    return {
      ok: false,
      publishedToServer: false,
      error: '组件未通过编译或安全合规校验，未执行推送',
      validation,
    };
  }

  const baseUrl = getBrickServerBaseUrl(params.serverUrl);
  try {
    const res = await fetch(`${baseUrl}/api/custom-bricks/code`, {
      method: 'POST',
      headers: getBrickServerHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        schemaSource: params.schemaSource,
        componentSource: params.componentSource,
        version: params.version,
        changelog: params.changelog || '通过 @brick/mcp-server 自动推送',
        sourceOrigin: 'mcp',
      }),
    });
    const data = (await res.json().catch(() => null)) as any;
    if (!res.ok) {
      return {
        ok: false,
        publishedToServer: false,
        error: data?.error || `Server 返回 HTTP ${res.status}`,
        validation,
      };
    }
    return {
      ok: true,
      publishedToServer: true,
      version: data?.version,
      name: data?.saved?.name,
      bundleUrl: data?.saved?.codeMeta?.bundleUrl,
      validation,
    };
  } catch (err: any) {
    return {
      ok: false,
      publishedToServer: false,
      error: `组件本地校验已通过，但连接 Brick Server (${baseUrl}) 失败：${err?.message || '请先启动 pnpm dev:server'}`,
      validation,
    };
  }
}

export async function listCustomBricksFromServer(params?: { serverUrl?: string }) {
  const live = await fetchCustomBricksFromServer(params?.serverUrl, 5000);
  return {
    ok: live.reachable,
    serverUrl: live.serverUrl,
    count: live.items.length,
    ...(live.error ? { error: live.error } : {}),
    items: live.items.map((spec) => ({
      id: spec.id,
      name: spec.name,
      label: spec.label,
      kind: spec.kind,
      category: spec.category,
      description: spec.description,
      activeVersion: spec.codeMeta?.activeVersion,
      versions: (spec.codeMeta?.versions ?? []).map((v) => ({
        version: v.version,
        changelog: v.changelog,
        sourceOrigin: v.sourceOrigin,
        bundleSizeBytes: v.bundleSizeBytes,
        createdAt: v.createdAt,
      })),
      updatedAt: spec.updatedAt,
    })),
  };
}

export async function rollbackCustomBrickOnServer(params: {
  name: string;
  version: string;
  serverUrl?: string;
}) {
  const baseUrl = getBrickServerBaseUrl(params.serverUrl);
  try {
    const res = await fetch(
      `${baseUrl}/api/custom-bricks/code/${encodeURIComponent(params.name)}/rollback`,
      {
        method: 'POST',
        headers: getBrickServerHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ version: params.version }),
      },
    );
    const data = (await res.json().catch(() => null)) as any;
    if (!res.ok) {
      return {
        ok: false,
        error: data?.error || `Server 返回 HTTP ${res.status}`,
      };
    }
    return {
      ok: true,
      name: data?.rolledBack?.name ?? params.name,
      activeVersion: data?.rolledBack?.codeMeta?.activeVersion ?? params.version,
      rolledBack: data?.rolledBack,
    };
  } catch (err: any) {
    return {
      ok: false,
      error: `连接 Brick Server (${baseUrl}) 失败：${err?.message || '请先启动 pnpm dev:server'}`,
    };
  }
}

export async function deleteCustomBrickOnServer(params: {
  idOrName: string;
  serverUrl?: string;
}) {
  const baseUrl = getBrickServerBaseUrl(params.serverUrl);
  let targetId = params.idOrName.trim();
  if (!targetId) {
    return { ok: false, error: '请提供要删除的自定义组件 ID 或英文名' };
  }

  // Allow deleting by either component ID or PascalCase component name
  const live = await fetchCustomBricksFromServer(params.serverUrl, 5000);
  if (live.reachable) {
    const matched = live.items.find((item) => item.id === targetId || item.name === targetId);
    if (matched) {
      targetId = matched.id;
    }
  }

  try {
    const res = await fetch(`${baseUrl}/api/custom-bricks/${encodeURIComponent(targetId)}`, {
      method: 'DELETE',
      headers: getBrickServerHeaders(),
    });
    const data = (await res.json().catch(() => null)) as any;
    if (!res.ok) {
      return {
        ok: false,
        error: data?.error || `Server 返回 HTTP ${res.status}`,
      };
    }
    return {
      ok: true,
      deletedId: targetId,
      remainingCount: Array.isArray(data?.items) ? data.items.length : undefined,
    };
  } catch (err: any) {
    return {
      ok: false,
      error: `连接 Brick Server (${baseUrl}) 失败：${err?.message || '请先启动 pnpm dev:server'}`,
    };
  }
}

export async function preflightPageDocumentOnServer(params: {
  document?: Record<string, unknown>;
  site?: Record<string, unknown>;
  provider?: DeployProviderId;
  serverUrl?: string;
}) {
  if (!params.document && !params.site) {
    return { ok: false, error: '请提供 document (PageDocument v1.0) 或 site (SiteDocument v2.0)' };
  }
  const baseUrl = getBrickServerBaseUrl(params.serverUrl);
  try {
    const res = await fetch(`${baseUrl}/api/deploy/preflight`, {
      method: 'POST',
      headers: getBrickServerHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        ...(params.document ? { document: params.document } : {}),
        ...(params.site ? { site: params.site } : {}),
        provider: params.provider ?? 'local',
      }),
    });
    const data = (await res.json().catch(() => null)) as any;
    if (!res.ok) {
      return {
        ok: false,
        error: data?.error || `Server 返回 HTTP ${res.status}`,
        issues: data?.issues,
      };
    }
    return {
      ok: true,
      report: data?.report,
    };
  } catch (err: any) {
    return {
      ok: false,
      error: `连接 Brick Server (${baseUrl}) 失败：${err?.message || '请先启动 pnpm dev:server'}`,
    };
  }
}

export async function deployPageDocumentOnServer(params: {
  document?: Record<string, unknown>;
  site?: Record<string, unknown>;
  provider?: DeployProviderId;
  siteId?: string;
  slug?: string;
  note?: string;
  allowWarnings?: boolean;
  serverUrl?: string;
}) {
  if (!params.document && !params.site) {
    return { ok: false, error: '请提供 document (PageDocument v1.0) 或 site (SiteDocument v2.0)' };
  }
  const baseUrl = getBrickServerBaseUrl(params.serverUrl);
  try {
    const res = await fetch(`${baseUrl}/api/deploy/publish`, {
      method: 'POST',
      headers: getBrickServerHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        ...(params.document ? { document: params.document } : {}),
        ...(params.site ? { site: params.site } : {}),
        provider: params.provider ?? 'local',
        siteId: params.siteId,
        slug: params.slug,
        note: params.note,
        allowWarnings: params.allowWarnings ?? true,
      }),
    });
    const data = (await res.json().catch(() => null)) as any;
    if (!res.ok) {
      return {
        ok: false,
        error: data?.error || `Server 返回 HTTP ${res.status}`,
        preflight: data?.preflight,
        issues: data?.issues,
      };
    }
    return {
      ok: true,
      site: data?.site,
      version: data?.version,
      preflight: data?.preflight,
    };
  } catch (err: any) {
    return {
      ok: false,
      error: `连接 Brick Server (${baseUrl}) 失败：${err?.message || '请先启动 pnpm dev:server'}`,
    };
  }
}
