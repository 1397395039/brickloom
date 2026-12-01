import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  buildExternalThemeBridgeVars,
  visibilityClassName,
  type BrickApiBinding,
  type BrickStyleConfig,
  type CustomBrickSpec,
  type GoogleApiData,
  type VisibilityMode,
} from '@brick/spec';
import { resolveVisualSrc, useAssetRegistry } from '../art/ArtVisual.js';
import { useRuntimeData } from '../runtime/RuntimeDataProvider.js';
import { useBrandPortalContainer, useBrandTheme } from '../theme/BrandThemeProvider.js';
import { ensureHostReactBridge } from './hostReactBridge.js';

const externalModuleCache = new Map<string, Promise<React.ComponentType<any>>>();

// Inline icon / affix props must NEVER render full-width 128px Puck DropZones!
const NON_DROPZONE_INLINE_SLOTS = new Set(['icon', 'thumb', 'avatar', 'prefix', 'suffix']);

const EXT_LAYOUT_HELPER_CSS = `
.brick-ext-pack-scope .arco-steps:not(.arco-steps-vertical) [data-puck-dropzone],
.brick-ext-pack-scope .ant-steps-horizontal [data-puck-dropzone] {
  display: flex !important;
  flex-direction: row !important;
  align-items: flex-start !important;
  width: 100% !important;
  gap: 16px !important;
}
.brick-ext-pack-scope .arco-steps:not(.arco-steps-vertical) [data-puck-dropzone] > *,
.brick-ext-pack-scope .ant-steps-horizontal [data-puck-dropzone] > * {
  flex: 1 1 0% !important;
  min-width: 0 !important;
}
.brick-ext-pack-scope .arco-steps-item .brick-ext-pack-scope {
  padding: 0 !important;
}
`;

function resolveRuntimeUrl(rawUrl: string): string {
  if (!rawUrl) return '';
  if (/^https?:\/\//i.test(rawUrl) || rawUrl.startsWith('blob:') || rawUrl.startsWith('data:')) {
    return rawUrl;
  }
  if (typeof window !== 'undefined' && window.location?.origin) {
    try {
      return new URL(rawUrl, window.location.href).href;
    } catch {
      return rawUrl;
    }
  }
  return rawUrl;
}

const INLINE_EXTERNAL_KEY = '__BRICK_INLINE_EXTERNAL__';

async function loadExternalComponentModule(esmUrl: string): Promise<React.ComponentType<any>> {
  const cached = externalModuleCache.get(esmUrl);
  if (cached) return cached;

  ensureHostReactBridge(typeof window !== 'undefined' ? window : null);

  const loader = (async () => {
    const inlineExtMap =
      typeof window !== 'undefined'
        ? ((window as unknown as Record<string, Record<string, string> | undefined>)[INLINE_EXTERNAL_KEY] ?? null)
        : null;

    let importTarget = resolveRuntimeUrl(esmUrl);
    let tempBlobUrl: string | null = null;

    if (inlineExtMap && typeof inlineExtMap[esmUrl] === 'string') {
      const blob = new Blob([inlineExtMap[esmUrl]!], { type: 'text/javascript' });
      tempBlobUrl = URL.createObjectURL(blob);
      importTarget = tempBlobUrl;
    }

    try {
      const mod = await import(/* @vite-ignore */ importTarget);
      const Comp = mod?.default ?? mod?.Component;
      if (typeof Comp !== 'function' && !(Comp && typeof Comp === 'object' && '$$typeof' in Comp)) {
        throw new Error(`模块未导出有效的 React 组件: ${esmUrl}`);
      }
      return Comp as React.ComponentType<any>;
    } finally {
      if (tempBlobUrl) {
        URL.revokeObjectURL(tempBlobUrl);
      }
    }
  })();

  externalModuleCache.set(esmUrl, loader);
  loader.catch(() => {
    externalModuleCache.delete(esmUrl);
  });
  return loader;
}

function ensureHelperCssInjected(doc: Document | null | undefined): void {
  if (!doc) return;
  if (!doc.head.querySelector('[data-brick-ext-helpers="true"]')) {
    const helperEl = doc.createElement('style');
    helperEl.setAttribute('data-brick-ext-helpers', 'true');
    helperEl.textContent = EXT_LAYOUT_HELPER_CSS;
    doc.head.appendChild(helperEl);
  }
}

function ensureStyleInjected(doc: Document | null | undefined, styleUrl: string): void {
  if (!doc || !styleUrl) return;
  ensureHelperCssInjected(doc);
  const attrVal = styleUrl;
  const existing = doc.head.querySelector(`[data-brick-ext-style="${CSS.escape(attrVal)}"]`);
  if (existing) return;

  const inlineExtMap =
    typeof window !== 'undefined'
      ? ((window as unknown as Record<string, Record<string, string> | undefined>)[INLINE_EXTERNAL_KEY] ?? null)
      : null;

  if (inlineExtMap && typeof inlineExtMap[styleUrl] === 'string') {
    const styleEl = doc.createElement('style');
    styleEl.setAttribute('data-brick-ext-style', attrVal);
    styleEl.textContent = inlineExtMap[styleUrl]!;
    doc.head.appendChild(styleEl);
    return;
  }

  const linkEl = doc.createElement('link');
  linkEl.rel = 'stylesheet';
  linkEl.href = resolveRuntimeUrl(styleUrl);
  linkEl.setAttribute('data-brick-ext-style', attrVal);
  doc.head.appendChild(linkEl);
}

export interface ExternalBrickHostProps {
  spec: CustomBrickSpec;
  props: Record<string, unknown>;
  componentData?: GoogleApiData | null;
  blockId?: string;
  mode?: 'edit' | 'preview';
}

/**
 * Renders an external npm React component directly inside Puck's React tree:
 * - Zero per-component iframe overhead
 * - Native compound child synthesis for `Steps` (`Steps.Step`), `Timeline` (`Timeline.Item`), etc.
 * - Full native Puck `<Slot />` drag-and-drop nesting for layout containers (`Card`, `Collapse`, `Flex`, etc.)
 * - Automatic OKLCH / Brand Hex -> Arco `--primary-6` RGB triplet / Antd / Semi / Antd-Mobile CSS token bridging
 * - Declarative `brickActionUrl` / `RuntimeDataProvider` click action bridging
 */
export const ExternalBrickHost: React.FC<ExternalBrickHostProps> = ({
  spec,
  props: rawProps,
  componentData,
  blockId,
  mode = 'preview',
}) => {
  const ext = spec.externalMeta;
  const assetMap = useAssetRegistry();
  const runtime = useRuntimeData();
  const brandTheme = useBrandTheme();
  const portalContainer = useBrandPortalContainer();
  const wrapRef = useRef<HTMLDivElement | null>(null);

  const [LoadedComp, setLoadedComp] = useState<React.ComponentType<any> | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    const esmUrl = ext?.esmUrl;
    const styleUrl = ext?.styleUrl;
    if (!esmUrl) return undefined;

    let active = true;
    const ownerDoc = wrapRef.current?.ownerDocument ?? (typeof document !== 'undefined' ? document : null);
    ensureHostReactBridge(ownerDoc?.defaultView ?? (typeof window !== 'undefined' ? window : null));
    ensureHelperCssInjected(ownerDoc);
    if (styleUrl) {
      ensureStyleInjected(ownerDoc, styleUrl);
      if (typeof document !== 'undefined' && ownerDoc !== document) {
        ensureStyleInjected(document, styleUrl);
      }
    }

    void loadExternalComponentModule(esmUrl)
      .then((Comp) => {
        if (active) {
          const docNow = wrapRef.current?.ownerDocument;
          if (docNow) {
            ensureHelperCssInjected(docNow);
            if (styleUrl) ensureStyleInjected(docNow, styleUrl);
          }
          setLoadError(null);
          setLoadedComp(() => Comp);
        }
      })
      .catch((err: any) => {
        if (active) setLoadError(err?.message || String(err));
      });

    return () => {
      active = false;
    };
  }, [ext?.esmUrl, ext?.styleUrl]);

  const styleCfg = (rawProps.styleConfig as Partial<BrickStyleConfig> | undefined) ?? undefined;
  const accentColorOverride = styleCfg?.accentColor?.trim() ?? '';
  const hasExplicitPadding = Boolean(
    styleCfg &&
      (styleCfg.paddingTop !== undefined ||
        styleCfg.paddingRight !== undefined ||
        styleCfg.paddingBottom !== undefined ||
        styleCfg.paddingLeft !== undefined),
  );

  const mappedStyle = useMemo(() => {
    const effectiveAccent = accentColorOverride || brandTheme.primaryColor;
    const vars: Record<string, string> = {
      ...buildExternalThemeBridgeVars(effectiveAccent),
    };
    if (ext?.themeVarMapping) {
      for (const [cssVar, targetExpr] of Object.entries(ext.themeVarMapping)) {
        if (cssVar.startsWith('--') && typeof targetExpr === 'string') {
          vars[cssVar] = targetExpr;
        }
      }
    }
    if (accentColorOverride) {
      Object.assign(vars, buildExternalThemeBridgeVars(accentColorOverride));
    }
    return vars as React.CSSProperties;
  }, [accentColorOverride, brandTheme.primaryColor, ext]);

  if (!ext) {
    return null;
  }

  const visibility = (rawProps.visibility as VisibilityMode | undefined) ?? 'all';
  const effectiveError = !ext.esmUrl ? `组件 ${spec.label} 缺少预构建模块地址` : loadError;

  if (effectiveError) {
    return (
      <div className={`${visibilityClassName(visibility)} m-3 rounded-xl border border-red-200 bg-red-50/90 p-3.5 text-xs text-red-700`}>
        外部组件 <strong>{spec.label}</strong> ({ext.packageName}) 加载失败：{effectiveError}
      </div>
    );
  }

  if (!LoadedComp) {
    return (
      <div
        ref={wrapRef}
        className={`${visibilityClassName(visibility)} flex min-h-[56px] items-center justify-center rounded-lg border border-dashed border-black/10 px-4 py-3 text-xs text-neutral-500`}
      >
        正在加载 {ext.packageName} · {ext.exportName}…
      </div>
    );
  }

  // Compound Sub-Component Direct Child Synthesis (`Steps` -> `<Steps.Step />`, `Timeline` -> `<Timeline.Item />`)
  const rawItems = Array.isArray(rawProps.items) ? (rawProps.items as Array<Record<string, any>>) : null;
  const StaticStepComp = (LoadedComp as any)?.Step as React.ComponentType<any> | undefined;
  const StaticTimelineItemComp = (LoadedComp as any)?.Item as React.ComponentType<any> | undefined;

  const shouldSynthesizeSteps = Boolean(
    rawItems && rawItems.length > 0 && StaticStepComp && ext.packageName !== 'antd' && /Steps$/i.test(ext.exportName),
  );
  const shouldSynthesizeTimeline = Boolean(
    rawItems &&
      rawItems.length > 0 &&
      StaticTimelineItemComp &&
      ext.packageName !== 'antd' &&
      /Timeline$/i.test(ext.exportName),
  );

  // Strip internal Brick meta props & resolve `art://` / `asset://` image strings
  const cleanProps: Record<string, unknown> = {};
  const slotSet = new Set(ext.slotFields);
  for (const [k, v] of Object.entries(rawProps)) {
    if (
      k === 'puck' ||
      k === 'id' ||
      k === 'visibility' ||
      k === 'buttonBgColor' ||
      k === 'buttonTextColor' ||
      k === 'numberColor' ||
      k === 'styleConfig' ||
      k === 'apiBinding' ||
      k === 'childrenText' ||
      k === 'brickActionUrl' ||
      ((shouldSynthesizeSteps || shouldSynthesizeTimeline) && k === 'items') ||
      slotSet.has(k)
    ) {
      continue;
    }
    if (typeof v === 'string' && (v.startsWith('asset://') || v.startsWith('art://'))) {
      cleanProps[k] = resolveVisualSrc(v, assetMap);
    } else if (v !== '' || k === 'value' || k === 'children') {
      cleanProps[k] = v;
    }
  }

  // Instantiate layout Puck `<Slot />` functions (skipping inline icon/affix slots that break badges/steps!)
  for (const slotKey of ext.slotFields) {
    if (slotKey === 'childrenSlot' || NON_DROPZONE_INLINE_SLOTS.has(slotKey)) continue;
    const rawSlot = rawProps[slotKey];
    if (typeof rawSlot === 'function') {
      if (mode === 'edit') {
        const SlotComp = rawSlot as React.ComponentType<any>;
        cleanProps[slotKey] = <SlotComp minEmptyHeight={44} />;
      }
    } else if (React.isValidElement(rawSlot)) {
      cleanProps[slotKey] = rawSlot;
    }
  }

  let synthesizedCompoundChildren: React.ReactNode = undefined;
  if (shouldSynthesizeSteps && rawItems && StaticStepComp) {
    synthesizedCompoundChildren = rawItems.map((item, idx) =>
      React.createElement(StaticStepComp, {
        key: item.key ?? idx,
        title: item.title ?? item.label ?? `步骤 ${idx + 1}`,
        description: item.description ?? item.subTitle ?? undefined,
        ...(item.status ? { status: item.status } : {}),
        ...(typeof item.disabled === 'boolean' ? { disabled: item.disabled } : {}),
      }),
    );
  } else if (shouldSynthesizeTimeline && rawItems && StaticTimelineItemComp) {
    synthesizedCompoundChildren = rawItems.map((item, idx) =>
      React.createElement(
        StaticTimelineItemComp,
        {
          key: item.key ?? idx,
          label: item.label ?? undefined,
          dotColor: item.color || undefined,
        },
        item.children ?? item.content ?? item.title ?? `节点 ${idx + 1}`,
      ),
    );
  }

  // Dual `children` resolution: prefer synthesized compound children or `items`-driven components without cluttering DropZones!
  let resolvedChildren: React.ReactNode = synthesizedCompoundChildren;
  const isItemsDrivenComponent = Boolean(rawItems && rawItems.length > 0);

  if (resolvedChildren === undefined && ext.hasDualChildren && !isItemsDrivenComponent) {
    const textPart = typeof rawProps.childrenText === 'string' && rawProps.childrenText.trim()
      ? rawProps.childrenText
      : null;
    const RawChildrenSlot = rawProps.childrenSlot;
    const slotElement =
      typeof RawChildrenSlot === 'function' ? (
        React.createElement(RawChildrenSlot as React.ComponentType<any>, { minEmptyHeight: 52 })
      ) : React.isValidElement(RawChildrenSlot) ? (
        RawChildrenSlot
      ) : null;

    if (mode === 'edit') {
      resolvedChildren =
        textPart && slotElement ? (
          <>
            {textPart}
            {slotElement}
          </>
        ) : (
          textPart ?? slotElement
        );
    } else {
      resolvedChildren = slotElement ?? textPart ?? undefined;
    }
  }

  // Bridge declarative action triggers (`onClick`, `onSubmit`, `onPress`) into separate `eventProps` object
  const eventProps: Record<string, unknown> = {};
  const actionUrl = typeof rawProps.brickActionUrl === 'string' ? rawProps.brickActionUrl.trim() : '';
  if (ext.actionPropNames.length > 0 && mode !== 'edit') {
    const handleAction = (e?: any) => {
      const ownerDoc = (e?.currentTarget as HTMLElement | undefined)?.ownerDocument ?? document;
      const componentBinding = (rawProps.apiBinding as BrickApiBinding | undefined) ?? undefined;
      const handled = runtime?.dispatchInteraction({
        trigger: 'onClick',
        blockId: blockId || spec.name,
        blockType: spec.name,
        componentBinding,
        componentData: componentData ?? null,
        ownerDocument: ownerDoc,
        extraPayload: { href: actionUrl },
      });
      if (!handled && actionUrl) {
        e?.preventDefault?.();
        if (actionUrl.startsWith('#')) {
          ownerDoc.querySelector(actionUrl)?.scrollIntoView({ behavior: 'smooth' });
        } else if (/^https?:\/\//i.test(actionUrl)) {
          window.open(actionUrl, '_blank', 'noopener,noreferrer');
        }
      }
    };
    for (const actProp of ext.actionPropNames) {
      eventProps[actProp] = handleAction;
    }
  }

  // Inject popup portal container for overlay components inside Puck's iframe when applicable
  if (portalContainer && /Select|Dropdown|Popover|Tooltip|DatePicker|Cascader|TreeSelect|Modal|Drawer/i.test(ext.exportName)) {
    cleanProps.getPopupContainer = () => portalContainer;
  }

  const isChildSubBrick = /\./.test(ext.exportName);
  const defaultPaddingClass = hasExplicitPadding || isChildSubBrick ? '' : 'px-5 py-4';

  return (
    <div
      ref={wrapRef}
      className={`brick-ext-pack-scope ${visibilityClassName(visibility)} ${defaultPaddingClass}`.trim()}
      style={mappedStyle}
    >
      {resolvedChildren !== undefined ? (
        <LoadedComp {...cleanProps} {...eventProps}>
          {resolvedChildren}
        </LoadedComp>
      ) : (
        <LoadedComp {...cleanProps} {...eventProps} />
      )}
    </div>
  );
};
