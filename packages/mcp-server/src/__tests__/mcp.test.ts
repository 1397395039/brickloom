import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { searchBricks, getBrickSchemas } from '@brick/bricks/catalog';
import { getBrickSpecDocument, scaffoldBrickComponent, validateBrickComponent } from '../index.js';

describe('@brick/mcp-server authoring & discovery tools', () => {
  it('discovers curated marketing bricks and exports JSON schemas', () => {
    const promoBricks = searchBricks({ query: '优惠券 倒计时' });
    expect(promoBricks.length).toBeGreaterThanOrEqual(2);
    expect(promoBricks.some((b) => b.name === 'CouponStrip')).toBe(true);

    const schemas = getBrickSchemas(['HeroPromo', 'LeadForm']);
    expect(schemas).toHaveLength(2);
    expect(schemas[0]?.jsonSchema).toBeTruthy();
  });

  it('scaffolds a compliant brick component that passes contract & security validation', async () => {
    const spec = getBrickSpecDocument();
    expect(spec).toContain('baseBrickPropsSchema');

    const scaffold = scaffoldBrickComponent({
      name: 'FlashBanner',
      label: '闪购公告条',
      category: 'promotion',
      description: '展示闪购倒计时与立减福利',
    });

    const check = await validateBrickComponent({
      schemaSource: scaffold.schemaSource,
      componentSource: scaffold.componentSource,
      workspaceRoot: resolve(process.cwd()),
    });

    expect(check.contractErrors).toHaveLength(0);
    expect(check.securityErrors).toHaveLength(0);
    expect(check.passed).toBe(true);
  });

  it('blocks insecure or non-compliant custom components (eval / missing tokens)', async () => {
    const badCheck = await validateBrickComponent({
      schemaSource: `import React from 'react'; export const s = {};`,
      componentSource: `export const Bad = () => { eval('1+1'); return <div>{document.cookie}</div>; };`,
      workspaceRoot: resolve(process.cwd()),
    });

    expect(badCheck.passed).toBe(false);
    expect(badCheck.contractErrors.length).toBeGreaterThan(0);
    expect(badCheck.securityErrors.length).toBeGreaterThanOrEqual(2);
  });
});
