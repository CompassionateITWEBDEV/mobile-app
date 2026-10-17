export type AppEnvironment = 'development' | 'staging' | 'production';

const apiBaseUrl = process.env.EXPO_PUBLIC_MASE_API_BASE_URL?.trim() ?? '';
const requestedMockMode = process.env.EXPO_PUBLIC_MASE_MOCK_MODE;
const requestedEnvironment = process.env.EXPO_PUBLIC_MASE_APP_ENV ?? 'development';
const environment: AppEnvironment =
  requestedEnvironment === 'development' || requestedEnvironment === 'staging' || requestedEnvironment === 'production'
    ? requestedEnvironment
    : 'production';
const isProductionLike = environment === 'staging' || environment === 'production';
const telehealthAllowedHosts = (process.env.EXPO_PUBLIC_MASE_TELEHEALTH_HOSTS ?? '')
  .split(',')
  .map((host) => host.trim().toLowerCase())
  .filter(Boolean);

export const config = {
  apiBaseUrl,
  environment,
  hasValidEnvironment: requestedEnvironment === environment,
  telehealthAllowedHosts,
  // Public EMR Supabase project settings only; never a service-role key.
  activityRealtimeUrl: process.env.EXPO_PUBLIC_MASE_SUPABASE_URL?.trim() || process.env.EXPO_PUBLIC_SUPABASE_URL?.trim() || '',
  activityRealtimePublishableKey: process.env.EXPO_PUBLIC_MASE_SUPABASE_PUBLISHABLE_KEY?.trim() ||
    process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() ||
    process.env.EXPO_PUBLIC_MASE_SUPABASE_ANON_KEY?.trim() || process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY?.trim() || '',
  appName: process.env.EXPO_PUBLIC_APP_NAME ?? 'MASE Mobile',
  // Missing URLs may only imply mock mode during local development. Live
  // environments fail closed instead of silently serving development data.
  isMockMode: !isProductionLike && requestedMockMode === 'true',
};

export const missingApiConfigurationMessage =
  'MASE_API_BASE_URL is not configured. Connect the MASE Behavioral Health OS before leaving development mode.';
export const invalidApiConfigurationMessage =
  'MASE_API_BASE_URL must be an absolute HTTPS URL in staging and production.';