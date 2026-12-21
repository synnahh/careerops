import { useCallback, useEffect, useState } from 'react';
import { api } from './api';

export function useLoad<T>(path: string) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(() => {
    api<T>(path)
      .then((d) => {
        setData(d);
        setError(null);
      })
      .catch((e: Error) => setError(e.message));
  }, [path]);
  useEffect(reload, [reload]);
  return { data, error, reload };
}

export function Err({ msg }: { msg: string | null }) {
  return msg ? <p className="err">{msg}</p> : null;
}
