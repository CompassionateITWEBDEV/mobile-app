import { Feather } from '@expo/vector-icons';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useColors } from '@/hooks/useColors';
import type { IconName } from '@/components/mase-ui';
import type { Feed } from '@/types/operations';

export function FeedSection<T>({
  title,
  icon,
  feed,
  loading,
  onRefresh,
  emptyTitle,
  emptyBody,
  children,
}: {
  title: string;
  icon: IconName;
  feed: Feed<T[]> | null;
  loading: boolean;
  onRefresh: () => void;
  emptyTitle: string;
  emptyBody: string;
  children: (items: T[]) => React.ReactNode;
}) {
  const colors = useColors();
  const count = feed?.status === 'available' ? feed.data.length : null;
  return (
    <View style={styles.section}>
      <View style={styles.head}>
        <View style={[styles.headIcon, { backgroundColor: colors.accent }]}>
          <Feather name={icon} size={16} color={colors.primary} />
        </View>
        <Text style={[styles.headTitle, { color: colors.foreground }]}>{title}</Text>
        {count !== null ? <Text style={[styles.count, { color: colors.mutedForeground }]}>{count}</Text> : null}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Refresh ${title}`}
          testID={`refresh-${title.toLowerCase().replace(/\s+/g, '-')}`}
          disabled={loading}
          onPress={onRefresh}
          style={({ pressed }) => [styles.refresh, { borderColor: colors.border, opacity: loading ? 0.45 : pressed ? 0.7 : 1 }]}
        >
          <Feather name="refresh-cw" size={15} color={colors.foreground} />
        </Pressable>
      </View>
      {feed === null ? (
        <View style={styles.skeletons}>
          {[0, 1].map((i) => <View key={i} style={[styles.skeleton, { backgroundColor: colors.muted }]} />)}
        </View>
      ) : feed.status === 'available' ? (
        feed.data.length === 0 ? (
          <StateBox icon="inbox" title={emptyTitle} body={emptyBody} />
        ) : (
          <View style={styles.list}>{children(feed.data)}</View>
        )
      ) : feed.status === 'not-available' ? (
        <StateBox icon="slash" title={title === 'Devices' ? 'Not connected' : 'Not available yet'} body={feed.message} />
      ) : (
        <StateBox icon="alert-triangle" title="Could not load" body={feed.message} tone="danger" onRetry={onRefresh} />
      )}
    </View>
  );
}

export function StateBox({ icon, title, body, tone = 'neutral', onRetry }: { icon: IconName; title: string; body: string; tone?: 'neutral' | 'danger'; onRetry?: () => void }) {
  const colors = useColors();
  const color = tone === 'danger' ? colors.destructive : colors.mutedForeground;
  return (
    <View style={[styles.state, { borderColor: colors.border, backgroundColor: colors.card }]}>
      <Feather name={icon} size={20} color={color} />
      <View style={styles.stateCopy}>
        <Text style={[styles.stateTitle, { color: colors.foreground }]}>{title}</Text>
        <Text style={[styles.stateBody, { color: colors.mutedForeground }]}>{body}</Text>
        {onRetry ? <Text onPress={onRetry} style={[styles.retry, { color: colors.primary }]}>Try again</Text> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 11 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  headIcon: { width: 32, height: 32, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  headTitle: { fontSize: 16, fontFamily: 'Inter_700Bold' },
  count: { flex: 1, fontSize: 13, fontFamily: 'Inter_600SemiBold' },
  refresh: { marginLeft: 'auto', width: 36, height: 36, borderRadius: 12, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  skeletons: { gap: 9 },
  skeleton: { height: 64, borderRadius: 18, opacity: 0.7 },
  list: { gap: 10 },
  state: { flexDirection: 'row', gap: 12, padding: 15, borderRadius: 18, borderWidth: 1, borderStyle: 'dashed' },
  stateCopy: { flex: 1, gap: 4 },
  stateTitle: { fontSize: 14, fontFamily: 'Inter_700Bold' },
  stateBody: { fontSize: 13, lineHeight: 19, fontFamily: 'Inter_400Regular' },
  retry: { fontSize: 13, fontFamily: 'Inter_700Bold', paddingTop: 4 },
});
