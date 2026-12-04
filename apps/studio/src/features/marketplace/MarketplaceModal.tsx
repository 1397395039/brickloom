import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Download,
  Files,
  Layers,
  Loader2,
  Plus,
  Search,
  Share2,
  Sparkles,
  Store,
  X,
} from 'lucide-react';
import { getSiteHomePage, type CustomBrickSpec, type PageDocument, type SiteDocument } from '@brick/spec';
import { useStudioI18n } from '../../i18n/index.js';

export interface MarketplaceBrickItem {
  id: string;
  kind: 'brick';
  name: string;
  title: string;
  category: string;
  description: string;
  author: string;
  tags: string[];
  installs: number;
  featured?: boolean;
  spec: CustomBrickSpec;
}

export interface MarketplaceTemplateItem {
  id: string;
  kind: 'template';
  title: string;
  category: string;
  description: string;
  author: string;
  tags: string[];
  installs: number;
  pageCount: number;
  seedHex: string;
  featured?: boolean;
  site: SiteDocument;
}

type MarketplaceItem = MarketplaceBrickItem | MarketplaceTemplateItem;

interface MarketplaceModalProps {
  open: boolean;
  onClose: () => void;
  customBricks: CustomBrickSpec[];
  currentSite: SiteDocument;
  onSavedCustomBricks: (items: CustomBrickSpec[]) => void;
  onInsertIntoCanvas: (spec: CustomBrickSpec) => void;
  onImportSite: (doc: PageDocument, site: SiteDocument) => void;
}

export const MarketplaceModal: React.FC<MarketplaceModalProps> = ({
  open,
  onClose,
  customBricks,
  currentSite,
  onSavedCustomBricks,
  onInsertIntoCanvas,
  onImportSite,
}) => {
  const { locale, t } = useStudioI18n();
  const [items, setItems] = useState<MarketplaceItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<'all' | 'brick' | 'template'>('all');
  const [query, setQuery] = useState('');
  const [installingId, setInstallingId] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const [shareOpen, setShareOpen] = useState(false);
  const [shareTitle, setShareTitle] = useState(() => currentSite.name || 'My Campaign Site');
  const [shareDesc, setShareDesc] = useState(() =>
    locale === 'en-US'
      ? `${currentSite.pages.length}-page connected campaign site shared from Studio.`
      : `包含 ${currentSite.pages.length} 个互联页面的多页营销活动站点模板。`,
  );
  const [shareAuthor, setShareAuthor] = useState(() => currentSite.sharedTheme.brandName || 'Studio Team');
  const [sharing, setSharing] = useState(false);

  useEffect(() => {
    if (!open) return undefined;
    let cancelled = false;
    fetch('/api/marketplace/items')
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.error || `HTTP ${res.status}`);
        }
        return data;
      })
      .then((data) => {
        if (!cancelled && Array.isArray(data?.items)) {
          setItems(data.items as MarketplaceItem[]);
          setError(null);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : '加载社区市场失败');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const installedNames = useMemo(
    () => new Set(customBricks.map((brick) => brick.name)),
    [customBricks],
  );

  const counts = useMemo(
    () => ({
      all: items.length,
      brick: items.filter((i) => i.kind === 'brick').length,
      template: items.filter((i) => i.kind === 'template').length,
    }),
    [items],
  );

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((item) => {
      if (tab !== 'all' && item.kind !== tab) return false;
      if (!q) return true;
      const haystack = `${item.title} ${item.description} ${item.category} ${item.author} ${item.tags.join(' ')}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [items, tab, query]);

  if (!open) return null;

  const handleInstallBrick = async (item: MarketplaceBrickItem, insertAfter = false) => {
    setInstallingId(item.id);
    setStatusNotice(null);
    setError(null);
    try {
      const res = await fetch('/api/marketplace/install-brick', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ itemId: item.id }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || `安装失败 (${res.status})`);
      }
      if (Array.isArray(data.items)) {
        onSavedCustomBricks(data.items as CustomBrickSpec[]);
      }
      if (insertAfter && data.installed) {
        onInsertIntoCanvas(data.installed as CustomBrickSpec);
        onClose();
        return;
      }
      setStatusNotice(
        locale === 'en-US'
          ? `Installed "${item.title}" into your Custom Bricks library.`
          : `已安装「${item.title}」到本地组件库，可直接插入画布使用。`,
      );
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : '安装社区积木失败');
    } finally {
      setInstallingId(null);
    }
  };

  const handleUseTemplate = (item: MarketplaceTemplateItem) => {
    const home = getSiteHomePage(item.site);
    onImportSite(home.document, item.site);
    onClose();
  };

  const handlePublishCurrentSite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shareTitle.trim() || !shareDesc.trim()) return;
    setSharing(true);
    setError(null);
    setStatusNotice(null);
    try {
      const res = await fetch('/api/marketplace/publish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind: 'template',
          title: shareTitle.trim().slice(0, 40),
          category: 'team',
          description: shareDesc.trim().slice(0, 160),
          author: shareAuthor.trim().slice(0, 32) || 'Studio Team',
          tags: [
            `${currentSite.pages.length}页站点`,
            currentSite.sharedTheme.brandName || '团队模板',
          ],
          site: currentSite,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || `发布失败 (${res.status})`);
      }
      if (data.published) {
        setItems((prev) => [data.published as MarketplaceItem, ...prev]);
      }
      setShareOpen(false);
      setStatusNotice(
        locale === 'en-US'
          ? 'Published current multi-page site to your tenant marketplace.'
          : '已将当前多页站点发布到团队市场，当前租户成员均可一键套用。',
      );
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : '分享模板失败');
    } finally {
      setSharing(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={t('marketplaceTitle')}
    >
      <div className="liquid-glass-light-popover flex max-h-[86vh] w-full max-w-4xl flex-col overflow-hidden rounded-3xl border border-black/[0.08] bg-white/95 shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-black/[0.06] px-6 py-4">
          <div className="flex items-center gap-3">
            <span className="inline-flex h-10 w-10 items-center justify-center rounded-2xl bg-[#0071e3]/10 text-[#0071e3]">
              <Store className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-[16px] font-semibold tracking-[-0.015em] text-[#1d1d1f]">
                {t('marketplaceTitle')}
              </h2>
              <p className="text-[12px] text-[#6e6e73]">{t('marketplaceDesc')}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShareOpen((v) => !v)}
              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-xl bg-[#0071e3]/10 px-3 text-[12px] font-semibold text-[#0071e3] transition hover:bg-[#0071e3]/18"
            >
              <Share2 className="h-3.5 w-3.5" />
              <span>{t('publishCurrentSite')}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭"
              className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-xl text-[#6e6e73] transition hover:bg-black/[0.06] hover:text-[#1d1d1f]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Share Current Site Drawer */}
        {shareOpen && (
          <form
            onSubmit={handlePublishCurrentSite}
            className="border-b border-[#0071e3]/15 bg-[#0071e3]/[0.04] px-6 py-4"
          >
            <div className="grid gap-3 md:grid-cols-3">
              <label className="block">
                <span className="mb-1 block text-[11px] font-semibold text-[#3a3a3c]">
                  {locale === 'en-US' ? 'Template Title' : '模板名称'}
                </span>
                <input
                  type="text"
                  required
                  maxLength={40}
                  value={shareTitle}
                  onChange={(e) => setShareTitle(e.target.value)}
                  className="w-full rounded-xl border border-black/[0.1] bg-white px-3 py-1.5 text-[12.5px] text-[#1d1d1f] outline-none focus:border-[#0071e3]"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-[11px] font-semibold text-[#3a3a3c]">
                  {locale === 'en-US' ? 'Author / Team' : '发布作者 / 团队'}
                </span>
                <input
                  type="text"
                  maxLength={32}
                  value={shareAuthor}
                  onChange={(e) => setShareAuthor(e.target.value)}
                  className="w-full rounded-xl border border-black/[0.1] bg-white px-3 py-1.5 text-[12.5px] text-[#1d1d1f] outline-none focus:border-[#0071e3]"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-[11px] font-semibold text-[#3a3a3c]">
                  {locale === 'en-US' ? 'Summary' : '适用场景描述'}
                </span>
                <input
                  type="text"
                  required
                  maxLength={160}
                  value={shareDesc}
                  onChange={(e) => setShareDesc(e.target.value)}
                  className="w-full rounded-xl border border-black/[0.1] bg-white px-3 py-1.5 text-[12.5px] text-[#1d1d1f] outline-none focus:border-[#0071e3]"
                />
              </label>
            </div>
            <div className="mt-3 flex items-center justify-between gap-2">
              <span className="text-[11px] text-[#6e6e73]">
                {locale === 'en-US'
                  ? `Will publish ${currentSite.pages.length} page(s) to current tenant storage.`
                  : `将把当前 ${currentSite.pages.length} 页完整站点保存到当前租户市场存储。`}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShareOpen(false)}
                  className="h-7 cursor-pointer rounded-lg px-3 text-[12px] font-medium text-[#6e6e73] hover:bg-black/[0.05]"
                >
                  {locale === 'en-US' ? 'Cancel' : '取消'}
                </button>
                <button
                  type="submit"
                  disabled={sharing}
                  className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-lg bg-[#0071e3] px-3 text-[12px] font-semibold text-white hover:bg-[#0077ed] disabled:opacity-60"
                >
                  {sharing && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>{locale === 'en-US' ? 'Publish to Market' : '确认发布模板'}</span>
                </button>
              </div>
            </div>
          </form>
        )}

        {/* Filter & Search Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-black/[0.05] px-6 py-3">
          <div className="inline-flex items-center rounded-xl bg-black/[0.05] p-0.5">
            {(
              [
                { id: 'all', label: t('marketplaceAll'), count: counts.all },
                { id: 'brick', label: t('marketplaceBricks'), count: counts.brick },
                { id: 'template', label: t('marketplaceTemplates'), count: counts.template },
              ] as const
            ).map((option) => (
              <button
                key={option.id}
                type="button"
                onClick={() => setTab(option.id)}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-[9px] px-3 py-1 text-[12px] transition ${
                  tab === option.id
                    ? 'bg-white font-semibold text-[#1d1d1f] shadow-xs'
                    : 'font-medium text-[#6e6e73] hover:text-[#1d1d1f]'
                }`}
              >
                <span>{option.label}</span>
                <span className="rounded bg-black/[0.06] px-1.5 text-[10px] tabular-nums">
                  {option.count}
                </span>
              </button>
            ))}
          </div>

          <div className="relative min-w-[220px] flex-1 sm:max-w-xs">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#86868b]" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('marketplaceSearchPlaceholder')}
              className="w-full rounded-xl border border-black/[0.09] bg-black/[0.025] py-1.5 pr-3 pl-8 text-[12.5px] text-[#1d1d1f] outline-none focus:border-[#0071e3] focus:bg-white"
            />
          </div>
        </div>

        {/* Banners */}
        {(error || statusNotice) && (
          <div className="px-6 pt-3">
            {error && (
              <div className="rounded-xl border border-[#ff3b30]/25 bg-[#ff3b30]/8 px-3.5 py-2 text-[12px] text-[#d70015]">
                {error}
              </div>
            )}
            {statusNotice && (
              <div className="rounded-xl border border-[#34c759]/30 bg-[#34c759]/10 px-3.5 py-2 text-[12px] text-[#1b7f3a]">
                {statusNotice}
              </div>
            )}
          </div>
        )}

        {/* Catalog Grid */}
        <div className="flex-1 overflow-y-auto px-6 py-4">
          {loading ? (
            <div className="flex h-48 items-center justify-center gap-2 text-[13px] text-[#6e6e73]">
              <Loader2 className="h-4 w-4 animate-spin text-[#0071e3]" />
              <span>{locale === 'en-US' ? 'Loading marketplace…' : '正在加载社区市场目录…'}</span>
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="flex h-48 flex-col items-center justify-center gap-1 text-center text-[13px] text-[#86868b]">
              <Sparkles className="h-5 w-5 text-[#86868b]/70" />
              <span>{locale === 'en-US' ? 'No matching items found' : '没有匹配条件的积木或模板'}</span>
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {filteredItems.map((item) => {
                if (item.kind === 'brick') {
                  const isInstalled = installedNames.has(item.name);
                  const isBusy = installingId === item.id;
                  return (
                    <article
                      key={item.id}
                      className="flex flex-col justify-between rounded-2xl border border-black/[0.08] bg-white p-4 shadow-[0_1px_2px_rgba(0,0,0,0.03)] transition hover:border-[#0071e3]/35 hover:shadow-md"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#5856d6]/10 text-[#5856d6]">
                              <Layers className="h-4 w-4" />
                            </span>
                            <div>
                              <h3 className="text-[13.5px] font-semibold text-[#1d1d1f]">
                                {item.title}
                              </h3>
                              <div className="flex items-center gap-1.5 text-[10.5px] text-[#86868b]">
                                <span className="font-mono">{item.name}</span>
                                <span>·</span>
                                <span>{item.author}</span>
                              </div>
                            </div>
                          </div>
                          <span className="rounded-full bg-[#5856d6]/10 px-2 py-0.5 text-[10px] font-semibold text-[#5856d6]">
                            {item.spec.layout}
                          </span>
                        </div>

                        <p className="mt-2.5 text-[12px] leading-relaxed text-[#515154]">
                          {item.description}
                        </p>

                        <div className="mt-3 flex flex-wrap gap-1.5">
                          {item.tags.map((tag) => (
                            <span
                              key={tag}
                              className="rounded-md bg-black/[0.045] px-2 py-0.5 text-[10.5px] text-[#6e6e73]"
                            >
                              #{tag}
                            </span>
                          ))}
                        </div>
                      </div>

                      <div className="mt-4 flex items-center justify-between gap-2 border-t border-black/[0.05] pt-3">
                        <span className="text-[11px] tabular-nums text-[#86868b]">
                          {item.installs.toLocaleString()}{' '}
                          {locale === 'en-US' ? 'installs' : '次安装'}
                        </span>
                        <div className="flex items-center gap-1.5">
                          {isInstalled && (
                            <button
                              type="button"
                              onClick={() => {
                                const existing =
                                  customBricks.find((b) => b.name === item.name) ?? item.spec;
                                onInsertIntoCanvas(existing);
                                onClose();
                              }}
                              className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg bg-[#0071e3]/10 px-2.5 text-[11.5px] font-semibold text-[#0071e3] transition hover:bg-[#0071e3]/18"
                            >
                              <Plus className="h-3.5 w-3.5" />
                              <span>{locale === 'en-US' ? 'Insert' : '插入画布'}</span>
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleInstallBrick(item, false)}
                            className={`inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-lg px-3 text-[11.5px] font-semibold transition disabled:opacity-60 ${
                              isInstalled
                                ? 'bg-[#34c759]/12 text-[#1b7f3a] hover:bg-[#34c759]/20'
                                : 'bg-[#0071e3] text-white hover:bg-[#0077ed]'
                            }`}
                          >
                            {isBusy ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : isInstalled ? (
                              <Check className="h-3.5 w-3.5" />
                            ) : (
                              <Download className="h-3.5 w-3.5" />
                            )}
                            <span>{isInstalled ? t('installedBrick') : t('installBrick')}</span>
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                }

                return (
                  <article
                    key={item.id}
                    className="flex flex-col justify-between rounded-2xl border border-black/[0.08] bg-white p-4 shadow-[0_1px_2px_rgba(0,0,0,0.03)] transition hover:border-[#0071e3]/35 hover:shadow-md"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span
                            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-white shadow-xs"
                            style={{ backgroundColor: item.seedHex || '#0071e3' }}
                          >
                            <Files className="h-4 w-4" />
                          </span>
                          <div>
                            <h3 className="text-[13.5px] font-semibold text-[#1d1d1f]">
                              {item.title}
                            </h3>
                            <div className="text-[10.5px] text-[#86868b]">{item.author}</div>
                          </div>
                        </div>
                        <span className="rounded-full bg-[#0071e3]/10 px-2 py-0.5 text-[10.5px] font-semibold tabular-nums text-[#0071e3]">
                          {item.pageCount} {t('pagesUnit')}
                        </span>
                      </div>

                      <p className="mt-2.5 text-[12px] leading-relaxed text-[#515154]">
                        {item.description}
                      </p>

                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {item.tags.map((tag) => (
                          <span
                            key={tag}
                            className="rounded-md bg-black/[0.045] px-2 py-0.5 text-[10.5px] text-[#6e6e73]"
                          >
                            #{tag}
                          </span>
                        ))}
                      </div>
                    </div>

                    <div className="mt-4 flex items-center justify-between gap-2 border-t border-black/[0.05] pt-3">
                      <span className="text-[11px] tabular-nums text-[#86868b]">
                        {item.installs.toLocaleString()}{' '}
                        {locale === 'en-US' ? 'uses' : '次套用'}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleUseTemplate(item)}
                        className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-lg bg-[#0071e3] px-3 text-[11.5px] font-semibold text-white transition hover:bg-[#0077ed]"
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                        <span>{t('useTemplate')}</span>
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
