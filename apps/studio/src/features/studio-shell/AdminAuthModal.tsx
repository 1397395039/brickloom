import React, { useState } from 'react';
import { Dialog } from '@base-ui/react/dialog';
import { CheckCircle2, KeyRound, Loader2, ShieldCheck, ShieldOff, X } from 'lucide-react';
import {
  getStoredAdminToken,
  getStoredTenantId,
  setStoredAdminToken,
  setStoredTenantId,
} from '../../lib/authFetch.js';

interface AdminAuthModalProps {
  open: boolean;
  reason?: string;
  onClose: () => void;
  onAuthenticated?: () => void;
}

export const AdminAuthModal: React.FC<AdminAuthModalProps> = ({
  open,
  reason,
  onClose,
  onAuthenticated,
}) => {
  const [token, setToken] = useState(() => getStoredAdminToken());
  const [tenantId, setTenantId] = useState(() => getStoredTenantId());
  const [remember, setRemember] = useState(true);
  const [verifying, setVerifying] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const handleSaveAndVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setVerifying(true);
    setErrorMsg('');
    setStatusMsg('');

    setStoredAdminToken(token, remember);
    setStoredTenantId(tenantId);

    try {
      const res = await fetch('/api/custom-bricks', {
        headers: {
          ...(token.trim() ? { Authorization: `Bearer ${token.trim()}` } : {}),
          ...(tenantId.trim() ? { 'X-Brick-Tenant': tenantId.trim() } : {}),
        },
      });
      if (res.status === 401) {
        setErrorMsg('令牌验证失败（401），请核对服务端 BRICK_ADMIN_TOKEN 环境变量。');
        return;
      }
      if (!res.ok) {
        setErrorMsg(`服务返回异常 (${res.status})，配置已保存。`);
        return;
      }
      setStatusMsg('鉴权凭证验证通过，工作台已恢复全功能连接。');
      onAuthenticated?.();
      window.setTimeout(() => onClose(), 550);
    } catch {
      setErrorMsg('无法连接到 agent-server (:8787)，但令牌已本地保存。');
    } finally {
      setVerifying(false);
    }
  };

  const handleClear = () => {
    setStoredAdminToken('');
    setStoredTenantId('');
    setToken('');
    setTenantId('');
    setErrorMsg('');
    setStatusMsg('已清除本地保存的鉴权令牌与租户空间。');
  };

  return (
    <Dialog.Root open={open} onOpenChange={(next) => !next && onClose()}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-[150] bg-black/28 backdrop-blur-md" />
        <Dialog.Viewport className="fixed inset-0 z-[150] flex items-center justify-center p-4">
          <Dialog.Popup className="liquid-glass-modal relative w-full max-w-[440px] overflow-hidden rounded-[22px] outline-none">
            <div className="flex items-center justify-between border-b border-black/[0.06] bg-white/75 px-5 py-3.5 backdrop-blur-xl">
              <div className="flex items-center gap-2.5">
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-[#0071e3]/12 text-[#0071e3]">
                  <KeyRound className="h-4 w-4" />
                </span>
                <div>
                  <Dialog.Title className="text-[13.5px] font-semibold text-[#1d1d1f]">
                    服务端访问令牌与租户设置
                  </Dialog.Title>
                  <Dialog.Description className="text-[11px] text-[#6e6e73]">
                    对接自托管 / Docker 启用 BRICK_ADMIN_TOKEN 的安全实例
                  </Dialog.Description>
                </div>
              </div>
              <Dialog.Close
                aria-label="关闭"
                className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-full bg-black/[0.05] text-[#6e6e73] hover:bg-black/[0.1] hover:text-[#1d1d1f]"
              >
                <X className="h-3.5 w-3.5" />
              </Dialog.Close>
            </div>

            <form onSubmit={(e) => void handleSaveAndVerify(e)} className="space-y-4 p-5">
              {reason && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11.5px] text-amber-900">
                  {reason}
                </div>
              )}

              <div>
                <label className="mb-1.5 block text-[11.5px] font-semibold text-[#1d1d1f]">
                  管理访问令牌（BRICK_ADMIN_TOKEN）
                </label>
                <input
                  type="password"
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                  placeholder="粘贴服务端的 Bearer Token（本地无鉴权可留空）"
                  autoComplete="off"
                  className="h-9 w-full rounded-xl border border-black/[0.12] bg-white px-3 font-mono text-[12px] text-[#1d1d1f] outline-none focus:border-[#0071e3]"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-[11.5px] font-semibold text-[#1d1d1f]">
                  多租户工作空间 ID（X-Brick-Tenant，选填）
                </label>
                <input
                  type="text"
                  value={tenantId}
                  onChange={(e) => setTenantId(e.target.value)}
                  placeholder="例如：default / team-marketing（留空使用默认租户）"
                  className="h-9 w-full rounded-xl border border-black/[0.12] bg-white px-3 font-mono text-[12px] text-[#1d1d1f] outline-none focus:border-[#0071e3]"
                />
              </div>

              <label className="flex cursor-pointer items-center gap-2 text-[11.5px] text-[#6e6e73]">
                <input
                  type="checkbox"
                  checked={remember}
                  onChange={(e) => setRemember(e.target.checked)}
                  className="h-3.5 w-3.5 accent-[#0071e3]"
                />
                <span>在本机浏览器持久化记住令牌（取消则仅当前标签页会话有效）</span>
              </label>

              {errorMsg && (
                <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-[11.5px] text-[#d70015]">
                  {errorMsg}
                </div>
              )}
              {statusMsg && (
                <div className="flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-[11.5px] text-emerald-800">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                  <span>{statusMsg}</span>
                </div>
              )}

              <div className="flex items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleClear}
                  className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg border border-black/[0.1] bg-white px-3 text-[11.5px] font-medium text-[#6e6e73] hover:bg-black/[0.04] hover:text-[#1d1d1f]"
                >
                  <ShieldOff className="h-3.5 w-3.5" />
                  <span>清除凭证</span>
                </button>
                <button
                  type="submit"
                  disabled={verifying}
                  className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-[#0071e3] px-4 text-[12px] font-semibold text-white shadow-[0_1px_2px_rgba(0,113,227,0.3)] hover:bg-[#0077ed] disabled:opacity-50"
                >
                  {verifying ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <ShieldCheck className="h-3.5 w-3.5" />
                  )}
                  <span>保存并验证</span>
                </button>
              </div>
            </form>
          </Dialog.Popup>
        </Dialog.Viewport>
      </Dialog.Portal>
    </Dialog.Root>
  );
};
