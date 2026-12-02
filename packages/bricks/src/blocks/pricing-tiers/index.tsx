import React from 'react';
import { Check } from 'lucide-react';
import { resolveBrickColors, visibilityClassName } from '@brick/spec';
import { BrickLink } from '../../runtime/NavigationContext.js';
import type { PricingTiersProps } from './schema.js';

export const PricingTiers: React.FC<PricingTiersProps> = ({
  visibility,
  buttonBgColor,
  buttonTextColor,
  numberColor,
  title,
  subtitle,
  tiers,
}) => {
  const colors = resolveBrickColors(
    { buttonBgColor, buttonTextColor, numberColor },
    { buttonBg: 'var(--brick-primary)', buttonText: 'var(--brick-on-primary)', numberColor: 'var(--brick-text)' },
  );
  return (
    <section
      id="pricing"
      className={`${visibilityClassName(visibility)} py-14 sm:py-20`}
      style={{
        backgroundColor: 'var(--brick-surface)',
        borderBottom: '1px solid var(--brick-border)',
      }}
    >
      <div className="mx-auto max-w-6xl px-5 sm:px-8">
        <div className="mb-10 flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
          <h2
            className="text-2xl font-bold tracking-[-0.025em] sm:text-3xl"
            style={{ fontFamily: 'var(--brick-font-display)', color: 'var(--brick-text)' }}
          >
            {title}
          </h2>
          {subtitle && (
            <p className="text-sm" style={{ color: 'var(--brick-text-muted)' }}>
              {subtitle}
            </p>
          )}
        </div>

        <div className={`grid grid-cols-1 gap-5 ${tiers.length === 2 ? 'md:grid-cols-2' : 'md:grid-cols-3'}`}>
          {tiers.map((tier, idx) => {
            const features = tier.featuresText
              .split(/[|｜、\n]/)
              .map((s) => s.trim())
              .filter(Boolean);

            const isHot = Boolean(tier.highlighted);

            return (
              <div
                key={`${tier.name}-${idx}`}
                className="flex flex-col justify-between p-7 sm:p-8"
                style={{
                  backgroundColor: isHot ? 'var(--brick-text)' : 'var(--brick-surface-elevated)',
                  color: isHot ? 'var(--brick-surface)' : 'var(--brick-text)',
                  border: isHot ? '1px solid var(--brick-text)' : '1px solid var(--brick-border)',
                  borderRadius: 'var(--brick-radius-lg)',
                }}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-lg font-bold tracking-tight">{tier.name}</h3>
                    {isHot && (
                      <span
                        className="px-2.5 py-0.5 text-[11px] font-bold"
                        style={{
                          backgroundColor: 'var(--brick-primary)',
                          color: 'var(--brick-on-primary)',
                          borderRadius: 'calc(var(--brick-radius) * 0.5)',
                        }}
                      >
                        主推组合
                      </span>
                    )}
                  </div>

                  {tier.description && (
                    <p
                      className="mt-1.5 text-xs leading-relaxed sm:text-sm"
                      style={{ color: isHot ? 'color-mix(in srgb, var(--brick-surface) 72%, transparent)' : 'var(--brick-text-muted)' }}
                    >
                      {tier.description}
                    </p>
                  )}

                  <div className="mt-6 flex items-baseline gap-2.5 tabular-nums">
                    <span
                      className="text-4xl font-extrabold tracking-[-0.03em]"
                      style={colors.hasCustomNumberColor ? { color: colors.numberColor } : undefined}
                    >
                      {tier.price}
                    </span>
                    {tier.originalPrice && (
                      <span
                        className="text-sm line-through"
                        style={{
                          color: isHot
                            ? 'color-mix(in srgb, var(--brick-surface) 48%, transparent)'
                            : 'var(--brick-text-muted)',
                        }}
                      >
                        {tier.originalPrice}
                      </span>
                    )}
                  </div>

                  <ul
                    className="mt-6 space-y-3 pt-6"
                    style={{
                      borderTop: isHot
                        ? '1px solid color-mix(in srgb, var(--brick-surface) 16%, transparent)'
                        : '1px solid var(--brick-border)',
                    }}
                  >
                    {features.map((feat, fIdx) => (
                      <li key={fIdx} className="flex items-start gap-2.5 text-sm">
                        <Check
                          className="mt-0.5 h-4 w-4 shrink-0"
                          style={{ color: isHot ? 'var(--brick-primary)' : 'var(--brick-text)' }}
                        />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <BrickLink
                  href={tier.ctaUrl || '#lead-form'}
                  linkFieldPath={`tiers[${idx}].ctaUrl`}
                  data-brick-cta="true"
                  className="mt-8 inline-flex w-full items-center justify-center px-5 py-3 text-sm font-semibold transition-opacity hover:opacity-90"
                  style={{
                    backgroundColor: colors.hasCustomButtonBg
                      ? colors.buttonBg
                      : isHot
                        ? 'var(--brick-primary)'
                        : 'var(--brick-surface)',
                    color: colors.hasCustomButtonBg
                      ? colors.buttonText
                      : isHot
                        ? 'var(--brick-on-primary)'
                        : 'var(--brick-text)',
                    border: colors.hasCustomButtonBg || isHot ? 'none' : '1px solid var(--brick-border)',
                    borderRadius: 'var(--brick-radius)',
                  }}
                >
                  {tier.ctaText}
                </BrickLink>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};
