import React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from './utils.js';

export const badgeVariants = cva(
  'inline-flex items-center gap-1 whitespace-nowrap px-2.5 py-0.5 text-[11px] font-semibold tracking-tight transition-colors',
  {
    variants: {
      variant: {
        default: 'bg-[var(--brick-primary)] text-[var(--brick-on-primary)]',
        tint: 'bg-[var(--brick-primary-tint)] text-[var(--brick-primary)]',
        secondary:
          'bg-[var(--brick-surface-elevated)] text-[var(--brick-text)] border border-[var(--brick-border)]',
        outline: 'bg-transparent text-[var(--brick-text-muted)] border border-[var(--brick-border)]',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  },
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export const Badge: React.FC<BadgeProps> = ({ className, variant, style, ...props }) => (
  <span
    className={cn(badgeVariants({ variant }), className)}
    style={{ borderRadius: 'calc(var(--brick-radius) * 0.6)', ...style }}
    {...props}
  />
);
