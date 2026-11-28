import { readFile } from 'node:fs/promises';
import { build as esbuild, type Plugin } from 'esbuild';

export interface ExternalComponentBuildResult {
  ok: boolean;
  esmCode: string;
  extractedCss: string;
  sizeBytes: number;
  errors: string[];
}

export interface ScopedPackageCssResult {
  scopedCss: string;
  detectedThemeVars: string[];
  suggestedThemeVarMapping: Record<string, string>;
}

const HOST_REACT_MODULES: Record<string, string> = {
  react: 'React',
  'react-dom': 'ReactDOM',
  'react-dom/client': 'ReactDOMClient',
  'react/jsx-runtime': 'JsxRuntime',
  'react/jsx-dev-runtime': 'JsxRuntime',
};

/**
 * Redirects `react`, `react-dom`, `react-dom/client`, and `react/jsx-runtime` in pre-bundled
 * external UI library ESM chunks to `globalThis.__BRICK_HOST_REACT__` so all components share
 * the exact same React 19 singleton (plus React 18 `findDOMNode` compat shim) in dev, preview,
 * cloud deployments, and offline single-file HTML exports.
 */
function createHostReactBridgePlugin(): Plugin {
  return {
    name: 'brick-host-react-bridge',
    setup(build) {
      build.onResolve({ filter: /^react(-dom(\/client)?|\/jsx-(dev-)?runtime)?$/ }, (args) => {
        const key = HOST_REACT_MODULES[args.path];
        if (!key) return null;
        return {
          path: args.path,
          namespace: 'brick-host-react-esm',
        };
      });

      build.onLoad({ filter: /.*/, namespace: 'brick-host-react-esm' }, (args) => {
        if (args.path === 'react') {
          return {
            contents: `
const R = globalThis.__BRICK_HOST_REACT__?.React;
if (!R) throw new Error('Brick Host React runtime is not initialized');
export default R;
export const {
  Children, Component, Fragment, Profiler, PureComponent, StrictMode, Suspense,
  cloneElement, createContext, createElement, createFactory, createRef, forwardRef,
  isValidElement, lazy, memo, startTransition, use, useActionState, useCallback,
  useContext, useDebugValue, useDeferredValue, useEffect, useId, useImperativeHandle,
  useInsertionEffect, useLayoutEffect, useMemo, useOptimistic, useReducer, useRef,
  useState, useSyncExternalStore, useTransition, version
} = R;
`,
            loader: 'js',
          };
        }

        if (args.path === 'react-dom') {
          return {
            contents: `
const RD = globalThis.__BRICK_HOST_REACT__?.ReactDOM;
if (!RD) throw new Error('Brick Host ReactDOM runtime is not initialized');
export default RD;
export const {
  createPortal, flushSync, findDOMNode, render, unmountComponentAtNode,
  preconnect, prefetchDNS, preinit, preinitModule, preload, preloadModule,
  requestFormReset, unstable_batchedUpdates, useFormState, useFormStatus, version
} = RD;
`,
            loader: 'js',
          };
        }

        if (args.path === 'react-dom/client') {
          return {
            contents: `
const RDC = globalThis.__BRICK_HOST_REACT__?.ReactDOMClient;
export default RDC;
export const { createRoot, hydrateRoot } = RDC;
`,
            loader: 'js',
          };
        }

        return {
          contents: `
const JSX = globalThis.__BRICK_HOST_REACT__?.JsxRuntime;
export default JSX;
export const { Fragment, jsx, jsxs, jsxDEV } = JSX;
`,
          loader: 'js',
        };
      });
    },
  };
}

/**
 * Bundles a single exported component (including compound sub-components like `Collapse.Panel`)
 * from an installed npm package into a tree-shaken browser ESM module sharing host React.
 */
export async function buildExternalComponentEsm(params: {
  packageName: string;
  exportName: string;
  npmPoolWorkspaceDir: string;
}): Promise<ExternalComponentBuildResult> {
  const parts = params.exportName.split('.').filter(Boolean);
  const rootExport = parts[0]!;
  const subAccess = parts.slice(1).map((p) => `[${JSON.stringify(p)}]`).join('');

  const entrySource = `
import * as PkgNS from ${JSON.stringify(params.packageName)};
const rootComp = PkgNS[${JSON.stringify(rootExport)}] ?? (PkgNS.default && PkgNS.default[${JSON.stringify(rootExport)}]);
const targetComp = rootComp${subAccess};
export default targetComp;
export { targetComp as Component };
`;

  try {
    const res = await esbuild({
      stdin: {
        contents: entrySource,
        loader: 'js',
        resolveDir: params.npmPoolWorkspaceDir,
        sourcefile: `ext-${rootExport}.js`,
      },
      bundle: true,
      write: false,
      outdir: '/virtual-ext-out',
      entryNames: 'comp',
      minify: true,
      treeShaking: true,
      format: 'esm',
      platform: 'browser',
      target: ['es2020'],
      define: {
        'process.env.NODE_ENV': '"production"',
      },
      loader: {
        '.svg': 'dataurl',
        '.png': 'dataurl',
        '.jpg': 'dataurl',
        '.woff': 'dataurl',
        '.woff2': 'dataurl',
        '.ttf': 'dataurl',
      },
      plugins: [createHostReactBridgePlugin()],
      logLevel: 'silent',
    });

    const jsFile = res.outputFiles?.find((f) => f.path.endsWith('.js')) ?? res.outputFiles?.[0];
    const cssFile = res.outputFiles?.find((f) => f.path.endsWith('.css'));
    const esmCode = jsFile?.text ?? '';
    const extractedCss = cssFile?.text ?? '';
    const sizeBytes = Buffer.byteLength(esmCode, 'utf8');

    if (!esmCode) {
      return {
        ok: false,
        esmCode: '',
        extractedCss: '',
        sizeBytes: 0,
        errors: [`构建外部组件 ${params.packageName}:${params.exportName} 产物为空`],
      };
    }

    if (sizeBytes > 1.8 * 1024 * 1024) {
      return {
        ok: false,
        esmCode: '',
        extractedCss: '',
        sizeBytes,
        errors: [
          `外部组件 ${params.exportName} 单包体积 ${(sizeBytes / 1024).toFixed(0)} KB 超出 1.8MB 安全上限`,
        ],
      };
    }

    return {
      ok: true,
      esmCode,
      extractedCss,
      sizeBytes,
      errors: [],
    };
  } catch (err: any) {
    const errs: string[] = Array.isArray(err?.errors)
      ? err.errors.map((e: any) => e.text)
      : [err?.message || String(err)];
    return {
      ok: false,
      esmCode: '',
      extractedCss: '',
      sizeBytes: 0,
      errors: errs,
    };
  }
}

/**
 * Discovers runtime export names via quick esbuild CJS evaluation fallback when `.d.ts` is missing.
 */
export function sniffCssThemeVariables(rawCss: string): {
  detectedThemeVars: string[];
  suggestedThemeVarMapping: Record<string, string>;
} {
  const varSet = new Set<string>();
  const re = /(--[a-zA-Z0-9_-]{3,48})\s*:/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(rawCss)) !== null) {
    const name = match[1]!;
    if (/primary|brand|accent|radius/i.test(name)) {
      varSet.add(name);
    }
    if (varSet.size >= 40) break;
  }

  const detectedThemeVars = Array.from(varSet);
  const suggestedThemeVarMapping: Record<string, string> = {};

  for (const v of detectedThemeVars) {
    if (/(?:color-primary|primary-color|brand-color|--adm-color-primary|--semi-color-primary)$/i.test(v)) {
      suggestedThemeVarMapping[v] = 'var(--brick-primary)';
    } else if (/primary-hover|--semi-color-primary-hover/i.test(v)) {
      suggestedThemeVarMapping[v] = 'var(--brick-primary-hover)';
    } else if (/border-radius-base|--adm-radius|--semi-border-radius-medium/i.test(v)) {
      suggestedThemeVarMapping[v] = 'var(--brick-radius)';
    }
  }

  return { detectedThemeVars, suggestedThemeVarMapping };
}

/**
 * Wraps third-party library CSS in `@layer external-pack`, strips `</style` XSS vectors,
 * and neutralizes global `html, body` font/background resets so built-in Tailwind v4 bricks stay intact.
 */
export async function buildScopedPackageCss(params: {
  styleEntryPath?: string | null;
  inlineCssChunks?: string[];
}): Promise<ScopedPackageCssResult> {
  const parts: string[] = [];
  if (params.styleEntryPath) {
    try {
      const diskCss = await readFile(params.styleEntryPath, 'utf8');
      parts.push(diskCss);
    } catch {
      // Ignore unreadable optional CSS entry
    }
  }
  if (params.inlineCssChunks?.length) {
    parts.push(...params.inlineCssChunks.filter(Boolean));
  }

  const combined = parts.join('\n').replace(/<\/style/gi, '');
  if (!combined.trim()) {
    return {
      scopedCss: '',
      detectedThemeVars: [],
      suggestedThemeVarMapping: {},
    };
  }

  const { detectedThemeVars, suggestedThemeVarMapping } = sniffCssThemeVariables(combined);

  // Neutralize bare `html` / `body` selectors into `.brick-ext-pack-scope` so library resets don't hijack page root
  const sanitized = combined.replace(
    /(^|\}|\n)\s*(html|body)(\s*[,{])/g,
    '$1.brick-ext-pack-scope$3',
  );

  const scopedCss = `@layer external-pack {\n${sanitized}\n}\n`;
  return {
    scopedCss,
    detectedThemeVars,
    suggestedThemeVarMapping,
  };
}
