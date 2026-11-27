import React from 'react';
import { Dialog as BaseDialog } from '@base-ui/react/dialog';
import { AlertTriangle, X } from 'lucide-react';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  busy?: boolean;
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
}

/**
 * Accessible Base UI Dialog confirmation guard for destructive actions
 * (deleting deployed sites, custom bricks, projects, or resetting canvas).
 */
export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  open,
  title,
  description,
  confirmLabel = '确认删除',
  cancelLabel = '取消',
  destructive = true,
  busy = false,
  onConfirm,
  onCancel,
}) => {
  return (
    <BaseDialog.Root open={open} onOpenChange={(next) => !next && !busy && onCancel()}>
      <BaseDialog.Portal>
        <BaseDialog.Backdrop className="fixed inset-0 z-[160] bg-black/35 backdrop-blur-xs" />
        <BaseDialog.Popup className="fixed left-1/2 top-1/2 z-[161] w-[calc(100vw-2rem)] max-w-[400px] -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-black/[0.08] bg-white p-5 shadow-[0_24px_60px_-16px_rgba(0,0,0,0.3)] outline-none">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <span
                className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                  destructive ? 'bg-red-50 text-red-600' : 'bg-blue-50 text-blue-600'
                }`}
              >
                <AlertTriangle className="h-4.5 w-4.5" />
              </span>
              <div>
                <BaseDialog.Title className="text-[14px] font-semibold text-[#1d1d1f]">
                  {title}
                </BaseDialog.Title>
                <BaseDialog.Description className="mt-1 text-[12.5px] leading-relaxed text-[#6e6e73]">
                  {description}
                </BaseDialog.Description>
              </div>
            </div>
            <BaseDialog.Close
              aria-label="关闭"
              className="inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#86868b] hover:bg-black/[0.05] hover:text-[#1d1d1f]"
            >
              <X className="h-4 w-4" />
            </BaseDialog.Close>
          </div>

          <div className="mt-5 flex items-center justify-end gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={onCancel}
              className="inline-flex h-8 cursor-pointer items-center justify-center rounded-lg border border-black/[0.1] bg-white px-3.5 text-[12px] font-medium text-[#1d1d1f] transition hover:bg-black/[0.03] disabled:opacity-50"
            >
              {cancelLabel}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void onConfirm()}
              className={`inline-flex h-8 cursor-pointer items-center justify-center rounded-lg px-3.5 text-[12px] font-semibold text-white transition disabled:opacity-50 ${
                destructive ? 'bg-red-600 hover:bg-red-700' : 'bg-[#0071e3] hover:bg-[#0077ed]'
              }`}
            >
              {busy ? '处理中…' : confirmLabel}
            </button>
          </div>
        </BaseDialog.Popup>
      </BaseDialog.Portal>
    </BaseDialog.Root>
  );
};
