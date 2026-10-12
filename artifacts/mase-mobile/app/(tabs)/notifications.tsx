import React from 'react';
import { StyleSheet } from 'react-native';
import { StateBox } from '@/components/feed-state';
import { NoticeCard, ScreenHeader, ScreenShell } from '@/components/mase-ui';
import { StaffAlerts } from '@/components/staff-alerts';
import { config } from '@/config/env';
import { useApp } from '@/store/AppContext';

export default function NotificationsScreen() {
  const { role } = useApp();
  const isStaff = role === 'staff';

  return (
    <ScreenShell contentStyle={styles.content}>
      <ScreenHeader
        eyebrow={isStaff ? 'Staff only' : undefined}
        title={isStaff ? 'Alerts' : 'Notifications'}
        subtitle={isStaff ? 'Operational alerts from MASE EMR.' : 'Updates from your MASE care experience.'}
      />
      {config.isMockMode ? <NoticeCard icon="eye" tone="warning" title="Preview data" body={`Mock mode is on. Previewing the ${isStaff ? 'staff' : 'patient'} view; alerts shown are preview only.`} /> : null}
      {isStaff ? (
        <StaffAlerts />
      ) : (
        <StateBox icon="lock" title="Staff alerts only" body="This alert feed is for clinic staff. Patient notifications are not available in the mobile app yet. Your care team will contact you through MASE." />
      )}
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  content: { gap: 20 },
});
