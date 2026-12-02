import React, { useContext, useState } from 'react';
import {
  buildPageLinkUrl,
  BUILTIN_ART_TOKENS,
  PAGE_BACK_LINK,
  parseBrickLinkTarget,
} from '@brick/spec';
import { resolveVisualSrc } from '../art/ArtVisual.js';
import { StudioApiBridgeContext } from './ApiBindingField.js';

const ART_LABELS: Record<string, string> = {
  'art://coffee-roast': '精品咖啡主图',
  'art://promo-burst': '大促礼盒视觉',
  'art://minimal-arch': '极简陈列礼盒',
  'art://gift-box': '定制伴手礼盒',
  'art://bakery-warm': '暖调烘焙豆图',
  'art://studio-product': '影棚静物产品',
  'art://botanical-tea': '东方茶饮静物',
  'art://tech-wave': '黑金数码科技',
};

export const ImagePickerField: React.FC<{
  label: string;
  value: string;
  onChange: (next: string) => void;
}> = ({ label, value, onChange }) => {
  const bridge = useContext(StudioApiBridgeContext);
  const [galleryOpen, setGalleryOpen] = useState(false);
  const uploaded = bridge.uploadedAssets ?? [];
  const assetMap = React.useMemo(
    () => new Map((bridge.uploadedAssets ?? []).map((a) => [a.id, a.dataUrl])),
    [bridge.uploadedAssets],
  );
  const previewSrc = value ? resolveVisualSrc(value, assetMap) : '';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
        <span style={{ fontSize: 12, fontWeight: 600, color: '#1d1d1f' }}>{label}</span>
        <button
          type="button"
          onClick={() => setGalleryOpen((v) => !v)}
          style={{
            border: '1px solid rgba(0, 113, 227, 0.25)',
            borderRadius: 6,
            padding: '2px 7px',
            backgroundColor: galleryOpen ? '#0071e3' : 'rgba(0, 113, 227, 0.08)',
            color: galleryOpen ? '#ffffff' : '#0071e3',
            fontSize: 10.5,
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          {galleryOpen ? '收起图库' : '选素材图'}
        </button>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <div
          style={{
            width: 36,
            height: 28,
            borderRadius: 6,
            overflow: 'hidden',
            border: '1px solid rgba(0,0,0,0.1)',
            backgroundColor: '#f5f5f7',
            flexShrink: 0,
          }}
        >
          {previewSrc && (
            <img
              src={previewSrc}
              alt={label}
              style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
            />
          )}
        </div>
        <input
          type="text"
          value={value || ''}
          onChange={(e) => onChange(e.target.value)}
          placeholder="art://coffee-roast 或图片 URL"
          style={{
            flex: 1,
            minWidth: 0,
            height: 30,
            padding: '0 8px',
            borderRadius: 8,
            border: '1px solid rgba(0,0,0,0.12)',
            backgroundColor: '#ffffff',
            fontSize: 11.5,
            fontFamily: 'ui-monospace, monospace',
          }}
        />
      </div>

      {galleryOpen && (
        <div
          style={{
            borderRadius: 10,
            border: '1px solid rgba(0,0,0,0.08)',
            backgroundColor: '#f5f5f7',
            padding: 8,
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
          }}
        >
          {uploaded.length > 0 && (
            <div>
              <div style={{ fontSize: 10.5, fontWeight: 600, color: '#6e6e73', marginBottom: 4 }}>
                已上传品牌素材 ({uploaded.length})
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 5 }}>
                {uploaded.map((asset) => {
                  const selected = value === asset.dataUrl || value === `asset://${asset.id}`;
                  return (
                    <button
                      key={asset.id}
                      type="button"
                      title={asset.name}
                      onClick={() => {
                        onChange(`asset://${asset.id}`);
                        setGalleryOpen(false);
                      }}
                      style={{
                        padding: 0,
                        border: selected ? '2px solid #0071e3' : '1px solid rgba(0,0,0,0.1)',
                        borderRadius: 6,
                        overflow: 'hidden',
                        aspectRatio: '4 / 3',
                        cursor: 'pointer',
                        backgroundColor: '#ffffff',
                      }}
                    >
                      <img
                        src={asset.dataUrl}
                        alt={asset.name}
                        style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                      />
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div>
            <div style={{ fontSize: 10.5, fontWeight: 600, color: '#6e6e73', marginBottom: 4 }}>
              内置商业摄影底图
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 5 }}>
              {BUILTIN_ART_TOKENS.map((token) => {
                const selected = value === token;
                return (
                  <button
                    key={token}
                    type="button"
                    title={ART_LABELS[token] || token}
                    onClick={() => {
                      onChange(token);
                      setGalleryOpen(false);
                    }}
                    style={{
                      padding: 0,
                      border: selected ? '2px solid #0071e3' : '1px solid rgba(0,0,0,0.1)',
                      borderRadius: 6,
                      overflow: 'hidden',
                      aspectRatio: '4 / 3',
                      cursor: 'pointer',
                      backgroundColor: '#ffffff',
                    }}
                  >
                    <img
                      src={resolveVisualSrc(token)}
                      alt={ART_LABELS[token] || token}
                      style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                    />
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

function padTwoDigits(n: number): string {
  return String(n).padStart(2, '0');
}

function isoToLocalInput(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '';
  const d = new Date(ms);
  return `${d.getFullYear()}-${padTwoDigits(d.getMonth() + 1)}-${padTwoDigits(d.getDate())}T${padTwoDigits(d.getHours())}:${padTwoDigits(d.getMinutes())}`;
}

export const DateTimePickerField: React.FC<{
  label: string;
  value: string;
  onChange: (next: string) => void;
}> = ({ label, value, onChange }) => {
  const localVal = isoToLocalInput(value || '');

  const setOffsetHours = (hours: number) => {
    const next = new Date(Date.now() + hours * 3600 * 1000);
    onChange(next.toISOString());
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <span style={{ fontSize: 12, fontWeight: 600, color: '#1d1d1f' }}>{label}</span>
      <input
        type="datetime-local"
        value={localVal}
        onChange={(e) => {
          const parsed = new Date(e.target.value);
          if (!Number.isNaN(parsed.getTime())) {
            onChange(parsed.toISOString());
          }
        }}
        style={{
          height: 32,
          padding: '0 8px',
          borderRadius: 8,
          border: '1px solid rgba(0,0,0,0.12)',
          backgroundColor: '#ffffff',
          fontSize: 12,
        }}
      />
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
        {[
          { label: '+24小时', hours: 24 },
          { label: '+3天', hours: 72 },
          { label: '+7天', hours: 168 },
        ].map((preset) => (
          <button
            key={preset.label}
            type="button"
            onClick={() => setOffsetHours(preset.hours)}
            style={{
              border: '1px solid rgba(0,0,0,0.1)',
              borderRadius: 6,
              padding: '2px 7px',
              backgroundColor: '#f5f5f7',
              color: '#1d1d1f',
              fontSize: 10.5,
              fontWeight: 500,
              cursor: 'pointer',
            }}
          >
            {preset.label}
          </button>
        ))}
      </div>
    </div>
  );
};

const COMMON_ANCHORS: Array<{ label: string; value: string }> = [
  { label: '首屏顶部', value: '#hero' },
  { label: '商品展示', value: '#products' },
  { label: '优惠券区', value: '#coupons' },
  { label: '套餐价格', value: '#pricing' },
  { label: '留资表单', value: '#lead-form' },
  { label: '常见问题', value: '#faq' },
];

export const UrlInputField: React.FC<{
  label: string;
  kind: 'url' | 'webhook';
  value: string;
  onChange: (next: string) => void;
}> = ({ label, kind, value, onChange }) => {
  const bridge = useContext(StudioApiBridgeContext);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [expandedPageId, setExpandedPageId] = useState<string | null>(null);
  const sitePages = bridge.sitePages ?? [];
  const activePageId = bridge.activePageId;
  const activePage = sitePages.find((p) => p.id === activePageId);

  const trimmed = (value || '').trim();
  const parsed = parseBrickLinkTarget(trimmed);

  let status: { ok: boolean; text: string; tone?: 'green' | 'blue' | 'amber' } | null = null;
  if (trimmed) {
    if (kind === 'webhook') {
      status = /^https?:\/\//i.test(trimmed)
        ? { ok: true, text: 'Webhook URL', tone: 'green' }
        : { ok: false, text: '需以 https:// 开头', tone: 'amber' };
    } else if (parsed.kind === 'page') {
      const targetPage = sitePages.find((p) => p.id === parsed.pageId);
      if (!targetPage) {
        status = { ok: false, text: '目标页面不存在', tone: 'amber' };
      } else if (parsed.targetBlockId) {
        const targetBlock = (targetPage.blocks ?? []).find((b) => b.id === parsed.targetBlockId);
        status = targetBlock
          ? { ok: true, text: `${targetPage.title} · ${targetBlock.label}`, tone: 'blue' }
          : { ok: false, text: '目标模块已删除', tone: 'amber' };
      } else {
        status = { ok: true, text: `跳至：${targetPage.title}`, tone: 'blue' };
      }
    } else if (parsed.kind === 'back') {
      status = { ok: true, text: '返回上一页', tone: 'blue' };
    } else if (parsed.kind === 'anchor') {
      const anchorId = parsed.anchor.slice(1);
      const localBlock = (activePage?.blocks ?? []).find((b) => b.id === anchorId);
      status = localBlock
        ? { ok: true, text: `同页模块：${localBlock.label}`, tone: 'blue' }
        : { ok: true, text: '页内锚点', tone: 'green' };
    } else if (parsed.kind === 'path') {
      const matched = sitePages.find((p) => p.slug === parsed.path);
      status = matched
        ? { ok: true, text: `站内：${matched.title}`, tone: 'blue' }
        : { ok: true, text: '站内路径', tone: 'green' };
    } else if (/^https?:\/\//i.test(trimmed) || /^mailto:/i.test(trimmed) || /^tel:/i.test(trimmed)) {
      status = { ok: true, text: '外部链接', tone: 'green' };
    } else {
      status = { ok: false, text: '建议选站内页、#模块或 https://', tone: 'amber' };
    }
  }

  const badgeColor =
    status?.tone === 'blue' ? '#0071e3' : status?.tone === 'amber' ? '#b45309' : '#15803d';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
        <span style={{ fontSize: 12, fontWeight: 600, color: '#1d1d1f' }}>{label}</span>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          {status && (
            <span
              style={{
                fontSize: 10,
                fontWeight: 600,
                color: badgeColor,
                maxWidth: 112,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
              title={status.text}
            >
              {status.text}
            </span>
          )}
          {kind === 'url' && (
            <button
              type="button"
              onClick={() => setPickerOpen((v) => !v)}
              style={{
                border: '1px solid rgba(0, 113, 227, 0.25)',
                borderRadius: 6,
                padding: '2px 7px',
                backgroundColor: pickerOpen ? '#0071e3' : 'rgba(0, 113, 227, 0.08)',
                color: pickerOpen ? '#ffffff' : '#0071e3',
                fontSize: 10.5,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              {pickerOpen ? '收起' : '选目标'}
            </button>
          )}
        </div>
      </div>

      <input
        type="text"
        value={value || ''}
        onChange={(e) => onChange(e.target.value)}
        placeholder={
          kind === 'webhook'
            ? 'https://open.feishu.cn/open-apis/bot/v2/hook/...'
            : 'page://...、#lead-form 或 https://...'
        }
        style={{
          height: 30,
          padding: '0 8px',
          borderRadius: 8,
          border: `1px solid ${status && !status.ok ? '#f59e0b' : 'rgba(0,0,0,0.12)'}`,
          backgroundColor: '#ffffff',
          fontSize: 11.5,
          fontFamily: 'ui-monospace, monospace',
        }}
      />

      {kind === 'url' && pickerOpen && (
        <div
          style={{
            borderRadius: 10,
            border: '1px solid rgba(0,0,0,0.08)',
            backgroundColor: '#f5f5f7',
            padding: 8,
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
          }}
        >
          {sitePages.length > 0 && (
            <div>
              <div style={{ fontSize: 10.5, fontWeight: 600, color: '#6e6e73', marginBottom: 4 }}>
                站内页面与目标模块 ({sitePages.length})
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                {sitePages.map((page) => {
                  const targetUrl = buildPageLinkUrl(page.id);
                  const isSelected = trimmed === targetUrl;
                  const isCurrent = page.id === activePageId;
                  const blocks = page.blocks ?? [];
                  const hasSelectedChild =
                    parsed.kind === 'page' && parsed.pageId === page.id && Boolean(parsed.targetBlockId);
                  const isExpanded = expandedPageId === page.id || hasSelectedChild;

                  return (
                    <div key={page.id} style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                        <button
                          type="button"
                          onClick={() => {
                            onChange(targetUrl);
                            setPickerOpen(false);
                          }}
                          style={{
                            flex: 1,
                            minWidth: 0,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 6,
                            padding: '5px 8px',
                            borderRadius: 7,
                            border: isSelected
                              ? '1.5px solid #0071e3'
                              : '1px solid rgba(0,0,0,0.08)',
                            backgroundColor: isSelected ? 'rgba(0, 113, 227, 0.08)' : '#ffffff',
                            color: '#1d1d1f',
                            fontSize: 11,
                            cursor: 'pointer',
                            textAlign: 'left',
                          }}
                        >
                          <span
                            style={{
                              fontWeight: isSelected ? 600 : 500,
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {page.isHome ? '★ ' : ''}
                            {page.title}
                            {isCurrent ? ' (当前页)' : ''}
                          </span>
                          <span
                            style={{
                              fontFamily: 'ui-monospace, monospace',
                              fontSize: 10,
                              color: '#6e6e73',
                              flexShrink: 0,
                            }}
                          >
                            {page.slug}
                          </span>
                        </button>
                        {blocks.length > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedPageId((prev) => (prev === page.id ? null : page.id))
                            }
                            style={{
                              flexShrink: 0,
                              border: '1px solid rgba(0,0,0,0.09)',
                              borderRadius: 7,
                              padding: '5px 7px',
                              backgroundColor: isExpanded ? 'rgba(0, 113, 227, 0.1)' : '#ffffff',
                              color: isExpanded ? '#0071e3' : '#6e6e73',
                              fontSize: 10,
                              fontWeight: 600,
                              cursor: 'pointer',
                            }}
                            title="展开选择此页面的具体模块"
                          >
                            模块 {blocks.length}
                          </button>
                        )}
                      </div>

                      {isExpanded && blocks.length > 0 && (
                        <div
                          style={{
                            marginLeft: 10,
                            paddingLeft: 8,
                            borderLeft: '2px solid rgba(0, 113, 227, 0.22)',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 3,
                          }}
                        >
                          {blocks.map((blk, bIdx) => {
                            const blkUrl = isCurrent
                              ? `#${blk.id}`
                              : buildPageLinkUrl(page.id, blk.id);
                            const blkSelected =
                              trimmed === blkUrl ||
                              trimmed === buildPageLinkUrl(page.id, blk.id);
                            return (
                              <button
                                key={blk.id}
                                type="button"
                                onClick={() => {
                                  onChange(blkUrl);
                                  setPickerOpen(false);
                                }}
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'space-between',
                                  gap: 6,
                                  padding: '4px 7px',
                                  borderRadius: 6,
                                  border: blkSelected
                                    ? '1px solid #0071e3'
                                    : '1px solid rgba(0,0,0,0.06)',
                                  backgroundColor: blkSelected
                                    ? 'rgba(0, 113, 227, 0.1)'
                                    : 'rgba(255,255,255,0.85)',
                                  color: blkSelected ? '#0071e3' : '#3a3a3c',
                                  fontSize: 10.5,
                                  fontWeight: blkSelected ? 600 : 500,
                                  cursor: 'pointer',
                                  textAlign: 'left',
                                }}
                              >
                                <span
                                  style={{
                                    overflow: 'hidden',
                                    textOverflow: 'ellipsis',
                                    whiteSpace: 'nowrap',
                                  }}
                                >
                                  {bIdx + 1}. {blk.label}
                                </span>
                                <span
                                  style={{
                                    fontFamily: 'ui-monospace, monospace',
                                    fontSize: 9.5,
                                    color: '#86868b',
                                    flexShrink: 0,
                                  }}
                                >
                                  {isCurrent ? '同页' : blk.type}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div>
            <div style={{ fontSize: 10.5, fontWeight: 600, color: '#6e6e73', marginBottom: 4 }}>
              快捷动作与页内锚点
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
              <button
                type="button"
                onClick={() => {
                  onChange(PAGE_BACK_LINK);
                  setPickerOpen(false);
                }}
                style={{
                  border:
                    trimmed === PAGE_BACK_LINK
                      ? '1px solid #0071e3'
                      : '1px solid rgba(0,0,0,0.1)',
                  borderRadius: 6,
                  padding: '3px 7px',
                  backgroundColor:
                    trimmed === PAGE_BACK_LINK ? 'rgba(0, 113, 227, 0.1)' : '#ffffff',
                  color: trimmed === PAGE_BACK_LINK ? '#0071e3' : '#1d1d1f',
                  fontSize: 10.5,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                ← 返回上一页
              </button>
              {COMMON_ANCHORS.map((item) => {
                const selected = trimmed === item.value;
                return (
                  <button
                    key={item.value}
                    type="button"
                    onClick={() => {
                      onChange(item.value);
                      setPickerOpen(false);
                    }}
                    style={{
                      border: selected ? '1px solid #0071e3' : '1px solid rgba(0,0,0,0.1)',
                      borderRadius: 6,
                      padding: '3px 7px',
                      backgroundColor: selected ? 'rgba(0, 113, 227, 0.1)' : '#ffffff',
                      color: selected ? '#0071e3' : '#3a3a3c',
                      fontSize: 10.5,
                      fontWeight: 500,
                      cursor: 'pointer',
                    }}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export const StringListField: React.FC<{
  label: string;
  value: unknown;
  onChange: (next: string[]) => void;
}> = ({ label, value, onChange }) => {
  const list: string[] = Array.isArray(value)
    ? value.map((item) => (typeof item === 'string' ? item : String((item as any)?.value ?? '')))
    : [];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <span style={{ fontSize: 12, fontWeight: 600, color: '#1d1d1f' }}>{label}</span>
        <button
          type="button"
          onClick={() => onChange([...list, ''])}
          style={{
            border: '1px solid rgba(0, 113, 227, 0.25)',
            borderRadius: 6,
            padding: '2px 7px',
            backgroundColor: 'rgba(0, 113, 227, 0.08)',
            color: '#0071e3',
            fontSize: 10.5,
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          + 添加
        </button>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        {list.map((entry, idx) => (
          <div key={idx} style={{ display: 'flex', gap: 4 }}>
            <input
              type="text"
              value={entry}
              onChange={(e) => {
                const next = [...list];
                next[idx] = e.target.value;
                onChange(next);
              }}
              style={{
                flex: 1,
                height: 28,
                padding: '0 8px',
                borderRadius: 6,
                border: '1px solid rgba(0,0,0,0.12)',
                backgroundColor: '#ffffff',
                fontSize: 11.5,
              }}
            />
            <button
              type="button"
              onClick={() => onChange(list.filter((_, i) => i !== idx))}
              style={{
                border: '1px solid rgba(0,0,0,0.1)',
                borderRadius: 6,
                padding: '0 7px',
                backgroundColor: '#f5f5f7',
                color: '#6e6e73',
                fontSize: 11,
                cursor: 'pointer',
              }}
            >
              ×
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};
