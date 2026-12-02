import React from 'react';
import { motion } from 'motion/react';
import { resolveBrickColors, visibilityClassName } from '@brick/spec';
import { ArtVisual } from '../../art/ArtVisual.js';
import { BrickLink } from '../../runtime/NavigationContext.js';
import { useBrandTheme } from '../../theme/BrandThemeProvider.js';
import type { HeroPromoProps } from './schema.js';

export const HeroPromo: React.FC<HeroPromoProps> = ({
  visibility,
  buttonBgColor,
  buttonTextColor,
  numberColor,
  headline,
  subheadline,
  ctaText,
  ctaUrl,
  secondaryCtaText,
  secondaryCtaUrl,
  highlightText,
  imageUrl,
  layout,
}) => {
  const theme = useBrandTheme();
  const isPoster = layout === 'centered';
  const colors = resolveBrickColors(
    { buttonBgColor, buttonTextColor, numberColor },
    { buttonBg: 'var(--brick-primary)', buttonText: 'var(--brick-on-primary)', numberColor: 'var(--brick-primary)' },
  );

  // Split highlight points cleanly without rendering AI middle-dot strings
  const trustPoints = (highlightText || '')
    .split(/[·|｜/、]+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 3);

  if (isPoster) {
    return (
      <section
        id="hero"
        className={`${visibilityClassName(visibility)} relative overflow-hidden`}
        style={{ backgroundColor: 'var(--brick-surface)' }}
      >
        <div className="mx-auto max-w-6xl px-4 py-6 sm:px-8 sm:py-10">
          <div
            className="relative overflow-hidden"
            style={{
              borderRadius: 'var(--brick-radius-lg)',
              minHeight: '460px',
            }}
          >
            <ArtVisual
              src={imageUrl}
              alt={headline}
              aspectClass="aspect-[4/5] sm:aspect-[16/9]"
              className="w-full"
            />
            <div
              className="absolute inset-0 flex flex-col justify-between p-6 sm:p-12"
              style={{
                background:
                  'linear-gradient(180deg, rgba(10,12,16,0.28) 0%, rgba(10,12,16,0.12) 38%, rgba(10,12,16,0.82) 100%)',
              }}
            >
              {/* Clean brand signature */}
              <div className="flex items-center gap-2.5 text-white">
                {theme.logoUrl ? (
                  <img
                    src={theme.logoUrl}
                    alt={theme.brandName}
                    className="h-8 w-8 object-contain"
                    style={{ borderRadius: 'calc(var(--brick-radius) * 0.6)' }}
                  />
                ) : (
                  <span
                    className="inline-flex h-8 w-8 items-center justify-center text-xs font-bold"
                    style={{
                      backgroundColor: 'rgba(255,255,255,0.16)',
                      backdropFilter: 'blur(8px)',
                      borderRadius: 'calc(var(--brick-radius) * 0.6)',
                    }}
                  >
                    {theme.brandName.slice(0, 1)}
                  </span>
                )}
                <span className="text-sm font-semibold tracking-tight">{theme.brandName}</span>
              </div>

              <div className="max-w-2xl text-white">
                <h1
                  className="text-balance text-3xl font-extrabold leading-[1.1] tracking-[-0.03em] sm:text-5xl"
                  style={{ fontFamily: 'var(--brick-font-display)' }}
                >
                  {headline}
                </h1>
                {subheadline && (
                  <p className="mt-4 max-w-xl text-sm leading-relaxed text-white/85 sm:text-base">
                    {subheadline}
                  </p>
                )}
                <div className="mt-7 flex flex-wrap items-center gap-3">
                  <BrickLink
                    href={ctaUrl || '#products'}
                    linkFieldPath="ctaUrl"
                    data-brick-cta="true"
                    className="inline-flex items-center justify-center px-6 py-3 text-sm font-semibold transition-opacity hover:opacity-90 sm:text-base"
                    style={{
                      backgroundColor: colors.buttonBg,
                      color: colors.buttonText,
                      borderRadius: 'var(--brick-radius)',
                    }}
                  >
                    {ctaText}
                  </BrickLink>
                  {secondaryCtaText && (
                    <BrickLink
                      href={secondaryCtaUrl || '#coupons'}
                      linkFieldPath="secondaryCtaUrl"
                      data-brick-cta="true"
                      className="inline-flex items-center justify-center px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-white/20 sm:text-base"
                      style={{
                        backgroundColor: 'rgba(255,255,255,0.14)',
                        border: '1px solid rgba(255,255,255,0.28)',
                        borderRadius: 'var(--brick-radius)',
                      }}
                    >
                      {secondaryCtaText}
                    </BrickLink>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section
      id="hero"
      className={`${visibilityClassName(visibility)}`}
      style={{
        backgroundColor: 'var(--brick-surface)',
        color: 'var(--brick-text)',
        borderBottom: '1px solid var(--brick-border)',
      }}
    >
      <div className="mx-auto max-w-6xl px-5 py-10 sm:px-8 sm:py-16 lg:py-20">
        {/* Quiet editorial top header */}
        <div className="mb-10 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            {theme.logoUrl ? (
              <img
                src={theme.logoUrl}
                alt={theme.brandName}
                className="h-8 w-8 object-contain"
                style={{ borderRadius: 'calc(var(--brick-radius) * 0.6)' }}
              />
            ) : (
              <span
                className="inline-flex h-8 w-8 items-center justify-center text-xs font-bold"
                style={{
                  backgroundColor: 'var(--brick-text)',
                  color: 'var(--brick-surface)',
                  borderRadius: 'calc(var(--brick-radius) * 0.6)',
                }}
              >
                {theme.brandName.slice(0, 1)}
              </span>
            )}
            <span className="text-sm font-bold tracking-tight" style={{ color: 'var(--brick-text)' }}>
              {theme.brandName}
            </span>
          </div>

          <BrickLink
            href={secondaryCtaUrl || '#coupons'}
            linkFieldPath={!secondaryCtaText ? 'secondaryCtaUrl' : undefined}
            className="hidden text-xs font-semibold transition-opacity hover:opacity-75 sm:inline-block"
            style={{ color: 'var(--brick-text-muted)' }}
          >
            {secondaryCtaText || '查看活动权益'}
          </BrickLink>
        </div>

        {/* Asymmetric 12-column flagship split */}
        <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-14">
          <motion.div
            initial={{ opacity: 0.94, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
            className="lg:col-span-6"
          >
            <h1
              className="text-balance text-[34px] font-extrabold leading-[1.08] tracking-[-0.035em] sm:text-5xl lg:text-[54px]"
              style={{
                fontFamily: 'var(--brick-font-display)',
                color: 'var(--brick-text)',
              }}
            >
              {headline}
            </h1>

            {subheadline && (
              <p
                className="mt-5 max-w-lg text-[15px] leading-[1.7] sm:text-base"
                style={{ color: 'var(--brick-text-muted)' }}
              >
                {subheadline}
              </p>
            )}

            <div className="mt-8 flex flex-wrap items-center gap-4">
              <BrickLink
                href={ctaUrl || '#products'}
                linkFieldPath="ctaUrl"
                data-brick-cta="true"
                className="inline-flex items-center justify-center px-7 py-3.5 text-sm font-semibold tracking-tight transition-opacity duration-150 hover:opacity-90 sm:text-[15px]"
                style={{
                  backgroundColor: colors.buttonBg,
                  color: colors.buttonText,
                  borderRadius: 'var(--brick-radius)',
                }}
              >
                {ctaText}
              </BrickLink>

              {secondaryCtaText && (
                <BrickLink
                  href={secondaryCtaUrl || '#coupons'}
                  linkFieldPath="secondaryCtaUrl"
                  data-brick-cta="true"
                  className="inline-flex items-center justify-center px-6 py-3.5 text-sm font-semibold transition-colors duration-150 sm:text-[15px]"
                  style={{
                    backgroundColor: 'transparent',
                    color: colors.hasCustomButtonBg ? colors.buttonBg : 'var(--brick-text)',
                    border: `1px solid ${colors.hasCustomButtonBg ? colors.buttonBg : 'var(--brick-border)'}`,
                    borderRadius: 'var(--brick-radius)',
                  }}
                >
                  {secondaryCtaText}
                </BrickLink>
              )}
            </div>

            {trustPoints.length > 0 && (
              <div
                className="mt-10 grid grid-cols-3 gap-4 pt-6"
                style={{ borderTop: '1px solid var(--brick-border)' }}
              >
                {trustPoints.map((pt, i) => (
                  <div
                    key={i}
                    className="text-xs font-medium leading-snug"
                    style={{ color: colors.hasCustomNumberColor ? colors.numberColor : 'var(--brick-text-muted)' }}
                  >
                    {pt}
                  </div>
                ))}
              </div>
            )}
          </motion.div>

          <div className="group lg:col-span-6">
            <div
              className="overflow-hidden"
              style={{
                borderRadius: 'var(--brick-radius-lg)',
                backgroundColor: 'var(--brick-surface-elevated)',
              }}
            >
              <ArtVisual src={imageUrl} alt={headline} aspectClass="aspect-[4/3] lg:aspect-[5/4]" />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
