import { Feather } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { ActionButton, NoticeCard, ScreenHeader, ScreenShell, StatusPill } from '@/components/mase-ui';
import { useColors } from '@/hooks/useColors';
import { useApp } from '@/store/AppContext';

export default function CheckInScreen() {
  const colors = useColors();
  const router = useRouter();
  const { appointment, checkInStatus, checkIn } = useApp();
  const [loading, setLoading] = useState(false);
  const checkedIn = checkInStatus !== 'Not Checked In';

  const submit = async () => {
    setLoading(true);
    await checkIn();
    setLoading(false);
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
      {appointment ? <View style={[styles.details, { borderColor: colors.border, backgroundColor: colors.card }]}><Text style={[styles.detailLabel, { color: colors.mutedForeground }]}>TODAY’S APPOINTMENT</Text><Text style={[styles.detailTitle, { color: colors.foreground }]}>{appointment.title}</Text><Text style={[styles.detailMeta, { color: colors.mutedForeground }]}>{appointment.timeLabel} · {appointment.locationLabel}</Text></View> : null}
      <NoticeCard icon="bell" title="Stay close to your phone" body="MASE may notify you when your care team is ready. Notifications never include unnecessary health details." />
      {!checkedIn ? <ActionButton label="Check in now" icon="check-circle" loading={loading} onPress={() => void submit()} /> : <ActionButton label="Done" icon="arrow-left" variant="secondary" onPress={() => router.back()} />}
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