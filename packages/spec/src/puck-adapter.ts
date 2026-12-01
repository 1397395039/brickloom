import { z } from 'zod';
import { zodToJsonSchema } from 'zod-to-json-schema';
import { baseBrickPropsSchema, type BrickCatalogEntry, type FieldHint } from './brick.js';

export type PuckFieldConfig =
  | { type: 'text'; label?: string }
  | { type: 'textarea'; label?: string }
  | { type: 'number'; label?: string; min?: number; max?: number }
  | { type: 'radio'; label?: string; options: Array<{ label: string; value: string | number | boolean }> }
  | { type: 'select'; label?: string; options: Array<{ label: string; value: string | number | boolean }> }
  | { type: 'object'; label?: string; objectFields: Record<string, PuckFieldConfig> }
  | { type: 'array'; label?: string; arrayFields: Record<string, PuckFieldConfig>; getItemSummary?: (item: any, index?: number) => string }
  | { type: 'custom'; label?: string; render: (params: any) => any }
  | { type: 'slot' };

export type ColorFieldRendererFactory = (label: string, key: string) => (params: any) => any;
export type ImageFieldRendererFactory = (label: string, key: string) => (params: any) => any;
export type DateTimeFieldRendererFactory = (label: string, key: string) => (params: any) => any;
export type UrlFieldRendererFactory = (
  label: string,
  key: string,
  kind: 'url' | 'webhook',
) => (params: any) => any;
export type StringArrayFieldRendererFactory = (label: string, key: string) => (params: any) => any;
export type ApiBindingFieldRendererFactory = (meta: {
  brickName: string;
  brickLabel: string;
  propOptions: Array<{ value: string; label: string; isArray?: boolean }>;
}) => (params: any) => any;

export interface PuckFieldRendererOptions {
  colorFieldRenderer?: ColorFieldRendererFactory;
  imageFieldRenderer?: ImageFieldRendererFactory;
  datetimeFieldRenderer?: DateTimeFieldRendererFactory;
  urlFieldRenderer?: UrlFieldRendererFactory;
  stringArrayFieldRenderer?: StringArrayFieldRendererFactory;
  apiBindingFieldRenderer?: ApiBindingFieldRendererFactory;
}

function unwrapZod(schema: z.ZodTypeAny): z.ZodTypeAny {
  let curr: z.ZodTypeAny = schema;
  while (curr && typeof curr === 'object') {
    const def = (curr as any)._def;
    if (
      curr instanceof z.ZodDefault ||
      curr instanceof z.ZodOptional ||
      curr instanceof z.ZodNullable ||
      curr instanceof z.ZodReadonly ||
      curr instanceof z.ZodCatch
    ) {
      curr = def.innerType;
    } else if (curr instanceof z.ZodEffects) {
      curr = def.schema;
    } else if (curr instanceof z.ZodBranded) {
      curr = def.type;
    } else {
      break;
    }
  }
  return curr;
}

function humanizeKey(key: string): string {
  const dict: Record<string, string> = {
    visibility: '多端可见性',
    buttonBgColor: '按钮背景色',
    buttonTextColor: '按钮文字色',
    numberColor: '数字 / 价格颜色',
    apiBinding: 'API 数据关联',
    headline: '主标题',
    subheadline: '副标题',
    ctaText: '主按钮文案',
    ctaUrl: '主按钮链接',
    secondaryCtaText: '次按钮文案',
    secondaryCtaUrl: '次按钮链接',
    linkUrl: '跳转目标',
    links: '导航菜单项',
    brandText: '品牌名称',
    sticky: '吸顶固定',
    imageUrl: '视觉配图',
    layout: '版式布局',
    title: '标题',
    subtitle: '副标题',
    description: '描述说明',
    items: '列表项',
    products: '商品列表',
    coupons: '优惠券列表',
    tiers: '套餐方案',
    reviews: '口碑评价',
    faqs: '常见问题',
    columns: '桌面端列数',
    webhookUrl: '线索推送 Webhook（飞书/企微）',
    submitText: '提交按钮文案',
    successMessage: '提交成功提示',
    priceText: '促销价展示',
    originalPriceText: '划线原价',
    supportTitle: '客服弹窗标题',
    supportNote: '客服/微信说明',
    endTimeIso: '截止时间（ISO）',
    endedText: '结束文案',
    badgeText: '促销角标',
    name: '名称',
    price: '现价',
    originalPrice: '原价',
    tag: '标签',
    discount: '优惠力度',
    condition: '使用门槛',
    code: '券码',
    author: '用户昵称',
    role: '购买品类/身份',
    content: '评价内容',
    rating: '评分',
    question: '问题',
    answer: '解答',
    metric: '核心数字',
    label: '说明',
    highlighted: '主推高亮',
    features: '权益清单',
    buttonText: '按钮文案',
    ratio: '分栏比例',
  };
  return dict[key] ?? key;
}

function zodTypeToPuckField(
  key: string,
  rawSchema: z.ZodTypeAny,
  hint?: FieldHint,
  renderers?: PuckFieldRendererOptions,
): PuckFieldConfig {
  const schema = unwrapZod(rawSchema);
  const label = hint?.label ?? humanizeKey(key);

  if (
    renderers?.colorFieldRenderer &&
    (hint?.widget === 'color' ||
      key === 'buttonBgColor' ||
      key === 'buttonTextColor' ||
      key === 'numberColor' ||
      /color$/i.test(key))
  ) {
    return {
      type: 'custom',
      label,
      render: renderers.colorFieldRenderer(label, key),
    };
  }

  if (
    renderers?.imageFieldRenderer &&
    (hint?.widget === 'image' || /^(?:image|avatar|cover|banner|photo|logo|qr)Url$/i.test(key) || key === 'imageUrl')
  ) {
    return {
      type: 'custom',
      label,
      render: renderers.imageFieldRenderer(label, key),
    };
  }

  if (
    renderers?.datetimeFieldRenderer &&
    (hint?.widget === 'datetime' || /^(?:end|start)TimeIso$/i.test(key))
  ) {
    return {
      type: 'custom',
      label,
      render: renderers.datetimeFieldRenderer(label, key),
    };
  }

  if (
    renderers?.urlFieldRenderer &&
    (hint?.widget === 'url' ||
      hint?.widget === 'webhook' ||
      key === 'webhookUrl' ||
      /(?:Url|Link|Href)$/.test(key))
  ) {
    const kind = hint?.widget === 'webhook' || key === 'webhookUrl' ? 'webhook' : 'url';
    return {
      type: 'custom',
      label,
      render: renderers.urlFieldRenderer(label, key, kind),
    };
  }

  if (key === 'visibility') {
    return {
      type: 'select',
      label,
      options: [
        { label: '全端显示（H5 + PC）', value: 'all' },
        { label: '仅移动端 H5', value: 'h5-only' },
        { label: '仅桌面端 PC', value: 'pc-only' },
      ],
    };
  }

  if (hint?.options) {
    return { type: 'select', label, options: hint.options };
  }

  if (schema instanceof z.ZodBoolean) {
    return {
      type: 'radio',
      label,
      options: [
        { label: '开启', value: true },
        { label: '关闭', value: false },
      ],
    };
  }

  if (schema instanceof z.ZodEnum) {
    const values = schema.options as string[];
    return {
      type: 'select',
      label,
      options: values.map((v) => ({ label: v, value: v })),
    };
  }

  if (schema instanceof z.ZodLiteral) {
    const val = schema.value;
    if (typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean') {
      return {
        type: 'select',
        label,
        options: [{ label: String(val), value: val }],
      };
    }
  }

  if (schema instanceof z.ZodUnion) {
    const opts = (schema.options as z.ZodTypeAny[]).map(unwrapZod);
    if (opts.length > 0 && opts.every((o) => o instanceof z.ZodLiteral)) {
      const literalValues = opts
        .map((o) => (o as z.ZodLiteral<any>).value)
        .filter((v): v is string | number | boolean => ['string', 'number', 'boolean'].includes(typeof v));
      if (literalValues.length > 0) {
        return {
          type: 'select',
          label,
          options: literalValues.map((v) => ({ label: String(v), value: v })),
        };
      }
    }
  }

  if (schema instanceof z.ZodNumber) {
    const min = typeof schema.minValue === 'number' ? schema.minValue : undefined;
    const max = typeof schema.maxValue === 'number' ? schema.maxValue : undefined;
    return { type: 'number', label, ...(min !== undefined ? { min } : {}), ...(max !== undefined ? { max } : {}) };
  }

  if (schema instanceof z.ZodObject) {
    const shape = schema.shape as Record<string, z.ZodTypeAny>;
    const objectFields: Record<string, PuckFieldConfig> = {};
    for (const [childKey, childSchema] of Object.entries(shape)) {
      objectFields[childKey] = zodTypeToPuckField(childKey, childSchema, undefined, renderers);
    }
    return { type: 'object', label, objectFields };
  }

  if (schema instanceof z.ZodArray) {
    const elem = unwrapZod(schema.element);
    if (elem instanceof z.ZodObject) {
      const shape = elem.shape as Record<string, z.ZodTypeAny>;
      const arrayFields: Record<string, PuckFieldConfig> = {};
      for (const [childKey, childSchema] of Object.entries(shape)) {
        arrayFields[childKey] = zodTypeToPuckField(childKey, childSchema, undefined, renderers);
      }
      return {
        type: 'array',
        label,
        arrayFields,
        getItemSummary: (item: any, idx?: number) =>
          item?.title || item?.name || item?.label || item?.question || item?.author || item?.discount || `条目 ${(idx ?? 0) + 1}`,
      };
    }
    if (renderers?.stringArrayFieldRenderer) {
      return {
        type: 'custom',
        label,
        render: renderers.stringArrayFieldRenderer(label, key),
      };
    }
    return {
      type: 'array',
      label,
      arrayFields: {
        value: { type: 'text', label: '内容' },
      },
    };
  }

  if (hint?.widget === 'textarea' || /description|subheadline|answer|content|note|message/i.test(key)) {
    return { type: 'textarea', label };
  }

  return { type: 'text', label };
}

/**
 * Automatically maps a BrickCatalogEntry's Zod propsSchema into @puckeditor/core fields.
 */
export function brickSchemaToPuckFields(
  entry: BrickCatalogEntry,
  options?: PuckFieldRendererOptions,
): Record<string, PuckFieldConfig> {
  const shape = entry.propsSchema.shape as Record<string, z.ZodTypeAny>;
  const fields: Record<string, PuckFieldConfig> = {};

  // Collect bindable prop options for THIS specific component so the component API picker knows exact fields!
  const propOptions: Array<{ value: string; label: string; isArray?: boolean }> = [];
  for (const [k, s] of Object.entries(shape)) {
    if (k === 'apiBinding' || k === 'visibility' || k === 'styleConfig') continue;
    const inner = unwrapZod(s);
    const label = entry.fieldHints?.[k]?.label ?? humanizeKey(k);
    propOptions.push({
      value: k,
      label: `${label} (${k})`,
      isArray: inner instanceof z.ZodArray,
    });
  }

  for (const [key, fieldSchema] of Object.entries(shape)) {
    if (key === 'styleConfig') {
      continue;
    }
    if (key === 'apiBinding') {
      if (options?.apiBindingFieldRenderer) {
        fields[key] = {
          type: 'custom',
          label: 'API 数据关联',
          render: options.apiBindingFieldRenderer({
            brickName: entry.meta.name,
            brickLabel: entry.meta.label,
            propOptions,
          }),
        };
      }
      continue;
    }
    if (entry.meta.slotFields?.includes(key)) {
      continue;
    }
    fields[key] = zodTypeToPuckField(key, fieldSchema, entry.fieldHints?.[key], options);
  }

  if (entry.meta.slotFields) {
    for (const slotKey of entry.meta.slotFields) {
      fields[slotKey] = { type: 'slot' };
    }
  }

  return fields;
}

/**
 * Converts a BrickCatalogEntry's Zod schema into standard JSON Schema for MCP / LLM structured outputs.
 */
export function brickToJsonSchema(entry: BrickCatalogEntry): Record<string, unknown> {
  return zodToJsonSchema(entry.propsSchema, {
    name: entry.meta.name,
    $refStrategy: 'none',
  }) as Record<string, unknown>;
}

function resolveRootJsonSchemaObject(raw: Record<string, unknown>): Record<string, unknown> {
  if (typeof raw.$ref === 'string' && raw.$ref.startsWith('#/definitions/')) {
    const key = raw.$ref.slice('#/definitions/'.length);
    const defs = raw.definitions as Record<string, unknown> | undefined;
    const target = defs?.[key];
    if (target && typeof target === 'object' && !Array.isArray(target)) {
      return target as Record<string, unknown>;
    }
  }
  return raw;
}

function jsonSchemaNodeToZod(node: unknown, fallbackDefault?: unknown): z.ZodTypeAny {
  if (!node || typeof node !== 'object' || Array.isArray(node)) {
    return fallbackDefault !== undefined ? z.unknown().default(fallbackDefault) : z.unknown().optional();
  }
  const s = node as Record<string, unknown>;
  let isNullable = false;
  let effectiveType = s.type;
  if (Array.isArray(s.type)) {
    const nonNull = s.type.filter((t) => t !== 'null');
    isNullable = s.type.includes('null');
    effectiveType = nonNull[0];
  }

  const unionList = (Array.isArray(s.anyOf) ? s.anyOf : Array.isArray(s.oneOf) ? s.oneOf : null) as
    | Array<Record<string, unknown>>
    | null;
  if (unionList && unionList.length > 0) {
    const nonNullBranches = unionList.filter((b) => b && b.type !== 'null');
    if (nonNullBranches.length < unionList.length) isNullable = true;
    if (
      nonNullBranches.length > 0 &&
      nonNullBranches.every((b) => typeof b.const === 'string')
    ) {
      const vals = nonNullBranches.map((b) => b.const as string) as [string, ...string[]];
      let res: z.ZodTypeAny = z.enum(vals);
      if (isNullable) res = res.nullable();
      const effDef = s.default !== undefined ? s.default : fallbackDefault;
      if (effDef !== undefined) res = res.default(effDef);
      if (typeof s.description === 'string' && s.description.trim()) res = res.describe(s.description);
      return res;
    }
    if (nonNullBranches.length === 1) {
      let inner = jsonSchemaNodeToZod(nonNullBranches[0], fallbackDefault);
      if (isNullable) inner = inner.nullable();
      return inner;
    }
  }

  let result: z.ZodTypeAny;

  if (typeof s.const === 'string' || typeof s.const === 'number' || typeof s.const === 'boolean') {
    result = z.literal(s.const);
  } else if (Array.isArray(s.enum) && s.enum.length > 0 && s.enum.every((v) => typeof v === 'string')) {
    const vals = s.enum as [string, ...string[]];
    result = z.enum(vals);
  } else if (effectiveType === 'boolean') {
    result = z.boolean();
  } else if (effectiveType === 'number' || effectiveType === 'integer') {
    let num = effectiveType === 'integer' ? z.number().int() : z.number();
    if (typeof s.minimum === 'number') num = num.min(s.minimum);
    if (typeof s.exclusiveMinimum === 'number') num = num.gt(s.exclusiveMinimum);
    if (typeof s.maximum === 'number') num = num.max(s.maximum);
    if (typeof s.exclusiveMaximum === 'number') num = num.lt(s.exclusiveMaximum);
    result = num;
  } else if (effectiveType === 'array') {
    let arr = z.array(jsonSchemaNodeToZod(s.items));
    if (typeof s.minItems === 'number') arr = arr.min(s.minItems);
    if (typeof s.maxItems === 'number') arr = arr.max(s.maxItems);
    result = arr;
  } else if (effectiveType === 'object') {
    const props = s.properties as Record<string, unknown> | undefined;
    if (props && typeof props === 'object') {
      const reqSet = new Set(Array.isArray(s.required) ? (s.required as string[]) : []);
      const shape: Record<string, z.ZodTypeAny> = {};
      for (const [k, v] of Object.entries(props)) {
        const subDefault =
          fallbackDefault && typeof fallbackDefault === 'object' && !Array.isArray(fallbackDefault)
            ? (fallbackDefault as Record<string, unknown>)[k]
            : undefined;
        let child = jsonSchemaNodeToZod(v, subDefault);
        if (!reqSet.has(k) && !(child instanceof z.ZodDefault) && !(child instanceof z.ZodOptional)) {
          child = child.optional();
        }
        shape[k] = child;
      }
      result = z.object(shape);
    } else {
      result = z.record(z.unknown());
    }
  } else {
    let str = z.string();
    if (typeof s.minLength === 'number') str = str.min(s.minLength);
    if (typeof s.maxLength === 'number') str = str.max(s.maxLength);
    result = str;
  }

  if (isNullable) {
    result = result.nullable();
  }

  const effectiveDefault = s.default !== undefined ? s.default : fallbackDefault;
  if (effectiveDefault !== undefined) {
    result = result.default(effectiveDefault);
  }
  if (typeof s.description === 'string' && s.description.trim()) {
    result = result.describe(s.description);
  }
  return result;
}

/**
 * Reconstructs a live ZodObject extending `baseBrickPropsSchema` from a compiled
 * JSON Schema (produced by `zod-to-json-schema`). Enables browser & server code
 * to validate props and generate Puck Inspector fields without eval'ing uploaded `schema.ts`.
 */
export function jsonSchemaToZodObject(
  rawJsonSchema?: Record<string, unknown> | null,
  defaultProps?: Record<string, unknown>,
): z.ZodObject<any> {
  if (!rawJsonSchema || typeof rawJsonSchema !== 'object') {
    return baseBrickPropsSchema.passthrough();
  }
  const root = resolveRootJsonSchemaObject(rawJsonSchema);
  const props = root.properties as Record<string, unknown> | undefined;
  if (!props || typeof props !== 'object') {
    return baseBrickPropsSchema.passthrough();
  }

  const baseKeys = new Set(Object.keys(baseBrickPropsSchema.shape));
  const reqSet = new Set(Array.isArray(root.required) ? (root.required as string[]) : []);
  const extraShape: Record<string, z.ZodTypeAny> = {};

  for (const [key, propNode] of Object.entries(props)) {
    if (baseKeys.has(key)) continue;
    const defVal = defaultProps?.[key];
    let zodField = jsonSchemaNodeToZod(propNode, defVal);
    if (!reqSet.has(key) && !(zodField instanceof z.ZodDefault) && !(zodField instanceof z.ZodOptional)) {
      zodField = zodField.optional();
    }
    extraShape[key] = zodField;
  }

  return baseBrickPropsSchema.extend(extraShape);
}

/**
 * Directly converts a serialized JSON Schema + meta into @puckeditor/core fields.
 */
export function jsonSchemaToPuckFields(
  meta: BrickCatalogEntry['meta'],
  rawJsonSchema: Record<string, unknown> | undefined,
  defaultProps: Record<string, unknown>,
  fieldHints?: Record<string, FieldHint>,
  options?: PuckFieldRendererOptions,
): Record<string, PuckFieldConfig> {
  const propsSchema = jsonSchemaToZodObject(rawJsonSchema, defaultProps);
  return brickSchemaToPuckFields(
    {
      meta,
      propsSchema,
      defaultProps,
      fieldHints,
    },
    options,
  );
}
