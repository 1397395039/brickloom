import { build as esbuild, type Plugin } from 'esbuild';

export const MAX_BUNDLE_SIZE_BYTES = 250 * 1024;

const SANDBOX_EXTERNAL_MAP: Record<string, string> = {
  react: 'react',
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
  bundleSizeBytes: number;
  errors: string[];
}

function createSandboxVirtualPlugin(schemaSource: string): Plugin {
  return {
    name: 'brick-sandbox-virtual',
    setup(build) {
      build.onResolve({ filter: /^\.\/schema(\.(js|ts))?$/ }, () => ({
        path: 'virtual-schema.ts',
        namespace: 'brick-virtual',
      }));

      build.onLoad({ filter: /^virtual-schema\.ts$/, namespace: 'brick-virtual' }, () => ({
        contents: schemaSource,
        loader: 'ts',
      }));

      build.onResolve({ filter: /^[^./]/ }, (args) => {
        const mapped =
          SANDBOX_EXTERNAL_MAP[args.path] ??
          (BASE_UI_SUBPATH_RE.test(args.path) ? '@base-ui/react' : undefined);
        if (!mapped) {
          return {
            errors: [
              {
                text: `编译阶段拦截到未在白名单内的依赖 "${args.path}"`,
              },
            ],
          };
        }
        return {
          path: mapped,
          namespace: 'brick-sandbox-dep',
        };
      });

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
}): Promise<BundleBuildResult> {
  try {
    const res = await esbuild({
      stdin: {
        contents: params.componentSource,
        loader: 'tsx',
        resolveDir: process.cwd(),
        sourcefile: `${params.componentName}.tsx`,
      },
      bundle: true,
      write: false,
      minify: true,
      format: 'iife',
      globalName: '__BRICK_USER_MODULE__',
      platform: 'browser',
      target: ['es2020'],
      jsx: 'automatic',
      plugins: [createSandboxVirtualPlugin(params.schemaSource)],
      logLevel: 'silent',
    });

    const bundleCode = res.outputFiles?.[0]?.text ?? '';
    const bundleSizeBytes = Buffer.byteLength(bundleCode, 'utf8');

    if (!bundleCode) {
      return {
        ok: false,
        bundleCode: '',
        bundleSizeBytes: 0,
        errors: ['esbuild 编译产物为空'],
      };
    }

    if (bundleSizeBytes > MAX_BUNDLE_SIZE_BYTES) {
      return {
        ok: false,
        bundleCode: '',
        bundleSizeBytes,
        errors: [
          `编译后组件体积 ${(bundleSizeBytes / 1024).toFixed(1)} KB 超过上限 ${(MAX_BUNDLE_SIZE_BYTES / 1024).toFixed(0)} KB，请精简代码或移除内联大数据。`,
        ],
      };
    }

    return {
      ok: true,
      bundleCode,
      bundleSizeBytes,
      errors: [],
    };
  } catch (err: any) {
    const detail = Array.isArray(err?.errors)
      ? err.errors.map((e: any) => `${e.location ? `L${e.location.line}: ` : ''}${e.text}`).join('\n')
      : err?.message || String(err);
    return {
      ok: false,
      bundleCode: '',
      bundleSizeBytes: 0,
      errors: [`TSX 编译失败：${detail}`],
    };
  }
}
