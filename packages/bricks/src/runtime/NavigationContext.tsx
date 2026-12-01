import React, { createContext, useContext } from 'react';
import {
  parseBrickLinkTarget,
  type BrickLinkTarget,
  type SitePageSummary,
} from '@brick/spec';

export interface BrickNavigationContextValue {
  activePageId?: string;
  pages: readonly SitePageSummary[];
  editMode: boolean;
  navigate?: (target: BrickLinkTarget, rawHref: string) => void;
}

const DEFAULT_NAV: BrickNavigationContextValue = {
  pages: [],
  editMode: false,
};

export const BrickNavigationContext = createContext<BrickNavigationContextValue>(DEFAULT_NAV);

export const BrickNavigationProvider: React.FC<{
  value: BrickNavigationContextValue;
  children: React.ReactNode;
}> = ({ value, children }) => (
  <BrickNavigationContext.Provider value={value}>{children}</BrickNavigationContext.Provider>
);

export function useBrickNavigation(): BrickNavigationContextValue {
  return useContext(BrickNavigationContext);
}

export interface BrickLinkProps extends React.AnchorHTMLAttributes<HTMLAnchorElement> {
  href?: string;
}

/**
 * Unified CTA / Navigation link primitive used across all Brickloom blocks:
 * - In editMode: prevents accidental navigation while preserving block selection.
 * - In interactive / preview / C-end runtime: intercepts `page://<id>`, `page://__back__`,
 *   and matching `/slug` paths via BrickNavigationContext, smooth-scrolls `#anchor` links,
 *   and opens external `https://` links safely in a new tab.
 */
export const BrickLink: React.FC<BrickLinkProps> = ({
  href = '',
  onClick,
  target,
  rel,
  children,
  ...rest
}) => {
  const nav = useBrickNavigation();
  const parsed = parseBrickLinkTarget(href);

  let resolvedHref = href || '#';
  if (parsed.kind === 'page') {
    const matched = nav.pages.find((p) => p.id === parsed.pageId);
    resolvedHref = matched ? `#${matched.slug === '/' ? '/' : matched.slug}` : `#/${parsed.pageId}`;
  } else if (parsed.kind === 'back') {
    resolvedHref = '#back';
  }

  const isExternal = parsed.kind === 'external' && /^https?:\/\//i.test(parsed.url);
  const effectiveTarget = target ?? (isExternal ? '_blank' : undefined);
  const effectiveRel = rel ?? (effectiveTarget === '_blank' ? 'noopener noreferrer' : undefined);

  const handleClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    onClick?.(e);
    if (e.defaultPrevented) return;

    if (nav.editMode) {
      e.preventDefault();
      return;
    }

    if (parsed.kind === 'empty') {
      e.preventDefault();
      return;
    }

    if (parsed.kind === 'page' || parsed.kind === 'back') {
      if (nav.navigate) {
        e.preventDefault();
        nav.navigate(parsed, href);
      }
      return;
    }

    if (parsed.kind === 'path') {
      const matched = nav.pages.find((p) => p.slug === parsed.path);
      if (matched && nav.navigate) {
        e.preventDefault();
        nav.navigate({ kind: 'page', pageId: matched.id }, href);
      }
      return;
    }

    if (parsed.kind === 'anchor') {
      const ownerDoc = e.currentTarget.ownerDocument;
      const anchorId = parsed.anchor.slice(1);
      if (anchorId && ownerDoc) {
        const el = ownerDoc.getElementById(anchorId);
        if (el) {
          e.preventDefault();
          el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      }
    }
  };

  return (
    <a
      {...rest}
      href={resolvedHref}
      target={effectiveTarget}
      rel={effectiveRel}
      onClick={handleClick}
      data-brick-link-kind={parsed.kind}
      data-brick-page-target={parsed.kind === 'page' ? parsed.pageId : undefined}
    >
      {children}
    </a>
  );
};
