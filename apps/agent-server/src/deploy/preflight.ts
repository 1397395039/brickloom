import {
  BUILTIN_ART_TOKENS,
  contrastRatio,
  extractSiteRouteEdges,
  getApiProtocolMeta,
  getSiteHomePage,
  getValueByPath,
  isCodeCustomBrick,
  migratePageToSiteDocument,
  normalizePageSlug,
  resolveBrickColors,
  validatePageDocument,
  walkPageBlocks,
  type ApiResponseProtocol,
  type BrickApiBinding,
  type CustomApiAdapter,
  type DeployProviderId,
  type PageDocument,
  type PreflightCheckItem,
  type PreflightReport,
  type SiteDocument,
} from '@brick/spec';
import { fetchAndValidateGoogleEndpoint } from '../routes/google-api.js';
import { isBlockedHostnameString, safeFetch, SsrfBlockedError } from '../security/safe-fetch.js';
import { getCodeBrickArtifact, getMergedCatalog } from '../store/custom-bricks.js';

const BUILTIN_ART_SET = new Set<string>(BUILTIN_ART_TOKENS);

async function probeExternalUrl(url: string): Promise<{
  ok: boolean;
  status?: number;
  networkError?: string;
  skipped?: string;
}> {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return { ok: false, networkError: 'URL 格式无效' };
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    return { ok: false, networkError: `不支持的协议 ${parsed.protocol}` };
  }
  if (isBlockedHostnameString(parsed.hostname)) {
    return { ok: true, skipped: '内网/本地或受保护地址已跳过公网可达探测' };
  }
  if (parsed.hostname === 'example.com' || parsed.hostname.endsWith('.example.com')) {
    return { ok: true, skipped: '演示占位域名 (example.com)' };
  }

  try {
    let res = await safeFetch(url, { method: 'HEAD', timeoutMs: 4000, maxRedirects: 3 });
    if (res.status === 405 || res.status === 403) {
      res = await safeFetch(url, { method: 'GET', timeoutMs: 4000, maxRedirects: 3 });
    }
    return { ok: res.ok, status: res.status };
  } catch (err: any) {
    if (err instanceof SsrfBlockedError) {
      return { ok: false, networkError: err.message };
    }
    return {
      ok: false,
      networkError: err?.name === 'AbortError' ? '请求超时 (4s)' : err?.message || '网络不可达',
    };
  }
}

interface CollectedUrls {
  imageUrls: Array<{ url: string; blockId?: string }>;
  actionUrls: Array<{ url: string; blockId?: string; field: string }>;
  invalidArtTokens: Array<{ token: string; blockId?: string }>;
  totalDataUrlBytes: number;
}

function collectSiteUrls(site: SiteDocument): CollectedUrls {
  const out: CollectedUrls = {
    imageUrls: [],
    actionUrls: [],
    invalidArtTokens: [],
    totalDataUrlBytes: 0,
  };

  const inspectString = (val: string, key: string, blockId?: string) => {
    const trimmed = val.trim();
    if (!trimmed) return;
    if (trimmed.startsWith('data:image/')) {
      out.totalDataUrlBytes += Buffer.byteLength(trimmed, 'utf8');
      return;
    }
    if (trimmed.startsWith('art://')) {
      if (!BUILTIN_ART_SET.has(trimmed)) {
        out.invalidArtTokens.push({ token: trimmed, blockId });
      }
      return;
    }
    if (/^https?:\/\//i.test(trimmed)) {
      if (/image|avatar|cover|banner|photo|logo|qr/i.test(key)) {
        out.imageUrls.push({ url: trimmed, blockId });
      } else if (/url|link|href|webhook/i.test(key)) {
        out.actionUrls.push({ url: trimmed, blockId, field: key });
      }
    }
  };

  const walk = (val: unknown, key: string, blockId?: string) => {
    if (typeof val === 'string') {
      inspectString(val, key, blockId);
    } else if (Array.isArray(val)) {
      for (const item of val) walk(item, key, blockId);
    } else if (val && typeof val === 'object') {
      for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
        if (k === 'apiBinding' || k === 'fallbackResponse') continue;
        walk(v, k, blockId);
      }
    }
  };

  inspectString(site.sharedTheme.logoUrl, 'logoUrl');
  for (const asset of site.sharedAssets ?? []) {
    inspectString(asset.dataUrl, 'imageUrl');
  }
  for (const page of site.pages) {
    inspectString(page.document.theme.logoUrl, 'logoUrl');
    for (const asset of page.document.assets ?? []) {
      inspectString(asset.dataUrl, 'imageUrl');
    }
    walkPageBlocks(page.document, (block) => {
      walk(block.props, 'props', block.id);
    });
  }

  return out;
}

export async function runPreflightAudit(params: {
  document?: PageDocument;
  site?: SiteDocument;
  provider?: DeployProviderId;
  skipNetworkProbe?: boolean;
}): Promise<PreflightReport> {
  const { provider = 'local', skipNetworkProbe = false } = params;
  const site: SiteDocument = params.site
    ? params.site
    : params.document
      ? migratePageToSiteDocument(params.document)
      : (() => {
          throw new Error('runPreflightAudit 需要提供 document 或 site');
        })();
  const homePage = getSiteHomePage(site);
  const doc = homePage.document;

  const checks: PreflightCheckItem[] = [];
  const { entries, customSpecs } = await getMergedCatalog();
  const customSpecMap = new Map(customSpecs.map((s) => [s.name, s]));

  // -------------------------------------------------------------------------
  // 1. Schema & Component Integrity Checks (across all pages)
  // -------------------------------------------------------------------------
  const totalBlockCount = site.pages.reduce((sum, p) => sum + p.document.blocks.length, 0);
  if (totalBlockCount === 0) {
    checks.push({
      id: 'schema-non-empty',
      category: 'schema',
      title: '页面内容完整性',
      status: 'blocker',
      detail: '当前站点不包含任何积木区块，无法发布空站点。',
      fixHint: '请先在工作台拖入或通过 AI 生成至少 1 个营销区块。',
    });
  } else {
    let schemaErrors = 0;
    for (const page of site.pages) {
      if (page.document.blocks.length === 0) {
        checks.push({
          id: `schema-empty-page-${page.id}`,
          category: 'schema',
          title: `空白子页提醒 (${page.title})`,
          status: 'warning',
          pageId: page.id,
          detail: `页面「${page.title}」(${page.slug}) 暂未放入任何积木区块。`,
          fixHint: '建议为该页面补充内容或删除无用空白页。',
        });
        continue;
      }

      const validation = validatePageDocument(page.document, entries);
      if (validation.errors.length > 0) {
        for (let i = 0; i < validation.errors.length; i++) {
          const err = validation.errors[i]!;
          schemaErrors += 1;
          checks.push({
            id: `schema-err-${page.id}-${i}`,
            category: 'schema',
            title: `结构契约错误 (${page.title} · ${err.blockType || 'Page'})`,
            status: 'blocker',
            detail: err.message,
            pageId: page.id,
            blockId: err.blockId,
            fixHint: '请修复组件属性或调整积木位置（如吸底栏需置于末尾）。',
          });
        }
      }

      for (let i = 0; i < validation.warnings.length; i++) {
        const warn = validation.warnings[i]!;
        checks.push({
          id: `schema-warn-${page.id}-${i}`,
          category: 'schema',
          title: `营销体验建议 (${page.title} · ${warn.blockType || 'Page'})`,
          status: 'warning',
          pageId: page.id,
          detail: warn.message,
          blockId: warn.blockId,
        });
      }
    }

    if (schemaErrors === 0) {
      checks.push({
        id: 'schema-valid',
        category: 'schema',
        title: 'Schema 与营销语义校验',
        status: 'passed',
        detail:
          site.pages.length > 1
            ? `全部 ${site.pages.length} 个页面共 ${totalBlockCount} 个积木区块均通过 Layer 1 结构校验与 Layer 2 营销语义守卫。`
            : `全部 ${doc.blocks.length} 个积木区块均通过 Layer 1 结构校验与 Layer 2 营销语义守卫。`,
      });
    }
  }

  // Verify referenced code-backed custom brick bundles exist on disk
  const usedCodeBricks = new Map<string, string | undefined>();
  for (const page of site.pages) {
    walkPageBlocks(page.document, (block) => {
      const spec = customSpecMap.get(block.type);
      if (spec && isCodeCustomBrick(spec) && !usedCodeBricks.has(spec.name)) {
        usedCodeBricks.set(
          spec.name,
          page.document.brickVersions?.[spec.name] || spec.codeMeta?.activeVersion || '1.0.0',
        );
      }
    });
  }

  for (const [brickName, lockedVerRaw] of usedCodeBricks.entries()) {
    const lockedVer = lockedVerRaw || '1.0.0';
    const bundle = await getCodeBrickArtifact(brickName, lockedVer, 'bundle.mjs');
    if (!bundle) {
      checks.push({
        id: `code-brick-missing-${brickName}`,
        category: 'schema',
        title: `源码组件产物检查 (${brickName}@${lockedVer})`,
        status: 'blocker',
        detail: `找不到自定义源码组件 ${brickName} v${lockedVer} 的编译产物 bundle.mjs。`,
        fixHint: '请在组件工坊重新编译发布该组件或回滚到有效版本。',
      });
    } else {
      checks.push({
        id: `code-brick-ok-${brickName}`,
        category: 'schema',
        title: `源码组件沙箱产物就绪 (${brickName}@${lockedVer})`,
        status: 'passed',
        detail: `已锁定安全沙箱产物 (${(Buffer.byteLength(bundle, 'utf8') / 1024).toFixed(1)} KB)，发布时将随站点独立打包。`,
      });
    }
  }

  // -------------------------------------------------------------------------
  // 2. Multi-Page Routing, Dead Links, Duplicate Slugs & Orphan Pages
  // -------------------------------------------------------------------------
  const pageById = new Map(site.pages.map((p) => [p.id, p]));
  const slugCount = new Map<string, string[]>();
  for (const p of site.pages) {
    const isHome = p.id === site.homePageId || p.isHome;
    const norm = normalizePageSlug(p.slug, isHome).toLowerCase();
    const list = slugCount.get(norm) ?? [];
    list.push(p.title);
    slugCount.set(norm, list);
  }
  let duplicateSlugCount = 0;
  for (const [slug, titles] of slugCount.entries()) {
    if (titles.length > 1) {
      duplicateSlugCount += 1;
      checks.push({
        id: `route-dup-slug-${slug}`,
        category: 'routing',
        title: `重复页面路由路径 (${slug})`,
        status: 'blocker',
        detail: `页面「${titles.join('」「')}」使用了相同的路径 ${slug}，会导致 C 端 Hash 路由访问冲突。`,
        fixHint: '请在左侧「多页面管理」面板中为每个子页设置唯一的 slug 路径。',
      });
    }
  }

  const routeEdges = extractSiteRouteEdges(site);
  const brokenEdges = routeEdges.filter((e) => e.broken);
  const brokenBlockEdges = routeEdges.filter((e) => !e.broken && e.brokenBlock);
  const validEdges = routeEdges.filter((e) => !e.broken);

  for (let i = 0; i < brokenEdges.length; i++) {
    const edge = brokenEdges[i]!;
    const srcTitle = pageById.get(edge.sourcePageId)?.title ?? edge.sourcePageId;
    checks.push({
      id: `route-dead-${i}`,
      category: 'routing',
      title: `站内死链：按钮「${edge.label}」目标页不存在`,
      status: 'blocker',
      pageId: edge.sourcePageId,
      blockId: edge.blockId,
      detail: `页面「${srcTitle}」中的 ${edge.blockType} 组件（${edge.fieldPath}）指向了已删除页面 page://${edge.targetPageId}。`,
      fixHint: '请在右侧属性栏「跳转目标」重新选择有效的站内页面或改为页内锚点。',
    });
  }

  for (let i = 0; i < brokenBlockEdges.length; i++) {
    const edge = brokenBlockEdges[i]!;
    const srcTitle = pageById.get(edge.sourcePageId)?.title ?? edge.sourcePageId;
    const tgtTitle = pageById.get(edge.targetPageId)?.title ?? edge.targetPageId;
    checks.push({
      id: `route-missing-block-${i}`,
      category: 'routing',
      title: `目标模块已删除：按钮「${edge.label}」将回退到页面顶部`,
      status: 'warning',
      pageId: edge.sourcePageId,
      blockId: edge.blockId,
      detail: `页面「${srcTitle}」中的 ${edge.blockType} 组件（${edge.fieldPath}）指向了「${tgtTitle}」中已删除的模块 #${edge.targetBlockId}，C 端点击后仍可跳到目标页并自动回退至顶部。`,
      fixHint: '建议在画布拖拽连线端点改连到有效模块，或在右侧属性栏重新选择跳转目标。',
    });
  }

  let orphanCount = 0;
  if (site.pages.length > 1) {
    const incomingTargets = new Set(
      validEdges
        .filter((e) => !e.samePage && e.sourcePageId !== e.targetPageId)
        .map((e) => e.targetPageId),
    );
    for (const p of site.pages) {
      const isHome = p.id === site.homePageId || p.isHome;
      if (isHome) continue;
      if (!incomingTargets.has(p.id)) {
        orphanCount += 1;
        checks.push({
          id: `route-orphan-${p.id}`,
          category: 'routing',
          title: `孤儿页面提醒：「${p.title}」(${p.slug})`,
          status: 'warning',
          pageId: p.id,
          detail: `当前站点没有任何其他页面的导航栏或按钮跳转到「${p.title}」，访客可能无法触达此页。`,
          fixHint: `建议在「SiteNavbar」导航栏或首页 CTA 按钮中增加指向「${p.title}」的链接。`,
        });
      }
    }
  }

  if (
    brokenEdges.length === 0 &&
    brokenBlockEdges.length === 0 &&
    duplicateSlugCount === 0 &&
    orphanCount === 0
  ) {
    checks.push({
      id: 'route-all-ok',
      category: 'routing',
      title: site.pages.length > 1 ? '多页路由与导航拓扑体检通过' : '页面路由链接检查通过',
      status: 'passed',
      detail:
        site.pages.length > 1
          ? `已校验 ${site.pages.length} 个页面与 ${validEdges.length} 条站内路由跳转（含模块级定位），无死链、无重复路径、无孤儿页。`
          : '单页站内链接与模块锚点配置正常，无失效页面或模块引用。',
    });
  }

  // -------------------------------------------------------------------------
  // 3. Assets & External Links Checks
  // -------------------------------------------------------------------------
  const urls = collectSiteUrls(site);

  if (urls.invalidArtTokens.length > 0) {
    checks.push({
      id: 'assets-art-tokens',
      category: 'assets',
      title: '内置视觉素材令牌校验',
      status: 'warning',
      detail: `存在 ${urls.invalidArtTokens.length} 个未识别的 art:// 令牌（将自动降级为默认摄影主图）。`,
    });
  } else {
    checks.push({
      id: 'assets-art-tokens',
      category: 'assets',
      title: '内置视觉素材映射',
      status: 'passed',
      detail: '所有内置 art:// 视觉素材与本地高清图片均可随发布包完整打包（零 404）。',
    });
  }

  if (urls.totalDataUrlBytes > 2.5 * 1024 * 1024) {
    checks.push({
      id: 'assets-media-size',
      category: 'assets',
      title: '内嵌图片体积优化提示',
      status: 'warning',
      detail: `站点上传图片总大小约 ${(urls.totalDataUrlBytes / 1024 / 1024).toFixed(2)} MB，发布装配器将自动拆分为独立静态文件并启用长缓存。`,
    });
  }

  if (!skipNetworkProbe) {
    const uniqueImageUrls = Array.from(new Map(urls.imageUrls.map((x) => [x.url, x])).values()).slice(0, 8);
    const uniqueActionUrls = Array.from(new Map(urls.actionUrls.map((x) => [x.url, x])).values()).slice(0, 6);

    const imgResults = await Promise.all(
      uniqueImageUrls.map(async (item) => ({ ...item, res: await probeExternalUrl(item.url) })),
    );
    let brokenImages = 0;
    for (const r of imgResults) {
      if (!r.res.ok) {
        brokenImages += 1;
        const isHardHttp404 = typeof r.res.status === 'number' && r.res.status >= 400;
        checks.push({
          id: `asset-img-${brokenImages}`,
          category: 'assets',
          title: '外链图片可访问性异常',
          status: isHardHttp404 ? 'blocker' : 'warning',
          detail: `图片 ${r.url} 探测失败：${r.res.status ? `HTTP ${r.res.status}` : r.res.networkError}`,
          blockId: r.blockId,
          fixHint: '请替换为有效图片链接或直接上传本地图片。',
        });
      }
    }
    if (uniqueImageUrls.length > 0 && brokenImages === 0) {
      checks.push({
        id: 'asset-img-all-ok',
        category: 'assets',
        title: '外链图片可达性探测',
        status: 'passed',
        detail: `已探测 ${uniqueImageUrls.length} 张外部图片链接，全部可正常访问。`,
      });
    }

    const linkResults = await Promise.all(
      uniqueActionUrls.map(async (item) => ({ ...item, res: await probeExternalUrl(item.url) })),
    );
    let warnLinks = 0;
    for (const r of linkResults) {
      if (!r.res.ok) {
        warnLinks += 1;
        checks.push({
          id: `asset-link-${warnLinks}`,
          category: 'assets',
          title: `外链地址可达性提醒 (${r.field})`,
          status: 'warning',
          detail: `外链 ${r.url} 返回异常：${r.res.status ? `HTTP ${r.res.status}` : r.res.networkError}`,
          blockId: r.blockId,
        });
      }
    }
    if (uniqueActionUrls.length > 0 && warnLinks === 0) {
      checks.push({
        id: 'asset-links-ok',
        category: 'assets',
        title: '业务外链与转化跳转校验',
        status: 'passed',
        detail: `已校验 ${uniqueActionUrls.length} 条外链 URL 格式与可达性。`,
      });
    }
  }

  // -------------------------------------------------------------------------
  // 4. Multi-Protocol API Specification & Connectivity Checks
  // -------------------------------------------------------------------------
  const apiTargets: Array<{
    label: string;
    endpoint: string;
    method: 'GET' | 'POST';
    protocol: ApiResponseProtocol;
    customAdapter?: CustomApiAdapter;
    hasFallback: boolean;
    requiredPaths: string[];
    pageId: string;
    blockId?: string;
  }> = [];

  for (const page of site.pages) {
    const pDoc = page.document;
    if (pDoc.dataSource?.enabled && pDoc.dataSource.endpoint.trim()) {
      apiTargets.push({
        label: site.pages.length > 1 ? `页面 API (${page.title})` : '页面级数据 API',
        endpoint: pDoc.dataSource.endpoint.trim(),
        method: pDoc.dataSource.method,
        protocol: pDoc.dataSource.responseProtocol ?? 'auto',
        customAdapter: pDoc.dataSource.customAdapter,
        hasFallback: Boolean(pDoc.dataSource.fallbackResponse?.data),
        requiredPaths: pDoc.dataSource.fieldBindings.map((b) => b.sourcePath),
        pageId: page.id,
      });
    }

    walkPageBlocks(pDoc, (block) => {
      const binding = (block.props as Record<string, unknown>)?.apiBinding as BrickApiBinding | undefined;
      if (binding?.enabled && binding.sourceMode === 'custom' && binding.endpoint.trim()) {
        apiTargets.push({
          label: `组件级 API (${block.type})`,
          endpoint: binding.endpoint.trim(),
          method: binding.method,
          protocol: binding.responseProtocol ?? 'auto',
          customAdapter: binding.customAdapter,
          hasFallback: Boolean(binding.fallbackResponse?.data),
          requiredPaths: binding.propMappings.map((m) => m.sourcePath),
          pageId: page.id,
          blockId: block.id,
        });
      }
    });
  }

  if (apiTargets.length === 0) {
    checks.push({
      id: 'api-none',
      category: 'api',
      title: '动态 API 协议配置',
      status: 'passed',
      detail: '当前为纯静态渲染站点（未启用外部动态 API 数据源），零外部接口故障风险。',
    });
  } else {
    for (let i = 0; i < apiTargets.length; i++) {
      const target = apiTargets[i]!;
      const isRelativeLocalApi = target.endpoint.startsWith('/api/');

      if (isRelativeLocalApi && provider !== 'local') {
        checks.push({
          id: `api-cloud-relative-${i}`,
          category: 'api',
          title: `${target.label} 云端路径兼容性提醒`,
          status: 'warning',
          detail: `目标渠道为 ${provider}，但接口使用相对路径 "${target.endpoint}"。发布包将内联 fallbackResponse 保障首屏展示，建议上线云端时替换为公网 HTTPS 接口。`,
          pageId: target.pageId,
          blockId: target.blockId,
        });
      }

      if (skipNetworkProbe && !isRelativeLocalApi) {
        checks.push({
          id: `api-probe-skipped-${i}`,
          category: 'api',
          title: `${target.label} 协议配置`,
          status: target.hasFallback ? 'passed' : 'warning',
          detail: target.hasFallback
            ? `已配置 fallbackResponse 兜底快照（协议：${getApiProtocolMeta(target.protocol).shortLabel}）。`
            : '建议先在 API 工作台拉取一次接口以缓存 fallbackResponse 兜底数据。',
          pageId: target.pageId,
          blockId: target.blockId,
        });
        continue;
      }

      try {
        const res = await fetchAndValidateGoogleEndpoint({
          endpoint: target.endpoint,
          method: target.method,
          protocol: target.protocol,
          customAdapter: target.customAdapter,
        });
        if (!res.parsed.ok || !res.parsed.data) {
          checks.push({
            id: `api-check-${i}`,
            category: 'api',
            title: `${target.label} 协议校验失败`,
            status: target.hasFallback ? 'warning' : 'blocker',
            detail: `接口 ${target.endpoint} 未返回有效业务数据（HTTP ${res.status}）：${res.parsed.error?.message || res.parsed.issues.join('；')}`,
            pageId: target.pageId,
            blockId: target.blockId,
            fixHint: '请检查所选 API 协议规范（可切为「智能自动识别」或「自定义映射」）或先拉取生成兜底快照。',
          });
        } else {
          const protoMeta = getApiProtocolMeta(res.parsed.detectedProtocol);
          const missingPaths = target.requiredPaths.filter(
            (p) => getValueByPath(res.parsed.data, p) === undefined,
          );
          if (missingPaths.length > 0) {
            checks.push({
              id: `api-paths-${i}`,
              category: 'api',
              title: `${target.label} 字段映射缺失`,
              status: 'warning',
              detail: `接口返回正常（${protoMeta.shortLabel}），但以下绑定路径未取到值：${missingPaths.join(', ')}`,
              pageId: target.pageId,
              blockId: target.blockId,
            });
          } else {
            checks.push({
              id: `api-ok-${i}`,
              category: 'api',
              title: `${target.label} 连通性与协议通过`,
              status: 'passed',
              detail: `${protoMeta.shortLabel} 实时校验通过（${Object.keys(res.parsed.data.fields).length} 字段，${res.parsed.data.items.length} 条列表）。`,
              pageId: target.pageId,
              blockId: target.blockId,
            });
          }
        }
      } catch (err: any) {
        checks.push({
          id: `api-err-${i}`,
          category: 'api',
          title: `${target.label} 探测不可达`,
          status: target.hasFallback ? 'warning' : 'blocker',
          detail: `请求 ${target.endpoint} 失败：${err?.message || '网络异常'}`,
          pageId: target.pageId,
          blockId: target.blockId,
        });
      }
    }
  }

  // -------------------------------------------------------------------------
  // 5. H5 Mobile Adaptation & WCAG Contrast Audit
  // -------------------------------------------------------------------------
  const primaryContrast = contrastRatio(site.sharedTheme.primaryColor, site.sharedTheme.onPrimaryColor);
  const textContrast = contrastRatio(site.sharedTheme.surfaceColor, site.sharedTheme.textPrimary);

  if (primaryContrast < 3 || textContrast < 3) {
    checks.push({
      id: 'wcag-theme',
      category: 'h5-wcag',
      title: '品牌主题 WCAG 对比度不足',
      status: 'blocker',
      detail: `当前主色按钮对比度 ${primaryContrast.toFixed(2)}:1，正文对比度 ${textContrast.toFixed(2)}:1（低于可读底线 3.0:1）。`,
      fixHint: '请在工作台重新选择商业预设或调整种子色。',
    });
  } else if (primaryContrast < 4.5 || textContrast < 4.5) {
    checks.push({
      id: 'wcag-theme',
      category: 'h5-wcag',
      title: '品牌主题对比度提醒',
      status: 'warning',
      detail: `主色对比度 ${primaryContrast.toFixed(2)}:1，正文对比度 ${textContrast.toFixed(2)}:1（建议 ≥ 4.5:1 达 WCAG AA 标准）。`,
    });
  } else {
    checks.push({
      id: 'wcag-theme',
      category: 'h5-wcag',
      title: 'OKLCH 主题 WCAG AA 对比度达标',
      status: 'passed',
      detail: `主按钮对比度 ${primaryContrast.toFixed(2)}:1，正文对比度 ${textContrast.toFixed(2)}:1（双项 ≥ 4.5:1）。`,
    });
  }

  let customContrastIssues = 0;
  const allBlocks: Array<{ pageId: string; id: string; type: string; props: Record<string, unknown> }> = [];
  for (const page of site.pages) {
    walkPageBlocks(page.document, (block) => {
      allBlocks.push({ pageId: page.id, ...block });
    });
  }

  for (const block of allBlocks) {
    const p = block.props as Record<string, unknown>;
    const bg = typeof p.buttonBgColor === 'string' ? p.buttonBgColor.trim() : '';
    const fg = typeof p.buttonTextColor === 'string' ? p.buttonTextColor.trim() : '';
    if (/^#[0-9a-fA-F]{6}$/.test(bg)) {
      const resolved = resolveBrickColors({ buttonBgColor: bg, buttonTextColor: fg });
      if (/^#[0-9a-fA-F]{6}$/.test(resolved.buttonText)) {
        const ratio = contrastRatio(resolved.buttonBg, resolved.buttonText);
        if (ratio < 4.5) {
          customContrastIssues += 1;
          checks.push({
            id: `wcag-block-${block.pageId}-${block.id}`,
            category: 'h5-wcag',
            title: `区块按钮对比度偏低 (${block.type})`,
            status: ratio < 3 ? 'blocker' : 'warning',
            detail: `自定义按钮色 ${resolved.buttonBg} / ${resolved.buttonText} 对比度仅 ${ratio.toFixed(2)}:1。`,
            pageId: block.pageId,
            blockId: block.id,
            fixHint: '清空「按钮文字色」可自动恢复 WCAG 高对比度字色。',
          });
        }
      }
    }
  }
  if (customContrastIssues === 0) {
    checks.push({
      id: 'wcag-blocks-ok',
      category: 'h5-wcag',
      title: '全站单块按钮与数字色板检查',
      status: 'passed',
      detail: '所有自定义按钮背景/文字色均满足清晰可读要求。',
    });
  }

  const h5VisibleBlocks = allBlocks.filter((b) => (b.props as any)?.visibility !== 'pc-only');
  if (allBlocks.length > 0 && h5VisibleBlocks.length === 0) {
    checks.push({
      id: 'h5-visibility',
      category: 'h5-wcag',
      title: 'H5 移动端可见性检查',
      status: 'blocker',
      detail: '当前站点所有区块都被设为 pc-only，手机扫码打开将呈现空白页面。',
      fixHint: '请至少保留核心首屏与转化区块在 H5 端可见（all 或 h5-only）。',
    });
  } else if (allBlocks.length > 0) {
    checks.push({
      id: 'h5-visibility',
      category: 'h5-wcag',
      title: 'H5 移动端真机适配就绪',
      status: 'passed',
      detail: `移动端 (375px-390px) 将呈现 ${h5VisibleBlocks.length}/${allBlocks.length} 个响应式区块，支持扫码即开。`,
    });
  }

  const blockerCount = checks.filter((c) => c.status === 'blocker').length;
  const warningCount = checks.filter((c) => c.status === 'warning').length;
  const score = Math.max(0, Math.min(100, 100 - blockerCount * 25 - warningCount * 8));

  return {
    passed: blockerCount === 0 && warningCount === 0,
    canPublish: blockerCount === 0,
    score,
    blockerCount,
    warningCount,
    checks,
    checkedAt: new Date().toISOString(),
  };
}
