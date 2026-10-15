import { useCallback, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { subscribeToSession } from '@/services/session';
import { loadTimeClock, recordClockEvent } from '@/services/timeClockApi';
import { captureClockLocation } from '@/services/timeClockLocation';
import type { Feed } from '@/types/operations';
import type { ClockEventType, ClockOutcome, ClockSnapshot } from '@/types/timeClock';

export function useTimeClock() {
  const [feed, setFeed] = useState<Feed<ClockSnapshot> | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState<ClockEventType | null>(null);
  const [outcome, setOutcome] = useState<ClockOutcome | null>(null);
  const snapshot = useRef<ClockSnapshot | null>(null);
  const active = useRef(false);
  const foreground = useRef(true);
  const locked = useRef(false);
  const inFlight = useRef<number | null>(null);
  const sequence = useRef(0);
  const [allowedOverride, setAllowedOverride] = useState<ClockEventType[] | null>(null);
  const refresh = useCallback(async (preserveAllowed = false) => {
    if (!active.current || !foreground.current || locked.current) return;
    const seq = ++sequence.current;
    setLoading(true);
    const next = await loadTimeClock();
    if (!active.current || !foreground.current || seq !== sequence.current) return;
    snapshot.current = next.status === 'available' ? next.data : null;
    if (next.status === 'available' && !preserveAllowed) {
      setAllowedOverride(null);
      setOutcome((current) => current?.kind === 'conflict' ? null : current);
    }
    setFeed(next); setLoading(false);
  }, []);
  const punch = useCallback(async (event: ClockEventType) => {
    const current = snapshot.current;
    if (!active.current || !foreground.current || locked.current || !current) return;
    const seq = ++sequence.current;
    locked.current = true; inFlight.current = seq; setBusy(event); setOutcome(null);
    try {
      const location = await captureClockLocation();
      if (!active.current || !foreground.current || seq !== sequence.current) return;
      const result = await recordClockEvent(current.binding, event, location);
      if (!active.current || !foreground.current || seq !== sequence.current) return;
      setOutcome(result);
      if (result.kind !== 'error') setAllowedOverride(result.allowed);
      inFlight.current = null; locked.current = false; setBusy(null);
      await refresh(result.kind === 'conflict'); // Keep the 409 list; never replay a POST.
    } finally {
      if (inFlight.current === seq) {
        inFlight.current = null; locked.current = false; setBusy(null);
        if (seq !== sequence.current && active.current && foreground.current) void refresh();
      }
    }
  }, [refresh]);
  useFocusEffect(useCallback(() => {
    active.current = true; foreground.current = AppState.currentState !== 'background';
    const clear = () => {
      sequence.current++; snapshot.current = null;
      if (inFlight.current === null) { locked.current = false; setBusy(null); }
      setFeed(null); setOutcome(null); setAllowedOverride(null); setLoading(false);
    };
    clear(); void refresh();
    const unsubscribe = subscribeToSession((signedIn) => { if (!signedIn) { active.current = false; clear(); } });
    const state = AppState.addEventListener('change', (value) => {
      if (value === 'background') { foreground.current = false; clear(); }
      else if (value === 'active') { foreground.current = true; void refresh(); }
    });
    const interval = setInterval(() => { void refresh(); }, 60000);
    return () => { active.current = false; clear(); unsubscribe(); state.remove(); clearInterval(interval); };
  }, [refresh]));
  return { feed, loading, busy, outcome, refresh, punch,
    allowed: allowedOverride ?? (feed?.status === 'available' ? feed.data.status.allowed_event_types : []) };
}
