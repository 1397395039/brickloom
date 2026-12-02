import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createUsePuck } from '@puckeditor/core';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  ArrowUp,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Circle,
  Clock,
  Compass,
  Files,
  Image as ImageIcon,
  ImagePlus,
  Layers,
  LayoutTemplate,
  Link2,
  Loader2,
  Plus,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Square,
  Trash2,
  Upload,
  Wand2,
  Wrench,
  X,
} from 'lucide-react';
import { BRICK_CATALOG_MAP } from '@brick/bricks/catalog';
import { useCanvasStore } from '../canvas/canvasStore.js';
import { useStudioContext } from '../canvas/StudioContext.js';
import { GuidedWorkflowView } from './GuidedWorkflowView.js';
import { QUICK_PROMPTS, useAgentSession, type ChatTurn } from './useAgentSession.js';

const usePuckDock = createUsePuck();

const DOCK_EASE = [0.22, 1, 0.36, 1] as const;

type MiniMenu = 'none' | 'add' | 'scope' | 'assets';

function renderFormattedText(text: string): React.ReactNode {
  const lines = text.split('\n');
  return lines.map((line, lineIdx) => {
    const parts = line.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
    return (
      <React.Fragment key={lineIdx}>
        {parts.map((part, pIdx) => {
          if (part.startsWith('**') && part.endsWith('**')) {
            return (
              <strong key={pIdx} className="font-semibold text-[#1d1d1f]">
                {part.slice(2, -2)}
              </strong>
            );
          }
          if (part.startsWith('`') && part.endsWith('`')) {
            return (
              <code
                key={pIdx}
                className="rounded bg-black/[0.06] px-1 py-0.5 font-mono text-[11px] text-[#1d1d1f]"
              >
                {part.slice(1, -1)}
              </code>
            );
          }
          return <React.Fragment key={pIdx}>{part}</React.Fragment>;
        })}
        {lineIdx < lines.length - 1 && <br />}
      </React.Fragment>
    );
  });
}

function renderTurnStepsLight(turn: ChatTurn, compact = false) {
  const hasPageSteps = (turn.pageSteps?.length ?? 0) > 0;
  const hasBlockSteps = (turn.blockSteps?.length ?? 0) > 0;
  const hasToolSteps = (turn.toolSteps?.length ?? 0) > 0;
  if (!hasPageSteps && !hasBlockSteps && !hasToolSteps) return null;

  if (compact) {
    return (
      <div className="mt-2 flex flex-wrap gap-1.5">
        {turn.pageSteps?.map((ps) => (
          <span
            key={ps.pageId}
            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-medium ${
              ps.status === 'running'
                ? 'bg-[#0071e3]/12 text-[#0071e3]'
                : ps.status === 'done'
                  ? 'bg-[#34c759]/14 text-[#1b7f3a]'
                  : 'bg-black/[0.05] text-[#86868b]'
            }`}
          >
            {ps.status === 'running' ? (
              <Loader2 className="h-2.5 w-2.5 animate-spin" />
            ) : ps.status === 'done' ? (
              <Check className="h-2.5 w-2.5" />
            ) : (
              <Circle className="h-2.5 w-2.5 opacity-50" />
            )}
            <span>{ps.title}</span>
            <span className="font-mono text-[9.5px] opacity-70">{ps.slug}</span>
          </span>
        ))}
        {turn.blockSteps?.map((step) => (
          <span
            key={`${step.index}-${step.type}`}
            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-medium ${
              step.status === 'running'
                ? 'bg-[#0071e3]/12 text-[#0071e3]'
                : step.status === 'done' || step.status === 'fallback'
                  ? 'bg-[#34c759]/14 text-[#1b7f3a]'
                  : 'bg-black/[0.05] text-[#86868b]'
            }`}
          >
            {step.status === 'running' ? (
              <Loader2 className="h-2.5 w-2.5 animate-spin" />
            ) : step.status === 'done' || step.status === 'fallback' ? (
              <Check className="h-2.5 w-2.5" />
            ) : (
              <Circle className="h-2.5 w-2.5 opacity-50" />
            )}
            <span>{step.label}</span>
          </span>
        ))}
        {turn.toolSteps?.map((step) => (
          <span
            key={step.id}
            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-medium ${
              step.status === 'running'
                ? 'bg-[#0071e3]/12 text-[#0071e3]'
                : step.status === 'error'
                  ? 'bg-[#ff3b30]/12 text-[#d70015]'
                  : 'bg-black/[0.05] text-[#3a3a3c]'
            }`}
          >
            {step.status === 'running' ? (
              <Loader2 className="h-2.5 w-2.5 animate-spin" />
            ) : step.status === 'error' ? (
              <AlertCircle className="h-2.5 w-2.5" />
            ) : (
              <Wrench className="h-2.5 w-2.5 text-[#1b7f3a]" />
            )}
            <span className="max-w-[220px] truncate">{step.summary}</span>
          </span>
        ))}
      </div>
    );
  }

  return (
    <div className="mb-2 space-y-1 rounded-xl bg-black/[0.035] p-2.5 ring-1 ring-black/[0.05]">
      {turn.pageSteps?.map((ps) => (
        <div key={ps.pageId} className="flex items-center justify-between gap-2 text-[11px]">
          <div className="flex items-center gap-2">
            {ps.status === 'running' ? (
              <Loader2 className="h-3 w-3 shrink-0 animate-spin text-[#0071e3]" />
            ) : ps.status === 'done' ? (
              <Check className="h-3 w-3 shrink-0 text-[#1b7f3a]" />
            ) : (
              <Circle className="h-3 w-3 shrink-0 text-[#c7c7cc]" />
            )}
            <span
              className={
                ps.status === 'pending'
                  ? 'text-[#86868b]'
                  : ps.status === 'running'
                    ? 'font-semibold text-[#0071e3]'
                    : 'font-medium text-[#1d1d1f]'
              }
            >
              {ps.title}
            </span>
          </div>
          <span className="font-mono text-[10px] text-[#86868b]">{ps.slug}</span>
        </div>
      ))}
      {turn.blockSteps?.map((step) => (
        <div key={`${step.index}-${step.type}`} className="flex items-center gap-2 text-[11px]">
          {step.status === 'running' ? (
            <Loader2 className="h-3 w-3 shrink-0 animate-spin text-[#0071e3]" />
          ) : step.status === 'done' || step.status === 'fallback' ? (
            <Check className="h-3 w-3 shrink-0 text-[#1b7f3a]" />
          ) : (
            <Circle className="h-3 w-3 shrink-0 text-[#c7c7cc]" />
          )}
          <span
            className={
              step.status === 'pending'
                ? 'text-[#86868b]'
                : step.status === 'running'
                  ? 'font-semibold text-[#0071e3]'
                  : 'font-medium text-[#1d1d1f]'
            }
          >
            {step.label}
          </span>
        </div>
      ))}
      {turn.toolSteps?.map((step) => (
        <div key={step.id} className="flex items-start gap-2 text-[11px]">
          {step.status === 'running' ? (
            <Loader2 className="mt-0.5 h-3 w-3 shrink-0 animate-spin text-[#0071e3]" />
          ) : step.status === 'error' ? (
            <AlertCircle className="mt-0.5 h-3 w-3 shrink-0 text-[#ff3b30]" />
          ) : (
            <Wrench className="mt-0.5 h-3 w-3 shrink-0 text-[#1b7f3a]" />
          )}
          <span className="text-[#3a3a3c]">{step.summary}</span>
        </div>
      ))}
    </div>
  );
}

/**
 * White Liquid-Glass Bottom-Center AI Prompt Dock:
 * - Prompt-first 2-row architecture: airy full-width writing area on top,
 *   all tools cleanly converged into a single unified glass-in-glass bottom toolbar.
 * - Left tool cluster: `[+]` unified add/templates menu, `[✨ 智能整页 / @区块 ▾]` scope picker,
 *   `[🧭 三步引导]` workflow pill, `[🖼️ N ▾]` visual assets pill.
 * - Right cluster: quiet history counter + crisp squircle Send / Stop CTA.
 */
export const BottomAiDock: React.FC = () => {
  const {
    uploadedAssets,
    onUploadedAssetsChange,
    merchantLinks,
    onMerchantLinksChange,
    customBricks,
  } = useStudioContext();

  const dispatch = usePuckDock((s) => s.dispatch);
  const selectedItem = usePuckDock((s) => s.selectedItem);
  const content = usePuckDock((s) => s.appState.data.content ?? []);

  const aiDockView = useCanvasStore((s) => s.aiDockView);
  const setAiDockView = useCanvasStore((s) => s.setAiDockView);
  const toggleAiDockView = useCanvasStore((s) => s.toggleAiDockView);
  const aiFocusSeq = useCanvasStore((s) => s.aiFocusSeq);
  const aiRunRequest = useCanvasStore((s) => s.aiRunRequest);
  const activeRailPanel = useCanvasStore((s) => s.activeRailPanel);
  const inspectorPinned = useCanvasStore((s) => s.inspectorPinned);

  const {
    prompt,
    setPrompt,
    turns,
    running,
    forceRebuild,
    setForceRebuild,
    generationScope,
    setGenerationScope,
    selectedBlock,
    resolveBrickLabel,
    patchTurn,
    applyThemeToCanvas,
    handleLogoFile,
    handleProductFiles,
    handleQuickAddUrl,
    handleStop,
    handleRestoreSnapshot,
    runAgent,
    activeRibbonTurn,
    dismissRibbon,
  } = useAgentSession();

  const [miniMenu, setMiniMenu] = useState<MiniMenu>('none');
  const [quickLinkUrl, setQuickLinkUrl] = useState('');

  const dockContainerRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const productInputRef = useRef<HTMLInputElement | null>(null);
  const historyEndRef = useRef<HTMLDivElement | null>(null);
  const lastAiRunSeqRef = useRef(0);

  useEffect(() => {
    if (miniMenu === 'none') return;
    const onOutside = (e: MouseEvent) => {
      if (!dockContainerRef.current?.contains(e.target as globalThis.Node)) {
        setMiniMenu('none');
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMiniMenu('none');
    };
    document.addEventListener('mousedown', onOutside);
    window.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      window.removeEventListener('keydown', onEsc);
    };
  }, [miniMenu]);

  useEffect(() => {
    if (aiFocusSeq === 0) return;
    setForceRebuild(false);
    window.requestAnimationFrame(() => {
      textareaRef.current?.focus();
    });
  }, [aiFocusSeq, setForceRebuild]);

  useEffect(() => {
    if (!aiRunRequest || aiRunRequest.seq <= lastAiRunSeqRef.current) return;
    lastAiRunSeqRef.current = aiRunRequest.seq;
    if (aiRunRequest.generationScope) {
      setGenerationScope(aiRunRequest.generationScope);
    }
    void runAgent(aiRunRequest.prompt, aiRunRequest.mode ?? 'build', {
      generationScope: aiRunRequest.generationScope,
    });
  }, [aiRunRequest, runAgent, setGenerationScope]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${prompt.length > 0 ? Math.min(116, Math.max(44, el.scrollHeight)) : 44}px`;
  }, [prompt]);

  const turnCount = turns.length;
  useEffect(() => {
    if (aiDockView === 'history' && turnCount > 0) {
      historyEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [turnCount, aiDockView]);

  const pageBlocks = useMemo(
    () =>
      content.map((item, idx) => {
        const type = String(item.type);
        const label =
          BRICK_CATALOG_MAP.get(type)?.meta.label ??
          customBricks.find((c) => c.name === type)?.label ??
          type;
        const props = (item.props ?? {}) as Record<string, any>;
        return {
          index: idx,
          id: String(props.id ?? `block-${idx}`),
          type,
          label: label.replace(/\s*\[源码\]\s*$/, ''),
        };
      }),
    [content, customBricks],
  );

  const toggleMiniMenu = (target: Exclude<MiniMenu, 'none'>) => {
    setAiDockView('none');
    setMiniMenu((prev) => (prev === target ? 'none' : target));
  };

  const handleToggleDockSheet = (view: 'history' | 'workflow' | 'templates') => {
    setMiniMenu('none');
    toggleAiDockView(view);
  };

  const inspectorOpen = Boolean(selectedItem || inspectorPinned);
  const railOpen = Boolean(activeRailPanel);
  const userTurnCount = Math.max(0, turns.filter((t) => t.role === 'user').length);
  const mediaTotal = uploadedAssets.length + merchantLinks.length;

  const positionClass =
    inspectorOpen && railOpen
      ? 'left-4 right-4 lg:left-[356px] lg:right-[332px] 2xl:left-[356px] 2xl:right-[352px]'
      : inspectorOpen
        ? 'left-4 right-4 lg:left-[72px] lg:right-[332px] 2xl:left-4 2xl:right-[352px]'
        : railOpen
          ? 'left-4 right-4 lg:left-[356px] lg:right-4 2xl:left-[356px] 2xl:right-4'
          : 'left-4 right-4';

  const showLiveRibbon = Boolean(activeRibbonTurn && aiDockView === 'none' && miniMenu === 'none');

  const scopeLabel = selectedBlock
    ? `@ ${resolveBrickLabel(selectedBlock.type)}`
    : generationScope === 'multi-page'
      ? '多页应用'
      : forceRebuild || generationScope === 'single-page'
        ? '整页重搭'
        : '智能整页';

  return (
    <div
      className={`pointer-events-none fixed bottom-4 z-30 flex justify-center transition-[left,right] duration-200 ${positionClass}`}
    >
      <div
        ref={dockContainerRef}
        className="pointer-events-auto relative flex w-full max-w-[660px] flex-col gap-2"
      >
        {/* Upward Floating Drawers & Streaming Progress Ribbon (White Liquid Glass) */}
        <AnimatePresence mode="wait">
          {/* Unified `[+]` Add & Quick Templates Menu */}
          {miniMenu === 'add' && (
            <motion.div
              key="menu-add"
              initial={{ opacity: 0, y: 8, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 6, scale: 0.98 }}
              transition={{ duration: 0.16, ease: DOCK_EASE }}
              className="liquid-glass-light-popover w-[320px] self-start overflow-hidden rounded-[20px] p-2 text-[#1d1d1f]"
            >
              <div className="relative z-10">
                <div className="px-2 py-1 text-[10.5px] font-semibold text-[#86868b]">
                  添加参考与素材
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setMiniMenu('none');
                    logoInputRef.current?.click();
                  }}
                  className="flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-[12px] text-[#1d1d1f] transition hover:bg-black/[0.05]"
                >
                  <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#0071e3]/10 text-[#0071e3]">
                    <Upload className="h-3.5 w-3.5" />
                  </span>
                  <div className="min-w-0">
                    <div className="font-semibold">上传品牌 Logo</div>
                    <div className="text-[10.5px] text-[#86868b]">自动提取主色并 OKLCH 换肤</div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setMiniMenu('none');
                    productInputRef.current?.click();
                  }}
                  className="mt-0.5 flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-[12px] text-[#1d1d1f] transition hover:bg-black/[0.05]"
                >
                  <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#34c759]/12 text-[#1b7f3a]">
                    <ImagePlus className="h-3.5 w-3.5" />
                  </span>
                  <div className="min-w-0">
                    <div className="font-semibold">上传商品 / 视觉素材图</div>
                    <div className="text-[10.5px] text-[#86868b]">最多 8 张，AI 编排可直接引用</div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setMiniMenu('assets')}
                  className="mt-0.5 flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-[12px] text-[#1d1d1f] transition hover:bg-black/[0.05]"
                >
                  <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-black/[0.06] text-[#3a3a3c]">
                    <Link2 className="h-3.5 w-3.5" />
                  </span>
                  <div className="min-w-0">
                    <div className="font-semibold">粘贴外链图 / 购买跳转链</div>
                    <div className="text-[10.5px] text-[#86868b]">快速添加商品外链与转化地址</div>
                  </div>
                </button>

                <div className="my-1.5 h-px bg-black/[0.07]" />

                <div className="px-2 py-1 text-[10.5px] font-semibold text-[#86868b]">
                  一键整页示例
                </div>
                <div className="space-y-0.5">
                  {QUICK_PROMPTS.map((qp) => (
                    <button
                      key={qp.label}
                      type="button"
                      onClick={() => {
                        setMiniMenu('none');
                        setForceRebuild(true);
                        void runAgent(qp.text, 'build');
                      }}
                      className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-left text-[12px] text-[#1d1d1f] transition hover:bg-black/[0.05]"
                    >
                      <span className="inline-flex min-w-0 items-center gap-2 truncate font-medium">
                        <LayoutTemplate className="h-3.5 w-3.5 shrink-0 text-[#0071e3]" />
                        <span className="truncate">{qp.label}</span>
                      </span>
                      <span className="shrink-0 rounded-md bg-black/[0.05] px-1.5 py-0.5 text-[10px] font-medium text-[#6e6e73]">
                        {qp.tag}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </motion.div>
          )}

          {/* Unified Scope & `@` Block Mention Selector */}
          {miniMenu === 'scope' && (
            <motion.div
              key="menu-scope"
              initial={{ opacity: 0, y: 8, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 6, scale: 0.98 }}
              transition={{ duration: 0.16, ease: DOCK_EASE }}
              className="liquid-glass-light-popover w-[300px] self-start overflow-hidden rounded-[20px] p-2 text-[#1d1d1f]"
            >
              <div className="relative z-10">
                <div className="px-2 py-1 text-[10.5px] font-semibold text-[#86868b]">
                  AI 作用模式
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setGenerationScope('auto');
                    setForceRebuild(false);
                    dispatch({ type: 'setUi', ui: { itemSelector: null }, recordHistory: false });
                    setMiniMenu('none');
                  }}
                  className={`flex w-full cursor-pointer items-center justify-between rounded-xl px-2.5 py-2 text-left text-[12px] transition ${
                    !selectedBlock && !forceRebuild && generationScope === 'auto'
                      ? 'bg-[#0071e3]/10 font-semibold text-[#0071e3]'
                      : 'text-[#1d1d1f] hover:bg-black/[0.05]'
                  }`}
                >
                  <span className="inline-flex items-center gap-2">
                    <Sparkles className="h-3.5 w-3.5 text-[#0071e3]" />
                    <span>智能整页（自动判断搭建/微调）</span>
                  </span>
                  {!selectedBlock && !forceRebuild && generationScope === 'auto' && (
                    <Check className="h-3.5 w-3.5 text-[#0071e3]" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setGenerationScope('multi-page');
                    setForceRebuild(false);
                    dispatch({ type: 'setUi', ui: { itemSelector: null }, recordHistory: false });
                    setMiniMenu('none');
                  }}
                  className={`mt-0.5 flex w-full cursor-pointer items-center justify-between rounded-xl px-2.5 py-2 text-left text-[12px] transition ${
                    !selectedBlock && generationScope === 'multi-page'
                      ? 'bg-[#0071e3]/10 font-semibold text-[#0071e3]'
                      : 'text-[#1d1d1f] hover:bg-black/[0.05]'
                  }`}
                >
                  <span className="inline-flex items-center gap-2">
                    <Files className="h-3.5 w-3.5 text-[#0071e3]" />
                    <span>多页应用（3~4页站点+路由）</span>
                  </span>
                  {!selectedBlock && generationScope === 'multi-page' && (
                    <Check className="h-3.5 w-3.5 text-[#0071e3]" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setGenerationScope('single-page');
                    setForceRebuild(true);
                    setMiniMenu('none');
                  }}
                  className={`mt-0.5 flex w-full cursor-pointer items-center justify-between rounded-xl px-2.5 py-2 text-left text-[12px] transition ${
                    forceRebuild || generationScope === 'single-page'
                      ? 'bg-[#0071e3]/10 font-semibold text-[#0071e3]'
                      : 'text-[#1d1d1f] hover:bg-black/[0.05]'
                  }`}
                >
                  <span className="inline-flex items-center gap-2">
                    <Wand2 className="h-3.5 w-3.5 text-[#5856d6]" />
                    <span>强制重搭当前页</span>
                  </span>
                  {(forceRebuild || generationScope === 'single-page') && (
                    <Check className="h-3.5 w-3.5 text-[#0071e3]" />
                  )}
                </button>

                {pageBlocks.length > 0 && (
                  <>
                    <div className="my-1.5 h-px bg-black/[0.07]" />
                    <div className="px-2 py-1 text-[10.5px] font-semibold text-[#86868b]">
                      @ 定向微调指定区块
                    </div>
                    <div className="max-h-[200px] space-y-0.5 overflow-y-auto">
                      {pageBlocks.map((b) => {
                        const active = selectedBlock?.id === b.id;
                        return (
                          <button
                            key={b.id}
                            type="button"
                            onClick={() => {
                              setForceRebuild(false);
                              dispatch({
                                type: 'setUi',
                                ui: { itemSelector: { index: b.index, zone: 'root:default-zone' } },
                                recordHistory: false,
                              });
                              setMiniMenu('none');
                              textareaRef.current?.focus();
                            }}
                            className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-left text-[12px] transition ${
                              active
                                ? 'bg-[#0071e3]/10 font-semibold text-[#0071e3]'
                                : 'text-[#1d1d1f] hover:bg-black/[0.05]'
                            }`}
                          >
                            <span className="inline-flex min-w-0 items-center gap-2 truncate">
                              <Layers className="h-3 w-3 shrink-0 text-[#86868b]" />
                              <span className="truncate">{b.label}</span>
                            </span>
                            {active && <Check className="h-3.5 w-3.5 shrink-0 text-[#0071e3]" />}
                          </button>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>
            </motion.div>
          )}

          {/* Unified Assets & Links Quick Popover */}
          {miniMenu === 'assets' && (
            <motion.div
              key="menu-assets"
              initial={{ opacity: 0, y: 8, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 6, scale: 0.98 }}
              transition={{ duration: 0.16, ease: DOCK_EASE }}
              className="liquid-glass-light-popover w-[340px] self-start overflow-hidden rounded-[20px] p-3 text-[#1d1d1f]"
            >
              <div className="relative z-10">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-[12px] font-semibold text-[#1d1d1f]">
                    参考素材与外链 ({mediaTotal})
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => productInputRef.current?.click()}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-[#0071e3]/10 px-2 py-1 text-[11px] font-semibold text-[#0071e3] hover:bg-[#0071e3]/16"
                    >
                      <ImagePlus className="h-3 w-3" />
                      <span>传图</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setMiniMenu('none')}
                      className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-lg text-[#86868b] hover:bg-black/[0.06] hover:text-[#1d1d1f]"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={quickLinkUrl}
                    onChange={(e) => setQuickLinkUrl(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && handleQuickAddUrl(quickLinkUrl)) {
                        setQuickLinkUrl('');
                      }
                    }}
                    placeholder="粘贴图片直链或购买链接，回车添加…"
                    className="min-w-0 flex-1 rounded-xl border border-black/[0.1] bg-white/85 px-2.5 py-1.5 text-[11.5px] text-[#1d1d1f] placeholder-[#86868b] outline-none focus:border-[#0071e3]"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (handleQuickAddUrl(quickLinkUrl)) setQuickLinkUrl('');
                    }}
                    className="shrink-0 cursor-pointer rounded-xl bg-[#1d1d1f] px-3 py-1.5 text-[11.5px] font-semibold text-white hover:bg-[#0071e3]"
                  >
                    添加
                  </button>
                </div>

                {uploadedAssets.length > 0 && (
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {uploadedAssets.map((a) => (
                      <div
                        key={a.id}
                        className="group relative h-11 w-11 overflow-hidden rounded-lg ring-1 ring-black/[0.1]"
                      >
                        <img src={a.dataUrl} alt={a.name} className="h-full w-full object-cover" />
                        <button
                          type="button"
                          onClick={() =>
                            onUploadedAssetsChange(uploadedAssets.filter((x) => x.id !== a.id))
                          }
                          className="absolute inset-0 hidden cursor-pointer items-center justify-center bg-black/55 text-white group-hover:flex"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {merchantLinks.length > 0 && (
                  <div className="mt-2.5 space-y-1">
                    {merchantLinks.map((link) => (
                      <div
                        key={link.id}
                        className="flex items-center justify-between gap-2 rounded-lg bg-black/[0.04] px-2.5 py-1.5 text-[11px]"
                      >
                        <span className="truncate text-[#3a3a3c]">{link.url}</span>
                        <button
                          type="button"
                          onClick={() =>
                            onMerchantLinksChange(merchantLinks.filter((l) => l.id !== link.id))
                          }
                          className="shrink-0 cursor-pointer text-[#86868b] hover:text-[#ff3b30]"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {mediaTotal === 0 && (
                  <p className="mt-2.5 text-center text-[11px] text-[#86868b]">
                    暂未添加参考图或外链，上传后 AI 会自动融入页面
                  </p>
                )}
              </div>
            </motion.div>
          )}

          {/* 3-Step Guided Workflow Upward Card */}
          {aiDockView === 'workflow' && (
            <motion.div
              key="dock-workflow"
              initial={{ opacity: 0, y: 12, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 10, scale: 0.98 }}
              transition={{ duration: 0.2, ease: DOCK_EASE }}
              className="liquid-glass-light-popover flex h-[min(64vh,520px)] flex-col overflow-hidden rounded-[22px]"
            >
              <div className="relative z-10 flex shrink-0 items-center justify-between border-b border-black/[0.06] bg-white/70 px-4 py-2.5">
                <div className="flex items-center gap-2">
                  <Compass className="h-4 w-4 text-[#0071e3]" />
                  <span className="text-[12.5px] font-semibold text-[#1d1d1f]">
                    三步引导建站工作流
                  </span>
                  <span className="text-[11px] text-[#86868b]">
                    品牌素材 → 活动目标 → AI 锁定积木
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setAiDockView('none')}
                  className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-[#86868b] transition hover:bg-black/[0.06] hover:text-[#1d1d1f]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="relative z-10 min-h-0 flex-1 overflow-hidden">
                <GuidedWorkflowView
                  running={running}
                  onApplyThemeToCanvas={applyThemeToCanvas}
                  onStartBuild={({ prompt: wfPrompt, campaignGoal, lockedBrickTypes }) => {
                    void runAgent(wfPrompt, 'build', { campaignGoal, lockedBrickTypes });
                  }}
                />
              </div>
            </motion.div>
          )}

          {/* Conversation History Upward Drawer (White Liquid Glass) */}
          {aiDockView === 'history' && (
            <motion.div
              key="dock-history"
              initial={{ opacity: 0, y: 12, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 10, scale: 0.98 }}
              transition={{ duration: 0.2, ease: DOCK_EASE }}
              className="liquid-glass-light-popover flex max-h-[min(56vh,460px)] flex-col overflow-hidden rounded-[22px] text-[#1d1d1f]"
            >
              <div className="relative z-10 flex shrink-0 items-center justify-between border-b border-black/[0.06] bg-white/65 px-4 py-2.5">
                <div className="flex items-center gap-2">
                  <Clock className="h-3.5 w-3.5 text-[#0071e3]" />
                  <span className="text-[12.5px] font-semibold text-[#1d1d1f]">
                    AI 编排记录 ({userTurnCount})
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setAiDockView('none')}
                  className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-[#86868b] transition hover:bg-black/[0.06] hover:text-[#1d1d1f]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="relative z-10 min-h-0 flex-1 space-y-2.5 overflow-y-auto px-3.5 py-3">
                {turns.map((turn) => {
                  if (turn.role === 'user') {
                    return (
                      <div key={turn.id} className="flex flex-col items-end gap-1">
                        {turn.scopeLabel && (
                          <span className="text-[10px] font-medium text-[#86868b]">
                            {turn.scopeLabel}
                          </span>
                        )}
                        <div className="max-w-[85%] rounded-2xl rounded-br-md bg-[#1d1d1f] px-3 py-2 text-[12px] leading-[1.6] text-white shadow-xs">
                          {turn.content}
                        </div>
                      </div>
                    );
                  }

                  const hasSteps =
                    (turn.pageSteps?.length ?? 0) > 0 ||
                    (turn.blockSteps?.length ?? 0) > 0 ||
                    (turn.toolSteps?.length ?? 0) > 0;
                  const isStreaming = turn.status === 'streaming';
                  const completedBlocks = (turn.blockSteps ?? []).filter(
                    (s) => s.status === 'done' || s.status === 'fallback',
                  ).length;
                  const completedPages = (turn.pageSteps ?? []).filter(
                    (s) => s.status === 'done',
                  ).length;

                  return (
                    <div
                      key={turn.id}
                      className="rounded-2xl bg-white/85 p-3 text-[12px] leading-[1.65] text-[#1d1d1f] shadow-xs ring-1 ring-black/[0.06]"
                    >
                      {(isStreaming || hasSteps || turn.status === 'error') && (
                        <div className="mb-1.5 flex items-center justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-1.5">
                            {isStreaming ? (
                              <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[#0071e3]" />
                            ) : turn.status === 'error' ? (
                              <AlertCircle className="h-3.5 w-3.5 shrink-0 text-[#ff3b30]" />
                            ) : (
                              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#34c759]" />
                            )}
                            <span className="truncate text-[11px] font-semibold text-[#1d1d1f]">
                              {isStreaming
                                ? turn.stageText || '正在执行…'
                                : turn.status === 'error'
                                  ? '执行受阻'
                                  : turn.mode === 'build'
                                    ? completedPages > 0
                                      ? `已构建 ${completedPages} 个页面`
                                      : `已装配 ${completedBlocks} 个积木`
                                    : (turn.toolSteps?.length ?? 0) > 0
                                      ? `已执行 ${turn.toolSteps!.length} 项改动`
                                      : '已完成'}
                            </span>
                          </div>
                          {hasSteps && (
                            <button
                              type="button"
                              onClick={() =>
                                patchTurn(turn.id, (prev) => ({
                                  ...prev,
                                  stepsExpanded: !prev.stepsExpanded,
                                }))
                              }
                              className="inline-flex cursor-pointer items-center gap-0.5 text-[10.5px] font-medium text-[#6e6e73] hover:text-[#1d1d1f]"
                            >
                              <span>{turn.stepsExpanded ? '收起' : '步骤'}</span>
                              {turn.stepsExpanded ? (
                                <ChevronDown className="h-3 w-3" />
                              ) : (
                                <ChevronRight className="h-3 w-3" />
                              )}
                            </button>
                          )}
                        </div>
                      )}

                      {hasSteps && turn.stepsExpanded && renderTurnStepsLight(turn, false)}

                      {turn.content.trim().length > 0 && (
                        <div className="break-words [overflow-wrap:anywhere]">
                          {renderFormattedText(turn.content.trim())}
                        </div>
                      )}

                      {!isStreaming && (turn.meta || turn.undoSnapshot || turn.retryPayload) && turn.id !== 'welcome' && (
                        <div className="mt-2 flex items-center justify-between gap-2 border-t border-black/[0.06] pt-1.5">
                          <span className="truncate font-mono text-[10px] text-[#86868b]">
                            {turn.meta || ''}
                          </span>
                          <div className="flex shrink-0 items-center gap-1">
                            {(turn.status === 'error' || turn.status === 'aborted') &&
                              turn.retryPayload &&
                              !running && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void runAgent(turn.retryPayload!.prompt, turn.retryPayload!.mode, {
                                      generationScope: turn.retryPayload!.generationScope,
                                      lockedBrickTypes: turn.retryPayload!.lockedBrickTypes,
                                      campaignGoal: turn.retryPayload!.campaignGoal,
                                    })
                                  }
                                  className="inline-flex cursor-pointer items-center gap-1 rounded-md bg-[#0071e3]/10 px-2 py-0.5 text-[11px] font-semibold text-[#0071e3] transition hover:bg-[#0071e3]/18"
                                >
                                  <RefreshCw className="h-3 w-3" />
                                  <span>一键重试</span>
                                </button>
                              )}
                            {turn.undoSnapshot && (
                              <button
                                type="button"
                                onClick={() => handleRestoreSnapshot(turn.undoSnapshot!)}
                                className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium text-[#6e6e73] transition hover:bg-black/[0.05] hover:text-[#1d1d1f]"
                              >
                                <RotateCcw className="h-3 w-3" />
                                <span>还原</span>
                              </button>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
                <div ref={historyEndRef} />
              </div>
            </motion.div>
          )}

          {/* Live SSE Streaming Execution Ribbon (White Liquid Glass) */}
          {showLiveRibbon && activeRibbonTurn && (
            <motion.div
              key="dock-ribbon"
              initial={{ opacity: 0, y: 10, scale: 0.985 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.985 }}
              transition={{ duration: 0.18, ease: DOCK_EASE }}
              className="liquid-glass-light-popover rounded-[20px] px-3.5 py-2.5 text-[#1d1d1f]"
            >
              <div className="relative z-10 flex items-start justify-between gap-2.5">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    {activeRibbonTurn.status === 'streaming' ? (
                      <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[#0071e3]" />
                    ) : activeRibbonTurn.status === 'error' ? (
                      <AlertCircle className="h-3.5 w-3.5 shrink-0 text-[#ff3b30]" />
                    ) : (
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#34c759]" />
                    )}
                    <span className="truncate text-[11.5px] font-semibold text-[#1d1d1f]">
                      {activeRibbonTurn.status === 'streaming'
                        ? activeRibbonTurn.stageText || 'AI 正在实时编排画布…'
                        : activeRibbonTurn.status === 'error'
                          ? '执行受阻'
                          : activeRibbonTurn.planTitle || '画布更新完成'}
                    </span>
                    {activeRibbonTurn.meta && activeRibbonTurn.status !== 'streaming' && (
                      <span className="hidden truncate font-mono text-[10px] text-[#86868b] sm:inline">
                        {activeRibbonTurn.meta}
                      </span>
                    )}
                  </div>

                  {renderTurnStepsLight(activeRibbonTurn, true)}

                  {activeRibbonTurn.content.trim().length > 0 && (
                    <p className="mt-1.5 line-clamp-2 text-[11.5px] leading-relaxed text-[#3a3a3c]">
                      {renderFormattedText(activeRibbonTurn.content.trim())}
                    </p>
                  )}
                </div>

                <div className="flex shrink-0 items-center gap-1">
                  {activeRibbonTurn.status !== 'streaming' &&
                    (activeRibbonTurn.status === 'error' || activeRibbonTurn.status === 'aborted') &&
                    activeRibbonTurn.retryPayload &&
                    !running && (
                      <button
                        type="button"
                        onClick={() =>
                          void runAgent(
                            activeRibbonTurn.retryPayload!.prompt,
                            activeRibbonTurn.retryPayload!.mode,
                            {
                              generationScope: activeRibbonTurn.retryPayload!.generationScope,
                              lockedBrickTypes: activeRibbonTurn.retryPayload!.lockedBrickTypes,
                              campaignGoal: activeRibbonTurn.retryPayload!.campaignGoal,
                            },
                          )
                        }
                        className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-[#0071e3] px-2.5 py-1 text-[11px] font-semibold text-white shadow-xs transition hover:bg-[#0077ed]"
                      >
                        <RefreshCw className="h-3 w-3" />
                        <span>一键重试</span>
                      </button>
                    )}
                  {activeRibbonTurn.status !== 'streaming' && activeRibbonTurn.undoSnapshot && (
                    <button
                      type="button"
                      onClick={() => handleRestoreSnapshot(activeRibbonTurn.undoSnapshot!)}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-black/[0.06] px-2 py-1 text-[11px] font-medium text-[#1d1d1f] transition hover:bg-black/[0.1]"
                      title="一键还原到本次 AI 修改前的快照"
                    >
                      <RotateCcw className="h-3 w-3" />
                      <span>还原</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setAiDockView('history')}
                    className="inline-flex cursor-pointer items-center rounded-lg px-2 py-1 text-[11px] font-medium text-[#6e6e73] transition hover:bg-black/[0.05] hover:text-[#1d1d1f]"
                  >
                    详情
                  </button>
                  {activeRibbonTurn.status !== 'streaming' && (
                    <button
                      type="button"
                      onClick={dismissRibbon}
                      aria-label="收起状态条"
                      className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-[#86868b] transition hover:bg-black/[0.06] hover:text-[#1d1d1f]"
                      title="收起状态条"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Primary White Liquid-Glass Prompt Dock (Prompt-first Top + Converged Bottom Toolbar) */}
        <div className="liquid-glass-light rounded-[22px] px-4 pt-3.5 pb-3 text-[#1d1d1f]">
          {/* Hidden File Inputs */}
          <input
            ref={logoInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void handleLogoFile(file);
              e.target.value = '';
            }}
          />
          <input
            ref={productInputRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={(e) => {
              const files = Array.from(e.target.files ?? []);
              if (files.length > 0) void handleProductFiles(files);
              e.target.value = '';
            }}
          />

          {/* Row 1: Pure, Spacious Full-Width Prompt Input */}
          <textarea
            ref={textareaRef}
            rows={1}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void runAgent();
              }
            }}
            placeholder={
              selectedBlock
                ? `描述你想如何调整 @${resolveBrickLabel(selectedBlock.type)}（文案、样式、结构或绑 API）…`
                : '描述你的页面创意，或选中画布区块 @ 定向微调…'
            }
            className="relative z-10 block max-h-[116px] min-h-[44px] w-full resize-none bg-transparent px-0.5 text-[13.5px] leading-[1.55] text-[#1d1d1f] placeholder-[#1d1d1f]/44 caret-[#0071e3] outline-none"
          />

          {/* Row 2: Unified Converged Liquid-Glass Tool Strip */}
          <div className="relative z-10 mt-2.5 flex items-center justify-between gap-2">
            {/* Left Converged White Liquid-Glass Pill Controls */}
            <div className="flex min-w-0 flex-wrap items-center gap-1.5">
              {/* `[+]` Unified Add / Logo / Upload / Templates */}
              <button
                type="button"
                onClick={() => toggleMiniMenu('add')}
                aria-label="添加素材、参考图或示例模板"
                title="上传 Logo、素材图、外链或套用快捷模板"
                aria-expanded={miniMenu === 'add'}
                className={`inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-[11px] active:scale-[0.95] ${
                  miniMenu === 'add' ? 'liquid-glass-chip-active' : 'liquid-glass-chip'
                }`}
              >
                <Plus
                  className={`h-4 w-4 transition-transform duration-150 ${miniMenu === 'add' ? 'rotate-45' : ''}`}
                />
              </button>

              {/* `[ ✨ 智能整页 ▾ ]` or `[ @区块名 ▾ ]` Unified Scope Picker */}
              <button
                type="button"
                onClick={() => toggleMiniMenu('scope')}
                aria-expanded={miniMenu === 'scope'}
                title="切换整页编排、重搭整页或 @ 指定区块微调"
                className={`inline-flex h-8 max-w-[200px] cursor-pointer items-center gap-1.5 rounded-[11px] px-2.5 text-[12px] font-medium active:scale-[0.97] ${
                  selectedBlock || miniMenu === 'scope'
                    ? 'liquid-glass-chip-active'
                    : 'liquid-glass-chip'
                }`}
              >
                <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#0071e3]" />
                <span className="truncate">{scopeLabel}</span>
                <ChevronDown className="h-3 w-3 shrink-0 opacity-60" />
              </button>

              {/* `[ 🧭 三步引导 ]` Compact Pill */}
              <button
                type="button"
                onClick={() => handleToggleDockSheet('workflow')}
                aria-expanded={aiDockView === 'workflow'}
                title="三步引导建站：品牌素材 → 活动目标 → 锁定积木"
                className={`inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-[11px] px-2.5 text-[12px] font-medium active:scale-[0.97] ${
                  aiDockView === 'workflow' ? 'liquid-glass-chip-active' : 'liquid-glass-chip'
                }`}
              >
                <Compass className="h-3.5 w-3.5 shrink-0 opacity-75" />
                <span>三步引导</span>
              </button>

              {/* `[ 🖼️ N ▾ ]` Unified Assets & Links Pill */}
              <button
                type="button"
                onClick={() => toggleMiniMenu('assets')}
                aria-expanded={miniMenu === 'assets'}
                title="管理参考图片与商品转化链接"
                className={`inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-[11px] px-2.5 text-[12px] font-medium tabular-nums active:scale-[0.97] ${
                  miniMenu === 'assets' ? 'liquid-glass-chip-active' : 'liquid-glass-chip'
                }`}
              >
                <ImageIcon className="h-3.5 w-3.5 shrink-0 opacity-75" />
                <span>{mediaTotal}</span>
                <ChevronDown className="h-3 w-3 shrink-0 opacity-55" />
              </button>
            </div>

            {/* Right Quiet History Counter + Crisp Squircle Send / Stop CTA */}
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={() => handleToggleDockSheet('history')}
                aria-expanded={aiDockView === 'history'}
                title="查看 AI 编排历史记录与快照还原"
                className={`inline-flex h-8 cursor-pointer items-center gap-1 rounded-[11px] px-2 text-[12px] font-medium tabular-nums transition ${
                  aiDockView === 'history'
                    ? 'bg-black/[0.08] text-[#1d1d1f]'
                    : 'text-[#6e6e73] hover:bg-black/[0.055] hover:text-[#1d1d1f]'
                }`}
              >
                <Clock className="h-3.5 w-3.5" />
                <span>{userTurnCount}</span>
              </button>

              {running ? (
                <button
                  type="button"
                  onClick={handleStop}
                  aria-label="停止生成"
                  title="停止生成"
                  className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-[11px] bg-[#ff3b30] text-white shadow-[0_4px_14px_rgba(255,59,48,0.35),inset_0_1px_0_rgba(255,255,255,0.3)] transition hover:opacity-90 active:scale-95"
                >
                  <Square className="h-3 w-3 fill-current" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void runAgent()}
                  disabled={!prompt.trim()}
                  aria-label="发送 AI 指令"
                  title="发送指令 (Enter)"
                  className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-[11px] bg-gradient-to-b from-[#2c2c30] to-[#111114] text-white shadow-[0_4px_12px_rgba(15,23,42,0.22),inset_0_1px_0_rgba(255,255,255,0.22)] transition hover:from-[#1d1d1f] hover:to-[#000000] active:scale-95 disabled:cursor-default disabled:bg-none disabled:bg-black/[0.08] disabled:text-[#1d1d1f]/32 disabled:shadow-none"
                >
                  <ArrowUp className="h-4 w-4" strokeWidth={2.35} />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
