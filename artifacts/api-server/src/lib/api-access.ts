/**
 * Who may call /api. Browsers label every request with Sec-Fetch-Site; only requests made by
 * pages on this same origin (the deployed site, or the local dev server, which proxies /api) pass.
 * That refuses URLs typed or pasted into the address bar ("none") and calls from other sites.
 * Clients that send no Sec-Fetch-Site (older browsers, server tools) must send a same-host Origin
 * or Referer instead. These headers can be forged outside a browser, so this is not a substitute
 * for the session and role checks on each route.
 */
export type ApiAccessRequest = {
  path: string;
  fetchSite?: string;
  origin?: string;
  referer?: string;
  host?: string;
  forwardedHost?: string;
  /** The Adhyayaan mobile app: sends X-Client: mobile and no browser headers. */
  nativeApp?: boolean;
};

// Google redirects the browser back to the callback from accounts.google.com, so it is never same-origin;
// the signed OAuth state cookie protects it instead.
// The phone app opens Google sign-in in the system browser, and browsers label that visit differently ("none",
// or "cross-site" with the app as referrer). The start route only sets the sealed OAuth state cookie and sends the
// person to Google's consent screen for their own account, so it is open like the callback.
const OPEN_PATHS = new Set(["/api/healthz", "/api/auth/google/start", "/api/auth/google/callback"]);

function hostOf(url: string | undefined): string | null {
  if (!url) return null;
  try { return new URL(url).host; } catch { return null; }
}

export function apiRequestAllowed(req: ApiAccessRequest): boolean {
  const path = req.path.replace(/\/$/, "");
  if (OPEN_PATHS.has(path)) return true;
  if (req.fetchSite) return req.fetchSite === "same-origin";
  // Browsers cannot send X-Client cross-site without a CORS preflight, which this API never grants.
  if (req.nativeApp) return true;
  const from = hostOf(req.origin) ?? hostOf(req.referer);
  return from !== null && (from === req.host || from === req.forwardedHost);
}
