import { useCallback, useMemo, useRef, useState } from 'react';
import { createUsePuck } from '@puckeditor/core';
import { BRICK_CATALOG_MAP } from '@brick/bricks/catalog';
import {
  buildPageLinkUrl,
  createEmptyPageDocument,
  generateSafeThemeFromSeed,
  matchesBlockTarget,
  pageDocumentToPuckData,
  puckDataToPageDocument,
  setSiteBlockLinkByFieldPath,
  THEME_PRESETS,
  type AgentGenerationScope,
  type AgentStreamEvent,
  type BrandThemeTokens,
  type BrickNode,
  type MerchantLink,
  type PageApiConfig,
  type PageDocument,
  type PuckCompatibleData,
  type SiteDocument,
  type ThemePresetId,
  type UploadedAsset,
} from '@brick/spec';
import { extractBrandSeedColor, readFileAsOptimizedDataUrl } from '../brand/colorExtractor.js';
import { useCanvasStore } from '../canvas/canvasStore.js';
import { useStudioContext } from '../canvas/StudioContext.js';

const usePuckAgent = createUsePuck();

export interface BlockStepItem {
  index: number;
  type: string;
  label: string;
  goal: string;
  status: 'pending' | 'running' | 'done' | 'fallback';
}

export interface ToolStepItem {
  id: string;
  tool: string;
  summary: string;
  status: 'running' | 'done' | 'error';
}

export interface PageStepItem {
  pageId: string;
  slug: string;
  title: string;
  isHome: boolean;
  status: 'pending' | 'running' | 'done';
  blockCount?: number;
}

export interface ChatTurn {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  scopeLabel?: string;
  status?: 'streaming' | 'done' | 'error' | 'aborted';
  mode?: 'build' | 'patch';
  stageText?: string;
  planTitle?: string;
  blockSteps?: BlockStepItem[];
  pageSteps?: PageStepItem[];
  toolSteps?: ToolStepItem[];
  stepsExpanded?: boolean;
  meta?: string;
  retryPayload?: {
    prompt: string;
    mode?: 'auto' | 'build' | 'patch';
    generationScope?: AgentGenerationScope;
    lockedBrickTypes?: string[];
    campaignGoal?: string;
  };
  undoSnapshot?: {
    data: any;
    theme: BrandThemeTokens;
    dataSource: PageApiConfig;
    site?: SiteDocument;
    activePageId?: string;
  };
}

export const QUICK_PROMPTS = [
  {
    label: '精品咖啡挂耳快闪专场',
    tag: '零售',
    text: '我是精品咖啡品牌「KŌHĪ 焙所」，想做一个双十一买一送一的移动端+PC营销页，包含限时倒计时、优惠券领取、3款爆款挂耳豆、品质卖点、买家评价、留资领试饮表单和吸底抢购栏',
  },
  {
    label: '新中式茶饮开业活动页',
    tag: '餐饮',
    text: '新中式茶饮品牌「青露茶寮」新店开业，需要东方茶室风格的营销活动页：主打全场第二杯半价、新客立减券、4款招牌果茶展示和预约到店领伴手礼表单',
  },
  {
    label: '英雄联盟主题电竞宣传页',
    tag: '游戏',
    text: '帮我搭建一个英雄联盟（LOL）新赛季峡谷盛典宣传页：暗黑高燃电竞质感，包含赛季倒计时、限定皮肤/通行证礼包展示、核心玩法卖点、玩家口碑、赛事预约表单与吸底抢先预约栏',
  },
];

function stripLargeDataUrl(val: unknown): unknown {
  if (typeof val === 'string' && val.startsWith('data:image/') && val.length > 200) {
    return '[embedded-data-url]';
  }
  if (Array.isArray(val)) return val.map(stripLargeDataUrl);
  if (val && typeof val === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      out[k] = stripLargeDataUrl(v);
    }
    return out;
  }
  return val;
}

function compactBlocksForAgent(blocks: readonly BrickNode[]): BrickNode[] {
  return blocks.map((b) => {
    const cleaned = stripLargeDataUrl(b.props) as Record<string, unknown>;
    if (cleaned.apiBinding && typeof cleaned.apiBinding === 'object') {
      const { fallbackResponse: _drop, ...restBinding } = cleaned.apiBinding as Record<string, unknown>;
      cleaned.apiBinding = restBinding;
    }
    return {
      id: b.id,
      type: b.type,
      props: cleaned,
    };
  });
}

function summarizeBlock(block: BrickNode): string {
  const p = block.props as Record<string, any>;
  return String(p.headline || p.title || p.priceText || block.type).slice(0, 36);
}

/**
 * Encapsulates all Brick AI Agent orchestration logic:
 * SSE streaming, incremental canvas patching, snapshot rollback, brand logo extraction,
 * product asset uploads, and context-aware block targeting.
 */
export function useAgentSession() {
  const {
    site,
    activePageId,
    onReplaceSite,
    brandTheme,
    onBrandThemeChange,
    uploadedAssets,
    onUploadedAssetsChange,
    merchantLinks,
    onMerchantLinksChange,
    customBricks,
    onCustomBrickCreated,
    pageDataSource,
    onPageDataSourceChange,
  } = useStudioContext();

  const dispatch = usePuckAgent((s) => s.dispatch);
  const appState = usePuckAgent((s) => s.appState);
  const selectedItem = usePuckAgent((s) => s.selectedItem);
  const viewportPreset = useCanvasStore((s) => s.viewportPreset);

  const [prompt, setPrompt] = useState('');
  const [turns, setTurns] = useState<ChatTurn[]>([
    {
      id: 'welcome',
      role: 'assistant',
      status: 'done',
      content:
        '我可以直接操作整张画布：一句话生成单页或多页应用（自动配置导航与跨页按钮路由）、增删重排积木、批量换色或绑定动态 API 数据。点击画布任意区块即可自动切为局部微调。',
    },
  ]);
  const [running, setRunning] = useState(false);
  const [forceRebuild, setForceRebuild] = useState(false);
  const [generationScope, setGenerationScope] = useState<AgentGenerationScope>('auto');
  const [activeRibbonTurnId, setActiveRibbonTurnId] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const abortReasonRef = useRef<'manual' | 'timeout' | null>(null);

  const customLabelMap = useMemo(
    () => new Map(customBricks.map((c) => [c.name, c.label])),
    [customBricks],
  );

  const resolveBrickLabel = useCallback(
    (type: string) => BRICK_CATALOG_MAP.get(type)?.meta.label ?? customLabelMap.get(type) ?? type,
    [customLabelMap],
  );

  const selectedBlock: BrickNode | null = useMemo(() => {
    if (!selectedItem || forceRebuild) return null;
    const { id, ...rest } = (selectedItem.props ?? {}) as Record<string, unknown>;
    return {
      id: String(id || ''),
      type: String(selectedItem.type),
      props: rest,
    };
  }, [selectedItem, forceRebuild]);

  const applyPuckUpdate = useCallback(
    (nextDoc: PageDocument) => {
      const puckData = pageDocumentToPuckData(nextDoc);
      dispatch({ type: 'setData', data: puckData as any });
    },
    [dispatch],
  );

  const applyThemeToCanvas = useCallback(
    (nextTheme: BrandThemeTokens) => {
      const currDoc = puckDataToPageDocument(appState.data as unknown as PuckCompatibleData, {
        theme: nextTheme,
        assets: uploadedAssets,
        links: merchantLinks,
        dataSource: pageDataSource,
      });
      applyPuckUpdate({ ...currDoc, theme: nextTheme });
    },
    [appState.data, applyPuckUpdate, merchantLinks, pageDataSource, uploadedAssets],
  );

  const patchTurn = useCallback((turnId: string, updater: (prev: ChatTurn) => ChatTurn) => {
    setTurns((prev) => prev.map((t) => (t.id === turnId ? updater(t) : t)));
  }, []);

  const handleLogoFile = useCallback(
    async (file: File) => {
      const dataUrl = await readFileAsOptimizedDataUrl(file, 400);
      const extractedHex = await extractBrandSeedColor(dataUrl);
      const nextTheme = generateSafeThemeFromSeed({
        seedHex: extractedHex ?? brandTheme.seedHex,
        preset: brandTheme.preset,
        brandName: brandTheme.brandName,
        logoUrl: dataUrl,
      });
      onBrandThemeChange(nextTheme);
      applyThemeToCanvas(nextTheme);
      const turnId = `logo-${Date.now()}`;
      setTurns((prev) => [
        ...prev,
        {
          id: turnId,
          role: 'assistant',
          status: 'done',
          content: extractedHex
            ? `已识别 Logo 主色 \`${extractedHex}\` 并通过 OKLCH 对比度算法完成全页品牌换肤。`
            : '已将品牌 Logo 应用到当前画布。',
        },
      ]);
      setActiveRibbonTurnId(turnId);
    },
    [applyThemeToCanvas, brandTheme, onBrandThemeChange],
  );

  const handleProductFiles = useCallback(
    async (files: File[]) => {
      const list = files.slice(0, 3);
      if (list.length === 0) return;
      const nextAssets: UploadedAsset[] = [...uploadedAssets];
      for (const file of list) {
        const dataUrl = await readFileAsOptimizedDataUrl(file, 1000);
        nextAssets.push({
          id: `prod-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          name: file.name,
          kind: 'product',
          sourceType: 'upload',
          dataUrl,
          description: '',
        });
      }
      onUploadedAssetsChange(nextAssets.slice(0, 8));
    },
    [onUploadedAssetsChange, uploadedAssets],
  );

  const handleQuickAddUrl = useCallback(
    (rawUrl: string) => {
      const url = rawUrl.trim();
      if (!url) return false;
      const isImage = /\.(png|jpe?g|webp|gif|svg)(\?.*)?$/i.test(url);
      if (isImage) {
        const nextAsset: UploadedAsset = {
          id: `url-${Date.now()}`,
          name: '外链图片',
          kind: 'product',
          sourceType: 'url',
          dataUrl: url,
          description: '外部图片链接',
        };
        onUploadedAssetsChange([...uploadedAssets, nextAsset].slice(0, 8));
      } else {
        const next: MerchantLink = {
          id: `link-${Date.now()}`,
          label: '自定义跳转链',
          kind: 'buy',
          url,
        };
        onMerchantLinksChange([...merchantLinks, next].slice(0, 8));
      }
      return true;
    },
    [merchantLinks, onMerchantLinksChange, onUploadedAssetsChange, uploadedAssets],
  );

  const handlePresetPick = useCallback(
    (presetId: ThemePresetId) => {
      const nextTheme = generateSafeThemeFromSeed({
        seedHex: brandTheme.logoUrl ? brandTheme.seedHex : THEME_PRESETS[presetId].defaultSeed,
        preset: presetId,
        brandName: brandTheme.brandName,
        logoUrl: brandTheme.logoUrl,
      });
      onBrandThemeChange(nextTheme);
      applyThemeToCanvas(nextTheme);
    },
    [applyThemeToCanvas, brandTheme, onBrandThemeChange],
  );

  const handleStop = useCallback(() => {
    abortReasonRef.current = 'manual';
    abortRef.current?.abort();
    setRunning(false);
  }, []);

  const handleRestoreSnapshot = useCallback(
    (snapshot: {
      data: any;
      theme: BrandThemeTokens;
      dataSource: PageApiConfig;
      site?: SiteDocument;
      activePageId?: string;
    }) => {
      if (snapshot.site) {
        onReplaceSite(snapshot.site, snapshot.activePageId, { remountCanvas: true, persist: true });
        useCanvasStore.getState().showCanvasToast('已还原到 AI 修改前快照', { tone: 'success' });
        return;
      }
      onBrandThemeChange(snapshot.theme);
      onPageDataSourceChange(snapshot.dataSource, snapshot.dataSource.fallbackResponse ?? null);
      dispatch({ type: 'setData', data: snapshot.data });
      useCanvasStore.getState().showCanvasToast('已还原到 AI 修改前快照', { tone: 'success' });
    },
    [dispatch, onBrandThemeChange, onPageDataSourceChange, onReplaceSite],
  );

  const runAgent = useCallback(
    async (
      overridePrompt?: string,
      modeOverride?: 'auto' | 'build' | 'patch',
      extra?: {
        lockedBrickTypes?: string[];
        campaignGoal?: string;
        generationScope?: AgentGenerationScope;
      },
    ) => {
      const text = (overridePrompt ?? prompt).trim();
      if (!text || running) return;
      const effectiveScope = extra?.generationScope ?? generationScope;
      const effectiveMode =
        modeOverride ??
        (effectiveScope === 'multi-page' && !selectedBlock
          ? 'auto'
          : forceRebuild
            ? 'build'
            : 'auto');

      setPrompt('');
      setRunning(true);
      useCanvasStore.getState().setAiDockView('none');

      const snapshotData = structuredClone(appState.data);
      const snapshotSite = structuredClone(site);
      const snapshotActivePageId = activePageId;
      const snapshot = {
        data: snapshotData,
        theme: brandTheme,
        dataSource: structuredClone(pageDataSource),
        site: snapshotSite,
        activePageId: snapshotActivePageId,
      };

      const userMsgId = `u-${Date.now()}`;
      const aiMsgId = `a-${Date.now() + 1}`;
      const activeScope =
        extra?.lockedBrickTypes && extra.lockedBrickTypes.length > 0
          ? `工作流搭建 · 锁定 ${extra.lockedBrickTypes.length} 块`
          : effectiveScope === 'multi-page'
            ? '多页应用构建'
            : effectiveMode !== 'build' && selectedBlock
              ? `局部微调：${resolveBrickLabel(selectedBlock.type)}`
              : effectiveMode === 'build'
                ? '整页搭建'
                : undefined;

      setTurns((prev) => [
        ...prev,
        { id: userMsgId, role: 'user', content: text, scopeLabel: activeScope },
        {
          id: aiMsgId,
          role: 'assistant',
          content: '',
          status: 'streaming',
          stageText: '正在连接 Brick Agent…',
          blockSteps: [],
          pageSteps: [],
          toolSteps: [],
          stepsExpanded: true,
          undoSnapshot: snapshot,
        },
      ]);
      setActiveRibbonTurnId(aiMsgId);

      let workingDoc = puckDataToPageDocument(snapshotData as unknown as PuckCompatibleData, {
        theme: brandTheme,
        assets: uploadedAssets,
        links: merchantLinks,
        dataSource: pageDataSource,
      });
      let workingSite: SiteDocument = structuredClone(snapshotSite);
      let workingActivePageId = snapshotActivePageId;
      let multiPageStarted = false;
      let plannedSiteName = workingSite.name;
      let plannedHomeId = workingSite.homePageId;

      const pageOutline = workingDoc.blocks.map((b) => ({
        id: b.id,
        type: b.type,
        label: resolveBrickLabel(b.type),
        summary: summarizeBlock(b),
      }));

      const sitePagesPayload = workingSite.pages.map((p) => ({
        id: p.id,
        slug: p.slug,
        title: p.title,
        isHome: p.id === workingSite.homePageId || p.isHome,
        blockCount: p.document.blocks.length,
        blocks: p.document.blocks.map((b) => ({
          id: b.id,
          type: b.type,
          summary: summarizeBlock(b),
        })),
      }));

      const controller = new AbortController();
      abortRef.current = controller;
      abortReasonRef.current = null;
      const retryPayload = {
        prompt: text,
        mode: effectiveMode,
        generationScope: effectiveScope,
        lockedBrickTypes: extra?.lockedBrickTypes,
        campaignGoal: extra?.campaignGoal,
      };
      let timeoutTimer: number | undefined;
      const resetTimeout = () => {
        if (timeoutTimer !== undefined) window.clearTimeout(timeoutTimer);
        timeoutTimer = window.setTimeout(() => {
          abortReasonRef.current = 'timeout';
          controller.abort();
        }, 45_000);
      };
      resetTimeout();

      let receivedDone = false;

      const syncWorkingDocIntoSite = (targetPageId: string, nextDoc: PageDocument) => {
        workingSite = {
          ...workingSite,
          pages: workingSite.pages.map((p) =>
            p.id === targetPageId
              ? { ...p, title: nextDoc.title || p.title, document: nextDoc }
              : p,
          ),
        };
      };

      const handleEvent = (ev: AgentStreamEvent) => {
        switch (ev.type) {
          case 'stage':
            patchTurn(aiMsgId, (t) => ({ ...t, stageText: ev.message }));
            break;

          case 'outline_ready':
            patchTurn(aiMsgId, (t) => ({
              ...t,
              mode: 'build',
              planTitle: ev.title,
              blockSteps: ev.blocks.map((b) => ({
                index: b.index,
                type: b.type,
                label: b.label,
                goal: b.goal,
                status: 'pending',
              })),
            }));
            break;

          case 'site_outline_ready':
            plannedSiteName = ev.siteName;
            plannedHomeId = ev.homePageId;
            workingSite = {
              ...workingSite,
              name: ev.siteName,
              homePageId: ev.homePageId,
              sharedTheme: ev.theme,
            };
            useCanvasStore.getState().setShowRouteEdges(true);
            patchTurn(aiMsgId, (t) => ({
              ...t,
              mode: 'build',
              planTitle: `${ev.siteName}（${ev.pages.length} 页多端应用）`,
              pageSteps: ev.pages.map((p) => ({
                pageId: p.id,
                slug: p.slug,
                title: p.title,
                isHome: p.isHome,
                status: 'pending',
                blockCount: p.blocks.length,
              })),
            }));
            break;

          case 'page_created': {
            useCanvasStore.getState().markPageRecentlyCreated(ev.pageId);
            const blankPageDoc = createEmptyPageDocument({
              title: ev.title,
              description: ev.description,
              theme: workingSite.sharedTheme,
              assets: workingSite.sharedAssets,
              blocks: [],
            });
            const newSitePage = {
              id: ev.pageId,
              slug: ev.slug,
              title: ev.title,
              isHome: ev.isHome,
              document: blankPageDoc,
              canvasPosition: ev.canvasPosition,
            };
            if (!multiPageStarted) {
              multiPageStarted = true;
              workingActivePageId = ev.pageId;
              workingDoc = blankPageDoc;
              workingSite = {
                ...workingSite,
                name: plannedSiteName || workingSite.name,
                homePageId: plannedHomeId || ev.pageId,
                pages: [newSitePage],
              };
              onReplaceSite(workingSite, ev.pageId, { remountCanvas: false, persist: false });
              applyPuckUpdate(workingDoc);
            } else {
              workingSite = {
                ...workingSite,
                pages: [...workingSite.pages.filter((p) => p.id !== ev.pageId), newSitePage],
              };
              onReplaceSite(workingSite, workingActivePageId, { remountCanvas: false, persist: false });
            }
            patchTurn(aiMsgId, (t) => ({
              ...t,
              pageSteps: (t.pageSteps ?? []).map((ps) =>
                ps.pageId === ev.pageId ? { ...ps, status: 'running' } : ps,
              ),
            }));
            break;
          }

          case 'page_done':
            patchTurn(aiMsgId, (t) => ({
              ...t,
              pageSteps: (t.pageSteps ?? []).map((ps) =>
                ps.pageId === ev.pageId
                  ? { ...ps, status: 'done', blockCount: ev.blockCount }
                  : ps,
              ),
            }));
            useCanvasStore.getState().requestFitView();
            break;

          case 'block_progress':
            patchTurn(aiMsgId, (t) => ({
              ...t,
              blockSteps: (t.blockSteps ?? []).map((step) =>
                step.index === ev.index ? { ...step, status: ev.status } : step,
              ),
            }));
            break;

          case 'tool_call':
            patchTurn(aiMsgId, (t) => {
              const existing = t.toolSteps ?? [];
              const idx = existing.findIndex((s) => s.id === ev.id);
              const nextItem: ToolStepItem = {
                id: ev.id,
                tool: ev.tool,
                summary: ev.summary,
                status: ev.status,
              };
              const nextSteps =
                idx >= 0
                  ? existing.map((s, i) => (i === idx ? nextItem : s))
                  : [...existing, nextItem];
              return { ...t, mode: t.mode ?? 'patch', toolSteps: nextSteps };
            });
            break;

          case 'page_reset':
            workingDoc = { ...workingDoc, title: ev.title, description: ev.description, blocks: [] };
            syncWorkingDocIntoSite(workingActivePageId, workingDoc);
            applyPuckUpdate(workingDoc);
            break;

          case 'theme_patch':
            workingDoc = { ...workingDoc, theme: ev.theme };
            workingSite = {
              ...workingSite,
              sharedTheme: ev.theme,
              pages: workingSite.pages.map((p) => ({
                ...p,
                document: { ...p.document, theme: ev.theme },
              })),
            };
            onBrandThemeChange(ev.theme);
            applyPuckUpdate(workingDoc);
            break;

          case 'data_source_patch':
            workingDoc = { ...workingDoc, dataSource: ev.dataSource };
            syncWorkingDocIntoSite(workingActivePageId, workingDoc);
            onPageDataSourceChange(ev.dataSource, ev.latestResponse ?? null);
            applyPuckUpdate(workingDoc);
            break;

          case 'custom_brick_created':
            onCustomBrickCreated(ev.spec);
            break;

          case 'block_append': {
            const targetPageId = ev.pageId ?? workingActivePageId;
            if (targetPageId === workingActivePageId) {
              workingDoc = { ...workingDoc, blocks: [...workingDoc.blocks, ev.block] };
              syncWorkingDocIntoSite(workingActivePageId, workingDoc);
              applyPuckUpdate(workingDoc);
              if (multiPageStarted) {
                onReplaceSite(workingSite, workingActivePageId, { remountCanvas: false, persist: false });
              }
            } else {
              workingSite = {
                ...workingSite,
                pages: workingSite.pages.map((p) =>
                  p.id === targetPageId
                    ? { ...p, document: { ...p.document, blocks: [...p.document.blocks, ev.block] } }
                    : p,
                ),
              };
              onReplaceSite(workingSite, workingActivePageId, { remountCanvas: false, persist: false });
            }
            break;
          }

          case 'site_patch': {
            const act = ev.action;
            if (act.kind === 'add_subpage') {
              useCanvasStore.getState().markPageRecentlyCreated(act.page.id);
              const newPageUrl = buildPageLinkUrl(act.page.id);
              const existingPages = act.syncNavbars
                ? workingSite.pages.map((p) => {
                    let pageChanged = false;
                    const nextBlocks = p.document.blocks.map((b) => {
                      if (b.type !== 'SiteNavbar') return b;
                      const links = Array.isArray((b.props as any)?.links)
                        ? ([...(b.props as any).links] as Array<{ label: string; linkUrl: string }>)
                        : [];
                      if (links.some((l) => l.linkUrl === newPageUrl) || links.length >= 6) {
                        return b;
                      }
                      pageChanged = true;
                      return {
                        ...b,
                        props: {
                          ...b.props,
                          links: [...links, { label: act.page.title.slice(0, 10), linkUrl: newPageUrl }],
                        },
                      };
                    });
                    if (!pageChanged) return p;
                    return { ...p, document: { ...p.document, blocks: nextBlocks } };
                  })
                : workingSite.pages;

              workingSite = {
                ...workingSite,
                pages: [...existingPages, act.page],
              };
              const refreshedActive = workingSite.pages.find((p) => p.id === workingActivePageId);
              if (refreshedActive) {
                workingDoc = refreshedActive.document;
                applyPuckUpdate(workingDoc);
              }
              useCanvasStore.getState().setShowRouteEdges(true);
              onReplaceSite(workingSite, workingActivePageId, { remountCanvas: false, persist: true });
              window.setTimeout(() => useCanvasStore.getState().requestFitView(), 80);
            } else if (act.kind === 'update_page_block_link') {
              workingSite = setSiteBlockLinkByFieldPath(
                workingSite,
                act.pageId,
                act.blockId,
                act.fieldPath,
                act.targetUrl,
              );
              if (act.ctaText && act.fieldPath === 'ctaUrl') {
                workingSite = {
                  ...workingSite,
                  pages: workingSite.pages.map((p) =>
                    p.id === act.pageId
                      ? {
                          ...p,
                          document: {
                            ...p.document,
                            blocks: p.document.blocks.map((b) =>
                              b.id === act.blockId ? { ...b, props: { ...b.props, ctaText: act.ctaText } } : b,
                            ),
                          },
                        }
                      : p,
                  ),
                };
              }
              const updatedActive = workingSite.pages.find((p) => p.id === workingActivePageId);
              if (updatedActive && act.pageId === workingActivePageId) {
                workingDoc = updatedActive.document;
                applyPuckUpdate(workingDoc);
              }
              onReplaceSite(workingSite, workingActivePageId, { remountCanvas: false, persist: true });
            } else if (act.kind === 'update_page_block_props') {
              workingSite = {
                ...workingSite,
                pages: workingSite.pages.map((p) =>
                  p.id === act.pageId
                    ? {
                        ...p,
                        document: {
                          ...p.document,
                          blocks: p.document.blocks.map((b) =>
                            b.id === act.blockId ? { ...b, props: { ...b.props, ...act.patch } } : b,
                          ),
                        },
                      }
                    : p,
                ),
              };
              if (act.pageId === workingActivePageId) {
                workingDoc = {
                  ...workingDoc,
                  blocks: workingDoc.blocks.map((b) =>
                    b.id === act.blockId ? { ...b, props: { ...b.props, ...act.patch } } : b,
                  ),
                };
                applyPuckUpdate(workingDoc);
              }
              onReplaceSite(workingSite, workingActivePageId, { remountCanvas: false, persist: true });
            } else if (act.kind === 'update_site_theme') {
              const nextTheme = generateSafeThemeFromSeed({
                seedHex: act.seedHex ?? workingSite.sharedTheme.seedHex,
                preset: act.preset ?? workingSite.sharedTheme.preset,
                brandName: act.brandName ?? workingSite.sharedTheme.brandName,
                logoUrl: workingSite.sharedTheme.logoUrl,
                modeOverride: act.mode,
              });
              workingDoc = { ...workingDoc, theme: nextTheme };
              workingSite = {
                ...workingSite,
                sharedTheme: nextTheme,
                pages: workingSite.pages.map((p) => ({
                  ...p,
                  document: { ...p.document, theme: nextTheme },
                })),
              };
              onBrandThemeChange(nextTheme);
              applyPuckUpdate(workingDoc);
            }
            break;
          }

          case 'canvas_patch': {
            const act = ev.action;
            if (act.kind === 'update_block_props') {
              workingDoc = {
                ...workingDoc,
                blocks: workingDoc.blocks.map((b) =>
                  b.id === act.blockId ? { ...b, props: { ...b.props, ...act.patch } } : b,
                ),
              };
            } else if (act.kind === 'batch_update_colors') {
              workingDoc = {
                ...workingDoc,
                blocks: workingDoc.blocks.map((b) => {
                  if (!matchesBlockTarget(act.target, b.id, b.type)) return b;
                  const colorPatch: Record<string, unknown> = {};
                  if (act.buttonBgColor !== undefined) colorPatch.buttonBgColor = act.buttonBgColor;
                  if (act.buttonTextColor !== undefined) colorPatch.buttonTextColor = act.buttonTextColor;
                  if (act.numberColor !== undefined) colorPatch.numberColor = act.numberColor;
                  return { ...b, props: { ...b.props, ...colorPatch } };
                }),
              };
            } else if (act.kind === 'insert_block') {
              const next = [...workingDoc.blocks];
              next.splice(Math.min(act.index, next.length), 0, act.block);
              workingDoc = { ...workingDoc, blocks: next };
            } else if (act.kind === 'move_block') {
              const idx = workingDoc.blocks.findIndex((b) => b.id === act.blockId);
              if (idx >= 0) {
                const next = [...workingDoc.blocks];
                const [moved] = next.splice(idx, 1);
                if (moved) next.splice(Math.min(act.toIndex, next.length), 0, moved);
                workingDoc = { ...workingDoc, blocks: next };
              }
            } else if (act.kind === 'reorder_blocks') {
              const byId = new Map(workingDoc.blocks.map((b) => [b.id, b]));
              const ordered: BrickNode[] = [];
              for (const id of act.blockIds) {
                const found = byId.get(id);
                if (found) {
                  ordered.push(found);
                  byId.delete(id);
                }
              }
              for (const rest of byId.values()) ordered.push(rest);
              workingDoc = { ...workingDoc, blocks: ordered };
            } else if (act.kind === 'remove_block') {
              workingDoc = {
                ...workingDoc,
                blocks: workingDoc.blocks.filter((b) => b.id !== act.blockId),
              };
            } else if (act.kind === 'replace_block') {
              workingDoc = {
                ...workingDoc,
                blocks: workingDoc.blocks.map((b) => (b.id === act.blockId ? act.block : b)),
              };
            } else if (act.kind === 'update_page_meta') {
              workingDoc = {
                ...workingDoc,
                title: act.title ?? workingDoc.title,
                description: act.description ?? workingDoc.description,
              };
            } else if (act.kind === 'update_brand_theme') {
              const nextTheme = generateSafeThemeFromSeed({
                seedHex: act.seedHex ?? workingDoc.theme.seedHex,
                preset: act.preset ?? workingDoc.theme.preset,
                brandName: act.brandName ?? workingDoc.theme.brandName,
                logoUrl: workingDoc.theme.logoUrl,
                modeOverride: act.mode,
              });
              workingDoc = { ...workingDoc, theme: nextTheme };
              onBrandThemeChange(nextTheme);
            }
            syncWorkingDocIntoSite(workingActivePageId, workingDoc);
            applyPuckUpdate(workingDoc);
            break;
          }

          case 'assistant_text':
            patchTurn(aiMsgId, (t) => ({ ...t, content: t.content + ev.delta }));
            break;

          case 'error':
            patchTurn(aiMsgId, (t) => ({
              ...t,
              status: 'error',
              stageText: undefined,
              retryPayload,
              content: t.content ? `${t.content}\n${ev.message}` : ev.message,
            }));
            break;

          case 'done': {
            receivedDone = true;
            if (multiPageStarted) {
              onReplaceSite(workingSite, workingActivePageId, { remountCanvas: false, persist: true });
              window.setTimeout(() => useCanvasStore.getState().requestFitView(), 80);
            }
            const sec = (ev.usage.latencyMs / 1000).toFixed(1);
            const totalTokens = ev.usage.inputTokens + ev.usage.outputTokens;
            const metaText = `${ev.usage.model} · ${sec}s · ${totalTokens.toLocaleString()} tokens`;
            patchTurn(aiMsgId, (t) => ({
              ...t,
              status: t.status === 'error' ? 'error' : 'done',
              mode: ev.mode,
              stageText: undefined,
              stepsExpanded: false,
              content:
                t.content.trim() ||
                (ev.mode === 'build'
                  ? multiPageStarted
                    ? `已完成多页应用搭建（共 ${workingSite.pages.length} 页）。`
                    : `已完成页面搭建（共 ${workingDoc.blocks.length} 个积木区块）。`
                  : '画布已按指令完成局部更新。'),
              meta: metaText,
            }));
            setForceRebuild(false);
            break;
          }
        }
      };

      const processFrame = (frame: string) => {
        const dataLines = frame
          .split('\n')
          .filter((line) => line.startsWith('data:'))
          .map((line) => line.slice(5).trim());
        if (dataLines.length === 0) return;
        try {
          const parsed = JSON.parse(dataLines.join('\n')) as AgentStreamEvent;
          handleEvent(parsed);
        } catch {
          // Ignore partial non-JSON chunk
        }
      };

      try {
        const response = await fetch('/api/agent/run', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            prompt: text,
            mode: effectiveMode,
            generationScope: effectiveScope,
            activeViewport: viewportPreset,
            brandTheme,
            activePageId: workingActivePageId,
            sitePages: sitePagesPayload,
            pageTitle: workingDoc.title,
            pageDescription: workingDoc.description,
            pageOutline,
            currentBlocks: compactBlocksForAgent(workingDoc.blocks),
            selectedBlock: effectiveMode === 'build' ? null : selectedBlock,
            uploadedAssets,
            merchantLinks,
            dataSource: pageDataSource,
            lockedBrickTypes: extra?.lockedBrickTypes ?? [],
            campaignGoal: extra?.campaignGoal ?? '',
            conversationHistory: turns
              .filter((t) => t.content.trim().length > 0 && t.id !== 'welcome')
              .slice(-10)
              .map((m) => ({ role: m.role, content: m.content })),
          }),
        });

        if (!response.ok || !response.body) {
          throw new Error(`服务响应异常 (${response.status})`);
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          resetTimeout();
          buffer += decoder.decode(value, { stream: true }).replaceAll('\r\n', '\n');
          const frames = buffer.split('\n\n');
          buffer = frames.pop() ?? '';
          for (const frame of frames) {
            processFrame(frame);
          }
        }

        if (buffer.trim()) {
          processFrame(buffer.trim());
        }

        if (!receivedDone) {
          patchTurn(aiMsgId, (t) => ({
            ...t,
            status: t.status === 'error' ? 'error' : 'done',
            stageText: undefined,
            stepsExpanded: false,
            content: t.content.trim() || '画布已更新完成。',
          }));
        }
      } catch (err: any) {
        if (err?.name === 'AbortError' && abortReasonRef.current === 'timeout') {
          patchTurn(aiMsgId, (t) => ({
            ...t,
            status: 'error',
            stageText: undefined,
            retryPayload,
            content: 'AI 响应超时（超过 45 秒未返回数据），请点击「一键重试」或精简指令后重新发送。',
          }));
        } else if (err?.name === 'AbortError') {
          patchTurn(aiMsgId, (t) => ({
            ...t,
            status: 'aborted',
            stageText: undefined,
            retryPayload,
            content: t.content.trim() || '已手动停止本次生成。',
          }));
        } else {
          const isOffline = typeof navigator !== 'undefined' && !navigator.onLine;
          const isNetworkErr =
            isOffline ||
            /Failed to fetch|NetworkError|Load failed|ERR_NETWORK/i.test(String(err?.message || ''));
          const msg = isOffline
            ? '网络连接已断开，请恢复网络后点击「一键重试」。'
            : isNetworkErr
              ? '无法连接到 AI 编排服务（agent-server :8787），请确认服务正在运行后点击「一键重试」。'
              : `请求失败：${err?.message || '服务暂时不可用，请稍后重试'}`;
          patchTurn(aiMsgId, (t) => ({
            ...t,
            status: 'error',
            stageText: undefined,
            retryPayload,
            content: msg,
          }));
        }
      } finally {
        if (timeoutTimer !== undefined) window.clearTimeout(timeoutTimer);
        abortReasonRef.current = null;
        setRunning(false);
        abortRef.current = null;
      }
    },
    [
      activePageId,
      appState.data,
      applyPuckUpdate,
      brandTheme,
      forceRebuild,
      generationScope,
      merchantLinks,
      onBrandThemeChange,
      onCustomBrickCreated,
      onPageDataSourceChange,
      onReplaceSite,
      pageDataSource,
      patchTurn,
      prompt,
      resolveBrickLabel,
      running,
      selectedBlock,
      site,
      turns,
      uploadedAssets,
      viewportPreset,
    ],
  );

  const activeRibbonTurn = useMemo(
    () => (activeRibbonTurnId ? turns.find((t) => t.id === activeRibbonTurnId) ?? null : null),
    [activeRibbonTurnId, turns],
  );

  return {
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
    handlePresetPick,
    handleStop,
    handleRestoreSnapshot,
    runAgent,
    activeRibbonTurn,
    dismissRibbon: () => setActiveRibbonTurnId(null),
  };
}
