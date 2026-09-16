import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { config } from '@/config/env';
import { maseApi } from '@/services/maseApi';
import { subscribeToSession } from '@/services/session';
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
  PatientIntake,
  IntakeAnswerMap,
  IntakeMutationResult,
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
  intake: PatientIntake | null;
  isRefreshing: boolean;
  lastError: string | null;
  setRole: (role: UserRole) => Promise<void>;
  refreshData: () => Promise<void>;
  checkIn: () => Promise<void>;
  sendMessage: (body: string) => Promise<void>;
  validateTakeHome: (code: string) => Promise<'Verified' | 'Wrong Bottle' | 'Bottle Not Assigned'>;
  completeIdentityCheck: () => Promise<'Verified' | 'Identity Verification Failed'>;
  startFieldVisit: (visitId: string, location?: { latitude: number; longitude: number }) => Promise<void>;
  completeFieldVisit: (visitId: string, notes: string) => Promise<void>;
  markNotificationRead: (id: string) => Promise<void>;
  refreshCheckInStatus: () => Promise<void>;
  saveIntakeDraft: (answers: IntakeAnswerMap) => Promise<IntakeMutationResult>;
  submitIntake: (answers: IntakeAnswerMap) => Promise<IntakeMutationResult>;
  endSession: () => Promise<void>;
}

const defaultProfile: UserProfile = {
  firstName: 'Signed out',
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
  const [intake, setIntake] = useState<PatientIntake | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [lastError, setLastError] = useState<string | null>(null);
  const sessionGeneration = useRef(0);

  const purgeClinicalState = () => {
    setProfile(defaultProfile);
    setAppointment(null);
    setCheckInStatus('Not Checked In');
    setTakeHomeEvent(null);
    setMessages([]);
    setNotifications([]);
    setFieldVisits([]);
    setDevices([]);
    setIntake(null);
    setIsRefreshing(false);
  };

  const refreshDataForRole = async (selectedRole: UserRole) => {
    const generation = sessionGeneration.current;
    setIsRefreshing(true);
    setLastError(null);
    try {
      const nextProfile = await maseApi.getProfile();
      const effectiveProfile = config.isMockMode ? { ...nextProfile, role: selectedRole } : nextProfile;
      const effectiveRole = effectiveProfile.role;
      const [nextAppointment, nextTakeHomeEvent, nextMessages, nextNotifications, nextFieldVisits, nextDevices, nextIntake] =
        await Promise.all([
          maseApi.getNextAppointment(),
          maseApi.getTakeHomeEvent(),
          maseApi.getMessages(),
          maseApi.getNotifications(),
          maseApi.getFieldVisits(),
          maseApi.getDevices(),
          effectiveRole === 'patient' ? maseApi.getIntake() : Promise.resolve(null),
        ]);
      const nextCheckInStatus = nextAppointment
        ? await maseApi.getCheckInStatus(nextAppointment.id)
        : 'Not Checked In';
      if (generation !== sessionGeneration.current) return;
      setProfile(effectiveProfile);
      setRoleState(effectiveRole);
      setAppointment(nextAppointment);
      setCheckInStatus(nextCheckInStatus);
      setTakeHomeEvent(nextTakeHomeEvent);
      setMessages(nextMessages);
      setNotifications(nextNotifications);
      setFieldVisits(nextFieldVisits);
      setDevices(nextDevices);
      setIntake(nextIntake);
    } catch (error) {
      if (generation === sessionGeneration.current) {
        setLastError(error instanceof Error ? error.message : 'Unable to refresh MASE data.');
      }
    } finally {
      if (generation === sessionGeneration.current) setIsRefreshing(false);
    }
  };

  const refreshData = () => refreshDataForRole(role);

  useEffect(() => {
    return subscribeToSession((hasSession) => {
      if (!hasSession) {
        sessionGeneration.current += 1;
        if (!config.isMockMode) purgeClinicalState();
      }
    });
  }, []);

  useEffect(() => {
    const bootstrap = async () => {
      const savedRole = await AsyncStorage.getItem('mase-demo-role');
      if (Platform.OS !== 'web' && (await SecureStore.getItemAsync('mase-session-state')) === 'signed-out') {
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
    const generation = sessionGeneration.current;
    const nextIntake = nextRole === 'patient' ? await maseApi.getIntake() : null;
    if (generation !== sessionGeneration.current) return;
    setRoleState(nextRole);
    setProfile((current) => ({ ...current, role: nextRole }));
    setIntake(nextIntake);
    await AsyncStorage.setItem('mase-demo-role', nextRole);
  };

  const checkIn = async () => {
    if (!appointment) return;
    const generation = sessionGeneration.current;
    const status = await maseApi.submitCheckIn(appointment.id);
    if (generation === sessionGeneration.current) setCheckInStatus(status);
  };

  const refreshCheckInStatus = async () => {
    if (!appointment) return;
    const generation = sessionGeneration.current;
    const status = await maseApi.getCheckInStatus(appointment.id);
    if (generation === sessionGeneration.current) setCheckInStatus(status);
  };

  const sendMessage = async (body: string) => {
    if (!body.trim()) return;
    const generation = sessionGeneration.current;
    const sent = await maseApi.sendMessage(body.trim());
    if (generation === sessionGeneration.current) setMessages((current) => [...current, sent]);
  };

  const validateTakeHome = async (code: string) => {
    if (!takeHomeEvent) return 'Wrong Bottle' as const;
    return maseApi.validateTakeHomeCode(takeHomeEvent.id, code);
  };

  const completeIdentityCheck = async () => {
    if (!takeHomeEvent) return 'Identity Verification Failed' as const;
    const generation = sessionGeneration.current;
    const result = await maseApi.submitIdentityVerification(takeHomeEvent.id);
    if (generation === sessionGeneration.current && result === 'Verified') setTakeHomeEvent(null);
    return result;
  };

  const startFieldVisit = async (visitId: string, location?: { latitude: number; longitude: number }) => {
    const generation = sessionGeneration.current;
    const updated = await maseApi.startFieldVisit(visitId, location);
    if (generation === sessionGeneration.current) {
      setFieldVisits((current) => current.map((visit) => (visit.id === visitId ? updated : visit)));
    }
  };

  const completeFieldVisit = async (visitId: string, notes: string) => {
    const generation = sessionGeneration.current;
    const updated = await maseApi.completeFieldVisit(visitId, notes);
    if (generation === sessionGeneration.current) {
      setFieldVisits((current) => current.map((visit) => (visit.id === visitId ? updated : visit)));
    }
  };

  const markNotificationRead = async (id: string) => {
    const generation = sessionGeneration.current;
    setNotifications((current) =>
      current.map((notification) => (notification.id === id ? { ...notification, read: true } : notification)),
    );
    if (!config.isMockMode) await maseApi.markNotificationRead(id);
    if (generation !== sessionGeneration.current) return;
  };

  const saveIntakeDraft = async (answers: IntakeAnswerMap) => {
    if (role !== 'patient' || !intake) throw new Error('No patient intake is available.');
    const generation = sessionGeneration.current;
    const updated = await maseApi.saveIntakeDraft(intake.id, intake.version, answers);
    if (generation === sessionGeneration.current) setIntake(updated.intake);
    return updated;
  };

  const submitIntake = async (answers: IntakeAnswerMap) => {
    if (role !== 'patient' || !intake) throw new Error('No patient intake is available.');
    const generation = sessionGeneration.current;
    const updated = await maseApi.submitIntake(intake.id, intake.version, answers);
    if (generation === sessionGeneration.current) setIntake(updated.intake);
    return updated;
  };

  const endSession = async () => {
    sessionGeneration.current += 1;
    purgeClinicalState();
    setLastError(null);
    try {
      await maseApi.clearSession();
    } finally {
      purgeClinicalState();
    }
  };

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
      intake,
      isRefreshing,
      lastError,
      setRole,
      refreshData,
      checkIn,
      refreshCheckInStatus,
      sendMessage,
      validateTakeHome,
      completeIdentityCheck,
      startFieldVisit,
      completeFieldVisit,
      markNotificationRead,
      saveIntakeDraft,
      submitIntake,
      endSession,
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
      intake,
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