import { Feather } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import React, { useEffect, useRef, useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { ActionButton, NoticeCard, ScreenHeader, ScreenShell } from '@/components/mase-ui';
import { useColors } from '@/hooks/useColors';
import { maseApi } from '@/services/maseApi';
import { useApp } from '@/store/AppContext';
import { config } from '@/config/env';
import { subscribeToSession } from '@/services/session';

function validateTelehealthSession(url: string, expiresAt?: string) {
  if (expiresAt) {
    const expiry = Date.parse(expiresAt);
    if (!Number.isFinite(expiry) || expiry <= Date.now()) {
      throw new Error('The MASE telehealth session has expired.');
    }
  }
  const parsed = new URL(url);
  if (parsed.username || parsed.password) {
    throw new Error('MASE returned an invalid telehealth session link.');
  }
  if (parsed.protocol === 'https:') {
    if (!config.telehealthAllowedHosts.includes(parsed.hostname.toLowerCase())) {
      throw new Error('MASE returned an unapproved telehealth host.');
    }
    return 'https';
  }
  if (config.isMockMode && parsed.protocol === 'mase-mobile:') return 'development';
  throw new Error('MASE returned an unsupported telehealth session link.');
}

export default function TelehealthScreen() {
  const colors = useColors();
  const router = useRouter();
  const params = useLocalSearchParams<{ appointmentId?: string }>();
  const [loading, setLoading] = useState(false);
  const { appointment, role } = useApp();
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    const unsubscribe = subscribeToSession((hasSession) => {
      if (!hasSession) active.current = false;
    });
    return () => { active.current = false; unsubscribe(); };
  }, []);
  const appointmentId = typeof params.appointmentId === 'string' && params.appointmentId.trim()
    ? params.appointmentId
    : appointment?.id;
  const join = async () => {
    if (loading) return;
    setLoading(true);
    try {
      if (!appointmentId) throw new Error('Telehealth is unavailable until MASE supplies an appointmentId.');
      const session = await maseApi.getTelehealthSession(appointmentId);
      if (!active.current) return;
      const launchType = validateTelehealthSession(session.url, session.expiresAt);
      if (launchType === 'https') {
        await WebBrowser.openBrowserAsync(session.url);
      } else {
        await Linking.openURL(session.url);
      }
    } catch (error) {
      if (active.current) Alert.alert('Unable to join telehealth', error instanceof Error ? error.message : 'MASE could not authorize a telehealth session.');
    } finally {
      if (active.current) setLoading(false);
    }
  };
  return (
    <ScreenShell contentStyle={styles.content}>
      {!config.isMockMode && role === 'patient' ? <ActionButton label="Join group activity" icon="users" variant="outline" onPress={() => router.push('/group-activity')} /> : null}
      <ScreenHeader eyebrow="Existing MASE service" title="Telehealth" subtitle="Join your authorized MASE session without storing reusable credentials." action={<Text onPress={() => router.back()} style={[styles.close, { color: colors.primary }]}>Close</Text>} />
      <View style={[styles.hero, { backgroundColor: colors.navy }]}><View style={[styles.heroIcon, { backgroundColor: colors.primary }]}><Feather name="video" size={28} color={colors.primaryForeground} /></View><Text style={[styles.heroTitle, { color: colors.card }]}>Your visit is waiting</Text><Text style={[styles.heroBody, { color: colors.accent }]}>MASE Mobile will securely launch the existing telehealth workflow. It does not create a second video platform.</Text></View>
      <NoticeCard icon="lock" title="Secure session handoff" body="MASE checks your access and whether this appointment can be joined before returning a patient-safe session link." />
      <ActionButton label="Join telehealth visit" icon="arrow-up-right" loading={loading} disabled={!appointmentId} onPress={() => void join()} />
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