import { useCallback, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { subscribeToSession } from '@/services/session';
import { activityError, bindActivitySession, getActivity, isActivityAuthorizationError, isRetryableActivityReadError, joinActivity, loadActivityHome, sendActivityAction } from '@/services/groupActivityApi';
import { applyBroadcast, nickname, parseJoinInput, participantAction } from '@/services/groupActivityContract';
import { subscribeActivityBroadcast } from '@/services/groupActivityRealtime';
import type { SessionBinding } from '@/types/care';
import type { ActivityHome, ParticipantAction, PublicActivitySnapshot } from '@/types/groupActivities';

export function useGroupActivities() {
  const [home, setHome] = useState<ActivityHome | null>(null);
  const [activity, setActivity] = useState<PublicActivitySnapshot | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [badgeError, setBadgeError] = useState<string | null>(null);
  const [realtimeStatus, setRealtimeStatus] = useState('Waiting for an authorized activity');
  const current = useRef<PublicActivitySnapshot | null>(null);
  const selectedId = useRef<string | null>(null);
  const binding = useRef<SessionBinding | null>(null);
  const live = useRef(false);
  const generation = useRef(0);
  const mutating = useRef(false);
  const reading = useRef(false);
  const broadcastStop = useRef<(() => void) | null>(null);
  const valid = (seq: number) => live.current && generation.current === seq;
  const stop = useCallback(() => {
    broadcastStop.current?.(); broadcastStop.current = null;
    setRealtimeStatus('Live broadcast paused · polling active');
  }, []);
  const readFailed = useCallback((err: unknown, seq: number) => {
    if (!valid(seq)) return;
    setError(activityError(err));
    if (isRetryableActivityReadError(err)) {
      setRealtimeStatus('Activity refresh unavailable · retrying every 2 seconds');
    } else {
      stop(); current.current = null; setActivity(null); setHome(null);
      setRealtimeStatus('Access interrupted · refresh to reconnect');
    }
  }, [stop]);
  const commit = useCallback((next: PublicActivitySnapshot) => {
    if (!current.current || current.current.activityId !== next.activityId || next.rev > current.current.rev ||
        (next.rev === current.current.rev && Date.parse(next.updatedAt) >= Date.parse(current.current.updatedAt))) {
      current.current = next; setActivity(next);
      selectedId.current = next.activityId;
    }
  }, []);
  const listen = useCallback((next: PublicActivitySnapshot, owner: SessionBinding) => {
    stop();
    const seq = generation.current;
    broadcastStop.current = subscribeActivityBroadcast(next.activityId, owner.token, (payload) => {
      if (!valid(seq) || !current.current || reading.current || mutating.current) return;
      try { if (applyBroadcast(current.current, payload) === current.current) return; }
      catch { setRealtimeStatus('Unsafe live update ignored · polling active'); return; }
      // Private broadcast is a wake-up signal, not authority to alter scores.
      // Confirm through the authenticated API before rendering the newer state.
      reading.current = true;
      void getActivity(owner, next.activityId).then((confirmed) => {
        if (valid(seq) && current.current?.activityId === next.activityId) commit(confirmed);
      }).catch((err) => readFailed(err, seq)).finally(() => { if (generation.current === seq) reading.current = false; });
    }, (status) => { if (valid(seq)) setRealtimeStatus(status); });
  }, [commit, readFailed, stop]);
  const refresh = useCallback(async () => {
    if (!live.current || mutating.current || reading.current) return;
    const seq = generation.current;
    reading.current = true; setLoading(true);
    try {
      const owner = await bindActivitySession();
      const result = await loadActivityHome(owner);
      const id = selectedId.current;
      const next = id ? await getActivity(owner, id) : null;
      if (!valid(seq)) return;
      binding.current = owner; setHome(result.home); setBadgeError(result.badgeError); setError(null);
      if (next) { commit(next); listen(next, owner); }
    } catch (err) {
      if (valid(seq)) { stop(); current.current = null; setActivity(null); setHome(null); setError(activityError(err)); }
    } finally {
      if (generation.current === seq) { reading.current = false; setLoading(false); }
    }
  }, [commit, listen, stop]);
  const mutate = useCallback(async (run: (owner: SessionBinding) => Promise<PublicActivitySnapshot>): Promise<boolean> => {
    if (!live.current || mutating.current) return false;
    // Invalidate an older read rather than dropping a tap while a poll is running.
    const seq = ++generation.current;
    reading.current = false; setLoading(false); stop();
    mutating.current = true; setBusy(true); setError(null);
    try {
      const owner = await bindActivitySession();
      if (!valid(seq)) return false;
      const next = await run(owner);
      if (!valid(seq)) return false;
      binding.current = owner; commit(next); listen(next, owner);
      return true;
    } catch (err) {
      if (isActivityAuthorizationError(err)) readFailed(err, seq);
      else if (valid(seq)) setError(activityError(err));
      return false;
    } finally {
      mutating.current = false;
      if (live.current) {
        setBusy(false);
        if (!valid(seq)) void refresh();
      }
    }
  }, [commit, listen, readFailed, refresh, stop]);
  const join = useCallback(async (input: string, name: string) => {
    try { nickname(name); parseJoinInput(input); }
    catch (err) { if (live.current) setError(err instanceof Error ? err.message : 'Check the code and nickname.'); return false; }
    return mutate((owner) => joinActivity(owner, input, name));
  }, [mutate]);
  const resume = useCallback(async (id: string) => { await mutate((owner) => getActivity(owner, id)); }, [mutate]);
  const send = useCallback(async (action: ParticipantAction) => {
    const selected = current.current;
    if (!selected) return;
    try { participantAction(action, selected); }
    catch (err) { if (live.current) setError(err instanceof Error ? err.message : 'Check your move.'); return; }
    await mutate((owner) => sendActivityAction(owner, selected, action));
  }, [mutate]);
  const leave = useCallback(() => {
    if (mutating.current) return;
    generation.current++; reading.current = false; setLoading(false); stop(); current.current = null; selectedId.current = null;
    setActivity(null); setError(null); setRealtimeStatus('Waiting for an authorized activity');
    void refresh();
  }, [refresh, stop]);

  useFocusEffect(useCallback(() => {
    const clear = () => {
      generation.current++; reading.current = false; stop(); binding.current = null; current.current = null;
      setHome(null); setActivity(null); setError(null); setBadgeError(null); setLoading(false);
      setBusy(mutating.current); setRealtimeStatus('Waiting for an authorized activity');
    };
    live.current = AppState.currentState !== 'background';
    clear(); void refresh();
    const poll = setInterval(() => {
      const selected = current.current, owner = binding.current, seq = generation.current;
      if (!live.current || !selected || !owner || reading.current || mutating.current) return;
      reading.current = true;
      void getActivity(owner, selected.activityId).then((next) => {
        if (valid(seq) && current.current?.activityId === next.activityId) {
          commit(next); setError(null);
          if (!broadcastStop.current) listen(next, owner);
        }
      }).catch((err) => readFailed(err, seq)).finally(() => { if (generation.current === seq) reading.current = false; });
    }, 2000);
    const session = subscribeToSession((signedIn) => {
      const previous = binding.current, previousId = selectedId.current;
      live.current = signedIn && AppState.currentState === 'active';
      selectedId.current = null; clear();
      if (!live.current) return;
      const seq = generation.current;
      void bindActivitySession().then((owner) => {
        if (!valid(seq)) return;
        if (previous?.actorId === owner.actorId && previous.organizationId === owner.organizationId) selectedId.current = previousId;
        void refresh();
      }).catch(() => { if (valid(seq)) void refresh(); });
    });
    const state = AppState.addEventListener('change', (next) => {
      if (next === 'background') { live.current = false; clear(); }
      else if (next === 'active' && !live.current) { live.current = true; clear(); void refresh(); }
    });
    return () => { live.current = false; selectedId.current = null; clear(); clearInterval(poll); session(); state.remove(); };
  }, [commit, listen, readFailed, refresh, stop]));
  return { home, activity, loading, busy, error, badgeError, realtimeStatus, refresh, join, resume, send, leave };
}
