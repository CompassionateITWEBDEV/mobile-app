import { Feather } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { ActionButton, NoticeCard, ScreenHeader, ScreenShell, StatusPill } from '@/components/mase-ui';
import { useColors } from '@/hooks/useColors';
import { useApp } from '@/store/AppContext';

export default function DevicesScreen() {
  const colors = useColors();
  const router = useRouter();
  const { devices } = useApp();
  const [connectedId, setConnectedId] = useState<string | null>(null);

  const connect = (id: string) => {
    setConnectedId(id);
    Alert.alert('BLE adapter ready', 'The production wearable adapter will scan and pair with authorized MASE glasses in an Expo Development Build.');
  };

  return (
    <ScreenShell contentStyle={styles.content}>
      <ScreenHeader eyebrow="Staff only" title="Smart glasses" subtitle="A BLE bridge into the existing MASE Wearables system." action={<Text onPress={() => router.back()} style={[styles.close, { color: colors.primary }]}>Close</Text>} />
      <NoticeCard icon="radio" title="Native bridge architecture" body="BLE scanning, pairing, authorization, session start, and session end are isolated behind a WearableAdapter so additional glasses models can be supported later." />
      {devices.map((device) => {
        const isConnected = connectedId === device.id;
        return <View key={device.id} style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}><View style={styles.top}><View style={[styles.deviceIcon, { backgroundColor: isConnected ? colors.accent : colors.secondary }]}><Feather name="radio" size={21} color={isConnected ? colors.primary : colors.mutedForeground} /></View><StatusPill label={isConnected ? 'Connected' : device.status} tone={isConnected ? 'success' : 'neutral'} /></View><Text style={[styles.title, { color: colors.foreground }]}>{device.name}</Text><Text style={[styles.body, { color: colors.mutedForeground }]}>{device.modelLabel}</Text><View style={styles.meta}><Text style={[styles.metaText, { color: colors.mutedForeground }]}><Feather name="battery" size={13} color={colors.mutedForeground} /> {device.battery ?? '—'}% battery</Text><Text style={[styles.metaText, { color: colors.mutedForeground }]}>BLE ready</Text></View><ActionButton label={isConnected ? 'Disconnect' : 'Connect smart glasses'} icon={isConnected ? 'x-circle' : 'bluetooth'} variant={isConnected ? 'secondary' : 'primary'} onPress={() => isConnected ? setConnectedId(null) : connect(device.id)} /></View>;
      })}
      <ActionButton label="Scan for nearby devices" icon="search" variant="outline" onPress={() => Alert.alert('BLE scan', 'The adapter will scan for nearby authorized devices in an Expo Development Build.')} />
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  content: { gap: 17 },
  close: { fontFamily: 'Inter_700Bold', fontSize: 14, paddingTop: 8 },
  card: { borderWidth: 1, borderRadius: 22, padding: 17, gap: 11 },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  deviceIcon: { width: 46, height: 46, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: 'Inter_700Bold', fontSize: 18 },
  body: { fontFamily: 'Inter_400Regular', fontSize: 13 },
  meta: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 3 },
  metaText: { fontFamily: 'Inter_500Medium', fontSize: 12 },
});