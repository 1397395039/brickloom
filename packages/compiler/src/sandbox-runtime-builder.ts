import { resolve } from 'node:path';
import { build as esbuild, type Plugin } from 'esbuild';

export type SandboxRuntimeChunk = 'core' | 'base-ui' | 'motion';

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
import * as CvaNS from 'class-variance-authority';
import * as TwMergeNS from 'tailwind-merge';
import * as BrickSpec from '@brick/spec';
import * as ZodNS from 'zod';

function asEsmModule(ns, explicitDefault) {
  const copy = Object.assign({}, ns);
  if (explicitDefault !== undefined) {
    copy.default = explicitDefault;
  } else if (copy.default === undefined) {
    copy.default = copy;
  }
  Object.defineProperty(copy, '__esModule', { value: true, enumerable: false });
  return copy;
}

const legacyRootMap = new WeakMap();
const ReactDOMWithCompat = Object.assign({}, ReactDOMNS, {
  findDOMNode(instance) {
    if (!instance) return null;
    if (instance instanceof Element || instance instanceof Text) return instance;
    if (instance.current instanceof Element) return instance.current;
    const fiber = instance._reactInternals || instance._reactInternalFiber;
    let curr = fiber;
    while (curr) {
      if (curr.stateNode instanceof Element || curr.stateNode instanceof Text) {
        return curr.stateNode;
      }
      curr = curr.child;
    }
    return null;
  },
  render(element, container, callback) {
    if (!container) return null;
    let root = legacyRootMap.get(container);
    if (!root) {
      root = ReactDOMClient.createRoot(container);
      legacyRootMap.set(container, root);
    }
    root.render(element);
    if (typeof callback === 'function') setTimeout(callback, 0);
    return null;
  },
  unmountComponentAtNode(container) {
    const root = container ? legacyRootMap.get(container) : null;
    if (root) {
      root.unmount();
      legacyRootMap.delete(container);
      return true;
    }
    return false;
  },
});

const deps = {
  react: asEsmModule(ReactNS, React),
  'react-dom': asEsmModule(ReactDOMWithCompat, ReactDOMWithCompat),
  'react-dom/client': asEsmModule(ReactDOMClient, ReactDOMClient),
  'react/jsx-runtime': asEsmModule(JsxRuntime),
  'lucide-react': asEsmModule(LucideIcons),
  clsx: asEsmModule(ClsxNS, ClsxNS.clsx || ClsxNS.default),
  'class-variance-authority': asEsmModule(CvaNS, CvaNS.cva || CvaNS.default),
  'tailwind-merge': asEsmModule(TwMergeNS),
  '@brick/spec': asEsmModule(BrickSpec),
  zod: asEsmModule(ZodNS, ZodNS.z || ZodNS.default),
};

globalThis.__BRICK_DEPS__ = deps;

let privateInstanceId = '';
let booted = false;

function postToHost(payload) {
  try {
    window.parent.postMessage(
      Object.assign({ channel: 'brick-sandbox', instanceId: privateInstanceId }, payload),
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

let lastReportedHeight = 0;
let rapidGrowthCount = 0;
let lastResizeTs = 0;

function measureAndReportHeight() {
  const mount = document.getElementById('brick-sandbox-root');
  if (!mount) return;
  if (mount.childElementCount === 0) {
    lastReportedHeight = 0;
    postToHost({ type: 'RESIZE', height: 0 });
    return;
  }
  const raw = Math.ceil(mount.getBoundingClientRect().height || mount.scrollHeight || 48);
  const h = Math.max(32, Math.min(3600, raw));
  const now = Date.now();
  if (h > lastReportedHeight && now - lastResizeTs < 120) {
    rapidGrowthCount += 1;
    // Dampen runaway 100vh / min-h-screen feedback loops
    if (rapidGrowthCount > 4) return;
  } else if (now - lastResizeTs >= 250) {
    rapidGrowthCount = 0;
  }
  lastResizeTs = now;
  if (h !== lastReportedHeight) {
    lastReportedHeight = h;
    postToHost({ type: 'RESIZE', height: h });
  }
}

function applyThemeVars(themeCssVars) {
  if (!themeCssVars || typeof themeCssVars !== 'object') return;
  const rootEl = document.documentElement;
  for (const [k, v] of Object.entries(themeCssVars)) {
    if (typeof k === 'string' && k.startsWith('--') && typeof v === 'string') {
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
  const content = React.createElement(Comp, safeProps);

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
    if (ev.source !== window.parent) return;
    const data = ev.data;
    if (!data || data.channel !== 'brick-sandbox') return;
    if (!privateInstanceId || data.instanceId !== privateInstanceId) {
      return;
    }
    if (data.type === 'RENDER') {
      renderSandboxPayload(data);
    }
  });
}

globalThis.__BRICK_SANDBOX_BOOT__ = function boot(instanceId) {
  if (booted) return;
  booted = true;
  privateInstanceId = String(instanceId || '');
  try {
    delete globalThis.__BRICK_INSTANCE_ID__;
    delete globalThis.__BRICK_SANDBOX_BOOT__;
  } catch {}
  attachSandboxListeners();
  postToHost({ type: 'READY' });
};
`;

const BASE_UI_ADDON_ENTRY = `
import * as BaseUiNS from '@base-ui/react';
if (globalThis.__BRICK_DEPS__) {
  const copy = Object.assign({}, BaseUiNS);
  Object.defineProperty(copy, '__esModule', { value: true, enumerable: false });
  globalThis.__BRICK_DEPS__['@base-ui/react'] = copy;
}
`;

const MOTION_ADDON_ENTRY = `
import * as MotionReactNS from 'motion/react';
if (globalThis.__BRICK_DEPS__) {
  const copy = Object.assign({}, MotionReactNS);
  Object.defineProperty(copy, '__esModule', { value: true, enumerable: false });
  globalThis.__BRICK_DEPS__['motion/react'] = copy;
}
`;

/**
 * Builds (and caches in memory) the isolated sandbox vendor runtime bundles:
 * - `core`: React 19 + ReactDOM + lucide-react + clsx + cva + tailwind-merge + @brick/spec + zod + ErrorBoundary/postMessage bridge
 * - `base-ui`: Optional @base-ui/react headless primitives addon sharing the exact same React instance from `core`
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
        : params.chunk === 'base-ui'
          ? BASE_UI_ADDON_ENTRY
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
