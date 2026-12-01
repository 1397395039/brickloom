import { z } from 'zod';

// ---------------------------------------------------------------------------
// Multi-Protocol Enterprise & Open-Standard API Runtime Engine
// Supports:
// - Auto-Detection (`auto`)
// - Google JSON Style Guide & AIP-193 (`google-json`)
// - Enterprise Status-Code Envelope (`enterprise-code`: code/errno/errCode + msg/message + data/result/rows/list)
// - Native REST / Raw JSON & RFC 9457 Problem Details (`rest-plain`)
// - JSend (`jsend`: status=success|fail|error + data)
// - JSON:API v1.0/v1.1 (`json-api`: data[].attributes + included + meta + errors)
// - GraphQL Over HTTP (`graphql`: data + errors + Relay edges/nodes)
// - Custom Path Mapping (`custom`: customAdapter dataPath/itemsPath/codePath/successValues/messagePath)
// ---------------------------------------------------------------------------

export const ApiResponseProtocolSchema = z.enum([
  'auto',
  'google-json',
  'enterprise-code',
  'rest-plain',
  'jsend',
  'json-api',
  'graphql',
  'custom',
]);
export type ApiResponseProtocol = z.infer<typeof ApiResponseProtocolSchema>;

export interface ApiProtocolMeta {
  id: ApiResponseProtocol;
  label: string;
  shortLabel: string;
  description: string;
  exampleShape: string;
}

export const API_PROTOCOL_CATALOG: readonly ApiProtocolMeta[] = [
  {
    id: 'auto',
    label: '智能自动识别（推荐）',
    shortLabel: 'Auto 智能识别',
    description: '自动识别国内大厂 code/msg/data、Google JSON、REST 直出、JSend、JSON:API 与 GraphQL 规范',
    exampleShape: '{ code: 0, data: {...} } / { apiVersion, data } / {...}',
  },
  {
    id: 'enterprise-code',
    label: '企业通用状态码规范（code/msg/data）',
    shortLabel: '企业 code/data',
    description: '国内互联网 / Spring / Go 微服务主流规范：支持 code/errno/errCode (0/200) + success + data/result/rows/list',
    exampleShape: '{ code: 0, msg: "ok", data: { ..., list: [] } }',
  },
  {
    id: 'google-json',
    label: 'Google JSON Style Guide / AIP-193',
    shortLabel: 'Google JSON',
    description: 'Google 标准协议：顶层 apiVersion + 二选一的 data 或 AIP-193 error 错误信封',
    exampleShape: '{ apiVersion: "1.0", data: { fields, items } }',
  },
  {
    id: 'rest-plain',
    label: '原生 REST / 直出 JSON & RFC 9457',
    shortLabel: 'REST 直出',
    description: 'GitHub / Stripe / FastAPI 风格：无外层包装直接返回业务对象或数组，错误遵循 RFC 9457 Problem Details',
    exampleShape: '{ headline: "...", products: [...] } 或 [ {...} ]',
  },
  {
    id: 'jsend',
    label: 'JSend 规范（status + data）',
    shortLabel: 'JSend',
    description: 'JSend 标准三级状态：status 为 "success" / "fail" / "error"，业务载荷位于 data',
    exampleShape: '{ status: "success", data: { ... } }',
  },
  {
    id: 'json-api',
    label: 'JSON:API 规范（v1.0 / v1.1）',
    shortLabel: 'JSON:API',
    description: '国际标准资源规范：自动展平 data[].attributes 与关联 included 至 items，合并 meta 并解析 errors',
    exampleShape: '{ data: [{ id, type, attributes }], meta }',
  },
  {
    id: 'graphql',
    label: 'GraphQL 标准响应（data + errors）',
    shortLabel: 'GraphQL',
    description: 'GraphQL Over HTTP 规范：解析顶层 data 查询结果（自动识别 Relay edges/nodes）与 errors 列表',
    exampleShape: '{ data: { campaign: {...} }, errors?: [...] }',
  },
  {
    id: 'custom',
    label: '自定义路径映射（私有异构规范）',
    shortLabel: '自定义映射',
    description: '自由配置公司私有协议的数据根路径、列表路径、业务状态码路径、成功值集合与错误文案路径',
    exampleShape: '自定义 dataPath / itemsPath / codePath / successValues',
  },
];

export function getApiProtocolMeta(protocol?: ApiResponseProtocol | string | null): ApiProtocolMeta {
  return API_PROTOCOL_CATALOG.find((item) => item.id === protocol) ?? API_PROTOCOL_CATALOG[0]!;
}

export const CustomApiAdapterSchema = z.object({
  dataPath: z.string().default('').describe('数据对象根路径，如 result.payload 或 Body；留空表示根节点'),
  itemsPath: z.string().default('').describe('列表数组路径，如 records / result.rows / Body.skuList'),
  codePath: z.string().default('').describe('状态码字段路径，如 code / header.retCode；留空则不校验状态码'),
  successValues: z
    .string()
    .default('0,200,0000,00000,ok,success,true')
    .describe('视为成功的状态码列表（逗号分隔），如 0,200,10000,OK'),
  messagePath: z.string().default('').describe('错误提示字段路径，如 msg / header.retMsg'),
});
export type CustomApiAdapter = z.infer<typeof CustomApiAdapterSchema>;

export function createDefaultCustomApiAdapter(): CustomApiAdapter {
  return CustomApiAdapterSchema.parse({});
}

export const ApiHeaderEntrySchema = z.object({
  key: z.string(),
  value: z.string(),
});
export type ApiHeaderEntry = z.infer<typeof ApiHeaderEntrySchema>;

export const GoogleApiErrorItemSchema = z.object({
  domain: z.string().default('brick.api'),
  reason: z.string().default('invalid'),
  message: z.string(),
  location: z.string().optional(),
  locationType: z.string().optional(),
});

export const GoogleApiErrorSchema = z.object({
  code: z.number().int(),
  message: z.string(),
  status: z.string().optional(),
  errors: z.array(GoogleApiErrorItemSchema).default([]),
});
export type GoogleApiError = z.infer<typeof GoogleApiErrorSchema>;

export const InteractionOperatorSchema = z.enum([
  'eq',
  'neq',
  'gt',
  'gte',
  'lt',
  'lte',
  'contains',
  'exists',
  'truthy',
]);
export type InteractionOperator = z.infer<typeof InteractionOperatorSchema>;

export const InteractionConditionSchema = z.object({
  field: z.string().min(1),
  operator: InteractionOperatorSchema.default('eq'),
  value: z.unknown().optional(),
});
export type InteractionCondition = z.infer<typeof InteractionConditionSchema>;

export const InteractionActionSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('setProp'),
    target: z.string().min(1).describe('目标积木 ID、组件类型名或 *'),
    prop: z.string().min(1),
    value: z.unknown(),
  }),
  z.object({
    type: z.literal('setColor'),
    target: z.string().min(1).describe('目标积木 ID、组件类型名或 *'),
    prop: z.enum(['buttonBgColor', 'buttonTextColor', 'numberColor']),
    value: z.string().min(1),
  }),
  z.object({
    type: z.literal('toggleBlock'),
    target: z.string().min(1),
    visible: z.boolean(),
  }),
  z.object({
    type: z.literal('setAction'),
    target: z.string().min(1),
    ctaUrl: z.string().optional(),
    ctaText: z.string().optional(),
    webhookUrl: z.string().optional(),
  }),
  z.object({
    type: z.literal('toast'),
    message: z.string().min(1),
    level: z.enum(['info', 'success', 'warning']).default('info'),
  }),
  z.object({
    type: z.literal('openUrl'),
    url: z.string().min(1),
    newTab: z.boolean().default(true),
  }),
  z.object({
    type: z.literal('copyText'),
    text: z.string().min(1),
    successMessage: z.string().default('已复制到剪贴板'),
  }),
  z.object({
    type: z.literal('scrollTo'),
    selector: z.string().min(1),
  }),
  z.object({
    type: z.literal('webhook'),
    url: z.string().min(1),
    payload: z.record(z.unknown()).optional(),
  }),
]);
export type InteractionAction = z.infer<typeof InteractionActionSchema>;

export const InteractionRuleSchema = z.object({
  id: z.string().min(1),
  enabled: z.boolean().default(true),
  description: z.string().default(''),
  trigger: z.enum(['onDataLoad', 'onClick', 'onSubmit']).default('onDataLoad'),
  targetBlock: z.string().optional().describe('触发该规则的组件 ID、组件类型名或 *'),
  condition: InteractionConditionSchema.optional(),
  actions: z.array(InteractionActionSchema).default([]),
});
export type InteractionRule = z.infer<typeof InteractionRuleSchema>;

export const GoogleApiDataSchema = z
  .object({
    kind: z.string().default('brick#pageConfig'),
    updated: z.string().optional(),
    fields: z.record(z.unknown()).default({}),
    items: z.array(z.record(z.unknown())).default([]),
    interactions: z.array(InteractionRuleSchema).default([]),
  })
  .passthrough();
export type GoogleApiData = z.infer<typeof GoogleApiDataSchema>;

export const GoogleApiResponseSchema = z
  .object({
    apiVersion: z.string().default('1.0'),
    context: z.string().optional(),
    id: z.string().optional(),
    data: GoogleApiDataSchema.optional(),
    error: GoogleApiErrorSchema.optional(),
  })
  .passthrough();
export type GoogleApiResponse = z.infer<typeof GoogleApiResponseSchema>;

export const FieldBindingSchema = z.object({
  id: z.string().min(1),
  targetBlock: z.string().min(1).describe('组件 ID、组件类型名（如 HeroPromo）或 *'),
  propPath: z.string().min(1).describe('目标属性名或路径，如 headline / ctaText / buttonBgColor / numberColor'),
  sourcePath: z.string().min(1).describe('接口取值路径，如 fields.hero.headline / headline / items[0].price'),
  fallback: z.string().default(''),
});
export type FieldBinding = z.infer<typeof FieldBindingSchema>;

export const ComponentPropMappingSchema = z.object({
  id: z.string().min(1),
  propPath: z.string().min(1).describe('当前组件的属性名，如 headline / products / coupons / buttonBgColor / numberColor'),
  sourcePath: z.string().min(1).describe('接口取值路径，如 fields.hero.headline / headline / items'),
  fallback: z.string().default(''),
});
export type ComponentPropMapping = z.infer<typeof ComponentPropMappingSchema>;

export const ComponentClickInteractionSchema = z.object({
  type: z.enum(['none', 'toast', 'copyText', 'openUrl', 'scrollTo', 'webhook']).default('none'),
  value: z.string().default('').describe('提示文案 / 要复制的文本 / URL / 锚点选择器'),
  secondaryValue: z.string().default('').describe('复制成功提示文案或附加参数'),
});
export type ComponentClickInteraction = z.infer<typeof ComponentClickInteractionSchema>;

/**
 * Component-level API Data & Interaction Binding attached directly onto every Brick!
 * Allows any brick to bind to either:
 * - `'page'`: shared Page-level API payload (zero duplicate requests)
 * - `'custom'`: its own dedicated API endpoint (supports any company API specification)
 */
export const BrickApiBindingSchema = z.object({
  enabled: z.boolean().default(false),
  sourceMode: z.enum(['page', 'custom']).default('page'),
  endpoint: z.string().default(''),
  method: z.enum(['GET', 'POST']).default('GET'),
  headers: z.array(ApiHeaderEntrySchema).default([]),
  requestBody: z.string().default(''),
  responseProtocol: ApiResponseProtocolSchema.default('auto'),
  customAdapter: CustomApiAdapterSchema.optional(),
  refreshIntervalSec: z.number().int().min(0).max(3600).default(0),
  allowRemoteRules: z.boolean().default(true),
  propMappings: z.array(ComponentPropMappingSchema).default([]),
  visibilityRule: InteractionConditionSchema.optional(),
  clickAction: ComponentClickInteractionSchema.optional(),
  fallbackResponse: GoogleApiResponseSchema.optional(),
});
export type BrickApiBinding = z.infer<typeof BrickApiBindingSchema>;

export function createDefaultBrickApiBinding(): BrickApiBinding {
  return BrickApiBindingSchema.parse({});
}

export const PageApiConfigSchema = z.object({
  enabled: z.boolean().default(false),
  endpoint: z.string().default(''),
  method: z.enum(['GET', 'POST']).default('GET'),
  headers: z.array(ApiHeaderEntrySchema).default([]),
  requestBody: z.string().default(''),
  refreshIntervalSec: z.number().int().min(0).max(3600).default(0),
  responseProtocol: ApiResponseProtocolSchema.default('auto'),
  customAdapter: CustomApiAdapterSchema.optional(),
  allowRemoteRules: z.boolean().default(true),
  fieldBindings: z.array(FieldBindingSchema).default([]),
  localRules: z.array(InteractionRuleSchema).default([]),
  fallbackResponse: GoogleApiResponseSchema.optional(),
});
export type PageApiConfig = z.infer<typeof PageApiConfigSchema>;

export function createDefaultPageApiConfig(): PageApiConfig {
  return PageApiConfigSchema.parse({});
}

export interface GoogleApiParseResult {
  ok: boolean;
  protocolValid: boolean;
  detectedProtocol?: ApiResponseProtocol;
  apiVersion: string;
  context?: string;
  data?: GoogleApiData;
  error?: GoogleApiError;
  normalizedResponse?: GoogleApiResponse;
  issues: string[];
}

export interface ApiParseResult extends GoogleApiParseResult {
  detectedProtocol: ApiResponseProtocol;
}

const FORBIDDEN_PATH_KEYS = new Set(['__proto__', 'prototype', 'constructor']);

function hasForbiddenPathKey(tokens: readonly string[]): boolean {
  return tokens.some((t) => FORBIDDEN_PATH_KEYS.has(t));
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  if ('$$typeof' in value) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function walkNestedPath(root: unknown, expr: string): unknown {
  const tokens = expr
    .replace(/\[(\d+)\]/g, '.$1')
    .split('.')
    .filter(Boolean);
  if (tokens.length === 0 || hasForbiddenPathKey(tokens)) return undefined;
  let curr: unknown = root;
  for (const token of tokens) {
    if (curr === null || curr === undefined) return undefined;
    if (Array.isArray(curr)) {
      const idx = Number(token);
      if (!Number.isInteger(idx) || idx < 0 || idx >= curr.length) return undefined;
      curr = curr[idx];
    } else if (typeof curr === 'object') {
      if (!Object.prototype.hasOwnProperty.call(curr, token)) return undefined;
      curr = (curr as Record<string, unknown>)[token];
    } else {
      return undefined;
    }
  }
  return curr;
}

/**
 * Validates and parses a JSON payload strictly following Google JSON Style Guide / AIP-193:
 * - Top-level must contain either `data` or `error` (mutually exclusive)
 * - `apiVersion` recommended/checked
 * - `data.fields`, `data.items`, and `data.interactions` normalized cleanly
 */
export function parseGoogleApiResponse(raw: unknown): GoogleApiParseResult {
  const issues: string[] = [];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      ok: false,
      protocolValid: false,
      detectedProtocol: 'google-json',
      apiVersion: 'unknown',
      issues: ['响应根节点必须为 JSON Object（遵循 Google JSON Style Guide）'],
    };
  }

  const obj = raw as Record<string, unknown>;
  if (typeof obj.apiVersion !== 'string' || !obj.apiVersion.trim()) {
    issues.push('缺少顶层 apiVersion 字段（Google JSON 规范建议提供如 "1.0"）');
  }

  const hasData = obj.data !== undefined && obj.data !== null;
  const hasError = obj.error !== undefined && obj.error !== null;

  if (!hasData && !hasError) {
    return {
      ok: false,
      protocolValid: false,
      detectedProtocol: 'google-json',
      apiVersion: typeof obj.apiVersion === 'string' ? obj.apiVersion : 'unknown',
      issues: [...issues, '顶层必须包含 data 或 error 对象（遵循 Google JSON 规范）'],
    };
  }

  if (hasData && hasError) {
    issues.push('顶层 data 与 error 不应同时存在（Google JSON 规范要求二选一）');
  }

  const parsed = GoogleApiResponseSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      protocolValid: false,
      detectedProtocol: 'google-json',
      apiVersion: typeof obj.apiVersion === 'string' ? obj.apiVersion : 'unknown',
      issues: [
        ...issues,
        ...parsed.error.issues.map((i) => `${i.path.join('.') || 'root'}: ${i.message}`),
      ],
    };
  }

  if (parsed.data.error) {
    return {
      ok: false,
      protocolValid: issues.length === 0,
      detectedProtocol: 'google-json',
      apiVersion: parsed.data.apiVersion,
      context: parsed.data.context,
      error: parsed.data.error,
      normalizedResponse: {
        apiVersion: parsed.data.apiVersion,
        context: parsed.data.context ?? 'google-json',
        error: parsed.data.error,
      },
      issues,
    };
  }

  const normalizedData = parsed.data.data ? normalizeBusinessPayload(parsed.data.data, { kind: parsed.data.data.kind || 'brick#pageConfig' }) : undefined;
  return {
    ok: true,
    protocolValid: issues.length === 0,
    detectedProtocol: 'google-json',
    apiVersion: parsed.data.apiVersion,
    context: parsed.data.context,
    data: normalizedData,
    normalizedResponse: normalizedData
      ? {
          apiVersion: parsed.data.apiVersion,
          context: parsed.data.context ?? 'google-json',
          id: parsed.data.id,
          data: normalizedData,
        }
      : undefined,
    issues,
  };
}

const COMMON_LIST_KEYS = [
  'items',
  'list',
  'rows',
  'records',
  'results',
  'products',
  'coupons',
  'tiers',
  'reviews',
  'faqs',
  'nodes',
  'content',
] as const;

const RESERVED_DATA_META_KEYS = new Set(['kind', 'updated', 'fields', 'items', 'interactions']);

function toRecordArray(arr: readonly unknown[]): Array<Record<string, unknown>> {
  return arr.map((entry, index) => {
    if (isPlainObject(entry)) {
      const safeCopy: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(entry)) {
        if (!FORBIDDEN_PATH_KEYS.has(k)) safeCopy[k] = v;
      }
      return safeCopy;
    }
    return { index, value: entry };
  });
}

function parseSafeInteractions(rawInteractions: unknown): InteractionRule[] {
  if (!Array.isArray(rawInteractions)) return [];
  const rules: InteractionRule[] = [];
  for (const item of rawInteractions) {
    const parsed = InteractionRuleSchema.safeParse(item);
    if (parsed.success) {
      rules.push(parsed.data);
    }
  }
  return rules;
}

function unwrapRelayConnections(obj: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (FORBIDDEN_PATH_KEYS.has(k)) continue;
    if (isPlainObject(v)) {
      if (Array.isArray(v.edges)) {
        out[k] = v.edges.map((edge) => (isPlainObject(edge) && isPlainObject(edge.node) ? edge.node : edge));
      } else if (Array.isArray(v.nodes) && Object.keys(v).every((ck) => ck === 'nodes' || ck === 'pageInfo' || ck === 'totalCount')) {
        out[k] = v.nodes;
      } else {
        out[k] = unwrapRelayConnections(v);
      }
    } else {
      out[k] = v;
    }
  }
  return out;
}

function normalizeBusinessPayload(
  payload: unknown,
  options: {
    kind: string;
    itemsOverride?: readonly unknown[];
    extraMeta?: Record<string, unknown>;
  },
): GoogleApiData {
  const extraMeta = options.extraMeta ?? {};

  if (Array.isArray(payload)) {
    const items = toRecordArray(options.itemsOverride ?? payload);
    return {
      kind: options.kind,
      updated: new Date().toISOString(),
      fields: {
        count: items.length,
        ...extraMeta,
      },
      items,
      interactions: [],
    };
  }

  if (!isPlainObject(payload)) {
    return {
      kind: options.kind,
      updated: new Date().toISOString(),
      fields: {
        ...(payload !== undefined && payload !== null ? { value: payload } : {}),
        ...extraMeta,
      },
      items: options.itemsOverride ? toRecordArray(options.itemsOverride) : [],
      interactions: [],
    };
  }

  const baseFields: Record<string, unknown> = isPlainObject(payload.fields) ? { ...payload.fields } : {};
  const passthroughTop: Record<string, unknown> = {};
  let discoveredItems: readonly unknown[] | undefined = options.itemsOverride;

  if (!discoveredItems && Array.isArray(payload.items)) {
    discoveredItems = payload.items;
  }

  // Discover common pagination/collection arrays (e.g. `list`, `rows`, `records`, `products`, `results`)
  if (!discoveredItems) {
    for (const key of COMMON_LIST_KEYS) {
      const candidate = payload[key];
      if (Array.isArray(candidate)) {
        discoveredItems = candidate;
        break;
      }
    }
    // Check one level deeper for common nested pagination wrappers (`page.records`, `pageInfo.list`)
    if (!discoveredItems) {
      for (const v of Object.values(payload)) {
        if (isPlainObject(v)) {
          for (const key of COMMON_LIST_KEYS) {
            if (Array.isArray(v[key])) {
              discoveredItems = v[key] as unknown[];
              break;
            }
          }
          if (discoveredItems) break;
        }
      }
    }
  }

  for (const [k, v] of Object.entries(payload)) {
    if (FORBIDDEN_PATH_KEYS.has(k)) continue;
    if (!RESERVED_DATA_META_KEYS.has(k)) {
      passthroughTop[k] = v;
      // Populate `fields` with all non-array scalar & nested object properties so visual pickers & auto-map work seamlessly
      if (!Array.isArray(v) && !Object.prototype.hasOwnProperty.call(baseFields, k)) {
        baseFields[k] = v;
      }
    }
  }

  for (const [mk, mv] of Object.entries(extraMeta)) {
    if (!FORBIDDEN_PATH_KEYS.has(mk) && !Object.prototype.hasOwnProperty.call(baseFields, mk)) {
      baseFields[mk] = mv;
    }
  }

  return {
    ...passthroughTop,
    kind: typeof payload.kind === 'string' && payload.kind ? payload.kind : options.kind,
    updated: typeof payload.updated === 'string' ? payload.updated : undefined,
    fields: baseFields,
    items: discoveredItems ? toRecordArray(discoveredItems) : [],
    interactions: parseSafeInteractions(payload.interactions),
  };
}

function buildErrorResult(params: {
  protocol: ApiResponseProtocol;
  protocolValid?: boolean;
  code?: number;
  status?: string;
  message: string;
  reason?: string;
  issues?: string[];
}): ApiParseResult {
  const code = Number.isFinite(params.code) ? Math.trunc(Number(params.code)) : 400;
  const error: GoogleApiError = {
    code,
    message: params.message,
    status: params.status || 'API_ERROR',
    errors: [
      {
        domain: `brick.${params.protocol}`,
        reason: params.reason || 'upstreamError',
        message: params.message,
      },
    ],
  };
  return {
    ok: false,
    protocolValid: params.protocolValid ?? true,
    detectedProtocol: params.protocol,
    apiVersion: '1.0',
    context: params.protocol,
    error,
    normalizedResponse: {
      apiVersion: '1.0',
      context: params.protocol,
      error,
    },
    issues: params.issues ?? [],
  };
}

function buildSuccessResult(params: {
  protocol: ApiResponseProtocol;
  apiVersion?: string;
  data: GoogleApiData;
  issues?: string[];
}): ApiParseResult {
  const apiVersion = params.apiVersion || '1.0';
  return {
    ok: true,
    protocolValid: (params.issues ?? []).length === 0,
    detectedProtocol: params.protocol,
    apiVersion,
    context: params.protocol,
    data: params.data,
    normalizedResponse: {
      apiVersion,
      context: params.protocol,
      data: params.data,
    },
    issues: params.issues ?? [],
  };
}

const ENTERPRISE_STATUS_KEYS = [
  'code',
  'errCode',
  'errcode',
  'errno',
  'err_no',
  'ret',
  'retCode',
  'statusCode',
] as const;

const ENTERPRISE_MSG_KEYS = [
  'msg',
  'message',
  'errMsg',
  'errmsg',
  'errorMsg',
  'error_description',
  'desc',
] as const;

const ENTERPRISE_DATA_KEYS = ['data', 'result', 'payload', 'retData', 'body', 'model'] as const;

const UNIVERSAL_SUCCESS_CODES = new Set([
  '0',
  '200',
  '201',
  '204',
  '0000',
  '00000',
  'ok',
  'success',
  'true',
]);

function extractEnterpriseMessage(obj: Record<string, unknown>): string {
  for (const k of ENTERPRISE_MSG_KEYS) {
    const val = obj[k];
    if (typeof val === 'string' && val.trim()) return val.trim();
  }
  if (typeof obj.error === 'string' && obj.error.trim()) return obj.error.trim();
  if (isPlainObject(obj.error) && typeof obj.error.message === 'string') return obj.error.message;
  return '';
}

function parseEnterpriseCodeResponse(raw: unknown, httpStatus?: number): ApiParseResult {
  if (!isPlainObject(raw)) {
    return {
      ok: false,
      protocolValid: false,
      detectedProtocol: 'enterprise-code',
      apiVersion: '1.0',
      issues: ['企业通用状态码规范要求根节点为 JSON Object（如 { code: 0, msg: "ok", data: {...} }）'],
    };
  }

  const boolSuccess =
    typeof raw.success === 'boolean'
      ? raw.success
      : typeof raw.ok === 'boolean'
        ? raw.ok
        : typeof raw.isSuccess === 'boolean'
          ? raw.isSuccess
          : undefined;

  let rawCode: unknown;
  for (const k of ENTERPRISE_STATUS_KEYS) {
    if (raw[k] !== undefined && raw[k] !== null) {
      rawCode = raw[k];
      break;
    }
  }

  if (boolSuccess === false) {
    const numCode = typeof rawCode === 'number' ? rawCode : Number(rawCode) || httpStatus || 400;
    return buildErrorResult({
      protocol: 'enterprise-code',
      code: numCode,
      status: String(rawCode ?? 'BUSINESS_ERROR'),
      message: extractEnterpriseMessage(raw) || '业务接口返回 success=false',
    });
  }

  if (boolSuccess === undefined && rawCode !== undefined) {
    const normalizedCode = String(rawCode).trim().toLowerCase();
    if (!UNIVERSAL_SUCCESS_CODES.has(normalizedCode)) {
      const numCode = typeof rawCode === 'number' ? rawCode : Number(rawCode) || httpStatus || 400;
      return buildErrorResult({
        protocol: 'enterprise-code',
        code: numCode,
        status: String(rawCode),
        message: extractEnterpriseMessage(raw) || `接口返回非成功业务码 (${String(rawCode)})`,
      });
    }
  }

  if (httpStatus && httpStatus >= 400 && boolSuccess !== true) {
    return buildErrorResult({
      protocol: 'enterprise-code',
      code: httpStatus,
      status: `HTTP_${httpStatus}`,
      message: extractEnterpriseMessage(raw) || `接口返回 HTTP ${httpStatus}`,
    });
  }

  const extraMeta: Record<string, unknown> = {};
  for (const metaKey of ['total', 'totalCount', 'page', 'pageNo', 'pageSize', 'hasMore'] as const) {
    if (raw[metaKey] !== undefined && raw[metaKey] !== null && typeof raw[metaKey] !== 'object') {
      extraMeta[metaKey] = raw[metaKey];
    }
  }

  let dataCarrier: unknown = undefined;
  let foundCarrier = false;
  for (const dk of ENTERPRISE_DATA_KEYS) {
    if (Object.prototype.hasOwnProperty.call(raw, dk)) {
      dataCarrier = raw[dk];
      foundCarrier = true;
      break;
    }
  }

  // Support flat pagination envelopes like RuoYi / Layui: `{ code: 200, msg: "查询成功", rows: [...], total: 50 }`
  if (!foundCarrier) {
    const envelopeKeys = new Set<string>([
      ...ENTERPRISE_STATUS_KEYS,
      ...ENTERPRISE_MSG_KEYS,
      'success',
      'ok',
      'isSuccess',
      'traceId',
      'requestId',
      'timestamp',
    ]);
    const rest: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(raw)) {
      if (!envelopeKeys.has(k) && !FORBIDDEN_PATH_KEYS.has(k)) {
        rest[k] = v;
      }
    }
    dataCarrier = rest;
  }

  const normalized = normalizeBusinessPayload(dataCarrier, {
    kind: 'brick#enterpriseData',
    extraMeta,
  });
  return buildSuccessResult({ protocol: 'enterprise-code', data: normalized });
}

function parseJSendResponse(raw: unknown): ApiParseResult {
  if (!isPlainObject(raw) || typeof raw.status !== 'string') {
    return {
      ok: false,
      protocolValid: false,
      detectedProtocol: 'jsend',
      apiVersion: '1.0',
      issues: ['JSend 规范要求根节点包含字符串类型的 status 字段（"success" | "fail" | "error"）'],
    };
  }

  const st = raw.status.trim().toLowerCase();
  if (st === 'success') {
    const normalized = normalizeBusinessPayload(raw.data ?? {}, { kind: 'brick#jsendData' });
    return buildSuccessResult({ protocol: 'jsend', data: normalized });
  }

  if (st === 'fail') {
    const detail = isPlainObject(raw.data)
      ? Object.entries(raw.data)
          .map(([k, v]) => `${k}: ${String(v)}`)
          .join('; ')
      : typeof raw.data === 'string'
        ? raw.data
        : 'JSend 请求参数校验失败';
    return buildErrorResult({
      protocol: 'jsend',
      code: 400,
      status: 'JSEND_FAIL',
      message: detail || 'JSend fail',
    });
  }

  if (st === 'error') {
    return buildErrorResult({
      protocol: 'jsend',
      code: typeof raw.code === 'number' ? raw.code : Number(raw.code) || 500,
      status: 'JSEND_ERROR',
      message: typeof raw.message === 'string' && raw.message ? raw.message : 'JSend 服务端错误',
    });
  }

  return {
    ok: false,
    protocolValid: false,
    detectedProtocol: 'jsend',
    apiVersion: '1.0',
    issues: [`无效的 JSend status 值 "${raw.status}"，期望 "success" | "fail" | "error"`],
  };
}

function isJsonApiResource(val: unknown): val is Record<string, unknown> {
  if (!isPlainObject(val)) return false;
  return (
    typeof val.type === 'string' &&
    ('id' in val || isPlainObject(val.attributes) || isPlainObject(val.relationships))
  );
}

function flattenJsonApiResource(
  res: Record<string, unknown>,
  includedMap: Map<string, Record<string, unknown>>,
): Record<string, unknown> {
  const flat: Record<string, unknown> = {};
  if (res.id !== undefined) flat.id = res.id;
  if (res.type !== undefined) flat.type = res.type;
  if (isPlainObject(res.attributes)) {
    for (const [k, v] of Object.entries(res.attributes)) {
      if (!FORBIDDEN_PATH_KEYS.has(k)) flat[k] = v;
    }
  }
  if (isPlainObject(res.relationships) && includedMap.size > 0) {
    for (const [relKey, relVal] of Object.entries(res.relationships)) {
      if (FORBIDDEN_PATH_KEYS.has(relKey) || !isPlainObject(relVal)) continue;
      const relData = relVal.data;
      if (isPlainObject(relData) && typeof relData.type === 'string' && relData.id !== undefined) {
        const hit = includedMap.get(`${relData.type}:${String(relData.id)}`);
        if (hit) flat[relKey] = hit;
      } else if (Array.isArray(relData)) {
        flat[relKey] = relData
          .map((r) =>
            isPlainObject(r) && typeof r.type === 'string' && r.id !== undefined
              ? includedMap.get(`${r.type}:${String(r.id)}`) ?? r
              : r,
          )
          .filter(Boolean);
      }
    }
  }
  return flat;
}

function parseJsonApiResponse(raw: unknown): ApiParseResult {
  if (!isPlainObject(raw) || (!('data' in raw) && !('errors' in raw) && !('meta' in raw))) {
    return {
      ok: false,
      protocolValid: false,
      detectedProtocol: 'json-api',
      apiVersion: '1.0',
      issues: ['JSON:API 规范要求顶层至少包含 data、errors 或 meta 之一'],
    };
  }

  const version =
    isPlainObject(raw.jsonapi) && typeof raw.jsonapi.version === 'string' ? raw.jsonapi.version : '1.0';

  if (Array.isArray(raw.errors) && raw.errors.length > 0) {
    const first = isPlainObject(raw.errors[0]) ? raw.errors[0] : {};
    const statusNum = Number(first.status) || 400;
    const msg = String(first.detail || first.title || 'JSON:API 响应包含错误');
    return buildErrorResult({
      protocol: 'json-api',
      code: statusNum,
      status: String(first.code || first.title || 'JSON_API_ERROR'),
      message: msg,
    });
  }

  const includedMap = new Map<string, Record<string, unknown>>();
  if (Array.isArray(raw.included)) {
    for (const inc of raw.included) {
      if (isPlainObject(inc) && typeof inc.type === 'string' && inc.id !== undefined) {
        includedMap.set(`${inc.type}:${String(inc.id)}`, flattenJsonApiResource(inc, new Map()));
      }
    }
  }

  const metaFields: Record<string, unknown> = isPlainObject(raw.meta) ? { ...raw.meta } : {};
  if (Array.isArray(raw.data)) {
    const flattenedItems = raw.data.map((item) =>
      isPlainObject(item) ? flattenJsonApiResource(item, includedMap) : { value: item },
    );
    const normalized = normalizeBusinessPayload(metaFields, {
      kind: 'brick#jsonApiCollection',
      itemsOverride: flattenedItems,
      extraMeta: { count: flattenedItems.length },
    });
    return buildSuccessResult({ protocol: 'json-api', apiVersion: version, data: normalized });
  }

  if (isPlainObject(raw.data)) {
    const flattened = flattenJsonApiResource(raw.data, includedMap);
    const normalized = normalizeBusinessPayload(
      { ...metaFields, ...flattened },
      { kind: 'brick#jsonApiResource' },
    );
    return buildSuccessResult({ protocol: 'json-api', apiVersion: version, data: normalized });
  }

  const normalized = normalizeBusinessPayload(metaFields, { kind: 'brick#jsonApiMeta' });
  return buildSuccessResult({ protocol: 'json-api', apiVersion: version, data: normalized });
}

function parseGraphqlResponse(raw: unknown): ApiParseResult {
  if (!isPlainObject(raw) || (!('data' in raw) && !('errors' in raw))) {
    return {
      ok: false,
      protocolValid: false,
      detectedProtocol: 'graphql',
      apiVersion: '1.0',
      issues: ['GraphQL 规范要求顶层包含 data 或 errors 字段'],
    };
  }

  const gqlErrors = Array.isArray(raw.errors) ? raw.errors : [];
  const errMessages = gqlErrors
    .map((e) => (isPlainObject(e) && typeof e.message === 'string' ? e.message : ''))
    .filter(Boolean);

  if (!isPlainObject(raw.data)) {
    return buildErrorResult({
      protocol: 'graphql',
      code: 400,
      status: 'GRAPHQL_ERROR',
      message: errMessages[0] || 'GraphQL 查询未返回有效 data 数据',
      issues: errMessages.slice(1),
    });
  }

  const unwrapped = unwrapRelayConnections(raw.data);
  const rootKeys = Object.keys(unwrapped);
  // If GraphQL `data` has a single root query object (e.g. `data.campaign`), merge its properties for direct binding while keeping `campaign.*` accessible!
  let mergedPayload: Record<string, unknown> = unwrapped;
  if (rootKeys.length === 1) {
    const singleKey = rootKeys[0]!;
    const singleVal = unwrapped[singleKey];
    if (isPlainObject(singleVal)) {
      mergedPayload = { ...singleVal, [singleKey]: singleVal };
    } else if (Array.isArray(singleVal)) {
      const normalized = normalizeBusinessPayload(
        { [singleKey]: singleVal },
        { kind: 'brick#graphqlData', itemsOverride: singleVal },
      );
      return buildSuccessResult({
        protocol: 'graphql',
        data: normalized,
        issues: errMessages.map((m) => `GraphQL 部分字段告警: ${m}`),
      });
    }
  }

  const normalized = normalizeBusinessPayload(mergedPayload, { kind: 'brick#graphqlData' });
  return buildSuccessResult({
    protocol: 'graphql',
    data: normalized,
    issues: errMessages.map((m) => `GraphQL 部分字段告警: ${m}`),
  });
}

function parseRestPlainResponse(raw: unknown, httpStatus?: number): ApiParseResult {
  if (Array.isArray(raw)) {
    if (httpStatus && httpStatus >= 400) {
      return buildErrorResult({
        protocol: 'rest-plain',
        code: httpStatus,
        status: `HTTP_${httpStatus}`,
        message: `REST 接口返回 HTTP ${httpStatus}`,
      });
    }
    const normalized = normalizeBusinessPayload(raw, { kind: 'brick#restCollection' });
    return buildSuccessResult({ protocol: 'rest-plain', data: normalized });
  }

  if (!isPlainObject(raw)) {
    return {
      ok: false,
      protocolValid: false,
      detectedProtocol: 'rest-plain',
      apiVersion: '1.0',
      issues: ['REST JSON 响应必须为 JSON Object 或 JSON Array'],
    };
  }

  // RFC 9457 / RFC 7807 Problem Details (`{ type, title, status: 4xx/5xx, detail }`) or HTTP status error
  const rfcStatus =
    typeof raw.status === 'number'
      ? raw.status
      : typeof raw.statusCode === 'number'
        ? raw.statusCode
        : httpStatus;

  if (rfcStatus && rfcStatus >= 400) {
    const detail =
      (typeof raw.detail === 'string' && raw.detail) ||
      (typeof raw.message === 'string' && raw.message) ||
      (typeof raw.title === 'string' && raw.title) ||
      (typeof raw.error === 'string' && raw.error) ||
      `REST 接口错误 (HTTP ${rfcStatus})`;
    return buildErrorResult({
      protocol: 'rest-plain',
      code: rfcStatus,
      status: typeof raw.title === 'string' ? raw.title : `HTTP_${rfcStatus}`,
      message: detail,
    });
  }

  // Standalone `{ error: "..." }` or `{ error: { message: "..." } }` without business keys
  if (raw.error && !('data' in raw) && !('items' in raw) && Object.keys(raw).length <= 3) {
    const errMsg =
      typeof raw.error === 'string'
        ? raw.error
        : isPlainObject(raw.error) && typeof raw.error.message === 'string'
          ? raw.error.message
          : typeof raw.message === 'string'
            ? raw.message
            : '接口返回错误';
    return buildErrorResult({
      protocol: 'rest-plain',
      code: httpStatus && httpStatus >= 400 ? httpStatus : 400,
      status: 'REST_ERROR',
      message: errMsg,
    });
  }

  const normalized = normalizeBusinessPayload(raw, { kind: 'brick#restResource' });
  return buildSuccessResult({ protocol: 'rest-plain', data: normalized });
}

function parseCustomAdapterResponse(
  raw: unknown,
  adapterInput?: Partial<CustomApiAdapter>,
  httpStatus?: number,
): ApiParseResult {
  if (!raw || typeof raw !== 'object') {
    return {
      ok: false,
      protocolValid: false,
      detectedProtocol: 'custom',
      apiVersion: '1.0',
      issues: ['自定义协议映射要求响应为 JSON Object 或 JSON Array'],
    };
  }

  const adapter = CustomApiAdapterSchema.parse(adapterInput ?? {});
  const codePath = adapter.codePath.trim();
  const messagePath = adapter.messagePath.trim();
  const dataPath = adapter.dataPath.trim();
  const itemsPath = adapter.itemsPath.trim();

  if (codePath) {
    const actualCode = walkNestedPath(raw, codePath);
    const allowedSet = new Set(
      adapter.successValues
        .split(',')
        .map((v) => v.trim().toLowerCase())
        .filter(Boolean),
    );
    const normalizedActual = actualCode === undefined || actualCode === null ? '' : String(actualCode).trim().toLowerCase();
    if (!allowedSet.has(normalizedActual)) {
      const msgVal = messagePath ? walkNestedPath(raw, messagePath) : undefined;
      const errMsg =
        typeof msgVal === 'string' && msgVal.trim()
          ? msgVal.trim()
          : `状态码 ${codePath}=${String(actualCode)} 未匹配成功值 [${adapter.successValues}]`;
      return buildErrorResult({
        protocol: 'custom',
        code: typeof actualCode === 'number' ? actualCode : Number(actualCode) || httpStatus || 400,
        status: String(actualCode ?? 'CUSTOM_ERROR'),
        message: errMsg,
      });
    }
  } else if (httpStatus && httpStatus >= 400) {
    const msgVal = messagePath ? walkNestedPath(raw, messagePath) : undefined;
    return buildErrorResult({
      protocol: 'custom',
      code: httpStatus,
      status: `HTTP_${httpStatus}`,
      message: typeof msgVal === 'string' && msgVal ? msgVal : `接口返回 HTTP ${httpStatus}`,
    });
  }

  const targetPayload = dataPath ? walkNestedPath(raw, dataPath) : raw;
  if (dataPath && targetPayload === undefined) {
    return {
      ok: false,
      protocolValid: false,
      detectedProtocol: 'custom',
      apiVersion: '1.0',
      issues: [`未在响应中找到自定义 dataPath 路径 "${dataPath}"`],
    };
  }

  let explicitItems: readonly unknown[] | undefined;
  if (itemsPath) {
    const fromRoot = walkNestedPath(raw, itemsPath);
    const fromPayload = targetPayload && typeof targetPayload === 'object' ? walkNestedPath(targetPayload, itemsPath) : undefined;
    const resolvedItems = Array.isArray(fromPayload) ? fromPayload : Array.isArray(fromRoot) ? fromRoot : undefined;
    if (resolvedItems) {
      explicitItems = resolvedItems;
    }
  }

  const normalized = normalizeBusinessPayload(targetPayload, {
    kind: 'brick#customData',
    itemsOverride: explicitItems,
  });
  return buildSuccessResult({ protocol: 'custom', data: normalized });
}

function isLikelyEnterpriseEnvelope(obj: Record<string, unknown>): boolean {
  const hasExplicitEnterpriseCarrier =
    'errcode' in obj ||
    'errCode' in obj ||
    'errno' in obj ||
    'err_no' in obj ||
    'retCode' in obj ||
    'errmsg' in obj ||
    'errMsg' in obj ||
    'errorMsg' in obj ||
    'retData' in obj ||
    typeof obj.success === 'boolean' ||
    typeof obj.isSuccess === 'boolean';

  if (hasExplicitEnterpriseCarrier) return true;

  const hasCode =
    'code' in obj || 'ret' in obj || 'statusCode' in obj;
  if (!hasCode) return false;

  // Has standard data carrier alongside code
  if ('data' in obj || 'result' in obj || 'payload' in obj || 'rows' in obj || 'records' in obj || 'list' in obj) {
    return true;
  }

  // Error-only enterprise response `{ code: 40001, msg: "..." }` (avoid misclassifying coupon `{ code: "VIP88", title: "..." }`)
  if ('msg' in obj || 'message' in obj || 'desc' in obj) {
    const c = obj.code ?? obj.ret ?? obj.statusCode;
    if (typeof c === 'number') return true;
    if (typeof c === 'string') {
      const s = c.trim();
      return /^-?\d+$/.test(s) || /^(ok|success|error|fail|[a-z]+_[a-z0-9_]+|[A-Z]\d{3,})$/i.test(s);
    }
  }

  return false;
}

/**
 * Unified multi-protocol API response parser & normalizer.
 * Supports Google JSON Style Guide, domestic & international enterprise envelopes (`code/msg/data`),
 * JSend, JSON:API, GraphQL, plain REST JSON objects/arrays, RFC 9457 errors, and custom path adapters.
 */
export function parseApiResponse(
  raw: unknown,
  options?: {
    protocol?: ApiResponseProtocol;
    customAdapter?: Partial<CustomApiAdapter>;
    httpStatus?: number;
  },
): ApiParseResult {
  const protocol = options?.protocol ?? 'auto';
  const httpStatus = options?.httpStatus;

  if (protocol === 'google-json') {
    const g = parseGoogleApiResponse(raw);
    return { ...g, detectedProtocol: 'google-json' };
  }
  if (protocol === 'enterprise-code') {
    return parseEnterpriseCodeResponse(raw, httpStatus);
  }
  if (protocol === 'jsend') {
    return parseJSendResponse(raw);
  }
  if (protocol === 'json-api') {
    return parseJsonApiResponse(raw);
  }
  if (protocol === 'graphql') {
    return parseGraphqlResponse(raw);
  }
  if (protocol === 'rest-plain') {
    return parseRestPlainResponse(raw, httpStatus);
  }
  if (protocol === 'custom') {
    return parseCustomAdapterResponse(raw, options?.customAdapter, httpStatus);
  }

  // `auto` intelligent protocol detection
  if (Array.isArray(raw)) {
    return parseRestPlainResponse(raw, httpStatus);
  }

  if (!isPlainObject(raw)) {
    return {
      ok: false,
      protocolValid: false,
      detectedProtocol: 'auto',
      apiVersion: 'unknown',
      issues: ['接口响应根节点必须为 JSON Object 或 JSON Array'],
    };
  }

  // 1. Google JSON Style Guide (`apiVersion` + `data` / `error`)
  if (typeof raw.apiVersion === 'string' && ('data' in raw || 'error' in raw)) {
    const g = parseGoogleApiResponse(raw);
    return { ...g, detectedProtocol: 'google-json' };
  }

  // 2. GraphQL Over HTTP (`errors` array with locations/path/extensions + optional `data`)
  if (
    Array.isArray(raw.errors) &&
    ('data' in raw ||
      raw.errors.some(
        (e) => isPlainObject(e) && ('locations' in e || 'path' in e || 'extensions' in e),
      )) &&
    !('jsonapi' in raw)
  ) {
    return parseGraphqlResponse(raw);
  }

  // 3. JSON:API (`jsonapi` key, resource objects with `type` + `attributes`, or JSON:API `errors` with `detail`/`source`)
  if (
    'jsonapi' in raw ||
    (Array.isArray(raw.errors) &&
      raw.errors.some((e) => isPlainObject(e) && ('detail' in e || 'source' in e))) ||
    (Array.isArray(raw.data) && raw.data.length > 0 && isJsonApiResource(raw.data[0])) ||
    isJsonApiResource(raw.data)
  ) {
    return parseJsonApiResponse(raw);
  }

  // 4. JSend (`status: 'success' | 'fail' | 'error'` + `data` or `message`)
  if (
    typeof raw.status === 'string' &&
    ['success', 'fail', 'error'].includes(raw.status.toLowerCase()) &&
    ('data' in raw || 'message' in raw) &&
    !('code' in raw && raw.status.toLowerCase() === 'success')
  ) {
    return parseJSendResponse(raw);
  }

  // 5. Enterprise Status-Code Envelope (`code/errno/errCode/success` + `data/result/rows/msg`)
  if (isLikelyEnterpriseEnvelope(raw)) {
    return parseEnterpriseCodeResponse(raw, httpStatus);
  }

  // 6. Pure `{ data: ... }` wrapper (e.g. GraphQL query without errors, Strapi/Directus envelope)
  if (
    'data' in raw &&
    raw.data !== undefined &&
    Object.keys(raw).every((k) =>
      ['data', 'meta', 'extensions', 'links', 'included', 'pagination', 'page', 'total'].includes(k),
    )
  ) {
    if (isPlainObject(raw.data) && !('fields' in raw.data) && Object.keys(raw).length <= 2 && !('meta' in raw)) {
      return parseGraphqlResponse(raw);
    }
    const extraMeta: Record<string, unknown> = {
      ...(isPlainObject(raw.meta) ? raw.meta : {}),
      ...(isPlainObject(raw.pagination) ? raw.pagination : {}),
      ...(raw.total !== undefined ? { total: raw.total } : {}),
    };
    const normalized = normalizeBusinessPayload(raw.data, {
      kind: 'brick#wrappedData',
      extraMeta,
    });
    return buildSuccessResult({ protocol: 'rest-plain', data: normalized });
  }

  // 7. Google AIP-193 style `{ error: { code, message, errors } }` without `apiVersion`
  if (isPlainObject(raw.error) && typeof raw.error.code === 'number' && typeof raw.error.message === 'string') {
    const g = parseGoogleApiResponse({ apiVersion: '1.0', ...raw });
    return { ...g, detectedProtocol: 'google-json' };
  }

  // 8. Native REST / Raw JSON Object (or RFC 9457 Problem Details)
  return parseRestPlainResponse(raw, httpStatus);
}

/**
 * Safely reads nested dot/bracket paths from a normalized API `data` payload.
 * Supports:
 * - Exact `'items'` returning the normalized `data.items` array
 * - Direct keys inside `data.fields` (including flattened dot keys like `fields["hero.headline"]`)
 * - Nested paths inside `data.fields` or top-level `data` (`hero.headline`, `fields.hero.headline`, `data.hero.headline`)
 * - Array index paths inside `data.items` or custom named arrays (`items[0].price`, `products[0].price`, `rows.0.title`)
 */
export function getValueByPath(data: GoogleApiData | undefined | null, rawPath: string): unknown {
  if (!data || !rawPath) return undefined;
  const path = rawPath.trim();
  if (!path) return undefined;
  if (path === 'items') return data.items;
  if (path === 'fields') return data.fields;

  const fields = data.fields ?? {};

  // 1. Check flat dot-key in data.fields directly (e.g. "hero.headline" or "fields.hero.headline")
  if (Object.prototype.hasOwnProperty.call(fields, path)) {
    return fields[path];
  }
  const strippedFieldsPrefix = path.startsWith('fields.') ? path.slice(7) : path;
  if (Object.prototype.hasOwnProperty.call(fields, strippedFieldsPrefix)) {
    return fields[strippedFieldsPrefix];
  }

  // 2. Try nested walk on `data` directly (handles `fields.a.b`, `items[0].price`, `products[0].name`, `kind`, etc.)
  const fromData = walkNestedPath(data, path);
  if (fromData !== undefined) return fromData;

  // 3. Fallback: nested walk inside `data.fields`
  const fromFields = walkNestedPath(fields, strippedFieldsPrefix);
  if (fromFields !== undefined) return fromFields;

  // 4. Intuitive alias: if user wrote `data.xxx` looking at `{ code: 0, data: { xxx } }`, strip `data.` prefix
  if (path.startsWith('data.') && path.length > 5) {
    return getValueByPath(data, path.slice(5));
  }

  return undefined;
}

/**
 * Replaces `{{path}}` placeholders in a string using normalized API `data`.
 */
export function interpolateTemplate(input: string, data: GoogleApiData | undefined | null): string {
  if (!data || !input || !input.includes('{{')) return input;
  return input.replace(/\{\{\s*([^}]+?)\s*\}\}/g, (match, expr: string) => {
    const val = getValueByPath(data, expr);
    if (val === undefined || val === null) return match;
    if (typeof val === 'object') return JSON.stringify(val);
    return String(val);
  });
}

function deepInterpolateValue(value: unknown, data: GoogleApiData): unknown {
  if (typeof value === 'string') return interpolateTemplate(value, data);
  if (typeof value === 'function' || value === null || value === undefined) return value;
  if (Array.isArray(value)) return value.map((item) => deepInterpolateValue(item, data));
  if (isPlainObject(value)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      // Preserve framework-injected non-serializable metadata (e.g. Puck's `puck` renderDropZone object) untouched
      if (k === 'puck' || k === 'apiBinding' || typeof v === 'function') {
        out[k] = v;
      } else {
        out[k] = deepInterpolateValue(v, data);
      }
    }
    return out;
  }
  return value;
}

export function evaluateInteractionCondition(
  condition: InteractionCondition | undefined,
  data: GoogleApiData | undefined | null,
): boolean {
  if (!condition) return true;
  const actual = getValueByPath(data, condition.field);
  const expected = condition.value;

  switch (condition.operator) {
    case 'exists':
      return actual !== undefined && actual !== null && actual !== '';
    case 'truthy':
      return Boolean(actual) && actual !== 'false' && actual !== '0';
    case 'eq':
      return String(actual) === String(expected);
    case 'neq':
      return String(actual) !== String(expected);
    case 'gt':
      return Number(actual) > Number(expected);
    case 'gte':
      return Number(actual) >= Number(expected);
    case 'lt':
      return Number(actual) < Number(expected);
    case 'lte':
      return Number(actual) <= Number(expected);
    case 'contains':
      return String(actual ?? '').toLowerCase().includes(String(expected ?? '').toLowerCase());
    default:
      return false;
  }
}

export function matchesBlockTarget(target: string | undefined, blockId: string, blockType: string): boolean {
  if (!target || target === '*') return true;
  return target === blockId || target === blockType;
}

function setByPathImmutable(target: Record<string, unknown>, path: string, value: unknown): Record<string, unknown> {
  const tokens = path
    .replace(/\[(\d+)\]/g, '.$1')
    .split('.')
    .filter(Boolean);
  if (tokens.length === 0 || hasForbiddenPathKey(tokens)) return target;

  // Shallow structural copy along the updated path only (safe for non-cloneable Puck props/functions)
  const rootClone: Record<string, unknown> = { ...target };
  let curr: any = rootClone;
  for (let i = 0; i < tokens.length - 1; i++) {
    const key = tokens[i]!;
    const nextKey = tokens[i + 1]!;
    if (FORBIDDEN_PATH_KEYS.has(key) || FORBIDDEN_PATH_KEYS.has(nextKey)) return target;
    const existing = Object.prototype.hasOwnProperty.call(curr, key) ? curr[key] : undefined;
    if (Array.isArray(existing)) {
      curr[key] = [...existing];
    } else if (isPlainObject(existing)) {
      curr[key] = { ...existing };
    } else {
      curr[key] = /^\d+$/.test(nextKey) ? [] : {};
    }
    curr = curr[key];
  }
  const last = tokens[tokens.length - 1]!;
  if (FORBIDDEN_PATH_KEYS.has(last)) return target;
  curr[last] = value;
  return rootClone;
}

export interface ResolvedBlockRuntimeResult<TProps extends Record<string, unknown>> {
  props: TProps;
  hidden: boolean;
  appliedBindings: string[];
  matchedRuleIds: string[];
}

/**
 * Resolves a block's effective props & visibility by combining:
 * 1) Page-level `fieldBindings`, `{{...}}` template interpolation, and `onDataLoad` rules (when page API is enabled)
 * 2) Component-level `apiBinding` (bound to either the shared Page API or this component's own custom API):
 *    - Component `propMappings` (including binding `items` -> `products` / `coupons` / `tiers` / `reviews` / `items`)
 *    - Component `visibilityRule` (hide block when API condition is false)
 *    - Component custom API `data.interactions` (`onDataLoad` rules)
 */
export function resolveBlockWithRuntimeData<TProps extends Record<string, unknown>>(params: {
  blockId: string;
  blockType: string;
  props: TProps;
  config?: PageApiConfig | null;
  data?: GoogleApiData | null;
  componentBinding?: BrickApiBinding | null;
  componentData?: GoogleApiData | null;
}): ResolvedBlockRuntimeResult<TProps> {
  const { blockId, blockType, props, config, data, componentBinding, componentData } = params;
  const effectiveBinding = componentBinding?.enabled ? componentBinding : null;
  const effectiveComponentData = effectiveBinding
    ? effectiveBinding.sourceMode === 'custom'
        ? componentData ?? effectiveBinding.fallbackResponse?.data ?? null
        : data ?? null
    : null;

  const hasPageData = Boolean(config?.enabled && data);
  const hasCompData = Boolean(effectiveBinding && effectiveComponentData);

  if (!hasPageData && !hasCompData) {
    return { props, hidden: false, appliedBindings: [], matchedRuleIds: [] };
  }

  // Pick primary interpolation source: component's own data if custom, else page data
  const interpData = effectiveComponentData ?? data!;
  let nextProps: Record<string, unknown> = deepInterpolateValue(props, interpData) as Record<string, unknown>;
  let hidden = false;
  const appliedBindings: string[] = [];
  const matchedRuleIds: string[] = [];

  // 1. Page-level bindings & rules (if enabled)
  if (hasPageData && data) {
    for (const binding of config?.fieldBindings ?? []) {
      if (!matchesBlockTarget(binding.targetBlock, blockId, blockType)) continue;
      const rawVal = getValueByPath(data, binding.sourcePath);
      const resolvedVal =
        rawVal !== undefined && rawVal !== null && rawVal !== '' ? rawVal : binding.fallback || undefined;
      if (resolvedVal !== undefined) {
        nextProps = setByPathImmutable(nextProps, binding.propPath, resolvedVal);
        appliedBindings.push(`${binding.propPath} <- ${binding.sourcePath}`);
      }
    }

    const pageRules: InteractionRule[] = [
      ...(config?.allowRemoteRules !== false ? data.interactions ?? [] : []),
      ...(config?.localRules ?? []),
    ];

    for (const rule of pageRules) {
      if (!rule.enabled || rule.trigger !== 'onDataLoad') continue;
      if (!evaluateInteractionCondition(rule.condition, data)) continue;

      let hitThisBlock = false;
      for (const action of rule.actions) {
        if (action.type === 'setProp' && matchesBlockTarget(action.target, blockId, blockType)) {
          const val = typeof action.value === 'string' ? interpolateTemplate(action.value, data) : action.value;
          nextProps = setByPathImmutable(nextProps, action.prop, val);
          hitThisBlock = true;
        } else if (action.type === 'setColor' && matchesBlockTarget(action.target, blockId, blockType)) {
          nextProps = setByPathImmutable(nextProps, action.prop, interpolateTemplate(action.value, data));
          hitThisBlock = true;
        } else if (action.type === 'toggleBlock' && matchesBlockTarget(action.target, blockId, blockType)) {
          hidden = !action.visible;
          hitThisBlock = true;
        } else if (action.type === 'setAction' && matchesBlockTarget(action.target, blockId, blockType)) {
          if (action.ctaUrl !== undefined) {
            nextProps = setByPathImmutable(nextProps, 'ctaUrl', interpolateTemplate(action.ctaUrl, data));
          }
          if (action.ctaText !== undefined) {
            nextProps = setByPathImmutable(nextProps, 'ctaText', interpolateTemplate(action.ctaText, data));
          }
          if (action.webhookUrl !== undefined) {
            nextProps = setByPathImmutable(nextProps, 'webhookUrl', interpolateTemplate(action.webhookUrl, data));
          }
          hitThisBlock = true;
        }
      }

      if (hitThisBlock) {
        matchedRuleIds.push(rule.id);
      }
    }
  }

  // 2. Component-level API bindings & rules (always take precedence for THIS component!)
  if (hasCompData && effectiveBinding && effectiveComponentData) {
    if (effectiveBinding.visibilityRule) {
      const shouldShow = evaluateInteractionCondition(effectiveBinding.visibilityRule, effectiveComponentData);
      if (!shouldShow) {
        hidden = true;
      }
    }

    for (const mapping of effectiveBinding.propMappings ?? []) {
      const rawVal = getValueByPath(effectiveComponentData, mapping.sourcePath);
      const resolvedVal =
        rawVal !== undefined && rawVal !== null && rawVal !== '' ? rawVal : mapping.fallback || undefined;
      if (resolvedVal !== undefined) {
        nextProps = setByPathImmutable(nextProps, mapping.propPath, resolvedVal);
        appliedBindings.push(`[组件] ${mapping.propPath} <- ${mapping.sourcePath}`);
      }
    }

    // If this component uses its own custom API endpoint, also execute its `data.interactions`
    if (effectiveBinding.sourceMode === 'custom' && effectiveBinding.allowRemoteRules !== false) {
      for (const rule of effectiveComponentData.interactions ?? []) {
        if (!rule.enabled || rule.trigger !== 'onDataLoad') continue;
        if (!evaluateInteractionCondition(rule.condition, effectiveComponentData)) continue;

        let hit = false;
        for (const action of rule.actions) {
          if (action.type === 'setProp' && matchesBlockTarget(action.target, blockId, blockType)) {
            const val =
              typeof action.value === 'string'
                ? interpolateTemplate(action.value, effectiveComponentData)
                : action.value;
            nextProps = setByPathImmutable(nextProps, action.prop, val);
            hit = true;
          } else if (action.type === 'setColor' && matchesBlockTarget(action.target, blockId, blockType)) {
            nextProps = setByPathImmutable(
              nextProps,
              action.prop,
              interpolateTemplate(action.value, effectiveComponentData),
            );
            hit = true;
          } else if (action.type === 'toggleBlock' && matchesBlockTarget(action.target, blockId, blockType)) {
            hidden = !action.visible;
            hit = true;
          } else if (action.type === 'setAction' && matchesBlockTarget(action.target, blockId, blockType)) {
            if (action.ctaUrl !== undefined) {
              nextProps = setByPathImmutable(
                nextProps,
                'ctaUrl',
                interpolateTemplate(action.ctaUrl, effectiveComponentData),
              );
            }
            if (action.ctaText !== undefined) {
              nextProps = setByPathImmutable(
                nextProps,
                'ctaText',
                interpolateTemplate(action.ctaText, effectiveComponentData),
              );
            }
            if (action.webhookUrl !== undefined) {
              nextProps = setByPathImmutable(
                nextProps,
                'webhookUrl',
                interpolateTemplate(action.webhookUrl, effectiveComponentData),
              );
            }
            hit = true;
          }
        }
        if (hit) matchedRuleIds.push(rule.id);
      }
    }
  }

  return {
    props: nextProps as TProps,
    hidden,
    appliedBindings,
    matchedRuleIds,
  };
}

/**
 * Finds all enabled interaction rules matching a runtime event (`onClick` / `onSubmit`)
 * for a given block — combining Page-level rules, Component-level custom API rules,
 * AND Component-level `apiBinding.clickAction`!
 */
export function collectMatchedInteractionActions(params: {
  trigger: 'onClick' | 'onSubmit';
  blockId: string;
  blockType: string;
  config?: PageApiConfig | null;
  data?: GoogleApiData | null;
  componentBinding?: BrickApiBinding | null;
  componentData?: GoogleApiData | null;
}): Array<{ ruleId: string; description: string; action: InteractionAction }> {
  const { trigger, blockId, blockType, config, data, componentBinding, componentData } = params;
  const matched: Array<{ ruleId: string; description: string; action: InteractionAction }> = [];

  if (config?.enabled && data) {
    const pageRules: InteractionRule[] = [
      ...(config.allowRemoteRules !== false ? data.interactions ?? [] : []),
      ...(config.localRules ?? []),
    ];

    for (const rule of pageRules) {
      if (!rule.enabled || rule.trigger !== trigger) continue;
      if (!matchesBlockTarget(rule.targetBlock, blockId, blockType)) continue;
      if (!evaluateInteractionCondition(rule.condition, data)) continue;

      for (const action of rule.actions) {
        matched.push({
          ruleId: rule.id,
          description: rule.description,
          action: deepInterpolateValue(action, data) as InteractionAction,
        });
      }
    }
  }

  if (componentBinding?.enabled) {
    const cData =
      componentBinding.sourceMode === 'custom'
        ? componentData ?? componentBinding.fallbackResponse?.data ?? null
        : data ?? null;

    // 1. Custom API's own interactions
    if (componentBinding.sourceMode === 'custom' && componentBinding.allowRemoteRules !== false && cData) {
      for (const rule of cData.interactions ?? []) {
        if (!rule.enabled || rule.trigger !== trigger) continue;
        if (!matchesBlockTarget(rule.targetBlock, blockId, blockType)) continue;
        if (!evaluateInteractionCondition(rule.condition, cData)) continue;
        for (const action of rule.actions) {
          matched.push({
            ruleId: rule.id,
            description: rule.description,
            action: deepInterpolateValue(action, cData) as InteractionAction,
          });
        }
      }
    }

    // 2. Component's own explicit clickAction config
    const ca = componentBinding.clickAction;
    if (trigger === 'onClick' && ca && ca.type !== 'none' && ca.value.trim()) {
      const val = cData ? interpolateTemplate(ca.value, cData) : ca.value;
      const secondary = cData ? interpolateTemplate(ca.secondaryValue || '', cData) : ca.secondaryValue || '';
      if (ca.type === 'toast') {
        matched.push({
          ruleId: `${blockId}-click-toast`,
          description: '组件级点击提示',
          action: { type: 'toast', message: val, level: 'success' },
        });
      } else if (ca.type === 'copyText') {
        matched.push({
          ruleId: `${blockId}-click-copy`,
          description: '组件级点击复制',
          action: { type: 'copyText', text: val, successMessage: secondary || `已复制 ${val}` },
        });
      } else if (ca.type === 'openUrl') {
        matched.push({
          ruleId: `${blockId}-click-url`,
          description: '组件级点击跳转',
          action: { type: 'openUrl', url: val, newTab: true },
        });
      } else if (ca.type === 'scrollTo') {
        matched.push({
          ruleId: `${blockId}-click-scroll`,
          description: '组件级平滑滚动',
          action: { type: 'scrollTo', selector: val },
        });
      } else if (ca.type === 'webhook') {
        matched.push({
          ruleId: `${blockId}-click-webhook`,
          description: '组件级点击 Webhook',
          action: { type: 'webhook', url: val },
        });
      }
    }
  }

  return matched;
}

/**
 * Extracts flattened browsable field entries from normalized API `data` for visual binding pickers.
 */
export function flattenGoogleApiFields(
  data: GoogleApiData | undefined | null,
): Array<{ path: string; value: string; sampleType: string }> {
  if (!data) return [];
  const entries: Array<{ path: string; value: string; sampleType: string }> = [];
  const seenPaths = new Set<string>();

  const pushEntry = (path: string, val: unknown) => {
    if (seenPaths.has(path)) return;
    seenPaths.add(path);
    entries.push({
      path,
      value: String(val ?? ''),
      sampleType: typeof val,
    });
  };

  const visit = (obj: unknown, prefix: string, depth: number) => {
    if (depth > 4 || obj === null || obj === undefined) return;
    if (Array.isArray(obj)) {
      obj.slice(0, 6).forEach((item, idx) => {
        visit(item, `${prefix}[${idx}]`, depth + 1);
      });
      return;
    }
    if (typeof obj === 'object') {
      for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
        if (FORBIDDEN_PATH_KEYS.has(k)) continue;
        const nextPath = prefix ? `${prefix}.${k}` : k;
        if (v !== null && typeof v === 'object') {
          visit(v, nextPath, depth + 1);
        } else {
          pushEntry(nextPath, v);
        }
      }
    }
  };

  visit(data.fields ?? {}, 'fields', 0);
  if (Array.isArray(data.items) && data.items.length > 0) {
    visit(data.items, 'items', 0);
  }

  // Also expose any extra named top-level arrays (e.g. when a REST/GraphQL payload returns both `products` and `coupons`)
  for (const [k, v] of Object.entries(data)) {
    if (RESERVED_DATA_META_KEYS.has(k) || FORBIDDEN_PATH_KEYS.has(k)) continue;
    if (Array.isArray(v) && v.length > 0) {
      visit(v, k, 0);
    }
  }

  return entries;
}

export const flattenApiFields = flattenGoogleApiFields;

/**
 * Extracts named collection array paths available on a normalized API `data` payload
 * (e.g., `items` plus any multi-collection keys like `products`, `coupons`, `rows`).
 */
export function listBindableArrayPaths(
  data: GoogleApiData | undefined | null,
): Array<{ path: string; length: number }> {
  if (!data) return [];
  const out: Array<{ path: string; length: number }> = [];
  if (Array.isArray(data.items) && data.items.length > 0) {
    out.push({ path: 'items', length: data.items.length });
  }
  for (const [k, v] of Object.entries(data)) {
    if (RESERVED_DATA_META_KEYS.has(k) || FORBIDDEN_PATH_KEYS.has(k)) continue;
    if (Array.isArray(v) && v.length > 0) {
      out.push({ path: k, length: v.length });
    }
  }
  return out;
}
