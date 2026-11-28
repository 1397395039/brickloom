import { dirname, join } from 'node:path';
import { build as esbuild, type Plugin } from 'esbuild';
import { isAllowedExternalPackageImport } from './ast-audit.js';

export const MAX_BUNDLE_SIZE_BYTES = 250 * 1024;
export const MAX_EXTERNAL_BUNDLE_SIZE_BYTES = 900 * 1024;

const SANDBOX_EXTERNAL_MAP: Record<string, string> = {
  react: 'react',
  'react-dom': 'react-dom',
  'react-dom/client': 'react-dom/client',
  'react/jsx-runtime': 'react/jsx-runtime',
  'react/jsx-dev-runtime': 'react/jsx-runtime',
  'lucide-react': 'lucide-react',
  '@base-ui/react': '@base-ui/react',
  'class-variance-authority': 'class-variance-authority',
  'tailwind-merge': 'tailwind-merge',
  'motion/react': 'motion/react',
  clsx: 'clsx',
  '@brick/spec': '@brick/spec',
  zod: 'zod',
};

const BASE_UI_SUBPATH_RE = /^@base-ui\/react\/[a-z0-9-]+$/;

export interface BundleBuildResult {
  ok: boolean;
  bundleCode: string;
  extractedCss: string;
  bundleSizeBytes: number;
  errors: string[];
}

function createSandboxVirtualPlugin(params: {
  schemaSource: string;
  extraAllowedPackages?: ReadonlySet<string>;
  npmPoolWorkspaceDir?: string;
}): Plugin {
  const { schemaSource, extraAllowedPackages, npmPoolWorkspaceDir } = params;
  return {
    name: 'brick-sandbox-virtual',
    setup(build) {
      build.onResolve({ filter: /.*/ }, async (args) => {
        if (args.kind === 'entry-point' || args.pluginData?.resolvingPool) return null;

        // If resolving transitive dependencies INSIDE npm-pool node_modules:
        const fromNpmPool =
          Boolean(npmPoolWorkspaceDir) &&
          args.importer &&
          args.importer.startsWith(npmPoolWorkspaceDir!);

        // Always externalize React singletons to sandbox core runtime
        if (
          args.path === 'react' ||
          args.path === 'react-dom' ||
          args.path === 'react-dom/client' ||
          args.path === 'react/jsx-runtime' ||
          args.path === 'react/jsx-dev-runtime'
        ) {
          return {
            path: SANDBOX_EXTERNAL_MAP[args.path]!,
            namespace: 'brick-sandbox-dep',
          };
        }

        if (fromNpmPool) {
          // Let esbuild resolve normal internal imports inside installed npm-pool packages
          return null;
        }

        // Virtual ./schema resolution for entry TSX
        if (/^\.\/schema(\.(js|ts))?$/.test(args.path)) {
          return {
            path: 'virtual-schema.ts',
            namespace: 'brick-virtual',
          };
        }

        // Block ALL other relative / absolute filesystem paths (`./foo`, `../secret`, `/etc/passwd`)
        if (args.path.startsWith('.') || args.path.startsWith('/') || /^[a-zA-Z]:\\/.test(args.path)) {
          return {
            errors: [
              {
                text: `安全策略拦截了非法本地路径导入 "${args.path}"（仅允许导入 ./schema）`,
              },
            ],
          };
        }

        const mapped =
          SANDBOX_EXTERNAL_MAP[args.path] ??
          (BASE_UI_SUBPATH_RE.test(args.path) ? '@base-ui/react' : undefined);
        if (mapped) {
          return {
            path: mapped,
            namespace: 'brick-sandbox-dep',
          };
        }

        if (
          npmPoolWorkspaceDir &&
          isAllowedExternalPackageImport(args.path, extraAllowedPackages)
        ) {
          const resolved = await build.resolve(args.path, {
            resolveDir: npmPoolWorkspaceDir,
            kind: args.kind,
            pluginData: { resolvingPool: true },
          });
          if (resolved.errors.length === 0 && resolved.path) {
            return { path: resolved.path };
          }
          return {
            errors: [
              {
                text: `无法在外部依赖池中解析模块 "${args.path}"，请确认该包已正确安装`,
              },
            ],
          };
        }

        return {
          errors: [
            {
              text: `编译阶段拦截到未在白名单或依赖池内的模块 "${args.path}"`,
            },
          ],
        };
      });

      build.onLoad({ filter: /^virtual-schema\.ts$/, namespace: 'brick-virtual' }, () => ({
        contents: schemaSource,
        loader: 'ts',
      }));

      build.onLoad({ filter: /.*/, namespace: 'brick-sandbox-dep' }, (args) => ({
        contents: `module.exports = globalThis.__BRICK_DEPS__[${JSON.stringify(args.path)}];`,
        loader: 'js',
      }));
    },
  };
}

/**
 * Bundles an uploaded custom Brick component (`index.tsx` + virtual `./schema.ts`)
 * into a compact, zero-network IIFE module targeting our null-origin iframe sandbox.
 */
export async function buildSandboxComponentBundle(params: {
  componentSource: string;
  schemaSource: string;
  componentName: string;
  extraAllowedPackages?: ReadonlySet<string>;
  npmPoolWorkspaceDir?: string;
}): Promise<BundleBuildResult> {
  const hasExternalDeps = Boolean(params.extraAllowedPackages && params.extraAllowedPackages.size > 0);
  const sizeCeiling = hasExternalDeps ? MAX_EXTERNAL_BUNDLE_SIZE_BYTES : MAX_BUNDLE_SIZE_BYTES;

  try {
    const outDir = '/virtual-sandbox-out';
    const res = await esbuild({
      stdin: {
        contents: params.componentSource,
        loader: 'tsx',
        sourcefile: `${params.componentName}.tsx`,
      },
      bundle: true,
      write: false,
      outdir: outDir,
      entryNames: 'bundle',
      minify: true,
      format: 'iife',
      globalName: '__BRICK_USER_MODULE__',
      platform: 'browser',
      target: ['es2020'],
      jsx: 'automatic',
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
      plugins: [
        createSandboxVirtualPlugin({
          schemaSource: params.schemaSource,
          extraAllowedPackages: params.extraAllowedPackages,
          npmPoolWorkspaceDir: params.npmPoolWorkspaceDir,
        }),
      ],
      logLevel: 'silent',
    });

    const jsFile = res.outputFiles?.find((f) => f.path.endsWith('.js')) ?? res.outputFiles?.[0];
    const cssFile = res.outputFiles?.find((f) => f.path.endsWith('.css'));
    const bundleCode = jsFile?.text ?? '';
    const extractedCss = cssFile?.text ?? '';
    const bundleSizeBytes = Buffer.byteLength(bundleCode, 'utf8');

    if (!bundleCode) {
      return {
        ok: false,
        bundleCode: '',
        extractedCss: '',
        bundleSizeBytes: 0,
        errors: ['esbuild 编译产物为空'],
      };
    }

    if (bundleSizeBytes > sizeCeiling) {
      return {
        ok: false,
        bundleCode: '',
        extractedCss: '',
        bundleSizeBytes,
        errors: [
          `编译后组件体积 ${(bundleSizeBytes / 1024).toFixed(1)} KB 超过上限 ${(sizeCeiling / 1024).toFixed(0)} KB，请按需导入子组件或精简代码。`,
        ],
      };
    }

    // Suppress unused imports if any
    void dirname;
    void join;

    return {
      ok: true,
      bundleCode,
      extractedCss,
      bundleSizeBytes,
      errors: [],
    };
  } catch (err: any) {
    const esbuildErrors: string[] = Array.isArray(err?.errors)
      ? err.errors.map((e: any) => {
          const loc = e.location ? `${e.location.file}:${e.location.line}:${e.location.column} ` : '';
          return `${loc}${e.text}`;
        })
      : [err?.message || String(err)];

    return {
      ok: false,
      bundleCode: '',
      extractedCss: '',
      bundleSizeBytes: 0,
      errors: esbuildErrors,
    };
  }
}
