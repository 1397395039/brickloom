import React, { useState } from 'react';
import { Check, Copy, MessageCircle } from 'lucide-react';
import { resolveBrickColors, visibilityClassName } from '@brick/spec';
import { BrickLink } from '../../runtime/NavigationContext.js';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '../../ui/index.js';
import type { StickyBottomCtaProps } from './schema.js';

export const StickyBottomCta: React.FC<StickyBottomCtaProps> = ({
  visibility,
  buttonBgColor,
  buttonTextColor,
  numberColor,
  priceText,
  originalPriceText,
  ctaText,
  ctaUrl,
  supportButtonText,
  supportTitle,
  supportWechatId,
  supportNote,
}) => {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const colors = resolveBrickColors(
    { buttonBgColor, buttonTextColor, numberColor },
    {
      buttonBg: 'var(--brick-primary)',
      buttonText: 'var(--brick-on-primary)',
      numberColor: 'var(--brick-text)',
    },
  );

  const copyId = () => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(supportWechatId).catch(() => {});
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div
      className={`${visibilityClassName(visibility)} sticky bottom-0 z-30 w-full px-4 py-3`}
      style={{
        backgroundColor: 'color-mix(in srgb, var(--brick-surface) 94%, transparent)',
        backdropFilter: 'blur(12px)',
        borderTop: '1px solid var(--brick-border)',
      }}
    >
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline gap-2 overflow-hidden tabular-nums">
            <span
              className="truncate whitespace-nowrap text-lg font-extrabold tracking-tight sm:text-xl"
              style={{ color: colors.numberColor }}
            >
              {priceText}
            </span>
            {originalPriceText && (
              <span
                className="shrink-0 whitespace-nowrap text-xs line-through"
                style={{ color: 'var(--brick-text-muted)' }}
              >
                {originalPriceText}
              </span>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {supportButtonText && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setOpen(true)}
              className="h-9 px-3.5 text-xs sm:text-sm"
            >
              <MessageCircle className="h-3.5 w-3.5 shrink-0" />
              <span>{supportButtonText}</span>
            </Button>
          )}

          <BrickLink
            href={ctaUrl || '#lead-form'}
            linkFieldPath="ctaUrl"
            data-brick-cta="true"
            className="inline-flex h-9 shrink-0 items-center justify-center whitespace-nowrap px-5 text-xs font-bold transition-opacity hover:opacity-90 sm:px-6 sm:text-sm"
            style={{
              backgroundColor: colors.buttonBg,
              color: colors.buttonText,
              borderRadius: 'var(--brick-radius)',
            }}
          >
            {ctaText}
          </BrickLink>
        </div>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent maxWidthClass="max-w-[360px]">
          <DialogHeader className="pt-1">
            <DialogTitle>{supportTitle}</DialogTitle>
            <DialogDescription>{supportNote}</DialogDescription>
          </DialogHeader>

          <div
            className="mt-5 flex items-center justify-between gap-3 px-4 py-3"
            style={{
              backgroundColor: 'var(--brick-surface-elevated)',
              borderRadius: 'var(--brick-radius)',
              border: '1px solid var(--brick-border)',
            }}
          >
            <span className="truncate font-mono text-sm font-bold" style={{ color: 'var(--brick-text)' }}>
              {supportWechatId}
            </span>
            <Button
              type="button"
              size="sm"
              onClick={copyId}
              style={{
                backgroundColor: colors.buttonBg,
                color: colors.buttonText,
              }}
            >
              {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copied ? '已复制' : '复制微信号'}</span>
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
};
