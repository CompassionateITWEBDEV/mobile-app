import { CameraView, useCameraPermissions } from 'expo-camera';
import * as LocalAuthentication from 'expo-local-authentication';
import { Feather } from '@expo/vector-icons';
import { Redirect, useRouter } from 'expo-router';
import { config } from '@/config/env';
import LiveTakeHomeScreen from './take-home-dose';
import React, { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { ActionButton, NoticeCard, ScreenHeader, ScreenShell } from '@/components/mase-ui';
import { useColors } from '@/hooks/useColors';
import { useApp } from '@/store/AppContext';

type Step = 'intro' | 'scan' | 'identity' | 'complete';

export default function TakeHomeScreen() {
  const { hasSession, role, featureEnabled } = useApp();
  if (!hasSession || role !== 'patient' || !featureEnabled('takehome')) return <Redirect href="/" />;
  return config.isMockMode ? <MockTakeHomeScreen /> : <LiveTakeHomeScreen />;
}

function MockTakeHomeScreen() {
  const colors = useColors();
  const router = useRouter();
  const { takeHomeEvent, validateTakeHome, completeIdentityCheck } = useApp();
  const [step, setStep] = useState<Step>('intro');
  const [permission, requestPermission] = useCameraPermissions();
  const [busy, setBusy] = useState(false);

  const scanCode = async ({ data }: { data: string }) => {
    if (step !== 'scan' || busy) return;
    setBusy(true);
    const result = await validateTakeHome(data);
    setBusy(false);
    if (result === 'Verified') setStep('identity');
    else Alert.alert(result, 'MASE could not validate this bottle. Please try again or contact your clinic.');
  };

  const beginScan = async () => {
    const nextPermission = permission?.granted ? permission : await requestPermission();
    if (!nextPermission?.granted) {
      Alert.alert('Camera permission needed', 'Allow camera access to scan the MASE bottle barcode.');
      return;
    }
    setStep('scan');
  };

  const verifyIdentity = async () => {
    setBusy(true);
    if (await LocalAuthentication.hasHardwareAsync()) {
      const result = await LocalAuthentication.authenticateAsync({ promptMessage: 'Verify your identity for MASE' });
      if (!result.success) {
        setBusy(false);
        Alert.alert('Identity verification stopped', 'MASE did not receive a completed identity check.');
        return;
      }
    }
    const result = await completeIdentityCheck();
    setBusy(false);
    if (result === 'Verified') setStep('complete');
    else Alert.alert(result, 'Please contact your clinic for help completing this verification.');
  };

  if (!takeHomeEvent && step !== 'complete') {
    return <ScreenShell contentStyle={styles.content}><ScreenHeader title="Take-home" action={<Text onPress={() => router.back()} style={[styles.close, { color: colors.primary }]}>Close</Text>} /><NoticeCard icon="check-circle" title="Nothing to verify right now" body="MASE has not reported an eligible take-home verification event." /><ActionButton label="Done" icon="arrow-left" variant="secondary" onPress={() => router.back()} /></ScreenShell>;
  }

  return (
    <ScreenShell contentStyle={styles.content}>
      <ScreenHeader eyebrow="Server-authorized workflow" title="Take-home" subtitle={step === 'complete' ? 'Your verification is complete.' : takeHomeEvent?.instruction} action={<Text onPress={() => router.back()} style={[styles.close, { color: colors.primary }]}>Close</Text>} />
      {step === 'intro' ? (
        <>
          <View style={[styles.hero, { backgroundColor: colors.coral }]}><Feather name="package" size={38} color={colors.card} /><Text style={[styles.heroTitle, { color: colors.card }]}>A verification is ready</Text><Text style={[styles.heroBody, { color: colors.card }]}>MASE will make the final decision. This app only captures the evidence requested by your care team.</Text></View>
          <NoticeCard icon="shield" title="Your information stays protected" body="Biometric templates and medication authorization decisions stay with the secure MASE system." />
          <ActionButton label="Start verification" icon="arrow-right" onPress={() => void beginScan()} />
        </>
      ) : step === 'scan' ? (
        <>
          <View style={styles.cameraFrame}><CameraView style={StyleSheet.absoluteFill} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr', 'ean13', 'code128', 'datamatrix'] }} onBarcodeScanned={busy ? undefined : scanCode} /><View style={styles.scanOverlay}><View style={styles.scanCorner} /><Text style={styles.scanHint}>Place the bottle barcode inside the frame</Text></View></View>
          <NoticeCard icon="camera" title="Scan the MASE bottle" body={busy ? 'Checking with MASE…' : 'Only scan the bottle associated with today’s scheduled event.'} />
        </>
      ) : step === 'identity' ? (
        <>
          <View style={[styles.identityCard, { backgroundColor: colors.secondary }]}><View style={[styles.identityIcon, { backgroundColor: colors.primary }]}><Feather name="user-check" size={28} color={colors.primaryForeground} /></View><Text style={[styles.identityTitle, { color: colors.foreground }]}>Verify your identity</Text><Text style={[styles.identityBody, { color: colors.mutedForeground }]}>Use your device’s secure biometric prompt. MASE will receive the result, not a saved photo.</Text></View>
          <ActionButton label="Verify identity" icon="shield" loading={busy} onPress={() => void verifyIdentity()} />
        </>
      ) : (
        <>
          <View style={[styles.completeCard, { backgroundColor: colors.secondary }]}><View style={[styles.completeCircle, { backgroundColor: colors.success }]}><Feather name="check" size={28} color={colors.primaryForeground} /></View><Text style={[styles.completeTitle, { color: colors.foreground }]}>Take-home verified</Text><Text style={[styles.completeBody, { color: colors.mutedForeground }]}>MASE received the completed verification event.</Text>{['Identity', 'Bottle', 'Scheduled event', 'Verification complete'].map((item) => <View key={item} style={styles.checkRow}><Feather name="check-circle" size={17} color={colors.success} /><Text style={[styles.checkText, { color: colors.foreground }]}>{item}</Text></View>)}</View>
          <ActionButton label="Done" icon="check" variant="secondary" onPress={() => router.back()} />
        </>
      )}
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  content: { gap: 18 },
  close: { fontFamily: 'Inter_700Bold', fontSize: 14, paddingTop: 8 },
  hero: { padding: 24, borderRadius: 26, gap: 13 },
  heroTitle: { fontFamily: 'Inter_700Bold', fontSize: 25 },
  heroBody: { fontFamily: 'Inter_400Regular', fontSize: 14, lineHeight: 21 },
  cameraFrame: { height: 340, overflow: 'hidden', borderRadius: 26, backgroundColor: '#111' },
  scanOverlay: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 20 },
  scanCorner: { width: 210, height: 170, borderWidth: 2, borderColor: '#ffffff', borderRadius: 20 },
  scanHint: { color: '#ffffff', fontFamily: 'Inter_600SemiBold', fontSize: 13, backgroundColor: '#00000099', padding: 9, borderRadius: 10 },
  identityCard: { borderRadius: 25, padding: 24, gap: 14 },
  identityIcon: { width: 56, height: 56, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  identityTitle: { fontFamily: 'Inter_700Bold', fontSize: 24 },
  identityBody: { fontFamily: 'Inter_400Regular', lineHeight: 21, fontSize: 14 },
  completeCard: { borderRadius: 25, padding: 24, gap: 13 },
  completeCircle: { width: 58, height: 58, borderRadius: 29, alignItems: 'center', justifyContent: 'center' },
  completeTitle: { fontFamily: 'Inter_700Bold', fontSize: 25 },
  completeBody: { fontFamily: 'Inter_400Regular', fontSize: 14, lineHeight: 21, marginBottom: 6 },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  checkText: { fontFamily: 'Inter_600SemiBold', fontSize: 14 },
});