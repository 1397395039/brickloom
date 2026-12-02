import React from 'react';
import { resolveBrickColors, visibilityClassName } from '@brick/spec';
import { ArtVisual } from '../../art/ArtVisual.js';
import { BrickLink } from '../../runtime/NavigationContext.js';
import type { ProductShowcaseProps } from './schema.js';

function splitPrice(price: string): { prefix: string; amount: string } {
  const match = price.trim().match(/^([¥$￥]?\s*)([\d.,]+.*)$/);
  if (!match) return { prefix: '', amount: price };
  return { prefix: match[1] ?? '', amount: match[2] ?? price };
}

export const ProductShowcase: React.FC<ProductShowcaseProps> = ({
  visibility,
  buttonBgColor,
  buttonTextColor,
  numberColor,
  title,
  subtitle,
  buyButtonText = '立即选购',
  columns,
  products,
}) => {
  const colors = resolveBrickColors(
    { buttonBgColor, buttonTextColor, numberColor },
    { buttonBg: 'var(--brick-text)', buttonText: 'var(--brick-surface)', numberColor: 'var(--brick-text)' },
  );
  const gridCols =
    columns === '2'
      ? 'grid-cols-1 sm:grid-cols-2'
      : columns === '4'
        ? 'grid-cols-2 lg:grid-cols-4'
        : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3';

  return (
    <section
      id="products"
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

        {/* Lookbook editorial retail grid: crisp photography first, zero boxy drop-shadow clutter */}
        <div className={`grid gap-x-6 gap-y-10 ${gridCols}`}>
          {products.map((item, idx) => {
            const { prefix, amount } = splitPrice(item.price);
            return (
              <article key={`${item.name}-${idx}`} className="group flex flex-col">
                <div
                  className="relative overflow-hidden"
                  style={{
                    borderRadius: 'var(--brick-radius)',
                    backgroundColor: 'var(--brick-surface-elevated)',
                  }}
                >
                  <ArtVisual src={item.imageUrl} alt={item.name} aspectClass="aspect-[4/3]" />
                  {item.tag && (
                    <span
                      className="absolute left-3 top-3 px-2.5 py-1 text-[11px] font-bold tracking-tight"
                      style={{
                        backgroundColor: 'var(--brick-primary)',
                        color: 'var(--brick-on-primary)',
                        borderRadius: 'calc(var(--brick-radius) * 0.5)',
                      }}
                    >
                      {item.tag}
                    </span>
                  )}
                </div>

                <div className="mt-4 flex flex-1 flex-col justify-between">
                  <div>
                    <h3
                      className="text-base font-bold leading-snug tracking-tight"
                      style={{ color: 'var(--brick-text)' }}
                    >
                      {item.name}
                    </h3>
                    {item.subtitle && (
                      <p className="mt-1 text-[13px] leading-relaxed" style={{ color: 'var(--brick-text-muted)' }}>
                        {item.subtitle}
                      </p>
                    )}
                  </div>

                  <div className="mt-4 flex items-center justify-between gap-3 pt-3" style={{ borderTop: '1px solid var(--brick-border)' }}>
                    <div className="flex items-baseline gap-2 tabular-nums">
                      <span className="font-extrabold tracking-tight" style={{ color: colors.numberColor }}>
                        {prefix && <span className="text-sm font-semibold">{prefix}</span>}
                        <span className="text-2xl">{amount}</span>
                      </span>
                      {item.originalPrice && (
                        <span className="text-xs line-through" style={{ color: 'var(--brick-text-muted)' }}>
                          {item.originalPrice}
                        </span>
                      )}
                    </div>

                    <BrickLink
                      href={item.buyUrl || '#lead-form'}
                      linkFieldPath={`products[${idx}].buyUrl`}
                      data-brick-cta="true"
                      className="inline-flex items-center justify-center px-4 py-2 text-xs font-semibold transition-opacity hover:opacity-85"
                      style={{
                        backgroundColor: colors.buttonBg,
                        color: colors.buttonText,
                        borderRadius: 'var(--brick-radius)',
                      }}
                    >
                      {item.buyButtonText || buyButtonText || '立即选购'}
                    </BrickLink>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
};
