import React, { useState } from 'react';
import { Button, Form, Input, Modal } from 'antd';
import { Check, CheckCircle2, ShieldCheck } from 'lucide-react';
import { resolveBrickColors, visibilityClassName } from '@brick/spec';
import { useRuntimeData } from '../../runtime/RuntimeDataProvider.js';
import { useBrandTheme } from '../../theme/BrandThemeProvider.js';
import type { LeadFormProps } from './schema.js';

interface LeadFormValues {
  name: string;
  phone: string;
  note?: string;
}

export const LeadForm: React.FC<LeadFormProps & { id?: string }> = ({
  id,
  visibility,
  buttonBgColor,
  buttonTextColor,
  numberColor,
  title,
  subtitle,
  notePlaceholder,
  submitText,
  successMessage,
  webhookUrl,
}) => {
  const theme = useBrandTheme();
  const runtime = useRuntimeData();
  const colors = resolveBrickColors(
    { buttonBgColor, buttonTextColor, numberColor },
    { buttonBg: 'var(--brick-primary)', buttonText: 'var(--brick-on-primary)', numberColor: 'var(--brick-primary)' },
  );
  const [form] = Form.useForm<LeadFormValues>();
  const [submitting, setSubmitting] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [deliveryStatus, setDeliveryStatus] = useState<'local' | 'webhook' | 'webhook-fallback'>('local');

  const handleFinish = async (values: LeadFormValues) => {
    setSubmitting(true);
    const payload = {
      brandName: theme.brandName,
      ...values,
      submittedAt: new Date().toISOString(),
      msg_type: 'text',
      content: {
        text: `[${theme.brandName}] 新营销留资线索\n姓名：${values.name}\n手机：${values.phone}\n备注：${values.note || '无'}`,
      },
    };

    try {
      const key = 'brick_submitted_leads';
      const existing = JSON.parse(window.localStorage.getItem(key) || '[]');
      existing.unshift(payload);
      window.localStorage.setItem(key, JSON.stringify(existing.slice(0, 50)));
    } catch {
      // Ignore sandbox storage errors
    }

    if (webhookUrl && webhookUrl.startsWith('http')) {
      try {
        await fetch(webhookUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          mode: 'no-cors',
          body: JSON.stringify(payload),
        });
        setDeliveryStatus('webhook');
      } catch {
        setDeliveryStatus('webhook-fallback');
      }
    } else {
      setDeliveryStatus('local');
    }

    setSubmitting(false);
    form.resetFields();
    runtime?.dispatchInteraction({
      trigger: 'onSubmit',
      blockId: id || 'LeadForm',
      blockType: 'LeadForm',
      extraPayload: payload,
    });
    setModalOpen(true);
  };

  return (
    <section
      id="lead-form"
      className={`${visibilityClassName(visibility)} py-14 sm:py-20`}
      style={{
        backgroundColor: 'var(--brick-surface-elevated)',
        borderBottom: '1px solid var(--brick-border)',
      }}
    >
      <div className="mx-auto grid max-w-6xl grid-cols-1 items-start gap-10 px-5 sm:px-8 lg:grid-cols-12 lg:gap-14">
        {/* Left editorial pitch */}
        <div className="lg:col-span-5">
          <h2
            className="text-balance text-2xl font-bold leading-tight tracking-[-0.025em] sm:text-3xl"
            style={{ fontFamily: 'var(--brick-font-display)', color: 'var(--brick-text)' }}
          >
            {title}
          </h2>
          {subtitle && (
            <p className="mt-3 text-sm leading-relaxed sm:text-[15px]" style={{ color: 'var(--brick-text-muted)' }}>
              {subtitle}
            </p>
          )}

          <ul className="mt-7 space-y-3 text-sm" style={{ color: 'var(--brick-text)' }}>
            <li className="flex items-center gap-2.5">
              <Check className="h-4 w-4 shrink-0" style={{ color: 'var(--brick-primary)' }} />
              <span>提交即锁定本场活动专享价与赠品资格</span>
            </li>
            <li className="flex items-center gap-2.5">
              <Check className="h-4 w-4 shrink-0" style={{ color: 'var(--brick-primary)' }} />
              <span>专属顾问 1 对 1 核对风味偏好与收货信息</span>
            </li>
            <li className="flex items-center gap-2.5">
              <ShieldCheck className="h-4 w-4 shrink-0" style={{ color: 'var(--brick-primary)' }} />
              <span>联系方式严格加密，仅用于本次活动核销</span>
            </li>
          </ul>
        </div>

        {/* Right crisp hairline AntD Form */}
        <div
          className="p-6 sm:p-8 lg:col-span-7"
          style={{
            backgroundColor: 'var(--brick-surface)',
            border: '1px solid var(--brick-border)',
            borderRadius: 'var(--brick-radius-lg)',
          }}
        >
          <Form form={form} layout="vertical" size="large" onFinish={handleFinish} requiredMark={false}>
            <div className="grid grid-cols-1 gap-x-4 sm:grid-cols-2">
              <Form.Item
                name="name"
                label="您的称呼"
                rules={[{ required: true, message: '请填写您的称呼' }]}
              >
                <Input placeholder="林先生 / 陈女士" />
              </Form.Item>

              <Form.Item
                name="phone"
                label="手机号码"
                rules={[
                  { required: true, message: '请填写联系手机号' },
                  { pattern: /^1[3-9]\d{9}$/, message: '请输入有效的 11 位中国大陆手机号' },
                ]}
              >
                <Input placeholder="11 位手机号" maxLength={11} />
              </Form.Item>
            </div>

            <Form.Item name="note" label="需求备注（选填）">
              <Input.TextArea rows={3} placeholder={notePlaceholder} />
            </Form.Item>

            <Form.Item className="mb-0 mt-2">
              <Button
                type="primary"
                htmlType="submit"
                loading={submitting}
                block
                style={{
                  height: 46,
                  fontWeight: 600,
                  fontSize: 15,
                  backgroundColor: colors.buttonBg,
                  color: colors.buttonText,
                  borderColor: colors.buttonBg,
                  borderRadius: 'var(--brick-radius)',
                  boxShadow: 'none',
                }}
              >
                {submitText}
              </Button>
            </Form.Item>
          </Form>
        </div>
      </div>

      <Modal
        open={modalOpen}
        onCancel={() => setModalOpen(false)}
        footer={
          <Button type="primary" onClick={() => setModalOpen(false)}>
            我知道了
          </Button>
        }
        centered
      >
        <div className="flex flex-col items-center py-4 text-center">
          <CheckCircle2 className="h-11 w-11" style={{ color: 'var(--brick-primary)' }} />
          <h3 className="mt-3 text-lg font-bold" style={{ color: 'var(--brick-text)' }}>
            提交成功
          </h3>
          <p className="mt-2 text-sm leading-relaxed" style={{ color: 'var(--brick-text-muted)' }}>
            {successMessage}
          </p>
          {deliveryStatus === 'webhook' && (
            <p className="mt-2 text-xs" style={{ color: 'var(--brick-primary)' }}>
              已同步推送至商家配置的 Webhook 通知通道
            </p>
          )}
        </div>
      </Modal>
    </section>
  );
};
