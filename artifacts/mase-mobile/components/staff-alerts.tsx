import { Feather } from '@expo/vector-icons';
import React, { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { FeedSection } from '@/components/feed-state';
import { StatusPill } from '@/components/mase-ui';
import { useColors } from '@/hooks/useColors';
import { useOperationalFeed } from '@/hooks/useOperationalFeed';
import { loadFilteredAlerts, updateAlert } from '@/services/operationalApi';
import type { AppNotification } from '@/types/mase';
import type { AlertFilters } from '@/types/operations';

type Source = NonNullable<AlertFilters['source']> | 'all';
const sources: Array<{ key: Source; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'intake_queue', label: 'Intake' },
  { key: 'check_in', label: 'Check-in' },
  { key: 'clinical', label: 'Clinical' },
];
const icons = { appointment: 'calendar', message: 'message-circle', 'take-home': 'package', 'field-visit': 'map-pin', device: 'radio', intake: 'file-text', 'check-in': 'log-in', clinical: 'activity' } as const;

function Chip({ label, active, disabled, onPress, testID }: { label: string; active: boolean; disabled?: boolean; onPress: () => void; testID?: string }) {
  const colors = useColors();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ selected: active, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.chip, { borderColor: active ? colors.primary : colors.border, backgroundColor: active ? colors.accent : colors.card, opacity: disabled ? 0.5 : pressed ? 0.7 : 1 }]}
    >
      <Text style={[styles.chipText, { color: active ? colors.primary : colors.foreground }]}>{label}</Text>
    </Pressable>
  );
}

export function StaffAlerts({ title = 'Alerts' }: { title?: string }) {
  const colors = useColors();
  const [source, setSource] = useState<Source>('all');
  const [includeAcknowledged, setIncludeAcknowledged] = useState(false);
  const [confirming, setConfirming] = useState<string | null>(null);
  const load = useCallback(
    () => loadFilteredAlerts({ source: source === 'all' ? undefined : source, includeAcknowledged }),
    [source, includeAcknowledged],
  );
  const { feed, loading, refresh, mutate, mutationError } = useOperationalFeed(load);

  const act = (id: string, action: 'read' | 'acknowledge') => {
    setConfirming(null);
    void mutate(() => updateAlert(id, action));
  };

  return (
    <View style={styles.wrap}>
      <View style={styles.chips}>
        {sources.map((s) => (
          <Chip key={s.key} testID={`alert-source-${s.key}`} label={s.label} active={source === s.key} disabled={loading} onPress={() => { setConfirming(null); setSource(s.key); }} />
        ))}
      </View>
      <Chip testID="alert-include-acknowledged" label={includeAcknowledged ? 'Including acknowledged' : 'Active only'} active={includeAcknowledged} disabled={loading} onPress={() => { setConfirming(null); setIncludeAcknowledged((v) => !v); }} />
      {mutationError ? (
        <View style={[styles.error, { borderColor: colors.destructive, backgroundColor: colors.card }]}>
          <Feather name="alert-triangle" size={16} color={colors.destructive} />
          <Text style={[styles.meta, { color: colors.foreground, flex: 1 }]}>Action not completed. {mutationError}</Text>
        </View>
      ) : null}
      <FeedSection<AppNotification>
        title={title}
        icon="bell"
        feed={feed}
        loading={loading}
        onRefresh={() => { void refresh(); }}
        emptyTitle={includeAcknowledged ? 'No alerts' : 'No active alerts'}
        emptyBody="MASE EMR returned no alerts for this filter."
      >
        {(items) => items.map((a) => (
          <View key={a.id} style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={styles.row}>
              <View style={[styles.icon, { backgroundColor: a.read ? colors.muted : colors.accent }]}>
                <Feather name={icons[a.kind] ?? 'bell'} size={16} color={a.read ? colors.mutedForeground : colors.primary} />
              </View>
              <Text style={[styles.title, { color: colors.foreground }]}>{a.title}</Text>
            </View>
            <Text style={[styles.body, { color: colors.mutedForeground }]}>{a.body}</Text>
            <View style={styles.chips}>
              {a.priority ? <StatusPill label={`Priority: ${a.priority}`} tone={/high|urgent|critical/i.test(a.priority) ? 'danger' : 'neutral'} /> : null}
              <StatusPill label={a.read ? 'Read' : 'Unread'} tone={a.read ? 'neutral' : 'warning'} />
              {a.acknowledged != null ? <StatusPill label={a.acknowledged ? 'Acknowledged' : 'Not acknowledged'} tone={a.acknowledged ? 'success' : 'warning'} /> : null}
            </View>
            <Text style={[styles.meta, { color: colors.mutedForeground }]}>{a.timestamp}</Text>
            {confirming === a.id ? (
              <View style={[styles.confirm, { borderColor: colors.border, backgroundColor: colors.secondary }]}>
                <Text style={[styles.body, { color: colors.foreground }]}>Acknowledging dismisses this active alert for staff. It does not admit the patient or change any check-in.</Text>
                <View style={styles.chips}>
                  <Chip testID={`alert-confirm-ack-${a.id}`} label="Confirm acknowledge" active disabled={loading} onPress={() => act(a.id, 'acknowledge')} />
                  <Chip label="Cancel" active={false} disabled={loading} onPress={() => setConfirming(null)} />
                </View>
              </View>
            ) : (
              <View style={styles.chips}>
                {!a.read ? <Chip testID={`alert-read-${a.id}`} label="Mark read" active={false} disabled={loading} onPress={() => act(a.id, 'read')} /> : null}
                {a.acknowledged !== true ? <Chip testID={`alert-ack-${a.id}`} label="Acknowledge" active={false} disabled={loading} onPress={() => setConfirming(a.id)} /> : null}
              </View>
            )}
          </View>
        ))}
      </FeedSection>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 11 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 7, alignSelf: 'flex-start' },
  chipText: { fontSize: 12, fontFamily: 'Inter_600SemiBold' },
  error: { flexDirection: 'row', gap: 9, padding: 12, borderRadius: 14, borderWidth: 1, alignItems: 'center' },
  card: { borderWidth: 1, borderRadius: 18, padding: 14, gap: 9 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  icon: { width: 32, height: 32, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, fontSize: 14, fontFamily: 'Inter_700Bold' },
  body: { fontSize: 13, lineHeight: 19, fontFamily: 'Inter_400Regular' },
  meta: { fontSize: 12, lineHeight: 17, fontFamily: 'Inter_500Medium' },
  confirm: { borderWidth: 1, borderRadius: 14, padding: 12, gap: 9 },
});
