import React, { useEffect, useMemo } from 'react';
import { Command } from 'cmdk';
import { createUsePuck } from '@puckeditor/core';
import { AnimatePresence, motion } from 'motion/react';
import {
  Columns2,
  Compass,
  Database,
  Eye,
  Files,
  Home,
  Keyboard,
  Languages,
  Layers,
  LayoutGrid,
  LayoutList,
  Maximize2,
  Monitor,
  PackagePlus,
  Plus,
  Rocket,
  Search,
  Smartphone,
  Sparkles,
  Store,
  Tablet,
} from 'lucide-react';
import { BRICK_CATALOG_MAP } from '@brick/bricks/catalog';
import { useLocaleStore } from '../../i18n/index.js';
import { useCanvasStore } from '../canvas/canvasStore.js';
import { useStudioContext } from '../canvas/StudioContext.js';

const usePuckCmdk = createUsePuck();

/**
 * Global Canvas Spotlight Command Palette (`⌘K`) powered by `cmdk`:
 * - Insert any built-in / custom / external npm brick onto the canvas
 * - Jump & pan camera straight to any existing block on the page
 * - Execute canvas view, viewport, dual-artboard, AI, and publish commands
 */
export const CommandPalette: React.FC = () => {
  const {
    site,
    activePageId,
    onSelectPage,
    customBricks,
    onOpenApiConfig,
    onOpenBrickWorkbench,
    onOpenMarketplace,
    onOpenExternalPackages,
    onOpenPreview,
    onOpenPublish,
    onOpenShortcuts,
  } = useStudioContext();
  const toggleLocale = useLocaleStore((s) => s.toggleLocale);

  const open = useCanvasStore((s) => s.commandPaletteOpen);
  const setOpen = useCanvasStore((s) => s.setCommandPaletteOpen);
  const setViewportPreset = useCanvasStore((s) => s.setViewportPreset);
  const toggleDualArtboard = useCanvasStore((s) => s.toggleDualArtboard);
  const dualArtboard = useCanvasStore((s) => s.dualArtboard);
  const requestFitView = useCanvasStore((s) => s.requestFitView);
  const requestTidyLayout = useCanvasStore((s) => s.requestTidyLayout);
  const requestAiFocus = useCanvasStore((s) => s.requestAiFocus);
  const setAiDockView = useCanvasStore((s) => s.setAiDockView);
  const requestFocusBlock = useCanvasStore((s) => s.requestFocusBlock);
  const requestFocusPage = useCanvasStore((s) => s.requestFocusPage);

  const config = usePuckCmdk((s) => s.config);
  const dispatch = usePuckCmdk((s) => s.dispatch);
  const content = usePuckCmdk((s) => s.appState.data.content ?? []);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, setOpen]);

  const brickList = useMemo(() => {
    const compMap = (config.components ?? {}) as Record<string, { label?: string }>;
    return Object.keys(compMap).map((name) => {
      const custom = customBricks.find((c) => c.name === name);
      const builtin = BRICK_CATALOG_MAP.get(name);
      const label = (
        custom?.label ||
        builtin?.meta.label ||
        String(compMap[name]?.label || name)
      ).replace(/\s*\[源码\]\s*$/, '');
      return {
        name,
        label,
        keywords: `${name} ${label} ${builtin?.meta.description ?? custom?.description ?? ''}`,
      };
    });
  }, [config.components, customBricks]);

  const insertBrick = (componentType: string) => {
    const last = content[content.length - 1];
    const targetIndex =
      last?.type === 'StickyBottomCta' && componentType !== 'StickyBottomCta'
        ? Math.max(0, content.length - 1)
        : content.length;
    dispatch({
      type: 'insert',
      componentType,
      destinationIndex: targetIndex,
      destinationZone: 'root:default-zone',
    });
    dispatch({
      type: 'setUi',
      ui: { itemSelector: { index: targetIndex, zone: 'root:default-zone' } },
    });
    setOpen(false);
  };

  const jumpToBlock = (index: number, blockId: string) => {
    dispatch({
      type: 'setUi',
      ui: { itemSelector: { index, zone: 'root:default-zone' } },
      recordHistory: false,
    });
    requestFocusBlock(blockId);
    setOpen(false);
  };

  const runAndClose = (fn: () => void) => {
    setOpen(false);
    fn();
  };

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-[130] flex items-start justify-center bg-black/22 px-4 pt-[14vh] backdrop-blur-[6px]"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setOpen(false);
          }}
        >
          <motion.div
            initial={{ opacity: 0, y: -8, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.98 }}
            transition={{ duration: 0.15, ease: [0.22, 1, 0.36, 1] }}
            className="liquid-glass-light-popover w-full max-w-[540px] overflow-hidden rounded-[22px]"
          >
            <Command label="Brick Studio 全局命令面板" className="brick-cmdk relative z-10">
              <div className="flex items-center gap-2.5 border-b border-black/[0.07] px-4 py-3">
                <Search className="h-4 w-4 shrink-0 text-[#86868b]" />
                <Command.Input
                  autoFocus
                  placeholder="搜索积木插入、跳转画布区块或执行命令…"
                  className="min-w-0 flex-1 bg-transparent text-[13.5px] text-[#1d1d1f] placeholder-[#86868b] outline-none"
                />
                <kbd className="rounded bg-black/[0.05] px-1.5 py-0.5 text-[10px] font-medium text-[#86868b]">
                  ESC
                </kbd>
              </div>

              <Command.List className="max-h-[380px] overflow-y-auto p-2">
                <Command.Empty className="py-8 text-center text-[12px] text-[#86868b]">
                  没有找到匹配项，试试搜索「首屏」「商品」「双端」或「发布」
                </Command.Empty>

                {site.pages.length > 0 && (
                  <Command.Group heading="站点页面跳转（飞镜定位）">
                    {site.pages.map((page) => {
                      const isHome = page.id === site.homePageId || page.isHome;
                      const isActive = page.id === activePageId;
                      return (
                        <Command.Item
                          key={page.id}
                          value={`page 页面 跳转 ${page.title} ${page.slug}`}
                          onSelect={() => {
                            setOpen(false);
                            if (!isActive) onSelectPage(page.id);
                            window.setTimeout(() => requestFocusPage(page.id), 40);
                          }}
                        >
                          {isHome ? (
                            <Home className="h-3.5 w-3.5 text-[#0071e3]" />
                          ) : (
                            <Files className="h-3.5 w-3.5 text-[#6e6e73]" />
                          )}
                          <span className="font-medium text-[#1d1d1f]">{page.title}</span>
                          <span className="ml-auto flex items-center gap-1.5">
                            <span className="font-mono text-[10.5px] text-[#86868b]">{page.slug}</span>
                            {isActive && (
                              <span className="rounded bg-[#0071e3]/10 px-1.5 py-0.5 text-[9.5px] font-semibold text-[#0071e3]">
                                当前
                              </span>
                            )}
                          </span>
                        </Command.Item>
                      );
                    })}
                  </Command.Group>
                )}

                {content.length > 0 && (
                  <Command.Group heading="跳转到画布区块">
                    {content.map((item, idx) => {
                      const props = (item.props ?? {}) as Record<string, any>;
                      const id = String(props.id ?? `block-${idx}`);
                      const compLabel =
                        BRICK_CATALOG_MAP.get(String(item.type))?.meta.label ??
                        customBricks.find((c) => c.name === String(item.type))?.label ??
                        String(item.type);
                      const summary = String(props.headline || props.title || props.priceText || '').slice(0, 28);
                      return (
                        <Command.Item
                          key={id}
                          value={`jump ${compLabel} ${summary} ${item.type}`}
                          onSelect={() => jumpToBlock(idx, id)}
                        >
                          <span className="inline-flex h-5 w-5 items-center justify-center rounded-md bg-[#0071e3]/10 text-[10px] font-bold tabular-nums text-[#0071e3]">
                            {idx + 1}
                          </span>
                          <span className="font-medium text-[#1d1d1f]">{compLabel}</span>
                          {summary && (
                            <span className="ml-auto max-w-[200px] truncate text-[11px] text-[#86868b]">
                              {summary}
                            </span>
                          )}
                        </Command.Item>
                      );
                    })}
                  </Command.Group>
                )}

                <Command.Group heading="快速插入积木">
                  {brickList.map((brick) => (
                    <Command.Item
                      key={brick.name}
                      value={`insert ${brick.keywords}`}
                      onSelect={() => insertBrick(brick.name)}
                    >
                      <Plus className="h-3.5 w-3.5 text-[#0071e3]" />
                      <span>添加「{brick.label}」</span>
                      <span className="ml-auto font-mono text-[10.5px] text-[#86868b]">
                        {brick.name}
                      </span>
                    </Command.Item>
                  ))}
                </Command.Group>

                <Command.Group heading="画布视图与操作">
                  <Command.Item
                    value="ai prompt 聚焦底部AI输入框"
                    onSelect={() => runAndClose(requestAiFocus)}
                  >
                    <Sparkles className="h-3.5 w-3.5 text-[#0071e3]" />
                    <span>聚焦底部 AI 指挥输入框</span>
                    <kbd className="ml-auto rounded bg-black/[0.05] px-1.5 py-0.5 text-[10px] text-[#6e6e73]">
                      ⌘J
                    </kbd>
                  </Command.Item>
                  <Command.Item
                    value="workflow 三步引导建站"
                    onSelect={() => runAndClose(() => setAiDockView('workflow'))}
                  >
                    <Compass className="h-3.5 w-3.5 text-[#0071e3]" />
                    <span>打开 AI 三步引导建站工作流</span>
                  </Command.Item>
                  <Command.Item
                    value="fit 适配画板居中视野"
                    onSelect={() => runAndClose(requestFitView)}
                  >
                    <Maximize2 className="h-3.5 w-3.5 text-[#6e6e73]" />
                    <span>适应全部画板视野</span>
                    <kbd className="ml-auto rounded bg-black/[0.05] px-1.5 py-0.5 text-[10px] text-[#6e6e73]">
                      ⇧1 / ⌘0
                    </kbd>
                  </Command.Item>
                  <Command.Item
                    value="tidy horizontal 横向整理画板"
                    onSelect={() => runAndClose(() => requestTidyLayout('horizontal'))}
                  >
                    <LayoutList className="h-3.5 w-3.5 text-[#6e6e73]" />
                    <span>一键横向整理画板</span>
                  </Command.Item>
                  <Command.Item
                    value="tidy grid 网格排布画板"
                    onSelect={() => runAndClose(() => requestTidyLayout('grid'))}
                  >
                    <LayoutGrid className="h-3.5 w-3.5 text-[#6e6e73]" />
                    <span>一键网格排布画板</span>
                  </Command.Item>
                  <Command.Item
                    value="dual 双端画板 PC H5 对照"
                    onSelect={() => runAndClose(toggleDualArtboard)}
                  >
                    <Columns2 className="h-3.5 w-3.5 text-[#0071e3]" />
                    <span>{dualArtboard ? '关闭双端对照画板' : '开启 PC + H5 双端对照画板'}</span>
                  </Command.Item>
                  <Command.Item
                    value="pc desktop 桌面视口 1280"
                    onSelect={() => runAndClose(() => setViewportPreset('pc'))}
                  >
                    <Monitor className="h-3.5 w-3.5 text-[#6e6e73]" />
                    <span>主画板切换为 桌面 PC (1280px)</span>
                  </Command.Item>
                  <Command.Item
                    value="tablet 平板视口 768"
                    onSelect={() => runAndClose(() => setViewportPreset('tablet'))}
                  >
                    <Tablet className="h-3.5 w-3.5 text-[#6e6e73]" />
                    <span>主画板切换为 平板 (768px)</span>
                  </Command.Item>
                  <Command.Item
                    value="h5 mobile 手机视口 375"
                    onSelect={() => runAndClose(() => setViewportPreset('h5'))}
                  >
                    <Smartphone className="h-3.5 w-3.5 text-[#6e6e73]" />
                    <span>主画板切换为 手机 H5 (375px)</span>
                  </Command.Item>
                  <Command.Item
                    value="api data 数据源配置"
                    onSelect={() => runAndClose(onOpenApiConfig)}
                  >
                    <Database className="h-3.5 w-3.5 text-[#6e6e73]" />
                    <span>配置页面动态 API 数据源</span>
                  </Command.Item>
                  <Command.Item
                    value="workbench 组件工坊 定制"
                    onSelect={() => runAndClose(onOpenBrickWorkbench)}
                  >
                    <Layers className="h-3.5 w-3.5 text-[#5856d6]" />
                    <span>打开自定义积木工坊</span>
                  </Command.Item>
                  <Command.Item
                    value="marketplace 社区市场 模板 积木"
                    onSelect={() => runAndClose(onOpenMarketplace)}
                  >
                    <Store className="h-3.5 w-3.5 text-[#0071e3]" />
                    <span>打开社区积木与多页模板市场</span>
                  </Command.Item>
                  <Command.Item
                    value="language locale i18n 切换语言 中英"
                    onSelect={() => runAndClose(toggleLocale)}
                  >
                    <Languages className="h-3.5 w-3.5 text-[#6e6e73]" />
                    <span>切换工作台界面语言（中文 / English）</span>
                  </Command.Item>
                  <Command.Item
                    value="npm external 引入第三方组件库"
                    onSelect={() => runAndClose(onOpenExternalPackages)}
                  >
                    <PackagePlus className="h-3.5 w-3.5 text-[#0d9488]" />
                    <span>引入第三方 npm 组件库</span>
                  </Command.Item>
                  <Command.Item
                    value="preview 全屏预览"
                    onSelect={() => runAndClose(onOpenPreview)}
                  >
                    <Eye className="h-3.5 w-3.5 text-[#6e6e73]" />
                    <span>打开纯净页面预览</span>
                  </Command.Item>
                  <Command.Item
                    value="publish deploy 发布上线"
                    onSelect={() => runAndClose(onOpenPublish)}
                  >
                    <Rocket className="h-3.5 w-3.5 text-[#0071e3]" />
                    <span>执行上线前体检并发布上线</span>
                  </Command.Item>
                  <Command.Item
                    value="shortcuts 快捷键"
                    onSelect={() => runAndClose(onOpenShortcuts)}
                  >
                    <Keyboard className="h-3.5 w-3.5 text-[#6e6e73]" />
                    <span>查看全部画布快捷键</span>
                    <kbd className="ml-auto rounded bg-black/[0.05] px-1.5 py-0.5 text-[10px] text-[#6e6e73]">
                      ⌘/
                    </kbd>
                  </Command.Item>
                </Command.Group>
              </Command.List>
            </Command>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
