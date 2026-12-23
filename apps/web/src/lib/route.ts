import { useEffect, useState } from 'react';

export const VIEWS = ['dashboard', 'opportunities', 'pipeline', 'searches', 'outreach', 'me'] as const;
export type View = (typeof VIEWS)[number];
export interface Route { view: View; id: number | null; skill?: string }

export function parseRoute(hash: string): Route {
  const [path = '', query] = hash.replace(/^#\/?/, '').split('?');
  const [view, id] = path.split('/');
  const skill = new URLSearchParams(query).get('skill')?.trim();
  const n = Number(id);
  return { view: VIEWS.find((v) => v === view) ?? 'dashboard', id: id && Number.isInteger(n) && n > 0 ? n : null, ...(skill ? { skill } : {}) };
}
export const href = (view: View, id?: number | null, skill?: string) => `#/${view}${id ? `/${id}` : ''}${skill ? `?skill=${encodeURIComponent(skill)}` : ''}`;
export const go = (view: View, id?: number | null) => {
  window.location.hash = href(view, id);
};
export function useRoute(): Route {
  const [route, setRoute] = useState(() => parseRoute(window.location.hash));
  useEffect(() => {
    const on = () => setRoute(parseRoute(window.location.hash));
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route;
}
