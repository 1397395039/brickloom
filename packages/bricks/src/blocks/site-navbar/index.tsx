import React, { useState } from 'react';
import { Menu, X } from 'lucide-react';
import {
  buildPageLinkUrl,
  parseBrickLinkTarget,
  resolveBrickColors,
  visibilityClassName,
} from '@brick/spec';
import { BrickLink, useBrickNavigation } from '../../runtime/NavigationContext.js';
import { useBrandTheme } from '../../theme/BrandThemeProvider.js';
import type { SiteNavbarProps } from './schema.js';

export const SiteNavbar: React.FC<SiteNavbarProps> = ({
  visibility,
  buttonBgColor,
  buttonTextColor,
  numberColor,
  brandText,
  links,
  ctaText,
  ctaUrl,
  sticky = true,
}) => {
  const theme = useBrandTheme();
  const nav = useBrickNavigation();
  const [mobileOpen, setMobileOpen] = useState(false);

  const colors = resolveBrickColors(
    { buttonBgColor, buttonTextColor, numberColor },
    {
      buttonBg: 'var(--brick-primary)',
      buttonText: 'var(--brick-on-primary)',
      numberColor: 'var(--brick-primary)',
    },
  );

  const displayBrand = (brandText || '').trim() || theme.brandName || 'Brand';
  const homePage = nav.pages.find((p) => p.isHome) ?? nav.pages[0];
  const homeHref = homePage ? buildPageLinkUrl(homePage.id) : '/';

  const isLinkActive = (rawUrl: string): boolean => {
    if (!nav.activePageId) return false;
    const parsed = parseBrickLinkTarget(rawUrl);
    if (parsed.kind === 'page') return parsed.pageId === nav.activePageId;
    if (parsed.kind === 'path') {
      const current = nav.pages.find((p) => p.id === nav.activePageId);
      return Boolean(current && current.slug === parsed.path);
    }
    return false;
  };

  return (
    <header
      className={`${visibilityClassName(visibility)} ${sticky ? 'sticky top-0 z-30' : 'relative'} w-full`}
      style={{
        backgroundColor: 'color-mix(in srgb, var(--brick-surface) 92%, transparent)',
        backdropFilter: 'blur(14px)',
        WebkitBackdropFilter: 'blur(14px)',
        borderBottom: '1px solid var(--brick-border)',
        color: 'var(--brick-text)',
      }}
    >
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-5 sm:h-16 sm:px-8">
        {/* Brand Identity (routes back to Home Page) */}
        <BrickLink
          href={homeHref}
          className="flex min-w-0 items-center gap-2.5 transition-opacity hover:opacity-85"
        >
          {theme.logoUrl ? (
            <img
              src={theme.logoUrl}
              alt={displayBrand}
              className="h-7 w-7 shrink-0 object-contain"
              style={{ borderRadius: 'calc(var(--brick-radius) * 0.55)' }}
            />
          ) : (
            <span
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center text-xs font-bold"
              style={{
                backgroundColor: 'var(--brick-text)',
                color: 'var(--brick-surface)',
                borderRadius: 'calc(var(--brick-radius) * 0.55)',
              }}
            >
              {displayBrand.slice(0, 1)}
            </span>
          )}
          <span
            className="truncate text-sm font-bold tracking-tight sm:text-[15px]"
            style={{ fontFamily: 'var(--brick-font-display)', color: 'var(--brick-text)' }}
          >
            {displayBrand}
          </span>
        </BrickLink>

        {/* Desktop Nav Links */}
        <nav aria-label="主导航" className="hidden items-center gap-1 md:flex">
          {(links ?? []).map((item, idx) => {
            const active = isLinkActive(item.linkUrl);
            return (
              <BrickLink
                key={`${item.label}-${idx}`}
                href={item.linkUrl || '/'}
                linkFieldPath={`links[${idx}].linkUrl`}
                className="rounded-lg px-3 py-1.5 text-[13px] transition-colors"
                style={{
                  color: active ? 'var(--brick-primary)' : 'var(--brick-text-muted)',
                  backgroundColor: active
                    ? 'color-mix(in srgb, var(--brick-primary) 10%, transparent)'
                    : 'transparent',
                  fontWeight: active ? 600 : 500,
                }}
              >
                {item.label}
              </BrickLink>
            );
          })}
        </nav>

        {/* Desktop CTA + Mobile Hamburger */}
        <div className="flex shrink-0 items-center gap-2">
          {ctaText && (
            <BrickLink
              href={ctaUrl || '#lead-form'}
              linkFieldPath="ctaUrl"
              data-brick-cta="true"
              className="inline-flex h-8 items-center justify-center px-3.5 text-xs font-semibold transition-opacity hover:opacity-90 sm:h-9 sm:px-4 sm:text-[13px]"
              style={{
                backgroundColor: colors.buttonBg,
                color: colors.buttonText,
                borderRadius: 'var(--brick-radius)',
              }}
            >
              {ctaText}
            </BrickLink>
          )}

          <button
            type="button"
            aria-label={mobileOpen ? '关闭导航菜单' : '打开导航菜单'}
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen((v) => !v)}
            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg md:hidden"
            style={{
              backgroundColor: 'var(--brick-surface-elevated)',
              color: 'var(--brick-text)',
              border: '1px solid var(--brick-border)',
            }}
          >
            {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* Mobile Collapsible Menu Drawer */}
      {mobileOpen && (
        <nav
          aria-label="移动端导航"
          className="space-y-1 px-5 py-3 md:hidden"
          style={{
            backgroundColor: 'var(--brick-surface)',
            borderTop: '1px solid var(--brick-border)',
          }}
        >
          {(links ?? []).map((item, idx) => {
            const active = isLinkActive(item.linkUrl);
            return (
              <BrickLink
                key={`mobile-${item.label}-${idx}`}
                href={item.linkUrl || '/'}
                linkFieldPath={`links[${idx}].linkUrl`}
                onClick={() => setMobileOpen(false)}
                className="flex items-center justify-between rounded-lg px-3 py-2 text-sm"
                style={{
                  color: active ? 'var(--brick-primary)' : 'var(--brick-text)',
                  backgroundColor: active
                    ? 'color-mix(in srgb, var(--brick-primary) 10%, transparent)'
                    : 'transparent',
                  fontWeight: active ? 600 : 500,
                }}
              >
                <span>{item.label}</span>
              </BrickLink>
            );
          })}
        </nav>
      )}
    </header>
  );
};
