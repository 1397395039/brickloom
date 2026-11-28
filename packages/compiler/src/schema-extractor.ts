import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { build as esbuild } from 'esbuild';
import { BrickCategorySchema, type BrickMeta, type FieldHint } from '@brick/spec';

export interface ExtractedSchemaResult {
  ok: boolean;
  meta?: BrickMeta;
  propsJsonSchema?: Record<string, unknown>;
  defaultProps?: Record<string, unknown>;
  fieldHints?: Record<string, FieldHint>;
  errors: string[];
}

const requireFromHere = createRequire(import.meta.url);

/**
 * Isolated disposable child-process script:
 * 1. Loads ONLY the resolved `zod` and `@brick/spec` modules.
 * 2. Locks down `Module._load`, strips `process.env`, and blocks native/process escape hatches.
 * 3. Evaluates compiled `schema.ts` inside a clean `vm.Context` without injecting host constructors.
 * 4. Extracts and returns pure JSON `meta`, `propsJsonSchema`, `defaultProps`, and `fieldHints`.
 */
const ISOLATED_SCHEMA_RUNNER = `
const fs = require('node:fs');
const vm = require('node:vm');
const Module = require('node:module');

(async () => {
  const input = JSON.parse(fs.readFileSync(0, 'utf8'));
  const zodMod = require(input.zodPath);
  const specMod = await import(input.specUrl);
  const z = zodMod.z || zodMod.default || zodMod;

  // Lock down module loader and process surface before executing untrusted schema code
  const origLoad = Module._load;
  Module._load = function blockedLoad(request) {
    throw new Error('Blocked module load inside isolated schema process: ' + request);
  };
  for (const k of Object.keys(process.env)) {
    delete process.env[k];
  }
  try { Object.defineProperty(process, 'binding', { value: () => { throw new Error('blocked'); } }); } catch {}
  try { Object.defineProperty(process, 'dlopen', { value: () => { throw new Error('blocked'); } }); } catch {}
  try { Object.defineProperty(process, 'getBuiltinModule', { value: () => { throw new Error('blocked'); } }); } catch {}

  const safeRequire = (id) => {
    if (id === 'zod') return { z, default: z, ...z };
    if (id === '@brick/spec') return specMod;
    throw new Error('schema.ts 沙箱拒绝加载外部模块: ' + id);
  };

  // Create exports/module inside the VM realm itself to avoid exposing host Object.prototype
  const sandbox = Object.create(null);
  const context = vm.createContext(sandbox, {
    codeGeneration: { strings: false, wasm: false },
  });
  const realmHolder = vm.runInContext('({ module: { exports: {} } })', context);
  sandbox.module = realmHolder.module;
  sandbox.exports = realmHolder.module.exports;
  sandbox.require = safeRequire;

  try {
    const script = new vm.Script(input.compiledCode, { filename: 'brick-schema-sandbox.cjs' });
    script.runInContext(context, { timeout: 1000 });
  } catch (err) {
    process.stdout.write(JSON.stringify({ ok: false, errors: ['schema.ts 沙箱求值失败：' + (err && err.message ? err.message : String(err))] }));
    process.exit(0);
  }

  const modExports = (realmHolder.module && realmHolder.module.exports) || {};
  let foundEntry = null;
  let fallbackZodSchema = null;

  for (const val of Object.values(modExports)) {
    if (
      val &&
      typeof val === 'object' &&
      val.meta &&
      typeof val.meta === 'object' &&
      typeof val.meta.name === 'string' &&
      val.propsSchema &&
      typeof val.propsSchema.parse === 'function' &&
      val.propsSchema.shape &&
      typeof val.propsSchema.shape === 'object'
    ) {
      foundEntry = val;
      break;
    }
    if (val && typeof val === 'object' && typeof val.parse === 'function' && val.shape && !fallbackZodSchema) {
      fallbackZodSchema = val;
    }
  }

  if (!foundEntry) {
    process.stdout.write(JSON.stringify({
      ok: false,
      errors: [
        fallbackZodSchema
          ? 'schema.ts 导出了 Zod Schema，但缺少标准的 BrickCatalogEntry 导出（需包含 meta、propsSchema、defaultProps）。'
          : 'schema.ts 未导出有效的 BrickCatalogEntry（需包含 meta、propsSchema、defaultProps）。',
      ],
    }));
    process.exit(0);
  }

  const errors = [];
  const rawMeta = foundEntry.meta;
  if (!/^[A-Z][a-zA-Z0-9]{2,40}$/.test(rawMeta.name || '')) {
    errors.push('组件英文名 "' + rawMeta.name + '" 非法，必须为 3-41 位大驼峰格式（如 FlashSaleCard）。');
  }
  if (!rawMeta.label || String(rawMeta.label).trim().length === 0 || String(rawMeta.label).length > 24) {
    errors.push('meta.label 必须为 1-24 字的中文/展示名称。');
  }

  const shapeKeys = Object.keys(foundEntry.propsSchema.shape || {});
  for (const requiredBaseKey of ['visibility', 'buttonBgColor', 'buttonTextColor', 'numberColor']) {
    if (!shapeKeys.includes(requiredBaseKey)) {
      errors.push('propsSchema 缺少基础协议字段 "' + requiredBaseKey + '"，请确保使用 baseBrickPropsSchema.extend(...)。');
    }
  }

  if (errors.length > 0) {
    process.stdout.write(JSON.stringify({ ok: false, errors }));
    process.exit(0);
  }

  let normalizedDefaults;
  try {
    normalizedDefaults = foundEntry.propsSchema.parse(foundEntry.defaultProps || {});
  } catch (err) {
    process.stdout.write(JSON.stringify({ ok: false, errors: ['defaultProps 未通过 propsSchema 校验：' + (err && err.message ? err.message : String(err))] }));
    process.exit(0);
  }

  if (/<script|javascript:|onerror=/i.test(JSON.stringify(normalizedDefaults))) {
    process.stdout.write(JSON.stringify({ ok: false, errors: ['defaultProps 中检测到疑似危险脚本或 XSS 字符串，已被拦截。'] }));
    process.exit(0);
  }

  const propsJsonSchema = specMod.brickToJsonSchema({
    meta: rawMeta,
    propsSchema: foundEntry.propsSchema,
    defaultProps: normalizedDefaults,
    fieldHints: foundEntry.fieldHints,
  });

  // Suppress unused origLoad lint
  void origLoad;
  process.stdout.write(JSON.stringify({
    ok: true,
    rawMeta,
    propsJsonSchema,
    defaultProps: normalizedDefaults,
    fieldHints: foundEntry.fieldHints || {},
    errors: [],
  }));
})().catch((err) => {
  process.stdout.write(JSON.stringify({ ok: false, errors: ['schema.ts 隔离进程执行异常：' + (err && err.message ? err.message : String(err))] }));
  process.exit(0);
});
`;

async function runIsolatedSchemaChild(payload: {
  compiledCode: string;
  zodPath: string;
  specUrl: string;
}): Promise<any> {
  return await new Promise((resolvePromise, rejectPromise) => {
    const child = spawn(process.execPath, ['--max-old-space-size=64', '-e', ISOLATED_SCHEMA_RUNNER], {
      env: { NODE_NO_WARNINGS: '1' },
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    let stdout = '';
    let stderr = '';
    let settled = false;

    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        child.kill('SIGKILL');
        rejectPromise(new Error('schema.ts 隔离求值超时 (2500ms)，已终止子进程'));
      }
    }, 2500);

    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString('utf8');
      if (stdout.length > 2 * 1024 * 1024 && !settled) {
        settled = true;
        clearTimeout(timer);
        child.kill('SIGKILL');
        rejectPromise(new Error('schema.ts 隔离进程输出超出 2MB 限制'));
      }
    });
    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8');
    });

    child.on('error', (err) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        rejectPromise(err);
      }
    });

    child.on('close', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (!stdout.trim()) {
        rejectPromise(new Error(`schema.ts 隔离进程异常退出 (code=${code}): ${stderr.trim() || '无输出'}`));
        return;
      }
      try {
        resolvePromise(JSON.parse(stdout));
      } catch {
        rejectPromise(new Error(`schema.ts 隔离进程返回非法 JSON: ${stdout.slice(0, 200)}`));
      }
    });

    child.stdin.end(JSON.stringify(payload));
  });
}

/**
 * Compiles `schema.ts` with esbuild and evaluates it inside an isolated disposable child process
 * (empty env, 64MB heap cap, blocked Module._load, 2.5s kill timeout, locked-down VM context)
 * to extract the component's real `BrickMeta`, JSON Schema, `defaultProps`, and `fieldHints`.
 */
export async function extractSchemaContract(schemaSource: string): Promise<ExtractedSchemaResult> {
  const errors: string[] = [];

  let compiledCode = '';
  try {
    const result = await esbuild({
      stdin: {
        contents: schemaSource,
        loader: 'ts',
        sourcefile: 'schema.ts',
      },
      bundle: true,
      write: false,
      format: 'cjs',
      platform: 'neutral',
      target: 'es2022',
      plugins: [
        {
          name: 'schema-strict-whitelist',
          setup(build) {
            build.onResolve({ filter: /.*/ }, (args) => {
              if (args.kind === 'entry-point') return null;
              if (args.path === 'zod' || args.path === '@brick/spec') {
                return { path: args.path, external: true };
              }
              return {
                errors: [{ text: `schema.ts 严禁导入非白名单路径 "${args.path}"（仅允许 zod 与 @brick/spec）` }],
              };
            });
          },
        },
      ],
      logLevel: 'silent',
    });
    compiledCode = result.outputFiles?.[0]?.text ?? '';
  } catch (err: any) {
    errors.push(`schema.ts 编译失败：${err?.message || String(err)}`);
    return { ok: false, errors };
  }

  if (!compiledCode) {
    errors.push('schema.ts 编译结果为空');
    return { ok: false, errors };
  }

  const specPath = requireFromHere.resolve('@brick/spec');
  const requireFromSpec = createRequire(specPath);
  const zodPath = requireFromSpec.resolve('zod');
  const specUrl = new URL(`file://${specPath}`).href;

  let childRes: any;
  try {
    childRes = await runIsolatedSchemaChild({ compiledCode, zodPath, specUrl });
  } catch (err: any) {
    errors.push(err?.message || String(err));
    return { ok: false, errors };
  }

  if (!childRes?.ok) {
    return {
      ok: false,
      errors: Array.isArray(childRes?.errors) && childRes.errors.length > 0 ? childRes.errors : ['schema.ts 求值失败'],
    };
  }

  const rawMeta = childRes.rawMeta as Record<string, any>;
  const catCheck = BrickCategorySchema.safeParse(rawMeta.category ?? 'info');
  if (!catCheck.success) {
    return {
      ok: false,
      errors: [`meta.category "${String(rawMeta.category)}" 不在合法枚举范围内。`],
    };
  }

  const meta: BrickMeta = {
    name: String(rawMeta.name),
    label: String(rawMeta.label).trim(),
    category: catCheck.data,
    description: String(rawMeta.description || `${rawMeta.label} 自定义营销组件`).slice(0, 160),
    tags: Array.isArray(rawMeta.tags) ? rawMeta.tags.map(String).slice(0, 8) : [],
    supportedViewports:
      Array.isArray(rawMeta.supportedViewports) && rawMeta.supportedViewports.length > 0
        ? rawMeta.supportedViewports.filter((v: unknown): v is 'h5' | 'pc' => v === 'h5' || v === 'pc')
        : ['h5', 'pc'],
    maxPerPage: typeof rawMeta.maxPerPage === 'number' ? rawMeta.maxPerPage : undefined,
    mustBeLast: Boolean(rawMeta.mustBeLast),
    isConversionBlock: Boolean(rawMeta.isConversionBlock),
    ...(Array.isArray(rawMeta.slotFields) && rawMeta.slotFields.length > 0
      ? { slotFields: rawMeta.slotFields.map(String) }
      : {}),
  };

  return {
    ok: true,
    meta,
    propsJsonSchema: childRes.propsJsonSchema,
    defaultProps: childRes.defaultProps,
    fieldHints: childRes.fieldHints ?? {},
    errors: [],
  };
}
