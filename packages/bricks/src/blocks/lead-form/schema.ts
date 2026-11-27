import { z } from 'zod';
import { baseBrickPropsSchema, type BrickCatalogEntry } from '@brick/spec';

export const leadFormSchema = baseBrickPropsSchema.extend({
  title: z.string().default('预约活动名额 / 领取试饮装').describe('表单主标题'),
  subtitle: z.string().default('留下联系方式，专属福利官将在 15 分钟内联系您发货').describe('表单副标题'),
  notePlaceholder: z.string().default('可选：备注您偏好的风味或购买意向').describe('备注输入框提示语'),
  submitText: z.string().default('立即锁定活动名额').describe('提交按钮文案'),
  successMessage: z.string().default('预约已收到！专属顾问将尽快联系您兑现活动优惠。').describe('提交成功后展示的文案'),
  webhookUrl: z.string().default('').describe('可选：飞书/企业微信群机器人或后端 Webhook URL，填写后提交自动推送真实线索'),
});

export type LeadFormProps = z.infer<typeof leadFormSchema>;

export const leadFormCatalogEntry: BrickCatalogEntry<typeof leadFormSchema> = {
  meta: {
    name: 'LeadForm',
    label: '营销留资预约表单',
    category: 'conversion',
    description: '基于 Ant Design Form 打造的线索收集/活动报名表单，内置手机号校验与 Webhook 线索推送（飞书/企微/接口）',
    tags: ['表单', '留资', '预约', '报名', '获客', 'antd', 'form'],
    supportedViewports: ['h5', 'pc'],
    maxPerPage: 2,
    isConversionBlock: true,
  },
  propsSchema: leadFormSchema,
  defaultProps: {
    visibility: 'all',
    title: '登记手机号，锁定买一送一特惠名额',
    subtitle: '提交后立即保留今日活动价，同时赠送新客专属风味手册',
    notePlaceholder: '选填：偏好深烘/浅烘，或企业团购份数',
    submitText: '免费锁定活动福利',
    successMessage: '名额已为您锁定！我们的专属顾问将在 15 分钟内联系您核对收货信息。',
    webhookUrl: '',
  },
  fieldHints: {
    webhookUrl: { label: '线索接收 Webhook URL（可选，支持飞书/企微机器人）', widget: 'webhook' },
  },
};
