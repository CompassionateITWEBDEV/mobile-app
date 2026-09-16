import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { Platform } from 'react-native';
import { config } from '@/config/env';
import { maseApi } from '@/services/maseApi';
import type {
  Appointment,
  AppNotification,
  CheckInStatus,
  ConversationMessage,
  DeviceRecord,
  FieldVisit,
  TakeHomeEvent,
  UserProfile,
  UserRole,
} from '@/types/mase';

interface AppContextValue {
  hydrated: boolean;
  role: UserRole;
  profile: UserProfile;
  appointment: Appointment | null;
  checkInStatus: CheckInStatus;
  takeHomeEvent: TakeHomeEvent | null;
  messages: ConversationMessage[];
  notifications: AppNotification[];
  fieldVisits: FieldVisit[];
  devices: DeviceRecord[];
  isRefreshing: boolean;
  lastError: string | null;
  setRole: (role: UserRole) => Promise<void>;
  refreshData: () => Promise<void>;
  checkIn: () => Promise<void>;
  sendMessage: (body: string) => Promise<void>;
  validateTakeHome: (code: string) => Promise<'Verified' | 'Wrong Bottle' | 'Bottle Not Assigned'>;
  completeIdentityCheck: () => Promise<'Verified' | 'Identity Verification Failed'>;
  startFieldVisit: (visitId: string) => Promise<void>;
  completeFieldVisit: (visitId: string, notes: string) => Promise<void>;
  markNotificationRead: (id: string) => void;
}

const defaultProfile: UserProfile = {
  firstName: 'Jordan',
  role: 'patient',
  organizationLabel: 'MASE Behavioral Health',
  permissions: [],
};

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [hydrated, setHydrated] = useState(false);
  const [role, setRoleState] = useState<UserRole>('patient');
  const [profile, setProfile] = useState<UserProfile>(defaultProfile);
  const [appointment, setAppointment] = useState<Appointment | null>(null);
  const [checkInStatus, setCheckInStatus] = useState<CheckInStatus>('Not Checked In');
  const [takeHomeEvent, setTakeHomeEvent] = useState<TakeHomeEvent | null>(null);
  const [messages, setMessages] = useState<ConversationMessage[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [fieldVisits, setFieldVisits] = useState<FieldVisit[]>([]);
  const [devices, setDevices] = useState<DeviceRecord[]>([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [lastError, setLastError] = useState<string | null>(null);

  const refreshDataForRole = async (selectedRole: UserRole) => {
    setIsRefreshing(true);
    setLastError(null);
    try {
      const nextProfile = await maseApi.getProfile();
      const effectiveProfile = { ...nextProfile, role: selectedRole };
      setProfile(effectiveProfile);
      const nextAppointment = await maseApi.getNextAppointment();
      setAppointment(nextAppointment);
      if (nextAppointment) setCheckInStatus(await maseApi.getCheckInStatus(nextAppointment.id));
      setTakeHomeEvent(await maseApi.getTakeHomeEvent());
      setMessages(await maseApi.getMessages());
      setNotifications(await maseApi.getNotifications());
      setFieldVisits(await maseApi.getFieldVisits());
      setDevices(await maseApi.getDevices());
    } catch (error) {
      setLastError(error instanceof Error ? error.message : 'Unable to refresh MASE data.');
    } finally {
      setIsRefreshing(false);
    }
  };

  const refreshData = () => refreshDataForRole(role);

  useEffect(() => {
    const bootstrap = async () => {
      const savedRole = await AsyncStorage.getItem('mase-demo-role');
      const secureSession = Platform.OS === 'web' ? null : await SecureStore.getItemAsync('mase-session-state');
      if (secureSession === 'signed-out' && Platform.OS !== 'web') {
        await SecureStore.deleteItemAsync('mase-session-state');
      }
      const initialRole = savedRole === 'staff' ? 'staff' : 'patient';
      setRoleState(initialRole);
      await refreshDataForRole(initialRole);
      setHydrated(true);
    };
    void bootstrap();
  }, []);

  const setRole = async (nextRole: UserRole) => {
    if (nextRole === role) return;
    setRoleState(nextRole);
    setProfile((current) => ({ ...current, role: nextRole }));
    await AsyncStorage.setItem('mase-demo-role', nextRole);
  };

  const checkIn = async () => {
    if (!appointment) return;
    setCheckInStatus(await maseApi.submitCheckIn(appointment.id));
  };

  const sendMessage = async (body: string) => {
    if (!body.trim()) return;
    const sent = await maseApi.sendMessage(body.trim());
    setMessages((current) => [...current, sent]);
  };

  const validateTakeHome = async (code: string) => {
    if (!takeHomeEvent) return 'Wrong Bottle' as const;
    return maseApi.validateTakeHomeCode(takeHomeEvent.id, code);
  };

  const completeIdentityCheck = async () => {
    if (!takeHomeEvent) return 'Identity Verification Failed' as const;
    const result = await maseApi.submitIdentityVerification(takeHomeEvent.id);
    if (result === 'Verified') setTakeHomeEvent(null);
    return result;
  };

  const startFieldVisit = async (visitId: string) => {
    const updated = await maseApi.startFieldVisit(visitId);
    setFieldVisits((current) => current.map((visit) => (visit.id === visitId ? updated : visit)));
  };

  const completeFieldVisit = async (visitId: string, notes: string) => {
    const updated = await maseApi.completeFieldVisit(visitId, notes);
    setFieldVisits((current) => current.map((visit) => (visit.id === visitId ? updated : visit)));
  };

  const markNotificationRead = (id: string) =>
    setNotifications((current) =>
      current.map((notification) => (notification.id === id ? { ...notification, read: true } : notification)),
    );

  const value = useMemo(
    () => ({
      hydrated,
      role,
      profile,
      appointment,
      checkInStatus,
      takeHomeEvent,
      messages,
      notifications,
      fieldVisits,
      devices,
      isRefreshing,
      lastError,
      setRole,
      refreshData,
      checkIn,
      sendMessage,
      validateTakeHome,
      completeIdentityCheck,
      startFieldVisit,
      completeFieldVisit,
      markNotificationRead,
    }),
    [
      hydrated,
      role,
      profile,
      appointment,
      checkInStatus,
      takeHomeEvent,
      messages,
      notifications,
      fieldVisits,
      devices,
      isRefreshing,
      lastError,
    ],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const value = useContext(AppContext);
  if (!value) throw new Error('useApp must be used inside AppProvider.');
  return value;
}

export const isDevelopmentMockMode = config.isMockMode;