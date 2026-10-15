export interface SessionBinding {
  actorId: string;
  organizationId: string;
  actorType: 'patient' | 'staff';
  token: string;
}
export interface CareCapabilities {
  features: Record<MobileFeature, boolean>;
  careAlerts: boolean;
  acknowledgeCareAlerts: boolean;
  takeHome: boolean;
  push: boolean;
}
export type MobileFeature = 'accountDeletion' | 'consents' | 'takehome' | 'alerts' | 'pushDevices' |
  'checkIn' | 'checkInQueue' | 'intake' | 'devices' | 'appointments' | 'messages' | 'telehealth' | 'evv' | 'evaSessions' | 'staffTimeClock';
export interface MobileConsent {
  consentKey: 'facial_biometric' | 'location' | 'eva_recording';
  title: string;
  documentVersion: string;
  text: string;
  decision: 'consented' | 'declined' | null;
  signedAt: string | null;
}
export interface SessionConsents {
  items: MobileConsent[];
  facialBiometric: boolean;
  location: boolean;
  eva: boolean;
  evaVersion: string | null;
}
export interface DoseAssignment {
  id: string;
  bottleId: string;
  label: string;
  instruction: string;
}
export interface DoseSetup {
  binding: SessionBinding;
  consents: SessionConsents;
  assignments: DoseAssignment[];
}
export interface DoseAttempt {
  id: string;
  assignmentId: string;
  bottleId: string;
  status: string;
  bottleCheck: 'pending' | 'passed' | 'failed';
  faceCheck: 'pending' | 'passed' | 'failed';
  geofenceCheck: 'pending' | 'passed' | 'failed';
  consumption: 'pending' | 'recorded';
}
export interface DoseCheck {
  attemptId: string;
  passed: boolean;
  attempt: DoseAttempt;
  staffAlertAccepted: boolean;
}
export interface CareAlert {
  dueAt: string | null;
  id: string;
  category: 'chart_precaution' | 'callback_policy' | 'take_home_incident';
  title: string;
  body: string;
  createdAt: string | null;
  priority: 'normal' | 'high' | 'urgent';
  read: boolean;
  acknowledged: boolean;
}
export interface CareAlertFeed {
  alerts: CareAlert[];
  nextCursor: string | null;
  canAcknowledge: boolean;
}
export interface DoseCompletion {
  status: 'recorded';
  attemptId: string;
  recordedAt: string;
  bottleId: string;
  biometricPassed: true;
  locationResult: 'inside';
}
export type DoseStep = 'intro' | 'scan' | 'face' | 'location' | 'consumption' | 'blocked' | 'complete';
