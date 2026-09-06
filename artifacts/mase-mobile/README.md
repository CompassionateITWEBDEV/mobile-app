# MASE Mobile

MASE Mobile is an Android-first React Native companion for the existing MASE Behavioral Health OS. It is intentionally not a second EMR, telehealth platform, wearable backend, or medication authorization engine. MASE remains the source of truth.

## Run on Android from Windows

1. Open the MASE Mobile artifact preview and use **Preview on your phone** to scan the Expo QR code with Expo Go.
2. Keep the Android phone and development machine on a network that can reach the Replit preview URL.
3. For camera, biometric, notifications, and location flows, grant permissions when prompted.
4. Use the profile screen's preview role switch to inspect patient and staff navigation while development mock mode is enabled.

## Development mock mode

The first build runs with an explicit, visible development indicator when `EXPO_PUBLIC_MASE_API_BASE_URL` is empty. Mock data is isolated in `services/maseApi.ts` and is never used when a real base URL is configured or when `EXPO_PUBLIC_MASE_MOCK_MODE=false`.

Copy `.env.example` to the environment used by the app and set:

```text
EXPO_PUBLIC_MASE_API_BASE_URL=
EXPO_PUBLIC_MASE_APP_ENV=development
EXPO_PUBLIC_MASE_MOCK_MODE=true
EXPO_PUBLIC_APP_NAME=MASE Mobile
```

## Expo Development Build

Expo Go can preview the JavaScript UI and camera/location/biometric permission flows. BLE scanning and pairing require an Expo Development Build with the eventual wearable adapter and native BLE package configured. The app keeps that integration behind a `WearableAdapter` boundary; it must connect to the existing MASE Wearables authorization APIs rather than creating a new device backend.

## MASE contracts still needed

The production adapter expects contracts for:

- Short-lived login/session tokens, refresh, logout/revocation, and role/permission retrieval.
- Today's eligible appointment, check-in submission, and server-driven status updates.
- Authorized telehealth session handoff/deep-link or in-app session URL.
- Eligible take-home event, barcode validation, server-side identity/face verification, location policy, and final result.
- Communication Center conversation history, message send, and delivery/read state.
- Push-token registration, deep-link notification payloads, and preference controls.
- Authorized field visits, one-time location verification, notes/tasks, start, and completion.
- Wearable authorization, BLE device session start/end, and device status.

No production credentials or PHI are included in this repository.