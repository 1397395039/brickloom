import React from 'react';
import { Collapse } from 'antd';
import { ChevronDown } from 'lucide-react';
import { resolveBrickColors, visibilityClassName } from '@brick/spec';
import type { FaqAccordionProps } from './schema.js';

const renderExpandIcon = ({ isActive }: { isActive?: boolean }) => (
  <ChevronDown
    className={`h-4 w-4 transition-transform duration-200 ${isActive ? 'rotate-180' : ''}`}
    style={{ color: 'var(--brick-text-muted)' }}
  />
);

export const FaqAccordion: React.FC<FaqAccordionProps> = ({
  visibility,
  buttonBgColor,
  buttonTextColor,
  numberColor,
  title,
  subtitle,
  faqs,
}) => {
  const colors = resolveBrickColors(
    { buttonBgColor, buttonTextColor, numberColor },
    { numberColor: 'var(--brick-text-muted)' },
  );

  const items = faqs.map((faq, idx) => ({
    key: String(idx),
    label: (
      <span className="inline-flex items-baseline gap-2.5 text-[15px] font-semibold tracking-tight" style={{ color: 'var(--brick-text)' }}>
        <span className="font-mono text-xs font-bold tabular-nums" style={{ color: colors.numberColor }}>
          {String(idx + 1).padStart(2, '0')}
        </span>
        <span>{faq.question}</span>
      </span>
    ),
    children: (
      <p className="m-0 pb-2 text-sm leading-[1.7]" style={{ color: 'var(--brick-text-muted)' }}>
        {faq.answer}
      </p>
    ),
  }));

  return (
    <section
      id="faq"
      className={`${visibilityClassName(visibility)} py-14 sm:py-20`}
      style={{ backgroundColor: 'var(--brick-surface)' }}
    >
      <div className="mx-auto grid max-w-6xl grid-cols-1 gap-8 px-5 sm:px-8 lg:grid-cols-12 lg:gap-12">
        <div className="lg:col-span-4">
          <h2
            className="text-2xl font-bold tracking-[-0.025em] sm:text-3xl"
            style={{ fontFamily: 'var(--brick-font-display)', color: 'var(--brick-text)' }}
          >
            {title}
          </h2>
          {subtitle && (
            <p className="mt-2.5 text-sm leading-relaxed" style={{ color: 'var(--brick-text-muted)' }}>
              {subtitle}
            </p>
          )}
        </div>

        <div
          className="lg:col-span-8"
          style={{
            borderTop: '1px solid var(--brick-border)',
            borderBottom: '1px solid var(--brick-border)',
          }}
        >
          <Collapse
            bordered={false}
            defaultActiveKey={['0']}
            expandIconPosition="end"
            expandIcon={renderExpandIcon}
            items={items}
            style={{ backgroundColor: 'transparent' }}
          />
        </div>
      </div>
    </section>
  );
};
