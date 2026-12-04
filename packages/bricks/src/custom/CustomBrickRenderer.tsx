import React from 'react';
import { Check } from 'lucide-react';
import {
  resolveBrickColors,
  visibilityClassName,
  type CustomBrickLayout,
  type CustomBrickProps,
  type CustomBrickSurface,
} from '@brick/spec';
import { ArtVisual } from '../art/ArtVisual.js';
import { BrickLink } from '../runtime/NavigationContext.js';

interface CustomBrickRendererProps extends CustomBrickProps {
  layout: CustomBrickLayout;
}

function resolveSurfacePalette(variant: CustomBrickSurface) {
  if (variant === 'primary') {
    return {
      bg: 'var(--brick-primary)',
      fg: 'var(--brick-on-primary)',
      muted: 'color-mix(in srgb, var(--brick-on-primary) 80%, transparent)',
      cardBg: 'color-mix(in srgb, var(--brick-on-primary) 10%, transparent)',
      cardBorder: 'color-mix(in srgb, var(--brick-on-primary) 22%, transparent)',
      ctaBg: 'var(--brick-on-primary)',
      ctaFg: 'var(--brick-primary)',
    };
  }
  if (variant === 'inverted') {
    return {
      bg: 'var(--brick-text)',
      fg: 'var(--brick-surface)',
      muted: 'color-mix(in srgb, var(--brick-surface) 74%, transparent)',
      cardBg: 'color-mix(in srgb, var(--brick-surface) 8%, transparent)',
      cardBorder: 'color-mix(in srgb, var(--brick-surface) 18%, transparent)',
      ctaBg: 'var(--brick-primary)',
      ctaFg: 'var(--brick-on-primary)',
    };
  }
  if (variant === 'elevated') {
    return {
      bg: 'var(--brick-surface-elevated)',
      fg: 'var(--brick-text)',
      muted: 'var(--brick-text-muted)',
      cardBg: 'var(--brick-surface)',
      cardBorder: 'var(--brick-border)',
      ctaBg: 'var(--brick-primary)',
      ctaFg: 'var(--brick-on-primary)',
    };
  }
  return {
    bg: 'var(--brick-surface)',
    fg: 'var(--brick-text)',
    muted: 'var(--brick-text-muted)',
    cardBg: 'var(--brick-surface-elevated)',
    cardBorder: 'var(--brick-border)',
    ctaBg: 'var(--brick-primary)',
    ctaFg: 'var(--brick-on-primary)',
  };
}

/**
 * Renders any user-customized Brick following our internal Brick Design System:
 * - Guaranteed OKLCH theme-token harmony across all 4 presets & uploaded Logo colors
 * - Native H5 (375px) + PC (1280px) responsive structure & visibility control
 * - Zero raw unverified JSX execution risks
 */
export const CustomBrickRenderer: React.FC<CustomBrickRendererProps> = ({
  layout,
  visibility,
  buttonBgColor,
  buttonTextColor,
  numberColor,
  headline,
  subheadline,
  badgeText,
  metricValue,
  metricLabel,
  imageUrl,
  ctaText,
  ctaUrl,
  mediaPosition,
  surfaceVariant,
  items,
}) => {
  const basePal = resolveSurfacePalette(surfaceVariant ?? 'surface');
  const colors = resolveBrickColors(
    { buttonBgColor, buttonTextColor, numberColor },
    { buttonBg: basePal.ctaBg, buttonText: basePal.ctaFg, numberColor: 'var(--brick-primary)' },
  );
  const pal = {
    ...basePal,
    ctaBg: colors.buttonBg,
    ctaFg: colors.buttonText,
    numColor: colors.numberColor,
  };
  const safeItems = Array.isArray(items) ? items : [];

  if (layout === 'editorial-banner') {
    return (
      <section
        className={`${visibilityClassName(visibility)} @container py-10 @3xl:py-16`}
        style={{ backgroundColor: pal.bg, borderBottom: '1px solid var(--brick-border)' }}
      >
        <div className="mx-auto max-w-6xl px-5 @2xl:px-8">
          <div
            className="relative overflow-hidden"
            style={{ borderRadius: 'var(--brick-radius-lg)', minHeight: '340px' }}
          >
            <ArtVisual src={imageUrl} alt={headline} aspectClass="aspect-[4/5] @xl:aspect-[16/8]" />
            <div
              className="absolute inset-0 flex flex-col justify-end p-6 @2xl:p-10 @4xl:p-12"
              style={{
                background:
                  'linear-gradient(180deg, rgba(10,12,16,0.12) 0%, rgba(10,12,16,0.82) 100%)',
              }}
            >
              <div className="min-w-0 max-w-2xl break-words text-white">
                {badgeText && (
                  <span
                    className="mb-3 inline-block px-2.5 py-1 text-[11px] font-bold"
                    style={{
                      backgroundColor: 'var(--brick-primary)',
                      color: 'var(--brick-on-primary)',
                      borderRadius: 'calc(var(--brick-radius) * 0.5)',
                    }}
                  >
                    {badgeText}
                  </span>
                )}
                <h2
                  className="text-balance text-2xl font-extrabold leading-tight tracking-[-0.03em] @2xl:text-3xl @4xl:text-4xl"
                  style={{ fontFamily: 'var(--brick-font-display)' }}
                >
                  {headline}
                </h2>
                {subheadline && (
                  <p className="mt-3 text-sm leading-relaxed text-white/85 @2xl:text-base">{subheadline}</p>
                )}
                {ctaText && (
                  <BrickLink
                    href={ctaUrl || '#lead-form'}
                    linkFieldPath="ctaUrl"
                    data-brick-cta="true"
                    className="mt-6 inline-flex items-center justify-center px-6 py-3 text-sm font-semibold transition-opacity hover:opacity-90"
                    style={{
                      backgroundColor: pal.ctaBg,
                      color: pal.ctaFg,
                      borderRadius: 'var(--brick-radius)',
                    }}
                  >
                    {ctaText}
                  </BrickLink>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>
    );
  }

  if (layout === 'stat-spotlight') {
    return (
      <section
        className={`${visibilityClassName(visibility)} @container py-10 @3xl:py-16`}
        style={{ backgroundColor: pal.bg, color: pal.fg, borderBottom: '1px solid var(--brick-border)' }}
      >
        <div className="mx-auto max-w-6xl px-5 @2xl:px-8">
          <div
            className="grid grid-cols-1 overflow-hidden @xl:grid-cols-12"
            style={{ border: `1px solid ${pal.cardBorder}`, borderRadius: 'var(--brick-radius-lg)' }}
          >
            <div
              className="flex min-w-0 flex-col justify-between break-words p-6 @2xl:p-8 @4xl:p-10 @xl:col-span-5"
              style={{ backgroundColor: pal.cardBg }}
            >
              <div>
                {metricValue && (
                  <div
                    className="text-4xl font-extrabold leading-none tracking-[-0.04em] tabular-nums @2xl:text-5xl @4xl:text-6xl"
                    style={colors.hasCustomNumberColor ? { color: pal.numColor } : undefined}
                  >
                    {metricValue}
                  </div>
                )}
                {metricLabel && (
                  <div className="mt-2 text-xs font-semibold" style={{ color: pal.muted }}>
                    {metricLabel}
                  </div>
                )}
                <h2
                  className="mt-5 text-xl font-bold tracking-tight @2xl:text-2xl"
                  style={{ fontFamily: 'var(--brick-font-display)' }}
                >
                  {headline}
                </h2>
                {subheadline && (
                  <p className="mt-3 text-sm leading-relaxed" style={{ color: pal.muted }}>
                    {subheadline}
                  </p>
                )}
              </div>

              {ctaText && (
                <BrickLink
                  href={ctaUrl || '#lead-form'}
                  linkFieldPath="ctaUrl"
                  data-brick-cta="true"
                  className="mt-7 inline-flex w-fit items-center justify-center px-6 py-3 text-sm font-semibold transition-opacity hover:opacity-90"
                  style={{
                    backgroundColor: pal.ctaBg,
                    color: pal.ctaFg,
                    borderRadius: 'var(--brick-radius)',
                  }}
                >
                  {ctaText}
                </BrickLink>
              )}
            </div>

            <div className="min-w-0 @xl:col-span-7">
              <ArtVisual src={imageUrl} alt={headline} aspectClass="aspect-[4/3] @xl:h-full @xl:aspect-auto" />
            </div>
          </div>
        </div>
      </section>
    );
  }

  if (layout === 'card-showcase' || layout === 'feature-strip') {
    return (
      <section
        className={`${visibilityClassName(visibility)} @container py-10 @3xl:py-16`}
        style={{ backgroundColor: pal.bg, color: pal.fg, borderBottom: '1px solid var(--brick-border)' }}
      >
        <div className="mx-auto max-w-6xl px-5 @2xl:px-8">
          <div className="mb-7 flex flex-col justify-between gap-4 @xl:flex-row @xl:items-end">
            <div className="min-w-0 max-w-2xl break-words">
              {badgeText && (
                <span
                  className="mb-2.5 inline-block px-2.5 py-0.5 text-[11px] font-bold"
                  style={{
                    backgroundColor: pal.ctaBg,
                    color: pal.ctaFg,
                    borderRadius: 'calc(var(--brick-radius) * 0.5)',
                  }}
                >
                  {badgeText}
                </span>
              )}
              <h2
                className="text-2xl font-bold tracking-[-0.025em] @3xl:text-3xl"
                style={{ fontFamily: 'var(--brick-font-display)' }}
              >
                {headline}
              </h2>
              {subheadline && (
                <p className="mt-2 text-sm @2xl:text-[15px]" style={{ color: pal.muted }}>
                  {subheadline}
                </p>
              )}
            </div>

            {ctaText && (
              <BrickLink
                href={ctaUrl || '#lead-form'}
                linkFieldPath="ctaUrl"
                data-brick-cta="true"
                className="inline-flex w-fit shrink-0 items-center justify-center px-5 py-2.5 text-xs font-semibold transition-opacity hover:opacity-90 @2xl:text-sm"
                style={{
                  backgroundColor: pal.ctaBg,
                  color: pal.ctaFg,
                  borderRadius: 'var(--brick-radius)',
                }}
              >
                {ctaText}
              </BrickLink>
            )}
          </div>

          {layout === 'card-showcase' && (
            <div
              className="mb-6 overflow-hidden"
              style={{ borderRadius: 'var(--brick-radius-lg)', border: `1px solid ${pal.cardBorder}` }}
            >
              <ArtVisual src={imageUrl} alt={headline} aspectClass="aspect-[16/7]" />
            </div>
          )}

          {safeItems.length > 0 && (
            <div className="grid grid-cols-1 gap-4 @md:grid-cols-2 @2xl:grid-cols-3">
              {safeItems.map((it, idx) => (
                <div
                  key={`${it.title}-${idx}`}
                  className="flex min-w-0 flex-col justify-between break-words p-5 @3xl:p-6"
                  style={{
                    backgroundColor: pal.cardBg,
                    border: `1px solid ${pal.cardBorder}`,
                    borderRadius: 'var(--brick-radius)',
                  }}
                >
                  <div>
                    {it.meta && (
                      <div className="text-lg font-extrabold tabular-nums" style={{ color: pal.numColor }}>
                        {it.meta}
                      </div>
                    )}
                    <h3 className="mt-1.5 text-base font-bold tracking-tight">{it.title}</h3>
                    <p className="mt-2 text-sm leading-relaxed" style={{ color: pal.muted }}>
                      {it.subtitle}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    );
  }

  // Default: 'media-split' editorial asymmetric split
  const isMediaLeft = mediaPosition === 'left';
  return (
    <section
      className={`${visibilityClassName(visibility)} @container py-10 @3xl:py-16`}
      style={{ backgroundColor: pal.bg, color: pal.fg, borderBottom: '1px solid var(--brick-border)' }}
    >
      <div className="mx-auto grid max-w-6xl grid-cols-1 items-center gap-7 px-5 @2xl:px-8 @xl:grid-cols-12 @xl:gap-8 @4xl:gap-12">
        <div className={`min-w-0 break-words @xl:col-span-6 ${isMediaLeft ? '@xl:order-2' : '@xl:order-1'}`}>
          {badgeText && (
            <span
              className="mb-3 inline-block px-2.5 py-1 text-[11px] font-bold"
              style={{
                backgroundColor: pal.ctaBg,
                color: pal.ctaFg,
                borderRadius: 'calc(var(--brick-radius) * 0.5)',
              }}
            >
              {badgeText}
            </span>
          )}

          <h2
            className="text-balance text-2xl font-extrabold leading-tight tracking-[-0.03em] @2xl:text-3xl @4xl:text-4xl"
            style={{ fontFamily: 'var(--brick-font-display)' }}
          >
            {headline}
          </h2>

          {subheadline && (
            <p className="mt-3.5 text-sm leading-[1.7] @3xl:text-base" style={{ color: pal.muted }}>
              {subheadline}
            </p>
          )}

          {metricValue && (
            <div className="mt-5 flex items-baseline gap-2.5 tabular-nums">
              <span className="text-3xl font-extrabold tracking-tight" style={{ color: pal.numColor }}>
                {metricValue}
              </span>
              {metricLabel && (
                <span className="text-xs font-medium" style={{ color: pal.muted }}>
                  {metricLabel}
                </span>
              )}
            </div>
          )}

          {safeItems.length > 0 && (
            <ul className="mt-5 space-y-2.5">
              {safeItems.map((it, idx) => (
                <li key={idx} className="flex items-start gap-2.5 text-sm">
                  <Check className="mt-0.5 h-4 w-4 shrink-0" style={{ color: 'var(--brick-primary)' }} />
                  <div className="min-w-0 break-words">
                    <span className="font-semibold">{it.title}</span>
                    {it.subtitle && (
                      <span className="ml-1.5" style={{ color: pal.muted }}>
                        {it.subtitle}
                      </span>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}

          {ctaText && (
            <BrickLink
              href={ctaUrl || '#lead-form'}
              linkFieldPath="ctaUrl"
              data-brick-cta="true"
              className="mt-6 inline-flex items-center justify-center px-6 py-3 text-sm font-semibold transition-opacity hover:opacity-90"
              style={{
                backgroundColor: pal.ctaBg,
                color: pal.ctaFg,
                borderRadius: 'var(--brick-radius)',
              }}
            >
              {ctaText}
            </BrickLink>
          )}
        </div>

        <div className={`group min-w-0 @xl:col-span-6 ${isMediaLeft ? '@xl:order-1' : '@xl:order-2'}`}>
          <div
            className="overflow-hidden"
            style={{
              borderRadius: 'var(--brick-radius-lg)',
              border: `1px solid ${pal.cardBorder}`,
            }}
          >
            <ArtVisual src={imageUrl} alt={headline} aspectClass="aspect-[4/3]" />
          </div>
        </div>
      </div>
    </section>
  );
};
