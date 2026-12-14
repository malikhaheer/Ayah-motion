/**
 * Resolves API endpoints for both web/Express hosting and standalone Capacitor
 * Android APK builds (which can set VITE_API_BASE_URL to the deployed server).
 */
export function getApiBaseUrl(): string {
  const configured =
    typeof import.meta !== 'undefined' &&
    import.meta.env &&
    typeof import.meta.env.VITE_API_BASE_URL === 'string'
      ? import.meta.env.VITE_API_BASE_URL.trim()
      : '';
  return configured.replace(/\/+$/, '');
}

export function apiUrl(path: string): string {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  const base = getApiBaseUrl();
  return base ? `${base}${normalized}` : normalized;
}
