import { QueryClient, QueryClientProvider, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, type PropsWithChildren } from 'react';
import { ApiFailure, newKey } from './api';
import { useSession } from './session';

const client = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      // Being offline is worth another try; being refused is not.
      retry: (n, e) => n < 2 && e instanceof ApiFailure && (e.status === 0 || e.status >= 500),
    },
  },
});

/** Clears what was read when the person changes, so a shared phone never shows the last user's data. */
function ForgetOnUserChange() {
  const { profile } = useSession();
  const id = profile?.user.id ?? null;
  const last = useRef(id);
  useEffect(() => {
    if (last.current !== id) client.clear();
    last.current = id;
  }, [id]);
  return null;
}

export const DataProvider = ({ children }: PropsWithChildren) => (
  <QueryClientProvider client={client}><ForgetOnUserChange />{children}</QueryClientProvider>
);

/** Read a path. `every` polls, for the screens where something may be happening right now. */
export function useGet<T>(path: string | null, o: { every?: number } = {}) {
  const { api } = useSession();
  return useQuery<T>({
    queryKey: [path], queryFn: () => api<T>(path!), enabled: Boolean(path), refetchInterval: o.every ?? false,
  });
}

/**
 * Write, then refresh whatever is on screen. A retry of the same content reuses its
 * idempotency key, so a send that timed out but landed is not sent twice.
 */
export function useSend<R = unknown>() {
  const { api } = useSession();
  const qc = useQueryClient();
  const last = useRef<{ sig: string; key: string } | null>(null);
  return useMutation<R, Error, { path: string; method?: string; body?: unknown }>({
    mutationFn: async ({ path, method = 'POST', body }) => {
      const sig = `${method} ${path} ${JSON.stringify(body ?? null)}`;
      if (last.current?.sig !== sig) last.current = { sig, key: newKey() };
      const out = await api<R>(path, { method, body: body ?? {}, headers: { 'idempotency-key': last.current!.key } });
      last.current = null;
      return out;
    },
    onSuccess: () => qc.invalidateQueries(),
  });
}
