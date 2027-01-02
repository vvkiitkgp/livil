import { useCallback, useEffect, useRef, useState } from 'react';

export type Load<T> =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; data: T };

/**
 * Run a load and keep its three states apart, so a page can never mistake a failure for an
 * empty result.
 *
 * Reloads when `key` changes or `retry` is called, and drops an answer that arrives after a
 * newer request. `load` itself may be a new function every render; only `key` matters.
 */
export function useLoad<T>(key: string, load: () => Promise<T>): Load<T> & { retry: () => void } {
  const [attempt, setAttempt] = useState(0);
  const id = `${key}#${attempt}`;
  const [result, setResult] = useState<{ id: string; state: Load<T> } | null>(null);
  const latest = useRef(load);
  latest.current = load;

  useEffect(() => {
    let cancelled = false;
    latest.current().then(
      data => {
        if (!cancelled) setResult({ id, state: { status: 'ready', data } });
      },
      () => {
        if (!cancelled) setResult({ id, state: { status: 'error' } });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [id]);

  const retry = useCallback(() => setAttempt(n => n + 1), []);
  // Compared by id rather than cleared in the effect: clearing would show one frame of the
  // previous range's numbers under the new range's label.
  const state: Load<T> = result?.id === id ? result.state : { status: 'loading' };
  return { ...state, retry };
}
