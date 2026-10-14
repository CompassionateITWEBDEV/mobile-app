import { Redirect, useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, StyleSheet, Text, View } from 'react-native';
import { ActionButton, NoticeCard, ScreenHeader, ScreenShell } from '@/components/mase-ui';
import { StateBox } from '@/components/feed-state';
import { EmergencyBar, openTel } from '@/components/emergency-bar';
import { EvaFutureShells } from '@/components/eva-shells';
import { CareBackButton } from '@/components/care-back-button';
import { config } from '@/config/env';
import { useColors } from '@/hooks/useColors';
import { useOperationalFeed } from '@/hooks/useOperationalFeed';
import { loadEvaConsents, saveMobileConsent } from '@/services/careApi';
import { normalizeEvaPhone } from '@/services/careContract';
import { subscribeToSession } from '@/services/session';
import { useApp } from '@/store/AppContext';

const PATIENT_PHONE = process.env.EXPO_PUBLIC_EVA_PATIENT_PHONE_NUMBER;
const STAFF_PHONE = process.env.EXPO_PUBLIC_EVA_STAFF_PHONE_NUMBER;

export default function EvaScreen() {
  const { hasSession, role } = useApp();
  if (!hasSession || config.isMockMode) return <Redirect href="/profile" />;
  return <EvaContent staff={role === 'staff'} />;
}

function EvaContent({ staff }: { staff: boolean }) {
  const colors = useColors();
  const router = useRouter();
  const phone = normalizeEvaPhone(staff ? STAFF_PHONE : PATIENT_PHONE);
  const { feed, loading, refresh } = useOperationalFeed(loadEvaConsents, !staff);
  const [ack, setAck] = useState<'saved' | null>(null);
  const [consentError, setConsentError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [dialNotice, setDialNotice] = useState<string | null>(null);
  const epoch = useRef(0);

  const reset = useCallback(() => { epoch.current += 1; setAck(null); setSaving(false); setDialNotice(null); setConsentError(null); }, []);
  useFocusEffect(useCallback(() => reset, [reset]));
  useEffect(() => {
    const unsub = subscribeToSession((signedIn) => { if (!signedIn) reset(); });
    const app = AppState.addEventListener('change', (s) => { if (s !== 'active') reset(); });
    return () => { unsub(); app.remove(); epoch.current += 1; };
  }, [reset]);

  const document = feed?.status === 'available' ? feed.data.items.find((item) => item.consentKey === 'eva_recording') : undefined;
  const serverConsent = feed?.status === 'available' && feed.data.eva === true;
  const accepted = consentError === null && (serverConsent || ack !== null);

  const accept = async (decision: 'consented' | 'declined') => {
    if (saving || !document) return;
    const mine = epoch.current;
    setSaving(true);
    const result = await saveMobileConsent(document, decision);
    if (mine !== epoch.current) return;
    setSaving(false);
    if (result.status === 'available') {
      setConsentError(null);
      if (decision === 'declined') { reset(); router.back(); return; }
      setAck('saved');
    } else {
      setAck(null); setConsentError(result.message); void refresh();
    }
  };
  const call = async () => {
    if (!phone || !accepted) return;
    setDialNotice((await openTel(phone))
      ? 'Your phone dialer was opened. MASE cannot see whether the call connects.'
      : `This device could not open the dialer. Dial ${phone} manually.`);
  };

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <ScreenShell contentStyle={styles.content}>
        <ScreenHeader eyebrow={staff ? 'Staff line' : 'Patient line'} title="Talk to Eva" subtitle="Call Eva, the MASE voice assistant, from your phone." action={<CareBackButton />} />
        {!phone ? (
          <View style={styles.stack}>
            <StateBox icon="phone-off" title="Eva calling is not configured" body="No Eva phone number has been set up for this app. Calling is unavailable until your organization configures it." />
            <ActionButton label="Call Eva" icon="phone-call" disabled onPress={() => undefined} />
          </View>
        ) : staff ? (
          <StateBox icon="lock" title="Staff recording consent unavailable" body="MASE has not enabled operational consent for staff. Calling stays disabled here; in-app Eva sessions are not connected." />
        ) : feed === null ? (
          <View style={[styles.skeleton, { backgroundColor: colors.muted }]} />
        ) : !accepted ? (
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.cardTitle, { color: colors.foreground }]}>Before your first call</Text>
            <Text style={[styles.body, { color: colors.mutedForeground }]}>Calls with Eva may be recorded and transcribed by the Eva phone service. This app does not record calls. Eva is not for emergencies.</Text>
            {document ? <><Text style={[styles.cardTitle, { color: colors.foreground }]}>{document.title}</Text><Text style={[styles.body, { color: colors.foreground }]}>{document.text}</Text></> : null}
            {consentError ? <NoticeCard icon="alert-circle" title="Consent not saved" body={consentError} tone="warning" /> : null}
            {feed.status !== 'available' ? <Text style={[styles.body, { color: colors.mutedForeground }]}>Your saved choice could not be loaded. {feed.message}</Text> : null}
            <ActionButton label="I consent, continue" icon="check" disabled={!document || loading} loading={saving} onPress={() => void accept('consented')} />
            <ActionButton label="Decline" variant="outline" disabled={saving || !document || loading} onPress={() => void accept('declined')} />
          </View>
        ) : (
          <View style={styles.stack}>
            <ActionButton label="Call Eva" icon="phone-call" onPress={() => void call()} />
            <Text style={[styles.body, { color: colors.mutedForeground }]}>Number: {phone}</Text>
            {dialNotice ? <Text style={[styles.body, { color: colors.foreground }]}>{dialNotice}</Text> : null}
          </View>
        )}
        {phone && feed && feed.status !== 'available' && !loading ? <Text onPress={() => void refresh()} style={[styles.link, { color: colors.primary }]}>Retry loading saved choice</Text> : null}
        <EvaFutureShells />
      </ScreenShell>
      <EmergencyBar />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { gap: 18, paddingBottom: 32 },
  stack: { gap: 10 },
  skeleton: { height: 140, borderRadius: 20, opacity: 0.7 },
  card: { borderWidth: 1, borderRadius: 20, padding: 18, gap: 12 },
  cardTitle: { fontFamily: 'Inter_700Bold', fontSize: 17 },
  body: { fontFamily: 'Inter_400Regular', fontSize: 14, lineHeight: 20 },
  link: { fontFamily: 'Inter_700Bold', fontSize: 13 },
});
