import { createHash } from 'node:crypto';
import type { BrickMeta, CustomBrickCompliance, FieldHint } from '@brick/spec';
import { auditBrickSources } from './ast-audit.js';
import { buildSandboxComponentBundle } from './bundle-builder.js';
import { compileComponentTailwindCss } from './css-compiler.js';
import { runOxlintCheck } from './oxlint-runner.js';
import { extractSchemaContract } from './schema-extractor.js';
import { runBrickTypecheck } from './typecheck-runner.js';

export interface CompileBrickInput {
  schemaSource: string;
  componentSource: string;
  workspaceRoot: string;
  skipOxlint?: boolean;
  skipTypecheck?: boolean;
  extraAllowedPackages?: ReadonlySet<string>;
  npmPoolWorkspaceDir?: string;
}

export interface CompileBrickDiagnostics {
  importErrors: string[];
  securityErrors: string[];
  contractErrors: string[];
  oxlintPassed: boolean;
  oxlintOutput: string;
  typecheckErrors: string[];
  schemaErrors: string[];
  buildErrors: string[];
  warnings: string[];
}

export interface CompileBrickResult {
  ok: boolean;
  compileTimeMs: number;
  meta?: BrickMeta;
  propsJsonSchema?: Record<string, unknown>;
  defaultProps?: Record<string, unknown>;
  fieldHints?: Record<string, FieldHint>;
  bundleCode?: string;
  styleCss?: string;
  bundleSizeBytes: number;
  integritySha256?: string;
  bundleSha256?: string;
  usesBaseUi: boolean;
  usesMotion: boolean;
  detectedImports: {
    schema: string[];
    component: string[];
  };
  diagnostics: CompileBrickDiagnostics;
  compliance: CustomBrickCompliance;
}

function buildComplianceSummary(params: {
  astPassed: boolean;
  importOk: boolean;
  securityOk: boolean;
  contractOk: boolean;
  oxlintOk: boolean;
  typecheckOk: boolean;
  schemaOk: boolean;
  bundleOk: boolean;
  bundleSizeBytes: number;
}): CustomBrickCompliance {
  const checks = [
    {
      rule: '依赖白名单校验 (AST)',
      passed: params.importOk,
      detail: params.importOk
        ? '仅使用受信任的白名单依赖（react / lucide-react / @base-ui/react / cva / tailwind-merge / motion/react / @brick/spec / zod）'
        : '存在未授权外部包或非法相对导入',
    },
    {
      rule: '安全沙箱与零注入审计',
      passed: params.securityOk,
      detail: params.securityOk
        ? '无 eval / Function / Cookie / 裸 fetch / XSS / 越权全局访问'
        : '检测到危险 API 或潜在沙箱逃逸代码',
    },
    {
      rule: 'Oxlint + TypeScript 类型门禁',
      passed: params.oxlintOk && params.typecheckOk,
      detail:
        params.oxlintOk && params.typecheckOk
          ? 'Oxlint 静态分析、React Hooks 与 TS 类型检查 0 错误'
          : !params.oxlintOk
            ? 'Oxlint 静态检查未通过'
            : 'TypeScript 语义类型检查未通过',
    },
    {
      rule: 'Zod Schema 与 Brick 契约',
      passed: params.contractOk && params.schemaOk,
      detail:
        params.contractOk && params.schemaOk
          ? '已继承 baseBrickPropsSchema，完整支持多端显隐、按钮/数字色与 API 数据绑定'
          : 'Schema 导出或组件协议契约不完整',
    },
    {
      rule: 'esbuild + Tailwind v4 产物构建',
      passed: params.bundleOk,
      detail: params.bundleOk
        ? `独立沙箱产物构建成功 (${(params.bundleSizeBytes / 1024).toFixed(1)} KB)`
        : 'TSX/CSS 编译未通过或产物体积超限',
    },
  ];

  return {
    passed: params.astPassed && params.oxlintOk && params.typecheckOk && params.schemaOk && params.bundleOk,
    checks,
  };
}

/**
 * Full 4-stage automated compliance & compilation pipeline for real React/TSX custom bricks:
 * 1. TypeScript AST import whitelist + security rules + Brick contract checks
 * 2. Workspace Oxlint static & React Hooks verification
 * 3. Isolated Node `vm` schema extraction (`BrickMeta` + JSON Schema + `defaultProps`)
 * 4. `esbuild` sandbox bundle + Tailwind CSS v4 incremental stylesheet + SHA-256 integrity hash
 */
export async function compileBrickComponent(input: CompileBrickInput): Promise<CompileBrickResult> {
  const startedAt = Date.now();
  const ast = auditBrickSources({
    schemaSource: input.schemaSource,
    componentSource: input.componentSource,
    extraAllowedPackages: input.extraAllowedPackages,
  });

  const importOk = ast.importErrors.length === 0;
  const securityOk = ast.securityErrors.length === 0;

  // Short-circuit before spawning oxlint subprocess when AST security/import checks fail
  const oxlint =
    input.skipOxlint || !importOk || !securityOk
      ? { passed: importOk && securityOk, output: importOk && securityOk ? 'Oxlint skipped by caller option.' : '因前置安全或依赖审计未通过，跳过 Oxlint 检查。' }
      : await runOxlintCheck({
          schemaSource: input.schemaSource,
          componentSource: input.componentSource,
          workspaceRoot: input.workspaceRoot,
        });

  // Stage 1.5: TypeScript typecheck (only when imports & security pass)
  const typecheck =
    input.skipTypecheck || !importOk || !securityOk
      ? { passed: true, errors: [] as string[] }
      : runBrickTypecheck({
          schemaSource: input.schemaSource,
          componentSource: input.componentSource,
          workspaceRoot: input.workspaceRoot,
          npmPoolWorkspaceDir: input.npmPoolWorkspaceDir,
          extraAllowedPackages: input.extraAllowedPackages,
        });

  // Stage 2: Only evaluate schema.ts in isolated child process if AST import + security audit passed!
  const schemaErrors: string[] = [];
  let extractedSchema: Awaited<ReturnType<typeof extractSchemaContract>> | null = null;
  if (importOk && securityOk) {
    extractedSchema = await extractSchemaContract(input.schemaSource);
    if (!extractedSchema.ok) {
      schemaErrors.push(...extractedSchema.errors);
    }
  } else {
    schemaErrors.push('因前置安全或依赖白名单检查未通过，已跳过 Schema 求值阶段。');
  }

  // Verify exported component name matches meta.name (or default export exists)
  const buildErrors: string[] = [...typecheck.errors];
  if (extractedSchema?.ok && extractedSchema.meta) {
    const targetName = extractedSchema.meta.name;
    const hasNamed = ast.exportedComponentNames.includes(targetName);
    const hasDefault = /export\s+default\b/.test(input.componentSource);
    if (!hasNamed && !hasDefault) {
      ast.contractErrors.push(
        `index.tsx 必须导出名为 "${targetName}" 的具名组件（与 schema.ts 中 meta.name 一致）或 default 导出。`,
      );
    }
  }

  const finalContractOk = ast.contractErrors.length === 0;
  const schemaOk = Boolean(extractedSchema?.ok);

  // Stage 3: Build sandbox bundle + Tailwind v4 CSS only when security, imports, contract, oxlint, typecheck, and schema pass
  let bundleCode: string | undefined;
  let styleCss: string | undefined;
  let bundleSizeBytes = 0;
  let integritySha256: string | undefined;
  let bundleSha256: string | undefined;
  let bundleOk = false;

  if (importOk && securityOk && finalContractOk && oxlint.passed && typecheck.passed && schemaOk && extractedSchema?.meta) {
    const [bundleRes, cssRes] = await Promise.all([
      buildSandboxComponentBundle({
        componentSource: input.componentSource,
        schemaSource: input.schemaSource,
        componentName: extractedSchema.meta.name,
        extraAllowedPackages: input.extraAllowedPackages,
        npmPoolWorkspaceDir: input.npmPoolWorkspaceDir,
      }),
      compileComponentTailwindCss({
        componentSource: input.componentSource,
        workspaceRoot: input.workspaceRoot,
      }).catch((err: any) => ({
        css: '',
        candidateCount: 0,
        error: err?.message || String(err),
      })),
    ]);

    if (!bundleRes.ok) {
      buildErrors.push(...bundleRes.errors);
    } else {
      bundleCode = bundleRes.bundleCode;
      bundleSizeBytes = bundleRes.bundleSizeBytes;
      styleCss = bundleRes.extractedCss
        ? `${cssRes.css}\n/* external-package-styles */\n${bundleRes.extractedCss}`
        : cssRes.css;
      if ('error' in cssRes && cssRes.error) {
        ast.warnings.push(`Tailwind CSS 增量编译降级：${cssRes.error}`);
      }
      bundleSha256 = createHash('sha256').update(bundleCode).digest('hex');
      integritySha256 = createHash('sha256')
        .update(input.schemaSource)
        .update('\n---\n')
        .update(input.componentSource)
        .update('\n---\n')
        .update(bundleCode)
        .digest('hex');
      bundleOk = true;
    }
  }

  const compliance = buildComplianceSummary({
    astPassed: importOk && securityOk && finalContractOk,
    importOk,
    securityOk,
    contractOk: finalContractOk,
    oxlintOk: oxlint.passed,
    typecheckOk: typecheck.passed,
    schemaOk,
    bundleOk,
    bundleSizeBytes,
  });

  return {
    ok: compliance.passed,
    compileTimeMs: Date.now() - startedAt,
    meta: extractedSchema?.meta,
    propsJsonSchema: extractedSchema?.propsJsonSchema,
    defaultProps: extractedSchema?.defaultProps,
    fieldHints: extractedSchema?.fieldHints,
    bundleCode,
    styleCss,
    bundleSizeBytes,
    integritySha256,
    bundleSha256,
    usesBaseUi: ast.usesBaseUi,
    usesMotion: ast.usesMotion,
    detectedImports: ast.detectedImports,
    diagnostics: {
      importErrors: ast.importErrors,
      securityErrors: ast.securityErrors,
      contractErrors: ast.contractErrors,
      oxlintPassed: oxlint.passed,
      oxlintOutput: oxlint.output,
      typecheckErrors: typecheck.errors,
      schemaErrors,
      buildErrors,
      warnings: ast.warnings,
    },
    compliance,
  };
}
