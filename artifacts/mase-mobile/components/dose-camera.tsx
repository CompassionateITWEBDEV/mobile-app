import { CameraView } from 'expo-camera';
import React, { useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { ActionButton, NoticeCard } from '@/components/mase-ui';
import { useColors } from '@/hooks/useColors';
import { capturePrivateFace } from '@/services/cameraPrivacy';

type Live = { alive: () => boolean; busy: boolean; onUnavailable: () => void };

/** Rear camera QR scanning only. No manual text entry. */
export function QrStage({ alive, busy, onUnavailable, onScan }: Live & { onScan: (qr: string) => Promise<void> }) {
  const colors = useColors();
  const scanning = useRef(false);
  return (
    <View style={styles.frame}>
      <CameraView style={styles.camera} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }} onMountError={onUnavailable}
        onBarcodeScanned={busy ? undefined : ({ data }) => {
          if (scanning.current || !alive()) return;
          scanning.current = true;
          void onScan(data).finally(() => { scanning.current = false; });
        }} />
      <Text style={[styles.caption, { color: colors.mutedForeground }]}>Point the rear camera at the code on your bottle.</Text>
    </View>
  );
}

export function FaceStage({ alive, busy, onUnavailable, instruction, onCapture }: Live & { instruction: string; onCapture: (b64: string) => Promise<void> }) {
  const colors = useColors();
  const ref = useRef<CameraView>(null);
  const [ready, setReady] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const lock = useRef(false);
  if (Platform.OS === 'web') {
    return (
      <View style={styles.gap}>
        <NoticeCard icon="camera-off" tone="warning" title="Face check requires the mobile app" body="Private face capture is not supported in a web browser. Identity has not been verified." />
        <ActionButton label="Report camera unavailable" variant="outline" onPress={onUnavailable} />
      </View>
    );
  }
  const capture = async () => {
    if (lock.current || !ref.current || !ready || !alive()) return;
    lock.current = true; setCapturing(true);
    try {
      const b64 = await capturePrivateFace(ref.current);
      if (alive()) await onCapture(b64);
    } catch { if (alive()) onUnavailable(); }
    finally { lock.current = false; if (alive()) setCapturing(false); }
  };
  return (
    <View style={styles.gap}>
      <Text style={[styles.instruction, { color: colors.foreground }]}>{instruction}</Text>
      <View style={styles.frame}>
        <CameraView ref={ref} style={styles.camera} facing="front" onCameraReady={() => setReady(true)} onMountError={onUnavailable} />
      </View>
      <ActionButton label="Capture face check" icon="aperture" disabled={!ready || busy} loading={capturing} onPress={() => void capture()} />
      <Text style={[styles.caption, { color: colors.mutedForeground }]}>The photo is sent to MASE and deleted from this device immediately.</Text>
    </View>
  );
}

/** Live front preview for camera-assisted patient attestation. Nothing is recorded or retained. */
export function ConsumptionStage({ busy, onUnavailable, onConfirm }: Live & { onConfirm: (ready: boolean) => void }) {
  const colors = useColors();
  const [ready, setReady] = useState(false);
  const [attested, setAttested] = useState(false);
  useEffect(() => () => { setReady(false); }, []);
  return (
    <View style={styles.gap}>
      <View style={styles.frame}>
        <CameraView style={styles.camera} facing="front" onCameraReady={() => setReady(true)} onMountError={onUnavailable} />
      </View>
      <Text style={[styles.caption, { color: colors.mutedForeground }]}>Live preview only. No photo or video is taken or kept. This is your attestation, not proof of ingestion.</Text>
      <ActionButton label={attested ? 'I attest I took this dose now' : 'Tap to attest you took this dose'} icon={attested ? 'check-square' : 'square'} variant="outline" disabled={busy} onPress={() => setAttested((v) => !v)} />
      <ActionButton label="Submit to MASE" icon="send" disabled={!ready || !attested} loading={busy} onPress={() => onConfirm(ready)} />
    </View>
  );
}

const styles = StyleSheet.create({
  gap: { gap: 12 },
  frame: { gap: 8 },
  camera: { width: '100%', aspectRatio: 3 / 4, borderRadius: 22, overflow: 'hidden' },
  caption: { fontFamily: 'Inter_400Regular', fontSize: 12, lineHeight: 18 },
  instruction: { fontFamily: 'Inter_700Bold', fontSize: 17, lineHeight: 24 },
});
