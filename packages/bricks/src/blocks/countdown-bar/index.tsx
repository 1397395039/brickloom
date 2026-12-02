import React, { useEffect, useState } from 'react';
import { resolveBrickColors, visibilityClassName } from '@brick/spec';
import { BrickLink } from '../../runtime/NavigationContext.js';
import { useBrandTheme } from '../../theme/BrandThemeProvider.js';
import type { CountdownBarProps } from './schema.js';

function computeRemaining(
  endTimeIso: string,
  now: number,
  expiredBehavior: 'message' | 'hide' | 'demo-loop' = 'message',
): { expired: boolean; days: number; hours: number; minutes: number; seconds: number } {
  const parsed = Date.parse(endTimeIso);
  if (Number.isFinite(parsed) && parsed <= now && expiredBehavior !== 'demo-loop') {
    return { expired: true, days: 0, hours: 0, minutes: 0, seconds: 0 };
  }

  let diffMs =
    Number.isFinite(parsed) && parsed > now
      ? parsed - now
      : 18 * 3600 * 1000 - (now % (18 * 3600 * 1000));
  if (diffMs < 0) diffMs = 0;

  const totalSec = Math.floor(diffMs / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;
  return { expired: false, days, hours, minutes, seconds };
}

const pad = (n: number) => String(n).padStart(2, '0');

export const CountdownBar: React.FC<CountdownBarProps> = ({
  visibility,
  buttonBgColor,
  buttonTextColor,
  numberColor,
  title,
  endTimeIso,
  expiredBehavior = 'message',
  expiredText = '本场活动已结束，敬请期待下一期',
  ctaText,
  ctaUrl,
}) => {
  const theme = useBrandTheme();
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const time = computeRemaining(endTimeIso, nowMs, expiredBehavior);
  if (time.expired && expiredBehavior === 'hide') {
    return null;
  }

  const barBg = theme.mode === 'dark' ? '#16161C' : '#0D0F12';
  const barFg = '#F5F5F7';
  const colors = resolveBrickColors(
    { buttonBgColor, buttonTextColor, numberColor },
    { buttonBg: 'transparent', buttonText: barFg, numberColor: '#FFFFFF' },
  );

  return (
    <section
      className={`${visibilityClassName(visibility)} px-4 py-2.5`}
      style={{
        backgroundColor: barBg,
        color: barFg,
        borderBottom: theme.mode === 'dark' ? '1px solid var(--brick-border)' : 'none',
      }}
    >
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 sm:px-4">
        <span className="text-xs font-medium tracking-tight sm:text-[13px]">
          {time.expired ? expiredText || '本场活动已结束' : title}
        </span>

        <div className="flex items-center gap-4">
          {time.expired ? (
            <span
              className="rounded px-2 py-0.5 text-[11px] font-semibold"
              style={{ backgroundColor: 'rgba(255,255,255,0.12)', color: colors.numberColor }}
            >
              活动已结束
            </span>
          ) : (
            <div className="flex items-center gap-1 text-xs font-semibold tabular-nums">
              {time.days > 0 && (
                <span
                  className="px-1.5 py-0.5"
                  style={{ backgroundColor: 'rgba(255,255,255,0.1)', color: colors.numberColor, borderRadius: '4px' }}
                >
                  {time.days}天
                </span>
              )}
              <span
                className="px-1.5 py-0.5"
                style={{ backgroundColor: 'rgba(255,255,255,0.12)', color: colors.numberColor, borderRadius: '4px' }}
              >
                {pad(time.hours)}
              </span>
              <span className="text-white/45">:</span>
              <span
                className="px-1.5 py-0.5"
                style={{ backgroundColor: 'rgba(255,255,255,0.12)', color: colors.numberColor, borderRadius: '4px' }}
              >
                {pad(time.minutes)}
              </span>
              <span className="text-white/45">:</span>
              <span
                className="px-1.5 py-0.5"
                style={{ backgroundColor: 'rgba(255,255,255,0.12)', color: colors.numberColor, borderRadius: '4px' }}
              >
                {pad(time.seconds)}
              </span>
            </div>
          )}

          {!time.expired && ctaText && (
            <BrickLink
              href={ctaUrl || '#products'}
              linkFieldPath="ctaUrl"
              data-brick-cta="true"
              className={
                colors.hasCustomButtonBg
                  ? 'inline-flex items-center px-3 py-1 text-xs font-semibold transition-opacity hover:opacity-90'
                  : 'text-xs font-semibold underline underline-offset-4 transition-opacity hover:opacity-80'
              }
              style={{
                backgroundColor: colors.hasCustomButtonBg ? colors.buttonBg : 'transparent',
                color: colors.buttonText,
                borderRadius: colors.hasCustomButtonBg ? 'var(--brick-radius)' : undefined,
              }}
            >
              {ctaText}
            </BrickLink>
          )}
        </div>
      </div>
    </section>
  );
};
