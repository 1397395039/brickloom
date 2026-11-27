import React from 'react';
import { Star } from 'lucide-react';
import { resolveBrickColors, visibilityClassName } from '@brick/spec';
import type { MarqueeReviewsProps } from './schema.js';

export const MarqueeReviews: React.FC<MarqueeReviewsProps> = ({
  visibility,
  buttonBgColor,
  buttonTextColor,
  numberColor,
  title,
  subtitle,
  reviews,
}) => {
  const doubled = [...reviews, ...reviews];
  const colors = resolveBrickColors(
    { buttonBgColor, buttonTextColor, numberColor },
    { numberColor: 'var(--brick-primary)' },
  );

  return (
    <section
      id="reviews"
      className={`${visibilityClassName(visibility)} overflow-hidden py-14 sm:py-20`}
      style={{
        backgroundColor: 'var(--brick-surface)',
        borderBottom: '1px solid var(--brick-border)',
      }}
    >
      <style>{`
        @keyframes brick-marquee-scroll {
          0% { transform: translateX(0); }
          100% { transform: translateX(-50%); }
        }
        .brick-marquee-track {
          display: flex;
          width: max-content;
          animation: brick-marquee-scroll 38s linear infinite;
        }
        .brick-marquee-track:hover {
          animation-play-state: paused;
        }
      `}</style>

      <div className="mx-auto mb-10 flex max-w-6xl flex-col justify-between gap-2 px-5 sm:flex-row sm:items-end sm:px-8">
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

      <div className="relative">
        <div className="brick-marquee-track gap-4 px-4">
          {doubled.map((rev, idx) => (
            <figure
              key={`${rev.author}-${idx}`}
              className="m-0 flex w-[300px] shrink-0 flex-col justify-between p-6 sm:w-[360px]"
              style={{
                backgroundColor: 'var(--brick-surface-elevated)',
                border: '1px solid var(--brick-border)',
                borderRadius: 'var(--brick-radius)',
              }}
            >
              <div>
                <div className="flex items-center gap-1">
                  {Array.from({ length: Math.max(1, Math.min(5, Math.round(rev.rating))) }).map((_, i) => (
                    <Star
                      key={i}
                      className="h-3.5 w-3.5"
                      fill={colors.numberColor}
                      stroke={colors.numberColor}
                    />
                  ))}
                  <span
                    className="ml-1 text-xs font-bold tabular-nums"
                    style={{ color: colors.numberColor }}
                  >
                    {Number(rev.rating).toFixed(1)}
                  </span>
                </div>
                <blockquote
                  className="mt-4 text-sm leading-[1.7]"
                  style={{ color: 'var(--brick-text)' }}
                >
                  {rev.content}
                </blockquote>
              </div>

              <figcaption
                className="mt-6 flex items-center justify-between pt-4"
                style={{ borderTop: '1px solid var(--brick-border)' }}
              >
                <div className="min-w-0">
                  <div className="truncate text-xs font-bold" style={{ color: 'var(--brick-text)' }}>
                    {rev.author}
                  </div>
                  <div className="mt-0.5 truncate text-[11px]" style={{ color: 'var(--brick-text-muted)' }}>
                    {rev.role.replace(/\s*·\s*/g, ' ')}
                  </div>
                </div>
              </figcaption>
            </figure>
          ))}
        </div>
      </div>
    </section>
  );
};
