import React, { createContext, useContext, useMemo } from 'react';
import { StyleProvider } from '@ant-design/cssinjs';
import { ConfigProvider, theme as antdTheme } from 'antd';
import {
  generateSafeThemeFromSeed,
  themeToAntdToken,
  themeToCssVariables,
  type BrandThemeTokens,
} from '@brick/spec';

const BrandThemeContext = createContext<BrandThemeTokens>(generateSafeThemeFromSeed({}));

export function useBrandTheme(): BrandThemeTokens {
  return useContext(BrandThemeContext);
}

export interface BrandThemeProviderProps {
  theme: BrandThemeTokens;
  /**
   * Pass the iframe's document.head when rendering inside Puck's iframe
   * so Ant Design cssinjs styles inject directly into the iframe instead of the parent window.
   */
  styleContainer?: HTMLElement | ShadowRoot;
  popupContainer?: HTMLElement;
  className?: string;
  children: React.ReactNode;
}

export const BrandThemeProvider: React.FC<BrandThemeProviderProps> = ({
  theme,
  styleContainer,
  popupContainer,
  className,
  children,
}) => {
  const cssVars = useMemo(() => themeToCssVariables(theme), [theme]);
  const antdTokens = useMemo(() => themeToAntdToken(theme), [theme]);

  const inner = (
    <ConfigProvider
      theme={{
        algorithm: theme.mode === 'dark' ? antdTheme.darkAlgorithm : antdTheme.defaultAlgorithm,
        token: antdTokens,
      }}
      getPopupContainer={(trigger) => popupContainer ?? trigger?.ownerDocument?.body ?? document.body}
    >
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
        </div>
      </BrandThemeContext.Provider>
    </ConfigProvider>
  );

  if (styleContainer) {
    return (
      <StyleProvider container={styleContainer} hashPriority="high">
        {inner}
      </StyleProvider>
    );
  }

  return <StyleProvider hashPriority="high">{inner}</StyleProvider>;
};
