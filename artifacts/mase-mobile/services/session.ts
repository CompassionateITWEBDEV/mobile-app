import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

const ACCESS_TOKEN_KEY = 'mase-access-token';
const REFRESH_TOKEN_KEY = 'mase-refresh-token';
const ACTOR_METADATA_KEY = 'mase-actor-metadata';
export interface MASEActorMetadata {
  actorType: 'patient' | 'staff';
  id: string;
  organizationId: string;
  email: string | null;
  firstName: string | null;
  lastName: string | null;
  clientNumber?: string | null;
  role?: string | null;
  fullName?: string | null;
}
type SessionListener = (hasSession: boolean) => void;
const listeners = new Set<SessionListener>();

function notify(hasSession: boolean) {
  listeners.forEach((listener) => listener(hasSession));
}

export interface MASESessionStore {
  getAccessToken(): Promise<string | null>;
  getRefreshToken(): Promise<string | null>;
  getActorMetadata(): Promise<MASEActorMetadata | null>;
  setTokens(accessToken: string, refreshToken: string | undefined, actor?: MASEActorMetadata): Promise<void>;
  setAccessToken(token: string): Promise<void>;
  clear(): Promise<void>;
  clearIfMatches(token: string): Promise<boolean>;
}
function parseActor(value: string | null): MASEActorMetadata | null {
  if (!value) return null;
  try {
    const raw = JSON.parse(value) as Record<string, unknown>;
    if ((raw.actorType !== 'patient' && raw.actorType !== 'staff') || typeof raw.id !== 'string' || !raw.id || typeof raw.organizationId !== 'string' || !raw.organizationId) return null;
    const nullable = (key: string) => raw[key] === null || typeof raw[key] === 'string';
    if (!nullable('email') || !nullable('firstName') || !nullable('lastName')) return null;
    if (raw.actorType === 'patient' && !nullable('clientNumber')) return null;
    if (raw.actorType === 'staff' && (!nullable('role') || !nullable('fullName'))) return null;
    return raw as unknown as MASEActorMetadata;
  } catch { return null; }
}

let sessionOperation: Promise<void> = Promise.resolve();
let webSession: {
  accessToken: string;
  refreshToken: string | null;
  actor: MASEActorMetadata | null;
} | null = null;

function runExclusive<T>(operation: () => Promise<T>): Promise<T> {
  const result = sessionOperation.then(operation, operation);
  sessionOperation = result.then(() => undefined, () => undefined);
  return result;
}

/**
 * Native sessions use SecureStore. Web sessions live only in memory for this
 * page's lifetime: never persist bearer/refresh tokens in browser storage.
 * Reloading or closing the page requires signing in again.
 */
export const sessionStore: MASESessionStore = {
  getAccessToken: () =>
    runExclusive(async () => (Platform.OS === 'web' ? webSession?.accessToken ?? null : SecureStore.getItemAsync(ACCESS_TOKEN_KEY))),
  getRefreshToken: () =>
    runExclusive(async () => (Platform.OS === 'web' ? webSession?.refreshToken ?? null : SecureStore.getItemAsync(REFRESH_TOKEN_KEY))),
  getActorMetadata: () =>
    runExclusive(async () => {
      if (Platform.OS === 'web') return webSession?.actor ?? null;
      const value = await SecureStore.getItemAsync(ACTOR_METADATA_KEY);
      if (!value) return null;
      return parseActor(value);
    }),
  setTokens: (accessToken, refreshToken, actor) =>
    runExclusive(async () => {
      if (Platform.OS === 'web') {
        webSession = {
          accessToken,
          refreshToken: refreshToken ?? (actor ? null : webSession?.refreshToken ?? null),
          actor: actor ?? webSession?.actor ?? null,
        };
        notify(true);
        return;
      }
      if (actor) await SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY);
      await SecureStore.setItemAsync(ACCESS_TOKEN_KEY, accessToken);
      if (refreshToken) await SecureStore.setItemAsync(REFRESH_TOKEN_KEY, refreshToken);
      if (actor) await SecureStore.setItemAsync(ACTOR_METADATA_KEY, JSON.stringify(actor));
      notify(true);
    }),
  setAccessToken: (token) =>
    runExclusive(async () => {
      if (Platform.OS === 'web') {
        webSession = { accessToken: token, refreshToken: webSession?.refreshToken ?? null, actor: webSession?.actor ?? null };
        notify(true);
      } else {
        await SecureStore.setItemAsync(ACCESS_TOKEN_KEY, token);
        notify(true);
      }
    }),
  clear: () =>
    runExclusive(async () => {
      notify(false);
      if (Platform.OS === 'web') {
        webSession = null;
      } else {
        await SecureStore.deleteItemAsync(ACCESS_TOKEN_KEY);
        await SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY);
        await SecureStore.deleteItemAsync(ACTOR_METADATA_KEY);
      }
    }),
  clearIfMatches: (token) =>
    runExclusive(async () => {
      if (Platform.OS === 'web') {
        if (webSession?.accessToken !== token) return false;
        webSession = null;
        notify(false);
        return true;
      }
      const currentToken = await SecureStore.getItemAsync(ACCESS_TOKEN_KEY);
      if (currentToken !== token) return false;
      notify(false);
      await SecureStore.deleteItemAsync(ACCESS_TOKEN_KEY);
      await SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY);
      await SecureStore.deleteItemAsync(ACTOR_METADATA_KEY);
      return true;
    }),
};

export function subscribeToSession(listener: SessionListener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}