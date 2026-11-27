import React, { useState } from 'react';
import { Button, Modal } from 'antd';
import { Check, Copy, MessageCircle } from 'lucide-react';
import { resolveBrickColors, visibilityClassName } from '@brick/spec';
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
    { buttonBg: 'var(--brick-primary)', buttonText: 'var(--brick-on-primary)', numberColor: 'var(--brick-text)' },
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
            <span className="truncate whitespace-nowrap text-lg font-extrabold tracking-tight sm:text-xl" style={{ color: colors.numberColor }}>
              {priceText}
            </span>
            {originalPriceText && (
              <span className="shrink-0 whitespace-nowrap text-xs line-through" style={{ color: 'var(--brick-text-muted)' }}>
                {originalPriceText}
              </span>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {supportButtonText && (
            <button
              type="button"
              onClick={() => setOpen(true)}
              className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap px-3.5 py-2 text-xs font-semibold transition-colors sm:text-sm"
              style={{
                backgroundColor: 'var(--brick-surface-elevated)',
                color: 'var(--brick-text)',
                border: '1px solid var(--brick-border)',
                borderRadius: 'var(--brick-radius)',
                cursor: 'pointer',
              }}
            >
              <MessageCircle className="h-3.5 w-3.5 shrink-0" />
              <span>{supportButtonText}</span>
            </button>
          )}

          <a
            href={ctaUrl || '#lead-form'}
            className="inline-flex shrink-0 items-center justify-center whitespace-nowrap px-5 py-2 text-xs font-bold transition-opacity hover:opacity-90 sm:px-6 sm:text-sm"
            style={{
              backgroundColor: colors.buttonBg,
              color: colors.buttonText,
              borderRadius: 'var(--brick-radius)',
            }}
          >
            {ctaText}
          </a>
        </div>
      </div>

      <Modal open={open} onCancel={() => setOpen(false)} footer={null} centered width={360}>
        <div className="py-3 text-center">
          <h3 className="text-lg font-bold" style={{ color: 'var(--brick-text)' }}>
            {supportTitle}
          </h3>
          <p className="mt-2 text-sm leading-relaxed" style={{ color: 'var(--brick-text-muted)' }}>
            {supportNote}
          </p>

          <div
            className="mt-4 flex items-center justify-between px-4 py-3"
            style={{
              backgroundColor: 'var(--brick-surface-elevated)',
              borderRadius: 'var(--brick-radius)',
              border: '1px solid var(--brick-border)',
            }}
          >
            <span className="font-mono text-sm font-bold" style={{ color: 'var(--brick-text)' }}>
              {supportWechatId}
            </span>
            <Button
              size="small"
              type="primary"
              icon={copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              onClick={copyId}
            >
              {copied ? '已复制' : '复制微信号'}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
