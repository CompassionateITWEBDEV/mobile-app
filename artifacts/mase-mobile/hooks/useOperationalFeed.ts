import { useCallback, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { subscribeToSession } from '@/services/session';
import type { Feed } from '@/types/operations';

export function useOperationalFeed<T>(load: () => Promise<Feed<T>>, enabled = true) {
  const [feed, setFeed] = useState<Feed<T> | null>(null);
  const [loading, setLoading] = useState(false);
  const request = useRef(0);
  const active = useRef(false);
  const refresh = useCallback(async () => {
    if (!enabled || !active.current) return;
    const sequence = ++request.current;
    setLoading(true);
    const next = await load();
    if (!active.current || sequence !== request.current) return;
    setFeed(next);
    setLoading(false);
  }, [load, enabled]);
  useFocusEffect(useCallback(() => {
    active.current = true;
    setFeed(null);
    const unsubscribe = subscribeToSession((hasSession) => {
      if (hasSession) return; // Token rotation keeps the same actor's feed.
      // Logout invalidates results before they can restore prior-user data.
      request.current += 1;
      setFeed(null);
      setLoading(false);
      active.current = false;
    });
    void refresh();
    const interval = setInterval(() => { void refresh(); }, 60000);
    return () => {
      active.current = false;
      request.current += 1;
      clearInterval(interval);
      unsubscribe();
    };
  }, [refresh]));
  return { feed, loading, refresh };
}
