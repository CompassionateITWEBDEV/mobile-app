/**
 * MASE mobile endpoint map.
 *
 * These paths are client-side integration assumptions and MUST be confirmed
 * against the existing MASE API contract before production rollout.
 */
export const MASE_ENDPOINTS = {
  profile: '/v1/mobile/profile',
  appointmentsNext: '/v1/mobile/appointments/next',
  appointmentCheckIn: (appointmentId: string) => `/v1/mobile/appointments/${encodeURIComponent(appointmentId)}/check-in`,
  takeHomeEligible: '/v1/mobile/take-home/events/eligible',
  takeHomeValidate: (eventId: string) => `/v1/mobile/take-home/events/${encodeURIComponent(eventId)}/validate`,
  takeHomeIdentity: (eventId: string) => `/v1/mobile/take-home/events/${encodeURIComponent(eventId)}/identity`,
  messages: '/v1/mobile/messages',
  notifications: '/v1/mobile/notifications',
  notificationRead: (notificationId: string) => `/v1/mobile/notifications/${encodeURIComponent(notificationId)}/read`,
  pushTokens: '/v1/mobile/notifications/push-tokens',
  fieldVisits: '/v1/mobile/field-visits',
  fieldVisitStart: (visitId: string) => `/v1/mobile/field-visits/${encodeURIComponent(visitId)}/start`,
  fieldVisitComplete: (visitId: string) => `/v1/mobile/field-visits/${encodeURIComponent(visitId)}/complete`,
  devices: '/v1/mobile/wearables/devices',
  intakeAssigned: '/v1/mobile/patient/intake/assigned',
  intakeDraft: (intakeId: string) => `/v1/mobile/patient/intakes/${encodeURIComponent(intakeId)}/draft`,
  intakeSubmit: (intakeId: string) => `/v1/mobile/patient/intakes/${encodeURIComponent(intakeId)}/submit`,
  telehealthSession: '/v1/mobile/telehealth/session',
} as const;