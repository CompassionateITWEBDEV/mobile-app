import { useCallback, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { subscribeToSession } from '@/services/session';
import type { Feed } from '@/types/operations';

export function useOperationalFeed<T>(load: () => Promise<Feed<T>>, enabled = true) {
  const [feed, setFeed] = useState<Feed<T> | null>(null);
  const [loading, setLoading] = useState(false);
  const [mutationError, setMutationError] = useState<string | null>(null);
  const request = useRef(0);
  const active = useRef(false);
  const mutationBusy = useRef(false);
  const refresh = useCallback(async () => {
    if (!enabled || !active.current || mutationBusy.current) return;
    const sequence = ++request.current;
    setLoading(true);
    const next = await load();
    if (!active.current || sequence !== request.current) return;
    setFeed(next);
    setLoading(false);
  }, [load, enabled]);
  const mutate = useCallback(async (action: () => Promise<Feed<unknown>>) => {
    if (!enabled || !active.current || loading || mutationBusy.current) return;
    const sequence = ++request.current;
    mutationBusy.current = true;
    setLoading(true);
    setMutationError(null);
    const result = await action();
    if (!active.current || sequence !== request.current) return;
    mutationBusy.current = false;
    if (result.status !== 'available') {
      setMutationError(result.message);
      setLoading(false);
    } else {
      await refresh();
    }
  }, [enabled, loading, refresh]);
  useFocusEffect(useCallback(() => {
    active.current = true;
    mutationBusy.current = false;
    setFeed(null);
    setMutationError(null);
    const unsubscribe = subscribeToSession((hasSession) => {
      if (hasSession) return; // Token rotation keeps the same actor's feed.
      // Logout invalidates results before they can restore prior-user data.
      request.current += 1;
      setFeed(null);
      setLoading(false);
      setMutationError(null);
      active.current = false;
      mutationBusy.current = false;
    });
    void refresh();
    const interval = setInterval(() => { void refresh(); }, 60000);
    return () => {
      active.current = false;
      mutationBusy.current = false;
      request.current += 1;
      clearInterval(interval);
      unsubscribe();
    };
  }, [refresh]));
  return { feed, loading, refresh, mutate, mutationError };
}
