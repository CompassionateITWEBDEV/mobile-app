# MASE Mobile

MASE Mobile is an Android-first Expo companion that securely bridges patients and authorized staff to the existing MASE Behavioral Health OS.

## Run & Operate

- `pnpm --filter @workspace/api-server run dev` — run the API server (port 5000)
- `pnpm --filter @workspace/mase-mobile run dev` — run the Expo mobile preview
- `pnpm --filter @workspace/mase-mobile run typecheck` — typecheck the mobile app
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from the OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- Required env: `DATABASE_URL` — Postgres connection string

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- API: Express 5
- DB: PostgreSQL + Drizzle ORM
- Validation: Zod (`zod/v4`), `drizzle-zod`
- API codegen: Orval (from OpenAPI spec)
- Build: esbuild (CJS bundle)

## Where things live

- `artifacts/mase-mobile/app/` — Expo Router screens for patient and staff flows
- `artifacts/mase-mobile/components/mase-ui.tsx` — shared mobile UI primitives
- `artifacts/mase-mobile/store/AppContext.tsx` — hydrated role, MASE state, and local preview state
- `artifacts/mase-mobile/services/maseApi.ts` — typed MASE API boundary and isolated development mock adapter
- `artifacts/mase-mobile/config/env.ts` — mock/live mode and API base URL configuration
- `artifacts/mase-mobile/README.md` — Android testing, development build, and required MASE contracts

## Architecture decisions

- MASE remains authoritative: the mobile client captures evidence and submits actions; it does not determine medication, role, or clinical eligibility.
- Mock mode is explicit and visible; it activates only without a configured MASE base URL unless explicitly disabled.
- Native-sensitive workflows use Expo-compatible capabilities now and keep BLE behind an adapter boundary for a future Expo Development Build.

## Product

Patients can check in, see appointment status, complete server-authorized take-home verification, launch existing telehealth, message the care team, and review notifications. Authorized staff can manage field visits and connect smart glasses through the companion bridge.

## User preferences

- Keep the app Android-first and iOS-compatible.
- Never turn this companion into a second EMR, telehealth platform, or wearable backend.

## Gotchas

- Expo Go is sufficient for JavaScript and camera/location/biometric previews; BLE pairing requires an Expo Development Build.
- Never place production credentials or PHI in mock data, logs, or `.env.example`.

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details
