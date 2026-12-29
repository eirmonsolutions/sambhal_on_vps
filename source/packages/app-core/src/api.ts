import Constants from 'expo-constants';
import { Platform } from 'react-native';

export const HELPLINE = '+916239007595';

/** EXPO_PUBLIC_API_URL when set; otherwise the machine running the Expo dev server. */
export const API_URL = (() => {
  const set = process.env.EXPO_PUBLIC_API_URL;
  if (set) return set.replace(/\/$/, '');
  const host = Platform.OS === 'web' ? 'localhost' : Constants.expoConfig?.hostUri?.split(':')[0] ?? 'localhost';
  return `http://${host}:4000`;
})();

export class ApiFailure extends Error {
  constructor(
    readonly status: number, readonly code: string, message: string,
    readonly fields: { path: string; message: string }[] = [],
  ) {
    super(message);
    this.name = 'ApiFailure';
  }
}

export type SendOptions = { method?: string; body?: unknown; token?: string | null; headers?: Record<string, string> };

/** One HTTP call. Refreshing and retrying live in the session, which owns the tokens. */
export async function call<T>(path: string, o: SendOptions = {}): Promise<T> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), 15_000);
  let res: Response;
  try {
    res = await fetch(API_URL + path, {
      method: o.method ?? 'GET',
      signal: abort.signal,
      headers: {
        ...(o.body !== undefined ? { 'content-type': 'application/json' } : {}),
        ...(o.token ? { authorization: `Bearer ${o.token}` } : {}),
        ...o.headers,
      },
      body: o.body !== undefined ? JSON.stringify(o.body) : undefined,
    });
  } catch {
    throw new ApiFailure(0, 'offline', 'We cannot reach Sambhal. Check your connection and try again.');
  } finally {
    clearTimeout(timer);
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new ApiFailure(res.status, data?.error?.code ?? 'internal', data?.error?.message ?? 'Something went wrong. Try again.', data?.error?.fields);
  }
  return data as T;
}

/** Not a secret: it only has to be unique per attempt. */
export const newKey = () =>
  `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`;
