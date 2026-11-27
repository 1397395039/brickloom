import { z } from 'zod';
import { baseBrickPropsSchema, type BrickCatalogEntry } from '@brick/spec';

export const sectionSplitSchema = baseBrickPropsSchema.extend({
  ratio: z.enum(['50-50', '60-40', '40-60']).default('50-50').describe('PC端左右两栏比例'),
  gapPx: z.number().min(8).max(48).default(24).describe('两栏间距像素'),
  leftSlot: z.unknown().optional(),
  rightSlot: z.unknown().optional(),
});

export type SectionSplitProps = Omit<z.infer<typeof sectionSplitSchema>, 'leftSlot' | 'rightSlot'> & {
  leftSlot?: React.ComponentType;
  rightSlot?: React.ComponentType;
};

export const sectionSplitCatalogEntry: BrickCatalogEntry<typeof sectionSplitSchema> = {
  meta: {
    name: 'SectionSplit',
    label: '双栏嵌套布局容器',
    category: 'layout',
    description: '支持 Puck Slots 拖拽嵌套的双栏响应式容器，PC端并排展示、H5端自动上下堆叠',
    tags: ['布局', '分栏', '容器', '嵌套', 'layout'],
    supportedViewports: ['h5', 'pc'],
    slotFields: ['leftSlot', 'rightSlot'],
  },
  propsSchema: sectionSplitSchema,
  defaultProps: {
    visibility: 'all',
    ratio: '50-50',
    gapPx: 24,
  },
  fieldHints: {
    ratio: {
      label: '桌面端分栏比例',
      options: [
        { label: '50% / 50% 等分', value: '50-50' },
        { label: '60% / 40% 左宽右窄', value: '60-40' },
        { label: '40% / 60% 左窄右宽', value: '40-60' },
      ],
    },
  },
};
