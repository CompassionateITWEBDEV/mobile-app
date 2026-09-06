import { Feather } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { ActionButton, NoticeCard, ScreenHeader, ScreenShell } from '@/components/mase-ui';
import { useColors } from '@/hooks/useColors';

export default function TelehealthScreen() {
  const colors = useColors();
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const join = async () => {
    setLoading(true);
    await new Promise((resolve) => setTimeout(resolve, 600));
    setLoading(false);
    Alert.alert('MASE telehealth session', 'The authorized session launch point is ready. Connect MASE_API_BASE_URL to launch the live session.');
  };
  return (
    <ScreenShell contentStyle={styles.content}>
      <ScreenHeader eyebrow="Existing MASE service" title="Telehealth" subtitle="Join your authorized MASE session without storing reusable credentials." action={<Text onPress={() => router.back()} style={[styles.close, { color: colors.primary }]}>Close</Text>} />
      <View style={[styles.hero, { backgroundColor: colors.navy }]}><View style={[styles.heroIcon, { backgroundColor: colors.primary }]}><Feather name="video" size={28} color={colors.primaryForeground} /></View><Text style={[styles.heroTitle, { color: colors.card }]}>Your visit is waiting</Text><Text style={[styles.heroBody, { color: colors.accent }]}>MASE Mobile will securely launch the existing telehealth workflow. It does not create a second video platform.</Text></View>
      <NoticeCard icon="lock" title="Secure session handoff" body="The production app will request a short-lived authorized session from MASE and open it in the approved in-app or browser experience." />
      <ActionButton label="Join telehealth visit" icon="arrow-up-right" loading={loading} onPress={() => void join()} />
      <ActionButton label="Close" variant="secondary" onPress={() => router.back()} />
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  content: { gap: 18 },
  close: { fontFamily: 'Inter_700Bold', fontSize: 14, paddingTop: 8 },
  hero: { padding: 24, borderRadius: 26, gap: 15 },
  heroIcon: { width: 56, height: 56, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  heroTitle: { fontFamily: 'Inter_700Bold', fontSize: 25 },
  heroBody: { fontFamily: 'Inter_400Regular', lineHeight: 21, fontSize: 14 },
});