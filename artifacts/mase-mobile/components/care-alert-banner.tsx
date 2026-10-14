import { Feather } from '@expo/vector-icons';
import { Href, useRouter } from 'expo-router';
import React, { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useColors } from '@/hooks/useColors';
import { useOperationalFeed } from '@/hooks/useOperationalFeed';
import { loadCareAlerts } from '@/services/careApi';
import { onCareAlertsChanged } from '@/services/carePush';

const loadFirstPage = () => loadCareAlerts();

/** Compact notice only when MASE confirms unread or high-priority alerts. Renders nothing otherwise. */
export function CareAlertBanner() {
  const colors = useColors();
  const router = useRouter();
  const { feed, refresh } = useOperationalFeed(loadFirstPage);
  useEffect(() => onCareAlertsChanged(() => { void refresh(); }), [refresh]);
  if (feed?.status !== 'available') return null;
  const flagged = feed.data.alerts.filter((a) => !a.read || (a.priority !== 'normal' && !a.acknowledged));
  if (!flagged.length) return null;
  const urgent = flagged.some((a) => a.priority === 'urgent');
  const color = urgent ? colors.destructive : flagged.some((a) => a.priority === 'high') ? colors.warning : colors.primary;
  const single = flagged.length === 1 ? flagged[0] : null;
  return (
    <Pressable testID="care-alert-banner" accessibilityRole="button"
      onPress={() => single ? router.push({ pathname: '/care-alert', params: { id: single.id } }) : router.push('/notifications' as Href)}
      style={({ pressed }) => [styles.banner, { backgroundColor: `${color}14`, borderColor: `${color}40`, opacity: pressed ? 0.8 : 1 }]}>
      <Feather name="bell" size={18} color={color} />
      <View style={styles.copy}>
        <Text style={[styles.title, { color: colors.foreground }]}>{single ? single.title : `${flagged.length} care alerts need attention`}</Text>
        <Text style={[styles.sub, { color: colors.mutedForeground }]}>{urgent ? 'Urgent · ' : ''}Open to review</Text>
      </View>
      <Feather name="chevron-right" size={18} color={colors.mutedForeground} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  banner: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 18, borderWidth: 1 },
  copy: { flex: 1, gap: 2 },
  title: { fontFamily: 'Inter_700Bold', fontSize: 14 },
  sub: { fontFamily: 'Inter_400Regular', fontSize: 12 },
});
