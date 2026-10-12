import { Feather } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { FeedSection } from '@/components/feed-state';
import { NoticeCard, ScreenHeader, ScreenShell, StatusPill } from '@/components/mase-ui';
import { config } from '@/config/env';
import { useColors } from '@/hooks/useColors';
import { useOperationalFeed } from '@/hooks/useOperationalFeed';
import { loadDevices } from '@/services/operationalApi';
import type { DeviceRecord } from '@/types/mase';

const raw = (v: string | null | undefined) => (v == null || v === '' ? 'Unknown' : v);

export default function DevicesScreen() {
  const colors = useColors();
  const router = useRouter();
  const { feed, loading, refresh } = useOperationalFeed(loadDevices);

  return (
    <ScreenShell contentStyle={styles.content}>
      <ScreenHeader eyebrow="Staff only" title="Smart glasses & devices" subtitle="Wearables and patient device registrations from MASE EMR." action={<Text onPress={() => router.back()} style={[styles.close, { color: colors.primary }]}>Close</Text>} />
      {config.isMockMode ? <NoticeCard icon="eye" tone="warning" title="Preview data" body="Mock mode is on. Device rows are preview only and are not connected to hardware." /> : null}
      <NoticeCard icon="radio" title="Pairing not available yet" body="Mobile BLE pairing has no MASE endpoint. Registered or paired in MASE EMR does not mean a live Bluetooth connection." />
      <FeedSection<DeviceRecord>
        title="Devices"
        icon="radio"
        feed={feed}
        loading={loading}
        onRefresh={() => { void refresh(); }}
        emptyTitle="No devices registered"
        emptyBody="MASE EMR returned no device registrations for this organization."
      >
        {(items) => items.map((device) => (
          <View key={device.id} style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={styles.top}>
              <View style={[styles.deviceIcon, { backgroundColor: colors.secondary }]}>
                <Feather name="radio" size={19} color={colors.mutedForeground} />
              </View>
              <View style={styles.copy}>
                <Text style={[styles.title, { color: colors.foreground }]}>{device.name}</Text>
                <Text style={[styles.body, { color: colors.mutedForeground }]}>
                  {device.modelLabel}{device.kind ? ` · ${device.kind === 'wearable' ? 'Wearable' : 'Patient device'}` : ''} · {device.battery != null ? `${device.battery}% battery` : 'Battery unknown'}
                </Text>
              </View>
              <StatusPill label={config.isMockMode ? `Preview · ${device.status}` : device.status} tone={device.status === 'Revoked' ? 'danger' : 'neutral'} />
            </View>
            <View style={styles.pills}>
              <StatusPill label={`Connection: ${raw(device.connectionStatus)}`} tone={device.status === 'Connected' ? 'success' : device.status === 'Disconnected' ? 'warning' : 'neutral'} />
              <StatusPill label={`Pairing: ${raw(device.pairingStatus)}`} />
              <StatusPill label={`Registration: ${raw(device.registrationStatus)}`} />
              {device.simulated ? <StatusPill label="Simulated" tone="warning" /> : null}
            </View>
            <Text style={[styles.body, { color: colors.mutedForeground }]}>
              {device.lastSeenAt ? `Last seen ${device.lastSeenAt}` : 'Last-seen time not provided by MASE.'}
            </Text>
          </View>
        ))}
      </FeedSection>
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  content: { gap: 17 },
  close: { fontFamily: 'Inter_700Bold', fontSize: 14, paddingTop: 8 },
  card: { borderWidth: 1, borderRadius: 18, padding: 14, gap: 10 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  deviceIcon: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  copy: { flex: 1, gap: 3 },
  title: { fontFamily: 'Inter_700Bold', fontSize: 15 },
  body: { fontFamily: 'Inter_400Regular', fontSize: 12 },
});
