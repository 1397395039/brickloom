import React, { useMemo } from 'react';
import { createUsePuck } from '@puckeditor/core';
import {
  Clock,
  Code2,
  Columns2,
  Compass,
  CreditCard,
  GripVertical,
  HelpCircle,
  LayoutGrid,
  MessageSquareQuote,
  MousePointerClick,
  Plus,
  ShoppingBag,
  Sparkles,
  Ticket,
  UserPlus,
  Wand2,
} from 'lucide-react';
import { BRICK_CATALOG_MAP } from '@brick/bricks/catalog';
import { isCodeCustomBrick, isExternalCustomBrick } from '@brick/spec';
import { useStudioContext } from '../canvas/StudioContext.js';
import { BRICK_VISUAL_META, type BrickIconKey } from './studioDictionary.js';

const usePuckDrawerItem = createUsePuck();

function renderBrickIcon(key: BrickIconKey, className = 'h-3.5 w-3.5') {
  switch (key) {
    case 'navbar':
      return <Compass className={className} strokeWidth={1.9} />;
    case 'hero':
      return <Sparkles className={className} strokeWidth={1.9} />;
    case 'countdown':
      return <Clock className={className} strokeWidth={1.9} />;
    case 'coupon':
      return <Ticket className={className} strokeWidth={1.9} />;
    case 'product':
      return <ShoppingBag className={className} strokeWidth={1.9} />;
    case 'pricing':
      return <CreditCard className={className} strokeWidth={1.9} />;
    case 'bento':
      return <LayoutGrid className={className} strokeWidth={1.9} />;
    case 'reviews':
      return <MessageSquareQuote className={className} strokeWidth={1.9} />;
    case 'form':
      return <UserPlus className={className} strokeWidth={1.9} />;
    case 'sticky':
      return <MousePointerClick className={className} strokeWidth={1.9} />;
    case 'faq':
      return <HelpCircle className={className} strokeWidth={1.9} />;
    case 'split':
      return <Columns2 className={className} strokeWidth={1.9} />;
    case 'code':
      return <Code2 className={className} strokeWidth={1.9} />;
    default:
      return <Wand2 className={className} strokeWidth={1.9} />;
  }
}

/**
 * Custom Apple macOS Library Row rendered for every Puck Drawer item.
 * Preserves 100% native Puck drag-and-drop while adding icon clarity,
 * concise subtitle, custom badges, and a frictionless hover quick-insert (+) button.
 */
export const StudioDrawerItem: React.FC<{ children?: React.ReactNode; name: string }> = ({ name }) => {
  const { customBricks } = useStudioContext();
  const dispatch = usePuckDrawerItem((s) => s.dispatch);
  const config = usePuckDrawerItem((s) => s.config);
  const content = usePuckDrawerItem((s) => s.appState.data.content ?? []);

  const customSpec = useMemo(() => customBricks.find((b) => b.name === name), [customBricks, name]);
  const builtinEntry = BRICK_CATALOG_MAP.get(name);
  const visualMeta = BRICK_VISUAL_META[name];

  const isCode = Boolean(customSpec && isCodeCustomBrick(customSpec));
  const isExternal = Boolean(customSpec && isExternalCustomBrick(customSpec));
  const isCustom = Boolean(customSpec);

  const rawLabel =
    customSpec?.label ||
    builtinEntry?.meta.label ||
    String((config.components as Record<string, any>)?.[name]?.label ?? name);
  const cleanLabel = rawLabel.replace(/\s*\[源码\]\s*$/, '');

  const summary =
    (isExternal && customSpec?.externalMeta
      ? `${customSpec.externalMeta.packageName} · ${customSpec.description}`
      : undefined) ||
    visualMeta?.summary ||
    customSpec?.description ||
    builtinEntry?.meta.description ||
    '拖拽至画布或点击右侧加号快速添加';

  const iconKey: BrickIconKey = visualMeta?.iconKey ?? (isCode || isExternal ? 'code' : 'custom');
  const tintBg =
    visualMeta?.tintBg ??
    (isExternal
      ? 'rgba(13, 148, 136, 0.11)'
      : isCode
        ? 'rgba(88, 86, 214, 0.11)'
        : 'rgba(0, 113, 227, 0.1)');
  const tintColor =
    visualMeta?.tintColor ??
    (isExternal ? '#0d9488' : isCode ? '#5856D6' : '#0071E3');

  const handleQuickInsert = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const last = content[content.length - 1];
    const targetIndex =
      name === 'SiteNavbar'
        ? 0
        : last?.type === 'StickyBottomCta' && name !== 'StickyBottomCta'
          ? Math.max(0, content.length - 1)
          : content.length;
    dispatch({
      type: 'insert',
      componentType: name,
      destinationIndex: targetIndex,
      destinationZone: 'root:default-zone',
    });
    dispatch({
      type: 'setUi',
      ui: {
        itemSelector: { index: targetIndex, zone: 'root:default-zone' },
      },
    });
  };

  return (
    <div
      data-brick-drawer-item={name}
      className="group relative flex w-full cursor-grab items-center gap-2.5 rounded-[11px] bg-white px-2.5 py-2 text-left shadow-[0_1px_2px_rgba(0,0,0,0.035)] ring-1 ring-black/[0.06] transition-all duration-150 hover:shadow-[0_4px_12px_-2px_rgba(0,0,0,0.08)] hover:ring-[#0071e3]/35 active:cursor-grabbing"
    >
      <span
        className="inline-flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-[8px]"
        style={{ backgroundColor: tintBg, color: tintColor }}
      >
        {renderBrickIcon(iconKey)}
      </span>

      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <span className="truncate text-[12.5px] font-semibold leading-tight text-[#1d1d1f]">
            {cleanLabel}
          </span>
          {isCustom && (
            <span
              className="shrink-0 rounded-full px-1.5 py-[1px] text-[9.5px] font-semibold"
              style={{
                backgroundColor: isExternal
                  ? 'rgba(13, 148, 136, 0.11)'
                  : isCode
                    ? 'rgba(88, 86, 214, 0.1)'
                    : 'rgba(0, 113, 227, 0.1)',
                color: isExternal ? '#0d9488' : isCode ? '#5856D6' : '#0071E3',
              }}
            >
              {isExternal ? '组件库' : isCode ? '源码' : '定制'}
            </span>
          )}
        </div>
        <div className="mt-0.5 truncate text-[10.5px] leading-snug text-[#86868b]">{summary}</div>
      </div>

      <div className="flex shrink-0 items-center gap-0.5">
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
          onClick={handleQuickInsert}
          title={`一键添加「${cleanLabel}」到画布`}
          className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-full bg-[#0071e3]/10 text-[#0071e3] opacity-0 transition-all duration-150 hover:bg-[#0071e3] hover:text-white active:scale-90 group-hover:opacity-100 focus:opacity-100"
        >
          <Plus className="h-3.5 w-3.5" strokeWidth={2.2} />
        </button>
        <GripVertical
          className="h-3.5 w-3.5 text-[#c7c7cc] transition-colors group-hover:text-[#86868b]"
          strokeWidth={1.8}
        />
      </div>
    </div>
  );
};
