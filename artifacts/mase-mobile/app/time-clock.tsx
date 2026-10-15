import { Redirect } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { CareBackButton } from '@/components/care-back-button';
import { StateBox } from '@/components/feed-state';
import { ActionButton, IconName, NoticeCard, ScreenHeader, ScreenShell, StatusPill } from '@/components/mase-ui';
import { config } from '@/config/env';
import { useColors } from '@/hooks/useColors';
import { useTimeClock } from '@/hooks/useTimeClock';
import { useApp } from '@/store/AppContext';
import { CLOCK_EVENTS, CLOCK_LABELS, type ClockEvent, type ClockEventType } from '@/types/timeClock';

const ICONS: Record<ClockEventType, IconName> = { clock_in: 'log-in', clock_out: 'log-out', break_start: 'coffee', break_end: 'play' };
const HISTORY_LIMIT = 100;

export default function TimeClockScreen() {
  const { hasSession, role, featureEnabled } = useApp();
  if (!hasSession || role !== 'staff' || config.isMockMode || !featureEnabled('staffTimeClock')) return <Redirect href="/" />;
  return <TimeClock />;
}

function formatTime(iso: string) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? 'Unknown time' : d.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}
function localDay(iso: string) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}
function reviewPill(e: ClockEvent): { label: string; tone: 'success' | 'warning' | 'neutral' | 'danger' } | null {
  const v = (e.verification_status ?? e.review_status ?? '').toLowerCase();
  if (v === 'approved') return { label: 'Approved', tone: 'success' };
  if (v === 'rejected') return { label: 'Rejected', tone: 'danger' };
  if (e.flagged) return { label: 'Flagged for review', tone: 'warning' };
  if (v) return { label: v.replaceAll('_', ' '), tone: 'neutral' };
  return null;
}

function TimeClock() {
  const colors = useColors();
  const { feed, loading, busy, outcome, refresh, punch, allowed } = useTimeClock();
  const [view, setView] = useState<'today' | 'recent'>('today');
  const snap = feed?.status === 'available' ? feed.data : null;
  const status = snap?.status ?? null;
  const latest = status?.latest_event ?? null;
  const history = snap?.history ?? null;
  const today = status ? localDay(status.server_time) : null;
  const shown = useMemo(() => {
    if (!history) return [];
    return view === 'recent' ? history : history.filter((e) => today !== null && localDay(e.event_timestamp) === today);
  }, [history, view, today]);
  const latestPill = latest ? reviewPill(latest) : null;
  const canPunch = !!snap && !loading && busy === null;

  return (
    <ScreenShell contentStyle={styles.content}>
      <CareBackButton />
      <ScreenHeader eyebrow="Staff" title="Time clock" subtitle="Punches are recorded by MASE. Status below is confirmed by the server." />

      {feed === null ? (
        <View style={styles.gap} accessibilityLabel="Loading time clock status">
          {[120, 52, 52].map((h, i) => <View key={i} style={[styles.skeleton, { height: h, backgroundColor: colors.muted }]} />)}
        </View>
      ) : feed.status !== 'available' ? (
        <StateBox icon={feed.status === 'error' ? 'alert-triangle' : 'slash'} tone={feed.status === 'error' ? 'danger' : 'neutral'}
          title="Clock status unavailable" body={`${feed.message} Your current clock status is unknown, so punching is paused.`}
          onRetry={busy ? undefined : () => void refresh()} />
      ) : (
        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]} accessible accessibilityLabel={`Status: ${status!.status_label}`}>
          <View style={styles.row}>
            <Text style={[styles.statusLabel, { color: colors.foreground }]}>{status!.status_label}</Text>
            <StatusPill label={status!.status === 'clocked_in' ? 'On shift' : status!.status === 'on_break' ? 'On break' : 'Off shift'}
              tone={status!.status === 'clocked_in' ? 'success' : status!.status === 'on_break' ? 'warning' : 'neutral'} />
          </View>
          <Text style={[styles.body, { color: colors.mutedForeground }]}>{status!.helper_text}</Text>
          {latest ? (
            <View style={styles.gapSm}>
              <Text style={[styles.meta, { color: colors.mutedForeground }]}>
                Since {formatTime(latest.event_timestamp)} · {CLOCK_LABELS[latest.event_type]} (device local time)
              </Text>
              {latestPill ? <View style={styles.rowStart}><StatusPill label={latestPill.label} tone={latestPill.tone} /></View> : null}
              {latest.flagged && latest.flag_reason ? <Text style={[styles.meta, { color: colors.warning }]}>Review reason: {latest.flag_reason}</Text> : null}
            </View>
          ) : <Text style={[styles.meta, { color: colors.mutedForeground }]}>No latest punch returned by MASE.</Text>}
        </View>
      )}

      {busy ? <NoticeCard icon="loader" title={`Recording ${CLOCK_LABELS[busy]}...`} body="Waiting for MASE to confirm. Keep this screen open." /> : null}
      {outcome?.kind === 'saved' ? (
        <View style={styles.gapSm}>
          <NoticeCard icon="check-circle" title={`${CLOCK_LABELS[outcome.event.event_type]} recorded`}
            body={`Saved by MASE at ${formatTime(outcome.event.event_timestamp)} (device local time).`} />
          {outcome.event.flagged ? (
            <NoticeCard icon="flag" tone="warning" title="Recorded, flagged for review"
              body={`Your punch was saved, not blocked. It is flagged for supervisor review${outcome.event.flag_reason ? `: ${outcome.event.flag_reason}` : '.'}`} />
          ) : null}
        </View>
      ) : outcome?.kind === 'conflict' ? (
        <NoticeCard icon="alert-circle" tone="warning" title="Punch not recorded"
          body={`${outcome.message} Allowed now: ${outcome.allowed.length ? outcome.allowed.map((a) => CLOCK_LABELS[a]).join(', ') : 'none'}.`} />
      ) : outcome?.kind === 'error' ? (
        <NoticeCard icon="x-circle" tone="warning" title="Punch not confirmed"
          body={`${outcome.message} MASE did not confirm this punch. Refresh to check your status before trying again.`} />
      ) : null}

      <View style={styles.grid}>
        {CLOCK_EVENTS.map((type) => (
          <View key={type} style={styles.cell}>
            <ActionButton label={CLOCK_LABELS[type]} icon={ICONS[type]}
              variant={type === 'clock_in' || type === 'clock_out' ? 'primary' : 'secondary'}
              loading={busy === type} disabled={!canPunch || !allowed.includes(type)} onPress={() => void punch(type)} />
          </View>
        ))}
      </View>
      <ActionButton label={loading ? 'Refreshing' : 'Refresh status'} icon="refresh-cw" variant="outline"
        disabled={busy !== null || loading} onPress={() => void refresh()} />

      <NoticeCard icon="map-pin" title="Location on punch only"
        body="Location is requested only when you tap a punch button, using your phone's standard permission prompt. If it is denied or unavailable, MASE still records the punch and flags it for review." />

      {snap ? (
        <View style={styles.gap}>
          <View style={styles.row}>
            <Text style={[styles.section, { color: colors.foreground }]}>History</Text>
            <View style={[styles.toggle, { borderColor: colors.border }]} accessibilityRole="tablist">
              {(['today', 'recent'] as const).map((v) => (
                <Pressable key={v} accessibilityRole="tab" accessibilityState={{ selected: view === v }} testID={`history-${v}`}
                  onPress={() => setView(v)} style={[styles.tab, view === v && { backgroundColor: colors.primary }]}>
                  <Text style={[styles.tabText, { color: view === v ? colors.primaryForeground : colors.mutedForeground }]}>{v === 'today' ? 'Today' : 'Recent'}</Text>
                </Pressable>
              ))}
            </View>
          </View>
          <Text style={[styles.meta, { color: colors.mutedForeground }]}>
            {view === 'today' ? 'Today is based on your device local date and time.' : 'All punches returned by MASE, shown in device local time.'}
          </Text>
          {history === null ? (
            <NoticeCard icon="alert-triangle" tone="warning" title="History unavailable"
              body={`${snap.historyError ?? 'Punch history could not be loaded.'} This does not mean you have no punches.`} />
          ) : shown.length === 0 ? (
            <StateBox icon="clock" title={view === 'today' ? 'No punches today' : 'No recent punches'} body="Punches confirmed by MASE will appear here." />
          ) : (
            <View style={[styles.card, styles.list, { backgroundColor: colors.card, borderColor: colors.border }]}>
              {shown.map((e, i) => {
                const pill = reviewPill(e);
                return (
                  <View key={e.id} style={[styles.item, i > 0 && { borderTopWidth: 1, borderTopColor: colors.border }]}>
                    <View style={styles.row}>
                      <Text style={[styles.itemTitle, { color: colors.foreground }]}>{CLOCK_LABELS[e.event_type]}</Text>
                      {pill ? <StatusPill label={pill.label} tone={pill.tone} /> : null}
                    </View>
                    <Text style={[styles.meta, { color: colors.mutedForeground }]}>{formatTime(e.event_timestamp)}</Text>
                    {e.flagged ? <Text style={[styles.meta, { color: colors.warning }]}>Review reason: {e.flag_reason ?? 'Not provided'}</Text> : null}
                  </View>
                );
              })}
            </View>
          )}
          {history && history.length >= HISTORY_LIMIT ? (
            <Text style={[styles.meta, { color: colors.mutedForeground }]}>Showing the latest {HISTORY_LIMIT} punches returned by MASE. Older punches are not included.</Text>
          ) : null}
        </View>
      ) : null}
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  content: { gap: 16 },
  gap: { gap: 12 },
  gapSm: { gap: 8 },
  skeleton: { borderRadius: 18, opacity: 0.7 },
  card: { borderWidth: 1, borderRadius: 22, padding: 18, gap: 10 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  rowStart: { flexDirection: 'row' },
  statusLabel: { fontSize: 24, lineHeight: 30, fontFamily: 'Inter_700Bold', flex: 1 },
  body: { fontSize: 15, lineHeight: 22, fontFamily: 'Inter_400Regular' },
  meta: { fontSize: 13, lineHeight: 18, fontFamily: 'Inter_500Medium' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  cell: { flexBasis: '47%', flexGrow: 1 },
  section: { fontSize: 18, fontFamily: 'Inter_700Bold' },
  toggle: { flexDirection: 'row', borderWidth: 1, borderRadius: 12, padding: 3 },
  tab: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 9, minHeight: 32, justifyContent: 'center' },
  tabText: { fontSize: 13, fontFamily: 'Inter_600SemiBold' },
  list: { padding: 0, gap: 0 },
  item: { padding: 15, gap: 4 },
  itemTitle: { fontSize: 15, fontFamily: 'Inter_700Bold' },
});
