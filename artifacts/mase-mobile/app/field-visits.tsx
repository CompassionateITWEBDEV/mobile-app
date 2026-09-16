import * as Location from 'expo-location';
import { Feather } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { ActionButton, ScreenHeader, ScreenShell, StatusPill } from '@/components/mase-ui';
import { useColors } from '@/hooks/useColors';
import { useApp } from '@/store/AppContext';

export default function FieldVisitsScreen() {
  const colors = useColors();
  const router = useRouter();
  const { fieldVisits, startFieldVisit, completeFieldVisit } = useApp();
  const [busyId, setBusyId] = useState<string | null>(null);

  const begin = async (id: string, requiresLocation: boolean) => {
    setBusyId(id);
    try {
      if (!requiresLocation) {
        await startFieldVisit(id);
        Alert.alert('Visit started', 'MASE recorded the start of this visit.');
        return;
      }
      const permission = await Location.requestForegroundPermissionsAsync();
      if (permission.status !== 'granted') {
        Alert.alert('Location permission needed', 'This visit requires a one-time location check-in. Background tracking is not used.');
        return;
      }
      const location = await Location.getCurrentPositionAsync({});
      await startFieldVisit(id, { latitude: location.coords.latitude, longitude: location.coords.longitude });
      Alert.alert('Visit started', `Location verification captured at ${location.coords.latitude.toFixed(3)}, ${location.coords.longitude.toFixed(3)}.`);
    } catch (error) {
      Alert.alert('Unable to start visit', error instanceof Error ? error.message : 'MASE could not start this visit.');
    } finally {
      setBusyId(null);
    }
  };

  const complete = async (id: string) => {
    setBusyId(id);
    try {
      await completeFieldVisit(id, 'Visit completed from MASE Mobile.');
    } catch (error) {
      Alert.alert('Unable to complete visit', error instanceof Error ? error.message : 'MASE could not complete this visit.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <ScreenShell contentStyle={styles.content}>
      <ScreenHeader eyebrow="Staff only" title="Field visits" subtitle="Assigned visits from the MASE Peer Recovery workflow." action={<Text onPress={() => router.back()} style={[styles.close, { color: colors.primary }]}>Close</Text>} />
      {fieldVisits.map((visit) => (
        <View key={visit.id} style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={styles.cardTop}><View style={[styles.icon, { backgroundColor: colors.accent }]}><Feather name="map-pin" size={20} color={colors.primary} /></View><StatusPill label={visit.status} tone={visit.status === 'Completed' ? 'success' : visit.status === 'In progress' ? 'warning' : 'neutral'} /></View>
          <Text style={[styles.title, { color: colors.foreground }]}>{visit.patientLabel}</Text>
          <Text style={[styles.body, { color: colors.mutedForeground }]}>{visit.visitType} · {visit.scheduledLabel}</Text>
          <View style={[styles.locationRow, { borderTopColor: colors.border }]}><Feather name="lock" size={14} color={colors.mutedForeground} /><Text style={[styles.location, { color: colors.mutedForeground }]}>{visit.locationLabel}</Text></View>
          {visit.status === 'Assigned' ? <ActionButton label="Start / check in" icon="play" loading={busyId === visit.id} onPress={() => void begin(visit.id, visit.requiresLocation)} /> : visit.status === 'In progress' ? <ActionButton label="Complete / check out" icon="check" loading={busyId === visit.id} onPress={() => void complete(visit.id)} /> : <ActionButton label="Visit completed" icon="check-circle" variant="secondary" disabled onPress={() => undefined} />}
        </View>
      ))}
      <Text style={[styles.note, { color: colors.mutedForeground }]}>Location is collected only for the authorized check-in workflow and is not tracked continuously.</Text>
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  content: { gap: 17 },
  close: { fontFamily: 'Inter_700Bold', fontSize: 14, paddingTop: 8 },
  card: { borderWidth: 1, borderRadius: 22, padding: 17, gap: 11 },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  icon: { width: 46, height: 46, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: 'Inter_700Bold', fontSize: 18 },
  body: { fontFamily: 'Inter_400Regular', fontSize: 13, lineHeight: 19 },
  locationRow: { borderTopWidth: 1, paddingTop: 12, flexDirection: 'row', gap: 8, alignItems: 'center' },
  location: { flex: 1, fontFamily: 'Inter_400Regular', fontSize: 12 },
  note: { textAlign: 'center', paddingHorizontal: 16, fontFamily: 'Inter_400Regular', fontSize: 12, lineHeight: 18 },
});