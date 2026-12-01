import React from 'react';
import { ActionBar } from '@puckeditor/core';
import { Sparkles } from 'lucide-react';
import { useStudioContext } from '../canvas/StudioContext.js';

interface CanvasActionBarProps {
  label?: string;
  children: React.ReactNode;
  parentAction: React.ReactNode;
  dragHandle?: React.ReactNode;
}

/**
 * Custom inline floating ActionBar rendered directly on the selected block inside the artboard:
 * Adds a 1-click "AI 改此块" trigger right next to Puck's native drag, duplicate, and delete controls.
 */
export const CanvasActionBar: React.FC<CanvasActionBarProps> = ({
  label,
  children,
  parentAction,
  dragHandle,
}) => {
  const { onAskAiForSelection } = useStudioContext();

  return (
    <ActionBar>
      <ActionBar.Group>
        {parentAction}
        {dragHandle}
        {label && <ActionBar.Label label={label.replace(/\s*\[源码\]\s*$/, '')} />}
      </ActionBar.Group>
      <ActionBar.Group>
        <ActionBar.Action
          label="用底部 AI 输入框微调当前区块"
          onClick={(e) => {
            e.stopPropagation();
            onAskAiForSelection();
          }}
        >
          <span className="inline-flex items-center gap-1 px-1 text-[11px] font-semibold text-[#64d2ff]">
            <Sparkles className="h-3 w-3" />
            <span>AI 改此块</span>
          </span>
        </ActionBar.Action>
        {children}
      </ActionBar.Group>
    </ActionBar>
  );
};
