import { resolve } from 'node:path';
import { compileBrickComponent, type CompileBrickResult } from '@brick/compiler';
import { BUILTIN_ART_TOKENS, THEME_PRESETS, type BrickCategory } from '@brick/spec';

export function getBrickSpecDocument(): string {
  return `# Brick Frontend 自定义营销积木开发规范 (v2.0 — 真实代码沙箱版)

所有接入 Brick Studio 的 React/TSX 积木组件将经过 **AST 白名单审计 → Oxlint 校验 → 隔离 Schema 求值 → esbuild + Tailwind v4 增量编译 → null-origin iframe 安全沙箱渲染** 完整流水线，必须严格遵守以下契约：

## 1. 文件结构约定
每个积木需提供两份核心源码：
- \`schema.ts\`：纯 TypeScript + Zod，导出 \`propsSchema\`（必须扩展自 \`baseBrickPropsSchema\`）和具名 \`BrickCatalogEntry\`（包含 \`meta\`、\`propsSchema\`、\`defaultProps\`、可选 \`fieldHints\`）。**仅允许导入 \`zod\` 与 \`@brick/spec\`，禁止导入 React 或 DOM API**。
- \`index.tsx\`：React 19 函数组件，导出与 \`meta.name\` 同名的具名大驼峰组件（或 default export），使用 Tailwind CSS v4 与 \`var(--brick-*)\` 主题变量完成视觉呈现。

## 2. 依赖白名单（AST 强制门禁）
- \`react\` (React 19, 支持 \`useState\` / \`useMemo\` / \`useEffect\` 等 Hooks)
- \`lucide-react\` (统一线性图标)
- \`antd\` (复杂交互原语，按需注入沙箱)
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
- 推荐调用 \`resolveBrickColors({ buttonBgColor, buttonTextColor, numberColor })\`，自动支持单块按钮色与数字/价格色覆写。

## 4. 安全沙箱与网络边界
- 根节点必须应用 \`visibilityClassName(props.visibility)\`，并推荐使用 \`@container\` 响应 H5 (375px) 与 PC (1280px)。
- 严禁使用 \`eval\`、\`new Function\`、动态 \`import()\`、\`require()\`、\`document.cookie\`、\`window.top\`、\`window.parent\`、\`localStorage\`、\`dangerouslySetInnerHTML\`、\`<script>\`、\`<iframe>\` 或 \`javascript:\` 伪协议。
- **零裸 \`fetch\` 边界**：沙箱组件禁止直接调用 \`fetch\` / \`XMLHttpRequest\` / \`WebSocket\`，动态数据与点击交互由宿主 \`RuntimeBrickWrapper\` 通过组件级 \`apiBinding\` 协议统一注入与派发。
- 内置可控视觉素材令牌：${BUILTIN_ART_TOKENS.join(', ')}。
- 预设风格列表：${Object.keys(THEME_PRESETS).join(', ')}。

## 5. 开发与发布闭环
1. 调用 \`scaffold_brick_component\` 生成标准脚手架；
2. 编写业务交互与视觉后，调用 \`validate_brick_component\` 运行完整编译与安全审计；
3. 通过后调用 \`publish_brick_component\` 一键推送至本地 Brick Studio 组件库，即可在画布热加载、预览并一键上线。
`;
}

export function scaffoldBrickComponent(params: {
  name: string;
  label: string;
  category: BrickCategory;
  description: string;
}) {
  const pascalName = params.name.replace(/[^a-zA-Z0-9]/g, '');
  const camelName = pascalName.charAt(0).toLowerCase() + pascalName.slice(1);

  const schemaSource = `import { z } from 'zod';
import { baseBrickPropsSchema, type BrickCatalogEntry } from '@brick/spec';

export const ${camelName}Schema = baseBrickPropsSchema.extend({
  title: z.string().min(2).max(40).default('${params.label}').describe('区块主标题'),
  subtitle: z.string().max(120).default('${params.description}').describe('区块副标题'),
  ctaText: z.string().max(16).default('立即了解').describe('按钮文案'),
  ctaUrl: z.string().default('#lead-form').describe('按钮跳转链接或锚点'),
});

export type ${pascalName}Props = z.infer<typeof ${camelName}Schema>;

export const ${camelName}CatalogEntry: BrickCatalogEntry<typeof ${camelName}Schema> = {
  meta: {
    name: '${pascalName}',
    label: '${params.label}',
    category: '${params.category}',
    description: '${params.description}',
    tags: ['${params.category}', '${params.label}'],
    supportedViewports: ['h5', 'pc'],
    isConversionBlock: ${params.category === 'conversion' || params.category === 'commerce'},
  },
  propsSchema: ${camelName}Schema,
  defaultProps: {
    visibility: 'all',
    title: '${params.label}',
    subtitle: '${params.description}',
    ctaText: '立即了解',
    ctaUrl: '#lead-form',
  },
};
`;

  const componentSource = `import React from 'react';
import { ArrowRight } from 'lucide-react';
import { resolveBrickColors, visibilityClassName } from '@brick/spec';
import type { ${pascalName}Props } from './schema.js';

export const ${pascalName}: React.FC<${pascalName}Props> = ({
  visibility,
  buttonBgColor,
  buttonTextColor,
  numberColor,
  title,
  subtitle,
  ctaText,
  ctaUrl,
}) => {
  const colors = resolveBrickColors({ buttonBgColor, buttonTextColor, numberColor });
  return (
    <section
      className={\`\${visibilityClassName(visibility)} @container py-12 @2xl:py-16\`}
      style={{ backgroundColor: 'var(--brick-surface)', color: 'var(--brick-text)' }}
    >
      <div className="mx-auto max-w-6xl px-5 @2xl:px-8">
        <div
          className="p-6 @2xl:p-10"
          style={{
            backgroundColor: 'var(--brick-surface-elevated)',
            border: '1px solid var(--brick-border)',
            borderRadius: 'var(--brick-radius-lg)',
          }}
        >
          <h2
            className="text-2xl font-bold tracking-tight @2xl:text-3xl"
            style={{ fontFamily: 'var(--brick-font-display)', color: 'var(--brick-text)' }}
          >
            {title}
          </h2>
          {subtitle && (
            <p className="mt-2.5 max-w-2xl text-sm leading-relaxed @2xl:text-base" style={{ color: 'var(--brick-text-muted)' }}>
              {subtitle}
            </p>
          )}
          {ctaText && (
            <a
              href={ctaUrl || '#lead-form'}
              className="mt-6 inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold transition-opacity hover:opacity-90"
              style={{
                backgroundColor: colors.buttonBg,
                color: colors.buttonText,
                borderRadius: 'var(--brick-radius)',
              }}
            >
              <span>{ctaText}</span>
              <ArrowRight className="h-4 w-4" />
            </a>
          )}
        </div>
      </div>
    </section>
  );
};
`;

  return { pascalName, schemaSource, componentSource };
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
 * pipeline: AST import whitelist + security audit + Oxlint + isolated Schema extraction +
 * esbuild sandbox bundling + Tailwind v4 CSS extraction.
 */
export async function validateBrickComponent(params: {
  schemaSource: string;
  componentSource: string;
  workspaceRoot?: string;
}): Promise<BrickComplianceResult> {
  const root = params.workspaceRoot ?? resolve(process.cwd());
  const compiled = await compileBrickComponent({
    schemaSource: params.schemaSource,
    componentSource: params.componentSource,
    workspaceRoot: root,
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

  const baseUrl = (params.serverUrl || process.env.BRICK_SERVER_URL || 'http://127.0.0.1:8787').replace(/\/+$/, '');
  try {
    const res = await fetch(`${baseUrl}/api/custom-bricks/code`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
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
      error: `组件本地校验已通过，但连接 Brick Server (${baseUrl}) 失败：${err?.message || '请先启动 npm run dev:server'}`,
      validation,
    };
  }
}
