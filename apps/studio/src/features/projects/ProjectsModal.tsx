import React, { useRef, useState } from 'react';
import { Dialog as BaseDialog } from '@base-ui/react/dialog';
import {
  Check,
  Copy,
  Download,
  FolderOpen,
  LayoutTemplate,
  Plus,
  RotateCcw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { PageDocument, SiteDocument } from '@brick/spec';
import { ConfirmDialog } from '../../components/ConfirmDialog.js';
import {
  CAMPAIGN_TEMPLATES,
  downloadPageDocumentJson,
  downloadSiteDocumentJson,
  parseImportedPageJson,
  type StudioProjectRecord,
} from './projectStore.js';

interface ProjectsModalProps {
  open: boolean;
  onClose: () => void;
  projects: StudioProjectRecord[];
  activeProjectId: string;
  currentDocument: PageDocument;
  currentSite?: SiteDocument;
  onSwitchProject: (projectId: string) => void;
  onCreateFromTemplate: (templateId: string) => void;
  onDuplicateProject: (projectId: string) => void;
  onRenameProject: (projectId: string, nextName: string) => void;
  onDeleteProject: (projectId: string) => void;
  onImportDocument: (doc: PageDocument, site?: SiteDocument) => void;
  onResetCurrentCanvas: () => void;
}

export const ProjectsModal: React.FC<ProjectsModalProps> = ({
  open,
  onClose,
  projects,
  activeProjectId,
  currentDocument,
  currentSite,
  onSwitchProject,
  onCreateFromTemplate,
  onDuplicateProject,
  onRenameProject,
  onDeleteProject,
  onImportDocument,
  onResetCurrentCanvas,
}) => {
  const [tab, setTab] = useState<'projects' | 'templates'>('projects');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const [importError, setImportError] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImportError('');
    const text = await file.text();
    const res = parseImportedPageJson(text);
    if (!res.ok) {
      setImportError(res.error);
      return;
    }
    onImportDocument(res.document, res.site);
    onClose();
  };

  const targetToDelete = projects.find((p) => p.id === confirmDeleteId) ?? null;

  return (
    <>
      <BaseDialog.Root open={open} onOpenChange={(next) => !next && onClose()}>
        <BaseDialog.Portal>
          <BaseDialog.Backdrop className="fixed inset-0 z-[120] bg-black/24 backdrop-blur-md" />
          <BaseDialog.Popup className="liquid-glass-modal fixed left-1/2 top-1/2 z-[121] flex max-h-[86vh] w-[calc(100vw-2rem)] max-w-[780px] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-[22px] outline-none">
            {/* Header */}
            <div className="relative z-10 flex flex-wrap items-center justify-between gap-3 border-b border-black/[0.06] bg-white/55 px-5 py-3.5">
              <div className="flex items-center gap-2.5">
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-[#1d1d1f] text-white shadow-xs">
                  <FolderOpen className="h-4 w-4" />
                </span>
                <div>
                  <BaseDialog.Title className="text-[14px] font-semibold tracking-[-0.01em] text-[#1d1d1f]">
                    活动项目管理与模板中心
                  </BaseDialog.Title>
                  <BaseDialog.Description className="text-[11px] text-[#6e6e73]">
                    多活动页自由切换、行业模板一键起盘，支持 PageDocument / SiteDocument JSON 导入与备份
                  </BaseDialog.Description>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <div className="flex rounded-[9px] bg-black/[0.055] p-[2px] text-[11.5px]">
                  <button
                    type="button"
                    onClick={() => setTab('projects')}
                    className={`cursor-pointer rounded-[7px] px-3 py-1 transition ${
                      tab === 'projects'
                        ? 'bg-white font-semibold text-[#1d1d1f] shadow-xs'
                        : 'font-medium text-[#6e6e73] hover:text-[#1d1d1f]'
                    }`}
                  >
                    我的活动页 ({projects.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab('templates')}
                    className={`inline-flex cursor-pointer items-center gap-1 rounded-[7px] px-3 py-1 transition ${
                      tab === 'templates'
                        ? 'bg-white font-semibold text-[#1d1d1f] shadow-xs'
                        : 'font-medium text-[#6e6e73] hover:text-[#1d1d1f]'
                    }`}
                  >
                    <LayoutTemplate className="h-3.5 w-3.5 text-[#0071e3]" />
                    <span>行业模板</span>
                  </button>
                </div>

                <BaseDialog.Close
                  aria-label="关闭"
                  className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-full bg-black/[0.055] text-[#6e6e73] hover:bg-black/[0.1] hover:text-[#1d1d1f]"
                >
                  <X className="h-4 w-4" />
                </BaseDialog.Close>
              </div>
            </div>

            {/* Body */}
            <div className="min-h-0 flex-1 overflow-y-auto p-5">
              {importError && (
                <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
                  {importError}
                </div>
              )}

              {tab === 'projects' ? (
                <div className="space-y-2.5">
                  {projects.map((proj) => {
                    const isActive = proj.id === activeProjectId;
                    const isEditing = editingId === proj.id;
                    return (
                      <div
                        key={proj.id}
                        className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3.5 transition ${
                          isActive
                            ? 'border-[#0071e3]/40 bg-[#0071e3]/[0.04]'
                            : 'border-black/[0.08] bg-white hover:border-black/[0.15]'
                        }`}
                      >
                        <div className="flex min-w-0 flex-1 items-center gap-3">
                          <span
                            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-xs font-bold text-white"
                            style={{ backgroundColor: proj.document.theme.primaryColor || '#0052FF' }}
                          >
                            {(proj.document.theme.brandName || proj.name).slice(0, 1)}
                          </span>
                          <div className="min-w-0 flex-1">
                            {isEditing ? (
                              <div className="flex items-center gap-1.5">
                                <input
                                  value={editingName}
                                  onChange={(e) => setEditingName(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter' && editingName.trim()) {
                                      onRenameProject(proj.id, editingName.trim());
                                      setEditingId(null);
                                    } else if (e.key === 'Escape') {
                                      setEditingId(null);
                                    }
                                  }}
                                  autoFocus
                                  className="h-7 flex-1 rounded-md border border-[#0071e3] px-2 text-xs text-[#1d1d1f] outline-none"
                                />
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (editingName.trim()) onRenameProject(proj.id, editingName.trim());
                                    setEditingId(null);
                                  }}
                                  className="inline-flex h-7 cursor-pointer items-center rounded-md bg-[#0071e3] px-2 text-[11px] font-semibold text-white"
                                >
                                  <Check className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            ) : (
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    onSwitchProject(proj.id);
                                    onClose();
                                  }}
                                  className="truncate text-left text-[13px] font-semibold text-[#1d1d1f] hover:text-[#0071e3] cursor-pointer"
                                >
                                  {proj.name}
                                </button>
                                {isActive && (
                                  <span className="shrink-0 rounded-full bg-[#0071e3]/12 px-2 py-0.5 text-[10px] font-semibold text-[#0071e3]">
                                    当前编辑
                                  </span>
                                )}
                              </div>
                            )}
                            <div className="mt-0.5 text-[11px] text-[#86868b] tabular-nums">
                              {(proj.site?.pages.length ?? 1) > 1
                                ? `${proj.site!.pages.length} 个页面 · `
                                : ''}
                              {proj.document.blocks.length} 个积木 · 更新于{' '}
                              {new Date(proj.updatedAt).toLocaleString('zh-CN', {
                                month: '2-digit',
                                day: '2-digit',
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </div>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-1.5">
                          {!isActive && (
                            <button
                              type="button"
                              onClick={() => {
                                onSwitchProject(proj.id);
                                onClose();
                              }}
                              className="cursor-pointer rounded-lg bg-[#0071e3] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#0077ed]"
                            >
                              打开
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(proj.id);
                              setEditingName(proj.name);
                            }}
                            className="cursor-pointer rounded-lg border border-black/[0.09] px-2 py-1 text-[11px] text-[#3a3a3c] hover:bg-black/[0.04]"
                          >
                            重命名
                          </button>
                          <button
                            type="button"
                            title="复制副本"
                            onClick={() => onDuplicateProject(proj.id)}
                            className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-black/[0.09] text-[#6e6e73] hover:bg-black/[0.04] hover:text-[#1d1d1f]"
                          >
                            <Copy className="h-3.5 w-3.5" />
                          </button>
                          {projects.length > 1 && (
                            <button
                              type="button"
                              title="删除活动页"
                              onClick={() => setConfirmDeleteId(proj.id)}
                              className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-black/[0.09] text-[#6e6e73] hover:border-red-200 hover:bg-red-50 hover:text-red-600"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {CAMPAIGN_TEMPLATES.map((tpl) => (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => {
                        onCreateFromTemplate(tpl.id);
                        onClose();
                      }}
                      className="flex cursor-pointer flex-col items-start justify-between rounded-xl border border-black/[0.08] bg-white p-4 text-left transition hover:border-[#0071e3]/45 hover:shadow-sm"
                    >
                      <div className="flex w-full items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-2 text-[13px] font-semibold text-[#1d1d1f]">
                          <span
                            className="inline-block h-3 w-3 shrink-0 rounded-full"
                            style={{ backgroundColor: tpl.seedHex }}
                          />
                          <span>{tpl.name}</span>
                          {tpl.pageCount && tpl.pageCount > 1 && (
                            <span className="rounded-full bg-[#5856d6]/12 px-1.5 py-0.5 text-[10px] font-semibold text-[#5856d6]">
                              {tpl.pageCount}页多页
                            </span>
                          )}
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-md bg-[#0071e3]/10 px-2 py-0.5 text-[10.5px] font-semibold text-[#0071e3]">
                          <Plus className="h-3 w-3" />
                          创建
                        </span>
                      </div>
                      <p className="mt-2 text-[11.5px] leading-relaxed text-[#6e6e73]">{tpl.tagline}</p>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Footer Utilities: JSON Import / Export & Reset */}
            <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 border-t border-black/[0.06] bg-white/55 px-5 py-3">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/json,.json"
                  className="hidden"
                  onChange={(e) => void handleImportFile(e)}
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="liquid-glass-chip inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg px-3 text-[11.5px] font-medium"
                >
                  <Upload className="h-3.5 w-3.5 text-[#6e6e73]" />
                  <span>导入 Schema JSON</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    currentSite
                      ? downloadSiteDocumentJson(currentSite)
                      : downloadPageDocumentJson(currentDocument)
                  }
                  className="liquid-glass-chip inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg px-3 text-[11.5px] font-medium"
                >
                  <Download className="h-3.5 w-3.5 text-[#6e6e73]" />
                  <span>
                    {currentSite && currentSite.pages.length > 1
                      ? `导出全站 Schema JSON (${currentSite.pages.length}页)`
                      : '导出当前 Schema JSON'}
                  </span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => setConfirmResetOpen(true)}
                className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 text-[11.5px] font-medium text-red-600 hover:bg-red-50"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>清空当前画布</span>
              </button>
            </div>
          </BaseDialog.Popup>
        </BaseDialog.Portal>
      </BaseDialog.Root>

      <ConfirmDialog
        open={Boolean(targetToDelete)}
        title="确认删除活动项目？"
        description={
          targetToDelete
            ? `删除「${targetToDelete.name}」后将从本地工作台移除且无法撤销（已发布的线上站点不受影响）。`
            : ''
        }
        onCancel={() => setConfirmDeleteId(null)}
        onConfirm={() => {
          if (targetToDelete) onDeleteProject(targetToDelete.id);
          setConfirmDeleteId(null);
        }}
      />

      <ConfirmDialog
        open={confirmResetOpen}
        title="确认清空当前画布？"
        description="这将移除当前活动页上的全部积木区块（可通过 ⌘Z 撤销或切换其他项目）。"
        confirmLabel="确认清空"
        onCancel={() => setConfirmResetOpen(false)}
        onConfirm={() => {
          onResetCurrentCanvas();
          setConfirmResetOpen(false);
          onClose();
        }}
      />
    </>
  );
};
