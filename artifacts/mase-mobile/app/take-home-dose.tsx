import { Redirect, useFocusEffect } from 'expo-router';
import { useCameraPermissions } from 'expo-camera';
import * as Location from 'expo-location';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Pressable, StyleSheet, Text, View } from 'react-native';
import { StateBox } from '@/components/feed-state';
import { ActionButton, NoticeCard, ScreenHeader, ScreenShell, StatusPill } from '@/components/mase-ui';
import { CareBackButton } from '@/components/care-back-button';
import { ConsumptionStage, FaceStage, QrStage } from '@/components/dose-camera';
import { config } from '@/config/env';
import { useColors } from '@/hooks/useColors';
import { useDoseFlow } from '@/hooks/useDoseFlow';
import { subscribeToSession } from '@/services/session';
import { useApp } from '@/store/AppContext';
import { OperationalConsentReview } from '@/components/operational-consent-review';

export default function TakeHomeDoseScreen() {
  const { hasSession, role } = useApp();
  if (!hasSession || config.isMockMode || role !== 'patient') return <Redirect href="/profile" />;
  return <DoseFlow />;
}

const STEPS = ['scan', 'face', 'location', 'consumption'] as const;
const TITLES: Record<string, string> = { scan: 'Scan your bottle', face: 'Face check', location: 'Location check', consumption: 'Take your dose' };

function DoseFlow() {
  const colors = useColors();
  const flow = useDoseFlow();
  const [permission, requestPermission] = useCameraPermissions();
  const [focused, setFocused] = useState(true);
  const [appActive, setAppActive] = useState(AppState.currentState === 'active');
  const [chosen, setChosen] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const alive = useRef(true);
  const stepRef = useRef(flow.step);
  stepRef.current = flow.step;

  useFocusEffect(useCallback(() => { setFocused(true); alive.current = true; return () => { setFocused(false); alive.current = false; setChosen(null); }; }, []));
  useEffect(() => {
    const app = AppState.addEventListener('change', (s) => { setAppActive(s === 'active'); if (s === 'background') setChosen(null); });
    const unsub = subscribeToSession((signedIn) => { if (!signedIn) { alive.current = false; setChosen(null); } });
    return () => { app.remove(); unsub(); alive.current = false; };
  }, []);
  const liveFor = (step: string) => () => alive.current && stepRef.current === step;
  const cameraOn = focused && appActive && permission?.granted === true;
  const camUnavailable = () => { if (alive.current) void flow.block('camera_unavailable'); };

  const askCamera = async () => {
    const r = await requestPermission();
    if (!r.granted && alive.current) void flow.block('camera_unavailable');
  };
  const shareLocation = async () => {
    if (locating || stepRef.current !== 'location') return;
    setLocating(true);
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (!liveFor('location')()) return;
      if (!perm.granted) { void flow.block('location_unavailable'); return; }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      if (!liveFor('location')()) return;
      await flow.verifyLocation({ latitude: pos.coords.latitude, longitude: pos.coords.longitude,
        accuracy: pos.coords.accuracy ?? null, capturedAt: new Date(pos.timestamp).toISOString() });
    } catch { if (liveFor('location')()) void flow.block('location_unavailable'); }
    finally { if (alive.current) setLocating(false); }
  };

  const setup = flow.setup;
  const header = <ScreenHeader eyebrow="Take-home" title={TITLES[flow.step] ?? 'Take-home dose'} subtitle={flow.step === 'intro' ? 'Verified with MASE, one step at a time.' : undefined} action={<CareBackButton />} />;

  if (flow.step === 'intro') {
    let body: React.ReactNode;
    if (setup === null) body = <View style={[styles.skeleton, { backgroundColor: colors.muted }]} />;
    else if (setup.status !== 'available') body = <StateBox icon={setup.status === 'error' ? 'alert-triangle' : 'slash'} tone={setup.status === 'error' ? 'danger' : 'neutral'} title="Take-home verification unavailable" body={setup.message} onRetry={() => void flow.refresh()} />;
    else if (!setup.data.consents.facialBiometric || !setup.data.consents.location) body = <OperationalConsentReview items={setup.data.consents.items} reload={flow.refresh} />;
    else if (!setup.data.assignments.length) body = <StateBox icon="inbox" title="No dose assigned" body="MASE has no take-home dose assigned to you right now." />;
    else {
      const list = setup.data.assignments;
      const selected = list.length === 1 ? list[0].id : chosen;
      body = (
        <View style={styles.gap}>
          {list.map((a) => (
            <Pressable key={a.id} testID={`assignment-${a.id}`} accessibilityRole="radio" accessibilityState={{ selected: selected === a.id }} onPress={() => setChosen(a.id)}
              style={[styles.option, { backgroundColor: colors.card, borderColor: selected === a.id ? colors.primary : colors.border }]}>
              <Text style={[styles.optTitle, { color: colors.foreground }]}>{a.label}</Text>
              <Text style={[styles.text, { color: colors.mutedForeground }]}>{a.instruction}</Text>
            </Pressable>
          ))}
          {list.length > 1 && !selected ? <Text style={[styles.text, { color: colors.mutedForeground }]}>Choose the dose you are taking.</Text> : null}
          <ActionButton label="Start verification" icon="play" disabled={!selected} loading={flow.busy} onPress={() => { if (selected) void flow.start(selected); }} />
        </View>
      );
    }
    return <ScreenShell contentStyle={styles.content}>{header}{body}</ScreenShell>;
  }

  if (flow.step === 'blocked') {
    return (
      <ScreenShell contentStyle={styles.content}>
        <ScreenHeader eyebrow="Take-home" title="Verification stopped" action={<CareBackButton />} />
        <NoticeCard icon="alert-octagon" tone="warning" title="This attempt cannot continue" body={flow.error ?? 'Verification is blocked.'} />
        <View style={styles.row}>
          <Text style={[styles.text, { color: colors.foreground }]}>Clinic notification</Text>
          {flow.busy ? <StatusPill label="Sending" /> : <StatusPill label={flow.staffAlertConfirmed ? 'Accepted by MASE' : 'Not confirmed'} tone={flow.staffAlertConfirmed ? 'success' : 'warning'} />}
        </View>
        <Text style={[styles.text, { color: colors.mutedForeground }]}>{flow.staffAlertConfirmed ? 'Your clinic was notified.' : 'MASE did not confirm that your clinic was notified. Please contact your clinic directly.'} Follow your existing care plan.</Text>
        <ActionButton label="Start over" icon="rotate-ccw" variant="outline" disabled={flow.busy} onPress={() => void flow.refresh()} />
      </ScreenShell>
    );
  }

  if (flow.step === 'complete') {
    const c = flow.completion;
    const valid = c && c.status === 'recorded' && c.recordedAt && c.bottleId && c.locationResult === 'inside' && c.biometricPassed === true;
    return (
      <ScreenShell contentStyle={styles.content}>
        <ScreenHeader eyebrow="Take-home" title={valid ? 'Recorded by MASE' : 'Not confirmed'} action={<CareBackButton />} />
        {valid ? <NoticeCard icon="check-circle" title="Your dose was recorded" body={`MASE recorded this at ${new Date(c.recordedAt).toLocaleString()}.`} />
          : <StateBox icon="alert-triangle" tone="danger" title="Recording not confirmed" body="MASE did not confirm this dose. Do not assume it was recorded; contact your clinic." />}
        <ActionButton label="Done" variant="outline" onPress={() => void flow.refresh()} />
      </ScreenShell>
    );
  }

  const index = STEPS.indexOf(flow.step as (typeof STEPS)[number]);
  const needsCamera = flow.step !== 'location';
  return (
    <ScreenShell contentStyle={styles.content}>
      {header}
      <View style={styles.progress}>{STEPS.map((s, i) => <View key={s} style={[styles.seg, { backgroundColor: i <= index ? colors.primary : colors.muted }]} />)}</View>
      {needsCamera && !permission?.granted ? (
        <View style={styles.gap}>
          <Text style={[styles.text, { color: colors.mutedForeground }]}>Camera access is needed for this step.</Text>
          <ActionButton label="Allow camera" icon="camera" onPress={() => void askCamera()} />
        </View>
      ) : needsCamera && !cameraOn ? (
        <StateBox icon="pause" title="Camera paused" body="Return to this screen to continue." />
      ) : flow.step === 'scan' ? (
        <QrStage key="scan" alive={liveFor('scan')} busy={flow.busy} onUnavailable={camUnavailable} onScan={flow.scanQr} />
      ) : flow.step === 'face' ? (
        <FaceStage key="face" alive={liveFor('face')} busy={flow.busy} onUnavailable={camUnavailable} instruction="Look directly at the camera. MASE will verify your enrolled face and liveness." onCapture={flow.verifyFace} />
      ) : flow.step === 'consumption' ? (
        <ConsumptionStage key="consumption" alive={liveFor('consumption')} busy={flow.busy} onUnavailable={camUnavailable} onConfirm={(r) => void flow.confirmConsumption(r)} />
      ) : (
        <View style={styles.gap}>
          <Text style={[styles.text, { color: colors.mutedForeground }]}>MASE will check your current location against your approved area. Your location is sent once for this check.</Text>
          <ActionButton label="Share location" icon="map-pin" loading={locating || flow.busy} onPress={() => void shareLocation()} />
        </View>
      )}
      {flow.busy && flow.step !== 'location' ? <Text style={[styles.text, { color: colors.mutedForeground }]}>Checking with MASE…</Text> : null}
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  content: { gap: 16 },
  gap: { gap: 12 },
  skeleton: { height: 120, borderRadius: 20, opacity: 0.7 },
  option: { borderWidth: 2, borderRadius: 18, padding: 15, gap: 4 },
  optTitle: { fontFamily: 'Inter_700Bold', fontSize: 15 },
  text: { fontFamily: 'Inter_400Regular', fontSize: 14, lineHeight: 20 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  progress: { flexDirection: 'row', gap: 6 },
  seg: { flex: 1, height: 4, borderRadius: 2 },
});
