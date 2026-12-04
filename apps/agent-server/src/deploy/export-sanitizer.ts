import { walkPageBlocks, type PageDocument, type SiteDocument } from '@brick/spec';

/**
 * Strips private merchant credentials (API headers, webhook URLs, private link tables)
 * and already-externalized Base64 asset arrays before emitting public static bundles,
 * offline HTML files, or exported Vite source repositories.
 */
export function sanitizePageDocumentForPublic(
  doc: PageDocument,
  options: { stripAssets?: boolean } = {},
): PageDocument {
  const { stripAssets = true } = options;
  const clean = structuredClone(doc);
  if (clean.dataSource) {
    clean.dataSource = {
      ...clean.dataSource,
      headers: [],
    };
  }
  clean.links = [];
  if (stripAssets) {
    clean.assets = [];
  }
  walkPageBlocks(clean, (block) => {
    if (block.type === 'LeadForm' && block.props && 'webhookUrl' in block.props) {
      block.props.webhookUrl = '';
    }
    if (block.props?.apiBinding && typeof block.props.apiBinding === 'object') {
      const ab = block.props.apiBinding as Record<string, unknown>;
      if ('headers' in ab) {
        ab.headers = Array.isArray(ab.headers) ? [] : {};
      }
    }
  });
  return clean;
}

export function sanitizeSiteDocumentForPublic(
  site: SiteDocument,
  options: { stripAssets?: boolean } = {},
): SiteDocument {
  const { stripAssets = true } = options;
  const clean = structuredClone(site);
  if (stripAssets) {
    clean.sharedAssets = [];
  }
  clean.pages = clean.pages.map((p) => ({
    ...p,
    document: sanitizePageDocumentForPublic(p.document, { stripAssets }),
  }));
  return clean;
}
