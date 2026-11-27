import { resolve } from 'node:path';
import { build as esbuild, type Plugin } from 'esbuild';

export type SandboxRuntimeChunk = 'core' | 'antd' | 'motion';

const runtimeCache = new Map<string, Promise<string>>();

const SHARED_REACT_SHIM_MAP: Record<string, string> = {
  react: 'react',
  'react-dom': 'react-dom',
  'react-dom/client': 'react-dom/client',
  'react/jsx-runtime': 'react/jsx-runtime',
  'react/jsx-dev-runtime': 'react/jsx-runtime',
};

function createSharedReactPlugin(): Plugin {
  return {
    name: 'brick-sandbox-shared-react',
    setup(build) {
      build.onResolve({ filter: /^react(-dom(\/client)?|\/jsx-(dev-)?runtime)?$/ }, (args) => {
        const mapped = SHARED_REACT_SHIM_MAP[args.path];
        if (!mapped) return null;
        return { path: mapped, namespace: 'brick-shared-react' };
      });
      build.onLoad({ filter: /.*/, namespace: 'brick-shared-react' }, (args) => ({
        contents: `module.exports = globalThis.__BRICK_DEPS__[${JSON.stringify(args.path)}];`,
        loader: 'js',
      }));
    },
  };
}

const CORE_BOOTSTRAP_ENTRY = `
import * as ReactNS from 'react';
import React from 'react';
import * as ReactDOMNS from 'react-dom';
import * as ReactDOMClient from 'react-dom/client';
import * as JsxRuntime from 'react/jsx-runtime';
import * as LucideIcons from 'lucide-react';
import * as ClsxNS from 'clsx';
import * as BrickSpec from '@brick/spec';
import * as ZodNS from 'zod';

const deps = {
  react: Object.assign({}, ReactNS, { default: React }),
  'react-dom': ReactDOMNS,
  'react-dom/client': ReactDOMClient,
  'react/jsx-runtime': JsxRuntime,
  'lucide-react': LucideIcons,
  clsx: ClsxNS,
  '@brick/spec': BrickSpec,
  zod: ZodNS,
};

globalThis.__BRICK_DEPS__ = deps;

function postToHost(payload) {
  try {
    window.parent.postMessage(
      Object.assign({ channel: 'brick-sandbox', instanceId: globalThis.__BRICK_INSTANCE_ID__ || '' }, payload),
      '*',
    );
  } catch {}
}

window.addEventListener('error', (ev) => {
  postToHost({
    type: 'ERROR',
    message: ev.message || '组件运行时异常',
    stack: ev.error && ev.error.stack ? String(ev.error.stack) : '',
  });
});

window.addEventListener('unhandledrejection', (ev) => {
  const reason = ev.reason;
  postToHost({
    type: 'ERROR',
    message: reason && reason.message ? String(reason.message) : String(reason || '未捕获异步异常'),
    stack: reason && reason.stack ? String(reason.stack) : '',
  });
});

class SandboxErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error) {
    return { error };
  }
  componentDidCatch(error, info) {
    postToHost({
      type: 'ERROR',
      message: error && error.message ? error.message : '组件渲染崩溃',
      stack: (error && error.stack ? error.stack : '') + (info && info.componentStack ? info.componentStack : ''),
    });
  }
  componentDidUpdate(prevProps) {
    if (prevProps.resetKey !== this.props.resetKey && this.state.error) {
      this.setState({ error: null });
    }
  }
  render() {
    if (this.state.error) {
      return React.createElement(
        'div',
        {
          style: {
            margin: 12,
            padding: 14,
            borderRadius: 10,
            border: '1px solid #fca5a5',
            backgroundColor: '#fef2f2',
            color: '#991b1b',
            fontSize: 13,
            lineHeight: 1.5,
          },
        },
        React.createElement('strong', null, '沙箱组件渲染熔断：'),
        String(this.state.error.message || '未知错误'),
      );
    }
    return this.props.children;
  }
}

let reactRoot = null;
let resizeObserver = null;
let renderSeq = 0;

function resolveExportedComponent(componentName) {
  const mod = globalThis.__BRICK_USER_MODULE__;
  if (!mod || typeof mod !== 'object') return null;
  if (componentName && typeof mod[componentName] === 'function') return mod[componentName];
  if (typeof mod.default === 'function') return mod.default;
  for (const key of Object.keys(mod)) {
    if (/^[A-Z]/.test(key) && typeof mod[key] === 'function') {
      return mod[key];
    }
  }
  return null;
}

function measureAndReportHeight() {
  const mount = document.getElementById('brick-sandbox-root');
  if (!mount) return;
  const h = Math.max(48, Math.ceil(mount.getBoundingClientRect().height || mount.scrollHeight || 48));
  postToHost({ type: 'RESIZE', height: h });
}

function applyThemeVars(themeCssVars) {
  if (!themeCssVars || typeof themeCssVars !== 'object') return;
  const rootEl = document.documentElement;
  for (const [k, v] of Object.entries(themeCssVars)) {
    if (typeof k === 'string' && k.startsWith('--brick-') && typeof v === 'string') {
      rootEl.style.setProperty(k, v);
    }
  }
}

function applyComponentStyle(styleCss) {
  if (typeof styleCss !== 'string') return;
  let tag = document.getElementById('brick-comp-css');
  if (!tag) {
    tag = document.createElement('style');
    tag.id = 'brick-comp-css';
    document.head.appendChild(tag);
  }
  if (tag.textContent !== styleCss) {
    tag.textContent = styleCss;
  }
}

function renderSandboxPayload(payload) {
  const mount = document.getElementById('brick-sandbox-root');
  if (!mount) return;

  applyThemeVars(payload.themeCssVars);
  if (typeof payload.styleCss === 'string') {
    applyComponentStyle(payload.styleCss);
  }

  const Comp = resolveExportedComponent(payload.componentName);
  if (!Comp) {
    postToHost({
      type: 'ERROR',
      message: '未在编译产物中找到可渲染的 React 组件导出 (' + (payload.componentName || 'default') + ')',
      stack: '',
    });
    return;
  }

  if (!reactRoot) {
    reactRoot = ReactDOMClient.createRoot(mount);
  }

  renderSeq += 1;
  const safeProps = payload.props && typeof payload.props === 'object' ? payload.props : {};
  let content = React.createElement(Comp, safeProps);

  const antdPkg = deps.antd;
  if (antdPkg && antdPkg.ConfigProvider && payload.theme) {
    const antdToken = BrickSpec.themeToAntdToken(payload.theme);
    const alg =
      payload.theme.mode === 'dark' && antdPkg.theme && antdPkg.theme.darkAlgorithm
        ? antdPkg.theme.darkAlgorithm
        : antdPkg.theme && antdPkg.theme.defaultAlgorithm;
    content = React.createElement(
      antdPkg.ConfigProvider,
      {
        theme: { algorithm: alg, token: antdToken },
        getPopupContainer: () => document.body,
      },
      content,
    );
  }

  reactRoot.render(
    React.createElement(
      SandboxErrorBoundary,
      { resetKey: renderSeq },
      content,
    ),
  );

  requestAnimationFrame(() => {
    measureAndReportHeight();
    postToHost({
      type: 'RENDERED',
      height: Math.max(48, Math.ceil(mount.getBoundingClientRect().height || mount.scrollHeight || 48)),
    });
  });
}

function attachSandboxListeners() {
  const mount = document.getElementById('brick-sandbox-root');
  if (mount && typeof ResizeObserver !== 'undefined' && !resizeObserver) {
    resizeObserver = new ResizeObserver(() => measureAndReportHeight());
    resizeObserver.observe(mount);
  }

  document.addEventListener(
    'click',
    (e) => {
      const target = e.target;
      if (!target || typeof target.closest !== 'function') return;
      const interactive = target.closest('a, button, [data-brick-action]');
      if (!interactive) return;
      const tagName = interactive.tagName || '';
      const href = tagName === 'A' ? interactive.getAttribute('href') || '' : '';
      if (tagName === 'A') {
        e.preventDefault();
      }
      postToHost({
        type: 'INTERACTION',
        tagName,
        href,
        text: (interactive.textContent || '').trim().slice(0, 80),
      });
    },
    true,
  );

  window.addEventListener('message', (ev) => {
    const data = ev.data;
    if (!data || data.channel !== 'brick-sandbox') return;
    if (globalThis.__BRICK_INSTANCE_ID__ && data.instanceId && data.instanceId !== globalThis.__BRICK_INSTANCE_ID__) {
      return;
    }
    if (data.type === 'RENDER') {
      renderSandboxPayload(data);
    }
  });
}

globalThis.__BRICK_SANDBOX_BOOT__ = function boot(instanceId) {
  globalThis.__BRICK_INSTANCE_ID__ = instanceId || '';
  attachSandboxListeners();
  postToHost({ type: 'READY' });
};
`;

const ANTD_ADDON_ENTRY = `
import * as AntdNS from 'antd';
if (globalThis.__BRICK_DEPS__) {
  globalThis.__BRICK_DEPS__['antd'] = AntdNS;
}
`;

const MOTION_ADDON_ENTRY = `
import * as MotionReactNS from 'motion/react';
if (globalThis.__BRICK_DEPS__) {
  globalThis.__BRICK_DEPS__['motion/react'] = MotionReactNS;
}
`;

/**
 * Builds (and caches in memory) the isolated sandbox vendor runtime bundles:
 * - `core`: React 19 + ReactDOM + lucide-react + clsx + @brick/spec + zod + ErrorBoundary/postMessage bridge
 * - `antd`: Optional Ant Design v5 addon sharing the exact same React instance from `core`
 * - `motion`: Optional motion/react addon sharing the exact same React instance from `core`
 */
export async function getSandboxRuntimeBundle(params: {
  chunk: SandboxRuntimeChunk;
  workspaceRoot: string;
}): Promise<string> {
  const key = `${params.workspaceRoot}::${params.chunk}`;
  const cached = runtimeCache.get(key);
  if (cached) return cached;

  const studioResolveDir = resolve(params.workspaceRoot, 'apps/studio');

  const promise = (async () => {
    const isCore = params.chunk === 'core';
    const contents =
      params.chunk === 'core'
        ? CORE_BOOTSTRAP_ENTRY
        : params.chunk === 'antd'
          ? ANTD_ADDON_ENTRY
          : MOTION_ADDON_ENTRY;

    const res = await esbuild({
      stdin: {
        contents,
        loader: 'js',
        resolveDir: studioResolveDir,
        sourcefile: `sandbox-${params.chunk}.js`,
      },
      bundle: true,
      write: false,
      minify: true,
      format: 'iife',
      platform: 'browser',
      target: ['es2020'],
      define: {
        'process.env.NODE_ENV': '"production"',
      },
      plugins: isCore ? [] : [createSharedReactPlugin()],
      logLevel: 'silent',
    });

    const out = res.outputFiles?.[0]?.text ?? '';
    if (!out) {
      throw new Error(`Sandbox runtime chunk "${params.chunk}" compiled to empty output`);
    }
    return out;
  })();

  runtimeCache.set(key, promise);
  promise.catch(() => {
    runtimeCache.delete(key);
  });
  return promise;
}
