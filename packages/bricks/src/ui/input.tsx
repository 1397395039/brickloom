import React from 'react';
import { Input as BaseInput } from '@base-ui/react/input';
import { cn } from './utils.js';

export type InputProps = React.ComponentPropsWithoutRef<typeof BaseInput>;

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, style, ...props }, ref) => (
    <BaseInput
      ref={ref}
      className={cn(
        'flex h-11 w-full border border-[var(--brick-border)] bg-[var(--brick-surface)] px-3.5 py-2 text-sm text-[var(--brick-text)] transition-colors outline-none placeholder:text-[var(--brick-text-muted)]/70 focus-visible:border-[var(--brick-primary)] focus-visible:ring-2 focus-visible:ring-[var(--brick-primary)]/20 disabled:cursor-not-allowed disabled:opacity-50 data-[invalid]:border-red-500 data-[invalid]:focus-visible:ring-red-500/20',
        className,
      )}
      style={{ borderRadius: 'var(--brick-radius)', ...style }}
      {...props}
    />
  ),
);
Input.displayName = 'Input';

export type TextareaProps = React.TextareaHTMLAttributes<HTMLTextAreaElement>;

export const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className, style, ...props }, ref) => (
    <textarea
      ref={ref}
      className={cn(
        'flex min-h-[92px] w-full resize-none border border-[var(--brick-border)] bg-[var(--brick-surface)] px-3.5 py-2.5 text-sm leading-relaxed text-[var(--brick-text)] transition-colors outline-none placeholder:text-[var(--brick-text-muted)]/70 focus-visible:border-[var(--brick-primary)] focus-visible:ring-2 focus-visible:ring-[var(--brick-primary)]/20 disabled:cursor-not-allowed disabled:opacity-50 data-[invalid]:border-red-500',
        className,
      )}
      style={{ borderRadius: 'var(--brick-radius)', ...style }}
      {...props}
    />
  ),
);
Textarea.displayName = 'Textarea';
