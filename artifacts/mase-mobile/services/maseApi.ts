import { config, invalidApiConfigurationMessage, missingApiConfigurationMessage } from '@/config/env';
import { MASE_ENDPOINTS } from '@/services/maseContract';
import { sessionStore } from '@/services/session';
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
} from '@/types/mase';

export interface PushTokenRegistration {
  token: string;
  platform: 'ios' | 'android';
  deviceId?: string;
}

export class MASEApiError extends Error {
  constructor(
    message: string,
    readonly code: 'configuration' | 'unauthenticated' | 'timeout' | 'network' | 'http' | 'invalid-response',
    readonly status?: number,
  ) {
    super(message);
    this.name = 'MASEApiError';
  }
}

export interface MASEApi {
  getProfile(): Promise<UserProfile>;
  getNextAppointment(): Promise<Appointment | null>;
  getCheckInStatus(appointmentId: string): Promise<CheckInStatus>;
  submitCheckIn(appointmentId: string): Promise<CheckInStatus>;
  getTakeHomeEvent(): Promise<TakeHomeEvent | null>;
  validateTakeHomeCode(eventId: string, code: string): Promise<'Verified' | 'Wrong Bottle' | 'Bottle Not Assigned'>;
  submitIdentityVerification(eventId: string): Promise<'Verified' | 'Identity Verification Failed'>;
  getMessages(): Promise<ConversationMessage[]>;
  sendMessage(body: string): Promise<ConversationMessage>;
  getNotifications(): Promise<AppNotification[]>;
  getFieldVisits(): Promise<FieldVisit[]>;
  getDevices(): Promise<DeviceRecord[]>;
  startFieldVisit(visitId: string, location?: { latitude: number; longitude: number }): Promise<FieldVisit>;
  completeFieldVisit(visitId: string, notes: string): Promise<FieldVisit>;
  getIntake(): Promise<PatientIntake | null>;
  saveIntakeDraft(intakeId: string, version: string, answers: IntakeAnswerMap): Promise<IntakeMutationResult>;
  submitIntake(intakeId: string, version: string, answers: IntakeAnswerMap): Promise<IntakeMutationResult>;
  getTelehealthSession(): Promise<TelehealthSession>;
  registerPushToken(registration: PushTokenRegistration): Promise<void>;
  markNotificationRead(notificationId: string): Promise<void>;
  setSession(token: string): Promise<void>;
  clearSession(): Promise<void>;
}

const wait = async (milliseconds = 250) =>
  new Promise<void>((resolve) => setTimeout(resolve, milliseconds));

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
    return { ...visit };
  }

  async completeFieldVisit(visitId: string, _notes: string) {
    await wait(500);
    const visit = mockState.fieldVisits.find((item) => item.id === visitId);
    if (!visit) throw new Error('Field visit was not found.');
    visit.status = 'Completed';
    return { ...visit };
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

  async setSession(_token: string) {}

  async clearSession() {}
}

export class HttpMASEApi implements MASEApi {
  constructor(private readonly baseUrl: string) {}

  private async request<T>(path: string, init?: RequestInit): Promise<T> {
    if (!this.baseUrl) throw new MASEApiError(missingApiConfigurationMessage, 'configuration');
    if (config.environment !== 'development' && !/^https:\/\//i.test(this.baseUrl)) {
      throw new MASEApiError(invalidApiConfigurationMessage, 'configuration');
    }
    const token = await sessionStore.getAccessToken();
    if (!token) throw new MASEApiError('A signed-in MASE session is required.', 'unauthenticated', 401);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    try {
      const response = await fetch(`${this.baseUrl.replace(/\/$/, '')}${path}`, {
        ...init,
        signal: controller.signal,
        headers: { Accept: 'application/json', 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, ...init?.headers },
      });
      if (response.status === 401 || response.status === 403) {
        await sessionStore.clearIfMatches(token).catch(() => undefined);
        throw new MASEApiError('Your MASE session is no longer authorized.', 'unauthenticated', response.status);
      }
      if (!response.ok) throw new MASEApiError(`MASE API request failed with status ${response.status}.`, 'http', response.status);
      if (response.status === 204) return undefined as T;
      const contentType = response.headers.get('content-type') ?? '';
      if (!contentType.includes('application/json')) throw new MASEApiError('MASE API returned an unsupported response.', 'invalid-response', response.status);
      return (await response.json()) as T;
    } catch (error) {
      if (error instanceof MASEApiError) throw error;
      if (error instanceof Error && error.name === 'AbortError') throw new MASEApiError('MASE API request timed out. Try again.', 'timeout');
      throw new MASEApiError('Unable to reach MASE. Check your connection and try again.', 'network');
    } finally {
      clearTimeout(timeout);
    }
  }

  getProfile = () => this.request<UserProfile>(MASE_ENDPOINTS.profile);
  getNextAppointment = () => this.request<Appointment | null>(MASE_ENDPOINTS.appointmentsNext);
  getCheckInStatus = (appointmentId: string) =>
    this.request<CheckInStatus>(MASE_ENDPOINTS.appointmentCheckIn(appointmentId));
  submitCheckIn = (appointmentId: string) =>
    this.request<CheckInStatus>(MASE_ENDPOINTS.appointmentCheckIn(appointmentId), { method: 'POST' });
  getTakeHomeEvent = () => this.request<TakeHomeEvent | null>(MASE_ENDPOINTS.takeHomeEligible);
  validateTakeHomeCode = (eventId: string, code: string) =>
    this.request<'Verified' | 'Wrong Bottle' | 'Bottle Not Assigned'>(
      MASE_ENDPOINTS.takeHomeValidate(eventId),
      { method: 'POST', body: JSON.stringify({ code }) },
    );
  submitIdentityVerification = (eventId: string) =>
    this.request<'Verified' | 'Identity Verification Failed'>(
      MASE_ENDPOINTS.takeHomeIdentity(eventId),
      { method: 'POST' },
    );
  getMessages = () => this.request<ConversationMessage[]>(MASE_ENDPOINTS.messages);
  sendMessage = (body: string) =>
    this.request<ConversationMessage>(MASE_ENDPOINTS.messages, {
      method: 'POST',
      body: JSON.stringify({ body }),
    });
  getNotifications = () => this.request<AppNotification[]>(MASE_ENDPOINTS.notifications);
  getFieldVisits = () => this.request<FieldVisit[]>(MASE_ENDPOINTS.fieldVisits);
  getDevices = () => this.request<DeviceRecord[]>(MASE_ENDPOINTS.devices);
  startFieldVisit = (visitId: string, location?: { latitude: number; longitude: number }) =>
    this.request<FieldVisit>(MASE_ENDPOINTS.fieldVisitStart(visitId), {
      method: 'POST',
      body: JSON.stringify({ location }),
    });
  completeFieldVisit = (visitId: string, notes: string) =>
    this.request<FieldVisit>(MASE_ENDPOINTS.fieldVisitComplete(visitId), {
      method: 'POST',
      body: JSON.stringify({ notes }),
    });
  getIntake = () => this.request<PatientIntake | null>(MASE_ENDPOINTS.intakeAssigned);
  saveIntakeDraft = (intakeId: string, version: string, answers: IntakeAnswerMap) =>
    this.request<IntakeMutationResult>(MASE_ENDPOINTS.intakeDraft(intakeId), {
      method: 'PUT',
      body: JSON.stringify({ version, answers }),
    });
  submitIntake = (intakeId: string, version: string, answers: IntakeAnswerMap) =>
    this.request<IntakeMutationResult>(MASE_ENDPOINTS.intakeSubmit(intakeId), {
      method: 'POST',
      body: JSON.stringify({ version, answers, confirmation: true }),
    });
  getTelehealthSession = () => this.request<TelehealthSession>(MASE_ENDPOINTS.telehealthSession, { method: 'POST' });
  registerPushToken = (registration: PushTokenRegistration) =>
    this.request<void>(MASE_ENDPOINTS.pushTokens, { method: 'POST', body: JSON.stringify(registration) });
  markNotificationRead = (notificationId: string) =>
    this.request<void>(MASE_ENDPOINTS.notificationRead(notificationId), { method: 'POST' });
  setSession = (token: string) => sessionStore.setAccessToken(token);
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