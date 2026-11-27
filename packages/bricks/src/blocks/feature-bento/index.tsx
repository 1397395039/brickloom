import React from 'react';
import { resolveBrickColors, visibilityClassName } from '@brick/spec';
import type { FeatureBentoProps } from './schema.js';

export const FeatureBento: React.FC<FeatureBentoProps> = ({
  visibility,
  buttonBgColor,
  buttonTextColor,
  numberColor,
  title,
  subtitle,
  items,
}) => {
  const [featured, ...others] = items;
  const colors = resolveBrickColors(
    { buttonBgColor, buttonTextColor, numberColor },
    { buttonBg: 'var(--brick-primary)', buttonText: 'var(--brick-on-primary)', numberColor: 'var(--brick-text)' },
  );

  return (
    <section
      id="features"
      className={`${visibilityClassName(visibility)} py-14 sm:py-20`}
      style={{
        backgroundColor: 'var(--brick-surface-elevated)',
        borderBottom: '1px solid var(--brick-border)',
      }}
    >
      <div className="mx-auto max-w-6xl px-5 sm:px-8">
        <div className="mb-10 max-w-2xl">
          <h2
            className="text-2xl font-bold tracking-[-0.025em] sm:text-3xl"
            style={{ fontFamily: 'var(--brick-font-display)', color: 'var(--brick-text)' }}
          >
            {title}
          </h2>
          {subtitle && (
            <p className="mt-2 text-sm sm:text-[15px]" style={{ color: 'var(--brick-text-muted)' }}>
              {subtitle}
            </p>
          )}
        </div>

        {/* Unified architectural spec sheet — breaks repetitive floating card monotony */}
        <div
          className="grid grid-cols-1 overflow-hidden lg:grid-cols-12"
          style={{
            border: '1px solid var(--brick-border)',
            borderRadius: 'var(--brick-radius-lg)',
            backgroundColor: 'var(--brick-surface)',
          }}
        >
          {featured && (
            <div
              className="flex flex-col justify-between p-7 sm:p-10 lg:col-span-5"
              style={{
                backgroundColor: 'var(--brick-primary)',
                color: 'var(--brick-on-primary)',
              }}
            >
              <div>
                {featured.metric && (
                  <div
                    className="text-5xl font-extrabold leading-none tracking-[-0.04em] tabular-nums sm:text-6xl"
                    style={colors.hasCustomNumberColor ? { color: colors.numberColor } : undefined}
                  >
                    {featured.metric}
                  </div>
                )}
                <h3 className="mt-5 text-xl font-bold leading-snug sm:text-2xl">{featured.title}</h3>
              </div>
              <p className="mt-8 text-sm leading-relaxed opacity-90 sm:text-[15px]">{featured.description}</p>
            </div>
          )}

          <div
            className="grid grid-cols-1 divide-y sm:grid-cols-2 sm:divide-y-0 lg:col-span-7"
            style={{ borderColor: 'var(--brick-border)' }}
          >
            {others.map((item, idx) => (
              <div
                key={`${item.title}-${idx}`}
                className={`flex flex-col justify-start p-6 sm:p-8 ${
                  others.length === 3 && idx === 2 ? 'sm:col-span-2' : ''
                }`}
                style={{
                  borderBottom:
                    idx < others.length - 1 ? '1px solid var(--brick-border)' : 'none',
                  borderRight:
                    idx % 2 === 0 && !(others.length === 3 && idx === 2)
                      ? '1px solid var(--brick-border)'
                      : 'none',
                }}
              >
                <div>
                  {item.metric && (
                    <div
                      className="text-3xl font-extrabold tracking-tight tabular-nums"
                      style={{ color: colors.numberColor }}
                    >
                      {item.metric}
                    </div>
                  )}
                  <h3 className="mt-3 text-base font-bold tracking-tight" style={{ color: 'var(--brick-text)' }}>
                    {item.title}
                  </h3>
                </div>
                <p className="mt-3 text-sm leading-relaxed" style={{ color: 'var(--brick-text-muted)' }}>
                  {item.description}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
};
