import React from 'react';
import { Dialog } from '@base-ui/react/dialog';
import { Keyboard, X } from 'lucide-react';

interface ShortcutsDialogProps {
  open: boolean;
  onClose: () => void;
}

const SHORTCUT_GROUPS = [
  {
    title: '无限画布导航与排布',
    items: [
      { label: '临时抓手拖动画布', keys: ['Space', '拖拽'] },
      { label: '切换选择 / 抓手工具', keys: ['V', 'H'] },
      { label: '平移画布（支持 X/Y 自由滑动）', keys: ['双指滚动'] },
      { label: '以光标为中心缩放画布', keys: ['⌘', '滚轮 / 捏合'] },
      { label: '适应全部画板视野', keys: ['⇧1', '⌘0'] },
      { label: '聚焦当前选中画板 / 区块', keys: ['⇧', '2'] },
      { label: '缩放至 100% / 放大 / 缩小', keys: ['⌘1', '⌘+', '⌘-'] },
      { label: '多选 / 框选画板批量拖动', keys: ['⇧', '点击 / 拖拽'] },
      { label: '拖拽画板标题栏克隆整页', keys: ['⌥', '拖拽'] },
    ],
  },
  {
    title: 'AI 与快捷检索',
    items: [
      { label: '聚焦底部 AI 指挥输入框', keys: ['⌘', 'J'] },
      { label: '搜页面飞镜跳转 / 搜积木 / 命令', keys: ['⌘', 'K'] },
      { label: '切换画布编辑 / 互动试玩模式', keys: ['⌘', 'I'] },
      { label: '打开三态画布 / 画板 / 区块右键菜单', keys: ['右键'] },
    ],
  },
  {
    title: '原型连线与跨页路由',
    items: [
      { label: '开启 / 关闭原型连线模式（全站按钮 + 锚点）', keys: ['W'] },
      { label: '从按钮 + 锚点拖向任意模块或页面绑定跳转', keys: ['拖拽'] },
      { label: '拖拽已有连线的箭头端点改连目标', keys: ['拖拽端点'] },
      { label: '断开当前选中的路由连线', keys: ['⌫'] },
      { label: '取消拖拽拉线或退出连线模式', keys: ['Esc'] },
    ],
  },
  {
    title: '跨页剪贴板与区块编辑',
    items: [
      { label: '复制 / 跨页粘贴 / 创建区块副本', keys: ['⌘C', '⌘V', '⌘D'] },
      { label: '上下切换选中区块', keys: ['↑', '↓'] },
      { label: '上下调整区块排序', keys: ['⌥↑', '⌥↓'] },
      { label: '撤销 / 重做操作', keys: ['⌘Z', '⇧⌘Z'] },
      { label: '删除当前选中区块', keys: ['⌫'] },
      { label: '取消选中并收起悬浮面板', keys: ['Esc'] },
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
        <Dialog.Backdrop className="fixed inset-0 z-[140] bg-black/28 backdrop-blur-md transition-opacity duration-150 data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
        <Dialog.Viewport className="fixed inset-0 z-[140] flex items-center justify-center p-4">
          <Dialog.Popup className="liquid-glass-modal relative max-h-[85vh] w-full max-w-[460px] overflow-y-auto rounded-[22px] transition-[opacity,transform] duration-150 outline-none data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0">
            <div className="sticky top-0 z-10 flex items-center justify-between border-b border-black/[0.06] bg-white/75 px-5 py-3.5 backdrop-blur-xl">
              <div className="flex items-center gap-2.5">
                <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-[#0071e3]/10 text-[#0071e3]">
                  <Keyboard className="h-4 w-4" />
                </span>
                <div>
                  <Dialog.Title className="text-[13.5px] font-semibold tracking-[-0.01em] text-[#1d1d1f]">
                    无限画布快捷键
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
                        className="flex items-center justify-between gap-3 px-3.5 py-2 text-[12px]"
                      >
                        <span className="text-[#1d1d1f]">{item.label}</span>
                        <div className="flex shrink-0 items-center gap-1">
                          {item.keys.map((k) => (
                            <kbd
                              key={k}
                              className="inline-flex min-w-[22px] items-center justify-center rounded-md bg-white px-1.5 py-0.5 font-sans text-[10.5px] font-medium text-[#1d1d1f] shadow-[0_1px_0_rgba(0,0,0,0.1),0_0_0_0.5px_rgba(0,0,0,0.08)]"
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
