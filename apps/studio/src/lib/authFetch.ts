const ADMIN_TOKEN_SESSION_KEY = 'brick_studio_admin_token_v1';
const ADMIN_TOKEN_PERSIST_KEY = 'brick_studio_admin_token_persist_v1';
const TENANT_ID_STORAGE_KEY = 'brick_studio_tenant_id_v1';

let interceptorInstalled = false;
let originalFetchRef: typeof window.fetch | null = null;
let lastAuthEventAt = 0;

export function getStoredAdminToken(): string {
  if (typeof window === 'undefined') return '';
  try {
    return (
      window.sessionStorage.getItem(ADMIN_TOKEN_SESSION_KEY) ||
      window.localStorage.getItem(ADMIN_TOKEN_PERSIST_KEY) ||
      ''
    ).trim();
  } catch {
    return '';
  }
}

export function setStoredAdminToken(token: string, persistAcrossSessions = false): void {
  if (typeof window === 'undefined') return;
  const clean = token.trim();
  try {
    if (!clean) {
      window.sessionStorage.removeItem(ADMIN_TOKEN_SESSION_KEY);
      window.localStorage.removeItem(ADMIN_TOKEN_PERSIST_KEY);
    } else if (persistAcrossSessions) {
      window.localStorage.setItem(ADMIN_TOKEN_PERSIST_KEY, clean);
      window.sessionStorage.setItem(ADMIN_TOKEN_SESSION_KEY, clean);
    } else {
      window.sessionStorage.setItem(ADMIN_TOKEN_SESSION_KEY, clean);
      window.localStorage.removeItem(ADMIN_TOKEN_PERSIST_KEY);
    }
    window.dispatchEvent(new CustomEvent('brick:auth-token-changed', { detail: { hasToken: Boolean(clean) } }));
  } catch {
    // Ignore storage errors in private browsing mode
  }
}

export function getStoredTenantId(): string {
  if (typeof window === 'undefined') return '';
  try {
    return (window.localStorage.getItem(TENANT_ID_STORAGE_KEY) || '').trim();
  } catch {
    return '';
  }
}

export function setStoredTenantId(tenantId: string): void {
  if (typeof window === 'undefined') return;
  const clean = tenantId.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
  try {
    if (!clean) {
      window.localStorage.removeItem(TENANT_ID_STORAGE_KEY);
    } else {
      window.localStorage.setItem(TENANT_ID_STORAGE_KEY, clean);
    }
    window.dispatchEvent(new CustomEvent('brick:auth-token-changed', { detail: { tenantId: clean } }));
  } catch {
    // Ignore storage errors
  }
}

export function isSameOriginApiUrl(input: RequestInfo | URL): boolean {
  try {
    const raw =
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.href
          : input.url;
    if (!raw) return false;
    if (raw.startsWith('/api/') || raw === '/api') return true;
    if (typeof window !== 'undefined') {
      const parsed = new URL(raw, window.location.origin);
      return parsed.origin === window.location.origin && parsed.pathname.startsWith('/api/');
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * Installs a single idempotent `window.fetch` wrapper that:
 * 1. Injects `Authorization: Bearer <token>` and optional `X-Brick-Tenant` ONLY on same-origin `/api/*` requests.
 * 2. Emits `brick:auth-required` whenever a protected `/api/*` endpoint responds with HTTP 401 so Studio
 *    can seamlessly prompt for `BRICK_ADMIN_TOKEN` in self-hosted / Docker deployments.
 */
export function installStudioAuthFetchInterceptor(): void {
  if (typeof window === 'undefined' || interceptorInstalled) return;
  interceptorInstalled = true;
  originalFetchRef = window.fetch.bind(window);

  window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const baseFetch = originalFetchRef!;
    if (!isSameOriginApiUrl(input)) {
      return await baseFetch(input, init);
    }

    const token = getStoredAdminToken();
    const tenantId = getStoredTenantId();
    let finalInit = init;

    if (token || tenantId) {
      const merged = new Headers(
        init?.headers ?? (input instanceof Request ? input.headers : undefined),
      );
      if (token && !merged.has('Authorization') && !merged.has('X-Brick-Token')) {
        merged.set('Authorization', `Bearer ${token}`);
      }
      if (tenantId && !merged.has('X-Brick-Tenant')) {
        merged.set('X-Brick-Tenant', tenantId);
      }
      finalInit = { ...init, headers: merged };
    }

    const response = await baseFetch(input, finalInit);
    if (response.status === 401) {
      const now = Date.now();
      if (now - lastAuthEventAt > 1200) {
        lastAuthEventAt = now;
        window.dispatchEvent(
          new CustomEvent('brick:auth-required', {
            detail: { url: typeof input === 'string' ? input : input instanceof URL ? input.href : input.url },
          }),
        );
      }
    }
    return response;
  };
}
