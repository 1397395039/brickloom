import React from 'react';
import { Dialog } from '@base-ui/react/dialog';
import { Keyboard, X } from 'lucide-react';

interface ShortcutsDialogProps {
  open: boolean;
  onClose: () => void;
}

const SHORTCUT_GROUPS = [
  {
    title: '工作区视图',
    items: [
      { label: '显示 / 隐藏左侧导航栏', keys: ['⌘', '\\'] },
      { label: '显示 / 隐藏右侧检查器', keys: ['⌘', '.'] },
      { label: '聚焦积木库快速搜索', keys: ['⌘', 'K'] },
      { label: '切换画布编辑 / 互动试玩', keys: ['⌘', 'I'] },
    ],
  },
  {
    title: '画布与历史',
    items: [
      { label: '撤销上一步操作', keys: ['⌘', 'Z'] },
      { label: '重做操作', keys: ['⇧', '⌘', 'Z'] },
      { label: '删除当前选中区块', keys: ['⌫'] },
      { label: '关闭弹窗或取消聚焦', keys: ['Esc'] },
    ],
  },
];

export const ShortcutsDialog: React.FC<ShortcutsDialogProps> = ({ open, onClose }) => {
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-[120] bg-black/28 backdrop-blur-md transition-opacity duration-150 data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
        <Dialog.Viewport className="fixed inset-0 z-[120] flex items-center justify-center p-4">
          <Dialog.Popup className="w-full max-w-[440px] overflow-hidden rounded-2xl bg-white/95 shadow-[0_24px_60px_-12px_rgba(0,0,0,0.22),0_0_0_0.5px_rgba(0,0,0,0.08)] backdrop-blur-2xl transition-[opacity,transform] duration-150 outline-none data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0">
            <div className="flex items-center justify-between border-b border-black/[0.07] px-5 py-3.5">
              <div className="flex items-center gap-2.5">
                <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-[#0071e3]/10 text-[#0071e3]">
                  <Keyboard className="h-4 w-4" />
                </span>
                <div>
                  <Dialog.Title className="text-[13.5px] font-semibold tracking-[-0.01em] text-[#1d1d1f]">
                    键盘快捷键
                  </Dialog.Title>
                  <Dialog.Description className="text-[11px] text-[#86868b]">
                    Windows / Linux 请将 ⌘ 替换为 Ctrl
                  </Dialog.Description>
                </div>
              </div>

              <Dialog.Close
                aria-label="关闭"
                className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-full bg-black/[0.05] text-[#6e6e73] transition hover:bg-black/[0.09] hover:text-[#1d1d1f]"
              >
                <X className="h-3.5 w-3.5" />
              </Dialog.Close>
            </div>

            <div className="space-y-4 p-5">
              {SHORTCUT_GROUPS.map((group) => (
                <div key={group.title}>
                  <div className="mb-2 text-[11px] font-semibold text-[#86868b]">{group.title}</div>
                  <div className="divide-y divide-black/[0.05] overflow-hidden rounded-xl border border-black/[0.07] bg-[#f5f5f7]/60">
                    {group.items.map((item) => (
                      <div
                        key={item.label}
                        className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-[12.5px]"
                      >
                        <span className="text-[#1d1d1f]">{item.label}</span>
                        <div className="flex items-center gap-1">
                          {item.keys.map((k) => (
                            <kbd
                              key={k}
                              className="inline-flex min-w-[22px] items-center justify-center rounded-md bg-white px-1.5 py-0.5 font-sans text-[11px] font-medium text-[#1d1d1f] shadow-[0_1px_0_rgba(0,0,0,0.1),0_0_0_0.5px_rgba(0,0,0,0.08)]"
                            >
                              {k}
                            </kbd>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </Dialog.Popup>
        </Dialog.Viewport>
      </Dialog.Portal>
    </Dialog.Root>
  );
};
