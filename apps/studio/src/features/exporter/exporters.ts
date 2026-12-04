import JSZip from 'jszip';
import {
  getSiteHomePage,
  migratePageToSiteDocument,
  normalizeSiteDocument,
  resolveBrickColors,
  resolveBrickStyleProperties,
  themeToCssVariables,
  type BrickNode,
  type CustomBrickSpec,
  type PageDocument,
  type SiteDocument,
} from '@brick/spec';

function toSiteInput(input: PageDocument | SiteDocument): SiteDocument {
  if (input.version === '2.0') {
    return normalizeSiteDocument(input);
  }
  return migratePageToSiteDocument(input);
}

function esc(val: unknown): string {
  return String(val ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

const EXPORT_ART_MAP: Record<string, string> = {
  'art://coffee-roast': '/assets/campaigns/hero-coffee.jpg',
  'art://promo-burst': '/assets/campaigns/hero-coffee.jpg',
  'art://minimal-arch': '/assets/campaigns/product-drip-box.jpg',
  'art://gift-box': '/assets/campaigns/product-drip-box.jpg',
  'art://bakery-warm': '/assets/campaigns/product-beans.jpg',
  'art://studio-product': '/assets/campaigns/product-coldbrew.jpg',
  'art://botanical-tea': '/assets/campaigns/hero-tea.jpg',
  'art://tech-wave': '/assets/campaigns/hero-audio.jpg',
};

function makeOfflineSvgFallback(alt: string, doc: PageDocument): string {
  const primary = doc.theme.primaryColor || '#0052FF';
  const surface = doc.theme.surfaceElevated || '#F5F6F8';
  const text = doc.theme.textSecondary || '#525866';
  const safeLabel = (alt || doc.theme.brandName || 'Campaign Visual').slice(0, 22);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 600"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${primary}" stop-opacity="0.16"/><stop offset="100%" stop-color="${surface}" stop-opacity="1"/></linearGradient></defs><rect width="800" height="600" fill="url(#g)"/><circle cx="640" cy="140" r="140" fill="${primary}" fill-opacity="0.12"/><text x="400" y="310" font-family="system-ui,sans-serif" font-size="28" font-weight="600" fill="${text}" text-anchor="middle">${esc(safeLabel)}</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function resolveOfflineImageSrc(
  src: string | undefined,
  alt: string,
  doc: PageDocument,
  inlinedArtMap?: ReadonlyMap<string, string>,
): string {
  const trimmed = (src ?? '').trim();
  if (!trimmed) {
    return inlinedArtMap?.get('art://coffee-roast') || makeOfflineSvgFallback(alt, doc);
  }
  if (trimmed.startsWith('data:image/')) {
    return trimmed;
  }
  if (trimmed.startsWith('asset://')) {
    const id = trimmed.slice('asset://'.length);
    const match = doc.assets.find((a) => a.id === id);
    if (match?.dataUrl && !match.dataUrl.startsWith('idb-asset://')) {
      return match.dataUrl;
    }
    return makeOfflineSvgFallback(alt, doc);
  }
  if (trimmed.startsWith('art://')) {
    const inlined = inlinedArtMap?.get(trimmed);
    if (inlined) return inlined;
    return makeOfflineSvgFallback(alt, doc);
  }
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  // Never emit http://localhost:... dev URLs that break offline
  const inlinedByPath = inlinedArtMap?.get(trimmed);
  return inlinedByPath || makeOfflineSvgFallback(alt, doc);
}

function renderArtImg(
  src: string | undefined,
  alt: string,
  doc: PageDocument,
  inlinedArtMap?: ReadonlyMap<string, string>,
): string {
  const resolved = resolveOfflineImageSrc(src, alt, doc, inlinedArtMap);
  return `<img src="${esc(resolved)}" alt="${esc(alt)}" style="width:100%;height:100%;object-fit:cover;display:block;" />`;
}

function visClass(v: unknown): string {
  if (v === 'h5-only') return 'brick-h5-only';
  if (v === 'pc-only') return 'brick-pc-only';
  return '';
}

function buildBlockStyleVars(p: Record<string, any>): string {
  const c = resolveBrickColors({
    buttonBgColor: p.buttonBgColor,
    buttonTextColor: p.buttonTextColor,
    numberColor: p.numberColor,
  });
  const vars: string[] = [];
  if (c.hasCustomButtonBg) {
    vars.push(`--brick-btn-bg:${esc(c.buttonBg)}`);
    vars.push(`--brick-btn-fg:${esc(c.buttonText)}`);
  } else if (p.buttonTextColor) {
    vars.push(`--brick-btn-fg:${esc(c.buttonText)}`);
  }
  if (c.hasCustomNumberColor) {
    vars.push(`--brick-num-color:${esc(c.numberColor)}`);
  }
  if (p.styleConfig && typeof p.styleConfig === 'object') {
    const { style } = resolveBrickStyleProperties(p.styleConfig);
    for (const [k, v] of Object.entries(style)) {
      const cssProp = k.startsWith('--') ? k : k.replace(/([A-Z])/g, '-$1').toLowerCase();
      vars.push(`${cssProp}:${esc(String(v))}`);
    }
  }
  return vars.length > 0 ? ` style="${vars.join(';')}"` : '';
}

function normalizeSlotChild(item: any, idx: number): BrickNode {
  return {
    id: String(item?.id || item?.props?.id || `${item?.type || 'slot'}-${idx}`),
    type: String(item?.type || ''),
    props: (item?.props ?? {}) as Record<string, unknown>,
  };
}

function renderBlockHtml(
  block: BrickNode,
  doc: PageDocument,
  inlinedArtMap?: ReadonlyMap<string, string>,
  depth = 0,
): string {
  if (depth > 6) return '';
  const p = (block.props ?? {}) as Record<string, any>;
  const vc = visClass(p.visibility);
  const sanitizedApiBinding =
    p.apiBinding && p.apiBinding.enabled
      ? {
          ...p.apiBinding,
          headers: Array.isArray(p.apiBinding.headers) ? [] : {},
        }
      : null;
  const apiBindingAttr = sanitizedApiBinding
    ? ` data-brick-api="${esc(JSON.stringify(sanitizedApiBinding))}"`
    : '';
  const wrapStart = `<div data-brick-id="${esc(block.id)}" data-brick-type="${esc(block.type)}"${apiBindingAttr}${buildBlockStyleVars(p)}>`;
  const wrapEnd = `</div>`;

  const inner = (() => {
    switch (block.type) {
      case 'SiteNavbar': {
        const links = Array.isArray(p.links) ? p.links : [];
        return `<header class="brick-navbar ${p.sticky ? 'brick-navbar-sticky' : ''} ${vc}">
        <div class="container row-between">
          <a href="#/" class="nav-brand">${esc(p.brandText || doc.theme.brandName || doc.title)}</a>
          <nav class="nav-links">
            ${links.map((lk: any) => `<a href="${esc(lk.linkUrl || '#/')}">${esc(lk.label)}</a>`).join('')}
          </nav>
          ${p.ctaText ? `<a class="btn-sm" data-brick-cta href="${esc(p.ctaUrl || '#lead-form')}">${esc(p.ctaText)}</a>` : ''}
        </div>
      </header>`;
      }

      case 'CountdownBar':
        return `<section class="brick-countdown ${vc}" data-end="${esc(p.endTimeIso)}" data-expired-behavior="${esc(p.expiredBehavior || 'message')}" data-expired-text="${esc(p.expiredText || '本场活动已结束')}">
        <div class="container row-between">
          <span class="cd-title" data-cd-title>${esc(p.title)}</span>
          <div class="cd-right">
            <span class="cd-clock" data-brick-clock>17:59:59</span>
            ${p.ctaText ? `<a class="cd-btn" href="${esc(p.ctaUrl || '#products')}">${esc(p.ctaText)} →</a>` : ''}
          </div>
        </div>
      </section>`;

      case 'HeroPromo':
        return `<section id="hero" class="brick-section ${vc}">
        <div class="container">
          <div class="brand-row">
            ${doc.theme.logoUrl ? `<img class="brand-logo" src="${esc(resolveOfflineImageSrc(doc.theme.logoUrl, doc.theme.brandName, doc, inlinedArtMap))}" alt="${esc(doc.theme.brandName)}"/>` : `<span class="brand-badge">${esc(doc.theme.brandName.slice(0, 1))}</span>`}
            <strong>${esc(doc.theme.brandName)}</strong>
          </div>
          <div class="hero-grid ${p.layout === 'centered' ? 'hero-centered' : ''}">
            <div>
              <h1 class="hero-h1" data-prop="headline">${esc(p.headline)}</h1>
              <p class="hero-sub" data-prop="subheadline">${esc(p.subheadline)}</p>
              <div class="btn-group">
                <a class="btn-primary" data-brick-cta href="${esc(p.ctaUrl || '#products')}">${esc(p.ctaText || '立即抢购')} →</a>
                ${p.secondaryCtaText ? `<a class="btn-secondary" href="${esc(p.secondaryCtaUrl || '#coupons')}">${esc(p.secondaryCtaText)}</a>` : ''}
              </div>
              ${p.highlightText ? `<p class="trust-line">✓ ${esc(p.highlightText)}</p>` : ''}
            </div>
            <div class="hero-media">${renderArtImg(p.imageUrl, p.headline, doc, inlinedArtMap)}</div>
          </div>
        </div>
      </section>`;

      case 'CouponStrip': {
        const coupons = Array.isArray(p.coupons) ? p.coupons : [];
        return `<section id="coupons" class="brick-section ${vc}">
        <div class="container">
          <h2 class="sec-h2" data-prop="title">${esc(p.title)}</h2>
          <p class="sec-sub" data-prop="subtitle">${esc(p.subtitle)}</p>
          <div class="grid-3">
            ${coupons
              .map(
                (c: any) => `<div class="coupon-card">
                <div class="coupon-left"><div class="coupon-amt">${esc(c.discount)}</div><div class="coupon-cond">${esc(c.condition)}</div></div>
                <div class="coupon-right">
                  <strong>${esc(c.title)}</strong>
                  <small>券码: ${esc(c.code)}</small>
                  <button type="button" class="coupon-btn" data-claim-code="${esc(c.code)}">立即领取</button>
                </div>
              </div>`,
              )
              .join('')}
          </div>
        </div>
      </section>`;
      }

      case 'ProductShowcase': {
        const products = Array.isArray(p.products) ? p.products : [];
        return `<section id="products" class="brick-section ${vc}">
        <div class="container">
          <h2 class="sec-h2" data-prop="title">${esc(p.title)}</h2>
          <p class="sec-sub" data-prop="subtitle">${esc(p.subtitle)}</p>
          <div class="grid-3">
            ${products
              .map(
                (item: any) => `<article class="card">
                <div class="card-media">${renderArtImg(item.imageUrl, item.name, doc, inlinedArtMap)}${item.tag ? `<span class="tag">${esc(item.tag)}</span>` : ''}</div>
                <div class="card-body">
                  <h3>${esc(item.name)}</h3>
                  <p class="muted">${esc(item.subtitle)}</p>
                  <div class="price-row">
                    <div><strong class="price">${esc(item.price)}</strong>${item.originalPrice ? `<span class="orig">${esc(item.originalPrice)}</span>` : ''}</div>
                    <a class="btn-sm" data-brick-cta href="${esc(item.buyUrl || '#lead-form')}">${esc(item.buyButtonText || p.buyButtonText || '立即选购')}</a>
                  </div>
                </div>
              </article>`,
              )
              .join('')}
          </div>
        </div>
      </section>`;
      }

      case 'FeatureBento': {
        const items = Array.isArray(p.items) ? p.items : [];
        const [first, ...rest] = items;
        return `<section id="features" class="brick-section ${vc}">
        <div class="container">
          <h2 class="sec-h2" data-prop="title">${esc(p.title)}</h2>
          <p class="sec-sub" data-prop="subtitle">${esc(p.subtitle)}</p>
          <div class="bento-grid">
            ${
              first
                ? `<div class="bento-primary"><div class="metric-lg">${esc(first.metric)}</div><h3>${esc(first.title)}</h3><p>${esc(first.description)}</p></div>`
                : ''
            }
            <div class="bento-sub">
              ${rest
                .map(
                  (it: any) => `<div class="bento-item"><div class="metric-sm">${esc(it.metric)}</div><h3>${esc(it.title)}</h3><p class="muted">${esc(it.description)}</p></div>`,
                )
                .join('')}
            </div>
          </div>
        </div>
      </section>`;
      }

      case 'MarqueeReviews': {
        const reviews = Array.isArray(p.reviews) ? p.reviews : [];
        return `<section id="reviews" class="brick-section ${vc}">
        <div class="container">
          <h2 class="sec-h2" data-prop="title">${esc(p.title)}</h2>
          <p class="sec-sub" data-prop="subtitle">${esc(p.subtitle)}</p>
          <div class="grid-3">
            ${reviews
              .map(
                (r: any) => `<figure class="review-card">
                <blockquote>“${esc(r.content)}”</blockquote>
                <figcaption><strong>${esc(r.author)}</strong> · <span class="muted">${esc(r.role)}</span></figcaption>
              </figure>`,
              )
              .join('')}
          </div>
        </div>
      </section>`;
      }

      case 'PricingTiers': {
        const tiers = Array.isArray(p.tiers) ? p.tiers : [];
        return `<section id="pricing" class="brick-section ${vc}">
        <div class="container">
          <h2 class="sec-h2" data-prop="title">${esc(p.title)}</h2>
          <p class="sec-sub" data-prop="subtitle">${esc(p.subtitle)}</p>
          <div class="grid-3">
            ${tiers
              .map((t: any) => {
                const feats = String(t.featuresText || '')
                  .split(/[|｜、\n]/)
                  .filter(Boolean);
                return `<div class="tier-card ${t.highlighted ? 'tier-hot' : ''}">
                  <h3>${esc(t.name)}</h3>
                  <p class="muted">${esc(t.description)}</p>
                  <div class="price-big">${esc(t.price)}${t.originalPrice ? `<span class="orig">${esc(t.originalPrice)}</span>` : ''}</div>
                  <ul>${feats.map((f) => `<li>✓ ${esc(f)}</li>`).join('')}</ul>
                  <a class="${t.highlighted ? 'btn-primary' : 'btn-secondary'}" data-brick-cta style="width:100%;justify-content:center;" href="${esc(t.ctaUrl || '#lead-form')}">${esc(t.ctaText)}</a>
                </div>`;
              })
              .join('')}
          </div>
        </div>
      </section>`;
      }

      case 'LeadForm':
        return `<section id="lead-form" class="brick-section ${vc}">
        <div class="container narrow">
          <form class="form-card" data-brick-form data-webhook="" data-success="${esc(p.successMessage || '提交成功')}">
            <h2 class="sec-h2" style="text-align:center;" data-prop="title">${esc(p.title)}</h2>
            <p class="sec-sub" style="text-align:center;" data-prop="subtitle">${esc(p.subtitle)}</p>
            <div class="form-row">
              <label>您的称呼<input name="name" required placeholder="例如：林先生 / 陈女士" /></label>
              <label>手机号码<input name="phone" required pattern="^1[3-9]\\d{9}$" placeholder="11位手机号" /></label>
            </div>
            <label>需求备注（选填）<textarea name="note" rows="3" placeholder="${esc(p.notePlaceholder)}"></textarea></label>
            <button type="submit" class="btn-primary" style="width:100%;justify-content:center;">${esc(p.submitText || '立即提交')}</button>
            <p class="form-msg" data-form-msg></p>
          </form>
        </div>
      </section>`;

      case 'FaqAccordion': {
        const faqs = Array.isArray(p.faqs) ? p.faqs : [];
        return `<section id="faq" class="brick-section ${vc}">
        <div class="container narrow">
          <h2 class="sec-h2" data-prop="title">${esc(p.title)}</h2>
          <p class="sec-sub" data-prop="subtitle">${esc(p.subtitle)}</p>
          <div class="faq-list">
            ${faqs
              .map(
                (f: any, idx: number) => `<details ${idx === 0 ? 'open' : ''}><summary>${esc(f.question)}</summary><p class="muted">${esc(f.answer)}</p></details>`,
              )
              .join('')}
          </div>
        </div>
      </section>`;
      }

      case 'StickyBottomCta':
        return `<div class="sticky-cta ${vc}">
        <div class="container row-between">
          <div><strong class="price">${esc(p.priceText)}</strong>${p.originalPriceText ? `<span class="orig">${esc(p.originalPriceText)}</span>` : ''}</div>
          <div class="btn-group" style="margin-top:0;">
            ${p.supportButtonText ? `<button type="button" class="btn-secondary" data-support-wechat="${esc(p.supportWechatId)}" data-support-note="${esc(p.supportNote)}">${esc(p.supportButtonText)}</button>` : ''}
            <a class="btn-primary" data-brick-cta href="${esc(p.ctaUrl || '#lead-form')}">${esc(p.ctaText || '立即抢购')}</a>
          </div>
        </div>
      </div>`;

      case 'SectionSplit': {
        const rawLeft = Array.isArray(p.leftSlot)
          ? p.leftSlot
          : doc.zones?.[`${block.id}:leftSlot`] ?? [];
        const rawRight = Array.isArray(p.rightSlot)
          ? p.rightSlot
          : doc.zones?.[`${block.id}:rightSlot`] ?? [];
        const ratioClass =
          p.ratio === '60-40' ? 'split-60-40' : p.ratio === '40-60' ? 'split-40-60' : 'split-50-50';
        const leftHtml = rawLeft
          .map((c: any, idx: number) => renderBlockHtml(normalizeSlotChild(c, idx), doc, inlinedArtMap, depth + 1))
          .join('\n');
        const rightHtml = rawRight
          .map((c: any, idx: number) => renderBlockHtml(normalizeSlotChild(c, idx), doc, inlinedArtMap, depth + 1))
          .join('\n');
        return `<section class="brick-section ${vc}">
        <div class="container">
          <div class="split-grid ${ratioClass}" style="gap:${Number(p.gapPx) || 24}px;">
            <div class="split-col">${leftHtml}</div>
            <div class="split-col">${rightHtml}</div>
          </div>
        </div>
      </section>`;
      }

      default: {
        // Render persisted declarative & code custom bricks cleanly in fallback HTML too
        const title = p.headline || p.title || block.type;
        const desc = p.subheadline || p.subtitle || '';
        const items = Array.isArray(p.items) ? p.items : [];
        return `<section class="brick-section ${vc}">
          <div class="container">
            <div class="${p.imageUrl ? 'hero-grid' : 'form-card'}">
              <div>
                ${p.badgeText ? `<span class="tag" style="position:static;display:inline-block;margin-bottom:10px;">${esc(p.badgeText)}</span>` : ''}
                <h2 class="sec-h2" data-prop="headline">${esc(title)}</h2>
                ${desc ? `<p class="sec-sub" data-prop="subheadline">${esc(desc)}</p>` : ''}
                ${p.price ? `<div class="price-big" style="margin-bottom:14px;">${esc(p.price)}</div>` : ''}
                ${items.length > 0 ? `<ul style="padding-left:18px;margin:0 0 18px;">${items.map((it: any) => `<li><strong>${esc(it.title)}</strong> ${esc(it.subtitle)}</li>`).join('')}</ul>` : ''}
                ${p.ctaText ? `<a class="btn-primary" data-brick-cta href="${esc(p.ctaUrl || '#lead-form')}">${esc(p.ctaText)}</a>` : ''}
              </div>
              ${p.imageUrl ? `<div class="hero-media">${renderArtImg(p.imageUrl, String(title), doc, inlinedArtMap)}</div>` : ''}
            </div>
          </div>
        </section>`;
      }
    }
  })();

  return inner ? `${wrapStart}${inner}${wrapEnd}` : '';
}

/**
 * Exports a self-contained single HTML file (offline-safe, zero localhost URLs, supports
 * SectionSplit recursive slots, dynamic Google API fieldBindings/interpolation/rules, and
 * component-level apiBinding).
 */
export function buildStandaloneHtmlString(
  docOrSite: PageDocument | SiteDocument,
  _customBricks: readonly CustomBrickSpec[] = [],
  inlinedArtMap?: ReadonlyMap<string, string>,
): string {
  const site = toSiteInput(docOrSite);
  const homePage = getSiteHomePage(site);
  const doc = homePage.document;
  const isMultiPage = site.pages.length > 1;

  const vars = themeToCssVariables(site.sharedTheme);
  const cssVarsDecl = Object.entries(vars)
    .map(([k, v]) => `${k}: ${v};`)
    .join('\n      ');

  const bodyHtml = isMultiPage
    ? site.pages
        .map((page) => {
          const isHome = page.id === homePage.id;
          const pageHtml = page.document.blocks
            .map((b) => renderBlockHtml(b, page.document, inlinedArtMap, 0))
            .join('\n');
          return `<div class="brick-site-page" data-brick-page-id="${esc(page.id)}" data-brick-page-slug="${esc(page.slug)}" data-brick-page-title="${esc(page.title)}"${isHome ? '' : ' hidden'}>${pageHtml}</div>`;
        })
        .join('\n')
    : doc.blocks.map((b) => renderBlockHtml(b, doc, inlinedArtMap, 0)).join('\n');

  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${esc(doc.title)}</title>
  <meta name="description" content="${esc(doc.description)}" />
  <style>
    :root {
      ${cssVarsDecl}
    }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: var(--brick-font-body); background: var(--brick-surface); color: var(--brick-text); line-height: 1.55; }
    a { text-decoration: none; color: inherit; }
    .container { max-width: 1120px; margin: 0 auto; padding: 0 20px; }
    .narrow { max-width: 780px; }
    .brick-section { padding: 48px 0; }
    .row-between { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; }
    .brand-row { display: flex; align-items: center; gap: 10px; margin-bottom: 24px; }
    .brand-logo, .brand-badge { width: 36px; height: 36px; border-radius: 10px; object-fit: contain; display: inline-flex; align-items: center; justify-content: center; font-weight: 700; background: var(--brick-primary); color: var(--brick-on-primary); }
    .hero-grid { display: grid; grid-template-columns: 1fr; gap: 32px; align-items: center; }
    @media (min-width: 900px) { .hero-grid:not(.hero-centered) { grid-template-columns: 1fr 1fr; } }
    .split-grid { display: grid; grid-template-columns: 1fr; }
    @media (min-width: 900px) {
      .split-50-50 { grid-template-columns: 1fr 1fr; }
      .split-60-40 { grid-template-columns: 3fr 2fr; }
      .split-40-60 { grid-template-columns: 2fr 3fr; }
    }
    .split-col .brick-section { padding: 12px 0; }
    .split-col .container { padding: 0; }
    .hero-centered { text-align: center; max-width: 780px; margin: 0 auto; }
    .hero-centered .btn-group { justify-content: center; }
    .hero-h1 { font-family: var(--brick-font-display); font-size: clamp(28px, 4.5vw, 48px); line-height: 1.15; letter-spacing: -0.03em; margin: 0; }
    .hero-sub { color: var(--brick-text-muted); font-size: 16px; margin: 16px 0 0; }
    .hero-media { border-radius: var(--brick-radius-lg); overflow: hidden; border: 1px solid var(--brick-border); aspect-ratio: 4/3; }
    .btn-group { display: flex; flex-wrap: wrap; gap: 12px; margin-top: 24px; }
    .btn-primary { display: inline-flex; align-items: center; gap: 6px; padding: 12px 22px; background: var(--brick-btn-bg, var(--brick-primary)); color: var(--brick-btn-fg, var(--brick-on-primary)); font-weight: 700; border: 0; border-radius: var(--brick-radius); cursor: pointer; }
    .btn-secondary { display: inline-flex; align-items: center; gap: 6px; padding: 12px 18px; background: var(--brick-surface-elevated); color: var(--brick-text); font-weight: 600; border: 1px solid var(--brick-border); border-radius: var(--brick-radius); cursor: pointer; }
    .btn-sm { padding: 8px 14px; background: var(--brick-btn-bg, var(--brick-primary)); color: var(--brick-btn-fg, var(--brick-on-primary)); border-radius: 8px; font-size: 13px; font-weight: 600; }
    .trust-line { margin-top: 18px; font-size: 13px; color: var(--brick-text-muted); }
    .brick-countdown { background: var(--brick-primary); color: var(--brick-on-primary); padding: 12px 0; font-size: 14px; font-weight: 600; }
    .cd-right { display: flex; align-items: center; gap: 10px; }
    .cd-clock { font-variant-numeric: tabular-nums; padding: 4px 10px; border-radius: 6px; background: rgba(255,255,255,0.18); color: var(--brick-num-color, inherit); }
    .cd-btn { background: var(--brick-btn-bg, var(--brick-on-primary)); color: var(--brick-btn-fg, var(--brick-primary)); padding: 4px 12px; border-radius: 999px; font-size: 13px; font-weight: 700; }
    .sec-h2 { font-family: var(--brick-font-display); font-size: clamp(22px, 3vw, 32px); margin: 0; letter-spacing: -0.02em; }
    .sec-sub { color: var(--brick-text-muted); margin: 8px 0 28px; font-size: 15px; }
    .grid-3 { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 18px; }
    .coupon-card { display: flex; background: var(--brick-surface-elevated); border: 1px solid var(--brick-border); border-radius: var(--brick-radius); overflow: hidden; }
    .coupon-left { width: 108px; background: var(--brick-primary-tint); border-right: 1.5px dashed var(--brick-border); display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 14px 8px; text-align: center; }
    .coupon-amt { font-size: 22px; font-weight: 800; color: var(--brick-num-color, var(--brick-primary)); font-variant-numeric: tabular-nums; }
    .coupon-cond { font-size: 11px; color: var(--brick-text-muted); margin-top: 4px; }
    .coupon-right { flex: 1; padding: 14px; display: flex; flex-direction: column; gap: 8px; }
    .coupon-btn { width: fit-content; border: 0; background: var(--brick-btn-bg, var(--brick-primary)); color: var(--brick-btn-fg, var(--brick-on-primary)); padding: 6px 14px; border-radius: 999px; font-size: 12px; font-weight: 700; cursor: pointer; }
    .card { background: var(--brick-surface-elevated); border: 1px solid var(--brick-border); border-radius: var(--brick-radius); overflow: hidden; display: flex; flex-direction: column; }
    .card-media { position: relative; aspect-ratio: 4/3; overflow: hidden; }
    .tag { position: absolute; top: 10px; left: 10px; background: var(--brick-primary); color: var(--brick-on-primary); padding: 3px 10px; border-radius: 999px; font-size: 12px; font-weight: 700; }
    .card-body { padding: 16px; display: flex; flex-direction: column; gap: 8px; flex: 1; }
    .card-body h3 { margin: 0; font-size: 17px; }
    .muted { color: var(--brick-text-muted); font-size: 14px; margin: 0; }
    .price-row { margin-top: auto; padding-top: 12px; border-top: 1px solid var(--brick-border); display: flex; align-items: center; justify-content: space-between; }
    .price { color: var(--brick-num-color, var(--brick-primary)); font-size: 22px; font-weight: 800; font-variant-numeric: tabular-nums; }
    .orig { color: var(--brick-text-muted); font-size: 13px; text-decoration: line-through; margin-left: 6px; }
    .bento-grid { display: grid; grid-template-columns: 1fr; gap: 16px; }
    @media (min-width: 900px) { .bento-grid { grid-template-columns: 5fr 7fr; } }
    .bento-primary { background: var(--brick-primary); color: var(--brick-on-primary); padding: 28px; border-radius: var(--brick-radius-lg); }
    .bento-sub { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 16px; }
    .bento-item { background: var(--brick-surface-elevated); border: 1px solid var(--brick-border); border-radius: var(--brick-radius); padding: 20px; }
    .metric-lg { font-size: 40px; font-weight: 800; color: var(--brick-num-color, inherit); font-variant-numeric: tabular-nums; }
    .metric-sm { font-size: 26px; font-weight: 800; color: var(--brick-num-color, var(--brick-primary)); font-variant-numeric: tabular-nums; }
    .review-card { margin: 0; background: var(--brick-surface-elevated); border: 1px solid var(--brick-border); border-radius: var(--brick-radius); padding: 18px; }
    .review-card blockquote { margin: 0 0 12px; font-size: 14px; }
    .tier-card { background: var(--brick-surface-elevated); border: 1px solid var(--brick-border); border-radius: var(--brick-radius-lg); padding: 24px; display: flex; flex-direction: column; gap: 12px; }
    .tier-hot { border: 2px solid var(--brick-primary); }
    .price-big { font-size: 32px; font-weight: 800; color: var(--brick-num-color, var(--brick-primary)); font-variant-numeric: tabular-nums; }
    .tier-card ul { list-style: none; padding: 0; margin: 0 0 12px; display: flex; flex-direction: column; gap: 8px; font-size: 14px; }
    .form-card { background: var(--brick-surface-elevated); border: 1px solid var(--brick-border); border-radius: var(--brick-radius-lg); padding: 28px; display: flex; flex-direction: column; gap: 14px; }
    .form-row { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 14px; }
    label { display: flex; flex-direction: column; gap: 6px; font-size: 13px; font-weight: 600; }
    input, textarea { width: 100%; padding: 10px 12px; border: 1px solid var(--brick-border); border-radius: 8px; background: var(--brick-surface); color: var(--brick-text); font: inherit; }
    .form-msg { margin: 0; text-align: center; font-size: 14px; color: var(--brick-primary); font-weight: 600; }
    .faq-list { background: var(--brick-surface-elevated); border: 1px solid var(--brick-border); border-radius: var(--brick-radius); }
    details { padding: 16px 20px; border-bottom: 1px solid var(--brick-border); }
    details:last-child { border-bottom: 0; }
    summary { font-weight: 700; cursor: pointer; }
    .sticky-cta { position: sticky; bottom: 0; background: var(--brick-surface-elevated); border-top: 1px solid var(--brick-border); padding: 12px 0; z-index: 30; }
    .brick-h5-only { display: block; }
    .brick-pc-only { display: none; }
    @media (min-width: 768px) { .brick-h5-only { display: none; } .brick-pc-only { display: block; } }
    .brick-navbar { border-bottom: 1px solid var(--brick-border); background: var(--brick-surface); padding: 12px 0; }
    .brick-navbar-sticky { position: sticky; top: 0; z-index: 40; backdrop-filter: blur(12px); }
    .nav-brand { font-size: 16px; font-weight: 800; }
    .nav-links { display: flex; flex-wrap: wrap; gap: 18px; font-size: 14px; font-weight: 500; }
    .brick-site-page[hidden] { display: none; }
    .brick-toast { position: fixed; top: 18px; left: 50%; transform: translateX(-50%); background: #111827; color: #fff; padding: 10px 18px; border-radius: 999px; font-size: 13px; font-weight: 600; z-index: 9999; box-shadow: 0 10px 30px rgba(0,0,0,0.22); }
  </style>
</head>
<body>
${bodyHtml}
<script>
  const showToast = (text) => {
    const el = document.createElement('div');
    el.className = 'brick-toast';
    el.textContent = text;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 2600);
  };
  document.querySelectorAll('[data-claim-code]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const code = btn.getAttribute('data-claim-code') || '';
      if (navigator.clipboard && code) navigator.clipboard.writeText(code).catch(() => {});
      btn.textContent = '已领取 · 券码已复制';
      showToast('已复制优惠码：' + code);
    });
  });
  document.querySelectorAll('[data-support-wechat]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const wx = btn.getAttribute('data-support-wechat') || '';
      const note = btn.getAttribute('data-support-note') || '';
      if (navigator.clipboard && wx) navigator.clipboard.writeText(wx).catch(() => {});
      showToast('客服微信：' + wx + '（已复制）' + (note ? ' · ' + note : ''));
    });
  });
  const clocks = document.querySelectorAll('[data-brick-clock]');
  if (clocks.length) {
    const tick = () => {
      clocks.forEach((el) => {
        const sec = el.closest('[data-end]');
        const t = Date.parse((sec && sec.getAttribute('data-end')) || '');
        const behavior = (sec && sec.getAttribute('data-expired-behavior')) || 'message';
        const now = Date.now();
        if (Number.isFinite(t) && t <= now && behavior !== 'demo-loop') {
          if (behavior === 'hide' && sec) { sec.style.display = 'none'; return; }
          el.textContent = '00:00:00';
          const titleEl = sec && sec.querySelector('[data-cd-title]');
          const expText = sec && sec.getAttribute('data-expired-text');
          if (titleEl && expText) titleEl.textContent = expText;
          return;
        }
        const diff = Number.isFinite(t) && t > now ? t - now : (18 * 3600000 - (now % (18 * 3600000)));
        const s = Math.floor(diff / 1000);
        const h = String(Math.floor((s % 86400) / 3600)).padStart(2, '0');
        const m = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
        const r = String(s % 60).padStart(2, '0');
        el.textContent = h + ':' + m + ':' + r;
      });
    };
    tick();
    setInterval(tick, 1000);
  }
  const FORBIDDEN = new Set(['__proto__', 'prototype', 'constructor']);
  const walkPath = (root, expr) => {
    if (!root || !expr) return undefined;
    const parts = String(expr).replace(/\\[(\\d+)\\]/g, '.$1').split('.').filter(Boolean);
    if (!parts.length || parts.some((k) => FORBIDDEN.has(k))) return undefined;
    return parts.reduce((acc, k) => (acc != null && Object.prototype.hasOwnProperty.call(acc, k) ? acc[k] : undefined), root);
  };
  const getField = (data, path) => {
    if (!data || !path) return undefined;
    if (path === 'items') return data.items;
    if (path === 'fields') return data.fields;
    const f = data.fields || {};
    if (Object.prototype.hasOwnProperty.call(f, path)) return f[path];
    const stripped = path.startsWith('fields.') ? path.slice(7) : path;
    if (Object.prototype.hasOwnProperty.call(f, stripped)) return f[stripped];
    const fromData = walkPath(data, path);
    if (fromData !== undefined) return fromData;
    const fromFields = walkPath(f, stripped);
    if (fromFields !== undefined) return fromFields;
    if (path.startsWith('data.') && path.length > 5) return getField(data, path.slice(5));
    return undefined;
  };
  const toHeaderObj = (hdrs) => {
    if (!hdrs) return {};
    if (Array.isArray(hdrs)) {
      const out = {};
      hdrs.forEach((h) => { if (h && h.key && String(h.key).trim()) out[String(h.key).trim()] = String(h.value ?? ''); });
      return out;
    }
    return typeof hdrs === 'object' ? hdrs : {};
  };
  const normalizeApiPayload = (raw, cfg) => {
    if (!raw || typeof raw !== 'object') return null;
    const proto = (cfg && cfg.responseProtocol) || 'auto';
    const adapter = (cfg && cfg.customAdapter) || {};
    const toData = (payload, itemsOverride) => {
      if (Array.isArray(payload)) return { fields: { count: payload.length }, items: payload, interactions: [] };
      if (!payload || typeof payload !== 'object') return { fields: payload != null ? { value: payload } : {}, items: itemsOverride || [], interactions: [] };
      const fields = payload.fields && typeof payload.fields === 'object' && !Array.isArray(payload.fields) ? { ...payload.fields } : {};
      Object.keys(payload).forEach((k) => { if (!FORBIDDEN.has(k) && !Array.isArray(payload[k]) && k !== 'fields' && k !== 'items' && k !== 'interactions' && !(k in fields)) fields[k] = payload[k]; });
      const listKey = ['items', 'list', 'rows', 'records', 'results', 'products', 'coupons', 'tiers', 'reviews'].find((k) => Array.isArray(payload[k]));
      return { ...payload, fields, items: itemsOverride || (listKey ? payload[listKey] : []), interactions: Array.isArray(payload.interactions) ? payload.interactions : [] };
    };
    if (proto === 'custom') {
      if (adapter.codePath) {
        const c = String(walkPath(raw, adapter.codePath) ?? '').trim().toLowerCase();
        const okSet = String(adapter.successValues || '0,200,0000,ok,success,true').split(',').map((s) => s.trim().toLowerCase());
        if (!okSet.includes(c)) return null;
      }
      const p = adapter.dataPath ? walkPath(raw, adapter.dataPath) : raw;
      const it = adapter.itemsPath ? (walkPath(p, adapter.itemsPath) || walkPath(raw, adapter.itemsPath)) : undefined;
      return p !== undefined ? toData(p, Array.isArray(it) ? it : undefined) : null;
    }
    if (Array.isArray(raw)) return toData(raw);
    if (Array.isArray(raw.errors) && raw.errors.length && !raw.data) return null;
    if (raw.error && !raw.data) return null;
    if (typeof raw.status === 'string' && ['fail', 'error'].includes(raw.status.toLowerCase())) return null;
    if (raw.success === false || raw.ok === false) return null;
    const rawCode = raw.code ?? raw.errcode ?? raw.errCode ?? raw.errno ?? raw.ret;
    if (rawCode !== undefined && raw.success !== true && ('data' in raw || 'result' in raw || 'msg' in raw || 'message' in raw)) {
      if (!['0', '200', '201', '204', '0000', '00000', 'ok', 'success', 'true'].includes(String(rawCode).trim().toLowerCase())) return null;
    }
    if (Array.isArray(raw.data) && raw.data[0] && typeof raw.data[0].type === 'string' && raw.data[0].attributes) {
      return toData(raw.meta || {}, raw.data.map((r) => ({ id: r.id, type: r.type, ...(r.attributes || {}) })));
    }
    if ('data' in raw && raw.data != null) return toData(raw.data);
    if ('result' in raw && raw.result != null) return toData(raw.result);
    if ('payload' in raw && raw.payload != null) return toData(raw.payload);
    return toData(raw);
  };
  const interp = (s, data) => typeof s === 'string' ? s.replace(/\\{\\{\\s*([^}]+?)\\s*\\}\\}/g, (_, k) => { const v = getField(data, k); return v != null ? String(v) : _; }) : s;
  const checkCond = (c, data) => {
    if (!c) return true;
    const a = getField(data, c.field);
    if (c.operator === 'lt') return Number(a) < Number(c.value);
    if (c.operator === 'lte') return Number(a) <= Number(c.value);
    if (c.operator === 'gt') return Number(a) > Number(c.value);
    if (c.operator === 'gte') return Number(a) >= Number(c.value);
    if (c.operator === 'neq') return String(a) !== String(c.value);
    if (c.operator === 'contains') return String(a ?? '').toLowerCase().includes(String(c.value ?? '').toLowerCase());
    if (c.operator === 'exists') return a != null && a !== '';
    if (c.operator === 'truthy') return Boolean(a) && a !== 'false' && a !== '0';
    return String(a) === String(c.value);
  };
  const matchTarget = (target, el) => !target || target === '*' || target === el.getAttribute('data-brick-id') || target === el.getAttribute('data-brick-type');
  const applyPropToEl = (el, prop, val) => {
    if (prop === 'buttonBgColor') el.style.setProperty('--brick-btn-bg', String(val));
    else if (prop === 'buttonTextColor') el.style.setProperty('--brick-btn-fg', String(val));
    else if (prop === 'numberColor') el.style.setProperty('--brick-num-color', String(val));
    else {
      const target = el.querySelector('[data-prop="' + prop + '"]') || (prop === 'headline' || prop === 'title' ? el.querySelector('h1, h2') : null);
      if (target) target.textContent = String(val);
    }
  };
  const interpolateTree = (root, data) => {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      if (node.nodeValue && node.nodeValue.includes('{{')) node.nodeValue = interp(node.nodeValue, data);
    }
  };
  const runAction = (act, data, wrappers) => {
    if (act.type === 'toast') { showToast(String(interp(act.message || act.value || '操作成功', data))); return; }
    if (act.type === 'copyText') {
      const txt = String(interp(act.text || act.value || '', data));
      if (navigator.clipboard && txt) navigator.clipboard.writeText(txt).catch(() => {});
      showToast(String(interp(act.successMessage || act.secondaryValue || ('已复制：' + txt), data)));
      return;
    }
    if (act.type === 'openUrl') {
      const url = String(interp(act.url || act.value || '', data));
      if (/^https?:\\/\\//i.test(url)) window.open(url, '_blank', 'noopener,noreferrer');
      return;
    }
    if (act.type === 'scrollTo') {
      const sel = String(interp(act.selector || act.value || '', data));
      try { const t = document.querySelector(sel); if (t) t.scrollIntoView({ behavior: 'smooth' }); } catch {}
      return;
    }
    if (act.type === 'webhook') {
      const url = String(interp(act.url || act.value || '', data));
      if (/^https?:\\/\\//i.test(url)) fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ data, at: new Date().toISOString() }) }).catch(() => {});
      return;
    }
    wrappers.forEach((el) => {
      if (!matchTarget(act.target, el)) return;
      if (act.type === 'toggleBlock') el.style.display = act.visible ? '' : 'none';
      if (act.type === 'setColor' || act.type === 'setProp') applyPropToEl(el, act.prop, interp(act.value, data));
      if (act.type === 'setAction') {
        const a = el.querySelector('[data-brick-cta], .btn-primary');
        if (a && act.ctaText) a.textContent = String(interp(act.ctaText, data));
        if (a && act.ctaUrl) a.setAttribute('href', String(interp(act.ctaUrl, data)));
      }
    });
  };
  const apiCfg = ${JSON.stringify(doc.dataSource ? { ...doc.dataSource, headers: [] } : null).replace(/</g, '\\u003c')};
  const wrappers = Array.from(document.querySelectorAll('[data-brick-type]'));
  const applyPageData = (data) => {
    if (!data) return;
    interpolateTree(document.body, data);
    (apiCfg?.fieldBindings || []).forEach((b) => {
      const val = getField(data, b.sourcePath);
      const eff = val != null ? val : b.fallback;
      if (eff != null && eff !== '') wrappers.forEach((el) => { if (matchTarget(b.targetBlock, el)) applyPropToEl(el, b.propPath, eff); });
    });
    const rules = [...(apiCfg?.allowRemoteRules !== false ? (data.interactions || []) : []), ...(apiCfg?.localRules || [])];
    rules.filter((r) => r.enabled !== false && r.trigger === 'onDataLoad' && checkCond(r.condition, data)).forEach((r) => {
      (r.actions || []).forEach((act) => runAction(act, data, wrappers));
    });
    wrappers.forEach((el) => {
      el.addEventListener('click', (ev) => {
        if (!ev.target || !(ev.target instanceof Element) || !ev.target.closest('[data-brick-cta]')) return;
        rules.filter((r) => r.enabled !== false && r.trigger === 'onClick' && matchTarget(r.targetBlock, el) && checkCond(r.condition, data)).forEach((r) => {
          (r.actions || []).forEach((act) => runAction(act, data, wrappers));
        });
      });
    });
    document.querySelectorAll('[data-brick-form]').forEach((form) => {
      form.addEventListener('submit', () => {
        const parentEl = form.closest('[data-brick-type]');
        rules.filter((r) => r.enabled !== false && r.trigger === 'onSubmit' && (!parentEl || matchTarget(r.targetBlock, parentEl)) && checkCond(r.condition, data)).forEach((r) => {
          (r.actions || []).forEach((act) => runAction(act, data, wrappers));
        });
      });
    });
  };
  if (apiCfg && apiCfg.enabled) {
    if (apiCfg.fallbackResponse && apiCfg.fallbackResponse.data) applyPageData(apiCfg.fallbackResponse.data);
    if (apiCfg.endpoint && /^https?:\\/\\//i.test(apiCfg.endpoint)) {
      fetch(apiCfg.endpoint, {
        method: apiCfg.method || 'GET',
        headers: { Accept: 'application/json', ...(apiCfg.method === 'POST' ? { 'Content-Type': 'application/json' } : {}), ...toHeaderObj(apiCfg.headers) },
        body: apiCfg.method === 'POST' && apiCfg.requestBody ? apiCfg.requestBody : undefined,
      })
        .then((r) => r.json().catch(() => null))
        .then((json) => { const d = normalizeApiPayload(json, apiCfg); if (d) applyPageData(d); })
        .catch(() => {});
    }
  }
  // Component-level apiBinding support
  wrappers.forEach((el) => {
    const rawBinding = el.getAttribute('data-brick-api');
    if (!rawBinding) return;
    let binding;
    try { binding = JSON.parse(rawBinding); } catch { return; }
    const applyComp = (data) => {
      if (!data) return;
      interpolateTree(el, data);
      if (binding.visibilityRule && !checkCond(binding.visibilityRule, data)) el.style.display = 'none';
      (binding.propMappings || []).forEach((m) => {
        const v = getField(data, m.sourcePath);
        if (v != null) applyPropToEl(el, m.propPath, v);
      });
      if (binding.clickAction && binding.clickAction.type !== 'none') {
        el.addEventListener('click', (ev) => {
          if (!ev.target || !(ev.target instanceof Element) || !ev.target.closest('[data-brick-cta]')) return;
          runAction(binding.clickAction, data, [el]);
        });
      }
    };
    if (binding.fallbackResponse && binding.fallbackResponse.data) applyComp(binding.fallbackResponse.data);
    if (binding.sourceMode === 'custom' && binding.endpoint && /^https?:\\/\\//i.test(binding.endpoint)) {
      fetch(binding.endpoint, {
        method: binding.method || 'GET',
        headers: { Accept: 'application/json', ...(binding.method === 'POST' ? { 'Content-Type': 'application/json' } : {}), ...toHeaderObj(binding.headers) },
        body: binding.method === 'POST' && binding.requestBody ? binding.requestBody : undefined,
      })
        .then((r) => r.json().catch(() => null))
        .then((json) => { const d = normalizeApiPayload(json, binding); if (d) applyComp(d); })
        .catch(() => {});
    }
  });
  document.querySelectorAll('[data-brick-form]').forEach((form) => {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(form);
      const webhook = form.getAttribute('data-webhook');
      const payload = { name: fd.get('name'), phone: fd.get('phone'), note: fd.get('note'), submittedAt: new Date().toISOString() };
      if (webhook && webhook.startsWith('http')) {
        fetch(webhook, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) }).catch(() => {});
      }
      const msg = form.querySelector('[data-form-msg]');
      if (msg) msg.textContent = form.getAttribute('data-success') || '提交成功！';
      form.reset();
    });
  });
  const scrollToBlockOrTop = (blockId) => {
    const clean = String(blockId || '').trim().replace(/^#+/, '');
    if (clean) {
      const escaped = typeof CSS !== 'undefined' && typeof CSS.escape === 'function' ? CSS.escape(clean) : clean.replace(/["\\\\]/g, '\\\\$&');
      const targetEl = document.querySelector('[data-brick-id="' + escaped + '"]') || document.getElementById(clean);
      if (targetEl) {
        targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return true;
      }
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
    return false;
  };
  const parseBlockQuery = (rawHash) => {
    const qIdx = String(rawHash || '').indexOf('?');
    if (qIdx < 0) return '';
    return new URLSearchParams(String(rawHash).slice(qIdx + 1)).get('block') || '';
  };
  const sitePages = Array.from(document.querySelectorAll('[data-brick-page-id]'));
  const showPageBySlug = (rawHash) => {
    if (sitePages.length <= 1) return;
    const cleaned = String(rawHash || '/').replace(/^#/, '').split('?')[0] || '/';
    const norm = cleaned === '/' ? '/' : (cleaned.startsWith('/') ? cleaned : '/' + cleaned);
    let matched = sitePages.find((el) => el.getAttribute('data-brick-page-slug') === norm || el.getAttribute('data-brick-page-id') === cleaned);
    if (!matched) matched = sitePages[0];
    sitePages.forEach((el) => {
      if (el === matched) {
        el.removeAttribute('hidden');
        const t = el.getAttribute('data-brick-page-title');
        if (t) document.title = t;
      } else {
        el.setAttribute('hidden', '');
      }
    });
    const blockId = parseBlockQuery(rawHash);
    if (blockId) {
      setTimeout(() => scrollToBlockOrTop(blockId), 40);
    } else {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  };
  document.addEventListener('click', (e) => {
    const a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    if (!a) return;
    const href = (a.getAttribute('href') || '').trim();
    if (href === 'page://__back__') { e.preventDefault(); window.history.back(); return; }
    if (href.startsWith('page://')) {
      e.preventDefault();
      const rest = href.slice(7).trim();
      const hashIdx = rest.indexOf('#');
      const pid = (hashIdx >= 0 ? rest.slice(0, hashIdx) : rest).trim();
      const targetBlockId = hashIdx >= 0 ? rest.slice(hashIdx + 1).trim().replace(/^#+/, '') : '';
      const dest = sitePages.find((el) => el.getAttribute('data-brick-page-id') === pid);
      if (dest) {
        const slug = dest.getAttribute('data-brick-page-slug') || '/';
        const baseHash = slug === '/' ? '#/' : '#' + slug;
        const nextHash = targetBlockId ? baseHash + '?block=' + encodeURIComponent(targetBlockId) : baseHash;
        if (window.location.hash !== nextHash) {
          window.location.hash = nextHash;
        } else {
          scrollToBlockOrTop(targetBlockId);
        }
      } else if (targetBlockId) {
        scrollToBlockOrTop(targetBlockId);
      }
      return;
    }
    if (href.startsWith('#') && href.length > 1 && !href.startsWith('#/')) {
      if (scrollToBlockOrTop(href.slice(1))) {
        e.preventDefault();
      }
    }
  });
  if (sitePages.length > 1) {
    window.addEventListener('hashchange', () => showPageBySlug(window.location.hash || '/'));
    showPageBySlug(window.location.hash || '/');
  }
</script>
</body>
</html>`;
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

async function fetchArtAssetsAsDataUrls(): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (typeof fetch !== 'function' || typeof FileReader === 'undefined') return out;
  const entries = Object.entries(EXPORT_ART_MAP);
  const uniqueUrls = Array.from(new Set(entries.map(([, url]) => url)));
  const urlToDataUrl = new Map<string, string>();

  await Promise.all(
    uniqueUrls.map(async (url) => {
      try {
        const res = await fetch(url);
        if (!res.ok) return;
        const blob = await res.blob();
        const dataUrl = await new Promise<string>((resolve) => {
          const reader = new FileReader();
          reader.addEventListener('load', () => resolve(typeof reader.result === 'string' ? reader.result : ''));
          reader.addEventListener('error', () => resolve(''));
          reader.readAsDataURL(blob);
        });
        if (dataUrl) urlToDataUrl.set(url, dataUrl);
      } catch {
        // Fallback SVG will be used
      }
    }),
  );

  for (const [token, url] of entries) {
    const dataUrl = urlToDataUrl.get(url);
    if (dataUrl) {
      out.set(token, dataUrl);
      out.set(url, dataUrl);
    }
  }
  return out;
}

export async function downloadStandaloneHtml(
  docOrSite: PageDocument | SiteDocument,
  customBricks: readonly CustomBrickSpec[] = [],
) {
  const site = toSiteInput(docOrSite);
  const homeDoc = getSiteHomePage(site).document;
  const safeName = (site.name || homeDoc.title || 'campaign').replace(/[\\/:*?"<>|\s]+/g, '-');

  // 1. Prefer unified server-side dist-runtime single-file assembly (100% pixel & sandbox parity)
  try {
    const res = await fetch('/api/export/standalone-html', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ site, document: homeDoc }),
    });
    if (res.ok) {
      const json = (await res.json()) as { html?: string };
      if (json?.html) {
        triggerDownload(new Blob([json.html], { type: 'text/html;charset=utf-8' }), `${safeName}.html`);
        return;
      }
    }
  } catch {
    // Fall back to client-side offline HTML builder
  }

  // 2. Offline fallback: inline campaign art as Base64 DataURLs (zero localhost references)
  const inlinedArt = await fetchArtAssetsAsDataUrls();
  const html = buildStandaloneHtmlString(site, customBricks, inlinedArt);
  triggerDownload(new Blob([html], { type: 'text/html;charset=utf-8' }), `${safeName}.html`);
}

/**
 * Exports a real, runnable React 19 + TypeScript + Vite 6 + Tailwind CSS v4 + Base UI project ZIP.
 * Prefers server-side source assembly (includes real `src/ui/*` Shadcn primitives, `public/assets/*`,
 * and custom brick sources), with a complete client-side React/Vite fallback.
 */
export async function downloadViteProjectZip(
  docOrSite: PageDocument | SiteDocument,
  customBricks: readonly CustomBrickSpec[] = [],
) {
  const zip = new JSZip();
  const site = toSiteInput(docOrSite);
  const doc = getSiteHomePage(site).document;
  const safeName = (site.name || doc.title || 'brick-campaign').replace(/[\\/:*?"<>|\s]+/g, '-');

  let populatedFromServer = false;
  try {
    const res = await fetch('/api/export/vite-zip', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ site, document: doc }),
    });
    if (res.ok) {
      const json = (await res.json()) as {
        files?: Array<{ path: string; contentText?: string; contentBase64?: string }>;
      };
      if (Array.isArray(json?.files) && json.files.length > 0) {
        for (const f of json.files) {
          if (f.contentBase64 !== undefined) {
            zip.file(f.path, f.contentBase64, { base64: true });
          } else if (f.contentText !== undefined) {
            zip.file(f.path, f.contentText);
          }
        }
        populatedFromServer = true;
      }
    }
  } catch {
    // Fall back to client-side React + Vite source assembly
  }

  if (!populatedFromServer) {
    const vars = themeToCssVariables(site.sharedTheme);
    const cssVarsDecl = Object.entries(vars)
      .map(([k, v]) => `  ${k}: ${v};`)
      .join('\n');

    zip.file(
      'package.json',
      JSON.stringify(
        {
          name: 'brick-exported-campaign',
          private: true,
          version: '0.1.0',
          type: 'module',
          scripts: { dev: 'vite', build: 'tsc --noEmit && vite build', preview: 'vite preview' },
          dependencies: {
            '@base-ui/react': '^1.9.0',
            'class-variance-authority': '^0.7.1',
            clsx: '^2.1.1',
            'lucide-react': '^0.487.0',
            react: '^19.1.0',
            'react-dom': '^19.1.0',
            'tailwind-merge': '^3.7.1',
          },
          devDependencies: {
            '@tailwindcss/vite': '^4.1.4',
            '@types/react': '^19.1.0',
            '@types/react-dom': '^19.1.0',
            '@vitejs/plugin-react': '^4.4.0',
            tailwindcss: '^4.1.4',
            typescript: '^5.8.2',
            vite: '^6.2.5',
          },
        },
        null,
        2,
      ),
    );
    zip.file(
      'tsconfig.json',
      JSON.stringify(
        {
          compilerOptions: {
            target: 'ES2022',
            lib: ['ES2022', 'DOM', 'DOM.Iterable'],
            module: 'ESNext',
            moduleResolution: 'Bundler',
            jsx: 'react-jsx',
            strict: true,
            noEmit: true,
            resolveJsonModule: true,
            skipLibCheck: true,
          },
          include: ['src'],
        },
        null,
        2,
      ),
    );
    zip.file(
      'vite.config.ts',
      `import tailwindcss from '@tailwindcss/vite';\nimport react from '@vitejs/plugin-react';\nimport { defineConfig } from 'vite';\nexport default defineConfig({ plugins: [react(), tailwindcss()] });\n`,
    );
    zip.file(
      'index.html',
      `<!doctype html>\n<html lang="zh-CN"><head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width,initial-scale=1.0"/><title>${esc(site.name || doc.title)}</title></head><body><div id="root"></div><script type="module" src="/src/main.tsx"></script></body></html>\n`,
    );
    zip.file(
      'src/index.css',
      `@import "tailwindcss";\n:root {\n${cssVarsDecl}\n}\nbody { margin: 0; background: var(--brick-surface); color: var(--brick-text); font-family: var(--brick-font-body); }\n`,
    );
    zip.file('src/site.schema.json', JSON.stringify(site, null, 2));
    zip.file('src/page.schema.json', JSON.stringify(doc, null, 2));
    zip.file(
      'src/main.tsx',
      `import React from 'react';\nimport { createRoot } from 'react-dom/client';\nimport App from './App';\nimport './index.css';\ncreateRoot(document.getElementById('root')!).render(<React.StrictMode><App /></React.StrictMode>);\n`,
    );
    zip.file(
      'src/App.tsx',
      `import React, { useEffect, useState } from 'react';\nimport siteData from './site.schema.json';\nexport default function App() {\n  const [hash, setHash] = useState(() => (typeof window !== 'undefined' ? window.location.hash : ''));\n  useEffect(() => {\n    const onHash = () => setHash(window.location.hash);\n    window.addEventListener('hashchange', onHash);\n    return () => window.removeEventListener('hashchange', onHash);\n  }, []);\n  const pages = siteData.pages as any[];\n  const slug = hash.replace(/^#/, '') || '/';\n  const page = pages.find((p) => p.slug === slug || p.id === slug) ?? pages[0];\n  return (\n    <main className="mx-auto max-w-6xl space-y-8 px-5 py-12">\n      {(page.document.blocks as any[]).map((b) => (\n        <section key={b.id} className="rounded-2xl border p-6" style={{ borderColor: 'var(--brick-border)', backgroundColor: 'var(--brick-surface-elevated)' }}>\n          <h2 className="text-xl font-bold">{b.props?.headline || b.props?.title || b.type}</h2>\n          {b.props?.subheadline || b.props?.subtitle ? <p className="mt-2 text-sm" style={{ color: 'var(--brick-text-muted)' }}>{b.props.subheadline || b.props.subtitle}</p> : null}\n        </section>\n      ))}\n    </main>\n  );\n}\n`,
    );
    if (customBricks.length > 0) {
      zip.file('src/custom-bricks.json', JSON.stringify(customBricks, null, 2));
    }
    zip.file(
      'README.md',
      `# ${site.name || doc.title}\n\n由 **Brickloom Studio** 导出的 React 19 + Vite 6 + Tailwind v4 + Base UI 工程。\n\n\`\`\`bash\npnpm install && pnpm dev\n\`\`\`\n`,
    );
  }

  const blob = await zip.generateAsync({ type: 'blob' });
  triggerDownload(blob, `${safeName}-vite-app.zip`);
}
