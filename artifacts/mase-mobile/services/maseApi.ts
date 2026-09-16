import { config, missingApiConfigurationMessage } from '@/config/env';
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
} from '@/types/mase';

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
}

export class HttpMASEApi implements MASEApi {
  constructor(private readonly baseUrl: string) {}

  private async request<T>(path: string, init?: RequestInit): Promise<T> {
    if (!this.baseUrl) throw new Error(missingApiConfigurationMessage);
    const response = await fetch(`${this.baseUrl}${path}`, {
      ...init,
      headers: { 'Content-Type': 'application/json', ...init?.headers },
    });
    if (!response.ok) throw new Error(`MASE API request failed with status ${response.status}.`);
    return (await response.json()) as T;
  }

  getProfile = () => this.request<UserProfile>('/v1/mobile/profile');
  getNextAppointment = () => this.request<Appointment | null>('/v1/mobile/appointments/next');
  getCheckInStatus = (appointmentId: string) =>
    this.request<CheckInStatus>(`/v1/mobile/appointments/${appointmentId}/check-in`);
  submitCheckIn = (appointmentId: string) =>
    this.request<CheckInStatus>(`/v1/mobile/appointments/${appointmentId}/check-in`, { method: 'POST' });
  getTakeHomeEvent = () => this.request<TakeHomeEvent | null>('/v1/mobile/take-home/events/eligible');
  validateTakeHomeCode = (eventId: string, code: string) =>
    this.request<'Verified' | 'Wrong Bottle' | 'Bottle Not Assigned'>(
      `/v1/mobile/take-home/events/${eventId}/validate`,
      { method: 'POST', body: JSON.stringify({ code }) },
    );
  submitIdentityVerification = (eventId: string) =>
    this.request<'Verified' | 'Identity Verification Failed'>(
      `/v1/mobile/take-home/events/${eventId}/identity`,
      { method: 'POST' },
    );
  getMessages = () => this.request<ConversationMessage[]>('/v1/mobile/messages');
  sendMessage = (body: string) =>
    this.request<ConversationMessage>('/v1/mobile/messages', {
      method: 'POST',
      body: JSON.stringify({ body }),
    });
  getNotifications = () => this.request<AppNotification[]>('/v1/mobile/notifications');
  getFieldVisits = () => this.request<FieldVisit[]>('/v1/mobile/field-visits');
  getDevices = () => this.request<DeviceRecord[]>('/v1/mobile/wearables/devices');
  startFieldVisit = (visitId: string, location?: { latitude: number; longitude: number }) =>
    this.request<FieldVisit>(`/v1/mobile/field-visits/${visitId}/start`, {
      method: 'POST',
      body: JSON.stringify({ location }),
    });
  completeFieldVisit = (visitId: string, notes: string) =>
    this.request<FieldVisit>(`/v1/mobile/field-visits/${visitId}/complete`, {
      method: 'POST',
      body: JSON.stringify({ notes }),
    });
  getIntake = () => this.request<PatientIntake | null>('/v1/mobile/patient/intake/assigned');
  saveIntakeDraft = (intakeId: string, version: string, answers: IntakeAnswerMap) =>
    this.request<IntakeMutationResult>(`/v1/mobile/patient/intakes/${intakeId}/draft`, {
      method: 'PUT',
      body: JSON.stringify({ version, answers }),
    });
  submitIntake = (intakeId: string, version: string, answers: IntakeAnswerMap) =>
    this.request<IntakeMutationResult>(`/v1/mobile/patient/intakes/${intakeId}/submit`, {
      method: 'POST',
      body: JSON.stringify({ version, answers, confirmation: true }),
    });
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