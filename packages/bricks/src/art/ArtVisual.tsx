import React, { createContext, useContext } from 'react';

export const AssetRegistryContext = createContext<ReadonlyMap<string, string>>(new Map());

export function useAssetRegistry(): ReadonlyMap<string, string> {
  return useContext(AssetRegistryContext);
}

interface ArtVisualProps {
  src?: string;
  alt: string;
  className?: string;
  aspectClass?: string;
  priority?: boolean;
}

/**
 * Maps every built-in `art://` token to real art-directed commercial studio photography
 * stored in `/assets/campaigns/` (zero cheap geometric SVG placeholders).
 */
export const ART_PHOTO_MAP: Record<string, string> = {
  'art://coffee-roast': '/assets/campaigns/hero-coffee.jpg',
  'art://promo-burst': '/assets/campaigns/hero-coffee.jpg',
  'art://minimal-arch': '/assets/campaigns/product-drip-box.jpg',
  'art://gift-box': '/assets/campaigns/product-drip-box.jpg',
  'art://bakery-warm': '/assets/campaigns/product-beans.jpg',
  'art://studio-product': '/assets/campaigns/product-coldbrew.jpg',
  'art://botanical-tea': '/assets/campaigns/hero-tea.jpg',
  'art://tech-wave': '/assets/campaigns/hero-audio.jpg',
};

export function resolveVisualSrc(src?: string, assetMap?: ReadonlyMap<string, string>): string {
  const trimmed = (src ?? '').trim();
  const assetBase =
    typeof globalThis !== 'undefined' && typeof (globalThis as any).__BRICK_ASSET_BASE__ === 'string'
      ? String((globalThis as any).__BRICK_ASSET_BASE__)
      : '';
  const normalizePath = (p: string) => {
    if (!p.startsWith('/assets/')) return p;
    if (assetBase) return `${assetBase.replace(/\/+$/, '')}${p}`;
    if (
      typeof window !== 'undefined' &&
      window.location?.origin &&
      /^https?:\/\//i.test(window.location.origin)
    ) {
      return `${window.location.origin}${p}`;
    }
    return p;
  };

  if (!trimmed) return normalizePath(ART_PHOTO_MAP['art://coffee-roast']!);
  if (trimmed.startsWith('asset://')) {
    const id = trimmed.slice('asset://'.length);
    const hit = assetMap?.get(id);
    if (hit) return hit;
    return normalizePath(ART_PHOTO_MAP['art://coffee-roast']!);
  }
  if (trimmed.startsWith('art://')) {
    return normalizePath(ART_PHOTO_MAP[trimmed] ?? ART_PHOTO_MAP['art://coffee-roast']!);
  }
  return normalizePath(trimmed);
}

export const ArtVisual: React.FC<ArtVisualProps> = ({
  src,
  alt,
  className = '',
  aspectClass = 'aspect-[4/3]',
  priority = false,
}) => {
  const assetMap = useAssetRegistry();
  const resolvedSrc = resolveVisualSrc(src, assetMap);
  const [failedSrc, setFailedSrc] = React.useState<string | null>(null);
  const isBroken = failedSrc === resolvedSrc;

  return (
    <div
      className={`relative overflow-hidden ${aspectClass} ${className}`}
      style={{ backgroundColor: 'var(--brick-surface-elevated)' }}
    >
      {isBroken ? (
        <div
          className="flex h-full w-full flex-col items-center justify-center gap-1.5 px-4 text-center"
          style={{
            background:
              'linear-gradient(135deg, var(--brick-primary-tint) 0%, var(--brick-surface-elevated) 100%)',
            color: 'var(--brick-text-muted)',
          }}
        >
          <span className="text-xs font-semibold" style={{ color: 'var(--brick-text)' }}>
            {alt || '活动主视觉'}
          </span>
          <span className="text-[11px] opacity-75">图片加载失败，已切换占位视图</span>
        </div>
      ) : (
        <img
          src={resolvedSrc}
          alt={alt}
          loading={priority ? 'eager' : 'lazy'}
          fetchPriority={priority ? 'high' : undefined}
          decoding="async"
          onError={() => setFailedSrc(resolvedSrc)}
          className="h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.03]"
        />
      )}
    </div>
  );
};
