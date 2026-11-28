import React, { useEffect, useMemo, useState } from 'react';
import { Render } from '@puckeditor/core';
import { ArrowLeft, FileDown, Monitor, Smartphone } from 'lucide-react';
import { buildPuckConfig } from '@brick/bricks';
import { pageDocumentToPuckData, type CustomBrickSpec } from '@brick/spec';
import { hydrateDocumentBlobsFromIndexedDb } from '../features/canvas/assetDb.js';
import {
  loadCachedCustomBricks,
  loadSavedPageDocument,
  saveCachedCustomBricks,
} from '../features/canvas/storage.js';
import { downloadStandaloneHtml } from '../features/exporter/exporters.js';

interface PreviewPageProps {
  onBackToStudio: () => void;
}

export const PreviewPage: React.FC<PreviewPageProps> = ({ onBackToStudio }) => {
  const isEmbedded = useMemo(() => window.location.hash.includes('embed=1'), []);
  const [doc, setDoc] = useState(() => loadSavedPageDocument());
  const [customBricks, setCustomBricks] = useState<CustomBrickSpec[]>(() => loadCachedCustomBricks());

  useEffect(() => {
    let active = true;
    void hydrateDocumentBlobsFromIndexedDb(doc).then((hydrated) => {
      if (active && hydrated !== doc) {
        setDoc(hydrated);
      }
    });
    return () => {
      active = false;
    };
  }, [doc]);

  useEffect(() => {
    let active = true;
    fetch('/api/custom-bricks')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (active && Array.isArray(data?.items)) {
          setCustomBricks(data.items as CustomBrickSpec[]);
          saveCachedCustomBricks(data.items as CustomBrickSpec[]);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const config = useMemo(
    () =>
      buildPuckConfig(doc.theme, customBricks, {
        dataSource: doc.dataSource,
        editMode: false,
        uploadedAssets: doc.assets,
      }),
    [doc.assets, doc.theme, customBricks, doc.dataSource],
  );
  const puckData = useMemo(() => pageDocumentToPuckData(doc), [doc]);
  const [device, setDevice] = useState<'responsive' | 'h5'>('responsive');

  if (isEmbedded) {
    return (
      <div className="min-h-screen w-full overflow-x-hidden">
        <Render config={config as any} data={puckData as any} />
      </div>
    );
  }

  return (
    <div
      className="min-h-screen"
      style={{
        backgroundColor: '#ebebf0',
        backgroundImage: 'radial-gradient(rgba(29, 29, 31, 0.065) 1px, transparent 1px)',
        backgroundSize: '20px 20px',
      }}
    >
      {/* Apple macOS Frosted Preview Toolbar */}
      <div
        className="sticky top-0 z-50 flex h-[52px] items-center justify-between border-b border-black/[0.08] bg-white/85 px-4 backdrop-blur-xl"
        style={{ WebkitBackdropFilter: 'saturate(180%) blur(20px)' }}
      >
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={onBackToStudio}
            className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 text-[12px] font-medium text-[#1d1d1f] transition hover:bg-black/[0.05] active:scale-[0.97]"
          >
            <ArrowLeft className="h-3.5 w-3.5 text-[#6e6e73]" />
            <span>返回工作台</span>
          </button>
          <span className="hidden h-4 w-px bg-black/[0.08] sm:inline-block" />
          <span className="hidden truncate text-[12.5px] font-medium text-[#6e6e73] sm:inline">
            {doc.title}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <div className="flex rounded-[9px] bg-black/[0.055] p-[2px]">
            <button
              type="button"
              onClick={() => setDevice('h5')}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-[7px] px-2.5 py-1 text-[11.5px] transition ${
                device === 'h5'
                  ? 'bg-white font-semibold text-[#1d1d1f] shadow-[0_1px_2px_rgba(0,0,0,0.08)]'
                  : 'font-medium text-[#6e6e73] hover:text-[#1d1d1f]'
              }`}
            >
              <Smartphone className="h-3.5 w-3.5" />
              <span>H5 真机框</span>
            </button>
            <button
              type="button"
              onClick={() => setDevice('responsive')}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-[7px] px-2.5 py-1 text-[11.5px] transition ${
                device === 'responsive'
                  ? 'bg-white font-semibold text-[#1d1d1f] shadow-[0_1px_2px_rgba(0,0,0,0.08)]'
                  : 'font-medium text-[#6e6e73] hover:text-[#1d1d1f]'
              }`}
            >
              <Monitor className="h-3.5 w-3.5" />
              <span>全屏自适应</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => downloadStandaloneHtml(doc, customBricks)}
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-[#0071e3] px-3.5 text-[12px] font-semibold text-white shadow-[0_1px_2px_rgba(0,113,227,0.3)] transition hover:bg-[#0077ed] active:scale-[0.97]"
          >
            <FileDown className="h-3.5 w-3.5" />
            <span>导出 HTML</span>
          </button>
        </div>
      </div>

      {device === 'h5' ? (
        <div className="flex justify-center py-8">
          <div className="relative w-[410px] overflow-hidden rounded-[48px] border-[10px] border-[#1d1d1f] bg-white shadow-[0_32px_80px_-18px_rgba(0,0,0,0.28),0_0_0_1px_rgba(255,255,255,0.12)_inset]">
            <div className="pointer-events-none mx-auto mt-2.5 mb-1.5 h-[22px] w-[96px] rounded-full bg-[#1d1d1f]" />
            <div className="@container h-[78vh] w-[390px] overflow-y-auto overflow-x-hidden">
              <Render config={config as any} data={puckData as any} />
            </div>
          </div>
        </div>
      ) : (
        <div className="w-full">
          <Render config={config as any} data={puckData as any} />
        </div>
      )}
    </div>
  );
};
