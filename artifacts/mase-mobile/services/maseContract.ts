export const MASE_ENDPOINTS = {
  login: '/api/v1/mobile/auth/login',
  refresh: '/api/v1/mobile/auth/refresh',
  checkin: '/api/v1/mobile/checkin',
  biometricCheckin: '/api/v1/mobile/biometric-checkin',
  telehealth: '/api/v1/mobile/telehealth',
  messages: '/api/v1/mobile/messages',
  evvVisits: '/api/v1/mobile/evv/visits',
  evvClockIn: '/api/v1/mobile/evv/clock-in',
  evvClockOut: '/api/v1/mobile/evv/clock-out',
} as const;