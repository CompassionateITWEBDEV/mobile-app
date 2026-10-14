import { Redirect, useLocalSearchParams } from 'expo-router';
import React, { useCallback } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { StateBox } from '@/components/feed-state';
import { ActionButton, NoticeCard, ScreenHeader, ScreenShell, StatusPill } from '@/components/mase-ui';
import { CATEGORY_LABEL, formatWhen, priorityTone } from '@/components/care-alerts';
import { config } from '@/config/env';
import { useColors } from '@/hooks/useColors';
import { useOperationalFeed } from '@/hooks/useOperationalFeed';
import { loadCareAlert, mutateCareAlert } from '@/services/careApi';
import { signalCareAlerts } from '@/services/carePush';
import { useApp } from '@/store/AppContext';
import { CareBackButton } from '@/components/care-back-button';
import { validCareAlertId } from '@/services/careContract';

export default function CareAlertScreen() {
  const { hasSession, role } = useApp();
  const params = useLocalSearchParams();
  if (!hasSession || config.isMockMode) return <Redirect href="/profile" />;
  const id = validCareAlertId(params.id) ? params.id : null;
  if (!id) return <ScreenShell><StateBox icon="alert-triangle" title="Alert unavailable" body="This alert link is not valid." /></ScreenShell>;
  return <AlertDetail id={id} staff={role === 'staff'} />;
}

function AlertDetail({ id, staff }: { id: string; staff: boolean }) {
  const colors = useColors();
  const load = useCallback(() => loadCareAlert(id), [id]);
  const { feed, loading, refresh, mutate, mutationError } = useOperationalFeed(load);
  const act = async (action: 'read' | 'acknowledge') => { await mutate(() => mutateCareAlert(id, action)); signalCareAlerts(); };

  return (
    <ScreenShell contentStyle={styles.content}>
      <CareBackButton />
      {feed === null ? (
        <View style={styles.gap}>{[60, 140].map((h) => <View key={h} style={{ height: h, borderRadius: 18, backgroundColor: colors.muted, opacity: 0.7 }} />)}</View>
      ) : feed.status !== 'available' ? (
        <StateBox icon={feed.status === 'error' ? 'alert-triangle' : 'slash'} tone={feed.status === 'error' ? 'danger' : 'neutral'}
          title="Alert unavailable" body={feed.message} onRetry={() => void refresh()} />
      ) : (
        <>
          <ScreenHeader eyebrow={CATEGORY_LABEL[feed.data.alert.category]} title={feed.data.alert.title} subtitle={formatWhen(feed.data.alert.createdAt)} />
          <View style={styles.pills}>
            <StatusPill label={feed.data.alert.priority.toUpperCase()} tone={priorityTone(feed.data.alert.priority)} />
            <StatusPill label={feed.data.alert.read ? 'Read' : 'Unread'} />
            {feed.data.alert.acknowledged ? <StatusPill label="Acknowledged" tone="success" /> : null}
          </View>
          <Text style={[styles.body, { color: colors.foreground }]}>{feed.data.alert.body}</Text>
          {feed.data.alert.dueAt ? <Text style={[styles.body, { color: colors.foreground }]}>Due: {formatWhen(feed.data.alert.dueAt)}</Text> : null}
          {mutationError ? <NoticeCard icon="alert-circle" tone="warning" title="Not updated" body={mutationError} /> : null}
          {!feed.data.alert.read ? <ActionButton label="Mark as read" icon="check" variant="outline" loading={loading} onPress={() => void act('read')} /> : null}
          {feed.data.canAcknowledge && !feed.data.alert.acknowledged ? (
            <ActionButton label="Acknowledge" icon="check-circle" loading={loading} onPress={() => void act('acknowledge')} />
          ) : null}
        </>
      )}
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  content: { gap: 16 },
  gap: { gap: 12 },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  body: { fontFamily: 'Inter_400Regular', fontSize: 15, lineHeight: 23 },
});
