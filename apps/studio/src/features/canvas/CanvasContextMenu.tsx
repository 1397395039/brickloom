import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ClipboardPaste,
  Copy,
  Files,
  GitBranch,
  Home,
  LayoutGrid,
  LayoutList,
  Lock,
  Maximize2,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  Unlock,
} from 'lucide-react';
import type { SubPagePresetId } from '../projects/projectStore.js';

export type ContextMenuState =
  | { kind: 'canvas'; x: number; y: number }
  | { kind: 'artboard'; x: number; y: number; pageId: string }
  | { kind: 'block'; x: number; y: number; blockId: string; blockIndex: number; blockLabel: string };

interface CanvasContextMenuProps {
  menu: ContextMenuState | null;
  onClose: () => void;
  activePageId: string;
  homePageId: string;
  pageCount: number;
  blockCount: number;
  hasCopiedBlock: boolean;
  showRouteEdges: boolean;
  lockedPageIds: Record<string, boolean>;
  onCreatePage: (preset: SubPagePresetId) => void;
  onTidyLayout: (mode: 'horizontal' | 'grid') => void;
  onFitAll: () => void;
  onToggleRouteEdges: () => void;
  onFocusAi: () => void;
  onSelectPage: (pageId: string) => void;
  onFocusPage: (pageId: string) => void;
  onRenamePage: (pageId: string) => void;
  onTogglePageLock: (pageId: string) => void;
  onDuplicatePage: (pageId: string) => void;
  onSetHomePage: (pageId: string) => void;
  onDeletePage: (pageId: string) => void;
  onCopyBlock: (blockIndex: number) => void;
  onPasteBlock: (afterIndex?: number) => void;
  onDuplicateBlock: (blockIndex: number) => void;
  onMoveBlock: (blockIndex: number, direction: 'up' | 'down') => void;
  onDeleteBlock: (blockIndex: number) => void;
}

interface MenuItemProps {
  icon: React.ReactNode;
  label: string;
  shortcut?: string;
  disabled?: boolean;
  danger?: boolean;
  onClick: () => void;
}

const MenuItem: React.FC<MenuItemProps> = ({
  icon,
  label,
  shortcut,
  disabled,
  danger,
  onClick,
}) => (
  <button
    type="button"
    disabled={disabled}
    onClick={onClick}
    className={`flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl px-2.5 py-1.5 text-left text-[12px] transition disabled:cursor-not-allowed disabled:opacity-40 ${
      danger
        ? 'text-[#d70015] hover:bg-red-50'
        : 'text-[#1d1d1f] hover:bg-black/[0.055]'
    }`}
  >
    <span className="inline-flex min-w-0 items-center gap-2">
      <span className={danger ? 'text-[#d70015]' : 'text-[#6e6e73]'}>{icon}</span>
      <span className="truncate font-medium">{label}</span>
    </span>
    {shortcut && (
      <kbd className="shrink-0 rounded bg-black/[0.05] px-1.5 py-0.5 font-sans text-[10px] font-medium text-[#86868b]">
        {shortcut}
      </kbd>
    )}
  </button>
);

/**
 * Three-state Infinite Canvas Context Menu:
 * - Blank canvas (`canvas`): add subpages, tidy horizontal/grid layout, fit all, toggle route edges
 * - Artboard header (`artboard`): edit/focus, inline rename, lock position, duplicate page, set home, delete
 * - Selected block (`block`): AI edit, copy, paste, duplicate, move up/down, delete
 */
export const CanvasContextMenu: React.FC<CanvasContextMenuProps> = ({
  menu,
  onClose,
  activePageId,
  homePageId,
  pageCount,
  blockCount,
  hasCopiedBlock,
  showRouteEdges,
  lockedPageIds,
  onCreatePage,
  onTidyLayout,
  onFitAll,
  onToggleRouteEdges,
  onFocusAi,
  onSelectPage,
  onFocusPage,
  onRenamePage,
  onTogglePageLock,
  onDuplicatePage,
  onSetHomePage,
  onDeletePage,
  onCopyBlock,
  onPasteBlock,
  onDuplicateBlock,
  onMoveBlock,
  onDeleteBlock,
}) => {
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number }>({ left: 0, top: 0 });

  useLayoutEffect(() => {
    if (!menu) return;
    const rect = menuRef.current?.getBoundingClientRect();
    const w = rect?.width ?? 232;
    const h = rect?.height ?? 290;
    const pad = 12;
    const clampedLeft = Math.max(pad, Math.min(menu.x, window.innerWidth - w - pad));
    const clampedTop = Math.max(pad, Math.min(menu.y, window.innerHeight - h - pad));
    setPos({ left: Math.round(clampedLeft), top: Math.round(clampedTop) });
  }, [menu]);

  useEffect(() => {
    if (!menu) return;
    const onOutside = (e: MouseEvent) => {
      if (!menuRef.current?.contains(e.target as globalThis.Node)) {
        onClose();
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('mousedown', onOutside, { capture: true });
    window.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onOutside, { capture: true });
      window.removeEventListener('keydown', onEsc);
    };
  }, [menu, onClose]);

  if (!menu) return null;

  const run = (fn: () => void) => {
    onClose();
    fn();
  };

  return (
    <div
      ref={menuRef}
      role="menu"
      style={{
        position: 'fixed',
        left: pos.left,
        top: pos.top,
        zIndex: 140,
        WebkitBackdropFilter: 'saturate(180%) blur(24px)',
      }}
      className="liquid-glass-light-popover w-[236px] overflow-hidden rounded-2xl p-1.5 text-[#1d1d1f] shadow-[0_22px_54px_-12px_rgba(15,23,42,0.28),0_0_0_0.5px_rgba(0,0,0,0.09)]"
      onContextMenu={(e) => e.preventDefault()}
    >
      <div className="relative z-10 space-y-0.5">
        {menu.kind === 'canvas' && (
          <>
            <div className="px-2.5 py-1 text-[10px] font-semibold text-[#86868b]">画布操作</div>
            <MenuItem
              icon={<Plus className="h-3.5 w-3.5 text-[#0071e3]" />}
              label="新建空白页面"
              onClick={() => run(() => onCreatePage('blank'))}
            />
            <MenuItem
              icon={<Files className="h-3.5 w-3.5" />}
              label="新建商品详情页"
              onClick={() => run(() => onCreatePage('detail'))}
            />
            <MenuItem
              icon={<Files className="h-3.5 w-3.5" />}
              label="新建预约留资页"
              onClick={() => run(() => onCreatePage('lead'))}
            />
            {hasCopiedBlock && (
              <MenuItem
                icon={<ClipboardPaste className="h-3.5 w-3.5 text-[#0071e3]" />}
                label="粘贴区块到当前页"
                shortcut="⌘V"
                onClick={() => run(() => onPasteBlock())}
              />
            )}
            <div className="my-1 h-px bg-black/[0.06]" />
            <MenuItem
              icon={<LayoutList className="h-3.5 w-3.5" />}
              label="一键横向整理画板"
              onClick={() => run(() => onTidyLayout('horizontal'))}
            />
            <MenuItem
              icon={<LayoutGrid className="h-3.5 w-3.5" />}
              label="一键网格排布画板"
              onClick={() => run(() => onTidyLayout('grid'))}
            />
            <MenuItem
              icon={<Maximize2 className="h-3.5 w-3.5" />}
              label="适应全部画板视野"
              shortcut="⇧1"
              onClick={() => run(onFitAll)}
            />
            {pageCount > 1 && (
              <MenuItem
                icon={<GitBranch className="h-3.5 w-3.5" />}
                label={showRouteEdges ? '隐藏路由连线' : '显示路由连线'}
                onClick={() => run(onToggleRouteEdges)}
              />
            )}
            <div className="my-1 h-px bg-black/[0.06]" />
            <MenuItem
              icon={<Sparkles className="h-3.5 w-3.5 text-[#0071e3]" />}
              label="唤起 AI 指挥栏"
              shortcut="⌘J"
              onClick={() => run(onFocusAi)}
            />
          </>
        )}

        {menu.kind === 'artboard' && (
          <>
            <div className="px-2.5 py-1 text-[10px] font-semibold text-[#86868b]">页面画板</div>
            {menu.pageId !== activePageId && (
              <MenuItem
                icon={<Pencil className="h-3.5 w-3.5 text-[#0071e3]" />}
                label="切换并编辑此页"
                onClick={() => run(() => onSelectPage(menu.pageId))}
              />
            )}
            <MenuItem
              icon={<Maximize2 className="h-3.5 w-3.5" />}
              label="聚焦此画板视野"
              shortcut="⇧2"
              onClick={() => run(() => onFocusPage(menu.pageId))}
            />
            <MenuItem
              icon={<Pencil className="h-3.5 w-3.5" />}
              label="重命名页面标题"
              shortcut="双击"
              onClick={() => run(() => onRenamePage(menu.pageId))}
            />
            <MenuItem
              icon={
                lockedPageIds[menu.pageId] ? (
                  <Unlock className="h-3.5 w-3.5 text-[#0071e3]" />
                ) : (
                  <Lock className="h-3.5 w-3.5" />
                )
              }
              label={lockedPageIds[menu.pageId] ? '解锁画板位置' : '锁定画板位置'}
              onClick={() => run(() => onTogglePageLock(menu.pageId))}
            />
            <MenuItem
              icon={<Copy className="h-3.5 w-3.5" />}
              label="克隆整页副本"
              shortcut="⌥拖拽"
              onClick={() => run(() => onDuplicatePage(menu.pageId))}
            />
            {menu.pageId !== homePageId && (
              <MenuItem
                icon={<Home className="h-3.5 w-3.5" />}
                label="设为主页"
                onClick={() => run(() => onSetHomePage(menu.pageId))}
              />
            )}
            {pageCount > 1 && (
              <>
                <div className="my-1 h-px bg-black/[0.06]" />
                <MenuItem
                  icon={<Trash2 className="h-3.5 w-3.5" />}
                  label="删除此页面"
                  danger
                  onClick={() => run(() => onDeletePage(menu.pageId))}
                />
              </>
            )}
          </>
        )}

        {menu.kind === 'block' && (
          <>
            <div className="truncate px-2.5 py-1 text-[10px] font-semibold text-[#86868b]">
              区块：{menu.blockLabel}
            </div>
            <MenuItem
              icon={<Sparkles className="h-3.5 w-3.5 text-[#0071e3]" />}
              label="AI 定向微调此块"
              shortcut="⌘J"
              onClick={() => run(onFocusAi)}
            />
            <div className="my-1 h-px bg-black/[0.06]" />
            <MenuItem
              icon={<Copy className="h-3.5 w-3.5" />}
              label="复制区块（支持跨页）"
              shortcut="⌘C"
              onClick={() => run(() => onCopyBlock(menu.blockIndex))}
            />
            <MenuItem
              icon={<ClipboardPaste className="h-3.5 w-3.5" />}
              label="粘贴到下方"
              shortcut="⌘V"
              disabled={!hasCopiedBlock}
              onClick={() => run(() => onPasteBlock(menu.blockIndex))}
            />
            <MenuItem
              icon={<Files className="h-3.5 w-3.5" />}
              label="创建区块副本"
              shortcut="⌘D"
              onClick={() => run(() => onDuplicateBlock(menu.blockIndex))}
            />
            <div className="my-1 h-px bg-black/[0.06]" />
            <MenuItem
              icon={<ArrowUp className="h-3.5 w-3.5" />}
              label="上移区块"
              shortcut="⌥↑"
              disabled={menu.blockIndex <= 0}
              onClick={() => run(() => onMoveBlock(menu.blockIndex, 'up'))}
            />
            <MenuItem
              icon={<ArrowDown className="h-3.5 w-3.5" />}
              label="下移区块"
              shortcut="⌥↓"
              disabled={menu.blockIndex >= blockCount - 1}
              onClick={() => run(() => onMoveBlock(menu.blockIndex, 'down'))}
            />
            <div className="my-1 h-px bg-black/[0.06]" />
            <MenuItem
              icon={<Trash2 className="h-3.5 w-3.5" />}
              label="删除此区块"
              shortcut="⌫"
              danger
              onClick={() => run(() => onDeleteBlock(menu.blockIndex))}
            />
          </>
        )}
      </div>
    </div>
  );
};
