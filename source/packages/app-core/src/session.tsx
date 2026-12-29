import type { Role } from '@sambhal/types';
import * as SecureStore from 'expo-secure-store';
import {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type PropsWithChildren,
} from 'react';
import { Platform } from 'react-native';
import { ApiFailure, call, newKey, type SendOptions } from './api';

export type Circle = { id: string; role: Role; elder_name: string; city: string; timezone: string };
export type User = { id: string; full_name: string; locale: string; timezone: string; is_staff: boolean; is_admin?: boolean };
type Tokens = { access_token: string; refresh_token: string; user: User; circles: Circle[] };
type Profile = { user: User; circles: Circle[] };

const store = {
  get: (k: string) => (Platform.OS === 'web' ? Promise.resolve(localStorage.getItem(k)) : SecureStore.getItemAsync(k)),
  set: async (k: string, v: string) => (Platform.OS === 'web' ? localStorage.setItem(k, v) : SecureStore.setItemAsync(k, v)),
  del: async (k: string) => (Platform.OS === 'web' ? localStorage.removeItem(k) : SecureStore.deleteItemAsync(k)),
};

type Session = {
  ready: boolean;
  profile: Profile | null;
  circle: Circle | null;
  chooseCircle: (id: string) => void;
  requestCode: (phone: string) => Promise<{ status?: string; dev_code?: string }>;
  verify: (phone: string, code: string) => Promise<void>;
  signOut: () => Promise<void>;
  /** An authenticated call: refreshes an expired token once, then retries once. */
  api: <T>(path: string, o?: Omit<SendOptions, 'token'>) => Promise<T>;
};

const Ctx = createContext<Session | null>(null);
export const useSession = () => {
  const v = useContext(Ctx);
  if (!v) throw new Error('useSession needs a SessionProvider above it');
  return v;
};

/** `app` keeps the apps' sign-ins apart when both run in one browser. */
export function SessionProvider({ app, children }: PropsWithChildren<{ app: 'family' | 'staff' | 'admin' }>) {
  const key = useCallback((name: string) => `sambhal.${app}.${name}`, [app]);
  const [ready, setReady] = useState(false);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [circleId, setCircleId] = useState<string | null>(null);
  const access = useRef<string | null>(null);
  const refreshToken = useRef<string | null>(null);
  const refreshing = useRef<Promise<void> | null>(null);

  const deviceHeaders = useCallback(async () => {
    let id = await store.get(key('device'));
    if (!id) await store.set(key('device'), (id = newKey()));
    return { 'x-device-id': id, 'x-device-platform': Platform.OS };
  }, [key]);

  const keep = useCallback(async (t: Tokens) => {
    access.current = t.access_token;
    refreshToken.current = t.refresh_token;
    // Persist before anything renders: the previous refresh token is already burned.
    await store.set(key('refresh'), t.refresh_token);
    const next = { user: t.user, circles: t.circles };
    await store.set(key('profile'), JSON.stringify(next)).catch(() => undefined);
    setProfile(next);
  }, [key]);

  const clear = useCallback(async () => {
    access.current = refreshToken.current = null;
    await Promise.all([store.del(key('refresh')), store.del(key('profile'))]);
    setProfile(null);
    setCircleId(null);
  }, [key]);

  // Refresh tokens are single-use, so concurrent callers must share one refresh.
  const refresh = useCallback(() => {
    refreshing.current ??= (async () => {
      try {
        if (!refreshToken.current) throw new ApiFailure(401, 'unauthenticated', 'Please sign in again.');
        await keep(await call<Tokens>('/auth/refresh', {
          method: 'POST', body: { refresh_token: refreshToken.current }, headers: await deviceHeaders(),
        }));
      } catch (e) {
        if (e instanceof ApiFailure && e.status === 401) await clear();
        throw e;
      } finally {
        refreshing.current = null;
      }
    })();
    return refreshing.current;
  }, [clear, deviceHeaders, keep]);

  useEffect(() => {
    (async () => {
      const [token, saved] = await Promise.all([store.get(key('refresh')), store.get(key('profile'))]);
      refreshToken.current = token;
      // Offline at launch still opens the app; the first call that succeeds refreshes it.
      if (token && saved) setProfile(JSON.parse(saved) as Profile);
      if (token) await refresh().catch(() => undefined);
    })().catch(() => undefined).finally(() => setReady(true));
  }, [key, refresh]);

  const api = useCallback(async <T,>(path: string, o: Omit<SendOptions, 'token'> = {}): Promise<T> => {
    if (!access.current) await refresh();
    try {
      return await call<T>(path, { ...o, token: access.current });
    } catch (e) {
      if (!(e instanceof ApiFailure) || e.code !== 'token_expired') throw e;
      await refresh();
      return call<T>(path, { ...o, token: access.current });
    }
  }, [refresh]);

  const value = useMemo<Session>(() => ({
    ready,
    profile,
    circle: profile?.circles.find((c) => c.id === circleId) ?? profile?.circles[0] ?? null,
    chooseCircle: setCircleId,
    requestCode: (phone) => call('/auth/request-code', { method: 'POST', body: { phone_e164: phone } }),
    verify: async (phone, code) => {
      const h = await deviceHeaders();
      await keep(await call<Tokens>('/auth/verify', {
        method: 'POST',
        body: { phone_e164: phone, code, device: { id: h['x-device-id'], platform: h['x-device-platform'] } },
      }));
    },
    signOut: async () => {
      await api('/auth/logout', {
        method: 'POST', body: { refresh_token: refreshToken.current }, headers: await deviceHeaders(),
      }).catch(() => undefined);
      await clear();
    },
    api,
  }), [ready, profile, circleId, api, clear, deviceHeaders, keep]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
