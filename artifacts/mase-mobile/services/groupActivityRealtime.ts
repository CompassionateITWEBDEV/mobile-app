import { createClient } from '@supabase/supabase-js';
import { config } from '@/config/env';

// Exact EMR broadcast contract. Public nickname-only snapshots; no DB changefeeds,
// presence, patient IDs, mobile bearer credentials, or service-role keys.
export const ACTIVITY_BROADCAST_EVENT = 'snapshot';
export const activityChannelName = (activityId: string) => `group-activity:${activityId}`;
export function subscribeActivityBroadcast(activityId: string, onSnapshot: (value: unknown) => void, onStatus: (value: string) => void): () => void {
  const url = config.activityRealtimeUrl;
  const key = config.activityRealtimeAnonKey;
  if (!url || !key) {
    onStatus('Live broadcast not configured · refreshing every 2 seconds');
    return () => {};
  }
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password) throw Error('Invalid realtime URL.');
    const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
    let disposed = false;
    const channel = client.channel(activityChannelName(activityId));
    channel.on('broadcast', { event: ACTIVITY_BROADCAST_EVENT }, (message) => {
      if (!disposed && message?.payload) onSnapshot(message.payload);
    });
    channel.subscribe((state) => {
      if (!disposed) onStatus(state === 'SUBSCRIBED' ? 'Live updates connected' : 'Live updates reconnecting · polling active');
    });
    return () => { disposed = true; void client.removeChannel(channel); client.realtime.disconnect(); };
  } catch {
    onStatus('Live broadcast unavailable · refreshing every 2 seconds');
    return () => {};
  }
}
