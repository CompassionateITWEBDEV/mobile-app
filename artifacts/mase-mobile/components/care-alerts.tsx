import { Feather } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { StateBox } from '@/components/feed-state';
import { StatusPill } from '@/components/mase-ui';
import { useColors } from '@/hooks/useColors';
import { useOperationalFeed } from '@/hooks/useOperationalFeed';
import { loadCareAlerts } from '@/services/careApi';
import { onCareAlertsChanged } from '@/services/carePush';
import { subscribeToSession } from '@/services/session';
import type { CareAlert } from '@/types/care';

export const CATEGORY_LABEL: Record<CareAlert['category'], string> = {
  chart_precaution: 'Chart precaution', callback_policy: 'Callback policy', take_home_incident: 'Take-home incident',
};
export const priorityTone = (p: CareAlert['priority']) => (p === 'urgent' ? 'danger' : p === 'high' ? 'warning' : 'neutral') as 'danger' | 'warning' | 'neutral';
export const formatWhen = (iso: string | null) => iso ? new Date(iso).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : 'Time unavailable';

export function CareAlertsSection() {
  const colors = useColors();
  const router = useRouter();
  const [cursors, setCursors] = useState<string[]>([]);
  const cursor = cursors[cursors.length - 1];
  const load = useCallback(() => loadCareAlerts(cursor), [cursor]);
  const { feed, loading, refresh } = useOperationalFeed(load);
  useEffect(() => onCareAlertsChanged(() => { void refresh(); }), [refresh]);
  useEffect(() => subscribeToSession((signedIn) => { if (!signedIn) setCursors([]); }), []);

  return (
    <View style={styles.section}>
      <View style={styles.head}>
        <View style={[styles.headIcon, { backgroundColor: colors.accent }]}><Feather name="heart" size={16} color={colors.primary} /></View>
        <Text style={[styles.headTitle, { color: colors.foreground }]}>Care alerts</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Refresh care alerts" testID="refresh-care-alerts" disabled={loading} onPress={() => void refresh()}
          style={({ pressed }) => [styles.refresh, { borderColor: colors.border, opacity: loading ? 0.45 : pressed ? 0.7 : 1 }]}>
          <Feather name="refresh-cw" size={15} color={colors.foreground} />
        </Pressable>
      </View>
      {feed === null ? (
        <View style={styles.list}>{[0, 1].map((i) => <View key={i} style={[styles.skeleton, { backgroundColor: colors.muted }]} />)}</View>
      ) : feed.status === 'not-available' ? (
        <StateBox icon="slash" title="Care alerts not available yet" body={feed.message} />
      ) : feed.status === 'error' ? (
        <StateBox icon="alert-triangle" tone="danger" title="Could not load care alerts" body={feed.message} onRetry={() => void refresh()} />
      ) : feed.data.alerts.length === 0 ? (
        <StateBox icon="inbox" title="No care alerts" body={cursors.length ? 'No more alerts on this page.' : 'Nothing from your care team right now.'} />
      ) : (
        <View style={styles.list}>
          {feed.data.alerts.map((a) => (
            <Pressable key={a.id} testID={`care-alert-${a.id}`} accessibilityRole="button" accessibilityLabel={a.title}
              onPress={() => router.push({ pathname: '/care-alert', params: { id: a.id } })}
              style={({ pressed }) => [styles.row, { backgroundColor: colors.card, borderColor: colors.border, opacity: pressed ? 0.75 : 1 }]}>
              {!a.read ? <View style={[styles.dot, { backgroundColor: colors.primary }]} /> : null}
              <View style={styles.rowCopy}>
                <View style={styles.meta}>
                  <Text style={[styles.cat, { color: colors.mutedForeground }]}>{CATEGORY_LABEL[a.category]}</Text>
                  {a.priority !== 'normal' ? <StatusPill label={a.priority.toUpperCase()} tone={priorityTone(a.priority)} /> : null}
                </View>
                <Text numberOfLines={2} style={[styles.title, { color: colors.foreground, fontFamily: a.read ? 'Inter_500Medium' : 'Inter_700Bold' }]}>{a.title}</Text>
                <Text style={[styles.cat, { color: colors.mutedForeground }]}>{formatWhen(a.createdAt)}{a.acknowledged ? ' · Acknowledged' : ''}</Text>
              </View>
              <Feather name="chevron-right" size={18} color={colors.mutedForeground} />
            </Pressable>
          ))}
        </View>
      )}
      {cursors.length > 0 || (feed?.status === 'available' && feed.data.nextCursor) ? (
        <View style={styles.pager}>
          <Text onPress={loading || !cursors.length ? undefined : () => setCursors((c) => c.slice(0, -1))} style={[styles.pageLink, { color: cursors.length ? colors.primary : colors.mutedForeground }]}>Newer</Text>
          {cursors.length > 1 ? <Text onPress={loading ? undefined : () => setCursors([])} style={[styles.pageLink, { color: colors.primary }]}>Latest</Text> : null}
          {feed?.status === 'available' && feed.data.nextCursor ? (
            <Text onPress={loading ? undefined : () => { const n = feed.data.nextCursor; if (n) setCursors((c) => [...c, n]); }} style={[styles.pageLink, { color: colors.primary }]}>Older</Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 11 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  headIcon: { width: 32, height: 32, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  headTitle: { flex: 1, fontSize: 16, fontFamily: 'Inter_700Bold' },
  refresh: { width: 36, height: 36, borderRadius: 12, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  list: { gap: 10 },
  skeleton: { height: 72, borderRadius: 18, opacity: 0.7 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14, borderRadius: 18, borderWidth: 1 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  rowCopy: { flex: 1, gap: 4 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cat: { fontSize: 12, fontFamily: 'Inter_500Medium' },
  title: { fontSize: 15, lineHeight: 20 },
  pager: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 4 },
  pageLink: { fontSize: 13, fontFamily: 'Inter_700Bold', padding: 6 },
});
