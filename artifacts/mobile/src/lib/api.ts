import * as SecureStore from 'expo-secure-store';
import { setAuthTokenGetter, setBaseUrl } from '@workspace/api-client-react';

// The site's origin; the generated client adds /api itself. Set EXPO_PUBLIC_API_URL to use another server.
export const ORIGIN = (process.env.EXPO_PUBLIC_API_URL ?? 'https://app.adhyayaan.com').replace(/\/+$/, '');
const KEY = 'adhyayaan_session';

let token: string | null = null;

/** Keeps the session token in memory for requests and in the keychain across launches. */
export async function saveToken(next: string | null) {
  token = next;
  if (next) await SecureStore.setItemAsync(KEY, next);
  else await SecureStore.deleteItemAsync(KEY);
}

export async function restoreToken(): Promise<boolean> {
  token = await SecureStore.getItemAsync(KEY);
  return token !== null;
}

setBaseUrl(ORIGIN);
setAuthTokenGetter(() => token);

// Every request to our server says it comes from the app (the API's edge policy admits only the
// website and the app), and any route that starts or rotates a session returns the new token in
// X-Session-Token. Wrapping fetch covers the generated client and plain calls alike.
const baseFetch = globalThis.fetch.bind(globalThis);
globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  if (!url.startsWith(ORIGIN)) return baseFetch(input, init);
  const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
  headers.set('X-Client', 'mobile');
  if (token && !headers.has('Authorization')) headers.set('Authorization', `Bearer ${token}`);
  const res = await baseFetch(input, { ...init, headers });
  const issued = res.headers.get('x-session-token');
  if (issued && issued !== token) await saveToken(issued);
  return res;
};

/** An absolute URL for a server path such as /api/files/… (images, downloads). */
export const apiUrl = (path: string) => (path.startsWith('http') ? path : `${ORIGIN}${path}`);

/** Headers for components that fetch on their own (Image sources, downloads). */
export const authHeaders = (): Record<string, string> => ({ 'X-Client': 'mobile', ...(token ? { Authorization: `Bearer ${token}` } : {}) });
