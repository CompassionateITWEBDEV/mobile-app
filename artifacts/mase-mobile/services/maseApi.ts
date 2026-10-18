import { config, invalidApiConfigurationMessage, missingApiConfigurationMessage } from '@/config/env';
import { MASE_ENDPOINTS } from '@/services/maseContract';
import { parseAppointmentAssignment } from '@/services/appointmentContract';
import { parseDevices, parseAlerts, parseAlertMutation, parseAdminQueue } from '@/services/liveOperationsContract';
import { parseAccountDeletionEligibility, parseAccountDeletionResult, type AccountDeletionEligibility, type AccountDeletionResult } from '@/services/accountDeletionContract';
import type { AdminQueue, AlertFilters } from '@/types/operations';
import { sessionStore, type MASEActorMetadata } from '@/services/session';
import type {
  Appointment,
  AppNotification,
  CheckInStatus,
  ConversationMessage,
  DeviceRecord,
  FieldVisit,
  TakeHomeEvent,
  UserProfile,
  PatientIntake,
  IntakeAnswerMap,
  IntakeMutationResult,
  TelehealthSession,
  BioPsychoSocialDraft,
} from '@/types/mase';

const PROHIBITED_KEYS = new Set([
  'summary',
  'suicide_risk',
  'self_harm_history',
  'trauma_history',
  'mental_health_history',
  'cognitive_functioning'
]);

function sanitizeBioPsychoSocial(data: any): any {
  if (Array.isArray(data)) {
    return data.map(sanitizeBioPsychoSocial);
  }
  if (data !== null && typeof data === 'object') {
    const result: any = {};
    for (const [key, value] of Object.entries(data)) {
      if (!PROHIBITED_KEYS.has(key)) {
        result[key] = sanitizeBioPsychoSocial(value);
      }
    }
    return result;
  }
  return data;
}

function extractPayload(raw: any) {
  if (!raw || typeof raw !== 'object') return raw;
  const record = raw as Record<string, unknown>;
  if (record.draft) return record.draft;
  if (record.assessment) return record.assessment;
  if (record.data) return record.data;
  return raw;
}

export interface PushTokenRegistration {
  token: string;
  platform: 'ios' | 'android';
  deviceId?: string;
}
export interface EVVActionResult { appointmentId: string; status: string; success: true }

export class MASEApiError extends Error {
  constructor(
    message: string,
    readonly code: 'configuration' | 'unauthenticated' | 'timeout' | 'network' | 'http' | 'invalid-response' | 'contract-unsupported',
    readonly status?: number,
    readonly allowedEventTypes?: readonly string[],
  ) {
    super(message);
    this.name = 'MASEApiError';
  }
}

export interface MASEApi {
  requestMobileFeature(path: string, init?: RequestInit, expectedAccessToken?: string): Promise<unknown>;
  requestGroupActivity(path: string, init: RequestInit, expectedAccessToken: string): Promise<unknown>;
  getAccountDeletionEligibility(): Promise<AccountDeletionEligibility>;
  requestAccountDeletion(confirmation: string): Promise<AccountDeletionResult>;
  getIntakeAdmissions(): Promise<unknown>;
  getIntakeProgress(patientId: string): Promise<unknown>;
  getIntakeBlockers(patientId: string): Promise<unknown>;
  getAdminCheckInQueue(): Promise<AdminQueue>;
  acknowledgeAlert(id: string): Promise<void>;
  login(actorType: 'patient' | 'staff', email: string, password: string): Promise<MASEActorMetadata>;
  getProfile(): Promise<UserProfile>;
  getNextAppointment(): Promise<Appointment | null>;
  getCheckInStatus(appointmentId: string): Promise<CheckInStatus>;
  submitCheckIn(appointmentId?: string): Promise<CheckInStatus>;
  biometricCheckIn(imageData: string, doseId?: string): Promise<{ verified: boolean; confidence?: number }>;
  getTakeHomeEvent(): Promise<TakeHomeEvent | null>;
  validateTakeHomeCode(eventId: string, code: string): Promise<'Verified' | 'Wrong Bottle' | 'Bottle Not Assigned'>;
  submitIdentityVerification(eventId: string): Promise<'Verified' | 'Identity Verification Failed'>;
  getMessages(): Promise<ConversationMessage[]>;
  sendMessage(body: string, recipientId?: string): Promise<ConversationMessage>;
  getNotifications(filters?: AlertFilters): Promise<AppNotification[]>;
  getFieldVisits(): Promise<FieldVisit[]>;
  getDevices(): Promise<DeviceRecord[]>;
  startFieldVisit(visitId: string, location?: { latitude: number; longitude: number }): Promise<EVVActionResult>;
  completeFieldVisit(visitId: string, tasks: Array<{ id: string; required: boolean; completed: boolean }>, location?: { latitude: number; longitude: number }): Promise<EVVActionResult>;
  getIntake(patientId?: string): Promise<PatientIntake | null>;
  saveIntakeDraft(intakeId: string, version: string, answers: IntakeAnswerMap): Promise<IntakeMutationResult>;
  submitIntake(intakeId: string, version: string, answers: IntakeAnswerMap): Promise<IntakeMutationResult>;
  getBioPsychoSocialDraft(): Promise<BioPsychoSocialDraft>;
  saveBioPsychoSocialDraft(draft: BioPsychoSocialDraft): Promise<BioPsychoSocialDraft>;
  getTelehealthSession(appointmentId?: string): Promise<TelehealthSession>;
  registerPushToken(registration: PushTokenRegistration): Promise<void>;
  markNotificationRead(notificationId: string): Promise<void>;
  setSession(token: string, refreshToken?: string): Promise<void>;
  clearSession(): Promise<void>;
}

const wait = async (milliseconds = 250) =>
  new Promise<void>((resolve) => setTimeout(resolve, milliseconds));

interface AuthResponse {
  accessToken: string;
  refreshToken?: string;
  tokenType: string;
  expiresIn: number;
  actor: MASEActorMetadata;
}
function parseAuth(value: unknown): AuthResponse {
  const raw = object(value);
  const actor = object(raw.actor);
  if ((actor.actorType !== 'patient' && actor.actorType !== 'staff') || typeof actor.id !== 'string' || typeof actor.organizationId !== 'string') throw new MASEApiError('MASE login response has invalid actor metadata.', 'invalid-response');
  const nullable = (key: string) => actor[key] === null || typeof actor[key] === 'string' ? actor[key] as string | null : (() => { throw new MASEApiError(`MASE actor field ${key} is invalid.`, 'invalid-response'); })();
  const parsedActor: MASEActorMetadata = { actorType: actor.actorType, id: actor.id, organizationId: actor.organizationId, email: nullable('email'), firstName: nullable('firstName'), lastName: nullable('lastName') };
  if (actor.actorType === 'patient') parsedActor.clientNumber = nullable('clientNumber');
  else { parsedActor.role = nullable('role'); parsedActor.fullName = nullable('fullName'); }
  if (typeof raw.accessToken !== 'string' || !raw.accessToken.trim() || raw.tokenType !== 'Bearer' || typeof raw.expiresIn !== 'number' || raw.expiresIn <= 0) throw new MASEApiError('MASE login response has invalid token fields.', 'invalid-response');
  if (typeof raw.refreshToken !== 'string' || !raw.refreshToken.trim()) throw new MASEApiError('MASE login response is missing refreshToken.', 'invalid-response');
  return { accessToken: raw.accessToken, refreshToken: raw.refreshToken as string | undefined, tokenType: raw.tokenType, expiresIn: raw.expiresIn, actor: parsedActor };
}
function parseRefresh(value: unknown): AuthResponse {
  const raw = object(value);
  if (typeof raw.accessToken !== 'string' || !raw.accessToken.trim() || raw.tokenType !== 'Bearer' || typeof raw.expiresIn !== 'number' || raw.expiresIn <= 0) throw new MASEApiError('MASE refresh response has invalid token fields.', 'invalid-response');
  if (raw.refreshToken != null && typeof raw.refreshToken !== 'string') throw new MASEApiError('MASE refresh token is invalid.', 'invalid-response');
  return { accessToken: raw.accessToken, refreshToken: raw.refreshToken as string | undefined, tokenType: raw.tokenType, expiresIn: raw.expiresIn, actor: undefined as never };
}

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new MASEApiError('MASE returned an invalid response.', 'invalid-response');
  return value as Record<string, unknown>;
}
function requiredString(value: unknown, field: string): string {
  if (typeof value !== 'string' || !value.trim()) throw new MASEApiError(`MASE response is missing ${field}.`, 'invalid-response');
  return value;
}
function parseCheckIn(value: unknown): CheckInStatus {
  const raw = object(value);
  if (raw.success !== true || typeof raw.queueId !== 'string' || !raw.queueId.trim() || (raw.queuePosition !== undefined && (typeof raw.queuePosition !== 'number' || !Number.isFinite(raw.queuePosition))) || typeof raw.checkInTime !== 'string' || !raw.checkInTime.trim() || (raw.appointmentId !== undefined && raw.appointmentId !== null && typeof raw.appointmentId !== 'string')) throw new MASEApiError('MASE returned an invalid check-in response.', 'invalid-response');
  if (typeof raw.status !== 'string') throw new MASEApiError('MASE check-in response is missing status.', 'invalid-response');
  const status = raw.status.toLowerCase();
  const mapped: Record<string, CheckInStatus> = { waiting: 'Waiting', called: 'Ready', 'en-route': 'Ready', 'with-staff': 'In Session', 'return-later': 'Waiting', completed: 'Completed', checked_in: 'Checked In' };
  if (!mapped[status]) throw new MASEApiError('MASE returned an unknown check-in status.', 'invalid-response');
  return mapped[status];
}
function parseMessage(value: unknown): ConversationMessage {
  const raw = object(object(value).message ?? value);
  const timestamp = raw.createdAt ?? raw.created_at;
  if (typeof timestamp !== 'string') throw new MASEApiError('MASE message is missing createdAt.', 'invalid-response');
  if (raw.isRead != null && typeof raw.isRead !== 'boolean' || raw.is_read != null && typeof raw.is_read !== 'boolean') throw new MASEApiError('MASE message read state is invalid.', 'invalid-response');
  const direction = raw.direction === 'incoming' || raw.direction === 'outgoing'
    ? raw.direction
    : typeof raw.recipientId === 'string' || typeof raw.recipient_id === 'string' ? 'outgoing' : undefined;
  return {
    id: requiredString(raw.id, 'message id'), body: requiredString(raw.body, 'message body'),
    sender: String(raw.senderType ?? raw.sender_type ?? '').toLowerCase() === 'staff' ? 'care-team' : direction === 'outgoing' ? 'patient' : 'care-team',
    timestamp,
    state: raw.isRead === true || raw.is_read === true ? 'read' : 'sent',
    senderId: typeof raw.senderId === 'string' ? raw.senderId : typeof raw.sender_id === 'string' ? raw.sender_id : undefined,
    recipientId: typeof raw.recipientId === 'string' ? raw.recipientId : typeof raw.recipient_id === 'string' ? raw.recipient_id : undefined,
    direction,
    counterpartId: direction === 'outgoing'
      ? (typeof raw.recipientId === 'string' ? raw.recipientId : typeof raw.recipient_id === 'string' ? raw.recipient_id : undefined)
      : (typeof raw.senderId === 'string' ? raw.senderId : typeof raw.sender_id === 'string' ? raw.sender_id : undefined),
  };
}
function parseAction(value: unknown, appointmentId: string): EVVActionResult {
  const raw = object(value);
  if (raw.success !== true || typeof raw.status !== 'string' || !raw.status) throw new MASEApiError('MASE returned an invalid EVV action response.', 'invalid-response');
  return { appointmentId, status: raw.status, success: true };
}
function parseMessages(value: unknown): ConversationMessage[] {
  const rows = object(value).messages;
  if (!Array.isArray(rows)) throw new MASEApiError('MASE response is missing messages.', 'invalid-response');
  return rows.map(parseMessage);
}
function parseVisit(value: unknown): FieldVisit {
  const raw = object(object(value).state ?? value);
  const id = requiredString(raw.appointmentId ?? raw.id, 'appointmentId');
  const evv = object(raw.evv ?? {});
  if (typeof evv.clockedIn !== 'boolean' || typeof evv.clockedOut !== 'boolean') throw new MASEApiError('MASE returned invalid EVV state.', 'invalid-response');
  if (!Array.isArray(evv.tasks)) throw new MASEApiError('MASE returned no EVV task list.', 'invalid-response');
  if (raw.patientName != null && typeof raw.patientName !== 'string' || raw.appointmentType != null && typeof raw.appointmentType !== 'string' || raw.appointmentDate != null && typeof raw.appointmentDate !== 'string' || raw.appointmentTime != null && typeof raw.appointmentTime !== 'string' || raw.visitMode != null && typeof raw.visitMode !== 'string') throw new MASEApiError('MASE returned invalid EVV visit fields.', 'invalid-response');
  return {
    id, patientLabel: raw.patientName ?? 'Assigned patient',
    visitType: raw.appointmentType ?? 'EVV visit',
    scheduledLabel: [raw.appointmentDate, raw.appointmentTime].filter((item): item is string => typeof item === 'string').join(' · '),
    locationLabel: raw.visitMode ?? 'Location verified at clock-in',
    status: evv.clockedOut ? 'Completed' : evv.clockedIn ? 'In progress' : 'Assigned',
    requiresLocation: true,
    tasks: evv.tasks.map((task, index) => {
      const item = object(task);
      if (typeof item.id !== 'string' || typeof item.required !== 'boolean' || typeof item.completed !== 'boolean') throw new MASEApiError('MASE returned invalid EVV task data.', 'invalid-response');
      return { id: item.id, label: typeof item.label === 'string' ? item.label : `Task ${index + 1}`, required: item.required, completed: item.completed };
    }),
  };
}
function parseVisits(value: unknown): FieldVisit[] {
  const rows = object(value).visits;
  if (!Array.isArray(rows)) throw new MASEApiError('MASE response is missing visits.', 'invalid-response');
  return rows.map(parseVisit);
}

const mockState = {
  checkInStatus: 'Not Checked In' as CheckInStatus,
  takeHomeStatus: 'available' as TakeHomeEvent['status'],
  messages: [
    {
      id: 'msg-1',
      body: 'Your care team is here if you need anything before your appointment.',
      sender: 'care-team' as const,
      timestamp: 'Today, 9:42 AM',
      state: 'read' as const,
    },
  ] as ConversationMessage[],
  fieldVisits: [
    {
      id: 'visit-1',
      patientLabel: 'Assigned patient',
      visitType: 'Recovery support visit',
      scheduledLabel: 'Today · 2:30 PM',
      locationLabel: 'Location available after check-in',
      status: 'Assigned' as const,
      requiresLocation: true,
      tasks: [],
    },
  ] as FieldVisit[],
  devices: [
    {
      id: 'device-1',
      name: 'MASE Glasses 01',
      modelLabel: 'BLE wearable bridge',
      status: 'Available' as const,
      battery: 82,
    },
  ],
  intake: {
    id: 'intake-1',
    version: '2026-09-01',
    status: 'not-started' as const,
    title: 'Admission orientation',
    dueLabel: 'Complete before arrival',
    completionPercentage: 0,
    sections: [
      {
        id: 'orientation',
        title: 'Before you arrive',
        description: 'Review the information assigned by your MASE care team.',
        kind: 'orientation' as const,
        items: [
          { id: 'welcome', kind: 'content' as const, title: 'Your admission plan', body: 'Your care team will confirm arrival details and answer questions. Completing this intake does not determine admission eligibility.', required: false },
          { id: 'orientation-ack', kind: 'acknowledgement' as const, title: 'I reviewed the assigned orientation information.', required: true },
          { id: 'communication-consent', kind: 'consent' as const, title: 'I agree to the communication consent supplied by MASE.', body: 'This consent is versioned and recorded by MASE.', required: true },
        ],
      },
      {
        id: 'follow-up',
        title: 'Biopsychosocial follow-up',
        description: 'Answer only the questions assigned to this intake.',
        kind: 'biopsychosocial' as const,
        items: [
          { id: 'support-needs', kind: 'single-choice' as const, title: 'Would you like help planning for your first day?', required: true, options: [{ value: 'yes', label: 'Yes' }, { value: 'no', label: 'No' }] },
          { id: 'support-details', kind: 'text' as const, title: 'What would be most helpful?', required: true, condition: { questionId: 'support-needs', operator: 'equals' as const, value: 'yes' } },
          { id: 'goals', kind: 'multi-choice' as const, title: 'What would you like to discuss with your care team?', required: true, options: [{ value: 'routine', label: 'Daily routine' }, { value: 'support', label: 'Support network' }, { value: 'wellbeing', label: 'General wellbeing' }] },
          { id: 'additional-notes', kind: 'text' as const, title: 'Anything else you want your care team to know before arrival?', required: false },
        ],
      },
    ],
    savedAnswers: {},
  } as PatientIntake,
};

export class MockMASEApi implements MASEApi {
  requestGroupActivity = async (): Promise<never> => {
    throw new MASEApiError('Group activities require an authorized live EMR session.', 'contract-unsupported');
  };
  requestMobileFeature = async (): Promise<never> => {
    throw new MASEApiError('This feature requires a live EMR contract.', 'contract-unsupported');
  };
  getAccountDeletionEligibility = async (): Promise<AccountDeletionEligibility> => {
    throw new MASEApiError('Account deletion requires a live patient session.', 'contract-unsupported');
  };
  requestAccountDeletion = async (_confirmation: string): Promise<AccountDeletionResult> => {
    throw new MASEApiError('Account deletion requires the EMR endpoint.', 'contract-unsupported');
  };
  getIntakeBlockers = async (_patientId: string): Promise<unknown> => { throw new MASEApiError('Admin feeds require a live admin session.', 'contract-unsupported'); };
  getAdminCheckInQueue = async (): Promise<AdminQueue> => { throw new MASEApiError('Admin feeds require a live admin session.', 'contract-unsupported'); };
  acknowledgeAlert = async (_id: string): Promise<void> => { throw new MASEApiError('Alert acknowledgement requires a live staff session.', 'contract-unsupported'); };
  getIntakeAdmissions = async (): Promise<unknown> => { throw new MASEApiError('Admin feeds require a live admin session.', 'contract-unsupported'); };
  getIntakeProgress = async (_patientId: string): Promise<unknown> => { throw new MASEApiError('Admin feeds require a live admin session.', 'contract-unsupported'); };
  private bioPsychoSocialDraft: BioPsychoSocialDraft = {
    social: {}, cultural: {}, biological: {}, psychological: {},
  };

  async getBioPsychoSocialDraft() {
    return sanitizeBioPsychoSocial(this.bioPsychoSocialDraft) as BioPsychoSocialDraft;
  }

  async saveBioPsychoSocialDraft(draft: BioPsychoSocialDraft) {
    this.bioPsychoSocialDraft = sanitizeBioPsychoSocial(draft) as BioPsychoSocialDraft;
    return this.getBioPsychoSocialDraft();
  }
  async login(actorType: 'patient' | 'staff') {
    return { actorType, id: 'mock-user', organizationId: 'mock-org', email: null, firstName: 'Jordan', lastName: null };
  }
  async getProfile() {
    await wait();
    return {
      firstName: 'Jordan',
      role: 'patient' as const,
      organizationLabel: 'MASE Behavioral Health',
      permissions: ['appointments:read', 'check-in:write', 'take-home:verify', 'messages:write'],
    };
  }

  async getNextAppointment() {
    await wait();
    return {
      id: 'appt-1',
      title: 'Care team appointment',
      dateLabel: 'Today',
      timeLabel: '10:30 AM',
      locationLabel: 'MASE Wellness Center',
      eligibleForCheckIn: true,
      telehealthAvailable: true,
    };
  }

  async getCheckInStatus() {
    await wait();
    return mockState.checkInStatus;
  }

  async submitCheckIn() {
    await wait(500);
    mockState.checkInStatus = 'Checked In';
    return mockState.checkInStatus;
  }

  async biometricCheckIn() {
    await wait();
    return { verified: true };
  }

  async getTakeHomeEvent() {
    await wait();
    if (mockState.takeHomeStatus === 'verified') return null;
    return {
      id: 'take-home-1',
      dateLabel: 'Today',
      windowLabel: 'Available until 8:00 PM',
      instruction: 'Scan the MASE bottle barcode, then complete the identity check.',
      status: mockState.takeHomeStatus,
    };
  }

  async validateTakeHomeCode(_eventId: string, code: string) {
    await wait(650);
    return code.trim().length > 0 ? 'Verified' : 'Wrong Bottle';
  }

  async submitIdentityVerification() {
    await wait(700);
    mockState.takeHomeStatus = 'verified';
    return 'Verified' as const;
  }

  async getMessages() {
    await wait();
    return [...mockState.messages];
  }

  async sendMessage(body: string) {
    await wait(450);
    const message: ConversationMessage = {
      id: `msg-${Date.now()}`,
      body,
      sender: 'patient',
      timestamp: 'Just now',
      state: 'sent',
    };
    mockState.messages.push(message);
    return message;
  }

  async getNotifications() {
    await wait();
    return [
      {
        id: 'notification-intake',
        title: 'Admission intake reminder',
        body: 'Your assigned admission intake is ready to continue.',
        timestamp: 'Today',
        kind: 'intake' as const,
        read: false,
      },
      {
        id: 'notification-1',
        title: 'Appointment reminder',
        body: 'Your care team appointment begins today at 10:30 AM.',
        timestamp: 'Today',
        kind: 'appointment' as const,
        read: false,
      },
      {
        id: 'notification-2',
        title: 'Secure message',
        body: 'You have a new secure message from your care team.',
        timestamp: 'Yesterday',
        kind: 'message' as const,
        read: true,
      },
      {
        id: 'notification-3',
        title: 'Take-home verification',
        body: 'Your scheduled MASE verification is available.',
        timestamp: 'Yesterday',
        kind: 'take-home' as const,
        read: true,
      },
    ];
  }

  async getFieldVisits() {
    await wait();
    return [...mockState.fieldVisits];
  }

  async getDevices() {
    await wait();
    return [...mockState.devices];
  }

  async startFieldVisit(visitId: string, _location?: { latitude: number; longitude: number }) {
    await wait(500);
    const visit = mockState.fieldVisits.find((item) => item.id === visitId);
    if (!visit) throw new Error('Field visit was not found.');
    visit.status = 'In progress';
    return { success: true as const, appointmentId: visit.id, status: 'clocked_in' };
  }

  async completeFieldVisit(visitId: string, _tasks: Array<{ id: string; required: boolean; completed: boolean }>, _location?: { latitude: number; longitude: number }) {
    await wait(500);
    const visit = mockState.fieldVisits.find((item) => item.id === visitId);
    if (!visit) throw new Error('Field visit was not found.');
    visit.status = 'Completed';
    return { success: true as const, appointmentId: visit.id, status: 'clocked_out' };
  }

  async getIntake() {
    await wait();
    return mockState.intake;
  }

  async saveIntakeDraft(intakeId: string, version: string, answers: IntakeAnswerMap) {
    await wait(500);
    if (intakeId !== mockState.intake.id || version !== mockState.intake.version) throw new Error('This intake is no longer available. Refresh to load the current assignment.');
    mockState.intake.status = 'in-progress';
    mockState.intake.savedAnswers = { ...answers };
    mockState.intake.completionPercentage = calculateIntakeProgress(mockState.intake, answers);
    return { intake: cloneIntake(mockState.intake), validation: [] };
  }

  async submitIntake(intakeId: string, version: string, answers: IntakeAnswerMap) {
    await wait(800);
    if (intakeId !== mockState.intake.id || version !== mockState.intake.version) throw new Error('This intake is no longer available. Refresh to load the current assignment.');
    const validation = validateIntake(mockState.intake, answers);
    if (validation.length > 0) return { intake: cloneIntake(mockState.intake), validation };
    mockState.intake.status = 'submitted';
    mockState.intake.savedAnswers = { ...answers };
    mockState.intake.completionPercentage = 100;
    mockState.intake.submittedAtLabel = 'Received by MASE just now';
    mockState.intake.portalHandoffMessage = 'Your completed intake is available in the patient portal and to your authorized care team.';
    return { intake: cloneIntake(mockState.intake), validation: [] };
  }

  async getTelehealthSession() {
    await wait();
    return { url: 'mase-mobile://telehealth/development', provider: 'development' };
  }

  async registerPushToken(_registration: PushTokenRegistration) {
    await wait();
  }

  async markNotificationRead(id: string) {
    await wait();
    void id;
  }

  async setSession(_token: string, _refreshToken?: string) {}

  async clearSession() {}
}

export class HttpMASEApi implements MASEApi {
  requestGroupActivity = (path: string, init: RequestInit, expectedAccessToken: string): Promise<unknown> => {
    const method = init.method ?? 'GET';
    const root = '/api/patient-portal/group-activities';
    const valid = (path === root && method === 'GET') ||
      (path === `${root}/join` && method === 'POST') ||
      (path === `${root}/badges` && method === 'GET') ||
      (new RegExp(`^${root}/[A-Za-z0-9_-]{1,80}$`).test(path) &&
        !['join', 'badges'].includes(path.slice(root.length + 1)) && ['GET', 'POST'].includes(method));
    if (!valid) return Promise.reject(new MASEApiError('Invalid group activity route.', 'invalid-response'));
    // Never let an unrelated browser portal cookie select a different patient.
    // The MASE mobile patient access bearer is the only identity for these requests.
    // Never replay mutations, refresh auth implicitly, or erase the mobile session.
    return this.request(path, { ...init, credentials: 'omit', cache: 'no-store' }, false, expectedAccessToken);
  };
  requestMobileFeature = (path: string, init?: RequestInit, expectedAccessToken?: string): Promise<unknown> => {
    if (!path.startsWith('/api/v1/mobile/') || path.includes('..')) {
      return Promise.reject(new MASEApiError('Invalid mobile feature route.', 'invalid-response'));
    }
    // Mutations are never silently replayed; callers use server-owned attempt IDs.
    return this.request(path, init, init?.method === undefined || init.method === 'GET', expectedAccessToken);
  };
  getAccountDeletionEligibility = async (): Promise<AccountDeletionEligibility> => {
    const actor = await sessionStore.getActorMetadata();
    if (actor?.actorType !== 'patient') throw new MASEApiError('Patient access is required.', 'unauthenticated', 403);
    const token = await sessionStore.getAccessToken();
    if (!token) throw new MASEApiError('Session required.', 'unauthenticated', 401);
    const caps = await this.request('/api/v1/mobile/capabilities', { method: 'GET' }, false, token) as {
      actorType?: unknown; organizationId?: unknown; features?: { accountDeletion?: unknown };
    };
    if (caps?.actorType !== actor.actorType || caps.organizationId !== actor.organizationId ||
        caps.features?.accountDeletion !== true) throw new MASEApiError('Account deletion unavailable.', 'contract-unsupported');
    const result = await this.request(MASE_ENDPOINTS.accountDeletionEligibility, { method: 'GET' }, false, token);
    const current = await sessionStore.getActorMetadata();
    if (current?.id !== actor.id || current.organizationId !== actor.organizationId ||
        await sessionStore.getAccessToken() !== token) throw new MASEApiError('Session changed.', 'unauthenticated', 403);
    return parseAccountDeletionEligibility(result, actor);
  };
  requestAccountDeletion = async (confirmation: string): Promise<AccountDeletionResult> => {
    if (confirmation !== 'DELETE') throw new MASEApiError('Type DELETE to confirm.', 'invalid-response');
    const actor = await sessionStore.getActorMetadata();
    if (actor?.actorType !== 'patient') throw new MASEApiError('Patient access is required.', 'unauthenticated', 403);
    // Re-check server eligibility at confirmation time, not just when Profile opened.
    const eligibility = await this.getAccountDeletionEligibility();
    if (!eligibility.eligible || eligibility.patientId !== actor.id || eligibility.organizationId !== actor.organizationId) {
      throw new MASEApiError('Self-signup access is required.', 'unauthenticated', 403);
    }
    const currentActor = await sessionStore.getActorMetadata();
    const token = await sessionStore.getAccessToken();
    if (!token || currentActor?.actorType !== 'patient' || currentActor.id !== actor.id || currentActor.organizationId !== actor.organizationId) {
      throw new MASEApiError('The session changed. Sign in again.', 'unauthenticated', 403);
    }
    // Missing endpoint is a real 404/unavailable stub, never local deletion success.
    // No automatic retry of this destructive operation after a 401.
    return parseAccountDeletionResult(await this.request(MASE_ENDPOINTS.accountDelete, {
      method: 'POST', body: JSON.stringify({ confirmation: 'DELETE_MY_ACCOUNT' }),
    }, false, token), actor);
  };
  getIntakeAdmissions = () => this.request(MASE_ENDPOINTS.intakePatients, { method: 'GET' });
  getIntakeProgress = (patientId: string) => this.request(`${MASE_ENDPOINTS.intakeProgress}?patient_id=${encodeURIComponent(patientId)}`, { method: 'GET' });
  getIntakeBlockers = (patientId: string) => this.request(`${MASE_ENDPOINTS.intakeBlockers}?patient_id=${encodeURIComponent(patientId)}`, { method: 'GET' });
  getAdminCheckInQueue = () => this.request(MASE_ENDPOINTS.checkinQueue, { method: 'GET' }).then(parseAdminQueue);
  acknowledgeAlert = async (id: string): Promise<void> => {
    const alert = parseAlertMutation(await this.request(MASE_ENDPOINTS.alertAcknowledge, { method: 'POST', body: JSON.stringify({ id }) }), id);
    if (!alert.acknowledged) throw new MASEApiError('Alert was not acknowledged.', 'invalid-response');
  };
  constructor(private readonly baseUrl: string) {}

  private unsupported<T>(name: string): Promise<T> {
    return Promise.reject(new MASEApiError(`MASE V1 does not provide ${name}.`, 'contract-unsupported'));
  }

  private async request(path: string, init?: RequestInit, retry = true, expectedAccessToken?: string): Promise<unknown> {
    // Identity and permissions come only from the bearer token. Legacy intake
    // operations needing client identity selectors remain explicitly unavailable.
    const queryKeys = (path.split('?')[1] ?? '').split('&').map((item) => decodeURIComponent(item.split('=')[0]));
    let payload: Record<string, unknown> | null = null;
    if (typeof init?.body === 'string') {
      try { payload = JSON.parse(init.body); } catch { /* handled by the endpoint */ }
    }
    if (queryKeys.includes('role') || queryKeys.includes('patient_id') ||
        (payload && typeof payload === 'object' && ('role' in payload || 'patient_id' in payload))) {
      throw new MASEApiError('Client identity selectors are not supported by this mobile contract.', 'contract-unsupported');
    }
    if (!this.baseUrl) throw new MASEApiError(missingApiConfigurationMessage, 'configuration');
    if (config.environment !== 'development' && !/^https:\/\//i.test(this.baseUrl)) {
      throw new MASEApiError(invalidApiConfigurationMessage, 'configuration');
    }
    const token = await sessionStore.getAccessToken();
    if (expectedAccessToken && token !== expectedAccessToken) {
      throw new MASEApiError('The session changed. Sign in again.', 'unauthenticated', 403);
    }
    const publicAuthRoute = path === MASE_ENDPOINTS.login || path === MASE_ENDPOINTS.refresh;
    if (!token && !publicAuthRoute) throw new MASEApiError('A signed-in MASE session is required.', 'unauthenticated', 401);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    try {
      const response = await fetch(`${this.baseUrl.replace(/\/$/, '')}${path}`, {
        ...init,
        signal: controller.signal,
        headers: { Accept: 'application/json', 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...init?.headers },
      });
      if (response.status === 401 && retry && path !== MASE_ENDPOINTS.login && path !== MASE_ENDPOINTS.refresh) {
        const refreshToken = await sessionStore.getRefreshToken();
        if (refreshToken) {
          try {
            const refreshed = parseRefresh(await this.request(MASE_ENDPOINTS.refresh, {
              method: 'POST', body: JSON.stringify({ refreshToken }),
            }, false));
            await sessionStore.setTokens(refreshed.accessToken, refreshed.refreshToken);
            return this.request(path, init, false);
          } catch {
            if (token) await sessionStore.clearIfMatches(token).catch(() => undefined);
          }
        } else {
          if (token) await sessionStore.clearIfMatches(token).catch(() => undefined);
        }
      }
      if (response.status === 401 || response.status === 403) {
        let message = 'Your MASE session is no longer authorized.';
        try { const payload = await response.clone().json(); if (payload && typeof payload.error === 'string') message = payload.error; } catch { /* safe fallback */ }
        throw new MASEApiError(message, 'unauthenticated', response.status);
      }
      if (!response.ok) {
        let message = `MASE API request failed with status ${response.status}.`;
        let allowedEventTypes: string[] | undefined;
        try {
          const payload = await response.json();
          if (payload && typeof payload.error === 'string') message = payload.error;
          if (response.status === 409 && path.startsWith('/api/v1/mobile/time-clock/') &&
              Array.isArray(payload.allowed_event_types) &&
              payload.allowed_event_types.every((value: unknown) => typeof value === 'string' && ['clock_in', 'clock_out', 'break_start', 'break_end'].includes(value))) {
            allowedEventTypes = [...payload.allowed_event_types];
          }
        } catch { /* preserve safe fallback */ }
        throw new MASEApiError(message, 'http', response.status, allowedEventTypes);
      }
      if (response.status === 204) return undefined;
      const contentType = response.headers.get('content-type') ?? '';
      if (!contentType.includes('application/json')) throw new MASEApiError('MASE API returned an unsupported response.', 'invalid-response', response.status);
      return await response.json();
    } catch (error) {
      if (error instanceof MASEApiError) throw error;
      if (error instanceof Error && error.name === 'AbortError') throw new MASEApiError('MASE API request timed out. Try again.', 'timeout');
      throw new MASEApiError('Unable to reach MASE. Check your connection and try again.', 'network');
    } finally {
      clearTimeout(timeout);
    }
  }

  login = async (actorType: 'patient' | 'staff', email: string, password: string) => {
    const response = parseAuth(await this.request(MASE_ENDPOINTS.login, {
      method: 'POST', body: JSON.stringify({ actorType, email, password }),
    }, false));
    await sessionStore.setTokens(response.accessToken, response.refreshToken, response.actor);
    return response.actor;
  };
  getProfile = () => this.unsupported<UserProfile>('profile');
  getNextAppointment = async (): Promise<Appointment | null> => {
    const raw = await this.request(MASE_ENDPOINTS.appointments, { method: 'GET' });
    try {
      return parseAppointmentAssignment(raw);
    } catch (error) {
      throw new MASEApiError(error instanceof Error ? error.message : 'Invalid appointment assignment.', 'invalid-response');
    }
  };
  getCheckInStatus = (_appointmentId: string) => this.unsupported<CheckInStatus>('check-in status lookup');
  submitCheckIn = (appointmentId?: string) => this.request(MASE_ENDPOINTS.checkin, { method: 'POST', body: JSON.stringify(appointmentId ? { appointmentId } : {}) }).then(parseCheckIn);
  biometricCheckIn = (imageData: string, doseId?: string) =>
    this.request(MASE_ENDPOINTS.biometricCheckin, { method: 'POST', body: JSON.stringify({ imageData, doseId }) }).then((value) => {
      const raw = object(value);
      if (typeof raw.verified !== 'boolean') throw new MASEApiError('MASE response is missing verified.', 'invalid-response');
      return { verified: raw.verified, confidence: typeof raw.confidence === 'number' ? raw.confidence : undefined };
    });
  getTakeHomeEvent = () => this.unsupported<TakeHomeEvent | null>('take-home retrieval');
  validateTakeHomeCode = () => this.unsupported<'Verified' | 'Wrong Bottle' | 'Bottle Not Assigned'>('take-home validation');
  submitIdentityVerification = () => this.unsupported<'Verified' | 'Identity Verification Failed'>('identity verification');
  getMessages = () => this.request(MASE_ENDPOINTS.messages).then(parseMessages);
  sendMessage = (body: string, recipientId?: string) => this.request(MASE_ENDPOINTS.messages, { method: 'POST', body: JSON.stringify({ recipientId, body }) }).then(parseMessage);
  getNotifications = (filters: AlertFilters = {}) => {
    const query = new URLSearchParams();
    if (filters.source) query.set('source', filters.source);
    if (filters.includeAcknowledged) query.set('includeAcknowledged', 'true');
    const encoded = query.toString();
    return this.request(`${MASE_ENDPOINTS.alerts}${encoded ? `?${encoded}` : ''}`, { method: 'GET' }).then(parseAlerts);
  };
  getFieldVisits = () => this.request(MASE_ENDPOINTS.evvVisits).then(parseVisits);
  getDevices = () => this.request(MASE_ENDPOINTS.devices, { method: 'GET' }).then(parseDevices);
  startFieldVisit = (appointmentId: string, location?: { latitude: number; longitude: number }) =>
    this.request(MASE_ENDPOINTS.evvClockIn, { method: 'POST', body: JSON.stringify({ appointmentId, ...location }) }).then((value) => parseAction(value, appointmentId));
  completeFieldVisit = (appointmentId: string, tasks: Array<{ id: string; required: boolean; completed: boolean }>, location?: { latitude: number; longitude: number }) => {
    if (!location) return this.unsupported<EVVActionResult>('EVV clock-out without a live location');
    const normalizedTasks = tasks.map((task) => ({ id: task.id, required: task.required, completed: task.completed }));
    return this.request(MASE_ENDPOINTS.evvClockOut, { method: 'POST', body: JSON.stringify({ appointmentId, tasks: normalizedTasks, ...location }) }).then((value) => parseAction(value, appointmentId));
  };
getIntake = async (patientId?: string): Promise<PatientIntake | null> => { let path = MASE_ENDPOINTS.intakePatients; if (patientId) path = MASE_ENDPOINTS.intakeProgress + "?patient_id=" + encodeURIComponent(patientId); const raw = await this.request(path, { method: "GET" }); if (patientId) return raw as PatientIntake; const record = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>; const patients = Array.isArray(raw) ? raw : Array.isArray(record.patients) ? record.patients : Array.isArray(record.data) ? record.data : []; return (patients[0] as PatientIntake | undefined) || null; };
  private saveOrSubmitIntake = async (intakeId: string, version: string, answers: IntakeAnswerMap, submit: boolean): Promise<IntakeMutationResult> => {    const raw = await this.request(MASE_ENDPOINTS.intakeProgress, { method: "POST", body: JSON.stringify({ patient_id: intakeId, status: submit ? "active" : undefined, orientation_progress: submit ? 100 : undefined, completed_items: submit ? Object.keys(answers) : undefined, assessment_data: answers, workspace_state: { version, answers } }) });    return { ...(raw as Record<string, unknown>), intake: { id: intakeId, version, status: submit ? "ready-for-review" : "in-progress", title: "Patient Intake", completionPercentage: submit ? 100 : 0, sections: [], savedAnswers: answers }, validation: [] } as IntakeMutationResult;  };  saveIntakeDraft = (intakeId: string, version: string, answers: IntakeAnswerMap) => this.saveOrSubmitIntake(intakeId, version, answers, false);  submitIntake = (intakeId: string, version: string, answers: IntakeAnswerMap) => this.saveOrSubmitIntake(intakeId, version, answers, true);
  getBioPsychoSocialDraft = async (): Promise<BioPsychoSocialDraft> => {
    try {
      const response = await this.request(MASE_ENDPOINTS.bioPsychoSocial, { method: 'GET' });
      return sanitizeBioPsychoSocial(object(extractPayload(response))) as BioPsychoSocialDraft;
    } catch (error) {
      if (error instanceof MASEApiError && error.status === 404) throw new Error('This assessment is not available yet.');
      throw error;
    }
  };
  saveBioPsychoSocialDraft = async (draft: BioPsychoSocialDraft): Promise<BioPsychoSocialDraft> => {
    try {
      const response = await this.request(MASE_ENDPOINTS.bioPsychoSocial, { method: 'PUT', body: JSON.stringify(sanitizeBioPsychoSocial(draft)) });
      return sanitizeBioPsychoSocial(object(extractPayload(response))) as BioPsychoSocialDraft;
    } catch (error) {
      if (error instanceof MASEApiError && error.status === 404) throw new Error('This assessment is not available yet.');
      throw error;
    }
  };

  getTelehealthSession = (appointmentId?: string) => {
    if (!appointmentId) return this.unsupported<TelehealthSession>('telehealth without appointmentId');
    return this.request(`${MASE_ENDPOINTS.telehealth}?appointmentId=${encodeURIComponent(appointmentId)}`, { method: 'GET' }).then((value) => {
      const raw = object(value);
      if (raw.appointmentId !== appointmentId || typeof raw.canJoin !== 'boolean' || typeof raw.closed !== 'boolean') {
        throw new MASEApiError('MASE returned an invalid telehealth authorization.', 'invalid-response');
      }
      if (!raw.canJoin || raw.closed) throw new MASEApiError('This telehealth visit is not available to join right now.', 'http');
      const joinUrl = raw.joinUrl;
      if (typeof joinUrl !== 'string' || !joinUrl) throw new MASEApiError('MASE response is missing joinUrl.', 'invalid-response');
      return { url: joinUrl, provider: typeof raw.provider === 'string' ? raw.provider : undefined };
    });
  };
  registerPushToken = () => this.unsupported<void>('push registration');
  markNotificationRead = async (id: string): Promise<void> => {
    const alert = parseAlertMutation(await this.request(MASE_ENDPOINTS.alertRead, { method: 'POST', body: JSON.stringify({ id }) }), id);
    if (!alert.read) throw new MASEApiError('Alert was not marked read.', 'invalid-response');
  };
  setSession = (token: string, refreshToken?: string) => sessionStore.setTokens(token, refreshToken);
  clearSession = () => sessionStore.clear();
}

function isVisible(intake: PatientIntake, itemId: string, answers: IntakeAnswerMap) {
  const item = intake.sections.flatMap((section) => section.items).find((candidate) => candidate.id === itemId);
  if (!item?.condition) return true;
  const actual = answers[item.condition.questionId];
  return item.condition.operator === 'equals'
    ? actual === item.condition.value
    : Array.isArray(actual) && actual.includes(String(item.condition.value));
}

function validateIntake(intake: PatientIntake, answers: IntakeAnswerMap) {
  return intake.sections.flatMap((section) => section.items)
    .filter((item) => item.required && isVisible(intake, item.id, answers))
    .filter((item) => {
      const answer = answers[item.id];
      return answer === undefined || answer === '' || answer === false || (Array.isArray(answer) && answer.length === 0);
    })
    .map((item) => ({ itemId: item.id, message: `${item.title} is required.` }));
}

function calculateIntakeProgress(intake: PatientIntake, answers: IntakeAnswerMap) {
  const required = intake.sections.flatMap((section) => section.items).filter((item) => item.required && isVisible(intake, item.id, answers));
  if (required.length === 0) return 0;
  return Math.round(((required.length - validateIntake(intake, answers).length) / required.length) * 100);
}

function cloneIntake(intake: PatientIntake): PatientIntake {
  return JSON.parse(JSON.stringify(intake)) as PatientIntake;
}

export const maseApi: MASEApi = config.isMockMode
  ? new MockMASEApi()
  : new HttpMASEApi(config.apiBaseUrl);
