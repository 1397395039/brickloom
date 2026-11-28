import { resolve } from 'node:path';
import { compile as compileTailwind } from '@tailwindcss/node';
import { Scanner } from '@tailwindcss/oxide';

type TailwindCompiler = Awaited<ReturnType<typeof compileTailwind>>;

const compilerCache = new Map<string, Promise<TailwindCompiler>>();

const BASELINE_UTILITY_CANDIDATES = [
  'block',
  'hidden',
  'md:block',
  'md:hidden',
  '@container',
  'min-w-0',
  'w-full',
  'box-border',
];

function getCachedCompiler(workspaceRoot: string): Promise<TailwindCompiler> {
  let cached = compilerCache.get(workspaceRoot);
  if (!cached) {
    cached = compileTailwind('@import "tailwindcss";', {
      base: resolve(workspaceRoot, 'apps/studio'),
      onDependency() {},
    });
    compilerCache.set(workspaceRoot, cached);
    cached.catch(() => {
      compilerCache.delete(workspaceRoot);
    });
  }
  return cached;
}

/**
 * Incrementally extracts every Tailwind CSS v4 utility class (including arbitrary values
 * and `@container` variants) used inside an uploaded component's `index.tsx` and compiles
 * a self-contained CSS stylesheet injected directly into the component's sandbox iframe.
 */
export async function compileComponentTailwindCss(params: {
  componentSource: string;
  workspaceRoot: string;
}): Promise<{ css: string; candidateCount: number }> {
  const scanner = new Scanner({});
  const scanned = scanner.scanFiles([
    { content: params.componentSource, extension: 'tsx' },
  ]);

  const candidates = Array.from(new Set([...BASELINE_UTILITY_CANDIDATES, ...scanned]));
  const compiler = await getCachedCompiler(params.workspaceRoot);
  const rawCss = compiler.build(candidates);

  const resetPrefix = `html,body{margin:0;padding:0;background:transparent;color:var(--brick-text,#0D0F12);font-family:var(--brick-font-body,system-ui,sans-serif);-webkit-font-smoothing:antialiased;overflow-x:hidden;}\n`;
  return {
    css: `${resetPrefix}${rawCss}`,
    candidateCount: candidates.length,
  };
}
