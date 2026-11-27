import React from 'react';
import { Button as BaseButton } from '@base-ui/react/button';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from './utils.js';

export const buttonVariants = cva(
  'inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 whitespace-nowrap font-semibold tracking-tight transition-[opacity,background-color,border-color,color,transform] duration-150 outline-none select-none focus-visible:ring-2 focus-visible:ring-[var(--brick-primary)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--brick-surface)] active:scale-[0.985] disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        default:
          'bg-[var(--brick-primary)] text-[var(--brick-on-primary)] hover:opacity-90',
        secondary:
          'bg-[var(--brick-surface-elevated)] text-[var(--brick-text)] border border-[var(--brick-border)] hover:opacity-85',
        outline:
          'bg-transparent text-[var(--brick-text)] border border-[var(--brick-border)] hover:bg-[var(--brick-surface-elevated)]',
        ghost:
          'bg-transparent text-[var(--brick-text)] hover:bg-[var(--brick-surface-elevated)]',
        link:
          'bg-transparent text-[var(--brick-primary)] underline-offset-4 hover:underline',
      },
      size: {
        sm: 'h-8 px-3 text-xs',
        default: 'h-10 px-5 text-sm',
        lg: 'h-12 px-6 text-[15px]',
        icon: 'h-9 w-9 p-0',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
);

export interface ButtonProps
  extends React.ComponentPropsWithoutRef<typeof BaseButton>,
    VariantProps<typeof buttonVariants> {}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, style, ...props }, ref) => (
    <BaseButton
      ref={ref}
      className={cn(buttonVariants({ variant, size }), className)}
      style={{ borderRadius: 'var(--brick-radius)', ...style }}
      {...props}
    />
  ),
);
Button.displayName = 'Button';
