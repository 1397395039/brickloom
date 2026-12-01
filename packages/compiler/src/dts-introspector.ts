import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import type { ExternalDiscoveredComponent, FieldHint } from '@brick/spec';

const introspectorDir = dirname(fileURLToPath(import.meta.url));
const MONOREPO_ROOT = resolve(introspectorDir, '../../..');

export interface IntrospectedComponentSchema {
  exportName: string;
  brickName: string;
  label: string;
  description: string;
  propsJsonSchema: Record<string, unknown>;
  defaultProps: Record<string, unknown>;
  fieldHints: Record<string, FieldHint>;
  slotFields: string[];
  hasDualChildren: boolean;
  actionPropNames: string[];
  propCount: number;
}

export interface PackageIntrospectionResult {
  packageName: string;
  packageVersion: string;
  typesEntryPath: string | null;
  styleEntryPath: string | null;
  components: IntrospectedComponentSchema[];
}

const SKIP_EXPORT_NAMES = new Set([
  'ConfigProvider',
  'LocaleProvider',
  'ThemeProvider',
  'Portal',
  'Fragment',
  'StrictMode',
  'Suspense',
  'Profiler',
  'version',
]);

const SKIP_DOM_PROP_PREFIXES = ['aria-', 'data-', 'onMouse', 'onPointer', 'onTouch', 'onKey', 'onFocus', 'onBlur', 'onDrag', 'onWheel', 'onAnimation', 'onTransition', 'onComposition', 'onScroll', 'onCopy', 'onCut', 'onPaste'];

const SKIP_NOISE_PROPS = new Set([
  'key',
  'ref',
  'style',
  'prefixCls',
  'rootClassName',
  'getPopupContainer',
  'getContainer',
  'dangerouslySetInnerHTML',
  'tabIndex',
  'role',
  'id',
  'slot',
  'dir',
  'lang',
  'translate',
  ' hidden',
  'draggable',
  'contentEditable',
  'spellCheck',
  'suppressContentEditableWarning',
  'suppressHydrationWarning',
]);

/**
 * Generates a deterministic, valid Brick PascalCase identifier `/^[A-Z][a-zA-Z0-9]{2,40}$/`
 * from an arbitrary npm package name and component export name.
 */
export function buildExternalBrickName(packageName: string, exportName: string): string {
  const shortPkg = packageName
    .replace(/^@/, '')
    .split(/[/_-]+/)
    .filter((seg) => seg && !['react', 'web', 'ui', 'design', 'components', 'next'].includes(seg.toLowerCase()))
    .slice(0, 2)
    .map((s) => s.replace(/[^a-zA-Z0-9]/g, ''))
    .filter(Boolean)
    .map((s) => s.charAt(0).toUpperCase() + s.slice(1, 6).toLowerCase())
    .join('');

  const prefix = shortPkg || 'Pkg';
  const compClean = exportName
    .split(/[._-]+/)
    .map((s) => s.replace(/[^a-zA-Z0-9]/g, ''))
    .filter(Boolean)
    .map((s) => s.charAt(0).toUpperCase() + s.slice(1))
    .join('');

  let combined = `Ext${prefix}${compClean}`.slice(0, 40);
  if (combined.length < 3) combined = `${combined}Box`;
  return combined;
}

function resolveTypesEntry(pkgDir: string, pkgJson: Record<string, any>): string | null {
  const candidates: string[] = [];
  const exportsField = pkgJson.exports;
  if (exportsField && typeof exportsField === 'object') {
    const rootExp = exportsField['.'] ?? exportsField;
    if (typeof rootExp === 'object' && rootExp !== null) {
      for (const key of ['types', 'import', 'default', 'require']) {
        const branch = rootExp[key];
        if (typeof branch === 'string' && /\.d\.[cm]?ts$/.test(branch)) {
          candidates.push(branch);
        } else if (branch && typeof branch === 'object' && typeof branch.types === 'string') {
          candidates.push(branch.types);
        }
      }
    }
  }
  if (typeof pkgJson.types === 'string') candidates.push(pkgJson.types);
  if (typeof pkgJson.typings === 'string') candidates.push(pkgJson.typings);
  candidates.push(
    'index.d.ts',
    'dist/index.d.ts',
    'es/index.d.ts',
    'lib/index.d.ts',
    'types/index.d.ts',
  );

  for (const rel of candidates) {
    const abs = resolve(pkgDir, rel);
    if (existsSync(abs)) return abs;
  }
  return null;
}

function resolveStyleEntry(pkgDir: string, pkgJson: Record<string, any>): string | null {
  const candidates: string[] = [];
  if (typeof pkgJson.style === 'string') candidates.push(pkgJson.style);
  if (typeof pkgJson.SideEffects === 'string' && pkgJson.SideEffects.endsWith('.css')) {
    candidates.push(pkgJson.SideEffects);
  }
  candidates.push(
    'dist/css/arco.css',
    'dist/arco.css',
    'dist/reset.css',
    'dist/style.css',
    'dist/index.css',
    'es/global/global.css',
    'es/style/index.css',
    'index.css',
  );

  for (const rel of candidates) {
    const abs = resolve(pkgDir, rel);
    if (existsSync(abs) && abs.endsWith('.css')) return abs;
  }
  return null;
}

function isReactNodeLikeType(type: ts.Type, checker: ts.TypeChecker): boolean {
  const str = checker.typeToString(type);
  if (
    /\bReactNode\b|\bJSX\.Element\b|\bReactElement\b/.test(str) &&
    !/=>/.test(str)
  ) {
    return true;
  }
  if (type.isUnion()) {
    const hasElement = type.types.some((t) => {
      const s = checker.typeToString(t);
      return /\bReactElement\b|\bReactPortal\b|\bJSX\.Element\b/.test(s);
    });
    if (hasElement) return true;
  }
  return false;
}

function isFunctionLikeType(type: ts.Type): boolean {
  if (type.getCallSignatures().length > 0) return true;
  if (type.isUnion()) {
    const nonUndefined = type.types.filter(
      (t) => !(t.flags & (ts.TypeFlags.Undefined | ts.TypeFlags.Null)),
    );
    return nonUndefined.length > 0 && nonUndefined.every((t) => t.getCallSignatures().length > 0);
  }
  return false;
}

function extractPropsTypeFromComponentType(
  compType: ts.Type,
  checker: ts.TypeChecker,
): ts.Type | null {
  const callSigs = compType.getCallSignatures();
  if (callSigs.length > 0) {
    const sig = callSigs[0]!;
    const retStr = checker.typeToString(sig.getReturnType());
    // Exclude plain utility functions returning numbers/booleans/plain objects that aren't JSX/ReactNode
    if (/^(void|boolean|number|symbol|never)$/.test(retStr)) {
      return null;
    }
    if (sig.parameters.length === 0) {
      return null;
    }
    const firstParam = sig.parameters[0]!;
    const decl = firstParam.valueDeclaration ?? firstParam.declarations?.[0];
    return decl ? checker.getTypeOfSymbolAtLocation(firstParam, decl) : checker.getDeclaredTypeOfSymbol(firstParam);
  }

  const constructSigs = compType.getConstructSignatures();
  if (constructSigs.length > 0) {
    const sig = constructSigs[0]!;
    const instType = sig.getReturnType();
    const renderProp = instType.getProperty('render');
    if (!renderProp) return null;
    if (sig.parameters.length === 0) return null;
    const firstParam = sig.parameters[0]!;
    const decl = firstParam.valueDeclaration ?? firstParam.declarations?.[0];
    return decl ? checker.getTypeOfSymbolAtLocation(firstParam, decl) : checker.getDeclaredTypeOfSymbol(firstParam);
  }

  // ForwardRefExoticComponent / MemoExoticComponent (`$$typeof` or `propTypes` / callable intersection)
  if (compType.isIntersection()) {
    for (const part of compType.types) {
      const found = extractPropsTypeFromComponentType(part, checker);
      if (found) return found;
    }
  }

  return null;
}

function isLikelyReactComponent(
  exportName: string,
  compType: ts.Type,
  checker: ts.TypeChecker,
): boolean {
  if (!/^[A-Z]/.test(exportName)) return false;
  if (SKIP_EXPORT_NAMES.has(exportName)) return false;

  const typeText = checker.typeToString(compType);
  if (
    /\b(FC|FunctionComponent|ComponentClass|ForwardRefExoticComponent|MemoExoticComponent|NamedExoticComponent|ComponentType)\b/.test(
      typeText,
    )
  ) {
    return true;
  }

  const callSigs = compType.getCallSignatures();
  if (callSigs.length > 0) {
    const retStr = checker.typeToString(callSigs[0]!.getReturnType());
    if (/\b(Element|ReactElement|ReactNode|JSX)\b/.test(retStr) || retStr.includes('null')) {
      return true;
    }
  }

  const constructSigs = compType.getConstructSignatures();
  if (constructSigs.length > 0) {
    const inst = constructSigs[0]!.getReturnType();
    if (inst.getProperty('render')) return true;
  }

  if (compType.isIntersection()) {
    return compType.types.some((part) => isLikelyReactComponent(exportName, part, checker));
  }

  return false;
}

function mapTsTypeToJsonSchema(
  propType: ts.Type,
  checker: ts.TypeChecker,
  depth = 0,
): { schema: Record<string, unknown>; defaultVal?: unknown } | null {
  if (depth > 2) return null;

  // Strip undefined / null from union
  if (propType.isUnion()) {
    const branches = propType.types.filter(
      (t) => !(t.flags & (ts.TypeFlags.Undefined | ts.TypeFlags.Null | ts.TypeFlags.Void)),
    );
    if (branches.length === 0) return null;

    // Boolean union (`true | false`)
    if (branches.every((t) => Boolean(t.flags & ts.TypeFlags.BooleanLiteral))) {
      return { schema: { type: 'boolean' } };
    }

    // String literal enum (`'primary' | 'secondary' | 'outline'`)
    const strLiterals = branches.filter((t): t is ts.StringLiteralType => t.isStringLiteral());
    if (strLiterals.length >= 2 && strLiterals.length === branches.length) {
      const vals = Array.from(new Set(strLiterals.map((l) => l.value))).filter(Boolean);
      if (vals.length > 0 && vals.length <= 20) {
        return { schema: { type: 'string', enum: vals }, defaultVal: pickBestEnumDefault(vals) };
      }
    }

    // If union includes string (`ReactNode | string` or `'sm' | string`), prefer string
    if (branches.some((t) => Boolean(t.flags & ts.TypeFlags.String))) {
      return { schema: { type: 'string' } };
    }
    if (branches.some((t) => Boolean(t.flags & ts.TypeFlags.Number))) {
      return { schema: { type: 'number' } };
    }
    if (branches.length === 1) {
      return mapTsTypeToJsonSchema(branches[0]!, checker, depth);
    }
  }

  if (propType.flags & (ts.TypeFlags.Boolean | ts.TypeFlags.BooleanLiteral)) {
    return { schema: { type: 'boolean' } };
  }
  if (propType.flags & (ts.TypeFlags.Number | ts.TypeFlags.NumberLiteral)) {
    return { schema: { type: 'number' } };
  }
  if (propType.isStringLiteral()) {
    return { schema: { type: 'string', enum: [propType.value] }, defaultVal: propType.value };
  }
  if (propType.flags & ts.TypeFlags.String) {
    return { schema: { type: 'string' } };
  }

  // Array types (`Array<Item>` or `Item[]`)
  if (checker.isArrayType(propType)) {
    const typeArgs = checker.getTypeArguments(propType as ts.TypeReference);
    const elemType = typeArgs[0];
    if (!elemType) return null;
    const elemMapped = mapTsTypeToJsonSchema(elemType, checker, depth + 1);
    if (!elemMapped) return null;
    return {
      schema: {
        type: 'array',
        items: elemMapped.schema,
      },
    };
  }

  // Plain object literal / interface for nested item configurations (depth >= 1 or small shape)
  if (
    depth >= 1 &&
    (propType.flags & ts.TypeFlags.Object) &&
    !isFunctionLikeType(propType)
  ) {
    const subProps = propType.getProperties();
    if (subProps.length > 0 && subProps.length <= 45) {
      const PRIORITY_ITEM_KEYS = [
        'title',
        'label',
        'subTitle',
        'subtitle',
        'description',
        'content',
        'children',
        'value',
        'key',
        'status',
        'href',
        'color',
        'disabled',
      ];
      const priorityMap = new Map(PRIORITY_ITEM_KEYS.map((k, idx) => [k, idx]));
      const prioritized: Array<{ sym: ts.Symbol; rank: number }> = [];
      const rest: ts.Symbol[] = [];
      for (const s of subProps) {
        const r = priorityMap.get(s.getName());
        if (r !== undefined) prioritized.push({ sym: s, rank: r });
        else rest.push(s);
      }
      const orderedPriority: ts.Symbol[] = [];
      for (let i = 0; i < PRIORITY_ITEM_KEYS.length; i++) {
        const hit = prioritized.find((p) => p.rank === i);
        if (hit) orderedPriority.push(hit.sym);
      }
      const sortedSubProps = [...orderedPriority, ...rest];
      const properties: Record<string, unknown> = {};
      for (const sp of sortedSubProps) {
        if (Object.keys(properties).length >= 10) break;
        const name = sp.getName();
        if (name.startsWith('_') || SKIP_NOISE_PROPS.has(name) || name === 'icon' || name === 'className') continue;
        if (SKIP_DOM_PROP_PREFIXES.some((p) => name.startsWith(p))) continue;
        const decl = sp.valueDeclaration ?? sp.declarations?.[0];
        const spType = decl ? checker.getTypeOfSymbolAtLocation(sp, decl) : checker.getDeclaredTypeOfSymbol(sp);
        if (isFunctionLikeType(spType)) continue;
        if (isReactNodeLikeType(spType, checker)) {
          properties[name] = { type: 'string' };
          continue;
        }
        const mapped = mapTsTypeToJsonSchema(spType, checker, depth + 1);
        if (mapped) {
          properties[name] = mapped.schema;
        }
      }
      if (Object.keys(properties).length > 0) {
        return { schema: { type: 'object', properties } };
      }
    }
  }

  return null;
}

const PREFERRED_ENUM_DEFAULTS = [
  'default',
  'normal',
  'primary',
  'process',
  'info',
  'horizontal',
  'medium',
  'middle',
  'md',
  'center',
  'left',
  'outline',
  'solid',
];

const AVOID_ENUM_DEFAULTS = new Set(['error', 'danger', 'fail', 'exception', 'destructive']);

function pickBestEnumDefault(vals: readonly string[]): string {
  for (const pref of PREFERRED_ENUM_DEFAULTS) {
    const exact = vals.find((v) => v.toLowerCase() === pref);
    if (exact) return exact;
  }
  const nonNegative = vals.find((v) => !AVOID_ENUM_DEFAULTS.has(v.toLowerCase()));
  return nonNegative ?? vals[0]!;
}

function getSymbolDocInfo(sym: ts.Symbol, checker: ts.TypeChecker): { comment: string; defaultTag?: string } {
  const comment = ts.displayPartsToString(sym.getDocumentationComment(checker)).trim();
  const tags = sym.getJsDocTags(checker);
  const defTag = tags.find((t) => t.name === 'default' || t.name === 'defaultValue');
  const defText = defTag?.text ? ts.displayPartsToString(defTag.text).trim() : undefined;
  return {
    comment: comment.split(/\r?\n/)[0]?.slice(0, 60) || '',
    defaultTag: defText,
  };
}

function buildComponentSchemaFromPropsType(params: {
  packageName: string;
  exportName: string;
  propsType: ts.Type | null;
  compDoc: string;
  checker: ts.TypeChecker;
}): IntrospectedComponentSchema {
  const { packageName, exportName, propsType, compDoc, checker } = params;
  const brickName = buildExternalBrickName(packageName, exportName);
  const properties: Record<string, unknown> = {
    className: { type: 'string', description: '附加 Tailwind / 自定义样式类名' },
  };
  const defaultProps: Record<string, unknown> = {
    visibility: 'all',
    className: '',
  };
  const fieldHints: Record<string, FieldHint> = {
    className: { label: '附加样式类名' },
  };
  const slotFields: string[] = [];
  const actionPropNames: string[] = [];
  let hasDualChildren = false;

  if (propsType) {
    const allProps = propsType.getProperties();
    let keptCount = 0;

    for (const propSym of allProps) {
      if (keptCount >= 28) break;
      const name = propSym.getName();
      if (name.startsWith('_') || SKIP_NOISE_PROPS.has(name)) continue;
      if (SKIP_DOM_PROP_PREFIXES.some((p) => name.startsWith(p))) continue;

      // Skip props declared purely in @types/react DOMAttributes / HTMLAttributes unless it's `children`, `title`, `disabled`, `type`, `value`, `placeholder`, `href`, `src`, `alt`, `open`, `checked`, `onClick`
      const declFile = propSym.declarations?.[0]?.getSourceFile()?.fileName ?? '';
      if (
        declFile.includes('@types/react') &&
        !['children', 'title', 'disabled', 'placeholder', 'href', 'src', 'alt', 'onClick'].includes(name)
      ) {
        continue;
      }

      const decl = propSym.valueDeclaration ?? propSym.declarations?.[0];
      const pType = decl
        ? checker.getTypeOfSymbolAtLocation(propSym, decl)
        : checker.getDeclaredTypeOfSymbol(propSym);
      const { comment } = getSymbolDocInfo(propSym, checker);

      if (name === 'children') {
        hasDualChildren = true;
        properties.childrenText = {
          type: 'string',
          description: '组件内部默认文本内容（若向子组件插槽拖入了组件，则优先渲染插槽）',
        };
        defaultProps.childrenText = /Button|Tag|Badge|Alert|Title|Text/i.test(exportName)
          ? `${exportName} 示例文案`
          : '';
        fieldHints.childrenText = { label: '内部文本 (children)' };
        slotFields.push('childrenSlot');
        keptCount += 1;
        continue;
      }

      // Event callbacks (`onClick`, `onSubmit`, `onClose`) -> declarative jump URL
      if (/^on[A-Z]/.test(name) && isFunctionLikeType(pType)) {
        if (name === 'onClick' || name === 'onSubmit' || name === 'onPress') {
          actionPropNames.push(name);
          if (!properties.brickActionUrl) {
            properties.brickActionUrl = {
              type: 'string',
              description: '点击/触发后跳转的目标链接或页面锚点（如 #lead-form）',
            };
            defaultProps.brickActionUrl = '';
            fieldHints.brickActionUrl = { label: '点击跳转链接', widget: 'url' };
          }
        }
        continue;
      }

      if (isFunctionLikeType(pType)) {
        continue;
      }

      // Named ReactNode slot props (`extra`, `header`, `footer`, `actions`, `cover`)
      // Note: inline icon/affix props (`icon`, `thumb`, `avatar`, `prefix`, `suffix`) must NOT become full-width DropZones!
      if (isReactNodeLikeType(pType, checker)) {
        // String-compatible ReactNode props like `title`, `label`, `description`, `subTitle` work best as text inputs!
        if (/^(title|subTitle|subtitle|label|description|message|headerText|extraText|badge|content)$/i.test(name)) {
          properties[name] = { type: 'string', description: comment || name };
          if (/^(title|label)$/i.test(name)) {
            defaultProps[name] = `${exportName} 标题`;
          }
          if (comment) fieldHints[name] = { label: comment };
          keptCount += 1;
        } else if (slotFields.length < 4 && /^(extra|header|footer|cover|actions)$/i.test(name)) {
          slotFields.push(name);
          keptCount += 1;
        }
        continue;
      }

      const mapped = mapTsTypeToJsonSchema(pType, checker, 0);
      if (!mapped) continue;

      properties[name] = {
        ...mapped.schema,
        ...(comment ? { description: comment } : {}),
      };
      if (mapped.defaultVal !== undefined) {
        defaultProps[name] = mapped.defaultVal;
      }
      if (comment) {
        fieldHints[name] = { label: comment };
      }
      if (/color$/i.test(name)) {
        fieldHints[name] = { ...fieldHints[name], label: comment || name, widget: 'color' };
      } else if (/(?:Url|Href|Src)$/i.test(name)) {
        fieldHints[name] = {
          ...fieldHints[name],
          label: comment || name,
          widget: /src|image|avatar|cover/i.test(name) ? 'image' : 'url',
        };
      }
      keptCount += 1;
    }
  } else {
    // Fallback when package ships zero `.d.ts` files: universal dual-children + text + className schema
    hasDualChildren = true;
    properties.childrenText = { type: 'string', description: '组件文本内容' };
    properties.title = { type: 'string', description: '标题属性' };
    defaultProps.childrenText = `${exportName}`;
    fieldHints.childrenText = { label: '内部文本 (children)' };
    slotFields.push('childrenSlot');
  }

  // Enrich compound `Steps` / `Timeline` / `Breadcrumb` components with structured `items` array & ready-to-render defaults!
  if (/^Steps$/i.test(exportName)) {
    if (!properties.items) {
      properties.items = {
        type: 'array',
        description: '步骤列表（自动渲染为原生 Step 子节点）',
        items: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            description: { type: 'string' },
            subTitle: { type: 'string' },
            status: { type: 'string', enum: ['', 'wait', 'process', 'finish', 'error'] },
          },
        },
      };
    }
    fieldHints.items = { label: '步骤列表 (items)' };
    fieldHints.current = { label: '当前激活步骤 (current)' };
    fieldHints.direction = { label: '排列方向 (direction)' };
    fieldHints.type = { label: '步骤条形态 (type)' };
    fieldHints.size = { label: '尺寸大小 (size)' };
    fieldHints.labelPlacement = { label: '文字排版方向 (labelPlacement)' };
    defaultProps.current = 1;
    if (defaultProps.direction === 'vertical') {
      defaultProps.direction = 'horizontal';
    }
    if (defaultProps.labelPlacement === 'vertical') {
      defaultProps.labelPlacement = 'horizontal';
    }
    defaultProps.items = [
      { title: '领券锁权益', description: '先领专属满减券，下单自动抵扣' },
      { title: '选购下单', description: '任选活动规格，享限时立减加赠' },
      { title: '闪电发货', description: '48 小时内现制直发，顺丰锁鲜送达' },
    ];
  } else if (/^Timeline$/i.test(exportName) && !properties.items) {
    properties.items = {
      type: 'array',
      description: '时间轴节点列表',
      items: {
        type: 'object',
        properties: {
          label: { type: 'string' },
          children: { type: 'string' },
          color: { type: 'string' },
        },
      },
    };
    fieldHints.items = { label: '时间轴节点 (items)' };
    defaultProps.items = [
      { label: '10:00 预热开启', children: '限量早鸟神券开放预约领取' },
      { label: '20:00 正式开抢', children: '前 200 名下单加赠限定礼盒' },
      { label: '次日 极速发出', children: '全国多仓直发，全程冷链保鲜' },
    ];
  }

  return {
    exportName,
    brickName,
    label: exportName.slice(0, 32),
    description: (compDoc || `${packageName} 组件 ${exportName}`).slice(0, 120),
    propsJsonSchema: {
      type: 'object',
      properties,
    },
    defaultProps,
    fieldHints,
    slotFields,
    hasDualChildren,
    actionPropNames,
    propCount: Object.keys(properties).length + slotFields.length,
  };
}

/**
 * Statically introspects an arbitrary installed npm React library's `.d.ts` (or JS exports fallback)
 * to discover all exported components, compound sub-components, Props JSON Schemas, and Puck Slots.
 */
export function introspectExternalPackage(params: {
  packageDir: string;
  packageName: string;
  packageVersion?: string;
  fallbackExportNames?: string[];
}): PackageIntrospectionResult {
  const pkgJsonPath = join(params.packageDir, 'package.json');
  const pkgJson = existsSync(pkgJsonPath)
    ? (JSON.parse(readFileSync(pkgJsonPath, 'utf8')) as Record<string, any>)
    : {};
  const version = params.packageVersion || String(pkgJson.version || '0.0.0');
  const typesEntryPath = resolveTypesEntry(params.packageDir, pkgJson);
  const styleEntryPath = resolveStyleEntry(params.packageDir, pkgJson);

  if (!typesEntryPath) {
    const components = (params.fallbackExportNames ?? [])
      .filter((name) => /^[A-Z]/.test(name) && !SKIP_EXPORT_NAMES.has(name))
      .slice(0, 80)
      .map((exportName) =>
        buildComponentSchemaFromPropsType({
          packageName: params.packageName,
          exportName,
          propsType: null,
          compDoc: '',
          checker: null as any,
        }),
      );
    return {
      packageName: params.packageName,
      packageVersion: version,
      typesEntryPath: null,
      styleEntryPath,
      components,
    };
  }

  const reactTypesCandidates = [
    resolve(MONOREPO_ROOT, 'packages/bricks/node_modules/@types/react/index.d.ts'),
    resolve(MONOREPO_ROOT, 'apps/studio/node_modules/@types/react/index.d.ts'),
    resolve(MONOREPO_ROOT, 'node_modules/@types/react/index.d.ts'),
  ];
  const hostReactTypes = reactTypesCandidates.find((p) => existsSync(p));

  const program = ts.createProgram([typesEntryPath], {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    jsx: ts.JsxEmit.ReactJSX,
    skipLibCheck: true,
    noEmit: true,
    ...(hostReactTypes
      ? {
          baseUrl: params.packageDir,
          paths: {
            react: [hostReactTypes],
            'react/jsx-runtime': [resolve(dirname(hostReactTypes), 'jsx-runtime.d.ts')],
          },
        }
      : {}),
  });
  const checker = program.getTypeChecker();
  const sf = program.getSourceFile(typesEntryPath);
  const moduleSym = sf ? checker.getSymbolAtLocation(sf) : undefined;
  const exportsList = moduleSym ? checker.getExportsOfModule(moduleSym) : [];

  const components: IntrospectedComponentSchema[] = [];
  const seenBrickNames = new Set<string>();

  const pushCandidate = (exportName: string, compType: ts.Type, docComment: string) => {
    const schema = buildComponentSchemaFromPropsType({
      packageName: params.packageName,
      exportName,
      propsType: extractPropsTypeFromComponentType(compType, checker),
      compDoc: docComment,
      checker,
    });
    if (seenBrickNames.has(schema.brickName)) return;
    seenBrickNames.add(schema.brickName);
    components.push(schema);
  };

  for (const sym of exportsList) {
    if (components.length >= 100) break;
    const exportName = sym.getName();
    if (!/^[A-Z]/.test(exportName) || SKIP_EXPORT_NAMES.has(exportName)) continue;

    const targetSym = sym.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(sym) : sym;
    // Skip pure type/interface exports that have no runtime value!
    if (!(targetSym.flags & (ts.SymbolFlags.Value | ts.SymbolFlags.Function | ts.SymbolFlags.Class | ts.SymbolFlags.Variable))) {
      continue;
    }

    const decl = targetSym.valueDeclaration ?? targetSym.declarations?.[0];
    const compType = decl
      ? checker.getTypeOfSymbolAtLocation(targetSym, decl)
      : checker.getDeclaredTypeOfSymbol(targetSym);

    if (!isLikelyReactComponent(exportName, compType, checker)) continue;
    const { comment } = getSymbolDocInfo(targetSym, checker);
    pushCandidate(exportName, compType, comment);

    // Check 1-level compound static sub-components (e.g., `Collapse.Panel`, `Form.Item`, `Card.Meta`)
    for (const subProp of compType.getProperties()) {
      const subName = subProp.getName();
      if (!/^[A-Z][a-zA-Z0-9]+$/.test(subName) || ['Provider', 'Consumer', 'Context'].includes(subName)) {
        continue;
      }
      const subDecl = subProp.valueDeclaration ?? subProp.declarations?.[0];
      const subType = subDecl
        ? checker.getTypeOfSymbolAtLocation(subProp, subDecl)
        : checker.getDeclaredTypeOfSymbol(subProp);
      if (isLikelyReactComponent(subName, subType, checker)) {
        const subDoc = getSymbolDocInfo(subProp, checker).comment;
        pushCandidate(`${exportName}.${subName}`, subType, subDoc);
      }
    }
  }

  return {
    packageName: params.packageName,
    packageVersion: version,
    typesEntryPath,
    styleEntryPath,
    components,
  };
}

export function toDiscoveredSummary(item: IntrospectedComponentSchema): ExternalDiscoveredComponent {
  return {
    exportName: item.exportName,
    brickName: item.brickName,
    label: item.label,
    description: item.description,
    propCount: item.propCount,
    hasChildren: item.hasDualChildren,
    slotFields: item.slotFields,
  };
}
