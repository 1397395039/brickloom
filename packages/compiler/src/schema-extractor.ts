import vm from 'node:vm';
import { build as esbuild } from 'esbuild';
import { z } from 'zod';
import * as brickSpec from '@brick/spec';
import {
  BrickCategorySchema,
  brickToJsonSchema,
  type BrickCatalogEntry,
  type BrickMeta,
  type FieldHint,
} from '@brick/spec';

export interface ExtractedSchemaResult {
  ok: boolean;
  meta?: BrickMeta;
  propsJsonSchema?: Record<string, unknown>;
  defaultProps?: Record<string, unknown>;
  fieldHints?: Record<string, FieldHint>;
  errors: string[];
}

function isCatalogEntryCandidate(val: unknown): val is BrickCatalogEntry {
  if (!val || typeof val !== 'object') return false;
  const obj = val as Record<string, unknown>;
  return (
    typeof obj.meta === 'object' &&
    obj.meta !== null &&
    typeof (obj.meta as Record<string, unknown>).name === 'string' &&
    obj.propsSchema instanceof z.ZodObject
  );
}

function safeSchemaRequire(id: string) {
  if (id === 'zod') return { z, default: z, ...z };
  if (id === '@brick/spec') return brickSpec;
  throw new Error(`schema.ts 沙箱拒绝加载外部模块: ${id}`);
}

/**
 * Compiles `schema.ts` with esbuild and evaluates it inside a locked-down Node `vm.Context`
 * (zero fs/net/process/timer access, 1000ms CPU timeout, strictly whitelisted `zod` & `@brick/spec`)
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
        resolveDir: process.cwd(),
        sourcefile: 'schema.ts',
      },
      bundle: true,
      write: false,
      format: 'cjs',
      platform: 'neutral',
      target: 'es2022',
      external: ['zod', '@brick/spec'],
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

  const exportsObj: Record<string, unknown> = {};
  const moduleObj = { exports: exportsObj };

  const sandbox = Object.create(null);
  sandbox.exports = exportsObj;
  sandbox.module = moduleObj;
  sandbox.require = safeSchemaRequire;
  sandbox.Object = Object;
  sandbox.Array = Array;
  sandbox.String = String;
  sandbox.Number = Number;
  sandbox.Boolean = Boolean;
  sandbox.RegExp = RegExp;
  sandbox.Date = Date;
  sandbox.Math = Math;
  sandbox.JSON = JSON;
  sandbox.Map = Map;
  sandbox.Set = Set;
  sandbox.Error = Error;
  sandbox.TypeError = TypeError;

  const context = vm.createContext(sandbox, {
    codeGeneration: { strings: false, wasm: false },
  });

  try {
    const script = new vm.Script(compiledCode, { filename: 'brick-schema-sandbox.cjs' });
    script.runInContext(context, { timeout: 1000 });
  } catch (err: any) {
    errors.push(`schema.ts 沙箱求值失败：${err?.message || String(err)}`);
    return { ok: false, errors };
  }

  const modExports = moduleObj.exports as Record<string, unknown>;
  let foundEntry: BrickCatalogEntry | null = null;
  let fallbackZodSchema: z.ZodObject<any> | null = null;

  for (const val of Object.values(modExports)) {
    if (isCatalogEntryCandidate(val)) {
      foundEntry = val;
      break;
    }
    if (val instanceof z.ZodObject && !fallbackZodSchema) {
      fallbackZodSchema = val;
    }
  }

  if (!foundEntry) {
    errors.push(
      fallbackZodSchema
        ? 'schema.ts 导出了 Zod Schema，但缺少标准的 BrickCatalogEntry 导出（需包含 meta、propsSchema、defaultProps）。'
        : 'schema.ts 未导出有效的 BrickCatalogEntry（需包含 meta、propsSchema、defaultProps）。',
    );
    return { ok: false, errors };
  }

  const rawMeta = foundEntry.meta;
  if (!/^[A-Z][a-zA-Z0-9]{2,40}$/.test(rawMeta.name ?? '')) {
    errors.push(`组件英文名 "${rawMeta.name}" 非法，必须为 3-41 位大驼峰格式（如 FlashSaleCard）。`);
  }
  if (!rawMeta.label || rawMeta.label.trim().length === 0 || rawMeta.label.length > 24) {
    errors.push('meta.label 必须为 1-24 字的中文/展示名称。');
  }
  const catCheck = BrickCategorySchema.safeParse(rawMeta.category ?? 'info');
  if (!catCheck.success) {
    errors.push(`meta.category "${String(rawMeta.category)}" 不在合法枚举范围内。`);
  }

  const shapeKeys = Object.keys(foundEntry.propsSchema.shape ?? {});
  for (const requiredBaseKey of ['visibility', 'buttonBgColor', 'buttonTextColor', 'numberColor']) {
    if (!shapeKeys.includes(requiredBaseKey)) {
      errors.push(`propsSchema 缺少基础协议字段 "${requiredBaseKey}"，请确保使用 baseBrickPropsSchema.extend(...)。`);
    }
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  let normalizedDefaults: Record<string, unknown>;
  try {
    normalizedDefaults = foundEntry.propsSchema.parse(foundEntry.defaultProps ?? {}) as Record<string, unknown>;
  } catch (err: any) {
    errors.push(`defaultProps 未通过 propsSchema 校验：${err?.message || String(err)}`);
    return { ok: false, errors };
  }

  if (/<script|javascript:|onerror=/i.test(JSON.stringify(normalizedDefaults))) {
    errors.push('defaultProps 中检测到疑似危险脚本或 XSS 字符串，已被拦截。');
    return { ok: false, errors };
  }

  const meta: BrickMeta = {
    name: rawMeta.name,
    label: rawMeta.label.trim(),
    category: catCheck.data!,
    description: (rawMeta.description || `${rawMeta.label} 自定义营销组件`).slice(0, 160),
    tags: Array.isArray(rawMeta.tags) ? rawMeta.tags.map(String).slice(0, 8) : [],
    supportedViewports:
      Array.isArray(rawMeta.supportedViewports) && rawMeta.supportedViewports.length > 0
        ? rawMeta.supportedViewports.filter((v): v is 'h5' | 'pc' => v === 'h5' || v === 'pc')
        : ['h5', 'pc'],
    maxPerPage: typeof rawMeta.maxPerPage === 'number' ? rawMeta.maxPerPage : undefined,
    mustBeLast: Boolean(rawMeta.mustBeLast),
    isConversionBlock: Boolean(rawMeta.isConversionBlock),
  };

  const propsJsonSchema = brickToJsonSchema({
    meta,
    propsSchema: foundEntry.propsSchema,
    defaultProps: normalizedDefaults,
    fieldHints: foundEntry.fieldHints,
  });

  return {
    ok: true,
    meta,
    propsJsonSchema,
    defaultProps: normalizedDefaults,
    fieldHints: foundEntry.fieldHints ?? {},
    errors: [],
  };
}
