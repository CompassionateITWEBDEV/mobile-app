import React, { useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet } from 'react-native';
import { CareAlertsSection } from '@/components/care-alerts';
import { ActionButton, NoticeCard, ScreenHeader, ScreenShell } from '@/components/mase-ui';
import { StaffAlerts } from '@/components/staff-alerts';
import { config } from '@/config/env';
import { enableCarePush } from '@/services/carePush';
import { subscribeToSession } from '@/services/session';
import { useApp } from '@/store/AppContext';

export default function NotificationsScreen() {
  const { role, featureEnabled } = useApp();
  const isStaff = role === 'staff';

  return (
    <ScreenShell contentStyle={styles.content}>
      <ScreenHeader
        eyebrow={isStaff ? 'Staff' : undefined}
        title={isStaff ? 'Alerts' : 'Notifications'}
        subtitle={isStaff ? 'Care alerts and operational alerts from MASE EMR.' : 'Care alerts from your MASE care team.'}
      />
      {config.isMockMode ? <NoticeCard icon="eye" tone="warning" title="Preview data" body={`Mock mode is on. Previewing the ${isStaff ? 'staff' : 'patient'} view; care alerts require a live MASE connection.`} /> : null}
      {!config.isMockMode && featureEnabled('pushDevices') ? <PushToggle /> : null}
      <CareAlertsSection />
      {isStaff ? <StaffAlerts /> : null}
    </ScreenShell>
  );
}

function PushToggle() {
  const [state, setState] = useState<{ kind: 'idle' | 'busy' | 'on' } | { kind: 'error'; message: string }>({ kind: 'idle' });
  const epoch = useRef(0);
  useEffect(() => subscribeToSession((s) => { if (!s) { epoch.current += 1; setState({ kind: 'idle' }); } }), []);
  if (Platform.OS === 'web') return <NoticeCard icon="smartphone" title="Push alerts need the mobile app" body="Alert notifications can only be enabled on an iOS or Android device." />;
  const enable = async () => {
    if (state.kind === 'busy') return;
    const mine = ++epoch.current;
    setState({ kind: 'busy' });
    const r = await enableCarePush();
    if (mine !== epoch.current) return;
    setState(r.status === 'available' ? { kind: 'on' } : { kind: 'error', message: r.message });
  };
  if (state.kind === 'on') return <NoticeCard icon="bell" title="Push alerts on" body="You will get a notice that a new alert exists. Details stay in the app." />;
  return (
    <>
      <ActionButton label="Enable care alert notifications" icon="bell" variant="outline" loading={state.kind === 'busy'} onPress={() => void enable()} />
      {state.kind === 'error' ? <NoticeCard icon="alert-circle" tone="warning" title="Notifications not enabled" body={state.message} /> : null}
    </>
  );
}

const styles = StyleSheet.create({
  content: { gap: 20 },
});
