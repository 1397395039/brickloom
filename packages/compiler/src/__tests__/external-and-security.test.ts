import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  auditBrickSources,
  buildExternalComponentEsm,
  buildScopedPackageCss,
  compileBrickComponent,
  extractSchemaContract,
  getSandboxRuntimeBundle,
  introspectExternalPackage,
} from '../index.js';

const currentDir = dirname(fileURLToPath(import.meta.url));
const WORKSPACE_ROOT = resolve(currentDir, '../../../..');

const VALID_SCHEMA = `import { z } from 'zod';
import { baseBrickPropsSchema, type BrickCatalogEntry } from '@brick/spec';

export const demoCardSchema = baseBrickPropsSchema.extend({
  title: z.string().default('安全测试标题'),
});

export type DemoCardProps = z.infer<typeof demoCardSchema>;

export const demoCardEntry: BrickCatalogEntry<typeof demoCardSchema> = {
  meta: {
    name: 'DemoCard',
    label: '安全演示卡',
    category: 'info',
    description: '用于编译器安全与互操作回归验证',
    tags: ['test'],
    supportedViewports: ['h5', 'pc'],
  },
  propsSchema: demoCardSchema,
  defaultProps: {
    visibility: 'all',
    title: '安全测试标题',
  },
};
`;

describe('@brick/compiler P0 security hardening & external UI pack introspection', () => {
  it('blocks AST bypasses: import=require, type assertions on window, computed destructuring, ownerDocument, and createElement(iframe)', () => {
    const maliciousComp = `import React from 'react';
import bad = require('child_process');
import { visibilityClassName } from '@brick/spec';

export const DemoCard = ({ visibility }: any) => {
  const { ['constructor']: ctor } = React;
  const f = (window as any).fetch;
  const getWin = (el: HTMLElement | null) => el?.ownerDocument?.defaultView;
  void bad; void ctor; void f; void getWin;
  return (
    <div className={visibilityClassName(visibility)} style={{ color: 'var(--brick-text)' }}>
      {React.createElement('iframe', { src: 'https://evil.example.com' })}
    </div>
  );
};
`;

    const res = auditBrickSources({
      schemaSource: VALID_SCHEMA,
      componentSource: maliciousComp,
    });

    expect(res.passed).toBe(false);
    const joined = res.securityErrors.join('\n');
    expect(joined).toContain('import = require');
    expect(joined).toContain('动态计算属性解构');
    expect(joined).toContain('fetch');
    expect(joined).toContain('ownerDocument');
    expect(joined).toContain('createElement');
  });

  it('blocks local filesystem relative imports inside schema.ts esbuild stage', async () => {
    const leakySchema = `${VALID_SCHEMA}\nimport secret from './package.json';\nconsole.log(secret);`;
    const res = await extractSchemaContract(leakySchema);
    expect(res.ok).toBe(false);
    expect(res.errors.join(' ')).toContain('严禁导入非白名单路径');
  });

  it('supports ./schema TypeScript resolution and marks sandbox core deps with __esModule: true for default imports like clsx', async () => {
    const compWithDefaultClsx = `import React from 'react';
import clsx from 'clsx';
import { visibilityClassName } from '@brick/spec';
import type { DemoCardProps } from './schema';

export const DemoCard: React.FC<DemoCardProps> = ({ visibility, title }) => {
  return (
    <section
      className={clsx('@container p-4', visibilityClassName(visibility))}
      style={{ backgroundColor: 'var(--brick-surface)', color: 'var(--brick-text)' }}
    >
      <h3>{title}</h3>
    </section>
  );
};
`;

    const compiled = await compileBrickComponent({
      schemaSource: VALID_SCHEMA,
      componentSource: compWithDefaultClsx,
      workspaceRoot: WORKSPACE_ROOT,
    });
    expect(compiled.ok).toBe(true);

    const coreJs = await getSandboxRuntimeBundle({
      chunk: 'core',
      workspaceRoot: WORKSPACE_ROOT,
    });
    expect(coreJs).toContain('__esModule');
    expect(coreJs).toContain('findDOMNode');
  });

  it('introspects an arbitrary external React component library (.d.ts + compound subcomponents + slots) and builds ESM + scoped CSS', async () => {
    const tempPool = await mkdtemp(join(tmpdir(), 'brick-ext-lib-'));
    try {
      const pkgDir = join(tempPool, 'node_modules', '@mock-ui', 'web-react');
      await mkdir(join(pkgDir, 'dist'), { recursive: true });

      await writeFile(
        join(pkgDir, 'package.json'),
        JSON.stringify({
          name: '@mock-ui/web-react',
          version: '2.1.0',
          module: './dist/index.js',
          types: './dist/index.d.ts',
          style: './dist/style.css',
        }),
        'utf8',
      );

      await writeFile(
        join(pkgDir, 'dist/index.d.ts'),
        `import * as React from 'react';
export interface CardProps {
  /** 卡片主标题 */
  title?: string;
  /** 视觉尺寸规格 */
  size?: 'small' | 'default' | 'large';
  /** 是否显示边框 */
  bordered?: boolean;
  /** 右上角附加插槽区域 */
  extra?: React.ReactNode;
  children?: React.ReactNode;
  onClick?: (e: unknown) => void;
}
export interface CollapsePanelProps {
  header?: string;
  children?: React.ReactNode;
}
export declare const Card: React.FC<CardProps>;
export declare const Collapse: React.FC<{ accordion?: boolean; children?: React.ReactNode }> & {
  Panel: React.FC<CollapsePanelProps>;
};
`,
        'utf8',
      );

      await writeFile(
        join(pkgDir, 'dist/index.js'),
        `import React from 'react';
export const Card = ({ title, extra, children }) => React.createElement('div', { className: 'mock-card' }, title, extra, children);
const Panel = ({ header, children }) => React.createElement('div', { className: 'mock-panel' }, header, children);
export const Collapse = Object.assign(({ children }) => React.createElement('div', { className: 'mock-collapse' }, children), { Panel });
`,
        'utf8',
      );

      await writeFile(
        join(pkgDir, 'dist/style.css'),
        `:root { --semi-color-primary: #0064fa; --adm-radius: 8px; }\nbody { margin: 0; font-size: 14px; }\n.mock-card { padding: 16px; }`,
        'utf8',
      );

      const introspected = introspectExternalPackage({
        packageDir: pkgDir,
        packageName: '@mock-ui/web-react',
        packageVersion: '2.1.0',
      });

      const exportNames = introspected.components.map((c) => c.exportName);
      expect(exportNames).toContain('Card');
      expect(exportNames).toContain('Collapse');
      expect(exportNames).toContain('Collapse.Panel');

      const cardSchema = introspected.components.find((c) => c.exportName === 'Card')!;
      expect(cardSchema.hasDualChildren).toBe(true);
      expect(cardSchema.slotFields).toContain('childrenSlot');
      expect(cardSchema.slotFields).toContain('extra');
      expect(cardSchema.actionPropNames).toContain('onClick');
      const propsShape = (cardSchema.propsJsonSchema as any).properties;
      expect(propsShape.size.enum).toEqual(['small', 'default', 'large']);
      expect(propsShape.bordered.type).toBe('boolean');
      expect(propsShape.brickActionUrl.type).toBe('string');

      // Build ESM chunk for compound subcomponent `Collapse.Panel`
      const esmRes = await buildExternalComponentEsm({
        packageName: '@mock-ui/web-react',
        exportName: 'Collapse.Panel',
        npmPoolWorkspaceDir: tempPool,
      });
      expect(esmRes.ok).toBe(true);
      expect(esmRes.esmCode).toContain('__BRICK_HOST_REACT__');

      // Build scoped CSS & sniff theme variables
      const cssRes = await buildScopedPackageCss({
        styleEntryPath: introspected.styleEntryPath,
      });
      expect(cssRes.scopedCss).toContain('@layer external-pack');
      expect(cssRes.scopedCss).not.toMatch(/\nbody\s*\{/);
      expect(cssRes.detectedThemeVars).toContain('--semi-color-primary');
      expect(cssRes.suggestedThemeVarMapping['--semi-color-primary']).toBe('var(--brick-primary)');
    } finally {
      await rm(tempPool, { recursive: true, force: true });
    }
  });
});
