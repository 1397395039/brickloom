import React from 'react';
import { Accordion as BaseAccordion } from '@base-ui/react/accordion';
import { ChevronDown } from 'lucide-react';
import { cn } from './utils.js';

export const Accordion = BaseAccordion.Root;

export const AccordionItem = React.forwardRef<
  HTMLDivElement,
  React.ComponentPropsWithoutRef<typeof BaseAccordion.Item>
>(({ className, ...props }, ref) => (
  <BaseAccordion.Item
    ref={ref}
    className={cn('border-b border-[var(--brick-border)] last:border-b-0', className)}
    {...props}
  />
));
AccordionItem.displayName = 'AccordionItem';

export const AccordionTrigger = React.forwardRef<
  HTMLButtonElement,
  React.ComponentPropsWithoutRef<typeof BaseAccordion.Trigger>
>(({ className, children, ...props }, ref) => (
  <BaseAccordion.Header className="m-0 flex">
    <BaseAccordion.Trigger
      ref={ref}
      className={cn(
        'group flex w-full cursor-pointer items-center justify-between gap-4 py-4 text-left text-[15px] font-semibold tracking-tight text-[var(--brick-text)] transition-colors outline-none hover:opacity-80 focus-visible:ring-2 focus-visible:ring-[var(--brick-primary)] focus-visible:ring-inset',
        className,
      )}
      {...props}
    >
      <span className="flex min-w-0 flex-1 items-baseline gap-3">{children}</span>
      <ChevronDown
        className="h-4 w-4 shrink-0 text-[var(--brick-text-muted)] transition-transform duration-200 ease-out group-data-[panel-open]:rotate-180"
        aria-hidden="true"
      />
    </BaseAccordion.Trigger>
  </BaseAccordion.Header>
));
AccordionTrigger.displayName = 'AccordionTrigger';

export const AccordionContent = React.forwardRef<
  HTMLDivElement,
  React.ComponentPropsWithoutRef<typeof BaseAccordion.Panel>
>(({ className, children, ...props }, ref) => (
  <BaseAccordion.Panel
    ref={ref}
    className={cn(
      'h-[var(--accordion-panel-height)] overflow-hidden text-sm leading-[1.7] text-[var(--brick-text-muted)] transition-[height,opacity] duration-200 ease-out data-[ending-style]:h-0 data-[ending-style]:opacity-0 data-[starting-style]:h-0 data-[starting-style]:opacity-0',
      className,
    )}
    {...props}
  >
    <div className="pb-4 pt-0.5">{children}</div>
  </BaseAccordion.Panel>
));
AccordionContent.displayName = 'AccordionContent';
