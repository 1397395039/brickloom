import React from 'react';
import { Field as BaseField } from '@base-ui/react/field';
import { Form as BaseForm } from '@base-ui/react/form';
import { cn } from './utils.js';

export const Form = BaseForm;

export const Field = React.forwardRef<
  HTMLDivElement,
  React.ComponentPropsWithoutRef<typeof BaseField.Root>
>(({ className, ...props }, ref) => (
  <BaseField.Root ref={ref} className={cn('flex flex-col gap-1.5', className)} {...props} />
));
Field.displayName = 'Field';

export const FieldLabel = React.forwardRef<
  HTMLLabelElement,
  React.ComponentPropsWithoutRef<typeof BaseField.Label>
>(({ className, ...props }, ref) => (
  <BaseField.Label
    ref={ref}
    className={cn('text-[13px] font-semibold tracking-tight text-[var(--brick-text)]', className)}
    {...props}
  />
));
FieldLabel.displayName = 'FieldLabel';

export const FieldControl = React.forwardRef<
  HTMLInputElement,
  React.ComponentPropsWithoutRef<typeof BaseField.Control>
>(({ className, style, ...props }, ref) => (
  <BaseField.Control
    ref={ref}
    className={cn(
      'flex h-11 w-full border border-[var(--brick-border)] bg-[var(--brick-surface)] px-3.5 py-2 text-sm text-[var(--brick-text)] transition-colors outline-none placeholder:text-[var(--brick-text-muted)]/70 focus-visible:border-[var(--brick-primary)] focus-visible:ring-2 focus-visible:ring-[var(--brick-primary)]/20 disabled:cursor-not-allowed disabled:opacity-50 data-[invalid]:border-red-500 data-[invalid]:focus-visible:ring-red-500/20',
      className,
    )}
    style={{ borderRadius: 'var(--brick-radius)', ...style }}
    {...props}
  />
));
FieldControl.displayName = 'FieldControl';

export const FieldDescription = React.forwardRef<
  HTMLParagraphElement,
  React.ComponentPropsWithoutRef<typeof BaseField.Description>
>(({ className, ...props }, ref) => (
  <BaseField.Description
    ref={ref}
    className={cn('text-xs text-[var(--brick-text-muted)]', className)}
    {...props}
  />
));
FieldDescription.displayName = 'FieldDescription';

export const FieldError = React.forwardRef<
  HTMLDivElement,
  React.ComponentPropsWithoutRef<typeof BaseField.Error>
>(({ className, ...props }, ref) => (
  <BaseField.Error
    ref={ref}
    className={cn('text-xs font-medium text-red-600 dark:text-red-400', className)}
    {...props}
  />
));
FieldError.displayName = 'FieldError';
