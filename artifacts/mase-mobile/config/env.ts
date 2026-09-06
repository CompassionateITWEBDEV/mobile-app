export type AppEnvironment = 'development' | 'staging' | 'production';

const apiBaseUrl = process.env.EXPO_PUBLIC_MASE_API_BASE_URL?.trim() ?? '';
const requestedMockMode = process.env.EXPO_PUBLIC_MASE_MOCK_MODE;

export const config = {
  apiBaseUrl,
  environment: (process.env.EXPO_PUBLIC_MASE_APP_ENV ?? 'development') as AppEnvironment,
  appName: process.env.EXPO_PUBLIC_APP_NAME ?? 'MASE Mobile',
  isMockMode:
    requestedMockMode === 'true' ||
    (requestedMockMode !== 'false' && apiBaseUrl.length === 0),
};

export const missingApiConfigurationMessage =
  'MASE_API_BASE_URL is not configured. Connect the MASE Behavioral Health OS before leaving development mode.';