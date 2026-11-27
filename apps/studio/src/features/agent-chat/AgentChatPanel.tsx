import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createUsePuck } from '@puckeditor/core';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Circle,
  ImagePlus,
  Link2,
  Loader2,
  RotateCcw,
  Send,
  Sparkles,
  Square,
  Trash2,
  Upload,
  Wrench,
} from 'lucide-react';
import { BRICK_CATALOG_MAP } from '@brick/bricks/catalog';
import {
  generateSafeThemeFromSeed,
  matchesBlockTarget,
  pageDocumentToPuckData,
  puckDataToPageDocument,
  THEME_PRESETS,
  type AgentStreamEvent,
  type BrandThemeTokens,
  type BrickNode,
  type MerchantLink,
  type PageApiConfig,
  type PageDocument,
  type PuckCompatibleData,
  type ThemePresetId,
  type UploadedAsset,
} from '@brick/spec';
import { extractBrandSeedColor, readFileAsOptimizedDataUrl } from '../brand/colorExtractor.js';
import { useStudioContext } from '../canvas/StudioContext.js';
import { GuidedWorkflowView } from './GuidedWorkflowView.js';

const usePuckStudio = createUsePuck();

interface BlockStepItem {
  index: number;
  type: string;
  label: string;
  goal: string;
  status: 'pending' | 'running' | 'done' | 'fallback';
}

interface ToolStepItem {
  id: string;
  tool: string;
  summary: string;
  status: 'running' | 'done' | 'error';
}

interface ChatTurn {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  scopeLabel?: string;
  status?: 'streaming' | 'done' | 'error' | 'aborted';
  mode?: 'build' | 'patch';
  stageText?: string;
  planTitle?: string;
  blockSteps?: BlockStepItem[];
  toolSteps?: ToolStepItem[];
  stepsExpanded?: boolean;
  meta?: string;
  undoSnapshot?: { data: any; theme: BrandThemeTokens; dataSource: PageApiConfig };
}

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

const QUICK_PROMPTS = [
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

function summarizeBlock(block: BrickNode): string {
  const p = block.props as Record<string, any>;
  return String(p.headline || p.title || p.priceText || block.type).slice(0, 36);
}

function renderFormattedText(text: string): React.ReactNode {
  const lines = text.split('\n');
  return lines.map((line, lineIdx) => {
    const parts = line.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
    return (
      <React.Fragment key={lineIdx}>
        {parts.map((part, pIdx) => {
          if (part.startsWith('**') && part.endsWith('**')) {
            return (
              <strong key={pIdx} className="font-semibold text-[#0f1419]">
                {part.slice(2, -2)}
              </strong>
            );
          }
          if (part.startsWith('`') && part.endsWith('`')) {
            return (
              <code
                key={pIdx}
                className="rounded bg-[#eef0f4] px-1 py-0.5 font-mono text-[11px] text-[#0f1419]"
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

export const AgentChatPanel: React.FC = () => {
  const {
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
    aiChatFocusSignal,
  } = useStudioContext();
  const dispatch = usePuckStudio((s) => s.dispatch);
  const appState = usePuckStudio((s) => s.appState);
  const selectedItem = usePuckStudio((s) => s.selectedItem);

  const [panelTab, setPanelTab] = useState<'workflow' | 'chat'>('workflow');
  const [prompt, setPrompt] = useState('');
  const [turns, setTurns] = useState<ChatTurn[]>([
    {
      id: 'welcome',
      role: 'assistant',
      status: 'done',
      content:
        '我可以直接操作整个页面：一键整页搭建、增删重排积木、批量修改全页按钮/数字颜色、按规范定制并插入新组件，或接入 Google 规范 API 自动绑定字段与交互规则。你也可以切到「引导工作流」分步搭建。',
    },
  ]);
  const [running, setRunning] = useState(false);
  const [forceRebuild, setForceRebuild] = useState(false);
  const [showAssetDrawer, setShowAssetDrawer] = useState(false);
  const [quickLinkUrl, setQuickLinkUrl] = useState('');

  const abortRef = useRef<AbortController | null>(null);
  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const productInputRef = useRef<HTMLInputElement | null>(null);
  const promptInputRef = useRef<HTMLTextAreaElement | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [turns]);

  useEffect(() => {
    if (aiChatFocusSignal === 0) return;
    setPanelTab('chat');
    setForceRebuild(false);
    window.requestAnimationFrame(() => {
      promptInputRef.current?.focus();
    });
  }, [aiChatFocusSignal]);

  const customLabelMap = useMemo(
    () => new Map(customBricks.map((c) => [c.name, c.label])),
    [customBricks],
  );

  const resolveBrickLabel = (type: string) =>
    BRICK_CATALOG_MAP.get(type)?.meta.label ?? customLabelMap.get(type) ?? type;

  const selectedBlock: BrickNode | null = useMemo(() => {
    if (!selectedItem || forceRebuild) return null;
    const { id, ...rest } = (selectedItem.props ?? {}) as Record<string, unknown>;
    return {
      id: String(id || ''),
      type: String(selectedItem.type),
      props: rest,
    };
  }, [selectedItem, forceRebuild]);

  const applyPuckUpdate = (nextDoc: PageDocument) => {
    const puckData = pageDocumentToPuckData(nextDoc);
    dispatch({ type: 'setData', data: puckData as any });
  };

  const applyThemeToCanvas = (nextTheme: BrandThemeTokens) => {
    const currDoc = puckDataToPageDocument(appState.data as unknown as PuckCompatibleData, {
      theme: nextTheme,
      assets: uploadedAssets,
      links: merchantLinks,
      dataSource: pageDataSource,
    });
    applyPuckUpdate({ ...currDoc, theme: nextTheme });
  };

  const patchTurn = (turnId: string, updater: (prev: ChatTurn) => ChatTurn) => {
    setTurns((prev) => prev.map((t) => (t.id === turnId ? updater(t) : t)));
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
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
    setTurns((prev) => [
      ...prev,
      {
        id: `logo-${Date.now()}`,
        role: 'assistant',
        status: 'done',
        content: extractedHex
          ? `已识别 Logo 主色 \`${extractedHex}\` 并通过 OKLCH 对比度算法自动完成全页换肤。`
          : '已将品牌 Logo 应用到首屏。',
      },
    ]);
    e.target.value = '';
  };

  const handleProductUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []).slice(0, 3);
    if (files.length === 0) return;
    const nextAssets: UploadedAsset[] = [...uploadedAssets];
    for (const file of files) {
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
    e.target.value = '';
  };

  const handleQuickAddLink = () => {
    const url = quickLinkUrl.trim();
    if (!url) return;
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
    setQuickLinkUrl('');
  };

  const handlePresetPick = (presetId: ThemePresetId) => {
    const nextTheme = generateSafeThemeFromSeed({
      seedHex: brandTheme.logoUrl ? brandTheme.seedHex : THEME_PRESETS[presetId].defaultSeed,
      preset: presetId,
      brandName: brandTheme.brandName,
      logoUrl: brandTheme.logoUrl,
    });
    onBrandThemeChange(nextTheme);
    applyThemeToCanvas(nextTheme);
  };

  const handleStop = () => {
    abortRef.current?.abort();
    setRunning(false);
  };

  const handleRestoreSnapshot = (snapshot: { data: any; theme: BrandThemeTokens; dataSource: PageApiConfig }) => {
    onBrandThemeChange(snapshot.theme);
    onPageDataSourceChange(snapshot.dataSource, snapshot.dataSource.fallbackResponse ?? null);
    dispatch({ type: 'setData', data: snapshot.data });
  };

  const runAgent = async (
    overridePrompt?: string,
    modeOverride?: 'auto' | 'build' | 'patch',
    extra?: { lockedBrickTypes?: string[]; campaignGoal?: string },
  ) => {
    const text = (overridePrompt ?? prompt).trim();
    if (!text || running) return;
    const effectiveMode = modeOverride ?? (forceRebuild ? 'build' : 'auto');

    setPanelTab('chat');
    setPrompt('');
    setRunning(true);

    const snapshotData = structuredClone(appState.data);
    const snapshot = { data: snapshotData, theme: brandTheme, dataSource: structuredClone(pageDataSource) };

    const userMsgId = `u-${Date.now()}`;
    const aiMsgId = `a-${Date.now() + 1}`;
    const activeScope =
      extra?.lockedBrickTypes && extra.lockedBrickTypes.length > 0
        ? `工作流搭建 · 已锁定 ${extra.lockedBrickTypes.length} 个积木`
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
        toolSteps: [],
        stepsExpanded: true,
        undoSnapshot: snapshot,
      },
    ]);

    let workingDoc = puckDataToPageDocument(snapshotData as unknown as PuckCompatibleData, {
      theme: brandTheme,
      assets: uploadedAssets,
      links: merchantLinks,
      dataSource: pageDataSource,
    });

    const pageOutline = workingDoc.blocks.map((b) => ({
      id: b.id,
      type: b.type,
      label: resolveBrickLabel(b.type),
      summary: summarizeBlock(b),
    }));

    const controller = new AbortController();
    abortRef.current = controller;

    let receivedDone = false;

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
          applyPuckUpdate(workingDoc);
          break;

        case 'theme_patch':
          workingDoc = { ...workingDoc, theme: ev.theme };
          onBrandThemeChange(ev.theme);
          applyPuckUpdate(workingDoc);
          break;

        case 'data_source_patch':
          workingDoc = { ...workingDoc, dataSource: ev.dataSource };
          onPageDataSourceChange(ev.dataSource, ev.latestResponse ?? null);
          applyPuckUpdate(workingDoc);
          break;

        case 'custom_brick_created':
          onCustomBrickCreated(ev.spec);
          break;

        case 'block_append':
          workingDoc = { ...workingDoc, blocks: [...workingDoc.blocks, ev.block] };
          applyPuckUpdate(workingDoc);
          break;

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
            content: t.content ? `${t.content}\n${ev.message}` : ev.message,
          }));
          break;

        case 'done': {
          receivedDone = true;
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
                ? `已完成页面搭建（共 ${workingDoc.blocks.length} 个积木区块）。`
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
        // Ignore partial non-JSON fragment
      }
    };

    const rawVpWidth = Number((appState.ui as any)?.viewports?.current?.width ?? 375);
    const activeViewport: 'h5' | 'tablet' | 'pc' =
      rawVpWidth <= 480 ? 'h5' : rawVpWidth <= 1024 ? 'tablet' : 'pc';

    try {
      const response = await fetch('/api/agent/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          prompt: text,
          mode: effectiveMode,
          activeViewport,
          brandTheme,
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
      if (err?.name === 'AbortError') {
        patchTurn(aiMsgId, (t) => ({
          ...t,
          status: 'aborted',
          stageText: undefined,
          content: t.content.trim() || '已手动停止本次生成。',
        }));
      } else {
        patchTurn(aiMsgId, (t) => ({
          ...t,
          status: 'error',
          stageText: undefined,
          content: `请求失败：${err?.message || '请检查后端 agent-server (:8787) 是否运行'}`,
        }));
      }
    } finally {
      setRunning(false);
      abortRef.current = null;
    }
  };

  return (
    <div className="flex h-full flex-col bg-[#f5f5f7] text-[#1d1d1f]">
      {/* Top Mode Switcher: Guided Workflow vs Iterative Chat */}
      <div className="border-b border-black/[0.06] px-3 py-2">
        <div className="grid grid-cols-2 rounded-[9px] bg-black/[0.055] p-[2px]">
          <button
            type="button"
            onClick={() => setPanelTab('workflow')}
            className={`cursor-pointer rounded-[7px] py-1.5 text-[11.5px] transition ${
              panelTab === 'workflow'
                ? 'bg-white font-semibold text-[#1d1d1f] shadow-[0_1px_2px_rgba(0,0,0,0.08)]'
                : 'font-medium text-[#6e6e73] hover:text-[#1d1d1f]'
            }`}
          >
            引导工作流
          </button>
          <button
            type="button"
            onClick={() => setPanelTab('chat')}
            className={`cursor-pointer rounded-[7px] py-1.5 text-[11.5px] transition ${
              panelTab === 'chat'
                ? 'bg-white font-semibold text-[#1d1d1f] shadow-[0_1px_2px_rgba(0,0,0,0.08)]'
                : 'font-medium text-[#6e6e73] hover:text-[#1d1d1f]'
            }`}
          >
            自由迭代 ({turns.length - 1})
          </button>
        </div>
      </div>

      {panelTab === 'workflow' ? (
        <div className="min-h-0 flex-1">
          <GuidedWorkflowView
            running={running}
            onApplyThemeToCanvas={applyThemeToCanvas}
            onStartBuild={({ prompt: wfPrompt, campaignGoal, lockedBrickTypes }) => {
              void runAgent(wfPrompt, 'build', { campaignGoal, lockedBrickTypes });
            }}
          />
        </div>
      ) : (
        <>
          {/* Compact Collapsible Assets/Brand Strip in Chat Mode */}
          <div className="border-b border-black/[0.06] bg-white/70 px-3 py-2">
            <button
              type="button"
              onClick={() => setShowAssetDrawer((v) => !v)}
              className="flex w-full cursor-pointer items-center justify-between text-left text-[11px] font-semibold text-[#6e6e73] hover:text-[#1d1d1f]"
            >
              <span className="flex items-center gap-1.5">
                <span
                  className="inline-block h-2.5 w-2.5 rounded-full ring-1 ring-black/15"
                  style={{ backgroundColor: brandTheme.primaryColor }}
                />
                <span>
                  {brandTheme.brandName} · 图({uploadedAssets.length}) · 链({merchantLinks.length})
                </span>
              </span>
              <ChevronDown
                className={`h-3.5 w-3.5 transition-transform ${showAssetDrawer ? 'rotate-180' : ''}`}
              />
            </button>

            {showAssetDrawer && (
              <div className="mt-2.5 space-y-2.5">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => logoInputRef.current?.click()}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-[#f5f5f7] px-2.5 py-1 text-[11px] font-medium text-[#1d1d1f] ring-1 ring-black/[0.07] hover:ring-[#0071e3]"
                  >
                    <Upload className="h-3 w-3" />
                    <span>换 Logo</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => productInputRef.current?.click()}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-[#f5f5f7] px-2.5 py-1 text-[11px] font-medium text-[#1d1d1f] ring-1 ring-black/[0.07] hover:ring-[#0071e3]"
                  >
                    <ImagePlus className="h-3 w-3" />
                    <span>传素材图</span>
                  </button>
                  <input ref={logoInputRef} type="file" accept="image/*" className="hidden" onChange={handleLogoUpload} />
                  <input ref={productInputRef} type="file" accept="image/*" multiple className="hidden" onChange={handleProductUpload} />
                </div>

                <div className="grid grid-cols-2 gap-1">
                  {Object.values(THEME_PRESETS).map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => handlePresetPick(preset.id)}
                      className={`cursor-pointer truncate rounded-lg px-2 py-1 text-[11px] font-medium transition ${
                        brandTheme.preset === preset.id
                          ? 'bg-[#1d1d1f] text-white'
                          : 'bg-white text-[#1d1d1f] ring-1 ring-black/[0.08] hover:bg-[#f5f5f7]'
                      }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>

                <div className="flex gap-1.5">
                  <input
                    value={quickLinkUrl}
                    onChange={(e) => setQuickLinkUrl(e.target.value)}
                    placeholder="粘贴图片 URL 或购买链接…"
                    className="min-w-0 flex-1 rounded-lg border border-black/[0.1] bg-white px-2.5 py-1 text-[11px] outline-none focus:border-[#0071e3] focus:shadow-[0_0_0_2px_rgba(0,113,227,0.18)]"
                  />
                  <button
                    type="button"
                    onClick={handleQuickAddLink}
                    className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg bg-[#1d1d1f] px-2.5 py-1 text-[11px] font-medium text-white hover:bg-[#0071e3]"
                  >
                    <Link2 className="h-3 w-3" />
                    <span>添加</span>
                  </button>
                </div>

                {(uploadedAssets.length > 0 || merchantLinks.length > 0) && (
                  <div className="flex flex-wrap gap-1.5">
                    {uploadedAssets.map((a) => (
                      <div key={a.id} className="group relative h-8 w-8 overflow-hidden rounded-lg ring-1 ring-black/[0.08]">
                        <img src={a.dataUrl} alt={a.name} className="h-full w-full object-cover" />
                        <button
                          type="button"
                          onClick={() => onUploadedAssetsChange(uploadedAssets.filter((x) => x.id !== a.id))}
                          className="absolute inset-0 hidden cursor-pointer items-center justify-center bg-black/55 text-white group-hover:flex"
                        >
                          <Trash2 className="h-2.5 w-2.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Structured Agent Conversation Stream */}
          <div className="flex-1 space-y-3 overflow-y-auto px-3 py-3">
            {turns.map((turn) => {
              if (turn.role === 'user') {
                return (
                  <div key={turn.id} className="flex flex-col items-end gap-1">
                    {turn.scopeLabel && (
                      <span className="text-[10px] font-medium text-[#86868b]">{turn.scopeLabel}</span>
                    )}
                    <div className="max-w-[90%] rounded-2xl rounded-br-md bg-[#0071e3] px-3 py-2 text-xs leading-[1.6] text-white shadow-[0_1px_3px_rgba(0,113,227,0.22)]">
                      {turn.content}
                    </div>
                  </div>
                );
              }

              const hasBlockSteps = (turn.blockSteps?.length ?? 0) > 0;
              const hasToolSteps = (turn.toolSteps?.length ?? 0) > 0;
              const hasTimeline = hasBlockSteps || hasToolSteps;
              const completedBlocks = (turn.blockSteps ?? []).filter(
                (s) => s.status === 'done' || s.status === 'fallback',
              ).length;
              const isStreaming = turn.status === 'streaming';

              return (
                <div
                  key={turn.id}
                  className="rounded-2xl bg-white p-3 text-xs leading-[1.65] text-[#1d1d1f] shadow-[0_1px_2px_rgba(0,0,0,0.03)] ring-1 ring-black/[0.06]"
                >
                  {(isStreaming || hasTimeline || turn.status === 'error') && (
                    <div className="mb-2 flex items-center justify-between gap-2">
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
                                ? `已装配 ${completedBlocks} 个积木`
                                : hasToolSteps
                                  ? `已执行 ${turn.toolSteps!.length} 项改动`
                                  : '已完成'}
                        </span>
                      </div>

                      {hasTimeline && (
                        <button
                          type="button"
                          onClick={() =>
                            patchTurn(turn.id, (prev) => ({
                              ...prev,
                              stepsExpanded: !prev.stepsExpanded,
                            }))
                          }
                          className="inline-flex shrink-0 cursor-pointer items-center gap-0.5 text-[10.5px] font-medium text-[#6e6e73] hover:text-[#1d1d1f]"
                        >
                          <span>{turn.stepsExpanded ? '收起' : '过程'}</span>
                          {turn.stepsExpanded ? (
                            <ChevronDown className="h-3 w-3" />
                          ) : (
                            <ChevronRight className="h-3 w-3" />
                          )}
                        </button>
                      )}
                    </div>
                  )}

                  {hasBlockSteps && turn.stepsExpanded && (
                    <div className="mb-2.5 space-y-1 rounded-xl bg-[#f5f5f7] p-2.5">
                      {turn.blockSteps!.map((step) => (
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
                    </div>
                  )}

                  {hasToolSteps && turn.stepsExpanded && (
                    <div className="mb-2.5 space-y-1 rounded-xl bg-[#f5f5f7] p-2.5">
                      {turn.toolSteps!.map((step) => (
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
                  )}

                  {turn.content.trim().length > 0 && (
                    <div className="break-words text-xs leading-[1.65] text-[#1d1d1f] [overflow-wrap:anywhere]">
                      {renderFormattedText(turn.content.trim())}
                    </div>
                  )}

                  {!isStreaming && (turn.meta || turn.undoSnapshot) && turn.id !== 'welcome' && (
                    <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-black/[0.06] pt-2">
                      <span className="truncate font-mono text-[10px] text-[#86868b]">
                        {turn.meta || ''}
                      </span>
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
                  )}
                </div>
              );
            })}

            {turns.length <= 1 && !running && (
              <div className="space-y-1.5 pt-1">
                <div className="px-0.5 text-[11px] font-medium text-[#86868b]">快捷体验模板</div>
                {QUICK_PROMPTS.map((qp) => (
                  <button
                    key={qp.label}
                    type="button"
                    onClick={() => {
                      setForceRebuild(true);
                      void runAgent(qp.text, 'build');
                    }}
                    className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl bg-white px-3 py-2 text-left text-xs font-medium text-[#1d1d1f] shadow-[0_1px_2px_rgba(0,0,0,0.03)] ring-1 ring-black/[0.06] transition hover:ring-[#0071e3]/40"
                  >
                    <span className="truncate">{qp.label}</span>
                    <span className="shrink-0 rounded-full bg-[#f5f5f7] px-2 py-0.5 text-[10px] font-medium text-[#6e6e73]">
                      {qp.tag}
                    </span>
                  </button>
                ))}
              </div>
            )}

            <div ref={scrollEndRef} />
          </div>

          {/* Bottom Floating Apple Composer */}
          <div className="border-t border-black/[0.06] bg-[#f5f5f7] p-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              {selectedBlock ? (
                <div className="flex min-w-0 items-center gap-1.5 rounded-full bg-[#0071e3]/10 px-2.5 py-1 text-[11px] font-semibold text-[#0071e3]">
                  <Sparkles className="h-3 w-3 shrink-0" />
                  <span className="truncate">微调：{resolveBrickLabel(selectedBlock.type)}</span>
                  <button
                    type="button"
                    onClick={() => setForceRebuild(true)}
                    className="ml-1 shrink-0 cursor-pointer underline opacity-80 hover:opacity-100"
                  >
                    改整页
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-2 px-0.5 text-[11px] text-[#86868b]">
                  <span className="font-medium text-[#3a3a3c]">
                    {forceRebuild ? '重搭整页' : '自动识别（建整页 / 微调）'}
                  </span>
                  {forceRebuild && (
                    <button
                      type="button"
                      onClick={() => setForceRebuild(false)}
                      className="cursor-pointer text-[#0071e3] hover:underline"
                    >
                      取消
                    </button>
                  )}
                </div>
              )}
            </div>

            <div className="flex items-end gap-1.5 rounded-2xl bg-white p-1.5 shadow-[0_1px_3px_rgba(0,0,0,0.05)] ring-1 ring-black/[0.08] transition focus-within:ring-2 focus-within:ring-[#0071e3]/35">
              <textarea
                ref={promptInputRef}
                rows={2}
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
                    ? '描述怎么改这个积木（改文案/按钮色/数字色/删改）…'
                    : '直接指挥 Agent 操作整页：搭建、改色、接 API 或定制新组件…'
                }
                className="min-w-0 flex-1 resize-none bg-transparent px-2 py-1 text-xs leading-relaxed text-[#1d1d1f] placeholder-[#86868b] outline-none"
              />

              {running ? (
                <button
                  type="button"
                  onClick={handleStop}
                  className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full bg-[#ff3b30] text-white transition hover:opacity-90 active:scale-95"
                  title="停止生成"
                >
                  <Square className="h-3 w-3 fill-current" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void runAgent()}
                  disabled={!prompt.trim()}
                  className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full bg-[#0071e3] text-white transition hover:bg-[#0077ed] active:scale-95 disabled:bg-black/[0.12] disabled:text-white/80"
                  title="发送 (Enter)"
                >
                  <Send className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
};
