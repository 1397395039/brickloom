export interface ExportedCodeBrickRef {
  name: string;
  label: string;
}

/**
 * Generates `src/App.tsx` for exported React 19 + Vite projects, supporting:
 * - Hash routing (`#/slug`) and Clean Path fallback
 * - Day 4 module-level cross-page routing (`page://<pageId>#<blockId>`)
 * - Same-page module smooth scroll (`#<blockId>`) & `page://__back__`
 */
export function generateExportedViteAppSource(): string {
  return `import React, { useEffect, useMemo, useState } from 'react';
import siteData from './site.schema.json';
import { BrandThemeProvider } from './theme';
import { BrickPageRenderer } from './components/BrickRenderer';

interface SitePageEntry {
  id: string;
  slug: string;
  title: string;
  isHome?: boolean;
  document: any;
}

function scrollToBrickTarget(blockId: string): boolean {
  const clean = blockId.trim().replace(/^#+/, '');
  if (!clean) return false;
  const escaped =
    typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
      ? CSS.escape(clean)
      : clean.replace(/["\\\\]/g, '\\\\$&');
  const el =
    (document.querySelector(\`[data-brick-id="\${escaped}"]\`) as HTMLElement | null) ??
    document.getElementById(clean);
  if (!el) return false;
  el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  return true;
}

function parseBlockFromHash(rawHash: string): string | null {
  const qIdx = rawHash.indexOf('?');
  if (qIdx < 0) return null;
  return new URLSearchParams(rawHash.slice(qIdx + 1)).get('block')?.trim() || null;
}

export function App() {
  const [hash, setHash] = useState(() => (typeof window !== 'undefined' ? window.location.hash : ''));

  useEffect(() => {
    const onHash = () => {
      const next = window.location.hash;
      setHash(next);
      if (!parseBlockFromHash(next)) {
        window.scrollTo({ top: 0, behavior: 'auto' });
      }
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const pages = siteData.pages as SitePageEntry[];
  const homePage =
    pages.find((p) => p.id === siteData.homePageId) ?? pages.find((p) => p.isHome) ?? pages[0]!;

  const activePage = useMemo(() => {
    const cleaned = hash.replace(/^#/, '').split('?')[0] ?? '';
    if (!cleaned || cleaned === '/') return homePage;
    const norm = cleaned.startsWith('/') ? cleaned : '/' + cleaned;
    return pages.find((p) => p.slug === norm || p.id === cleaned) ?? homePage;
  }, [hash, homePage, pages]);

  useEffect(() => {
    document.title = activePage.title || siteData.name || '品牌营销活动页';
  }, [activePage]);

  useEffect(() => {
    const targetBlock = parseBlockFromHash(hash);
    if (!targetBlock) return undefined;
    let timer = 0;
    const raf = window.requestAnimationFrame(() => {
      timer = window.setTimeout(() => {
        if (!scrollToBrickTarget(targetBlock)) {
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
      }, 60);
    });
    return () => {
      window.cancelAnimationFrame(raf);
      if (timer) window.clearTimeout(timer);
    };
  }, [activePage.id, hash]);

  const handleNavigate = (href: string) => {
    const trimmed = href.trim();
    if (trimmed === 'page://__back__') {
      window.history.back();
      return;
    }
    if (trimmed.startsWith('page://')) {
      const rest = trimmed.slice('page://'.length).trim();
      const hashIdx = rest.indexOf('#');
      const pageId = (hashIdx >= 0 ? rest.slice(0, hashIdx) : rest).trim();
      const targetBlockId = hashIdx >= 0 ? rest.slice(hashIdx + 1).trim().replace(/^#+/, '') : '';
      const target = pages.find((p) => p.id === pageId);
      if (!target) return;
      const baseHash = target.slug === '/' ? '#/' : '#' + target.slug;
      const nextHash = targetBlockId ? \`\${baseHash}?block=\${encodeURIComponent(targetBlockId)}\` : baseHash;
      if (window.location.hash !== nextHash) {
        window.location.hash = nextHash;
      } else if (targetBlockId) {
        scrollToBrickTarget(targetBlockId);
      } else {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
      return;
    }
    if (trimmed.startsWith('/')) {
      const target = pages.find((p) => p.slug === trimmed);
      if (target) {
        window.location.hash = target.slug === '/' ? '#/' : '#' + target.slug;
      }
    }
  };

  return (
    <BrandThemeProvider>
      <BrickPageRenderer
        doc={activePage.document}
        pages={pages}
        activePageId={activePage.id}
        onNavigate={handleNavigate}
      />
    </BrandThemeProvider>
  );
}

export default App;
`;
}

/**
 * Generates `src/components/BrickRenderer.tsx` for exported React 19 + Vite projects:
 * - Emits `data-brick-id={block.id}` on every block wrapper so module-level routing & smooth scroll work identically
 * - Includes responsive H5 collapsible mobile drawer inside SiteNavbar
 * - Wires exported code custom bricks (`src/custom-bricks/<Name>/index.tsx`) automatically
 */
export function generateExportedReactRendererSource(
  exportedCodeBricks: readonly ExportedCodeBrickRef[] = [],
): string {
  const safeCodeBricks = exportedCodeBricks.filter((b) => /^[A-Z][a-zA-Z0-9]*$/.test(b.name));
  const customImports = safeCodeBricks
    .map((b) => `import * as CustomBrickMod_${b.name} from '../custom-bricks/${b.name}';`)
    .join('\n');
  const customRegistryEntries = safeCodeBricks
    .map(
      (b) =>
        `  ${JSON.stringify(b.name)}: (CustomBrickMod_${b.name} as any).${b.name} ?? (CustomBrickMod_${b.name} as any).default,`,
    )
    .join('\n');

  return `import React, { useEffect, useState } from 'react';
import { Check, CheckCircle2, Copy, Menu, MessageCircle, X } from 'lucide-react';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
  Button,
  Card,
  CardContent,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Field,
  FieldControl,
  FieldError,
  FieldLabel,
  Form,
  Textarea,
} from '../ui';
${customImports}

const CUSTOM_CODE_BRICKS: Record<string, React.ComponentType<any> | undefined> = {
${customRegistryEntries}
};

interface BrickNode {
  id: string;
  type: string;
  props: Record<string, any>;
}

interface PageDoc {
  title: string;
  theme: Record<string, any>;
  blocks: BrickNode[];
  zones?: Record<string, BrickNode[]>;
}

function visClass(v?: string): string {
  if (v === 'h5-only') return 'block md:hidden';
  if (v === 'pc-only') return 'hidden md:block';
  return 'block';
}

const SiteNavbarBlock: React.FC<{ p: Record<string, any>; doc: PageDoc }> = ({ p, doc }) => {
  const [mobileOpen, setMobileOpen] = useState(false);
  const links: Array<{ label: string; linkUrl: string }> = Array.isArray(p.links) ? p.links : [];
  return (
    <header
      className={\`\${visClass(p.visibility)} \${p.sticky ? 'sticky top-0 z-40' : ''} border-b px-5 py-3 backdrop-blur-md\`}
      style={{ backgroundColor: 'var(--brick-surface)', borderColor: 'var(--brick-border)' }}
    >
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4">
        <a href="#/" className="text-base font-bold tracking-tight">
          {p.brandText || doc.theme?.brandName || doc.title}
        </a>
        <nav className="hidden items-center gap-5 text-sm font-medium md:flex">
          {links.map((lk, idx) => (
            <a key={\`\${lk.label}-\${idx}\`} href={lk.linkUrl || '#/'} className="hover:opacity-80">
              {lk.label}
            </a>
          ))}
        </nav>
        <div className="flex items-center gap-2">
          {p.ctaText && (
            <a
              href={p.ctaUrl || '#lead-form'}
              className="rounded-lg px-4 py-1.5 text-xs font-semibold"
              style={{
                backgroundColor: p.buttonBgColor || 'var(--brick-primary)',
                color: p.buttonTextColor || 'var(--brick-on-primary)',
              }}
            >
              {p.ctaText}
            </a>
          )}
          {links.length > 0 && (
            <button
              type="button"
              aria-label="切换导航菜单"
              aria-expanded={mobileOpen}
              onClick={() => setMobileOpen((v) => !v)}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border md:hidden"
              style={{ borderColor: 'var(--brick-border)' }}
            >
              {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
          )}
        </div>
      </div>
      {mobileOpen && links.length > 0 && (
        <nav
          className="mx-auto mt-3 flex max-w-6xl flex-col gap-1 border-t pt-3 md:hidden"
          style={{ borderColor: 'var(--brick-border)' }}
        >
          {links.map((lk, idx) => (
            <a
              key={\`m-\${lk.label}-\${idx}\`}
              href={lk.linkUrl || '#/'}
              onClick={() => setMobileOpen(false)}
              className="rounded-lg px-2 py-2 text-sm font-medium hover:opacity-80"
            >
              {lk.label}
            </a>
          ))}
        </nav>
      )}
    </header>
  );
};

const CountdownBlock: React.FC<{ p: Record<string, any> }> = ({ p }) => {
  const [clock, setClock] = useState('17:59:59');
  useEffect(() => {
    const update = () => {
      const end = Date.parse(String(p.endTimeIso || ''));
      const now = Date.now();
      const diff = Number.isFinite(end) && end > now ? end - now : 0;
      if (diff <= 0 && Number.isFinite(end) && p.expiredBehavior === 'message') {
        setClock('00:00:00');
        return;
      }
      const ms = diff > 0 ? diff : 18 * 3600000 - (now % (18 * 3600000));
      const s = Math.floor(ms / 1000);
      const h = String(Math.floor((s % 86400) / 3600)).padStart(2, '0');
      const m = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
      const r = String(s % 60).padStart(2, '0');
      setClock(\`\${h}:\${m}:\${r}\`);
    };
    update();
    const t = window.setInterval(update, 1000);
    return () => window.clearInterval(t);
  }, [p.endTimeIso, p.expiredBehavior]);

  return (
    <section
      className={\`\${visClass(p.visibility)} py-3 text-sm font-semibold\`}
      style={{ backgroundColor: 'var(--brick-primary)', color: 'var(--brick-on-primary)' }}
    >
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-5 sm:px-8">
        <span>{p.title}</span>
        <div className="flex items-center gap-2.5">
          <span className="rounded-md bg-white/15 px-2.5 py-1 font-mono tabular-nums">{clock}</span>
          {p.ctaText && (
            <a
              href={p.ctaUrl || '#products'}
              className="rounded-full px-3 py-1 text-xs font-bold"
              style={{
                backgroundColor: p.buttonBgColor || 'var(--brick-on-primary)',
                color: p.buttonTextColor || 'var(--brick-primary)',
              }}
            >
              {p.ctaText} →
            </a>
          )}
        </div>
      </div>
    </section>
  );
};

const LeadFormBlock: React.FC<{ p: Record<string, any> }> = ({ p }) => {
  const [open, setOpen] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const onSubmit = async (values: Record<string, any>) => {
    const name = String(values.name || '').trim();
    const phone = String(values.phone || '').trim();
    if (!name || !/^1[3-9]\\d{9}$/.test(phone)) {
      setErrors({
        ...(name ? {} : { name: '请填写您的称呼' }),
        ...(/^1[3-9]\\d{9}$/.test(phone) ? {} : { phone: '请输入有效的 11 位手机号' }),
      });
      return;
    }
    setErrors({});
    setOpen(true);
  };

  return (
    <section
      id="lead-form"
      className={\`\${visClass(p.visibility)} py-14 sm:py-20\`}
      style={{ backgroundColor: 'var(--brick-surface-elevated)', borderBottom: '1px solid var(--brick-border)' }}
    >
      <div className="mx-auto max-w-3xl px-5 sm:px-8">
        <Card>
          <CardContent className="p-6 sm:p-8">
            <h2 className="text-2xl font-bold tracking-tight">{p.title}</h2>
            {p.subtitle && (
              <p className="mt-2 text-sm" style={{ color: 'var(--brick-text-muted)' }}>
                {p.subtitle}
              </p>
            )}
            <Form errors={errors} onFormSubmit={onSubmit} className="mt-6 space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field name="name">
                  <FieldLabel>您的称呼</FieldLabel>
                  <FieldControl required placeholder="林先生 / 陈女士" />
                  <FieldError />
                </Field>
                <Field name="phone">
                  <FieldLabel>手机号码</FieldLabel>
                  <FieldControl type="tel" required pattern="^1[3-9]\\d{9}$" maxLength={11} placeholder="11 位手机号" />
                  <FieldError />
                </Field>
              </div>
              <Field name="note">
                <FieldLabel>需求备注（选填）</FieldLabel>
                <Textarea name="note" rows={3} placeholder={p.notePlaceholder} />
              </Field>
              <Button
                type="submit"
                size="lg"
                className="w-full"
                style={{
                  backgroundColor: p.buttonBgColor || 'var(--brick-primary)',
                  color: p.buttonTextColor || 'var(--brick-on-primary)',
                }}
              >
                {p.submitText || '立即提交'}
              </Button>
            </Form>
          </CardContent>
        </Card>
      </div>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent maxWidthClass="max-w-[380px]">
          <div className="flex flex-col items-center pt-2 text-center">
            <CheckCircle2 className="h-10 w-10" style={{ color: 'var(--brick-primary)' }} />
            <DialogHeader className="mt-3">
              <DialogTitle>提交成功</DialogTitle>
              <DialogDescription>{p.successMessage || '我们已收到您的预约信息。'}</DialogDescription>
            </DialogHeader>
          </div>
          <DialogFooter>
            <DialogClose render={<Button className="w-full" />}>我知道了</DialogClose>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
};

const FaqBlock: React.FC<{ p: Record<string, any> }> = ({ p }) => {
  const faqs: Array<{ question: string; answer: string }> = Array.isArray(p.faqs) ? p.faqs : [];
  return (
    <section id="faq" className={\`\${visClass(p.visibility)} py-14 sm:py-20\`}>
      <div className="mx-auto max-w-3xl px-5 sm:px-8">
        <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">{p.title}</h2>
        {p.subtitle && (
          <p className="mt-2 text-sm" style={{ color: 'var(--brick-text-muted)' }}>
            {p.subtitle}
          </p>
        )}
        <Accordion defaultValue={['0']} className="mt-6">
          {faqs.map((f, idx) => (
            <AccordionItem key={\`\${f.question}-\${idx}\`} value={String(idx)}>
              <AccordionTrigger>{f.question}</AccordionTrigger>
              <AccordionContent>{f.answer}</AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </div>
    </section>
  );
};

const StickyBarBlock: React.FC<{ p: Record<string, any> }> = ({ p }) => {
  const [open, setOpen] = useState(false);
  return (
    <div
      className={\`\${visClass(p.visibility)} sticky bottom-0 z-40 border-t px-4 py-3 backdrop-blur\`}
      style={{ backgroundColor: 'var(--brick-surface-elevated)', borderColor: 'var(--brick-border)' }}
    >
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
        <div>
          <strong className="text-xl font-extrabold" style={{ color: p.numberColor || 'var(--brick-primary)' }}>
            {p.priceText}
          </strong>
          {p.originalPriceText && (
            <span className="ml-2 text-xs line-through" style={{ color: 'var(--brick-text-muted)' }}>
              {p.originalPriceText}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          {p.supportButtonText && (
            <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
              <MessageCircle className="h-4 w-4" />
              <span>{p.supportButtonText}</span>
            </Button>
          )}
          <a
            href={p.ctaUrl || '#lead-form'}
            className="inline-flex h-10 items-center rounded-lg px-5 text-sm font-semibold"
            style={{
              backgroundColor: p.buttonBgColor || 'var(--brick-primary)',
              color: p.buttonTextColor || 'var(--brick-on-primary)',
            }}
          >
            {p.ctaText || '立即抢购'}
          </a>
        </div>
      </div>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent maxWidthClass="max-w-[360px]">
          <DialogHeader>
            <DialogTitle>专属客服微信</DialogTitle>
            <DialogDescription>{p.supportNote || '添加客服获取专属优惠'}</DialogDescription>
          </DialogHeader>
          <div className="mt-4 flex items-center justify-between rounded-lg border px-3 py-2 text-sm font-mono">
            <span>{p.supportWechatId}</span>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => navigator.clipboard?.writeText(String(p.supportWechatId || ''))}
            >
              <Copy className="h-3.5 w-3.5" />
            </Button>
          </div>
          <DialogFooter>
            <DialogClose render={<Button className="w-full" />}>关闭</DialogClose>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

const CouponStripBlock: React.FC<{ p: Record<string, any> }> = ({ p }) => {
  const [claimed, setClaimed] = useState<Record<string, boolean>>({});
  const coupons: any[] = Array.isArray(p.coupons) ? p.coupons : [];
  return (
    <section id="coupons" className={\`\${visClass(p.visibility)} py-14\`}>
      <div className="mx-auto max-w-6xl px-5 sm:px-8">
        <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">{p.title}</h2>
        <p className="mt-2 text-sm" style={{ color: 'var(--brick-text-muted)' }}>{p.subtitle}</p>
        <div className="mt-7 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {coupons.map((c, idx) => (
            <Card key={\`\${c.code}-\${idx}\`} className="flex overflow-hidden">
              <div
                className="flex w-28 shrink-0 flex-col items-center justify-center border-r border-dashed p-3 text-center"
                style={{ backgroundColor: 'var(--brick-primary-tint)', borderColor: 'var(--brick-border)' }}
              >
                <div className="text-xl font-extrabold" style={{ color: p.numberColor || 'var(--brick-primary)' }}>
                  {c.discount}
                </div>
                <div className="mt-1 text-[11px]" style={{ color: 'var(--brick-text-muted)' }}>{c.condition}</div>
              </div>
              <div className="flex flex-1 flex-col justify-between gap-2 p-4">
                <div>
                  <div className="font-semibold">{c.title}</div>
                  <div className="text-xs" style={{ color: 'var(--brick-text-muted)' }}>券码：{c.code}</div>
                </div>
                <Button
                  size="sm"
                  onClick={() => {
                    navigator.clipboard?.writeText(String(c.code || '')).catch(() => {});
                    setClaimed((prev) => ({ ...prev, [c.code]: true }));
                  }}
                >
                  {claimed[c.code] ? <><Check className="h-3.5 w-3.5" /> 已领取</> : '立即领取'}
                </Button>
              </div>
            </Card>
          ))}
        </div>
      </div>
    </section>
  );
};

function renderBlockInner(block: BrickNode, doc: PageDoc): React.ReactNode {
  const p = block.props ?? {};
  switch (block.type) {
    case 'SiteNavbar':
      return <SiteNavbarBlock p={p} doc={doc} />;
    case 'CountdownBar':
      return <CountdownBlock p={p} />;
    case 'HeroPromo':
      return (
        <section id="hero" className={\`\${visClass(p.visibility)} py-14 sm:py-20\`}>
          <div className="mx-auto grid max-w-6xl grid-cols-1 items-center gap-10 px-5 sm:px-8 lg:grid-cols-12">
            <div className="lg:col-span-6">
              <h1 className="text-3xl font-extrabold tracking-tight sm:text-5xl">{p.headline}</h1>
              <p className="mt-4 text-base leading-relaxed" style={{ color: 'var(--brick-text-muted)' }}>
                {p.subheadline}
              </p>
              <div className="mt-7 flex flex-wrap gap-3">
                <a
                  href={p.ctaUrl || '#products'}
                  className="inline-flex h-11 items-center rounded-lg px-6 text-sm font-semibold"
                  style={{
                    backgroundColor: p.buttonBgColor || 'var(--brick-primary)',
                    color: p.buttonTextColor || 'var(--brick-on-primary)',
                  }}
                >
                  {p.ctaText || '立即抢购'}
                </a>
                {p.secondaryCtaText && (
                  <a
                    href={p.secondaryCtaUrl || '#coupons'}
                    className="inline-flex h-11 items-center rounded-lg border px-5 text-sm font-semibold"
                    style={{ borderColor: 'var(--brick-border)' }}
                  >
                    {p.secondaryCtaText}
                  </a>
                )}
              </div>
            </div>
            <div className="overflow-hidden rounded-2xl border lg:col-span-6" style={{ borderColor: 'var(--brick-border)' }}>
              <img src={p.imageUrl} alt={p.headline} className="aspect-[4/3] w-full object-cover" />
            </div>
          </div>
        </section>
      );
    case 'CouponStrip':
      return <CouponStripBlock p={p} />;
    case 'ProductShowcase': {
      const products: any[] = Array.isArray(p.products) ? p.products : [];
      return (
        <section id="products" className={\`\${visClass(p.visibility)} py-14\`}>
          <div className="mx-auto max-w-6xl px-5 sm:px-8">
            <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">{p.title}</h2>
            <p className="mt-2 text-sm" style={{ color: 'var(--brick-text-muted)' }}>{p.subtitle}</p>
            <div className="mt-7 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {products.map((item, idx) => (
                <Card key={\`\${item.name}-\${idx}\`} className="overflow-hidden">
                  <img src={item.imageUrl} alt={item.name} className="aspect-[4/3] w-full object-cover" />
                  <CardContent className="p-5">
                    <h3 className="text-base font-bold">{item.name}</h3>
                    <p className="mt-1 text-sm" style={{ color: 'var(--brick-text-muted)' }}>{item.subtitle}</p>
                    <div className="mt-4 flex items-center justify-between">
                      <div>
                        <strong className="text-xl font-extrabold" style={{ color: p.numberColor || 'var(--brick-primary)' }}>
                          {item.price}
                        </strong>
                        {item.originalPrice && (
                          <span className="ml-2 text-xs line-through" style={{ color: 'var(--brick-text-muted)' }}>
                            {item.originalPrice}
                          </span>
                        )}
                      </div>
                      <a
                        href={item.buyUrl || '#lead-form'}
                        className="rounded-lg px-3.5 py-2 text-xs font-semibold"
                        style={{
                          backgroundColor: p.buttonBgColor || 'var(--brick-primary)',
                          color: p.buttonTextColor || 'var(--brick-on-primary)',
                        }}
                      >
                        {item.buyButtonText || p.buyButtonText || '立即选购'}
                      </a>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          </div>
        </section>
      );
    }
    case 'FeatureBento': {
      const items: any[] = Array.isArray(p.items) ? p.items : [];
      return (
        <section id="features" className={\`\${visClass(p.visibility)} py-14\`}>
          <div className="mx-auto max-w-6xl px-5 sm:px-8">
            <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">{p.title}</h2>
            <p className="mt-2 text-sm" style={{ color: 'var(--brick-text-muted)' }}>{p.subtitle}</p>
            <div className="mt-7 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {items.map((it, idx) => (
                <Card key={\`\${it.title}-\${idx}\`}>
                  <CardContent className="p-6">
                    <div className="text-2xl font-extrabold" style={{ color: p.numberColor || 'var(--brick-primary)' }}>
                      {it.metric}
                    </div>
                    <h3 className="mt-2 text-base font-bold">{it.title}</h3>
                    <p className="mt-1 text-sm" style={{ color: 'var(--brick-text-muted)' }}>{it.description}</p>
                  </CardContent>
                </Card>
              ))}
            </div>
          </div>
        </section>
      );
    }
    case 'MarqueeReviews': {
      const reviews: any[] = Array.isArray(p.reviews) ? p.reviews : [];
      return (
        <section id="reviews" className={\`\${visClass(p.visibility)} py-14\`}>
          <div className="mx-auto max-w-6xl px-5 sm:px-8">
            <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">{p.title}</h2>
            <p className="mt-2 text-sm" style={{ color: 'var(--brick-text-muted)' }}>{p.subtitle}</p>
            <div className="mt-7 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {reviews.map((r, idx) => (
                <Card key={\`\${r.author}-\${idx}\`}>
                  <CardContent className="p-5">
                    <p className="text-sm leading-relaxed">“{r.content}”</p>
                    <div className="mt-3 text-xs font-semibold">
                      {r.author} <span style={{ color: 'var(--brick-text-muted)' }}>· {r.role}</span>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          </div>
        </section>
      );
    }
    case 'PricingTiers': {
      const tiers: any[] = Array.isArray(p.tiers) ? p.tiers : [];
      return (
        <section id="pricing" className={\`\${visClass(p.visibility)} py-14\`}>
          <div className="mx-auto max-w-6xl px-5 sm:px-8">
            <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">{p.title}</h2>
            <p className="mt-2 text-sm" style={{ color: 'var(--brick-text-muted)' }}>{p.subtitle}</p>
            <div className="mt-7 grid grid-cols-1 gap-5 lg:grid-cols-3">
              {tiers.map((t, idx) => (
                <Card key={\`\${t.name}-\${idx}\`}>
                  <CardContent className="flex h-full flex-col p-6">
                    <h3 className="text-lg font-bold">{t.name}</h3>
                    <p className="mt-1 text-sm" style={{ color: 'var(--brick-text-muted)' }}>{t.description}</p>
                    <div className="mt-4 text-3xl font-extrabold" style={{ color: p.numberColor || 'var(--brick-primary)' }}>
                      {t.price}
                    </div>
                    <ul className="my-5 flex-1 space-y-2 text-sm">
                      {String(t.featuresText || '')
                        .split(/[|｜、\\n]/)
                        .filter(Boolean)
                        .map((feat, fi) => (
                          <li key={\`\${fi}\`}>✓ {feat}</li>
                        ))}
                    </ul>
                    <a
                      href={t.ctaUrl || '#lead-form'}
                      className="inline-flex h-10 w-full items-center justify-center rounded-lg text-sm font-semibold"
                      style={{
                        backgroundColor: t.highlighted ? p.buttonBgColor || 'var(--brick-primary)' : 'transparent',
                        color: t.highlighted ? p.buttonTextColor || 'var(--brick-on-primary)' : 'var(--brick-text)',
                        border: '1px solid var(--brick-border)',
                      }}
                    >
                      {t.ctaText}
                    </a>
                  </CardContent>
                </Card>
              ))}
            </div>
          </div>
        </section>
      );
    }
    case 'LeadForm':
      return <LeadFormBlock p={p} />;
    case 'FaqAccordion':
      return <FaqBlock p={p} />;
    case 'StickyBottomCta':
      return <StickyBarBlock p={p} />;
    case 'SectionSplit': {
      const leftNodes: BrickNode[] = Array.isArray(p.leftSlot)
        ? p.leftSlot
        : doc.zones?.[\`\${block.id}:leftSlot\`] ?? [];
      const rightNodes: BrickNode[] = Array.isArray(p.rightSlot)
        ? p.rightSlot
        : doc.zones?.[\`\${block.id}:rightSlot\`] ?? [];
      const leftSpan = p.ratio === '60-40' ? 'lg:col-span-7' : p.ratio === '40-60' ? 'lg:col-span-5' : 'lg:col-span-6';
      const rightSpan = p.ratio === '60-40' ? 'lg:col-span-5' : p.ratio === '40-60' ? 'lg:col-span-7' : 'lg:col-span-6';
      return (
        <section className={\`\${visClass(p.visibility)} py-8\`}>
          <div
            className="mx-auto grid max-w-6xl grid-cols-1 px-5 sm:px-8 lg:grid-cols-12"
            style={{ gap: \`\${p.gapPx ?? 24}px\` }}
          >
            <div className={leftSpan}>
              {leftNodes.map((child, idx) => (
                <React.Fragment key={child.id || \`left-\${idx}\`}>{renderSingleBlock(child, doc)}</React.Fragment>
              ))}
            </div>
            <div className={rightSpan}>
              {rightNodes.map((child, idx) => (
                <React.Fragment key={child.id || \`right-\${idx}\`}>{renderSingleBlock(child, doc)}</React.Fragment>
              ))}
            </div>
          </div>
        </section>
      );
    }
    default: {
      const CustomComp = CUSTOM_CODE_BRICKS[block.type];
      if (CustomComp) {
        return <CustomComp {...p} />;
      }
      return p.headline ? (
        <section className={\`\${visClass(p.visibility)} py-12\`}>
          <div className="mx-auto max-w-6xl px-5 sm:px-8">
            <Card>
              <CardContent className="grid grid-cols-1 items-center gap-6 p-6 lg:grid-cols-2">
                <div>
                  <h2 className="text-2xl font-bold">{p.headline}</h2>
                  {p.subheadline && (
                    <p className="mt-2 text-sm" style={{ color: 'var(--brick-text-muted)' }}>{p.subheadline}</p>
                  )}
                  {p.ctaText && (
                    <a
                      href={p.ctaUrl || '#lead-form'}
                      className="mt-5 inline-flex h-10 items-center rounded-lg px-5 text-sm font-semibold"
                      style={{
                        backgroundColor: p.buttonBgColor || 'var(--brick-primary)',
                        color: p.buttonTextColor || 'var(--brick-on-primary)',
                      }}
                    >
                      {p.ctaText}
                    </a>
                  )}
                </div>
                {p.imageUrl && <img src={p.imageUrl} alt={p.headline} className="aspect-[4/3] w-full rounded-xl object-cover" />}
              </CardContent>
            </Card>
          </div>
        </section>
      ) : null;
    }
  }
}

function renderSingleBlock(block: BrickNode, doc: PageDoc): React.ReactNode {
  const inner = renderBlockInner(block, doc);
  if (!inner) return null;
  return (
    <div data-brick-id={block.id} data-brick-type={block.type}>
      {inner}
    </div>
  );
}

export const BrickPageRenderer: React.FC<{
  doc: PageDoc;
  pages?: Array<{ id: string; slug: string; title: string }>;
  activePageId?: string;
  onNavigate?: (href: string) => void;
}> = ({ doc, onNavigate }) => {
  const handleClick = (e: React.MouseEvent<HTMLElement>) => {
    const target = e.target instanceof Element ? e.target.closest('a[href]') : null;
    if (!target) return;
    const href = target.getAttribute('href') || '';
    if (href.startsWith('page://') || (href.startsWith('/') && onNavigate)) {
      e.preventDefault();
      onNavigate?.(href);
    } else if (href.startsWith('#') && href.length > 1 && !href.startsWith('#/')) {
      const anchorId = href.slice(1).trim();
      const escaped =
        typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
          ? CSS.escape(anchorId)
          : anchorId.replace(/["\\\\]/g, '\\\\$&');
      const el =
        (document.querySelector(\`[data-brick-id="\${escaped}"]\`) as HTMLElement | null) ??
        document.getElementById(anchorId);
      if (el) {
        e.preventDefault();
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }
  };

  return (
    <main className="min-h-screen w-full" onClick={handleClick}>
      {(doc.blocks ?? []).map((block) => (
        <React.Fragment key={block.id}>{renderSingleBlock(block, doc)}</React.Fragment>
      ))}
    </main>
  );
};
`;
}
