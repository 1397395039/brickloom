import React, { useRef, useState } from 'react';
import { Check, CheckCircle2, Loader2, ShieldCheck } from 'lucide-react';
import { resolveBrickColors, visibilityClassName } from '@brick/spec';
import { useRuntimeData } from '../../runtime/RuntimeDataProvider.js';
import { useBrandTheme } from '../../theme/BrandThemeProvider.js';
import {
  Button,
  Card,
  CardContent,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Field,
  FieldControl,
  FieldError,
  FieldLabel,
  Form,
  Textarea,
} from '../../ui/index.js';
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
  phoneValidation = 'cn',
  extraFields = [],
  notePlaceholder,
  submitText,
  successMessage,
  webhookUrl,
}) => {
  const theme = useBrandTheme();
  const runtime = useRuntimeData();
  const colors = resolveBrickColors(
    { buttonBgColor, buttonTextColor, numberColor },
    {
      buttonBg: 'var(--brick-primary)',
      buttonText: 'var(--brick-on-primary)',
      numberColor: 'var(--brick-primary)',
    },
  );
  const formRef = useRef<HTMLFormElement | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [deliveryStatus, setDeliveryStatus] = useState<'server' | 'webhook' | 'local'>('local');

  const safeExtraFields = Array.isArray(extraFields) ? extraFields : [];

  const handleFormSubmit = async (formValues: Record<string, any>) => {
    const values: LeadFormValues = {
      name: String(formValues.name ?? '').trim(),
      phone: String(formValues.phone ?? '').trim(),
      note: String(formValues.note ?? '').trim() || undefined,
    };

    const nextErrors: Record<string, string> = {};
    if (!values.name) {
      nextErrors.name = '请填写您的称呼';
    }
    if (!values.phone) {
      nextErrors.phone = '请填写联系方式';
    } else if (phoneValidation === 'cn' && !/^1[3-9]\d{9}$/.test(values.phone)) {
      nextErrors.phone = '请输入有效的 11 位中国大陆手机号';
    } else if (phoneValidation === 'international' && !/^\+?[\d\s\-()]{6,20}$/.test(values.phone)) {
      nextErrors.phone = '请输入有效的国际手机号（支持 +区号）';
    }

    const extraData: Record<string, string> = {};
    for (const field of safeExtraFields) {
      const val = String(formValues[`extra_${field.key}`] ?? '').trim();
      if (field.required && !val) {
        nextErrors[`extra_${field.key}`] = `请填写${field.label}`;
      }
      if (val) extraData[field.label || field.key] = val;
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setErrors({});
    setSubmitting(true);

    const siteIdKey = '__BRICK_SITE_ID__';
    const winRecord =
      typeof window !== 'undefined' ? (window as unknown as Record<string, unknown>) : null;
    const explicitSiteId =
      winRecord && typeof winRecord[siteIdKey] === 'string' ? String(winRecord[siteIdKey]) : '';

    const payload = {
      siteId:
        explicitSiteId ||
        (typeof window !== 'undefined'
          ? window.location.pathname.match(/\/p\/([^/]+)/)?.[1] || 'studio-preview'
          : 'default'),
      brandName: theme.brandName,
      ...values,
      extraFields: extraData,
      submittedAt: new Date().toISOString(),
    };

    // Prefer server-side lead persistence & safe JSON webhook relay
    let submittedToServer = false;
    try {
      const res = await fetch('/api/leads/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          siteId: payload.siteId,
          brandName: payload.brandName,
          name: values.name,
          phone: values.phone,
          note: values.note || '',
          extraFields: extraData,
          ...(explicitSiteId ? {} : { webhookUrl: webhookUrl || '' }),
          _hp: String(formValues['_hp'] ?? ''),
        }),
      });
      if (res.ok) {
        const json = (await res.json().catch(() => null)) as { ok?: boolean; webhookDelivered?: boolean } | null;
        if (json?.ok) {
          submittedToServer = true;
          setDeliveryStatus(json.webhookDelivered ? 'webhook' : 'server');
        }
      }
    } catch {
      // Pure static CDN without backend API — fall back below
    }

    if (!submittedToServer) {
      if (webhookUrl && webhookUrl.startsWith('http')) {
        try {
          const directRes = await fetch(webhookUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          });
          setDeliveryStatus(directRes.ok ? 'webhook' : 'local');
        } catch {
          setDeliveryStatus('local');
        }
      } else {
        setDeliveryStatus('local');
      }
    }

    setSubmitting(false);
    formRef.current?.reset();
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
              <span>专属顾问 1 对 1 确认活动权益与履约细节</span>
            </li>
            <li className="flex items-center gap-2.5">
              <ShieldCheck className="h-4 w-4 shrink-0" style={{ color: 'var(--brick-primary)' }} />
              <span>联系方式严格加密，仅用于本次活动核销</span>
            </li>
          </ul>
        </div>

        {/* Right Shadcn + Base UI Form Card */}
        <Card className="lg:col-span-7">
          <CardContent className="p-6 sm:p-8">
            <Form
              ref={formRef}
              errors={errors}
              onFormSubmit={handleFormSubmit}
              className="space-y-5"
            >
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field name="name">
                  <FieldLabel>您的称呼</FieldLabel>
                  <FieldControl
                    required
                    placeholder="林先生 / 陈女士"
                    autoComplete="name"
                    onValueChange={() => {
                      if (errors.name) {
                        setErrors((prev) => {
                          const next = { ...prev };
                          delete next.name;
                          return next;
                        });
                      }
                    }}
                  />
                  <FieldError match="valueMissing">请填写您的称呼</FieldError>
                  <FieldError />
                </Field>

                <Field name="phone">
                  <FieldLabel>{phoneValidation === 'none' ? '联系方式' : '手机号码'}</FieldLabel>
                  <FieldControl
                    type={phoneValidation === 'none' ? 'text' : 'tel'}
                    inputMode={phoneValidation === 'cn' ? 'numeric' : 'tel'}
                    required
                    pattern={
                      phoneValidation === 'cn'
                        ? '^1[3-9]\\d{9}$'
                        : phoneValidation === 'international'
                          ? '^\\+?[\\d\\s\\-()]{6,20}$'
                          : undefined
                    }
                    maxLength={phoneValidation === 'cn' ? 11 : 32}
                    placeholder={
                      phoneValidation === 'cn'
                        ? '11 位手机号'
                        : phoneValidation === 'international'
                          ? '+86 / +1 手机号码'
                          : '手机号 / 微信号 / 邮箱'
                    }
                    autoComplete="tel"
                    onValueChange={() => {
                      if (errors.phone) {
                        setErrors((prev) => {
                          const next = { ...prev };
                          delete next.phone;
                          return next;
                        });
                      }
                    }}
                  />
                  <FieldError match="valueMissing">请填写联系方式</FieldError>
                  <FieldError match="patternMismatch">
                    {phoneValidation === 'cn'
                      ? '请输入有效的 11 位中国大陆手机号'
                      : '请输入有效的国际手机号'}
                  </FieldError>
                  <FieldError />
                </Field>
              </div>

              {/* Hidden anti-spam honeypot field */}
              <input type="text" name="_hp" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden="true" />

              {safeExtraFields.length > 0 && (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  {safeExtraFields.map((ef) => {
                    const fieldName = `extra_${ef.key}`;
                    return (
                      <Field key={ef.key} name={fieldName}>
                        <FieldLabel>
                          {ef.label}
                          {ef.required ? ' *' : ''}
                        </FieldLabel>
                        <FieldControl
                          required={ef.required}
                          placeholder={ef.placeholder || `请输入${ef.label}`}
                          onValueChange={() => {
                            if (errors[fieldName]) {
                              setErrors((prev) => {
                                const next = { ...prev };
                                delete next[fieldName];
                                return next;
                              });
                            }
                          }}
                        />
                        <FieldError match="valueMissing">请填写{ef.label}</FieldError>
                        <FieldError />
                      </Field>
                    );
                  })}
                </div>
              )}

              <Field name="note">
                <FieldLabel>需求备注（选填）</FieldLabel>
                <Textarea
                  name="note"
                  rows={3}
                  placeholder={notePlaceholder}
                />
              </Field>

              <div className="pt-1">
                <Button
                  type="submit"
                  size="lg"
                  disabled={submitting}
                  className="w-full"
                  style={{
                    backgroundColor: colors.buttonBg,
                    color: colors.buttonText,
                    borderColor: colors.buttonBg,
                  }}
                >
                  {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                  <span>{submitText}</span>
                </Button>
              </div>
            </Form>
          </CardContent>
        </Card>
      </div>

      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent maxWidthClass="max-w-[380px]">
          <div className="flex flex-col items-center pt-2 text-center">
            <span
              className="inline-flex h-12 w-12 items-center justify-center rounded-full"
              style={{ backgroundColor: 'var(--brick-primary-tint)', color: 'var(--brick-primary)' }}
            >
              <CheckCircle2 className="h-6 w-6" />
            </span>
            <DialogHeader className="mt-4">
              <DialogTitle>提交成功</DialogTitle>
              <DialogDescription>{successMessage}</DialogDescription>
            </DialogHeader>
            {deliveryStatus === 'webhook' && (
              <p className="mt-2.5 text-xs font-medium" style={{ color: 'var(--brick-primary)' }}>
                线索已安全入库并实时推送至商家 Webhook 通知通道
              </p>
            )}
            {deliveryStatus === 'server' && (
              <p className="mt-2.5 text-xs font-medium" style={{ color: 'var(--brick-primary)' }}>
                线索已同步保存至商家后台，可随时导出跟进
              </p>
            )}
          </div>
          <DialogFooter>
            <DialogClose
              render={
                <Button
                  className="w-full"
                  style={{
                    backgroundColor: colors.buttonBg,
                    color: colors.buttonText,
                  }}
                />
              }
            >
              我知道了
            </DialogClose>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
};
