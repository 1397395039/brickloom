import React from 'react';
import * as ReactNS from 'react';
import * as ReactDOMNS from 'react-dom';
import * as ReactDOMClient from 'react-dom/client';
import * as JsxRuntime from 'react/jsx-runtime';

export interface HostReactRuntimeBridge {
  React: typeof ReactNS & { default: typeof React };
  ReactDOM: typeof ReactDOMNS & {
    default: any;
    findDOMNode: (instance: any) => Element | Text | null;
    render: (element: React.ReactNode, container: Element | null, callback?: () => void) => null;
    unmountComponentAtNode: (container: Element | null) => boolean;
  };
  ReactDOMClient: typeof ReactDOMClient;
  JsxRuntime: typeof JsxRuntime;
}

const legacyRootRegistry = new WeakMap<Element, ReturnType<typeof ReactDOMClient.createRoot>>();

function createCompatReactDom() {
  const compat: any = {
    ...ReactDOMNS,
    findDOMNode(instance: any): Element | Text | null {
      if (!instance) return null;
      if (typeof Element !== 'undefined' && (instance instanceof Element || instance instanceof Text)) {
        return instance;
      }
      if (instance.current && typeof Element !== 'undefined' && instance.current instanceof Element) {
        return instance.current;
      }
      const internalsKey = '_reactInternals';
      const legacyFiberKey = '_reactInternalFiber';
      const fiber = instance[internalsKey] || instance[legacyFiberKey];
      let curr = fiber;
      while (curr) {
        if (
          curr.stateNode &&
          typeof Element !== 'undefined' &&
          (curr.stateNode instanceof Element || curr.stateNode instanceof Text)
        ) {
          return curr.stateNode;
        }
        curr = curr.child;
      }
      return null;
    },
    render(element: React.ReactNode, container: Element | null, callback?: () => void) {
      if (!container) return null;
      let root = legacyRootRegistry.get(container);
      if (!root) {
        root = ReactDOMClient.createRoot(container);
        legacyRootRegistry.set(container, root);
      }
      root.render(element);
      if (typeof callback === 'function') {
        setTimeout(callback, 0);
      }
      return null;
    },
    unmountComponentAtNode(container: Element | null): boolean {
      if (!container) return false;
      const root = legacyRootRegistry.get(container);
      if (root) {
        root.unmount();
        legacyRootRegistry.delete(container);
        return true;
      }
      return false;
    },
  };
  compat.default = compat;
  return compat;
}

let singletonBridge: HostReactRuntimeBridge | null = null;

export function getHostReactBridge(): HostReactRuntimeBridge {
  if (!singletonBridge) {
    const reactMerged = Object.assign({}, ReactNS, { default: React });
    const reactDomCompat = createCompatReactDom();
    singletonBridge = {
      React: reactMerged,
      ReactDOM: reactDomCompat,
      ReactDOMClient,
      JsxRuntime,
    };
  }
  return singletonBridge;
}

/**
 * Exposes the host's single React 19 + React 18 compat shim instance on `targetWin.__BRICK_HOST_REACT__`
 * so dynamically imported external npm component chunks (`antd`, `@arco-design/web-react`, `@douyinfe/semi-ui`, etc.)
 * share hooks/context with Puck seamlessly without duplicate React errors.
 */
export function ensureHostReactBridge(targetWin?: Window | null): void {
  const bridge = getHostReactBridge();
  const hostKey = '__BRICK_HOST_REACT__';
  if (typeof globalThis !== 'undefined') {
    (globalThis as unknown as Record<string, unknown>)[hostKey] = bridge;
  }
  if (targetWin) {
    (targetWin as unknown as Record<string, unknown>)[hostKey] = bridge;
  }
}
