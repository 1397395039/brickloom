import React, { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Render } from '@puckeditor/core';
import { buildPuckConfig } from '@brick/bricks';
import {
  pageDocumentToPuckData,
  PageDocumentSchema,
  type CustomBrickSpec,
  type PageDocument,
} from '@brick/spec';
import './runtime.css';

interface BrickRuntimeBootPayload {
  doc: PageDocument;
  customBricks?: CustomBrickSpec[];
  sandboxRuntimeBase?: string;
}

declare global {
  interface Window {
    __BRICK_ASSET_BASE__?: string;
    __BRICK_BOOT__?: BrickRuntimeBootPayload;
  }
}

const StandaloneCampaignRuntime: React.FC = () => {
  const [payload, setPayload] = useState<BrickRuntimeBootPayload | null>(() => {
    if (typeof window !== 'undefined' && window.__BRICK_BOOT__?.doc) {
      return window.__BRICK_BOOT__;
    }
    return null;
  });
  const [loadError, setLoadError] = useState('');

  useEffect(() => {
    if (payload) return;
    let active = true;
    fetch('./page.schema.json')
      .then((r) => {
        if (!r.ok) throw new Error(`加载页面配置失败 (${r.status})`);
        return r.json();
      })
      .then((raw) => {
        if (!active) return;
        const doc = PageDocumentSchema.parse(raw);
        setPayload({ doc, customBricks: [], sandboxRuntimeBase: './assets/sandbox' });
      })
      .catch((err: any) => {
        if (active) setLoadError(err?.message || '页面数据加载失败');
      });
    return () => {
      active = false;
    };
  }, [payload]);

  const config = useMemo(() => {
    if (!payload) return null;
    return buildPuckConfig(payload.doc.theme, payload.customBricks ?? [], {
      dataSource: payload.doc.dataSource,
      editMode: false,
      sandboxRuntimeBase: payload.sandboxRuntimeBase || './assets/sandbox',
    });
  }, [payload]);

  const puckData = useMemo(
    () => (payload ? pageDocumentToPuckData(payload.doc) : null),
    [payload],
  );

  if (loadError) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-neutral-50 p-6 text-sm text-red-700">
        {loadError}
      </div>
    );
  }

  if (!payload || !config || !puckData) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-white text-sm text-neutral-500">
        正在加载活动页面…
      </div>
    );
  }

  return (
    <div className="min-h-screen w-full overflow-x-hidden">
      <Render config={config as any} data={puckData as any} />
    </div>
  );
};

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <StandaloneCampaignRuntime />
  </React.StrictMode>,
);
