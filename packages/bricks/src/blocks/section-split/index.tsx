import React from 'react';
import { visibilityClassName } from '@brick/spec';
import type { SectionSplitProps } from './schema.js';

export const SectionSplit: React.FC<SectionSplitProps> = ({
  visibility,
  ratio,
  gapPx,
  leftSlot: LeftSlot,
  rightSlot: RightSlot,
}) => {
  const leftCols = ratio === '60-40' ? 'lg:col-span-7' : ratio === '40-60' ? 'lg:col-span-5' : 'lg:col-span-6';
  const rightCols = ratio === '60-40' ? 'lg:col-span-5' : ratio === '40-60' ? 'lg:col-span-7' : 'lg:col-span-6';

  return (
    <section
      className={`${visibilityClassName(visibility)} py-6 sm:py-10`}
      style={{ backgroundColor: 'var(--brick-surface)' }}
    >
      <div
        className="mx-auto grid max-w-6xl grid-cols-1 px-5 sm:px-8 lg:grid-cols-12"
        style={{ gap: `${gapPx ?? 24}px` }}
      >
        <div className={leftCols}>{LeftSlot ? <LeftSlot /> : null}</div>
        <div className={rightCols}>{RightSlot ? <RightSlot /> : null}</div>
      </div>
    </section>
  );
};
