import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import ts from 'typescript';

export interface TypecheckRunResult {
  passed: boolean;
  errors: string[];
}

const sourceFileCache = new Map<string, ts.SourceFile>();

function getCachedRealSourceFile(
  fileName: string,
  languageVersion: ts.ScriptTarget | ts.CreateSourceFileOptions,
): ts.SourceFile | undefined {
  const cached = sourceFileCache.get(fileName);
  if (cached) return cached;
  const text = ts.sys.readFile(fileName);
  if (text === undefined) return undefined;
  const sf = ts.createSourceFile(fileName, text, languageVersion, true);
  if (sourceFileCache.size < 1500) {
    sourceFileCache.set(fileName, sf);
  }
  return sf;
}

/**
 * Runs an in-memory TypeScript semantic & syntactic typecheck over candidate `schema.ts` + `index.tsx`
 * so broken props types, undefined identifiers, or invalid Base UI / React JSX usages fail fast
 * before esbuild strips types.
 */
export function runBrickTypecheck(params: {
  schemaSource: string;
  componentSource: string;
  workspaceRoot: string;
  npmPoolWorkspaceDir?: string;
  extraAllowedPackages?: ReadonlySet<string>;
}): TypecheckRunResult {
  // Resolve from packages/bricks (which has @base-ui/react, lucide-react, react, @brick/spec, zod, cva, tailwind-merge)
  const bricksDir = resolve(params.workspaceRoot, 'packages/bricks');
  const virtualBaseDir = existsSync(bricksDir) ? join(bricksDir, '__brick_virtual__') : join(params.workspaceRoot, '__brick_virtual__');
  const schemaPath = join(virtualBaseDir, 'schema.ts');
  const compPath = join(virtualBaseDir, 'index.tsx');

  const virtualFiles = new Map<string, string>([
    [schemaPath, params.schemaSource],
    [compPath, params.componentSource],
  ]);

  const poolNodeModules = params.npmPoolWorkspaceDir
    ? resolve(params.npmPoolWorkspaceDir, 'node_modules')
    : undefined;

  const targetedPoolPaths: Record<string, string[]> = {};
  if (poolNodeModules && existsSync(poolNodeModules) && params.extraAllowedPackages?.size) {
    for (const pkg of params.extraAllowedPackages) {
      targetedPoolPaths[pkg] = [join(poolNodeModules, pkg)];
      targetedPoolPaths[`${pkg}/*`] = [join(poolNodeModules, pkg, '*')];
    }
  }

  const compilerOptions: ts.CompilerOptions = {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    allowImportingTsExtensions: true,
    jsx: ts.JsxEmit.ReactJSX,
    strict: false,
    noEmit: true,
    skipLibCheck: true,
    esModuleInterop: true,
    allowSyntheticDefaultImports: true,
    isolatedModules: true,
    resolveJsonModule: true,
    types: [],
    ...(Object.keys(targetedPoolPaths).length > 0
      ? {
          baseUrl: virtualBaseDir,
          paths: targetedPoolPaths,
        }
      : {}),
  };

  const baseHost = ts.createCompilerHost(compilerOptions);
  const host: ts.CompilerHost = {
    ...baseHost,
    getCurrentDirectory: () => dirname(virtualBaseDir),
    directoryExists: (dir) => dir === virtualBaseDir || Boolean(baseHost.directoryExists?.(dir)),
    fileExists: (fileName) => virtualFiles.has(fileName) || baseHost.fileExists(fileName),
    readFile: (fileName) => virtualFiles.get(fileName) ?? baseHost.readFile(fileName),
    realpath: (path) => (virtualFiles.has(path) || path === virtualBaseDir ? path : baseHost.realpath?.(path) ?? path),
    getSourceFile: (fileName, languageVersion) => {
      const virtualContent = virtualFiles.get(fileName);
      if (virtualContent !== undefined) {
        return ts.createSourceFile(
          fileName,
          virtualContent,
          languageVersion,
          true,
          fileName.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
        );
      }
      return getCachedRealSourceFile(fileName, languageVersion);
    },
    writeFile: () => {},
  };

  const program = ts.createProgram([schemaPath, compPath], compilerOptions, host);
  const diagnostics = [
    ...program.getSyntacticDiagnostics(program.getSourceFile(schemaPath)),
    ...program.getSyntacticDiagnostics(program.getSourceFile(compPath)),
    ...program.getSemanticDiagnostics(program.getSourceFile(schemaPath)),
    ...program.getSemanticDiagnostics(program.getSourceFile(compPath)),
  ];

  const errors: string[] = [];
  for (const d of diagnostics) {
    if (d.category !== ts.DiagnosticCategory.Error) continue;
    // Ignore missing declaration file error for optional external packages like motion/react if not installed in bricks
    if (d.code === 2307 && /motion\/react/.test(ts.flattenDiagnosticMessageText(d.messageText, ' '))) {
      continue;
    }
    const fileLabel = d.file?.fileName === schemaPath ? 'schema.ts' : d.file?.fileName === compPath ? 'index.tsx' : 'ts';
    const pos =
      d.file && typeof d.start === 'number'
        ? d.file.getLineAndCharacterOfPosition(d.start)
        : null;
    const loc = pos ? `${fileLabel}:${pos.line + 1}:${pos.character + 1}` : fileLabel;
    const msg = ts.flattenDiagnosticMessageText(d.messageText, ' ');
    errors.push(`${loc} TS${d.code}: ${msg}`);
  }

  return {
    passed: errors.length === 0,
    errors,
  };
}
