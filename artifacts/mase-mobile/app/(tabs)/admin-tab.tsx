import { Redirect } from 'expo-router';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { FeedSection } from '@/components/feed-state';
import { NoticeCard, ScreenHeader, ScreenShell, StatusPill } from '@/components/mase-ui';
import { useColors } from '@/hooks/useColors';
import { useOperationalFeed } from '@/hooks/useOperationalFeed';
import { loadAdminCheckIns, loadAlerts, loadIntakeQueue } from '@/services/operationalApi';
import { useApp } from '@/store/AppContext';
import type { AppNotification } from '@/types/mase';
import type { AdminCheckIn, IntakeQueueItem } from '@/types/operations';

export default function AdminTab() {
  const { isAdmin } = useApp();
  if (!isAdmin) return <Redirect href="/" />;
  return <AdminDashboard />;
}

function triState(value: boolean | null): { label: string; tone: 'success' | 'warning' | 'neutral' } {
  if (value === true) return { label: 'Verified', tone: 'success' };
  if (value === false) return { label: 'Not verified', tone: 'warning' };
  return { label: 'Unknown', tone: 'neutral' };
}

function AdminDashboard() {
  const colors = useColors();
  const intake = useOperationalFeed(loadIntakeQueue);
  const checkIns = useOperationalFeed(loadAdminCheckIns);
  const alerts = useOperationalFeed(loadAlerts);
  const card = [styles.card, { backgroundColor: colors.card, borderColor: colors.border }];

  return (
    <ScreenShell contentStyle={styles.content}>
      <ScreenHeader eyebrow="Admin" title="Clinic queues" subtitle="Read-only views sourced from MASE EMR. Intake covers up to the latest 100 admissions." />

      <FeedSection<IntakeQueueItem>
        title="Intake queue"
        icon="file-text"
        feed={intake.feed}
        loading={intake.loading}
        onRefresh={() => { void intake.refresh(); }}
        emptyTitle="No intakes awaiting review"
        emptyBody="No self-registered patients are pending review in the fetched admissions."
      >
        {(items) => (
          <>
            <NoticeCard icon="info" title="Additional required blockers not available yet" body="MASE staff progress does not yet return computed blockers. Only blockers reported by the server are listed." />
            {items.map((item) => (
              <View key={item.id} style={card}>
                <View style={styles.row}>
                  <Text style={[styles.name, { color: colors.foreground }]} numberOfLines={1}>{item.patientLabel}</Text>
                  <StatusPill label="Pending review" tone="warning" />
                </View>
                <View style={styles.row}>
                  <View style={[styles.track, { backgroundColor: colors.muted }]}>
                    {item.progress != null ? <View style={[styles.fill, { backgroundColor: colors.primary, width: `${Math.max(0, Math.min(100, item.progress))}%` }]} /> : null}
                  </View>
                  <Text style={[styles.meta, { color: colors.mutedForeground }]}>
                    {item.progress != null && !item.progressUnavailable ? `${Math.round(item.progress)}%` : 'Progress unavailable'}
                  </Text>
                </View>
                {!item.blockersAvailable ? <Text style={[styles.meta, { color: colors.mutedForeground }]}>Additional required blockers are not available from server.</Text> : null}
                {item.blockers.length === 0 ? (
                  <Text style={[styles.meta, { color: colors.mutedForeground }]}>No server-reported blockers.</Text>
                ) : (
                  <View style={styles.blockers}>
                    {item.blockers.map((b, i) => <StatusPill key={`${item.id}-${i}`} label={b} tone="danger" />)}
                  </View>
                )}
              </View>
            ))}
          </>
        )}
      </FeedSection>

      <FeedSection<AdminCheckIn>
        title="Today's check-ins"
        icon="map-pin"
        feed={checkIns.feed}
        loading={checkIns.loading}
        onRefresh={() => { void checkIns.refresh(); }}
        emptyTitle="No check-ins today"
        emptyBody="No patients have checked in yet today."
      >
        {(items) => items.map((c) => {
          const loc = triState(c.locationVerified);
          const bio = triState(c.biometricVerified);
          return (
            <View key={c.id} style={card}>
              <View style={styles.row}>
                <Text style={[styles.position, { color: colors.primary }]}>#{c.queuePosition}</Text>
                <Text style={[styles.name, { color: colors.foreground }]} numberOfLines={1}>{c.patientLabel}</Text>
                <StatusPill label={c.status} />
              </View>
              <Text style={[styles.meta, { color: colors.mutedForeground }]}>Checked in {c.checkInTime}</Text>
              <View style={styles.blockers}>
                <StatusPill label={`Location: ${loc.label}`} tone={loc.tone} />
                <StatusPill label={`Biometric: ${bio.label}`} tone={bio.tone} />
              </View>
            </View>
          );
        })}
      </FeedSection>

      <FeedSection<AppNotification>
        title="Alerts"
        icon="bell"
        feed={alerts.feed}
        loading={alerts.loading}
        onRefresh={() => { void alerts.refresh(); }}
        emptyTitle="No active alerts"
        emptyBody="MASE EMR has no alerts right now."
      >
        {(items) => items.map((a) => (
          <View key={a.id} style={card}>
            <View style={styles.row}>
              <Text style={[styles.name, { color: colors.foreground }]} numberOfLines={1}>{a.title}</Text>
              {!a.read ? <StatusPill label="New" /> : null}
            </View>
            <Text style={[styles.meta, { color: colors.mutedForeground }]}>{a.body}</Text>
            <Text style={[styles.meta, { color: colors.mutedForeground }]}>{a.timestamp}</Text>
          </View>
        ))}
      </FeedSection>
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  content: { gap: 26, maxWidth: 760, width: '100%', alignSelf: 'center' },
  card: { borderWidth: 1, borderRadius: 18, padding: 14, gap: 9 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  name: { flex: 1, fontSize: 15, fontFamily: 'Inter_700Bold' },
  position: { fontSize: 14, fontFamily: 'Inter_700Bold' },
  meta: { fontSize: 12, lineHeight: 17, fontFamily: 'Inter_500Medium' },
  track: { flex: 1, height: 6, borderRadius: 3, overflow: 'hidden' },
  fill: { height: 6, borderRadius: 3 },
  blockers: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
});
