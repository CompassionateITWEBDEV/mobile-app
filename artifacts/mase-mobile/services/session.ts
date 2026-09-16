import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

const ACCESS_TOKEN_KEY = 'mase-access-token';
type SessionListener = (hasSession: boolean) => void;
const listeners = new Set<SessionListener>();

function notify(hasSession: boolean) {
  listeners.forEach((listener) => listener(hasSession));
}

export interface MASESessionStore {
  getAccessToken(): Promise<string | null>;
  setAccessToken(token: string): Promise<void>;
  clear(): Promise<void>;
  clearIfMatches(token: string): Promise<boolean>;
}

let sessionOperation: Promise<void> = Promise.resolve();

function runExclusive<T>(operation: () => Promise<T>): Promise<T> {
  const result = sessionOperation.then(operation, operation);
  sessionOperation = result.then(() => undefined, () => undefined);
  return result;
}

/**
 * Native sessions use SecureStore. Web deliberately has no secret storage:
 * callers must provide a platform-appropriate auth bridge before live use.
 */
export const sessionStore: MASESessionStore = {
  getAccessToken: () =>
    runExclusive(async () => (Platform.OS === 'web' ? null : SecureStore.getItemAsync(ACCESS_TOKEN_KEY))),
  setAccessToken: (token) =>
    runExclusive(async () => {
      if (Platform.OS !== 'web') {
        await SecureStore.setItemAsync(ACCESS_TOKEN_KEY, token);
        notify(true);
      }
    }),
  clear: () =>
    runExclusive(async () => {
      notify(false);
      if (Platform.OS !== 'web') await SecureStore.deleteItemAsync(ACCESS_TOKEN_KEY);
    }),
  clearIfMatches: (token) =>
    runExclusive(async () => {
      if (Platform.OS === 'web') return false;
      const currentToken = await SecureStore.getItemAsync(ACCESS_TOKEN_KEY);
      if (currentToken !== token) return false;
      notify(false);
      await SecureStore.deleteItemAsync(ACCESS_TOKEN_KEY);
      return true;
    }),
};

export function subscribeToSession(listener: SessionListener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}