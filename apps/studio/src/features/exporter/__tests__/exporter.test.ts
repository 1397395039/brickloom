import { describe, expect, it } from 'vitest';
import { createStarterCampaignDocument } from '../../canvas/storage.js';
import { buildStandaloneHtmlString } from '../exporters.js';

describe('Standalone HTML Exporter', () => {
  it('exports a self-contained HTML page with brand CSS variables and interactive scripts', () => {
    const doc = createStarterCampaignDocument();
    const html = buildStandaloneHtmlString(doc);
    expect(html).toContain('<!doctype html>');
    expect(html).toContain('--brick-primary:');
    expect(html).toContain(doc.title);
    expect(html).toContain('data-brick-form');
    expect(html).toContain('data-claim-code');
  });
});
