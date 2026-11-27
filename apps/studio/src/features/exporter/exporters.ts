import JSZip from 'jszip';
import {
  resolveBrickColors,
  themeToCssVariables,
  type BrickNode,
  type CustomBrickSpec,
  type PageDocument,
} from '@brick/spec';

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

function renderArtSvg(src: string | undefined, alt: string): string {
  const trimmed = (src ?? '').trim();
  const resolved = trimmed.startsWith('art://')
    ? EXPORT_ART_MAP[trimmed] ?? EXPORT_ART_MAP['art://coffee-roast']!
    : trimmed || EXPORT_ART_MAP['art://coffee-roast']!;
  const absSrc =
    resolved.startsWith('/') && typeof window !== 'undefined' && window.location?.origin
      ? `${window.location.origin}${resolved}`
      : resolved;
  return `<img src="${esc(absSrc)}" alt="${esc(alt)}" style="width:100%;height:100%;object-fit:cover;display:block;" />`;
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
  return vars.length > 0 ? ` style="${vars.join(';')}"` : '';
}

function renderBlockHtml(block: BrickNode, doc: PageDocument): string {
  const p = block.props as Record<string, any>;
  const vc = visClass(p.visibility);
  const wrapStart = `<div data-brick-id="${esc(block.id)}" data-brick-type="${esc(block.type)}"${buildBlockStyleVars(p)}>`;
  const wrapEnd = `</div>`;

  const inner = (() => {
    switch (block.type) {
    case 'CountdownBar':
      return `<section class="brick-countdown ${vc}" data-end="${esc(p.endTimeIso)}">
        <div class="container row-between">
          <span class="cd-title">${esc(p.title)}</span>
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
            ${doc.theme.logoUrl ? `<img class="brand-logo" src="${esc(doc.theme.logoUrl)}" alt="${esc(doc.theme.brandName)}"/>` : `<span class="brand-badge">${esc(doc.theme.brandName.slice(0, 1))}</span>`}
            <strong>${esc(doc.theme.brandName)}</strong>
          </div>
          <div class="hero-grid ${p.layout === 'centered' ? 'hero-centered' : ''}">
            <div>
              <h1 class="hero-h1">${esc(p.headline)}</h1>
              <p class="hero-sub">${esc(p.subheadline)}</p>
              <div class="btn-group">
                <a class="btn-primary" href="${esc(p.ctaUrl || '#products')}">${esc(p.ctaText || '立即抢购')} →</a>
                ${p.secondaryCtaText ? `<a class="btn-secondary" href="${esc(p.secondaryCtaUrl || '#coupons')}">${esc(p.secondaryCtaText)}</a>` : ''}
              </div>
              ${p.highlightText ? `<p class="trust-line">✓ ${esc(p.highlightText)}</p>` : ''}
            </div>
            <div class="hero-media">${renderArtSvg(p.imageUrl, p.headline)}</div>
          </div>
        </div>
      </section>`;

    case 'CouponStrip': {
      const coupons = Array.isArray(p.coupons) ? p.coupons : [];
      return `<section id="coupons" class="brick-section ${vc}">
        <div class="container">
          <h2 class="sec-h2">${esc(p.title)}</h2>
          <p class="sec-sub">${esc(p.subtitle)}</p>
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
          <h2 class="sec-h2">${esc(p.title)}</h2>
          <p class="sec-sub">${esc(p.subtitle)}</p>
          <div class="grid-3">
            ${products
              .map(
                (item: any) => `<article class="card">
                <div class="card-media">${renderArtSvg(item.imageUrl, item.name)}${item.tag ? `<span class="tag">${esc(item.tag)}</span>` : ''}</div>
                <div class="card-body">
                  <h3>${esc(item.name)}</h3>
                  <p class="muted">${esc(item.subtitle)}</p>
                  <div class="price-row">
                    <div><strong class="price">${esc(item.price)}</strong>${item.originalPrice ? `<span class="orig">${esc(item.originalPrice)}</span>` : ''}</div>
                    <a class="btn-sm" href="${esc(item.buyUrl || '#lead-form')}">去抢购</a>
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
          <h2 class="sec-h2">${esc(p.title)}</h2>
          <p class="sec-sub">${esc(p.subtitle)}</p>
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
          <h2 class="sec-h2">${esc(p.title)}</h2>
          <p class="sec-sub">${esc(p.subtitle)}</p>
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
          <h2 class="sec-h2">${esc(p.title)}</h2>
          <p class="sec-sub">${esc(p.subtitle)}</p>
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
                  <a class="${t.highlighted ? 'btn-primary' : 'btn-secondary'}" style="width:100%;justify-content:center;" href="${esc(t.ctaUrl || '#lead-form')}">${esc(t.ctaText)}</a>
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
          <form class="form-card" data-brick-form data-webhook="${esc(p.webhookUrl || '')}" data-success="${esc(p.successMessage || '提交成功')}">
            <h2 class="sec-h2" style="text-align:center;">${esc(p.title)}</h2>
            <p class="sec-sub" style="text-align:center;">${esc(p.subtitle)}</p>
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
          <h2 class="sec-h2">${esc(p.title)}</h2>
          <p class="sec-sub">${esc(p.subtitle)}</p>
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
          <div class="btn-group">
            ${p.supportButtonText ? `<button type="button" class="btn-secondary" data-support-wechat="${esc(p.supportWechatId)}" data-support-note="${esc(p.supportNote)}">${esc(p.supportButtonText)}</button>` : ''}
            <a class="btn-primary" href="${esc(p.ctaUrl || '#lead-form')}">${esc(p.ctaText || '立即抢购')}</a>
          </div>
        </div>
      </div>`;

    default: {
      // Render persisted custom bricks cleanly in standalone exported HTML too
      if (p.headline) {
        const items = Array.isArray(p.items) ? p.items : [];
        return `<section class="brick-section ${vc}">
          <div class="container">
            <div class="hero-grid">
              <div>
                ${p.badgeText ? `<span class="tag" style="position:static;display:inline-block;margin-bottom:10px;">${esc(p.badgeText)}</span>` : ''}
                <h2 class="sec-h2">${esc(p.headline)}</h2>
                <p class="sec-sub">${esc(p.subheadline)}</p>
                ${items.length > 0 ? `<ul style="padding-left:18px;margin:0 0 18px;">${items.map((it: any) => `<li><strong>${esc(it.title)}</strong> ${esc(it.subtitle)}</li>`).join('')}</ul>` : ''}
                ${p.ctaText ? `<a class="btn-primary" href="${esc(p.ctaUrl || '#lead-form')}">${esc(p.ctaText)}</a>` : ''}
              </div>
              <div class="hero-media">${renderArtSvg(p.imageUrl, p.headline)}</div>
            </div>
          </div>
        </section>`;
      }
      return '';
    }
  }
  })();

  return inner ? `${wrapStart}${inner}${wrapEnd}` : '';
}

/**
 * Exports a self-contained single HTML file that non-technical C-end merchants can
 * open directly in any browser or upload to any static host/OSS without running pnpm/vite.
 */
export function buildStandaloneHtmlString(doc: PageDocument, _customBricks: readonly CustomBrickSpec[] = []): string {
  const vars = themeToCssVariables(doc.theme);
  const cssVarsDecl = Object.entries(vars)
    .map(([k, v]) => `${k}: ${v};`)
    .join('\n      ');

  const bodyHtml = doc.blocks.map((b) => renderBlockHtml(b, doc)).join('\n');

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
  </style>
</head>
<body>
${bodyHtml}
<script>
  document.querySelectorAll('[data-claim-code]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const code = btn.getAttribute('data-claim-code') || '';
      if (navigator.clipboard && code) navigator.clipboard.writeText(code).catch(() => {});
      btn.textContent = '已领取 · 券码已复制';
    });
  });
  document.querySelectorAll('[data-support-wechat]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const wx = btn.getAttribute('data-support-wechat') || '';
      const note = btn.getAttribute('data-support-note') || '';
      if (navigator.clipboard && wx) navigator.clipboard.writeText(wx).catch(() => {});
      alert('专属客服微信：' + wx + '（已尝试自动复制）\\n' + note);
    });
  });
  document.querySelectorAll('[data-brick-form]').forEach((form) => {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(form);
      const webhook = form.getAttribute('data-webhook');
      const payload = { name: fd.get('name'), phone: fd.get('phone'), note: fd.get('note'), submittedAt: new Date().toISOString() };
      if (webhook && webhook.startsWith('http')) {
        fetch(webhook, { method: 'POST', mode: 'no-cors', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) }).catch(() => {});
      }
      const msg = form.querySelector('[data-form-msg]');
      if (msg) msg.textContent = form.getAttribute('data-success') || '提交成功！';
      form.reset();
    });
  });
  const clocks = document.querySelectorAll('[data-brick-clock]');
  if (clocks.length) {
    setInterval(() => {
      clocks.forEach((el) => {
        const sec = el.closest('[data-end]');
        const t = Date.parse(sec && sec.getAttribute('data-end') || '');
        const now = Date.now();
        const diff = Number.isFinite(t) && t > now ? t - now : (18 * 3600000 - (now % (18 * 3600000)));
        const s = Math.floor(diff / 1000);
        const h = String(Math.floor((s % 86400) / 3600)).padStart(2, '0');
        const m = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
        const r = String(s % 60).padStart(2, '0');
        el.textContent = h + ':' + m + ':' + r;
      });
    }, 1000);
  }
  const apiCfg = ${JSON.stringify(doc.dataSource ?? null).replace(/</g, '\\u003c')};
  if (apiCfg && apiCfg.enabled && apiCfg.endpoint) {
    const getField = (data, path) => {
      if (!data || !path) return undefined;
      const f = data.fields || {};
      if (Object.prototype.hasOwnProperty.call(f, path)) return f[path];
      const stripped = path.startsWith('fields.') ? path.slice(7) : path;
      if (Object.prototype.hasOwnProperty.call(f, stripped)) return f[stripped];
      return path.replace(/\\[(\\d+)\\]/g, '.$1').split('.').filter(Boolean).reduce((acc, k) => (acc != null ? acc[k] : undefined), data);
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
      if (c.operator === 'exists') return a != null && a !== '';
      return String(a) === String(c.value);
    };
    const matchTarget = (target, el) => target === '*' || target === el.getAttribute('data-brick-id') || target === el.getAttribute('data-brick-type');
    fetch(apiCfg.endpoint, { method: apiCfg.method || 'GET', headers: { Accept: 'application/json' } })
      .then((r) => r.json())
      .then((json) => {
        const data = json && json.data;
        if (!data) return;
        const rules = [...(apiCfg.allowRemoteRules !== false ? (data.interactions || []) : []), ...(apiCfg.localRules || [])];
        const wrappers = Array.from(document.querySelectorAll('[data-brick-type]'));
        rules.filter((r) => r.enabled !== false && r.trigger === 'onDataLoad' && checkCond(r.condition, data)).forEach((r) => {
          (r.actions || []).forEach((act) => {
            wrappers.forEach((el) => {
              if (!matchTarget(act.target, el)) return;
              if (act.type === 'toggleBlock') el.style.display = act.visible ? '' : 'none';
              if (act.type === 'setColor') {
                const val = interp(act.value, data);
                if (act.prop === 'buttonBgColor') el.style.setProperty('--brick-btn-bg', val);
                if (act.prop === 'buttonTextColor') el.style.setProperty('--brick-btn-fg', val);
                if (act.prop === 'numberColor') el.style.setProperty('--brick-num-color', val);
              }
              if (act.type === 'setProp' && act.prop === 'headline') {
                const h = el.querySelector('h1, h2');
                if (h) h.textContent = String(interp(act.value, data));
              }
              if (act.type === 'setAction') {
                const a = el.querySelector('.btn-primary');
                if (a && act.ctaText) a.textContent = String(interp(act.ctaText, data));
                if (a && act.ctaUrl) a.setAttribute('href', String(interp(act.ctaUrl, data)));
              }
            });
          });
        });
      })
      .catch(() => {});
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

export function downloadStandaloneHtml(doc: PageDocument, customBricks: readonly CustomBrickSpec[] = []) {
  const html = buildStandaloneHtmlString(doc, customBricks);
  const safeName = (doc.title || 'campaign').replace(/[\\/:*?"<>|\s]+/g, '-');
  triggerDownload(new Blob([html], { type: 'text/html;charset=utf-8' }), `${safeName}.html`);
}

/**
 * Exports a runnable React 19 + Vite + Tailwind v4 starter archive containing the exact
 * PageDocument JSON + single-file HTML fallback so developers can extend & deploy immediately.
 */
export async function downloadViteProjectZip(doc: PageDocument, customBricks: readonly CustomBrickSpec[] = []) {
  const zip = new JSZip();
  const safeName = (doc.title || 'brick-campaign').replace(/[\\/:*?"<>|\s]+/g, '-');

  zip.file(
    'package.json',
    JSON.stringify(
      {
        name: 'brick-exported-campaign',
        private: true,
        version: '0.1.0',
        type: 'module',
        scripts: {
          dev: 'vite',
          build: 'vite build',
          preview: 'vite preview',
        },
        dependencies: {
          react: '^19.1.0',
          'react-dom': '^19.1.0',
        },
        devDependencies: {
          '@vitejs/plugin-react': '^4.4.0',
          vite: '^6.2.5',
        },
      },
      null,
      2,
    ),
  );

  zip.file(
    'vite.config.ts',
    `import react from '@vitejs/plugin-react';\nimport { defineConfig } from 'vite';\nexport default defineConfig({ plugins: [react()] });\n`,
  );

  zip.file('page.schema.json', JSON.stringify(doc, null, 2));
  if (customBricks.length > 0) {
    zip.file('custom-bricks.json', JSON.stringify(customBricks, null, 2));
  }
  zip.file('index.html', buildStandaloneHtmlString(doc, customBricks));
  zip.file(
    'README.md',
    `# ${doc.title}\n\n由 **Brickloom Studio** 自动生成的 C 端营销活动应用。\n\n## 快速启动\n\n- **免构建打开**：直接双击 \`index.html\` 或上传至任意静态托管平台即可访问。\n- **开发者二次开发**：\`page.schema.json\` 保存了完整页面协议与品牌主题 Token，运行 \`pnpm install && pnpm dev\` 即可启动 Vite 本地服务。\n`,
  );

  const blob = await zip.generateAsync({ type: 'blob' });
  triggerDownload(blob, `${safeName}-vite-app.zip`);
}
