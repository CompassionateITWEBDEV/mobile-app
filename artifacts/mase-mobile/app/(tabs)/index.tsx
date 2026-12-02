import { Feather } from '@expo/vector-icons';
import { Href, useRouter } from 'expo-router';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useColors } from '@/hooks/useColors';
import { ActionButton, BrandMark, DevBanner, FeatureCard, NoticeCard, ScreenShell, ScreenHeader, StatusPill } from '@/components/mase-ui';
import { CareAlertBanner } from '@/components/care-alert-banner';
import { isDevelopmentMockMode, useApp } from '@/store/AppContext';

export default function HomeScreen() {
  const router = useRouter();
  const colors = useColors();
  const { role, isAdmin, featureEnabled, profile, appointment, checkInStatus, takeHomeEvent, fieldVisits, devices, intake, isRefreshing, refreshData, lastError } = useApp();
  const isStaff = role === 'staff';

  return (
    <ScreenShell contentStyle={styles.content}>
      {isDevelopmentMockMode ? <DevBanner /> : null}
      <View style={styles.topRow}>
        <View style={styles.greeting}>
          <Text style={[styles.welcome, { color: colors.mutedForeground }]}>{isStaff ? 'Good morning' : 'Welcome back'}</Text>
          <Text style={[styles.name, { color: colors.foreground }]}>{profile.firstName}</Text>
        </View>
        <BrandMark />
      </View>
      {lastError ? <NoticeCard icon="wifi-off" title="MASE connection unavailable" body={lastError} tone="warning" /> : null}
      {!isDevelopmentMockMode && featureEnabled('alerts') ? <CareAlertBanner /> : null}
      {isStaff ? (
        <StaffHome router={router} fieldVisitCount={fieldVisits.length} deviceCount={devices.length} colors={colors} live={!isDevelopmentMockMode} />
      ) : (
        <PatientHome router={router} appointment={appointment} checkInStatus={checkInStatus} takeHomeAvailable={Boolean(takeHomeEvent)} intake={intake} colors={colors} live={!isDevelopmentMockMode} />
      )}
      {isAdmin && (featureEnabled('intake') || featureEnabled('checkInQueue')) ? <FeatureCard icon="shield" title="Admin" description="Review pending intake, today’s check-in queue, and alerts." onPress={() => router.push('/admin-tab' as Href)} /> : null}
      <ActionButton label="Refresh MASE data" icon="refresh-cw" variant="outline" loading={isRefreshing} onPress={() => void refreshData()} />
      <Text style={[styles.footerNote, { color: colors.mutedForeground }]}>
        {isStaff ? 'Only features authorized by MASE are shown.' : 'Your care team and MASE remain the source of truth.'}
      </Text>
    </ScreenShell>
  );
}

function PatientHome({ router, appointment, checkInStatus, takeHomeAvailable, intake, colors, live }: { router: ReturnType<typeof useRouter>; appointment: ReturnType<typeof useApp>['appointment']; checkInStatus: ReturnType<typeof useApp>['checkInStatus']; takeHomeAvailable: boolean; intake: ReturnType<typeof useApp>['intake']; colors: ReturnType<typeof useColors>; live: boolean }) {
  const { featureEnabled } = useApp();
  return (
    <>
      <ScreenHeader eyebrow="Patient companion" title="Your care, connected." subtitle="The essentials for today, kept simple." />
      {featureEnabled('appointments') ? <View style={[styles.appointmentCard, { backgroundColor: colors.navy }]}>
        <View style={styles.appointmentTop}>
          <Text style={[styles.overline, { color: colors.accent }]}>NEXT APPOINTMENT</Text>
          <StatusPill label={checkInStatus} tone={checkInStatus === 'Not Checked In' ? 'warning' : 'success'} />
        </View>
        {appointment ? (
          <>
            <Text style={[styles.appointmentTitle, { color: colors.card }]}>{appointment.title}</Text>
            <View style={styles.appointmentMeta}>
              <Feather name="calendar" size={15} color={colors.accent} />
              <Text style={[styles.appointmentMetaText, { color: colors.accent }]}>{appointment.dateLabel} · {appointment.timeLabel}</Text>
              <Feather name="map-pin" size={15} color={colors.accent} />
              <Text style={[styles.appointmentMetaText, { color: colors.accent }]}>{appointment.locationLabel}</Text>
            </View>
            {appointment.telehealthAvailable && featureEnabled('telehealth') ? (
              <ActionButton label="Open telehealth appointment" icon="video" onPress={() => router.push({ pathname: '/telehealth', params: { appointmentId: appointment.id } })} />
            ) : null}
          </>
        ) : <Text style={[styles.appointmentTitle, { color: colors.card }]}>{live ? 'No appointment loaded' : 'No appointment scheduled'}</Text>}
      </View> : null}
      <View style={styles.featureStack}>
        {featureEnabled('checkIn') ? <FeatureCard icon="check-circle" title="Check in" description="Let your care team know you’ve arrived." tint="primary" onPress={() => router.push('/check-in')} badge={checkInStatus === 'Not Checked In' ? 'Ready' : 'Checked in'} /> : null}
         {!live && intake ? (
           <FeatureCard icon="file-text" title="Admission intake" description={`${intake.completionPercentage}% complete · ${intake.dueLabel ?? 'Assigned by MASE'}`} tint="primary" onPress={() => router.push('/intake' as Href)} badge={intake.status === 'submitted' ? 'Review' : intake.status === 'not-started' ? 'Start' : 'Resume'} />
        ) : null}
         {featureEnabled('intake') ? <FeatureCard icon="edit-3" title="Bio-Psycho-Social assessment" description="Save a private draft about your life, health, culture, mood, and coping." tint="coral" onPress={() => router.push('/intake')} badge="Draft" /> : null}
         {!live ? <FeatureCard icon="package" title="Take-home" description={takeHomeAvailable ? 'Your verification is ready to begin.' : 'No verification currently available.'} tint="coral" onPress={() => router.push('/take-home')} badge={takeHomeAvailable ? 'Available' : undefined} /> : null}
         {live && featureEnabled('takehome') ? <FeatureCard icon="package" title="Take-home" description="Verify a take-home dose with MASE." tint="coral" onPress={() => router.push('/take-home')} /> : null}
         {live ? <FeatureCard icon="users" title="Group activities" description="Join your counselor’s activity with a nickname, in person or during telehealth." tint="primary" onPress={() => router.push('/group-activity' as Href)} /> : null}
         {live && featureEnabled('consents') ? <FeatureCard icon="phone-call" title="Eva" description="Call the MASE voice assistant. Not for emergencies." tint="navy" onPress={() => router.push('/eva' as Href)} /> : null}
         {appointment?.telehealthAvailable && featureEnabled('telehealth') ? <FeatureCard icon="video" title="Telehealth" description="Open your assigned MASE visit." tint="navy" onPress={() => router.push({ pathname: '/telehealth', params: { appointmentId: appointment.id } })} /> : null}
      </View>
    </>
  );
}

function StaffHome({ router, fieldVisitCount, deviceCount, colors, live }: { router: ReturnType<typeof useRouter>; fieldVisitCount: number; deviceCount: number; colors: ReturnType<typeof useColors>; live: boolean }) {
  const { featureEnabled } = useApp();
  return (
    <>
      <ScreenHeader eyebrow="Staff companion" title="Ready when you are." subtitle="A focused bridge to the MASE workflows you’re authorized to use." />
      <View style={[styles.staffHero, { backgroundColor: colors.secondary }]}>
        <View style={[styles.staffHeroIcon, { backgroundColor: colors.primary }]}><Feather name="shield" size={22} color={colors.primaryForeground} /></View>
        <View style={styles.staffHeroCopy}><Text style={[styles.staffHeroTitle, { color: colors.foreground }]}>MASE access is active</Text><Text style={[styles.staffHeroBody, { color: colors.mutedForeground }]}>Permissions are supplied by your organization.</Text></View>
      </View>
      <View style={styles.featureStack}>
        {featureEnabled('evv') ? <FeatureCard icon="map-pin" title="Field visits" description={`${fieldVisitCount} assigned visit${fieldVisitCount === 1 ? '' : 's'} from MASE.`} onPress={() => router.push('/field-visits')} /> : null}
        {live && featureEnabled('staffTimeClock') ? <FeatureCard icon="clock" title="Time clock" description="Clock in, manage breaks, and review your punches." onPress={() => router.push('/time-clock' as Href)} /> : null}
        {featureEnabled('devices') ? <FeatureCard icon="radio" title="Smart glasses" description={live ? 'View device registrations and connection status from MASE EMR.' : `${deviceCount} preview wearable${deviceCount === 1 ? '' : 's'}.`} tint="navy" onPress={() => router.push('/devices')} /> : null}
        {featureEnabled('messages') ? <FeatureCard icon="message-circle" title="Messages" description="Secure conversations with patients and your care team." onPress={() => router.push('/messages')} /> : null}
        {featureEnabled('alerts') ? <FeatureCard icon="bell" title="Alerts" description="Care alerts and operational alerts from MASE." tint="coral" onPress={() => router.push('/notifications')} /> : null}
        {featureEnabled('telehealth') ? <FeatureCard icon="video" title="Telehealth" description="Join an authorized MASE visit." tint="navy" onPress={() => router.push('/telehealth')} /> : null}
         {live && featureEnabled('consents') ? <FeatureCard icon="phone-call" title="Eva" description="Call the staff Eva line. Not for emergencies." tint="primary" onPress={() => router.push('/eva' as Href)} /> : null}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  content: { gap: 18 },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  greeting: { gap: 2 },
  welcome: { fontSize: 14, fontFamily: 'Inter_500Medium' },
  name: { fontSize: 24, fontFamily: 'Inter_700Bold' },
  appointmentCard: { borderRadius: 24, padding: 20, gap: 15 },
  appointmentTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  overline: { fontSize: 10, fontFamily: 'Inter_700Bold', letterSpacing: 1.2 },
  appointmentTitle: { fontSize: 22, fontFamily: 'Inter_700Bold' },
  appointmentMeta: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, alignItems: 'center' },
  appointmentMetaText: { fontSize: 12, fontFamily: 'Inter_500Medium', marginRight: 4 },
  featureStack: { gap: 11 },
  staffHero: { borderRadius: 24, padding: 18, flexDirection: 'row', gap: 14, alignItems: 'center' },
  staffHeroIcon: { width: 46, height: 46, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  staffHeroCopy: { flex: 1, gap: 3 },
  staffHeroTitle: { fontFamily: 'Inter_700Bold', fontSize: 16 },
  staffHeroBody: { fontFamily: 'Inter_400Regular', fontSize: 13, lineHeight: 19 },
  footerNote: { textAlign: 'center', fontSize: 12, lineHeight: 18, fontFamily: 'Inter_400Regular', paddingHorizontal: 18 },
});
