import ts from 'typescript';

export const SCHEMA_ALLOWED_IMPORTS = new Set(['zod', '@brick/spec']);

export const COMPONENT_ALLOWED_IMPORTS = new Set([
  'react',
  'react/jsx-runtime',
  'lucide-react',
  '@base-ui/react',
  'class-variance-authority',
  'tailwind-merge',
  'motion/react',
  'clsx',
  '@brick/spec',
  'zod',
  './schema',
  './schema.js',
  './schema.ts',
]);

const BASE_UI_SUBPATH_RE = /^@base-ui\/react\/[a-z0-9-]+$/;

export function isAllowedBaseUiImport(specifier: string): boolean {
  return specifier === '@base-ui/react' || BASE_UI_SUBPATH_RE.test(specifier);
}

export function isAllowedExternalPackageImport(
  specifier: string,
  extraAllowedPackages?: ReadonlySet<string>,
): boolean {
  if (!extraAllowedPackages || extraAllowedPackages.size === 0) return false;
  if (specifier.includes('..') || specifier.startsWith('.') || specifier.startsWith('/')) return false;
  if (extraAllowedPackages.has(specifier)) return true;
  for (const pkg of extraAllowedPackages) {
    if (specifier.startsWith(`${pkg}/`)) return true;
  }
  return false;
}

function unwrapExpression(expr: ts.Expression): ts.Expression {
  let curr = expr;
  while (
    ts.isParenthesizedExpression(curr) ||
    ts.isAsExpression(curr) ||
    ts.isTypeAssertionExpression(curr) ||
    ts.isNonNullExpression(curr) ||
    (typeof ts.isSatisfiesExpression === 'function' && ts.isSatisfiesExpression(curr))
  ) {
    curr = curr.expression;
  }
  return curr;
}

export interface AstAuditResult {
  passed: boolean;
  importErrors: string[];
  securityErrors: string[];
  contractErrors: string[];
  warnings: string[];
  detectedImports: {
    schema: string[];
    component: string[];
  };
  usesBaseUi: boolean;
  usesMotion: boolean;
  exportedComponentNames: string[];
}

const FORBIDDEN_IDENTIFIERS = new Set([
  'eval',
  'Function',
  'XMLHttpRequest',
  'WebSocket',
  'EventSource',
  'importScripts',
  'fetch',
  'localStorage',
  'sessionStorage',
  'indexedDB',
  'process',
  'global',
  'Buffer',
  'require',
  'Reflect',
  'Proxy',
  'globalThis',
  'self',
  'top',
  'parent',
  'frames',
  'ActiveXObject',
  'WebAssembly',
  'Worker',
  'SharedWorker',
  'BroadcastChannel',
  'RTCPeerConnection',
  'cookieStore',
  'open',
]);

const FORBIDDEN_MEMBER_PROPERTIES: Record<string, string> = {
  cookie: '禁止访问 document.cookie',
  top: '禁止访问 window.top 突破沙箱边界',
  parent: '禁止访问 window.parent 突破沙箱边界',
  opener: '禁止访问 window.opener',
  frames: '禁止访问 window.frames 突破沙箱边界',
  frameElement: '禁止访问 window.frameElement',
  contentWindow: '禁止访问 iframe contentWindow',
  contentDocument: '禁止访问 iframe contentDocument',
  ownerDocument: '禁止通过 DOM ownerDocument 访问顶层文档对象',
  defaultView: '禁止通过 defaultView 获取窗口引用',
  location: '禁止访问或篡改 location 进行跳转或嗅探',
  localStorage: '禁止直接访问宿主 localStorage',
  sessionStorage: '禁止直接访问宿主 sessionStorage',
  indexedDB: '禁止直接访问 indexedDB',
  eval: '禁止通过属性访问调用 eval',
  Function: '禁止通过属性访问构造 Function',
  fetch: '沙箱组件禁止裸调用 fetch，请使用组件级 apiBinding 协议注入数据',
  sendBeacon: '禁止调用 navigator.sendBeacon 外发数据',
  write: '禁止调用 document.write',
  writeln: '禁止调用 document.writeln',
  innerHTML: '禁止操作 innerHTML（防 XSS）',
  outerHTML: '禁止操作 outerHTML（防 XSS）',
  insertAdjacentHTML: '禁止调用 insertAdjacentHTML（防 XSS）',
  createContextualFragment: '禁止调用 createContextualFragment（防 XSS）',
  dangerouslySetInnerHTML: '禁止使用 dangerouslySetInnerHTML（防 XSS）',
  __proto__: '禁止操作原型链 __proto__',
  prototype: '禁止操作原型链 prototype',
  constructor: '禁止通过 constructor 链逃逸沙箱',
  callee: '禁止访问 arguments.callee',
  caller: '禁止访问函数 caller',
  Reflect: '禁止访问 Reflect 元编程对象',
  Proxy: '禁止访问 Proxy 元编程对象',
};

const ALWAYS_FORBIDDEN_MEMBER_PROPS = new Set([
  'cookie',
  'eval',
  'Function',
  'fetch',
  'ownerDocument',
  'defaultView',
  'contentWindow',
  'contentDocument',
  'innerHTML',
  'outerHTML',
  'insertAdjacentHTML',
  'createContextualFragment',
  'dangerouslySetInnerHTML',
  '__proto__',
  'prototype',
  'constructor',
  'callee',
  'caller',
]);

const LOCATION_MEMBERS = new Set(['href', 'assign', 'replace', 'reload', 'origin', 'pathname', 'search', 'hash']);

const SENSITIVE_RECEIVERS = new Set(['window', 'globalThis', 'self', 'document', 'navigator', 'top', 'parent']);

function isLocalSchemaSpecifier(specifier: string): boolean {
  return specifier === './schema' || specifier === './schema.js' || specifier === './schema.ts';
}

function getStringLiteralValue(node: ts.Node): string | null {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
    return node.text;
  }
  return null;
}

function pushUnique(arr: string[], msg: string) {
  if (!arr.includes(msg)) arr.push(msg);
}

function scanSourceFile(params: {
  source: string;
  fileName: string;
  allowedImports: ReadonlySet<string>;
  extraAllowedPackages?: ReadonlySet<string>;
  isSchemaFile: boolean;
}): {
  importErrors: string[];
  securityErrors: string[];
  warnings: string[];
  imports: string[];
  exportedPascalNames: string[];
  hasBaseSchemaRef: boolean;
  hasVisibilityRef: boolean;
  hasThemeVarRef: boolean;
} {
  const sf = ts.createSourceFile(
    params.fileName,
    params.source,
    ts.ScriptTarget.ES2022,
    true,
    params.fileName.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );

  const importErrors: string[] = [];
  const securityErrors: string[] = [];
  const warnings: string[] = [];
  const imports: string[] = [];
  const exportedPascalNames: string[] = [];
  let hasBaseSchemaRef = false;
  let hasVisibilityRef = false;
  let hasThemeVarRef = false;

  const checkSpecifier = (spec: string, line: number) => {
    imports.push(spec);
    if (params.isSchemaFile) {
      if (!params.allowedImports.has(spec)) {
        pushUnique(
          importErrors,
          `${params.fileName}:${line} 禁止导入 "${spec}"（schema.ts 仅允许导入 zod 与 @brick/spec）`,
        );
      }
      return;
    }

    if (
      !params.allowedImports.has(spec) &&
      !isLocalSchemaSpecifier(spec) &&
      !isAllowedBaseUiImport(spec) &&
      !isAllowedExternalPackageImport(spec, params.extraAllowedPackages)
    ) {
      pushUnique(
        importErrors,
        `${params.fileName}:${line} 禁止导入未在白名单或依赖池内的模块 "${spec}"（允许内置白名单或先在「外部组件库」安装该依赖）`,
      );
    }
  };

  const getLine = (node: ts.Node) => sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;

  const visit = (node: ts.Node) => {
    // 1. Static import / re-export declarations & TS import= / import() type nodes
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      checkSpecifier(node.moduleSpecifier.text, getLine(node));
    } else if (ts.isExportDeclaration(node) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) {
      checkSpecifier(node.moduleSpecifier.text, getLine(node));
    } else if (ts.isImportEqualsDeclaration(node)) {
      pushUnique(
        securityErrors,
        `${params.fileName}:${getLine(node)} 禁止使用 import = require(...) 语法`,
      );
    } else if (ts.isImportTypeNode(node)) {
      pushUnique(
        securityErrors,
        `${params.fileName}:${getLine(node)} 禁止使用动态 import(...) 类型导入`,
      );
    }

    // 2. Dynamic import()
    if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
      pushUnique(
        securityErrors,
        `${params.fileName}:${getLine(node)} 禁止动态 import()（防止运行时绕过依赖白名单）`,
      );
    }

    // 3. Direct dangerous calls: eval(), Function(), fetch(), require(), setTimeout("code")
    if (ts.isCallExpression(node)) {
      if (ts.isIdentifier(node.expression)) {
        const fnName = node.expression.text;
        if (fnName === 'eval') {
          pushUnique(securityErrors, `${params.fileName}:${getLine(node)} 禁止调用 eval()`);
        } else if (fnName === 'Function') {
          pushUnique(securityErrors, `${params.fileName}:${getLine(node)} 禁止调用 Function()`);
        } else if (fnName === 'fetch') {
          pushUnique(
            securityErrors,
            `${params.fileName}:${getLine(node)} 沙箱组件禁止裸调用 fetch()，请使用组件级 apiBinding 接入数据`,
          );
        } else if (fnName === 'require') {
          pushUnique(securityErrors, `${params.fileName}:${getLine(node)} 禁止使用 CommonJS require()`);
        } else if ((fnName === 'setTimeout' || fnName === 'setInterval') && node.arguments.length > 0) {
          const firstArg = node.arguments[0]!;
          if (ts.isStringLiteral(firstArg) || ts.isNoSubstitutionTemplateLiteral(firstArg) || ts.isTemplateExpression(firstArg)) {
            pushUnique(securityErrors, `${params.fileName}:${getLine(node)} 禁止向 ${fnName}() 传入字符串代码`);
          }
        }
      }
    }

    // 4. Dangerous `new ...` expressions
    if (ts.isNewExpression(node) && ts.isIdentifier(node.expression)) {
      const ctor = node.expression.text;
      if (ctor === 'Function' || ctor === 'XMLHttpRequest' || ctor === 'WebSocket' || ctor === 'EventSource') {
        pushUnique(securityErrors, `${params.fileName}:${getLine(node)} 禁止构造 new ${ctor}()`);
      }
    }

    // 5. Property access: window.top, document.cookie, globalThis.fetch, obj.constructor, location.href, etc.
    if (ts.isPropertyAccessExpression(node)) {
      const propName = node.name.text;
      const unwrappedRecv = unwrapExpression(node.expression);
      const receiverText = ts.isIdentifier(unwrappedRecv) ? unwrappedRecv.text : unwrappedRecv.getText(sf);
      if (receiverText === 'location' && LOCATION_MEMBERS.has(propName)) {
        pushUnique(securityErrors, `${params.fileName}:${getLine(node)} 禁止访问或修改 location.${propName}`);
      } else if (propName in FORBIDDEN_MEMBER_PROPERTIES) {
        const isSensitive =
          SENSITIVE_RECEIVERS.has(receiverText) || ALWAYS_FORBIDDEN_MEMBER_PROPS.has(propName);
        if (isSensitive) {
          pushUnique(securityErrors, `${params.fileName}:${getLine(node)} ${FORBIDDEN_MEMBER_PROPERTIES[propName]}`);
        }
      }
    }

    // 5b. Object destructuring escape: const { fetch } = window; const { constructor } = obj; const { ['constructor']: c } = z;
    if (ts.isObjectBindingPattern(node)) {
      let initializerText = '';
      if (ts.isVariableDeclaration(node.parent) && node.parent.initializer) {
        const unwrappedInit = unwrapExpression(node.parent.initializer);
        initializerText = ts.isIdentifier(unwrappedInit) ? unwrappedInit.text : unwrappedInit.getText(sf);
      }
      const fromSensitive = SENSITIVE_RECEIVERS.has(initializerText);
      for (const el of node.elements) {
        const keyNode = el.propertyName ?? el.name;
        if (ts.isComputedPropertyName(keyNode)) {
          const lit = getStringLiteralValue(keyNode.expression);
          if (!lit || lit in FORBIDDEN_MEMBER_PROPERTIES || ALWAYS_FORBIDDEN_MEMBER_PROPS.has(lit)) {
            pushUnique(
              securityErrors,
              `${params.fileName}:${getLine(el)} 禁止使用动态计算属性解构对象`,
            );
          }
          continue;
        }
        const propKey = ts.isIdentifier(keyNode)
          ? keyNode.text
          : getStringLiteralValue(keyNode) ?? '';
        if (!propKey) continue;
        if (
          ALWAYS_FORBIDDEN_MEMBER_PROPS.has(propKey) ||
          (fromSensitive && (propKey in FORBIDDEN_MEMBER_PROPERTIES || FORBIDDEN_IDENTIFIERS.has(propKey)))
        ) {
          pushUnique(
            securityErrors,
            `${params.fileName}:${getLine(el)} 禁止通过解构提取受限属性 "${propKey}"`,
          );
        }
      }
    }

    // 6. Element access obfuscation: window['eval'], globalThis['fetch'], document['cookie'], z[dyn] in schema.ts
    if (ts.isElementAccessExpression(node)) {
      const unwrappedRecv = unwrapExpression(node.expression);
      const keyVal = getStringLiteralValue(node.argumentExpression);
      if (keyVal && keyVal in FORBIDDEN_MEMBER_PROPERTIES) {
        pushUnique(
          securityErrors,
          `${params.fileName}:${getLine(node)} 检测到计算属性访问 ["${keyVal}"]：${FORBIDDEN_MEMBER_PROPERTIES[keyVal]}`,
        );
      } else if (ts.isIdentifier(unwrappedRecv) && SENSITIVE_RECEIVERS.has(unwrappedRecv.text)) {
        pushUnique(
          securityErrors,
          `${params.fileName}:${getLine(node)} 禁止通过下标访问受限宿主对象 ${unwrappedRecv.text}[...]`,
        );
      } else if (params.isSchemaFile && !ts.isNumericLiteral(node.argumentExpression) && keyVal === null) {
        pushUnique(
          securityErrors,
          `${params.fileName}:${getLine(node)} schema.ts 禁止使用非常量动态属性下标访问`,
        );
      }
    }

    // 7. Standalone forbidden identifiers (excluding property names / type refs / declarations)
    if (ts.isIdentifier(node) && FORBIDDEN_IDENTIFIERS.has(node.text)) {
      const parent = node.parent;
      const isPropKey =
        (ts.isPropertyAccessExpression(parent) && parent.name === node) ||
        (ts.isPropertyAssignment(parent) && parent.name === node) ||
        (ts.isPropertySignature(parent) && parent.name === node) ||
        (ts.isImportSpecifier(parent) && parent.propertyName === node) ||
        (ts.isBindingElement(parent) && parent.name === node) ||
        (ts.isParameter(parent) && parent.name === node) ||
        ts.isTypeReferenceNode(parent);
      if (!isPropKey) {
        if (node.text === 'localStorage' || node.text === 'sessionStorage' || node.text === 'indexedDB') {
          pushUnique(securityErrors, `${params.fileName}:${getLine(node)} 禁止访问浏览器持久化存储 ${node.text}`);
        } else if (node.text === 'process' || node.text === 'global' || node.text === 'Buffer') {
          pushUnique(securityErrors, `${params.fileName}:${getLine(node)} 禁止访问 Node ${node.text} 对象`);
        } else if (node.text === 'importScripts') {
          pushUnique(securityErrors, `${params.fileName}:${getLine(node)} 禁止调用 importScripts`);
        } else if (
          !['eval', 'Function', 'fetch', 'require', 'XMLHttpRequest', 'WebSocket', 'EventSource'].includes(node.text)
        ) {
          pushUnique(securityErrors, `${params.fileName}:${getLine(node)} 禁止访问受限全局对象 ${node.text}`);
        }
      }
    }

    // 8. JSX & createElement checks: dangerouslySetInnerHTML, <script>, <iframe>, <base>, <meta>, <link>, javascript: href
    if (ts.isJsxAttribute(node)) {
      const attrName = node.name.getText(sf);
      if (attrName === 'dangerouslySetInnerHTML') {
        pushUnique(securityErrors, `${params.fileName}:${getLine(node)} 禁止使用 dangerouslySetInnerHTML（防 XSS）`);
      }
      if (node.initializer) {
        const initText = Array.from(node.initializer.getText(sf))
          .filter((ch) => ch.charCodeAt(0) > 0x20)
          .join('');
        if (/javascript:/i.test(initText)) {
          pushUnique(securityErrors, `${params.fileName}:${getLine(node)} 禁止在 JSX 属性中使用 javascript: 伪协议`);
        }
      }
    }
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const tag = node.tagName.getText(sf).toLowerCase();
      if (
        tag === 'script' ||
        tag === 'iframe' ||
        tag === 'object' ||
        tag === 'embed' ||
        tag === 'base' ||
        tag === 'meta' ||
        tag === 'link'
      ) {
        pushUnique(securityErrors, `${params.fileName}:${getLine(node)} 禁止渲染 <${tag}> 标签`);
      }
    }
    if (ts.isCallExpression(node) && node.arguments.length > 0) {
      const calleeText = node.expression.getText(sf);
      if (calleeText === 'createElement' || calleeText === 'React.createElement') {
        const tagArg = getStringLiteralValue(node.arguments[0]!);
        if (
          tagArg &&
          ['script', 'iframe', 'object', 'embed', 'base', 'meta', 'link'].includes(tagArg.toLowerCase())
        ) {
          pushUnique(securityErrors, `${params.fileName}:${getLine(node)} 禁止通过 createElement 创建 <${tagArg}> 标签`);
        }
      }
    }

    // 9. String literals scanning for var(--brick-*) and javascript:
    const strVal = getStringLiteralValue(node);
    if (strVal !== null) {
      if (strVal.includes('var(--brick-')) {
        hasThemeVarRef = true;
      }
      if (/^\s*javascript:/i.test(strVal)) {
        pushUnique(securityErrors, `${params.fileName}:${getLine(node)} 禁止出现 javascript: 链接`);
      }
    }
    if (ts.isTemplateExpression(node)) {
      if (node.getText(sf).includes('var(--brick-')) {
        hasThemeVarRef = true;
      }
    }

    // 10. Contract markers
    if (ts.isIdentifier(node)) {
      if (node.text === 'baseBrickPropsSchema') hasBaseSchemaRef = true;
      if (node.text === 'visibilityClassName' || node.text === 'visibility') hasVisibilityRef = true;
    }

    // 11. Exported PascalCase component names (supports `export const Foo`, `export function Foo`, and `export { Foo }`)
    if (!params.isSchemaFile) {
      const modifiers = ts.canHaveModifiers(node) ? ts.getModifiers(node) : undefined;
      const isExported = Boolean(modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword));
      if (isExported) {
        if (ts.isVariableStatement(node)) {
          for (const decl of node.declarationList.declarations) {
            if (ts.isIdentifier(decl.name) && /^[A-Z][a-zA-Z0-9]{1,40}$/.test(decl.name.text)) {
              exportedPascalNames.push(decl.name.text);
            }
          }
        } else if (ts.isFunctionDeclaration(node) && node.name && /^[A-Z][a-zA-Z0-9]{1,40}$/.test(node.name.text)) {
          exportedPascalNames.push(node.name.text);
        }
      } else if (
        ts.isExportDeclaration(node) &&
        !node.moduleSpecifier &&
        node.exportClause &&
        ts.isNamedExports(node.exportClause)
      ) {
        for (const el of node.exportClause.elements) {
          if (/^[A-Z][a-zA-Z0-9]{1,40}$/.test(el.name.text)) {
            exportedPascalNames.push(el.name.text);
          }
        }
      }
    }

    ts.forEachChild(node, visit);
  };

  visit(sf);

  return {
    importErrors,
    securityErrors,
    warnings,
    imports,
    exportedPascalNames,
    hasBaseSchemaRef,
    hasVisibilityRef,
    hasThemeVarRef,
  };
}

/**
 * Performs TypeScript AST-based security, import whitelist, and Brick Contract auditing
 * across uploaded `schema.ts` and `index.tsx` source files.
 */
export function auditBrickSources(params: {
  schemaSource: string;
  componentSource: string;
  extraAllowedPackages?: ReadonlySet<string>;
}): AstAuditResult {
  const schemaScan = scanSourceFile({
    source: params.schemaSource,
    fileName: 'schema.ts',
    allowedImports: SCHEMA_ALLOWED_IMPORTS,
    isSchemaFile: true,
  });

  const componentScan = scanSourceFile({
    source: params.componentSource,
    fileName: 'index.tsx',
    allowedImports: COMPONENT_ALLOWED_IMPORTS,
    extraAllowedPackages: params.extraAllowedPackages,
    isSchemaFile: false,
  });

  const contractErrors: string[] = [];
  const warnings: string[] = [...schemaScan.warnings, ...componentScan.warnings];

  if (!schemaScan.hasBaseSchemaRef) {
    contractErrors.push('schema.ts 必须基于 baseBrickPropsSchema.extend(...) 声明 Props，以支持多端 visibility、按钮/数字色与组件级 API 绑定。');
  }
  if (schemaScan.imports.includes('react') || schemaScan.imports.includes('react-dom')) {
    contractErrors.push('schema.ts 禁止导入 react，保持纯 TS + Zod 以便 Node.js 侧 Agent/MCP 安全加载。');
  }
  if (!componentScan.hasVisibilityRef) {
    contractErrors.push('index.tsx 必须在根节点调用 visibilityClassName(visibility) 以适配 H5/PC 多端显示规则。');
  }
  if (!componentScan.hasThemeVarRef) {
    contractErrors.push('index.tsx 未使用任何 var(--brick-*) 品牌主题 CSS 变量，无法响应商家上传 Logo 自动换肤。');
  }
  if (componentScan.exportedPascalNames.length === 0 && !/export\s+default\b/.test(params.componentSource)) {
    contractErrors.push('index.tsx 未检测到导出的大驼峰 React 组件（如 export const MyCard: React.FC<...> = ...）。');
  }

  if (!params.componentSource.includes('resolveBrickColors')) {
    warnings.push('建议在组件中调用 resolveBrickColors({ buttonBgColor, buttonTextColor, numberColor })，支持单块按钮/数字颜色自定义。');
  }

  const importErrors = [...schemaScan.importErrors, ...componentScan.importErrors];
  const securityErrors = [...schemaScan.securityErrors, ...componentScan.securityErrors];

  const usesBaseUi = componentScan.imports.some((imp) => isAllowedBaseUiImport(imp));
  const usesMotion = componentScan.imports.includes('motion/react');

  return {
    passed: importErrors.length === 0 && securityErrors.length === 0 && contractErrors.length === 0,
    importErrors,
    securityErrors,
    contractErrors,
    warnings,
    detectedImports: {
      schema: [...new Set(schemaScan.imports)],
      component: [...new Set(componentScan.imports)],
    },
    usesBaseUi,
    usesMotion,
    exportedComponentNames: componentScan.exportedPascalNames,
  };
}
