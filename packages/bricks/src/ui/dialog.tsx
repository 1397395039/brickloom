import React from 'react';
import { Dialog as BaseDialog } from '@base-ui/react/dialog';
import { X } from 'lucide-react';
import { themeToCssVariables } from '@brick/spec';
import { useBrandPortalContainer, useBrandTheme } from '../theme/BrandThemeProvider.js';
import { cn } from './utils.js';

export const Dialog = BaseDialog.Root;
export const DialogTrigger = BaseDialog.Trigger;
export const DialogClose = BaseDialog.Close;

export interface DialogContentProps
  extends Omit<React.ComponentPropsWithoutRef<typeof BaseDialog.Popup>, 'children'> {
  children: React.ReactNode;
  showCloseButton?: boolean;
  maxWidthClass?: string;
}

export const DialogContent = React.forwardRef<HTMLDivElement, DialogContentProps>(
  ({ className, children, showCloseButton = true, maxWidthClass = 'max-w-[400px]', style, ...props }, ref) => {
    const portalContainer = useBrandPortalContainer();
    const theme = useBrandTheme();
    const themeVars = React.useMemo(() => themeToCssVariables(theme), [theme]);

    return (
      <BaseDialog.Portal container={portalContainer}>
        <BaseDialog.Backdrop
          className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[3px] transition-opacity duration-200 data-[ending-style]:opacity-0 data-[starting-style]:opacity-0"
        />
        <BaseDialog.Viewport className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <BaseDialog.Popup
            ref={ref}
            className={cn(
              'relative w-full border border-[var(--brick-border)] bg-[var(--brick-surface)] p-6 text-[var(--brick-text)] shadow-[0_24px_60px_-16px_rgba(0,0,0,0.32)] transition-[opacity,transform] duration-200 outline-none data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0',
              maxWidthClass,
              className,
            )}
            style={{
              ...(themeVars as React.CSSProperties),
              borderRadius: 'var(--brick-radius-lg)',
              fontFamily: 'var(--brick-font-body)',
              ...style,
            }}
            {...props}
          >
            {showCloseButton && (
              <BaseDialog.Close
                aria-label="关闭弹窗"
                className="absolute right-3.5 top-3.5 inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-[var(--brick-text-muted)] transition-colors hover:bg-[var(--brick-surface-elevated)] hover:text-[var(--brick-text)] focus-visible:ring-2 focus-visible:ring-[var(--brick-primary)] focus-visible:outline-none"
              >
                <X className="h-4 w-4" />
              </BaseDialog.Close>
            )}
            {children}
          </BaseDialog.Popup>
        </BaseDialog.Viewport>
      </BaseDialog.Portal>
    );
  },
);
DialogContent.displayName = 'DialogContent';

export const DialogHeader: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({
  className,
  ...props
}) => <div className={cn('flex flex-col gap-1.5 text-center', className)} {...props} />;

export const DialogTitle = React.forwardRef<
  HTMLHeadingElement,
  React.ComponentPropsWithoutRef<typeof BaseDialog.Title>
>(({ className, style, ...props }, ref) => (
  <BaseDialog.Title
    ref={ref}
    className={cn('text-lg font-bold tracking-tight text-[var(--brick-text)]', className)}
    style={{ fontFamily: 'var(--brick-font-display)', ...style }}
    {...props}
  />
));
DialogTitle.displayName = 'DialogTitle';

export const DialogDescription = React.forwardRef<
  HTMLParagraphElement,
  React.ComponentPropsWithoutRef<typeof BaseDialog.Description>
>(({ className, ...props }, ref) => (
  <BaseDialog.Description
    ref={ref}
    className={cn('text-sm leading-relaxed text-[var(--brick-text-muted)]', className)}
    {...props}
  />
));
DialogDescription.displayName = 'DialogDescription';

export const DialogFooter: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({
  className,
  ...props
}) => <div className={cn('mt-5 flex items-center justify-center gap-2', className)} {...props} />;
