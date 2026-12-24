import { useCallback, useEffect, useRef, useState } from 'react';

// The built app is served by the API itself, so it needs no address.
export const API_URL = import.meta.env.VITE_API_URL ?? (import.meta.env.DEV ? 'http://localhost:3000' : '');

export async function get<T>(path: string): Promise<T> {
  return request<T>(path);
}

// Every write tells mounted views to refetch, so no screen can show stale data.
export async function send<T = unknown>(method: 'POST' | 'PUT' | 'PATCH' | 'DELETE', path: string, body?: unknown): Promise<T> {
  const out = await request<T>(path, { method, body });
  listeners.forEach((fn) => fn());
  return out;
}

export async function request<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method: init.method ?? 'GET',
      headers: init.body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
  } catch {
    throw new Error("Can't reach the CareerOps API. Close CareerOps and open it again.");
  }
  if (res.status === 204) return undefined as T;
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new Error(data.error ?? `Request failed (${res.status})`);
  return data as T;
}

const listeners = new Set<() => void>();
// Days pass while a tab sits open. Refresh when the user comes back to it.
const STALE_MS = 60_000;
let hiddenAt = 0;
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) hiddenAt = Date.now();
    else if (hiddenAt && Date.now() - hiddenAt > STALE_MS) listeners.forEach((l) => l());
  });
}

export function useLoad<T>(path: string | null) {
  const [state, setState] = useState<{ path: string | null; data: T | null; error: string | null }>({ path, data: null, error: null });
  const latest = useRef(0);
  const reload = useCallback(() => {
    if (path === null) return;
    const ticket = ++latest.current;
    get<T>(path)
      .then((data) => ticket === latest.current && setState({ path, data, error: null }))
      .catch((e: Error) => ticket === latest.current && setState((s) => ({ path, data: s.path === path ? s.data : null, error: e.message })));
  }, [path]);
  useEffect(() => {
    reload();
    listeners.add(reload);
    return () => {
      listeners.delete(reload);
    };
  }, [reload]);
  const current = state.path === path;
  return { data: current ? state.data : null, error: current ? state.error : null, reload };
}
