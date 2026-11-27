import React from 'react';
import {
  brickSchemaToPuckFields,
  customBrickToCatalogEntry,
  isCodeCustomBrick,
  type BrickDefinition,
  type BrandThemeTokens,
  type CustomBrickSpec,
  type GoogleApiResponse,
  type PageApiConfig,
  generateSafeThemeFromSeed,
} from '@brick/spec';
import { ArtVisual } from './art/ArtVisual.js';
import { CustomBrickRenderer } from './custom/CustomBrickRenderer.js';
import { SandboxBrickHost, SandboxRuntimeConfigContext } from './custom/SandboxBrickHost.js';
import { ApiBindingField, StudioApiBridgeContext } from './fields/ApiBindingField.js';
import { ColorPickerField } from './fields/ColorPickerField.js';
import {
  DateTimePickerField,
  ImagePickerField,
  StringListField,
  UrlInputField,
} from './fields/RichFields.js';
import {
  RuntimeBrickWrapper,
  RuntimeDataProvider,
  useRuntimeData,
} from './runtime/RuntimeDataProvider.js';
import { BrandThemeProvider, useBrandPortalContainer, useBrandTheme } from './theme/BrandThemeProvider.js';
import * as BrickUi from './ui/index.js';
import { CountdownBar } from './blocks/countdown-bar/index.js';
import { countdownBarCatalogEntry } from './blocks/countdown-bar/schema.js';
import { CouponStrip } from './blocks/coupon-strip/index.js';
import { couponStripCatalogEntry } from './blocks/coupon-strip/schema.js';
import { FaqAccordion } from './blocks/faq-accordion/index.js';
import { faqAccordionCatalogEntry } from './blocks/faq-accordion/schema.js';
import { FeatureBento } from './blocks/feature-bento/index.js';
import { featureBentoCatalogEntry } from './blocks/feature-bento/schema.js';
import { HeroPromo } from './blocks/hero-promo/index.js';
import { heroPromoCatalogEntry } from './blocks/hero-promo/schema.js';
import { LeadForm } from './blocks/lead-form/index.js';
import { leadFormCatalogEntry } from './blocks/lead-form/schema.js';
import { MarqueeReviews } from './blocks/marquee-reviews/index.js';
import { marqueeReviewsCatalogEntry } from './blocks/marquee-reviews/schema.js';
import { PricingTiers } from './blocks/pricing-tiers/index.js';
import { pricingTiersCatalogEntry } from './blocks/pricing-tiers/schema.js';
import { ProductShowcase } from './blocks/product-showcase/index.js';
import { productShowcaseCatalogEntry } from './blocks/product-showcase/schema.js';
import { SectionSplit } from './blocks/section-split/index.js';
import { sectionSplitCatalogEntry } from './blocks/section-split/schema.js';
import { StickyBottomCta } from './blocks/sticky-bottom-cta/index.js';
import { stickyBottomCtaCatalogEntry } from './blocks/sticky-bottom-cta/schema.js';

export const BRICK_DEFINITIONS: readonly BrickDefinition<any, React.ComponentType<any>>[] = [
  { ...heroPromoCatalogEntry, component: HeroPromo },
  { ...countdownBarCatalogEntry, component: CountdownBar },
  { ...couponStripCatalogEntry, component: CouponStrip },
  { ...productShowcaseCatalogEntry, component: ProductShowcase },
  { ...featureBentoCatalogEntry, component: FeatureBento },
  { ...marqueeReviewsCatalogEntry, component: MarqueeReviews },
  { ...pricingTiersCatalogEntry, component: PricingTiers },
  { ...leadFormCatalogEntry, component: LeadForm },
  { ...faqAccordionCatalogEntry, component: FaqAccordion },
  { ...stickyBottomCtaCatalogEntry, component: StickyBottomCta },
  { ...sectionSplitCatalogEntry, component: SectionSplit },
];

export const BRICK_DEFINITION_MAP = new Map(
  BRICK_DEFINITIONS.map((def) => [def.meta.name, def]),
);

/**
 * Error boundary wrapping each marketing brick so a faulty prop or custom component
 * never crashes the whole visual editor or campaign page.
 */
class BrickErrorBoundary extends React.Component<
  { brickName: string; children: React.ReactNode },
  { error: Error | null }
> {
  constructor(props: { brickName: string; children: React.ReactNode }) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  render() {
    if (this.state.error) {
      return (
        <div className="m-4 rounded-xl border border-red-300 bg-red-50 p-4 text-sm text-red-700">
          积木 <strong>{this.props.brickName}</strong> 渲染异常：{this.state.error.message}
        </div>
      );
    }
    return this.props.children;
  }
}

/**
 * Dynamically detects the iframe document body at mount time so Base UI portals
 * (`Dialog.Portal`, `Popover.Portal`, etc.) render inside Puck's iframe cleanly.
 */
const AdaptiveThemeRoot: React.FC<{
  theme: BrandThemeTokens;
  dataSource?: PageApiConfig;
  initialApiResponse?: GoogleApiResponse | null;
  editMode?: boolean;
  sandboxRuntimeBase?: string;
  children: React.ReactNode;
}> = ({ theme, dataSource, initialApiResponse, editMode = false, sandboxRuntimeBase, children }) => {
  const hostRef = React.useRef<HTMLDivElement | null>(null);
  const [iframeBody, setIframeBody] = React.useState<HTMLElement | null>(null);

  React.useLayoutEffect(() => {
    const ownerDoc = hostRef.current?.ownerDocument;
    if (ownerDoc && ownerDoc !== document) {
      setIframeBody(ownerDoc.body);
    }
  }, []);

  const sandboxCtx = React.useMemo(
    () => ({ runtimeBasePath: sandboxRuntimeBase || '/api/sandbox/runtime' }),
    [sandboxRuntimeBase],
  );

  return (
    <div ref={hostRef} className="min-h-screen">
      <SandboxRuntimeConfigContext.Provider value={sandboxCtx}>
        <BrandThemeProvider theme={theme} popupContainer={iframeBody}>
          <RuntimeDataProvider config={dataSource} initialResponse={initialApiResponse} editMode={editMode}>
            {children}
          </RuntimeDataProvider>
        </BrandThemeProvider>
      </SandboxRuntimeConfigContext.Provider>
    </div>
  );
};

const createColorFieldRenderer = (label: string, key: string) => {
  const RenderColorField = ({ value, onChange }: { value?: string; onChange: (val: string) => void }) => (
    <ColorPickerField label={label} fieldKey={key} value={value ?? ''} onChange={onChange} />
  );
  return RenderColorField;
};

const createImageFieldRenderer = (label: string) => {
  const RenderImageField = ({ value, onChange }: { value?: string; onChange: (val: string) => void }) => (
    <ImagePickerField label={label} value={value ?? ''} onChange={onChange} />
  );
  return RenderImageField;
};

const createDateTimeFieldRenderer = (label: string) => {
  const RenderDateTimeField = ({ value, onChange }: { value?: string; onChange: (val: string) => void }) => (
    <DateTimePickerField label={label} value={value ?? ''} onChange={onChange} />
  );
  return RenderDateTimeField;
};

const createUrlFieldRenderer = (label: string, _key: string, kind: 'url' | 'webhook') => {
  const RenderUrlField = ({ value, onChange }: { value?: string; onChange: (val: string) => void }) => (
    <UrlInputField label={label} kind={kind} value={value ?? ''} onChange={onChange} />
  );
  return RenderUrlField;
};

const createStringArrayFieldRenderer = (label: string) => {
  const RenderStringListField = ({ value, onChange }: { value?: unknown; onChange: (val: string[]) => void }) => (
    <StringListField label={label} value={value} onChange={onChange} />
  );
  return RenderStringListField;
};

const createApiBindingFieldRenderer = (meta: {
  brickName: string;
  brickLabel: string;
  propOptions: Array<{ value: string; label: string; isArray?: boolean }>;
}) => {
  const RenderApiBindingField = ({ value, onChange }: { value?: any; onChange: (val: any) => void }) => (
    <ApiBindingField
      brickName={meta.brickName}
      brickLabel={meta.brickLabel}
      propOptions={meta.propOptions}
      value={value}
      onChange={onChange}
    />
  );
  return RenderApiBindingField;
};

/**
 * Builds a complete @puckeditor/core Config object from our owned BrickDefinitions.
 * Thin adapter layer — swap out Puck anytime without rewriting any brick or spec!
 */
export function buildPuckConfig(
  fallbackTheme: BrandThemeTokens = generateSafeThemeFromSeed({}),
  customBricks: readonly CustomBrickSpec[] = [],
  runtimeOptions?: {
    dataSource?: PageApiConfig;
    initialApiResponse?: GoogleApiResponse | null;
    editMode?: boolean;
    sandboxRuntimeBase?: string;
  },
) {
  const components: Record<string, any> = {};
  const fieldOptions = {
    colorFieldRenderer: createColorFieldRenderer,
    imageFieldRenderer: createImageFieldRenderer,
    datetimeFieldRenderer: createDateTimeFieldRenderer,
    urlFieldRenderer: createUrlFieldRenderer,
    stringArrayFieldRenderer: createStringArrayFieldRenderer,
    apiBindingFieldRenderer: createApiBindingFieldRenderer,
  };

  for (const def of BRICK_DEFINITIONS) {
    const Comp = def.component;
    components[def.meta.name] = {
      label: def.meta.label,
      fields: brickSchemaToPuckFields(def, fieldOptions),
      defaultProps: {
        buttonBgColor: '',
        buttonTextColor: '',
        numberColor: '',
        ...def.defaultProps,
      },
      render: (props: any) => (
        <BrickErrorBoundary brickName={def.meta.name}>
          <RuntimeBrickWrapper blockType={def.meta.name} props={props} editMode={runtimeOptions?.editMode}>
            {(resolvedProps) => <Comp {...resolvedProps} />}
          </RuntimeBrickWrapper>
        </BrickErrorBoundary>
      ),
    };
  }

  // Dynamically register all persisted user-designed custom bricks (declarative + compiled code sandbox) into Puck!
  const customNames: string[] = [];
  for (const spec of customBricks) {
    const entry = customBrickToCatalogEntry(spec);
    const isCode = isCodeCustomBrick(spec);
    customNames.push(spec.name);
    components[spec.name] = {
      label: isCode ? `${spec.label} [源码]` : spec.label,
      fields: brickSchemaToPuckFields(entry, fieldOptions),
      defaultProps: {
        buttonBgColor: '',
        buttonTextColor: '',
        numberColor: '',
        ...entry.defaultProps,
      },
      render: (props: any) => (
        <BrickErrorBoundary brickName={spec.name}>
          <RuntimeBrickWrapper blockType={spec.name} props={props} editMode={runtimeOptions?.editMode}>
            {(resolvedProps, componentData) =>
              isCode ? (
                <SandboxBrickHost
                  componentName={spec.name}
                  label={spec.label}
                  spec={spec}
                  props={resolvedProps}
                  componentData={componentData}
                  blockId={typeof props.id === 'string' ? props.id : spec.name}
                  mode={runtimeOptions?.editMode ? 'edit' : 'preview'}
                  runtimeBasePath={runtimeOptions?.sandboxRuntimeBase}
                />
              ) : (
                <CustomBrickRenderer {...(resolvedProps as any)} layout={spec.layout} />
              )
            }
          </RuntimeBrickWrapper>
        </BrickErrorBoundary>
      ),
    };
  }

  const categories: Record<string, { title: string; components: string[] }> = {
    ...(customNames.length > 0
      ? { custom: { title: '我的定制组件', components: customNames } }
      : {}),
    hero: { title: '首屏视觉', components: ['HeroPromo'] },
    promotion: { title: '促销氛围', components: ['CountdownBar', 'CouponStrip'] },
    commerce: { title: '商品与套餐', components: ['ProductShowcase', 'PricingTiers'] },
    socialProof: { title: '卖点与口碑', components: ['FeatureBento', 'MarqueeReviews'] },
    conversion: { title: '留资与转化', components: ['LeadForm', 'StickyBottomCta'] },
    other: { title: '问答与布局', components: ['FaqAccordion', 'SectionSplit'] },
  };

  return {
    categories,
    root: {
      fields: {
        title: { type: 'text', label: '页面标题' },
        description: { type: 'textarea', label: '页面分享摘要' },
      },
      render: ({
        children,
        theme,
        dataSource,
      }: {
        children: React.ReactNode;
        theme?: BrandThemeTokens;
        dataSource?: PageApiConfig;
      }) => (
        <AdaptiveThemeRoot
          theme={theme ?? fallbackTheme}
          dataSource={runtimeOptions?.dataSource ?? dataSource}
          initialApiResponse={runtimeOptions?.initialApiResponse}
          editMode={runtimeOptions?.editMode}
          sandboxRuntimeBase={runtimeOptions?.sandboxRuntimeBase}
        >
          {children}
        </AdaptiveThemeRoot>
      ),
    },
    components,
  };
}

export * from './catalog.js';
export * from './ui/index.js';
export {
  BrickUi,
  ArtVisual,
  ApiBindingField,
  StudioApiBridgeContext,
  ColorPickerField,
  CustomBrickRenderer,
  SandboxBrickHost,
  SandboxRuntimeConfigContext,
  RuntimeDataProvider,
  RuntimeBrickWrapper,
  useRuntimeData,
  BrandThemeProvider,
  useBrandTheme,
  useBrandPortalContainer,
  HeroPromo,
  CountdownBar,
  CouponStrip,
  ProductShowcase,
  FeatureBento,
  MarqueeReviews,
  PricingTiers,
  LeadForm,
  FaqAccordion,
  StickyBottomCta,
  SectionSplit,
};
