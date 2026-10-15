import * as Location from 'expo-location';
import type { ClockLocation } from '@/types/timeClock';
import { validClockLocation } from './timeClockContract';

const missing = (location_status: 'denied' | 'unavailable' | 'timeout'): ClockLocation =>
  ({ location_status, latitude: null, longitude: null, accuracy_m: null });
export async function captureClockLocation(): Promise<ClockLocation> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const permission = await Location.requestForegroundPermissionsAsync();
    if (!permission.granted) return missing('denied');
    if (!(await Location.hasServicesEnabledAsync())) return missing('unavailable');
    const result = await Promise.race([
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }),
      new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), 15000); }),
    ]);
    if (!result) return missing('timeout');
    const location = { location_status: 'ok' as const, latitude: result.coords.latitude,
      longitude: result.coords.longitude, accuracy_m: result.coords.accuracy };
    // Never invent a fix. Poor accuracy (>100 m) is still sent for server review.
    if (location.accuracy_m === null || !validClockLocation(location as ClockLocation) ||
        !Number.isFinite(result.timestamp) || Date.now() - result.timestamp > 30000 || result.timestamp > Date.now() + 1000) return missing('unavailable');
    return location as ClockLocation;
  } catch (error) {
    const raw = error as { code?: unknown; name?: unknown };
    if (raw?.code === 1 || raw?.name === 'NotAllowedError' || raw?.code === 'ERR_LOCATION_UNAUTHORIZED') return missing('denied');
    if (raw?.code === 3 || raw?.code === 'ERR_LOCATION_TIMEOUT') return missing('timeout');
    return missing('unavailable');
  }
  finally { if (timer) clearTimeout(timer); }
}
