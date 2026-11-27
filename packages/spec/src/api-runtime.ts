import { z } from 'zod';

// ---------------------------------------------------------------------------
// Google JSON Style Guide & Google Cloud AIP-193 Compliant API Protocol
// Ref: https://google.github.io/styleguide/jsoncstyleguide.xml
// ---------------------------------------------------------------------------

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

export const GoogleApiResponseSchema = z.object({
  apiVersion: z.string().default('1.0'),
  context: z.string().optional(),
  id: z.string().optional(),
  data: GoogleApiDataSchema.optional(),
  error: GoogleApiErrorSchema.optional(),
});
export type GoogleApiResponse = z.infer<typeof GoogleApiResponseSchema>;

export const FieldBindingSchema = z.object({
  id: z.string().min(1),
  targetBlock: z.string().min(1).describe('组件 ID、组件类型名（如 HeroPromo）或 *'),
  propPath: z.string().min(1).describe('目标属性名或路径，如 headline / ctaText / buttonBgColor / numberColor'),
  sourcePath: z.string().min(1).describe('接口 data 下的取值路径，如 fields.hero.headline 或 items[0].price'),
  fallback: z.string().default(''),
});
export type FieldBinding = z.infer<typeof FieldBindingSchema>;

export const ComponentPropMappingSchema = z.object({
  id: z.string().min(1),
  propPath: z.string().min(1).describe('当前组件的属性名，如 headline / products / coupons / buttonBgColor / numberColor'),
  sourcePath: z.string().min(1).describe('接口 data 下的取值路径，如 fields.hero.headline 或 items'),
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
 * - `'page'`: shared Page-level Google API payload (zero duplicate requests)
 * - `'custom'`: its own dedicated Google JSON Style Guide API endpoint
 */
export const BrickApiBindingSchema = z.object({
  enabled: z.boolean().default(false),
  sourceMode: z.enum(['page', 'custom']).default('page'),
  endpoint: z.string().default(''),
  method: z.enum(['GET', 'POST']).default('GET'),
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

export const ApiHeaderEntrySchema = z.object({
  key: z.string(),
  value: z.string(),
});
export type ApiHeaderEntry = z.infer<typeof ApiHeaderEntrySchema>;

export const PageApiConfigSchema = z.object({
  enabled: z.boolean().default(false),
  endpoint: z.string().default(''),
  method: z.enum(['GET', 'POST']).default('GET'),
  headers: z.array(ApiHeaderEntrySchema).default([]),
  requestBody: z.string().default(''),
  refreshIntervalSec: z.number().int().min(0).max(3600).default(0),
  responseProtocol: z.literal('google-json').default('google-json'),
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
  apiVersion: string;
  context?: string;
  data?: GoogleApiData;
  error?: GoogleApiError;
  issues: string[];
}

/**
 * Validates and parses a JSON payload following Google JSON Style Guide / AIP-193:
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
      apiVersion: parsed.data.apiVersion,
      context: parsed.data.context,
      error: parsed.data.error,
      issues,
    };
  }

  return {
    ok: true,
    protocolValid: issues.length === 0,
    apiVersion: parsed.data.apiVersion,
    context: parsed.data.context,
    data: parsed.data.data,
    issues,
  };
}

const FORBIDDEN_PATH_KEYS = new Set(['__proto__', 'prototype', 'constructor']);

function hasForbiddenPathKey(tokens: readonly string[]): boolean {
  return tokens.some((t) => FORBIDDEN_PATH_KEYS.has(t));
}

function walkNestedPath(root: unknown, expr: string): unknown {
  const tokens = expr
    .replace(/\[(\d+)\]/g, '.$1')
    .split('.')
    .filter(Boolean);
  if (hasForbiddenPathKey(tokens)) return undefined;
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
 * Safely reads nested dot/bracket paths from a Google API `data` payload.
 * Supports:
 * - Exact `'items'` returning the full `data.items` array (ideal for ProductShowcase/CouponStrip/PricingTiers!)
 * - Direct keys inside `data.fields` (including flattened dot keys like `fields["hero.headline"]`)
 * - Nested paths inside `data.fields` (`hero.headline`, `fields.hero.headline`)
 * - Array index paths inside `data.items` (`items[0].price`, `items.0.title`)
 * - Top-level custom keys on `data`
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

  // 2. Try nested walk on `data` directly (handles `fields.a.b`, `items[0].price`, `kind`, etc.)
  const fromData = walkNestedPath(data, path);
  if (fromData !== undefined) return fromData;

  // 3. Fallback: nested walk inside `data.fields`
  return walkNestedPath(fields, strippedFieldsPrefix);
}

/**
 * Replaces `{{path}}` placeholders in a string using Google API `data`.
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

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  if ('$$typeof' in value) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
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
 * 2) Component-level `apiBinding` (bound to either the shared Page API or this component's own custom Google API):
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

    // If this component uses its own custom Google API endpoint, also execute its `data.interactions`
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
 * Extracts flattened browsable field entries from Google API `data` for visual binding pickers.
 */
export function flattenGoogleApiFields(
  data: GoogleApiData | undefined | null,
): Array<{ path: string; value: string; sampleType: string }> {
  if (!data) return [];
  const entries: Array<{ path: string; value: string; sampleType: string }> = [];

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
        const nextPath = prefix ? `${prefix}.${k}` : k;
        if (v !== null && typeof v === 'object') {
          visit(v, nextPath, depth + 1);
        } else {
          entries.push({
            path: nextPath,
            value: String(v ?? ''),
            sampleType: typeof v,
          });
        }
      }
    }
  };

  visit(data.fields ?? {}, 'fields', 0);
  if (Array.isArray(data.items) && data.items.length > 0) {
    visit(data.items, 'items', 0);
  }
  return entries;
}
