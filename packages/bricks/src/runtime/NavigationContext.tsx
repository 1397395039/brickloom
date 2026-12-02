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

export const BrickBlockIdContext = createContext<string | undefined>(undefined);

export const BrickBlockIdProvider: React.FC<{
  blockId?: string;
  children: React.ReactNode;
}> = ({ blockId, children }) => (
  <BrickBlockIdContext.Provider value={blockId}>{children}</BrickBlockIdContext.Provider>
);

export function useBrickBlockId(): string | undefined {
  return useContext(BrickBlockIdContext);
}

export const BrickNavigationProvider: React.FC<{
  value: BrickNavigationContextValue;
  children: React.ReactNode;
}> = ({ value, children }) => (
  <BrickNavigationContext.Provider value={value}>{children}</BrickNavigationContext.Provider>
);

export function useBrickNavigation(): BrickNavigationContextValue {
  return useContext(BrickNavigationContext);
}

/**
 * Smoothly scrolls a document (or optional scroll container) to a target block by
 * matching `[data-brick-id="<blockId>"]` or `#<blockId>`. Returns true if found.
 */
export function scrollDocumentToBrickBlock(
  doc: Document | null | undefined,
  blockId?: string | null,
  scrollContainer?: HTMLElement | null,
): boolean {
  const cleanId = (blockId ?? '').trim().replace(/^#+/, '');
  if (!doc || !cleanId) return false;
  const escaped =
    typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
      ? CSS.escape(cleanId)
      : cleanId.replace(/["\\]/g, '\\$&');
  const el =
    (scrollContainer?.querySelector(`[data-brick-id="${escaped}"]`) as HTMLElement | null) ??
    (doc.querySelector(`[data-brick-id="${escaped}"]`) as HTMLElement | null) ??
    doc.getElementById(cleanId);
  if (!el) return false;
  el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  return true;
}

export interface BrickLinkProps extends React.AnchorHTMLAttributes<HTMLAnchorElement> {
  href?: string;
  /** Prop fieldPath on the owning brick (e.g. 'ctaUrl', 'products[0].buyUrl', 'links[1].linkUrl') */
  linkFieldPath?: string;
  /** Optional explicit owning brick id override (falls back to BrickBlockIdContext) */
  blockId?: string;
}

/**
 * Unified CTA / Navigation link primitive used across all Brickloom blocks:
 * - In editMode: prevents accidental navigation while preserving block selection.
 * - Exposes `data-brick-link-field` & `data-brick-block-id` for prototype canvas anchoring & drag-wiring.
 * - In interactive / preview / C-end runtime: intercepts `page://<id>`, `page://<id>#<blockId>`,
 *   `page://__back__`, and matching `/slug` paths via BrickNavigationContext, smooth-scrolls
 *   `#anchor` / `#<blockId>` links, and opens external `https://` links safely in a new tab.
 */
export const BrickLink: React.FC<BrickLinkProps> = ({
  href = '',
  linkFieldPath,
  blockId: explicitBlockId,
  onClick,
  target,
  rel,
  children,
  ...rest
}) => {
  const nav = useBrickNavigation();
  const contextBlockId = useBrickBlockId();
  const resolvedBlockId = explicitBlockId ?? contextBlockId;
  const parsed = parseBrickLinkTarget(href);

  let resolvedHref = href || '#';
  if (parsed.kind === 'page') {
    const matched = nav.pages.find((p) => p.id === parsed.pageId);
    const base = matched ? `#${matched.slug === '/' ? '/' : matched.slug}` : `#/${parsed.pageId}`;
    resolvedHref = parsed.targetBlockId
      ? `${base}?block=${encodeURIComponent(parsed.targetBlockId)}`
      : base;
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
      if (anchorId && scrollDocumentToBrickBlock(ownerDoc, anchorId)) {
        e.preventDefault();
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
      data-brick-link-field={linkFieldPath}
      data-brick-block-id={resolvedBlockId}
      data-brick-page-target={parsed.kind === 'page' ? parsed.pageId : undefined}
      data-brick-target-block={
        parsed.kind === 'page'
          ? parsed.targetBlockId
          : parsed.kind === 'anchor'
            ? parsed.anchor.slice(1)
            : undefined
      }
    >
      {children}
    </a>
  );
};
