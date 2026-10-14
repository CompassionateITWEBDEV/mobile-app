import { Feather } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React from 'react';
import { Alert, Platform, StyleSheet, Text, View } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { useColors } from '@/hooks/useColors';
import { ActionButton, BrandMark, DevBanner, ScreenHeader, ScreenShell } from '@/components/mase-ui';
import { config } from '@/config/env';
import { StateBox } from '@/components/feed-state';
import { useOperationalFeed } from '@/hooks/useOperationalFeed';
import { loadAccountDeletionEligibility } from '@/services/accountDeletion';
import { useApp } from '@/store/AppContext';

export default function ProfileScreen() {
  const colors = useColors();
  const router = useRouter();
  const { role, profile, hasSession, setRole, endSession, featureEnabled } = useApp();
  const isStaff = role === 'staff';
  const livePatient = !config.isMockMode && hasSession && role === 'patient' && featureEnabled('accountDeletion');
  const { feed: deletionFeed, loading: deletionLoading, refresh: refreshDeletion } = useOperationalFeed(loadAccountDeletionEligibility, livePatient);
  const canDelete = livePatient && deletionFeed?.status === 'available' && deletionFeed.data.eligible === true;
  const deletionNotice = livePatient && deletionFeed && deletionFeed.status !== 'available' ? deletionFeed : null;

  const switchRole = async () => {
    const nextRole = isStaff ? 'patient' : 'staff';
    await setRole(nextRole);
    Alert.alert('Development role changed', `You are now previewing the ${nextRole} experience.`);
  };

  const signOut = async () => {
    try {
      await endSession();
      if (Platform.OS !== 'web') await SecureStore.setItemAsync('mase-session-state', 'signed-out');
      Alert.alert('Session ended', 'Your secure session has been cleared from this device.');
    } catch {
      Alert.alert('Session ended', 'Clinical data was cleared from the app, but secure storage cleanup must be retried.');
    }
  };

  return (
    <ScreenShell contentStyle={styles.content}>
      {config.isMockMode ? <DevBanner /> : null}
      <ScreenHeader title="Profile" subtitle="Your MASE Mobile session and preferences." />
      <View style={[styles.profileCard, { backgroundColor: colors.navy }]}>
        <BrandMark size={52} />
        <View style={styles.profileCopy}>
          <Text style={[styles.profileName, { color: colors.card }]}>{profile.firstName}</Text>
          <Text style={[styles.profileOrg, { color: colors.accent }]}>{profile.organizationLabel}</Text>
        </View>
        <Text style={[styles.roleLabel, { color: colors.accent }]}>{role.toUpperCase()}</Text>
      </View>
      <View style={styles.section}>
        <Text style={[styles.sectionTitle, { color: colors.foreground }]}>Security</Text>
        <View style={[styles.setting, { backgroundColor: colors.card, borderColor: colors.border }]}><Feather name="lock" size={18} color={colors.primary} /><Text style={[styles.settingText, { color: colors.foreground }]}>{Platform.OS === 'web' ? 'In-memory session' : 'Secure session storage'}</Text><Text style={[styles.settingValue, { color: colors.success }]}>{config.isMockMode ? 'Preview' : hasSession ? 'Active' : 'Inactive'}</Text></View>
        {Platform.OS === 'web' && !config.isMockMode ? <Text style={[styles.sectionBody, { color: colors.mutedForeground }]}>Your session stays in this page only. Reloading or closing it requires signing in again.</Text> : null}
        <View style={[styles.setting, { backgroundColor: colors.card, borderColor: colors.border }]}><Feather name="shield" size={18} color={colors.primary} /><Text style={[styles.settingText, { color: colors.foreground }]}>MASE authorization</Text><Text style={[styles.settingValue, { color: colors.success }]}>Server-led</Text></View>
      </View>
      {config.isMockMode ? (
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: colors.foreground }]}>Preview tools</Text>
          <Text style={[styles.sectionBody, { color: colors.mutedForeground }]}>This switch only previews role-based screens. A live MASE session always supplies the role and permissions.</Text>
          <ActionButton label={`Preview as ${isStaff ? 'patient' : 'staff'}`} icon="repeat" variant="secondary" onPress={() => void switchRole()} />
        </View>
      ) : null}
      {canDelete ? (
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: colors.foreground }]}>Account</Text>
          <Text style={[styles.sectionBody, { color: colors.mutedForeground }]}>Request deletion of your self-signup MASE Mobile account. You will review exactly what happens before anything is submitted.</Text>
          <ActionButton label="Delete my account" icon="user-x" variant="danger" onPress={() => router.push('/delete-account')} />
        </View>
      ) : deletionNotice ? (
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: colors.foreground }]}>Account</Text>
          <StateBox
            icon={deletionNotice.status === 'error' ? 'alert-triangle' : 'slash'}
            title="Account deletion availability"
            body={deletionNotice.message}
            tone={deletionNotice.status === 'error' ? 'danger' : 'neutral'}
            onRetry={deletionLoading ? undefined : () => void refreshDeletion()}
          />
        </View>
      ) : null}
      <ActionButton label="Sign out" icon="log-out" variant="outline" onPress={() => void signOut()} />
      <Text style={[styles.version, { color: colors.mutedForeground }]}>MASE Mobile · Secure companion · {config.environment}</Text>
      {config.isMockMode ? <Text style={[styles.link, { color: colors.primary }]} onPress={() => router.push('/notifications')}>Review notifications</Text> : null}
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  content: { gap: 20 },
  profileCard: { padding: 20, borderRadius: 24, flexDirection: 'row', alignItems: 'center', gap: 14 },
  profileCopy: { flex: 1, gap: 4 },
  profileName: { fontFamily: 'Inter_700Bold', fontSize: 21 },
  profileOrg: { fontFamily: 'Inter_400Regular', fontSize: 13 },
  roleLabel: { fontFamily: 'Inter_700Bold', fontSize: 10, letterSpacing: 1.1 },
  section: { gap: 10 },
  sectionTitle: { fontFamily: 'Inter_700Bold', fontSize: 16 },
  sectionBody: { fontFamily: 'Inter_400Regular', fontSize: 13, lineHeight: 19 },
  setting: { minHeight: 54, borderRadius: 16, borderWidth: 1, paddingHorizontal: 15, gap: 11, flexDirection: 'row', alignItems: 'center' },
  settingText: { flex: 1, fontFamily: 'Inter_500Medium', fontSize: 13 },
  settingValue: { fontFamily: 'Inter_700Bold', fontSize: 11 },
  version: { textAlign: 'center', fontFamily: 'Inter_400Regular', fontSize: 11 },
  link: { textAlign: 'center', fontFamily: 'Inter_600SemiBold', fontSize: 13 },
});