import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { purgeCameraCache } from '@/services/cameraPrivacy';
import { detachCarePush, forgetCarePush } from '@/services/carePush';
import { config } from '@/config/env';
import { maseApi } from '@/services/maseApi';
import { loadMobileCapabilities } from '@/services/careApi';
import type { CareCapabilities, MobileFeature } from '@/types/care';
import { getCheckInAppointmentId } from '@/services/appointmentContract';
import { sessionStore, subscribeToSession, type MASEActorMetadata } from '@/services/session';
import { isAdminActor } from '@/services/operationalContract';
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
  BioPsychoSocialDraft,
} from '@/types/mase';

interface AppContextValue {
  featureEnabled: (feature: import('@/types/care').MobileFeature) => boolean;
  isAdmin: boolean;
  hydrated: boolean;
  hasSession: boolean;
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
  bioPsychoSocialDraft: BioPsychoSocialDraft | null;
  bioPsychoSocialStatus: 'loading' | 'available' | 'not-available' | 'error';
  isRefreshing: boolean;
  lastError: string | null;
  setRole: (role: UserRole) => Promise<void>;
  refreshData: () => Promise<void>;
  checkIn: () => Promise<void>;
  sendMessage: (body: string, recipientId?: string) => Promise<void>;
  validateTakeHome: (code: string) => Promise<'Verified' | 'Wrong Bottle' | 'Bottle Not Assigned'>;
  completeIdentityCheck: () => Promise<'Verified' | 'Identity Verification Failed'>;
  startFieldVisit: (visitId: string, location?: { latitude: number; longitude: number }) => Promise<void>;
  completeFieldVisit: (visitId: string, tasks: Array<{ id: string; required: boolean; completed: boolean }>, location?: { latitude: number; longitude: number }) => Promise<void>;
  markNotificationRead: (id: string) => Promise<void>;
  refreshCheckInStatus: () => Promise<void>;
  saveIntakeDraft: (answers: IntakeAnswerMap) => Promise<IntakeMutationResult>;
  submitIntake: (answers: IntakeAnswerMap) => Promise<IntakeMutationResult>;
  saveBioPsychoSocialDraft: (draft: BioPsychoSocialDraft) => Promise<void>;
  endSession: () => Promise<void>;
  deleteMyAccount: (confirmation: string) => Promise<boolean>;
  signIn: (actorType: UserRole, email: string, password: string) => Promise<void>;
}

const defaultProfile: UserProfile = {
  firstName: 'Signed out',
  role: 'patient',
  organizationLabel: 'MASE Behavioral Health',
  permissions: [],
};
function profileFromActor(actor: MASEActorMetadata): UserProfile {
  return {
    firstName: actor.firstName ?? actor.fullName ?? 'Signed in',
    role: actor.actorType,
    organizationLabel: actor.organizationId,
    permissions: [],
  };
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const clinicalQueries = useQueryClient();
  const [hydrated, setHydrated] = useState(false);
  const [hasSession, setHasSession] = useState(config.isMockMode);
  const [mobileCapabilities, setMobileCapabilities] = useState<CareCapabilities | null>(null);
  const featureEnabled = (feature: MobileFeature) => config.isMockMode || mobileCapabilities?.features[feature] === true;
  const [sessionActor, setSessionActor] = useState<MASEActorMetadata | null>(null);
  const isAdmin = !config.isMockMode && hasSession && isAdminActor(sessionActor);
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
  const [bioPsychoSocialDraft, setBioPsychoSocialDraft] = useState<BioPsychoSocialDraft | null>(null);
  const [bioPsychoSocialStatus, setBioPsychoSocialStatus] = useState<'loading' | 'available' | 'not-available' | 'error'>('loading');
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [lastError, setLastError] = useState<string | null>(null);
  const sessionGeneration = useRef(0);

  const purgeClinicalState = () => {
    clinicalQueries.clear();
    purgeCameraCache();
    forgetCarePush();
    setSessionActor(null);
    setMobileCapabilities(null);
    setProfile(defaultProfile);
    setAppointment(null);
    setCheckInStatus('Not Checked In');
    setTakeHomeEvent(null);
    setMessages([]);
    setNotifications([]);
    setFieldVisits([]);
    setDevices([]);
    setIntake(null);
    setBioPsychoSocialDraft(null);
    setBioPsychoSocialStatus('loading');
    setIsRefreshing(false);
  };

  const refreshDataForRole = async (selectedRole: UserRole) => {
    const generation = sessionGeneration.current;
    setIsRefreshing(true);
    setLastError(null);
    try {
      if (!config.isMockMode) {
        const capabilityFeed = await loadMobileCapabilities();
        if (generation !== sessionGeneration.current) return;
        if (capabilityFeed.status !== 'available') {
          setMobileCapabilities(null);
          setLastError(capabilityFeed.message);
          return;
        }
        setMobileCapabilities(capabilityFeed.data);
        const features = capabilityFeed.data.features;
        const bpsRequest = selectedRole === 'patient' && features.intake
          ? maseApi.getBioPsychoSocialDraft()
              .then((draft) => ({ status: 'available' as const, draft }))
              .catch((error: unknown) => ({
                status: error instanceof Error && error.message === 'This assessment is not available yet.'
                  ? 'not-available' as const
                  : 'error' as const,
              }))
          : Promise.resolve({ status: 'hidden' as const });
        const [nextMessages, nextVisits, nextBps, assignment] = await Promise.all([
          features.messages ? maseApi.getMessages() : Promise.resolve([]),
          selectedRole === 'staff' && features.evv ? maseApi.getFieldVisits() : Promise.resolve([]),
          bpsRequest,
          selectedRole === 'patient' && features.appointments
            ? maseApi.getNextAppointment()
                .then((value) => ({ value, error: null }))
                .catch((error: unknown) => ({
                  value: null,
                  error: error instanceof Error ? error.message : 'Unable to load the appointment assignment.',
                }))
            : Promise.resolve({ value: null, error: null }),
        ]);
        if (generation !== sessionGeneration.current) return;
        setMessages(nextMessages);
        setFieldVisits(nextVisits);
        setNotifications([]);
        setDevices([]);
        setAppointment(assignment.value);
        if (assignment.error) setLastError(assignment.error);
        setTakeHomeEvent(null);
        setIntake(null);
        if (nextBps.status === 'available') {
          setBioPsychoSocialDraft(nextBps.draft);
          setBioPsychoSocialStatus('available');
        } else {
          setBioPsychoSocialDraft(null);
          setBioPsychoSocialStatus(nextBps.status === 'hidden' ? 'loading' : nextBps.status);
        }
        return;
      }
      const nextProfile = await maseApi.getProfile();
      const effectiveProfile = config.isMockMode ? { ...nextProfile, role: selectedRole } : nextProfile;
      const effectiveRole = effectiveProfile.role;
      const bpsPromise = effectiveRole === 'patient'
        ? maseApi.getBioPsychoSocialDraft().catch((e: any) => {
            if (e.message === 'This assessment is not available yet.') {
              return 'not-available' as const;
            }
            throw e;
          })
        : Promise.resolve(null);

      const [nextAppointment, nextTakeHomeEvent, nextMessages, nextNotifications, nextFieldVisits, nextDevices, nextIntake, nextBps] =
        await Promise.all([
          maseApi.getNextAppointment(),
          maseApi.getTakeHomeEvent(),
          maseApi.getMessages(),
          maseApi.getNotifications(),
          maseApi.getFieldVisits(),
          maseApi.getDevices(),
          effectiveRole === 'patient' ? maseApi.getIntake() : Promise.resolve(null),
          bpsPromise,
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

      if (nextBps === 'not-available') {
        setBioPsychoSocialDraft(null);
        setBioPsychoSocialStatus('not-available');
      } else if (nextBps) {
        setBioPsychoSocialDraft(nextBps as BioPsychoSocialDraft);
        setBioPsychoSocialStatus('available');
      } else {
        setBioPsychoSocialDraft(null);
        setBioPsychoSocialStatus('loading');
      }
    } catch (error) {
      if (generation === sessionGeneration.current) {
        if (!config.isMockMode) setAppointment(null);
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
        if (!config.isMockMode) setHasSession(false);
      }
    });
  }, []);

  useEffect(() => {
    const bootstrap = async () => {
      if (!purgeCameraCache()) {
        await sessionStore.clear();
        setHasSession(false);
        setHydrated(true);
        return;
      }
      const savedRole = await AsyncStorage.getItem('mase-demo-role');
      if (Platform.OS !== 'web' && (await SecureStore.getItemAsync('mase-session-state')) === 'signed-out') {
        await SecureStore.deleteItemAsync('mase-session-state');
      }
      const initialRole = savedRole === 'staff' ? 'staff' : 'patient';
      if (config.isMockMode) {
        setRoleState(initialRole);
        await refreshDataForRole(initialRole);
      } else {
        const accessToken = await sessionStore.getAccessToken();
        const actor = await sessionStore.getActorMetadata();
        if (accessToken && actor) {
          setSessionActor(actor);
          setHasSession(true);
          setRoleState(actor.actorType);
          setProfile(profileFromActor(actor));
          await refreshDataForRole(actor.actorType);
        } else { await sessionStore.clear(); setHasSession(false); }
      }
      setHydrated(true);
    };
    void bootstrap();
  }, []);

  const signIn = async (actorType: UserRole, email: string, password: string) => {
    if (!purgeCameraCache()) throw new Error('Camera privacy cleanup must finish before signing in. Please restart the app.');
    const generation = ++sessionGeneration.current;
    const actor = await maseApi.login(actorType, email, password);
    if (generation !== sessionGeneration.current) return;
    setSessionActor(actor);
    setRoleState(actor.actorType);
    setHasSession(true);
    setProfile(profileFromActor(actor));
    await refreshDataForRole(actor.actorType);
  };

  const setRole = async (nextRole: UserRole) => {
    if (!config.isMockMode) throw new Error('MASE V1 role is supplied by the authenticated actor.');
    if (nextRole === role) return;
    const generation = sessionGeneration.current;
    const [nextIntake, nextBps] = await Promise.all([
      nextRole === 'patient' ? maseApi.getIntake() : Promise.resolve(null),
      nextRole === 'patient'
        ? maseApi.getBioPsychoSocialDraft().catch((error: unknown) =>
            error instanceof Error && error.message === 'This assessment is not available yet.'
              ? 'not-available'
              : 'error')
        : Promise.resolve(null),
    ]);
    if (generation !== sessionGeneration.current) return;
    setRoleState(nextRole);
    setProfile((current) => ({ ...current, role: nextRole }));
    setIntake(nextIntake);
    if (nextBps === 'not-available') {
      setBioPsychoSocialDraft(null);
      setBioPsychoSocialStatus('not-available');
    } else if (nextBps === 'error') {
      setBioPsychoSocialDraft(null);
      setBioPsychoSocialStatus('error');
    } else if (nextBps) {
      setBioPsychoSocialDraft(nextBps as BioPsychoSocialDraft);
      setBioPsychoSocialStatus('available');
    } else {
      setBioPsychoSocialDraft(null);
      setBioPsychoSocialStatus('loading');
    }
    await AsyncStorage.setItem('mase-demo-role', nextRole);
  };

  const checkIn = async () => {
    if (!config.isMockMode) {
      const generation = sessionGeneration.current;
      const status = await maseApi.submitCheckIn(getCheckInAppointmentId(appointment));
      if (generation === sessionGeneration.current) setCheckInStatus(status);
      return;
    }
    if (!appointment) return;
    const generation = sessionGeneration.current;
    const status = await maseApi.submitCheckIn(appointment.id);
    if (generation === sessionGeneration.current) setCheckInStatus(status);
  };

  const refreshCheckInStatus = async () => {
    if (!config.isMockMode || !appointment) return;
    const generation = sessionGeneration.current;
    const status = await maseApi.getCheckInStatus(appointment.id);
    if (generation === sessionGeneration.current) setCheckInStatus(status);
  };

  const sendMessage = async (body: string, recipientId?: string) => {
    if (!body.trim()) return;
    const generation = sessionGeneration.current;
    if (config.isMockMode) {
      const generation = sessionGeneration.current;
      const sent = await maseApi.sendMessage(body.trim());
      if (generation === sessionGeneration.current) setMessages((current) => [...current, sent]);
      return;
    }
    if (!recipientId) throw new Error('MASE V1 needs an explicitly selected recipient or conversation assignment.');
    const sent = await maseApi.sendMessage(body.trim(), recipientId);
    if (generation === sessionGeneration.current) setMessages((current) => [...current, sent]);
  };

  const validateTakeHome = async (code: string) => {
    if (!config.isMockMode) throw new Error('MASE V1 take-home verification is unavailable.');
    if (!takeHomeEvent) return 'Wrong Bottle' as const;
    return maseApi.validateTakeHomeCode(takeHomeEvent.id, code);
  };

  const completeIdentityCheck = async () => {
    if (!config.isMockMode) throw new Error('MASE V1 identity verification is unavailable.');
    if (!takeHomeEvent) return 'Identity Verification Failed' as const;
    const generation = sessionGeneration.current;
    const result = await maseApi.submitIdentityVerification(takeHomeEvent.id);
    if (generation === sessionGeneration.current && result === 'Verified') setTakeHomeEvent(null);
    return result;
  };

  const startFieldVisit = async (visitId: string, location?: { latitude: number; longitude: number }) => {
    const generation = sessionGeneration.current;
    await maseApi.startFieldVisit(visitId, location);
    if (generation === sessionGeneration.current) {
      setFieldVisits((current) => current.map((visit) => (visit.id === visitId ? { ...visit, status: 'In progress' } : visit)));
    }
  };

  const completeFieldVisit = async (visitId: string, tasks: Array<{ id: string; required: boolean; completed: boolean }>, location?: { latitude: number; longitude: number }) => {
    const generation = sessionGeneration.current;
    await maseApi.completeFieldVisit(visitId, tasks, location);
    if (generation === sessionGeneration.current) {
      setFieldVisits((current) => current.map((visit) => (visit.id === visitId ? { ...visit, status: 'Completed' } : visit)));
    }
  };

  const markNotificationRead = async (id: string) => {
    const generation = sessionGeneration.current;
    if (!config.isMockMode) await maseApi.markNotificationRead(id);
    if (generation !== sessionGeneration.current) return;
    setNotifications((current) =>
      current.map((notification) => (notification.id === id ? { ...notification, read: true } : notification)),
    );
  };

  const saveIntakeDraft = async (answers: IntakeAnswerMap) => {
    if (role !== 'patient' || !intake) throw new Error('No patient intake is available.');
    const generation = sessionGeneration.current;
    const updated = await maseApi.saveIntakeDraft(intake.id, intake.version, answers);
    if (generation === sessionGeneration.current) setIntake(updated.intake);
    return updated;
  };

  const saveBioPsychoSocialDraft = async (draft: BioPsychoSocialDraft) => {
    if (role !== 'patient') throw new Error('Not authorized.');
    const generation = sessionGeneration.current;
    try {
      const updated = await maseApi.saveBioPsychoSocialDraft(draft);
      if (generation === sessionGeneration.current) {
        setBioPsychoSocialDraft(updated);
        setBioPsychoSocialStatus('available');
      }
    } catch (error) {
      if (generation === sessionGeneration.current && error instanceof Error && error.message === 'This assessment is not available yet.') {
        setBioPsychoSocialDraft(null);
        setBioPsychoSocialStatus('not-available');
      }
      throw error;
    }
  };

  const submitIntake = async (answers: IntakeAnswerMap) => {
    if (role !== 'patient' || !intake) throw new Error('No patient intake is available.');
    const generation = sessionGeneration.current;
    const updated = await maseApi.submitIntake(intake.id, intake.version, answers);
    if (generation === sessionGeneration.current) setIntake(updated.intake);
    return updated;
  };

  const endSession = async () => {
    // Start unregistering with this actor's token; never delay local data cleanup.
    const pushCleanup = detachCarePush();
    sessionGeneration.current += 1;
    purgeClinicalState();
    setLastError(null);
    await maseApi.clearSession();
    void pushCleanup;
  };
  const deleteMyAccount = async (confirmation: string): Promise<boolean> => {
    if (config.isMockMode || !hasSession || sessionActor?.actorType !== 'patient') {
      throw new Error('A live patient session is required.');
    }
    const generation = sessionGeneration.current;
    await maseApi.requestAccountDeletion(confirmation);
    // A response for the old patient must never sign out a newer session.
    if (generation !== sessionGeneration.current) return false;
    await endSession();
    return true;
  };

  const value = useMemo(
    () => ({
      featureEnabled,
      isAdmin,
      hydrated,
        hasSession,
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
      bioPsychoSocialDraft,
      bioPsychoSocialStatus,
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
      saveBioPsychoSocialDraft,
      endSession,
      deleteMyAccount,
      signIn,
    }),
    [
      mobileCapabilities,
      isAdmin,
      sessionActor,
      hydrated,
      hasSession,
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
      bioPsychoSocialDraft,
      bioPsychoSocialStatus,
      isRefreshing,
      lastError,
      signIn,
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