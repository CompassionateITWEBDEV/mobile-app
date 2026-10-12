import { Feather } from '@expo/vector-icons';
import React from 'react';
import { StyleSheet, Text, View, Pressable } from 'react-native';
import { FeedSection } from '@/components/feed-state';
import { NoticeCard, ScreenHeader, ScreenShell, StatusPill } from '@/components/mase-ui';
import { config } from '@/config/env';
import { useColors } from '@/hooks/useColors';
import { useOperationalFeed } from '@/hooks/useOperationalFeed';
import { loadAlerts } from '@/services/operationalApi';
import { useApp } from '@/store/AppContext';
import type { AppNotification } from '@/types/mase';

const alertIcons = { appointment: 'calendar', message: 'message-circle', 'take-home': 'package', 'field-visit': 'map-pin', device: 'radio', intake: 'file-text' } as const;

function AlertRow({ notification, onPress }: { notification: AppNotification; onPress?: () => void }) {
  const colors = useColors();
  return (
    <Pressable
      disabled={!onPress}
      onPress={onPress}
      style={({ pressed }) => [styles.notification, { backgroundColor: colors.card, borderColor: colors.border, opacity: pressed ? 0.72 : 1 }]}
    >
      <View style={[styles.iconWrap, { backgroundColor: notification.read ? colors.muted : colors.accent }]}>
        <Feather name={alertIcons[notification.kind] ?? 'bell'} size={18} color={notification.read ? colors.mutedForeground : colors.primary} />
      </View>
      <View style={styles.copy}>
        <View style={styles.row}><Text style={[styles.title, { color: colors.foreground }]}>{notification.title}</Text>{!notification.read ? <StatusPill label="New" /> : null}</View>
        <Text style={[styles.body, { color: colors.mutedForeground }]}>{notification.body}</Text>
        <Text style={[styles.time, { color: colors.mutedForeground }]}>{notification.timestamp}</Text>
      </View>
    </Pressable>
  );
}

export default function NotificationsScreen() {
  const { markNotificationRead } = useApp();
  const { feed, loading, refresh } = useOperationalFeed(loadAlerts);

  return (
    <ScreenShell contentStyle={styles.content}>
      <ScreenHeader title="Notifications" subtitle="Updates from your MASE care experience." />
      {config.isMockMode ? <NoticeCard icon="eye" tone="warning" title="Preview data" body="Mock mode is on. These notifications are preview only." /> : null}
      <FeedSection<AppNotification>
        title="Alerts"
        icon="bell"
        feed={feed}
        loading={loading}
        onRefresh={() => { void refresh(); }}
        emptyTitle="You are all caught up"
        emptyBody="MASE EMR has no notifications for you right now."
      >
        {(items) => items.map((n) => (
          <AlertRow
            key={n.id}
            notification={n}
             onPress={!config.isMockMode || n.read ? undefined : () => { void markNotificationRead(n.id).then(() => refresh()).catch(() => undefined); }}
          />
        ))}
      </FeedSection>
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  content: { gap: 20 },
  notification: { flexDirection: 'row', gap: 13, padding: 15, borderRadius: 18, borderWidth: 1 },
  iconWrap: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  copy: { flex: 1, gap: 5 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { flex: 1, fontSize: 14, fontFamily: 'Inter_700Bold' },
  body: { fontSize: 13, lineHeight: 19, fontFamily: 'Inter_400Regular' },
  time: { fontSize: 11, fontFamily: 'Inter_500Medium' },
});
