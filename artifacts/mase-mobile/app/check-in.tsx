import { Feather } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useRef, useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { ActionButton, NoticeCard, ScreenHeader, ScreenShell, StatusPill } from '@/components/mase-ui';
import { useColors } from '@/hooks/useColors';
import { isDevelopmentMockMode, useApp } from '@/store/AppContext';

export default function CheckInScreen() {
  const colors = useColors();
  const router = useRouter();
  const { appointment, checkInStatus, checkIn, refreshCheckInStatus } = useApp();
  const [loading, setLoading] = useState(false);
  const refreshing = useRef(false);
  const terminal = checkInStatus === 'Completed';
  const checkedIn = checkInStatus !== 'Not Checked In';
  const selfCheckIn = !isDevelopmentMockMode && Boolean(appointment && !appointment.eligibleForCheckIn);

  useFocusEffect(useCallback(() => {
    let active = true;
    const refresh = async () => {
      if (!active) return;
      if (refreshing.current) return;
      refreshing.current = true;
      try {
        await refreshCheckInStatus();
      } catch {
        // The surrounding app owns the last-known status; transient refresh
        // failures should not make the check-in action unusable.
      } finally {
        refreshing.current = false;
      }
    };
    void refresh();
    if (terminal) return () => { active = false; };
    const interval = appointment ? setInterval(() => void refresh(), 15000) : undefined;
    return () => {
      active = false;
      if (interval) clearInterval(interval);
    };
  }, [refreshCheckInStatus, terminal, appointment]));

  const submit = async () => {
    setLoading(true);
    try {
      await checkIn();
    } catch (error) {
      Alert.alert('Unable to check in', error instanceof Error ? error.message : 'MASE could not record your arrival.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <ScreenShell contentStyle={styles.content}>
      <ScreenHeader eyebrow="Appointment access" title="Check in" subtitle="Let your care team know you’ve arrived." action={<Text onPress={() => router.back()} style={[styles.close, { color: colors.primary }]}>Close</Text>} />
      <View style={[styles.statusCard, { backgroundColor: checkedIn ? colors.secondary : colors.navy }]}>
        <View style={[styles.statusIcon, { backgroundColor: checkedIn ? colors.success : colors.primary }]}>
          <Feather name={checkedIn ? 'check' : 'map-pin'} size={26} color={colors.primaryForeground} />
        </View>
        <Text style={[styles.statusTitle, { color: checkedIn ? colors.foreground : colors.card }]}>{checkedIn ? 'You’re checked in' : 'Ready to check in?'}</Text>
        <Text style={[styles.statusBody, { color: checkedIn ? colors.mutedForeground : colors.accent }]}>{checkedIn ? 'MASE has received your arrival. Your care team will update your status here.' : 'Check in when you arrive at your appointment location.'}</Text>
        <StatusPill label={checkInStatus} tone={checkedIn ? 'success' : 'warning'} />
      </View>
      {appointment ? <View style={[styles.details, { borderColor: colors.border, backgroundColor: colors.card }]}><Text style={[styles.detailLabel, { color: colors.mutedForeground }]}>ASSIGNED APPOINTMENT</Text><Text style={[styles.detailTitle, { color: colors.foreground }]}>{appointment.title}</Text><Text style={[styles.detailMeta, { color: colors.mutedForeground }]}>{appointment.dateLabel} · {appointment.timeLabel} · {appointment.locationLabel}</Text></View> : null}
      {selfCheckIn && !checkedIn ? <NoticeCard icon="info" title="Check in for today’s arrival" body="Your next assigned appointment is not available for check-in. You can still record today’s arrival without selecting that appointment; MASE will determine the appropriate visit." /> : null}
      <NoticeCard icon="bell" title="Stay close to your phone" body="MASE may notify you when your care team is ready. Notifications never include unnecessary health details." />
      {!checkedIn ? <ActionButton label={selfCheckIn ? 'Self check in for today' : 'Check in now'} icon="check-circle" loading={loading} disabled={isDevelopmentMockMode && Boolean(appointment && !appointment.eligibleForCheckIn)} onPress={() => void submit()} /> : <ActionButton label={terminal ? 'Close' : 'Done'} icon="arrow-left" variant="secondary" onPress={() => router.back()} />}
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  content: { gap: 18 },
  close: { fontFamily: 'Inter_700Bold', fontSize: 14, paddingTop: 8 },
  statusCard: { padding: 24, borderRadius: 26, gap: 13, alignItems: 'flex-start' },
  statusIcon: { width: 56, height: 56, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  statusTitle: { fontFamily: 'Inter_700Bold', fontSize: 25, letterSpacing: -0.4 },
  statusBody: { fontFamily: 'Inter_400Regular', lineHeight: 21, fontSize: 14 },
  details: { borderWidth: 1, borderRadius: 20, padding: 17, gap: 7 },
  detailLabel: { fontFamily: 'Inter_700Bold', fontSize: 10, letterSpacing: 1.1 },
  detailTitle: { fontFamily: 'Inter_700Bold', fontSize: 16 },
  detailMeta: { fontFamily: 'Inter_400Regular', fontSize: 13 },
});