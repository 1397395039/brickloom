import { useCallback } from 'react';
import { createUsePuck } from '@puckeditor/core';
import { BRICK_CATALOG_MAP } from '@brick/bricks/catalog';
import {
  pageDocumentToPuckData,
  puckDataToPageDocument,
  type BrickNode,
  type PuckCompatibleData,
} from '@brick/spec';
import { cloneBrickNodeWithFreshIds } from './artboardLayout.js';
import { useCanvasStore } from './canvasStore.js';
import { useStudioContext } from './StudioContext.js';

const usePuckShortcuts = createUsePuck();

function toBrickNode(item: any, idx: number): BrickNode {
  const props = (item?.props ?? {}) as Record<string, unknown>;
  return {
    id: String(props.id ?? `block-${idx}`),
    type: String(item?.type ?? ''),
    props,
  };
}

/**
 * Shared block-level operations & keyboard shortcuts across the host canvas and
 * `#preview-frame` iframe: cross-page copy/paste/duplicate (`⌘C` / `⌘V` / `⌘D`),
 * block selection (`↑/↓`), block reordering (`⌥↑/⌥↓`), and camera focus (`⇧1` / `⇧2`).
 */
export function useCanvasBlockShortcuts() {
  const {
    activePageId,
    brandTheme,
    uploadedAssets,
    merchantLinks,
    pageDataSource,
    customBricks,
  } = useStudioContext();

  const dispatch = usePuckShortcuts((s) => s.dispatch);
  const appState = usePuckShortcuts((s) => s.appState);
  const selectedItem = usePuckShortcuts((s) => s.selectedItem);
  const itemSelector = usePuckShortcuts((s) => s.appState.ui.itemSelector);

  const resolveLabel = useCallback(
    (type: string) =>
      BRICK_CATALOG_MAP.get(type)?.meta.label ??
      customBricks.find((c) => c.name === type)?.label ??
      type,
    [customBricks],
  );

  const getSelectedIndex = useCallback((): number => {
    const content = appState.data.content ?? [];
    if (selectedItem) {
      const selId = String((selectedItem.props as any)?.id ?? '');
      const byId = content.findIndex((c) => String((c.props as any)?.id ?? '') === selId);
      if (byId >= 0) return byId;
    }
    if (
      itemSelector &&
      (!itemSelector.zone || itemSelector.zone === 'root:default-zone') &&
      typeof itemSelector.index === 'number'
    ) {
      return itemSelector.index;
    }
    return -1;
  }, [appState.data.content, itemSelector, selectedItem]);

  const copyBlockAtIndex = useCallback(
    (idx: number): boolean => {
      const content = appState.data.content ?? [];
      const target = content[idx];
      if (!target) return false;
      const node = toBrickNode(target, idx);
      useCanvasStore.getState().setCopiedBlock(structuredClone(node));
      useCanvasStore
        .getState()
        .showCanvasToast(`已复制「${resolveLabel(node.type)}」，可按 ⌘V 跨页粘贴`, {
          tone: 'info',
        });
      return true;
    },
    [appState.data.content, resolveLabel],
  );

  const insertClonedBlock = useCallback(
    (source: BrickNode, afterIndex?: number, toastLabel?: string) => {
      const fresh = cloneBrickNodeWithFreshIds(source);
      const doc = puckDataToPageDocument(appState.data as unknown as PuckCompatibleData, {
        theme: brandTheme,
        assets: uploadedAssets,
        links: merchantLinks,
        dataSource: pageDataSource,
      });
      const nextBlocks = [...doc.blocks];
      let insertIdx: number;
      if (typeof afterIndex === 'number' && afterIndex >= 0 && afterIndex < nextBlocks.length) {
        insertIdx = afterIndex + 1;
        if (nextBlocks[afterIndex]?.type === 'StickyBottomCta' && fresh.type !== 'StickyBottomCta') {
          insertIdx = afterIndex;
        }
      } else {
        const last = nextBlocks[nextBlocks.length - 1];
        insertIdx =
          last?.type === 'StickyBottomCta' && fresh.type !== 'StickyBottomCta'
            ? Math.max(0, nextBlocks.length - 1)
            : nextBlocks.length;
      }
      nextBlocks.splice(insertIdx, 0, fresh);
      const nextPuckData = pageDocumentToPuckData({ ...doc, blocks: nextBlocks });
      dispatch({ type: 'setData', data: nextPuckData as any });
      dispatch({
        type: 'setUi',
        ui: { itemSelector: { index: insertIdx, zone: 'root:default-zone' } },
        recordHistory: false,
      });
      useCanvasStore
        .getState()
        .showCanvasToast(toastLabel ?? `已粘贴「${resolveLabel(fresh.type)}」`, {
          tone: 'success',
        });
    },
    [appState.data, brandTheme, dispatch, merchantLinks, pageDataSource, resolveLabel, uploadedAssets],
  );

  const pasteBlockAt = useCallback(
    (afterIndex?: number): boolean => {
      const copied = useCanvasStore.getState().copiedBlock;
      if (!copied) return false;
      const selIdx = typeof afterIndex === 'number' ? afterIndex : getSelectedIndex();
      insertClonedBlock(
        copied,
        selIdx >= 0 ? selIdx : undefined,
        `已粘贴「${resolveLabel(copied.type)}」`,
      );
      return true;
    },
    [getSelectedIndex, insertClonedBlock, resolveLabel],
  );

  const duplicateBlockAtIndex = useCallback(
    (idx: number): boolean => {
      const content = appState.data.content ?? [];
      const target = content[idx];
      if (!target) return false;
      const node = toBrickNode(target, idx);
      insertClonedBlock(node, idx, `已创建「${resolveLabel(node.type)}」副本`);
      return true;
    },
    [appState.data.content, insertClonedBlock, resolveLabel],
  );

  const moveBlockAtIndex = useCallback(
    (idx: number, direction: 'up' | 'down'): boolean => {
      const content = appState.data.content ?? [];
      if (idx < 0 || idx >= content.length) return false;
      const destIdx = direction === 'up' ? idx - 1 : idx + 1;
      if (destIdx < 0 || destIdx >= content.length) return false;
      dispatch({
        type: 'move',
        sourceIndex: idx,
        sourceZone: 'root:default-zone',
        destinationIndex: destIdx,
        destinationZone: 'root:default-zone',
      });
      dispatch({
        type: 'setUi',
        ui: { itemSelector: { index: destIdx, zone: 'root:default-zone' } },
        recordHistory: false,
      });
      return true;
    },
    [appState.data.content, dispatch],
  );

  const deleteBlockAtIndex = useCallback(
    (idx: number): boolean => {
      const content = appState.data.content ?? [];
      if (idx < 0 || idx >= content.length) return false;
      dispatch({
        type: 'remove',
        index: idx,
        zone: 'root:default-zone',
      });
      dispatch({
        type: 'setUi',
        ui: { itemSelector: null },
        recordHistory: false,
      });
      return true;
    },
    [appState.data.content, dispatch],
  );

  const handleKeyShortcut = useCallback(
    (e: KeyboardEvent): boolean => {
      const store = useCanvasStore.getState();

      // Shift+1: fit all artboards
      if (e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey && e.code === 'Digit1') {
        e.preventDefault();
        store.requestFitView();
        return true;
      }

      // Shift+2: focus selected block or active artboard
      if (e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey && e.code === 'Digit2') {
        e.preventDefault();
        const selId = selectedItem ? String((selectedItem.props as any)?.id ?? '') : '';
        if (selId) {
          store.requestFocusBlock(selId);
        } else {
          store.requestFocusPage(activePageId);
        }
        return true;
      }

      // Cmd/Ctrl + C / V / D
      if ((e.metaKey || e.ctrlKey) && !e.altKey) {
        const lower = e.key.toLowerCase();
        if (lower === 'c') {
          const selectionText = e.view?.getSelection?.()?.toString() ?? '';
          if (selectionText.trim().length > 0) return false;
          const idx = getSelectedIndex();
          if (idx >= 0) {
            e.preventDefault();
            copyBlockAtIndex(idx);
            return true;
          }
          return false;
        }
        if (lower === 'v') {
          if (!store.copiedBlock) return false;
          e.preventDefault();
          pasteBlockAt();
          return true;
        }
        if (lower === 'd') {
          const idx = getSelectedIndex();
          if (idx >= 0) {
            e.preventDefault();
            duplicateBlockAtIndex(idx);
            return true;
          }
          return false;
        }
      }

      // ArrowUp / ArrowDown block navigation & Alt + ArrowUp / ArrowDown reordering
      if (!e.metaKey && !e.ctrlKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
        const content = appState.data.content ?? [];
        if (content.length === 0) return false;
        const idx = getSelectedIndex();
        if (idx < 0) return false;

        e.preventDefault();
        if (e.altKey) {
          return moveBlockAtIndex(idx, e.key === 'ArrowUp' ? 'up' : 'down');
        }
        const nextIdx =
          e.key === 'ArrowUp' ? Math.max(0, idx - 1) : Math.min(content.length - 1, idx + 1);
        dispatch({
          type: 'setUi',
          ui: { itemSelector: { index: nextIdx, zone: 'root:default-zone' } },
          recordHistory: false,
        });
        const nextBlockId = String((content[nextIdx]?.props as any)?.id ?? '');
        if (nextBlockId) {
          store.requestFocusBlock(nextBlockId);
        }
        return true;
      }

      return false;
    },
    [
      activePageId,
      appState.data.content,
      copyBlockAtIndex,
      dispatch,
      duplicateBlockAtIndex,
      getSelectedIndex,
      moveBlockAtIndex,
      pasteBlockAt,
      selectedItem,
    ],
  );

  return {
    copyBlockAtIndex,
    pasteBlockAt,
    duplicateBlockAtIndex,
    moveBlockAtIndex,
    deleteBlockAtIndex,
    handleKeyShortcut,
    resolveLabel,
  };
}
