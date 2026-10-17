import { createClient } from '@supabase/supabase-js';
import { config } from '@/config/env';

// Private, patient-authenticated, nickname-only broadcasts. No DB changefeeds,
// presence, client broadcasts, patient identifiers, or service-role keys.
export const ACTIVITY_BROADCAST_EVENT = 'snapshot';
export const activityChannelName = (activityId: string) => `group-activity:${activityId}`;
export function subscribeActivityBroadcast(activityId: string, accessToken: string, onSnapshot: (value: unknown) => void, onStatus: (value: string) => void): () => void {
  const url = config.activityRealtimeUrl;
  const key = config.activityRealtimePublishableKey;
  if (!url || !key) {
    onStatus('Live broadcast not configured · refreshing every 2 seconds');
    return () => {};
  }
  if (!accessToken.trim()) {
    onStatus('Patient sign-in required for private broadcast · polling active');
    return () => {};
  }
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password) throw Error('Invalid realtime URL.');
    const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
    let disposed = false;
    let channel: ReturnType<typeof client.channel> | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    const closeChannel = () => {
      const previous = channel; channel = null;
      const removed = previous ? client.removeChannel(previous).catch(() => {}) : Promise.resolve();
      client.realtime.disconnect();
      return removed;
    };
    const retry = () => {
      if (disposed || retryTimer !== undefined) return;
      // Private authorization may be unavailable until the EMR migration lands.
      // Retry without user intervention; authenticated GET polling never stops.
      retryTimer = setTimeout(() => {
        retryTimer = undefined;
        // Supabase caches channels by topic. Wait for removal before recreating
        // the same private topic, or it may return the old channel mid-unsubscribe.
        void closeChannel().then(() => { if (!disposed) void connect(); });
      }, 30000);
    };
    const connect = async () => {
      try {
        await client.realtime.setAuth(accessToken);
        if (disposed) return;
        const next = client.channel(activityChannelName(activityId), { config: { private: true } });
        channel = next;
        next.on('broadcast', { event: ACTIVITY_BROADCAST_EVENT }, (message) => {
          if (!disposed && channel === next && message?.payload) onSnapshot(message.payload);
        });
        next.subscribe((state) => {
          if (disposed || channel !== next) return;
          if (state === 'SUBSCRIBED') {
            if (retryTimer !== undefined) clearTimeout(retryTimer);
            retryTimer = undefined;
            onStatus('Private live updates connected · polling fallback active');
          } else {
            onStatus('Private broadcast unavailable · refreshing every 2 seconds');
            retry();
          }
        });
      } catch {
        if (!disposed) {
          onStatus('Private broadcast unavailable · refreshing every 2 seconds');
          retry();
        }
      }
    };
    onStatus('Connecting private live updates · polling active');
    void connect();
    return () => {
      disposed = true;
      if (retryTimer !== undefined) clearTimeout(retryTimer);
      void closeChannel();
    };
  } catch {
    onStatus('Live broadcast unavailable · refreshing every 2 seconds');
    return () => {};
  }
}
