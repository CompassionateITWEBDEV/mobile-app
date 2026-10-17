import React from 'react';
import { Redirect, useLocalSearchParams } from 'expo-router';
import { config } from '@/config/env';
import { useApp } from '@/store/AppContext';
import GroupActivitiesScreen from '@/components/group-activities-screen';

export default function GroupActivityRoute() {
  const { hasSession, role } = useApp();
  const params = useLocalSearchParams<{ joinCode?: string; activity?: string }>();
  if (!hasSession || role !== 'patient' || config.isMockMode) return <Redirect href="/" />;
  const initialInput = typeof params.joinCode === 'string' ? params.joinCode :
    typeof params.activity === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(params.activity)
      ? `https://mase-emr.com/patient-portal/group-activity?activity=${encodeURIComponent(params.activity)}` : '';
  return <GroupActivitiesScreen initialInput={initialInput} />;
}
