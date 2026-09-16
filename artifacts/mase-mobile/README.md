# MASE Mobile

MASE Mobile is an Android-first React Native companion for the existing MASE Behavioral Health OS. It is intentionally not a second EMR, telehealth platform, wearable backend, or medication authorization engine. MASE remains the source of truth.

## Run on Android from Windows

1. Open the MASE Mobile artifact preview and use **Preview on your phone** to scan the Expo QR code with Expo Go.
2. Keep the Android phone and development machine on a network that can reach the Replit preview URL.
3. For camera, biometric, notifications, and location flows, grant permissions when prompted.
4. Use the profile screen's preview role switch to inspect patient and staff navigation while development mock mode is enabled.

## Role-switch smoke test

Repeat this short preview check after upgrading Expo Router or changing the tab layout:

1. Start the `artifacts/mase-mobile: expo` workflow and open the MASE Mobile preview.
2. Confirm the Profile tab shows `PATIENT` and the bottom tabs are exactly **Home**, **Messages**, **Alerts**, and **Profile**. Staff-only **Visits** and **Devices** tabs should not be visible.
3. From Profile, press **Preview as staff** once. Wait for the role-change alert to dismiss, then confirm the profile card shows `STAFF` and the bottom tabs are exactly **Home**, **Visits**, **Devices**, **Alerts**, and **Profile**.
4. Press **Preview as patient**, then repeat the same Staff → Patient switch at least two more times. Each switch should settle on the expected five-tab or four-tab configuration without redirecting away from Profile.
5. During the sequence, verify there is no redirect loop, route flicker that never settles, red error screen, or `Maximum update depth exceeded` message in the preview or workflow/browser logs.

This smoke test covers in-session switching only. Persistence after a full app restart is tracked separately.

## Development mock mode

The first build runs with an explicit, visible development indicator when `EXPO_PUBLIC_MASE_MOCK_MODE=true`. Mock data is isolated in `services/maseApi.ts`. Staging and production fail closed: they require an absolute HTTPS `EXPO_PUBLIC_MASE_API_BASE_URL` and `EXPO_PUBLIC_MASE_MOCK_MODE=false`; they never silently fall back to mock data.

Copy `.env.example` to the environment used by the app and set:

```text
EXPO_PUBLIC_MASE_API_BASE_URL=
EXPO_PUBLIC_MASE_APP_ENV=development
EXPO_PUBLIC_MASE_MOCK_MODE=true
EXPO_PUBLIC_APP_NAME=MASE Mobile
EXPO_PUBLIC_MASE_TELEHEALTH_HOSTS=
```

Live mode also requires the existing MASE authentication provider to place an
access token in the native secure session boundary (`sessionStore`). This
repository intentionally does not invent a login provider or store secrets on
web. The endpoint map in `services/maseContract.ts` is an integration
assumption and every path and response envelope must be confirmed against the
existing MASE API before production rollout.
Live telehealth links also fail closed unless their HTTPS host appears in the
comma-separated `EXPO_PUBLIC_MASE_TELEHEALTH_HOSTS` allowlist.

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
- Patient-scoped admission intake:
  - `GET /v1/mobile/patient/intake/assigned` returns the authorized, versioned intake or `null`.
  - `PUT /v1/mobile/patient/intakes/:id/draft` accepts `{ version, answers }` and returns `{ intake, validation }`.
  - `POST /v1/mobile/patient/intakes/:id/submit` accepts `{ version, answers, confirmation: true }` and returns the MASE-confirmed intake plus validation issues.
  - MASE must enforce the authenticated patient scope, reject stale versions or unavailable records, calculate authoritative completion, and own draft/final status.
  - Intake notifications use a non-sensitive title/body and a payload such as `{ kind: "intake", route: "/intake", intakeId }`; answers must never appear in notification copy.
- Authorized field visits, one-time location verification, notes/tasks, start, and completion.
- Wearable authorization, BLE device session start/end, and device status.

No production credentials or PHI are included in this repository.