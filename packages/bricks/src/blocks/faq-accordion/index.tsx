import React from 'react';
import { resolveBrickColors, visibilityClassName } from '@brick/spec';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '../../ui/index.js';
import type { FaqAccordionProps } from './schema.js';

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
          <Accordion defaultValue={['0']} multiple={false}>
            {faqs.map((faq, idx) => (
              <AccordionItem key={`${faq.question}-${idx}`} value={String(idx)}>
                <AccordionTrigger>
                  <span
                    className="font-mono text-xs font-bold tabular-nums"
                    style={{ color: colors.numberColor }}
                  >
                    {String(idx + 1).padStart(2, '0')}
                  </span>
                  <span className="min-w-0 flex-1">{faq.question}</span>
                </AccordionTrigger>
                <AccordionContent>
                  <p className="m-0 pl-7">{faq.answer}</p>
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </div>
      </div>
    </section>
  );
};
