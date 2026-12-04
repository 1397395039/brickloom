import { create } from 'zustand';

export type StudioLocale = 'zh-CN' | 'en-US';

const LOCALE_STORAGE_KEY = 'brick_studio_locale_v1';

export const STUDIO_MESSAGES = {
  'zh-CN': {
    projects: '项目',
    pagesUnit: '页',
    blocksUnit: '块',
    undo: '撤销',
    redo: '重做',
    savedJustNow: '刚刚已保存',
    savedAuto: '已自动保存',
    saveError: '存储异常',
    retrySave: '重试保存',
    viewportH5: 'H5',
    viewportTablet: '平板',
    viewportPc: 'PC',
    dualArtboard: '双端画板',
    modeEdit: '编辑',
    modePlay: '试玩',
    wireMode: '连线',
    search: '搜索',
    api: 'API',
    workbench: '工坊',
    marketplace: '市场',
    preview: '预览',
    export: '导出',
    exporting: '打包中…',
    exportHtmlTitle: '导出单文件 HTML',
    exportHtmlDesc: '开箱即用，双击浏览器即可打开',
    exportZipTitle: '导出 React + Vite 源码',
    exportZipBusy: '正在打包源码…',
    exportZipDesc: '含多页路由、组件源码与 Site Schema',
    adminAuth: '服务端令牌与租户',
    shortcuts: '画布快捷键',
    autoSavedHint: '所有修改已实时保存在本地 IndexedDB',
    publish: '发布上线',
    langSwitchTooltip: '切换工作台界面语言（中文 / English）',
    marketplaceTitle: '社区积木与多页模板市场',
    marketplaceDesc: '浏览并一键安装社区精选积木组件，或直接套用多页营销应用模板',
    marketplaceAll: '全部',
    marketplaceBricks: '社区积木',
    marketplaceTemplates: '多页模板',
    marketplaceSearchPlaceholder: '搜索积木、行业场景或模板标签…',
    installBrick: '安装到组件库',
    installedBrick: '已安装',
    useTemplate: '一键套用模板',
    publishCurrentSite: '分享当前站点到团队市场',
  },
  'en-US': {
    projects: 'Projects',
    pagesUnit: 'p',
    blocksUnit: 'blocks',
    undo: 'Undo',
    redo: 'Redo',
    savedJustNow: 'Saved just now',
    savedAuto: 'Auto-saved',
    saveError: 'Storage issue',
    retrySave: 'Retry save',
    viewportH5: 'H5',
    viewportTablet: 'Tablet',
    viewportPc: 'PC',
    dualArtboard: 'Dual View',
    modeEdit: 'Edit',
    modePlay: 'Play',
    wireMode: 'Wire',
    search: 'Search',
    api: 'API',
    workbench: 'Studio Lab',
    marketplace: 'Market',
    preview: 'Preview',
    export: 'Export',
    exporting: 'Bundling…',
    exportHtmlTitle: 'Export Standalone HTML',
    exportHtmlDesc: 'Single offline file, opens directly in browser',
    exportZipTitle: 'Export React + Vite Source',
    exportZipBusy: 'Packaging source…',
    exportZipDesc: 'Multi-page router, components & Site Schema',
    adminAuth: 'Server Token & Tenant',
    shortcuts: 'Canvas Shortcuts',
    autoSavedHint: 'All edits auto-saved locally in IndexedDB',
    publish: 'Publish',
    langSwitchTooltip: 'Switch Studio UI language (中文 / English)',
    marketplaceTitle: 'Community Bricks & Templates Marketplace',
    marketplaceDesc: 'Install curated marketing bricks or launch pre-wired multi-page sites in one click',
    marketplaceAll: 'All',
    marketplaceBricks: 'Bricks',
    marketplaceTemplates: 'Templates',
    marketplaceSearchPlaceholder: 'Search bricks, industries, or tags…',
    installBrick: 'Install Brick',
    installedBrick: 'Installed',
    useTemplate: 'Use Template',
    publishCurrentSite: 'Share Current Site',
  },
} as const;

export type StudioMessageKey = keyof (typeof STUDIO_MESSAGES)['zh-CN'];

function loadInitialLocale(): StudioLocale {
  if (typeof window === 'undefined') return 'zh-CN';
  try {
    const saved = window.localStorage.getItem(LOCALE_STORAGE_KEY);
    if (saved === 'en-US' || saved === 'zh-CN') return saved;
  } catch {
    // Ignore storage read errors
  }
  return 'zh-CN';
}

function applyDocumentLang(locale: StudioLocale) {
  if (typeof document !== 'undefined') {
    document.documentElement.lang = locale;
  }
}

interface StudioLocaleState {
  locale: StudioLocale;
  setLocale: (locale: StudioLocale) => void;
  toggleLocale: () => void;
}

const initialLocale = loadInitialLocale();
applyDocumentLang(initialLocale);

export const useLocaleStore = create<StudioLocaleState>((set) => ({
  locale: initialLocale,
  setLocale: (locale) => {
    try {
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(LOCALE_STORAGE_KEY, locale);
      }
    } catch {
      // Ignore storage write errors
    }
    applyDocumentLang(locale);
    set({ locale });
  },
  toggleLocale: () =>
    set((s) => {
      const next: StudioLocale = s.locale === 'zh-CN' ? 'en-US' : 'zh-CN';
      try {
        if (typeof window !== 'undefined') {
          window.localStorage.setItem(LOCALE_STORAGE_KEY, next);
        }
      } catch {
        // Ignore storage write errors
      }
      applyDocumentLang(next);
      return { locale: next };
    }),
}));

export function translateStudioMessage(locale: StudioLocale, key: StudioMessageKey): string {
  return STUDIO_MESSAGES[locale][key] ?? STUDIO_MESSAGES['zh-CN'][key];
}

export function useStudioI18n() {
  const locale = useLocaleStore((s) => s.locale);
  const setLocale = useLocaleStore((s) => s.setLocale);
  const toggleLocale = useLocaleStore((s) => s.toggleLocale);
  const t = (key: StudioMessageKey) => translateStudioMessage(locale, key);
  return { locale, setLocale, toggleLocale, t };
}
