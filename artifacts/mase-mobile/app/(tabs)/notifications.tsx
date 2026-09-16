import { Feather } from '@expo/vector-icons';
import React from 'react';
import { StyleSheet, Text, View, Pressable } from 'react-native';
import { Href, useRouter } from 'expo-router';
import { useColors } from '@/hooks/useColors';
import { ScreenHeader, ScreenShell, StatusPill } from '@/components/mase-ui';
import { useApp } from '@/store/AppContext';
import type { AppNotification } from '@/types/mase';

const icons = { appointment: 'calendar', message: 'message-circle', 'take-home': 'package', 'field-visit': 'map-pin', device: 'radio', intake: 'file-text' } as const;

export default function NotificationsScreen() {
  const colors = useColors();
  const router = useRouter();
  const { notifications, markNotificationRead } = useApp();

  const handlePress = (notification: AppNotification) => {
    void markNotificationRead(notification.id).catch(() => undefined);
    const routes: Record<AppNotification['kind'], Href> = {
      appointment: '/check-in',
      message: '/messages',
      'take-home': '/take-home',
      'field-visit': '/field-visits',
      device: '/devices',
      intake: '/intake',
    };
    router.push(routes[notification.kind]);
  };

  return (
    <ScreenShell contentStyle={styles.content}>
      <ScreenHeader title="Notifications" subtitle="Updates from your MASE care experience." />
      <View style={styles.list}>
        {notifications.map((notification) => (
          <Pressable
            key={notification.id}
            style={({ pressed }) => [
              styles.notification,
              { backgroundColor: colors.card, borderColor: colors.border, opacity: pressed ? 0.72 : 1 }
            ]}
            onPress={() => handlePress(notification)}
          >
            <View style={[styles.iconWrap, { backgroundColor: notification.read ? colors.muted : colors.accent }]}>
              <Feather name={icons[notification.kind]} size={18} color={notification.read ? colors.mutedForeground : colors.primary} />
            </View>
            <View style={styles.copy}>
              <View style={styles.row}><Text style={[styles.title, { color: colors.foreground }]}>{notification.title}</Text>{!notification.read ? <StatusPill label="New" /> : null}</View>
              <Text style={[styles.body, { color: colors.mutedForeground }]}>{notification.body}</Text>
              <Text style={[styles.time, { color: colors.mutedForeground }]}>{notification.timestamp}</Text>
            </View>
          </Pressable>
        ))}
      </View>
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  content: { gap: 20 },
  list: { gap: 11 },
  notification: { flexDirection: 'row', gap: 13, padding: 15, borderRadius: 18, borderWidth: 1 },
  iconWrap: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  copy: { flex: 1, gap: 5 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { flex: 1, fontSize: 14, fontFamily: 'Inter_700Bold' },
  body: { fontSize: 13, lineHeight: 19, fontFamily: 'Inter_400Regular' },
  time: { fontSize: 11, fontFamily: 'Inter_500Medium' },
});