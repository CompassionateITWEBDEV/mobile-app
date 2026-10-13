import { Feather } from '@expo/vector-icons';
import { Redirect, Stack, useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, StyleSheet, Text, TextInput, View } from 'react-native';
import { useColors } from '@/hooks/useColors';
import { ActionButton, NoticeCard, ScreenHeader, ScreenShell } from '@/components/mase-ui';
import { StateBox } from '@/components/feed-state';
import { config } from '@/config/env';
import { useApp } from '@/store/AppContext';
import { useOperationalFeed } from '@/hooks/useOperationalFeed';
import { accountDeletionErrorMessage, loadAccountDeletionEligibility } from '@/services/accountDeletion';

const CONFIRMATION = 'DELETE';

export default function DeleteAccountRoute() {
  const { hasSession, role } = useApp();
  if (!hasSession || role !== 'patient' || config.isMockMode) return <Redirect href="/profile" />;
  return <DeleteAccountScreen />;
}

function DeleteAccountScreen() {
  const colors = useColors();
  const router = useRouter();
  const { deleteMyAccount } = useApp();
  const { feed, loading, refresh } = useOperationalFeed(loadAccountDeletionEligibility, true);
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busyRef = useRef(false);
  const alive = useRef(false);

  useFocusEffect(useCallback(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []));

  const eligible = feed?.status === 'available' && feed.data.eligible === true;
  const canSubmit = confirmation === CONFIRMATION && eligible && !loading && !busy;

  const leave = () => {
    if (busyRef.current) return;
    if (router.canGoBack()) router.back();
    else router.replace('/profile');
  };

  const submit = async () => {
    if (busyRef.current || !canSubmit) return;
    busyRef.current = true;
    setBusy(true);
    setError(null);
    try {
      const ok = await deleteMyAccount(confirmation);
      if (!alive.current) return;
      if (ok) {
        router.replace('/');
        return;
      }
      busyRef.current = false;
      setBusy(false);
      setConfirmation('');
    } catch (err) {
      if (!alive.current) return;
      busyRef.current = false;
      setBusy(false);
      setConfirmation('');
      setError(accountDeletionErrorMessage(err));
    }
  };

  let body: React.ReactNode;
  if (feed === null || (loading && !eligible)) {
    body = (
      <View style={styles.loading}>
        <ActivityIndicator color={colors.primary} />
        <Text style={[styles.body, { color: colors.mutedForeground }]}>Checking whether this account can be deleted...</Text>
      </View>
    );
  } else if (feed.status !== 'available') {
    body = (
      <>
        <StateBox
          icon={feed.status === 'error' ? 'alert-triangle' : 'slash'}
          title={feed.status === 'error' ? 'Could not check eligibility' : 'Account deletion not available'}
          body={feed.message}
          tone={feed.status === 'error' ? 'danger' : 'neutral'}
          onRetry={() => void refresh()}
        />
        <ActionButton label="Back to profile" icon="arrow-left" variant="outline" onPress={leave} />
      </>
    );
  } else if (!feed.data.eligible) {
    body = (
      <>
        <StateBox icon="shield" title="Account deletion unavailable" body="MASE has not confirmed self-signup deletion eligibility for this account. Clinic-created accounts are managed by clinic admins. Contact your clinic or info@mase.health with questions." />
        <ActionButton label="Back to profile" icon="arrow-left" variant="outline" onPress={leave} />
      </>
    );
  } else {
    body = (
      <>
        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.destructive }]}>
          <View style={styles.cardHead}>
            <Feather name="alert-octagon" size={20} color={colors.destructive} />
            <Text style={[styles.cardTitle, { color: colors.foreground }]}>What this request does</Text>
          </View>
          <Text style={[styles.body, { color: colors.foreground }]}>Your login will be disabled and your account deleted. Medical records MASE is legally required to retain under HIPAA/state law are kept per our retention policy. Questions: info@mase.health.</Text>
          <Text style={[styles.body, { color: colors.mutedForeground }]}>Your request is submitted to the MASE EMR for processing. Retained medical records are not deleted. Submitting does not mean erasure is complete; it means your deletion request was received and your login was disabled.</Text>
        </View>
        <NoticeCard icon="info" tone="warning" title="This cannot be undone from the app" body="After MASE confirms your request, you will be signed out of this device and will not be able to sign in with this account." />
        <View style={styles.field}>
          <Text style={[styles.label, { color: colors.foreground }]}>Type {CONFIRMATION} to confirm</Text>
          <TextInput
            accessibilityLabel="Type DELETE to confirm"
            testID="delete-account-confirmation"
            value={confirmation}
            onChangeText={(text) => { setConfirmation(text); if (error) setError(null); }}
            autoCorrect={false}
            autoCapitalize="characters"
            autoComplete="off"
            editable={!busy}
            placeholder={CONFIRMATION}
            placeholderTextColor={colors.mutedForeground}
            style={[styles.input, { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.card, opacity: busy ? 0.6 : 1 }]}
          />
        </View>
        {error ? <StateBox icon="alert-triangle" title="Request not confirmed" body={error} tone="danger" /> : null}
        <ActionButton label="Delete my account" icon="user-x" variant="danger" loading={busy} disabled={!canSubmit} onPress={() => void submit()} />
        <ActionButton label="Cancel" variant="outline" disabled={busy} onPress={leave} />
      </>
    );
  }

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : Platform.OS === 'android' ? 'height' : undefined}>
      <Stack.Screen options={{ gestureEnabled: !busy }} />
      <ScreenShell contentStyle={styles.content}>
        <ScreenHeader eyebrow="Account" title="Delete my account" subtitle="Review carefully before submitting." />
        {body}
      </ScreenShell>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { gap: 16 },
  loading: { alignItems: 'center', gap: 12, paddingVertical: 32 },
  card: { borderWidth: 1, borderRadius: 18, padding: 16, gap: 10 },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  cardTitle: { fontFamily: 'Inter_700Bold', fontSize: 15 },
  body: { fontFamily: 'Inter_400Regular', fontSize: 14, lineHeight: 21 },
  field: { gap: 8 },
  label: { fontFamily: 'Inter_600SemiBold', fontSize: 13 },
  input: { minHeight: 52, borderWidth: 1, borderRadius: 16, paddingHorizontal: 15, fontFamily: 'Inter_700Bold', fontSize: 16, letterSpacing: 2 },
});
