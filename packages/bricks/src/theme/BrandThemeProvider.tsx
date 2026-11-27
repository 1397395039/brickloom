import React, { createContext, useContext, useMemo, useState } from 'react';
import {
  generateSafeThemeFromSeed,
  themeToCssVariables,
  type BrandThemeTokens,
} from '@brick/spec';

const BrandThemeContext = createContext<BrandThemeTokens>(generateSafeThemeFromSeed({}));
const BrandPortalContainerContext = createContext<HTMLElement | null>(null);

export function useBrandTheme(): BrandThemeTokens {
  return useContext(BrandThemeContext);
}

/**
 * Returns the active portal mount container inside the themed Brick root (works seamlessly
 * inside Puck's iframe document while inheriting every `--brick-*` and Shadcn CSS variable).
 */
export function useBrandPortalContainer(): HTMLElement | null {
  return useContext(BrandPortalContainerContext);
}

export interface BrandThemeProviderProps {
  theme: BrandThemeTokens;
  /**
   * Optional explicit mount target for Base UI portals (`Dialog.Portal`, `Popover.Portal`, etc.).
   * Defaults to an internal portal host mounted inside the themed root container.
   */
  popupContainer?: HTMLElement | null;
  /** @deprecated No longer needed after migrating from CSS-in-JS to Tailwind + Base UI. */
  styleContainer?: HTMLElement | ShadowRoot;
  className?: string;
  children: React.ReactNode;
}

export const BrandThemeProvider: React.FC<BrandThemeProviderProps> = ({
  theme,
  popupContainer,
  className,
  children,
}) => {
  const cssVars = useMemo(() => themeToCssVariables(theme), [theme]);
  const [internalPortalEl, setInternalPortalEl] = useState<HTMLDivElement | null>(null);
  const effectivePortal = internalPortalEl ?? popupContainer ?? null;

  return (
    <BrandPortalContainerContext.Provider value={effectivePortal}>
      <BrandThemeContext.Provider value={theme}>
        <div
          data-brick-root="true"
          data-brick-mode={theme.mode}
          data-brick-preset={theme.preset}
          className={className}
          style={{
            ...(cssVars as React.CSSProperties),
            backgroundColor: 'var(--brick-surface)',
            color: 'var(--brick-text)',
            fontFamily: 'var(--brick-font-body)',
            minHeight: '100%',
            WebkitFontSmoothing: 'antialiased',
          }}
        >
          {children}
          <div ref={setInternalPortalEl} data-brick-portal-host="true" />
        </div>
      </BrandThemeContext.Provider>
    </BrandPortalContainerContext.Provider>
  );
};
