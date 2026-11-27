import React, { useState } from 'react';
import { Check } from 'lucide-react';
import { resolveBrickColors, visibilityClassName } from '@brick/spec';
import type { CouponStripProps } from './schema.js';

export const CouponStrip: React.FC<CouponStripProps> = ({
  visibility,
  buttonBgColor,
  buttonTextColor,
  numberColor,
  title,
  subtitle,
  coupons,
}) => {
  const [claimed, setClaimed] = useState<Record<number, boolean>>({});
  const colors = resolveBrickColors(
    { buttonBgColor, buttonTextColor, numberColor },
    { buttonBg: 'var(--brick-text)', buttonText: 'var(--brick-surface)', numberColor: 'var(--brick-primary)' },
  );

  const handleClaim = (index: number, code: string) => {
    setClaimed((prev) => ({ ...prev, [index]: true }));
    if (typeof navigator !== 'undefined' && navigator.clipboard && code) {
      navigator.clipboard.writeText(code).catch(() => {});
    }
  };

  return (
    <section
      id="coupons"
      className={`${visibilityClassName(visibility)} py-12 sm:py-16`}
      style={{
        backgroundColor: 'var(--brick-surface)',
        borderBottom: '1px solid var(--brick-border)',
      }}
    >
      <div className="mx-auto max-w-6xl px-5 sm:px-8">
        <div className="mb-8 flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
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

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {coupons.map((coupon, index) => {
            const isClaimed = Boolean(claimed[index]);
            return (
              <div
                key={`${coupon.code}-${index}`}
                className="relative flex items-stretch overflow-hidden"
                style={{
                  backgroundColor: 'var(--brick-surface-elevated)',
                  border: '1px solid var(--brick-border)',
                  borderRadius: 'var(--brick-radius)',
                }}
              >
                {/* Semicircular physical ticket notches */}
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute -top-2 left-[106px] h-4 w-4 rounded-full"
                  style={{
                    backgroundColor: 'var(--brick-surface)',
                    border: '1px solid var(--brick-border)',
                  }}
                />
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute -bottom-2 left-[106px] h-4 w-4 rounded-full"
                  style={{
                    backgroundColor: 'var(--brick-surface)',
                    border: '1px solid var(--brick-border)',
                  }}
                />

                {/* Left monetary stub */}
                <div
                  className="flex w-[114px] shrink-0 flex-col items-center justify-center px-3 py-6 text-center"
                  style={{
                    borderRight: '1px dashed var(--brick-border)',
                  }}
                >
                  <span
                    className="text-2xl font-extrabold leading-none tracking-tight tabular-nums"
                    style={{ color: colors.numberColor }}
                  >
                    {coupon.discount}
                  </span>
                  <span className="mt-2 text-[11px] font-medium" style={{ color: 'var(--brick-text-muted)' }}>
                    {coupon.condition}
                  </span>
                </div>

                {/* Right detail + tactile claim action */}
                <div className="flex flex-1 flex-col justify-between gap-4 px-4 py-4">
                  <div>
                    <h3 className="text-sm font-bold tracking-tight sm:text-[15px]" style={{ color: 'var(--brick-text)' }}>
                      {coupon.title}
                    </h3>
                    <p className="mt-1 text-xs" style={{ color: 'var(--brick-text-muted)' }}>
                      核销码 <span className="font-mono font-semibold">{coupon.code}</span>
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleClaim(index, coupon.code)}
                    className="inline-flex w-fit items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold transition-opacity hover:opacity-90"
                    style={{
                      backgroundColor: isClaimed ? 'var(--brick-primary-tint)' : colors.buttonBg,
                      color: isClaimed ? 'var(--brick-primary)' : colors.buttonText,
                      borderRadius: 'var(--brick-radius)',
                      cursor: 'pointer',
                    }}
                  >
                    {isClaimed ? (
                      <>
                        <Check className="h-3.5 w-3.5" />
                        <span>已领，券码已复制</span>
                      </>
                    ) : (
                      <span>立即领取</span>
                    )}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};
