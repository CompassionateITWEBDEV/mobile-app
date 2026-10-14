import { Redirect } from 'expo-router';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { FeedSection } from '@/components/feed-state';
import { ScreenHeader, ScreenShell, StatusPill } from '@/components/mase-ui';
import { StaffAlerts } from '@/components/staff-alerts';
import { useColors } from '@/hooks/useColors';
import { useOperationalFeed } from '@/hooks/useOperationalFeed';
import { loadAdminCheckIns, loadIntakeQueue } from '@/services/operationalApi';
import { useApp } from '@/store/AppContext';
import type { AdminCheckIn, AdminQueue, Feed, IntakeQueueItem } from '@/types/operations';

type Appt = AdminQueue['appointments'][number];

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

function derive<T>(feed: Feed<AdminQueue> | null, pick: (q: AdminQueue) => T[]): Feed<T[]> | null {
  if (feed === null) return null;
  if (feed.status !== 'available') return feed;
  const data = pick(feed.data);
  return Array.isArray(data) ? { status: 'available', data } : { status: 'error', message: 'MASE EMR returned an unexpected queue format.' };
}

function AdminDashboard() {
  const colors = useColors();
  const { featureEnabled } = useApp();
  const intake = useOperationalFeed(loadIntakeQueue, featureEnabled('intake'));
  const checkIns = useOperationalFeed(loadAdminCheckIns, featureEnabled('checkInQueue'));
  const card = [styles.card, { backgroundColor: colors.card, borderColor: colors.border }];
  const queueFeed = derive<AdminCheckIn>(checkIns.feed, (q) => q.queue);
  const apptFeed = derive<Appt>(checkIns.feed, (q) => q.appointments);
  const stats = checkIns.feed?.status === 'available' ? checkIns.feed.data.stats : null;
  const refreshCheckIns = () => { void checkIns.refresh(); };

  return (
    <ScreenShell contentStyle={styles.content}>
      <ScreenHeader eyebrow="Admin" title="Clinic queues" subtitle="Sourced from MASE EMR. Intake covers up to the latest 100 admissions." />

      {featureEnabled('intake') ? <FeedSection<IntakeQueueItem>
        title="Intake queue"
        icon="file-text"
        feed={intake.feed}
        loading={intake.loading}
        onRefresh={() => { void intake.refresh(); }}
        emptyTitle="No intakes awaiting review"
        emptyBody="No self-registered patients are pending review in the fetched admissions."
      >
        {(items) => items.map((item) => (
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
            {item.blockersError ? (
              <Text style={[styles.meta, { color: colors.destructive }]}>Blockers could not be loaded: {item.blockersError}</Text>
            ) : !item.blockersAvailable ? (
              <Text style={[styles.meta, { color: colors.mutedForeground }]}>Blockers unknown for this patient.</Text>
            ) : (
              <>
                <Text style={[styles.label, { color: colors.mutedForeground }]}>Blockers</Text>
                {item.blockerActions.length > 0 ? item.blockerActions.map((b, i) => (
                  <View key={`${item.id}-b-${i}`} style={styles.row}>
                    <StatusPill label={b.label} tone="danger" />
                    {b.action ? <Text style={[styles.meta, { color: colors.mutedForeground, flex: 1 }]}>Server action: {b.action}</Text> : null}
                  </View>
                )) : item.blockers.length > 0 ? (
                  <View style={styles.pills}>{item.blockers.map((b, i) => <StatusPill key={`${item.id}-l-${i}`} label={b} tone="danger" />)}</View>
                ) : (
                  <Text style={[styles.meta, { color: colors.mutedForeground }]}>No server-reported blockers.</Text>
                )}
                <Text style={[styles.label, { color: colors.mutedForeground }]}>Missing consents</Text>
                {item.missingConsents.length === 0 ? (
                  <Text style={[styles.meta, { color: colors.mutedForeground }]}>None reported.</Text>
                ) : item.missingConsents.map((c) => (
                  <View key={`${item.id}-${c.formKey}`} style={styles.row}>
                    <Text style={[styles.meta, { color: colors.foreground, flex: 1 }]}>{c.title}</Text>
                    <StatusPill label={c.required ? 'Required' : 'Not marked required'} tone={c.required ? 'danger' : 'neutral'} />
                  </View>
                ))}
              </>
            )}
          </View>
        ))}
      </FeedSection> : null}

      {stats ? (
        <View style={[card, styles.stats]}>
          {[
            ['Waiting', String(stats.totalWaiting)],
            ['Avg wait', `${stats.averageWaitTime} min`],
            ['Longest wait', `${stats.longestWaitTime} min`],
            ['Served today', String(stats.patientsServedToday)],
            ['Service rate', stats.currentServiceRate != null ? `${stats.currentServiceRate}/hr` : 'Unknown'],
            ['Est. clear', stats.estimatedClearTime || 'Unknown'],
          ].map(([k, v]) => (
            <View key={k} style={styles.stat}>
              <Text style={[styles.statValue, { color: colors.foreground }]}>{v}</Text>
              <Text style={[styles.meta, { color: colors.mutedForeground }]}>{k}</Text>
            </View>
          ))}
        </View>
      ) : null}

      {featureEnabled('checkInQueue') ? <FeedSection<AdminCheckIn>
        title="Today's check-ins"
        icon="map-pin"
        feed={queueFeed}
        loading={checkIns.loading}
        onRefresh={refreshCheckIns}
        emptyTitle="No one in the queue"
        emptyBody="MASE EMR reports no checked-in patients waiting."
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
              <View style={styles.pills}>
                <StatusPill label={`Location: ${loc.label}`} tone={loc.tone} />
                <StatusPill label={`Biometric: ${bio.label}`} tone={bio.tone} />
              </View>
            </View>
          );
        })}
      </FeedSection> : null}

      {featureEnabled('checkInQueue') ? <FeedSection<Appt>
        title="Awaiting check-in today"
        icon="calendar"
        feed={apptFeed}
        loading={checkIns.loading}
        onRefresh={refreshCheckIns}
        emptyTitle="No appointments awaiting check-in"
        emptyBody="MASE EMR reports no remaining appointments for today."
      >
        {(items) => items.map((a) => (
          <View key={a.id} style={card}>
            <View style={styles.row}>
              <Text style={[styles.name, { color: colors.foreground }]} numberOfLines={1}>{a.patientLabel}</Text>
              <StatusPill label={a.status} />
            </View>
            <Text style={[styles.meta, { color: colors.mutedForeground }]}>{a.time ?? 'Time unknown'} · {a.type}</Text>
          </View>
        ))}
      </FeedSection> : null}

      {featureEnabled('alerts') ? <StaffAlerts /> : null}
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  content: { gap: 26, maxWidth: 760, width: '100%', alignSelf: 'center' },
  card: { borderWidth: 1, borderRadius: 18, padding: 14, gap: 9 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  name: { flex: 1, fontSize: 15, fontFamily: 'Inter_700Bold' },
  position: { fontSize: 14, fontFamily: 'Inter_700Bold' },
  label: { fontSize: 11, fontFamily: 'Inter_700Bold', textTransform: 'uppercase', letterSpacing: 0.6 },
  meta: { fontSize: 12, lineHeight: 17, fontFamily: 'Inter_500Medium' },
  track: { flex: 1, height: 6, borderRadius: 3, overflow: 'hidden' },
  fill: { height: 6, borderRadius: 3 },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  stats: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 12 },
  stat: { width: '33.33%', gap: 2 },
  statValue: { fontSize: 16, fontFamily: 'Inter_700Bold' },
});
