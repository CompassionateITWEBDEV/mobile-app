import { maseApi, MASEApiError } from './maseApi';
import type { AccountDeletionEligibility } from './accountDeletionContract';
import type { Feed } from '@/types/operations';

export function accountDeletionErrorMessage(error: unknown): string {
  if (error instanceof MASEApiError && (error.status === 404 || error.code === 'contract-unsupported')) {
    return 'Account deletion is not connected to MASE yet. No deletion was confirmed. Contact info@mase.health with questions.';
  }
  if (error instanceof MASEApiError && (error.status === 401 || error.status === 403)) {
    return 'This session is not authorized for self-signup account deletion. Sign in again or contact info@mase.health.';
  }
  return 'MASE could not confirm this request. Please try again or contact info@mase.health. Do not assume your account was deleted.';
}

export async function loadAccountDeletionEligibility(): Promise<Feed<AccountDeletionEligibility>> {
  try {
    return { status: 'available', data: await maseApi.getAccountDeletionEligibility() };
  } catch (error) {
    const unavailable = error instanceof MASEApiError && (error.status === 404 || error.code === 'contract-unsupported');
    return { status: unavailable ? 'not-available' : 'error', message: accountDeletionErrorMessage(error) };
  }
}
