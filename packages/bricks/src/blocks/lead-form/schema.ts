import { z } from 'zod';
import { baseBrickPropsSchema, type BrickCatalogEntry } from '@brick/spec';

export const leadFormExtraFieldSchema = z.object({
  key: z.string().min(1).describe('字段英文键名，如 company / city'),
  label: z.string().min(1).describe('字段显示名称，如 公司名称 / 所在城市'),
  placeholder: z.string().default('').describe('输入框提示语'),
  required: z.boolean().default(false).describe('是否必填'),
});

export const leadFormSchema = baseBrickPropsSchema.extend({
  title: z.string().default('预约活动名额 / 领取试饮装').describe('表单主标题'),
  subtitle: z.string().default('留下联系方式，专属福利官将在 15 分钟内联系您发货').describe('表单副标题'),
  phoneValidation: z
    .enum(['cn', 'international', 'none'])
    .default('cn')
    .describe('手机号校验规则：中国大陆 11 位 / 国际号码 / 仅校验非空'),
  extraFields: z
    .array(leadFormExtraFieldSchema)
    .max(6)
    .default([])
    .describe('可选：自定义扩展收集字段（如公司名称、所在城市、意向套餐）'),
  notePlaceholder: z.string().default('可选：备注您的需求、意向型号或团购份数').describe('备注输入框提示语'),
  submitText: z.string().default('立即锁定活动名额').describe('提交按钮文案'),
  successMessage: z.string().default('预约已收到！专属顾问将尽快联系您兑现活动优惠。').describe('提交成功后展示的文案'),
  webhookUrl: z.string().default('').describe('可选：飞书/企业微信群机器人或后端 Webhook URL，填写后经服务端安全推送真实线索'),
});

export type LeadFormProps = z.infer<typeof leadFormSchema>;

export const leadFormCatalogEntry: BrickCatalogEntry<typeof leadFormSchema> = {
  meta: {
    name: 'LeadForm',
    label: '营销留资预约表单',
    category: 'conversion',
    description: '基于 Shadcn Blocks + Base UI Form/Field 打造的线索收集与活动报名表单，支持自定义字段、多区号校验、服务端入库与安全 Webhook 转发',
    tags: ['表单', '留资', '预约', '报名', '获客', 'shadcn', 'base-ui', 'form'],
    supportedViewports: ['h5', 'pc'],
    maxPerPage: 2,
    isConversionBlock: true,
  },
  propsSchema: leadFormSchema,
  defaultProps: {
    visibility: 'all',
    title: '登记联系方式，锁定本场活动专享名额',
    subtitle: '提交后立即保留活动特惠资格，专属顾问将第一时间联系确认',
    phoneValidation: 'cn',
    extraFields: [],
    notePlaceholder: '选填：备注您的意向规格、预约时间或团购需求',
    submitText: '免费锁定活动福利',
    successMessage: '名额已为您锁定！我们的专属顾问将在 15 分钟内联系您确认权益详情。',
    webhookUrl: '',
  },
  fieldHints: {
    phoneValidation: {
      label: '联系方式校验模式',
      options: [
        { label: '中国大陆 11 位手机号', value: 'cn' },
        { label: '国际手机号（含区号）', value: 'international' },
        { label: '仅校验非空（邮箱/微信号均可）', value: 'none' },
      ],
    },
    webhookUrl: { label: '线索接收 Webhook URL（可选，经服务端安全转发飞书/企微）', widget: 'webhook' },
  },
};
