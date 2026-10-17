# MASE Mobile routes and group activities

App-side only. No publishing, backend/schema changes, live fixture data,
badge awards, host controls, or time-clock changes.

## Navigation

- Staff Messages is a visible tab only when `features.messages` is true.
- Patient `/intake` requires `features.intake`; live mode renders the existing
  live Bio-Psycho-Social assessment, not the mock admission questionnaire.
- Patient `/take-home` requires `features.takehome`; live mode renders the
  existing dose workflow. Its real consent, assignment, camera/location and
  server-verification requirements are unchanged. Mock-only device biometrics
  are not promoted to live proof.
- Patient Home and Telehealth link to `/group-activity`. Signed-out users,
  staff and mock-mode sessions cannot mount the game screen.
- `/group-activity?joinCode=ABC123` prefills only the code. EMR links of the form
  `https://mase-emr.com/patient-portal/group-activity?activity=<id>` resolve to a
  join code through the authenticated roster-scoped list. If the activity is
  not in that bounded list, ask the counselor for a code. No pasted URL is fetched.

## Exact EMR requests

- `GET /api/patient-portal/group-activities`
- `POST /api/patient-portal/group-activities/join` with `{joinCode,nickname}`
- `GET /api/patient-portal/group-activities/<id>`
- `POST /api/patient-portal/group-activities/<id>` with `{action}`
- `GET /api/patients/<authenticated-patient-id>/activity-badges` only

The mobile bearer is scoped to the existing signed-in patient. No patient,
organization or role selectors in game bodies. Only the six participant action
types from EMR are sent; the returned nickname is used, never the profile name.
No POST replay/offline queue or optimistic scoring. Counselor-start/review/close,
clue selection, points, team management and badge awards stay on the web.

### Current upstream access blockers — do not bypass

Source inspected in CompassionateITWEBDEV/MASE-Behavioral-Health-EMR-dev:

- `lib/group-activities/server.ts` delegates patient auth to
  `getPatientIdFromRequest`. `lib/auth/patient-portal-auth.ts` accepts the signed
  patient-portal cookie with identity/MFA checks, **not the mobile bearer JWT**.
  Native mobile login alone therefore cannot authorize these routes today.
- `chartBadgesForPatient` calls `requireStaffHost`, making the named chart badge
  endpoint staff-only today. The patient activity-home response independently
  includes authoritative, already-awarded badges and activity points.

The owner must make these routes accept properly scoped mobile patient
authentication (preserving roster, organization, active-account and MFA rules),
and permit self-only badge reads or confirm the patient-home badge feed as the
mobile contract. No such backend changes were made here.

The mobile transport deliberately omits ambient browser cookies: an unrelated
portal session must never select another patient. A portal-specific 401/403 is
an explicit feature error, not a reason to erase or refresh the mobile session.
Do not forward cookies, mint portal sessions, use service-role keys, or build an
unauthenticated companion proxy. Do not mark these routes live-verified until
the owner supplies an authorized synthetic SRC-TEST patient session.

## Realtime and privacy

Mirrors `lib/group-activities/realtime.ts` and the channel lifecycle of
`components/group-activities/use-live-activity.ts`:

- Supabase channel `group-activity:<activityId>`, broadcast event `snapshot`.
- Use the **same EMR Supabase project**, via build-time public settings
  `EXPO_PUBLIC_MASE_SUPABASE_URL` and `EXPO_PUBLIC_MASE_SUPABASE_ANON_KEY`.
  Never use a service-role key. No new Supabase backend/project is created.
- Subscribe only after authenticated activity access. Validate nickname-only
  state, activity ID, status/revision and timestamp. Treat public broadcasts as
  update hints and fetch authenticated state before rendering changed scores.
- Mirror the EMR's two-second GET polling for reconciliation. Missing broadcast
  settings and connection failures are visibly reported; no fake connection.
- Remove subscriptions on leave, background, blur and logout. Clear sensitive
  view data and invalidate late replies; background resume uses GET, not POST.
- No raw payload logging, analytics, persistent game storage or profile names.
  Only whitelisted participant fields render. Identifier/PHI patterns and
  private/host fields fail closed. Text checks cannot determine whether a user
  has typed a real person's name; nickname/privacy instructions and EMR checks
  remain essential.

## Five participant boards

1. Recovery Jeopardy: view counselor-selected clues and team scores; discuss
   answers verbally. The EMR defines no participant Jeopardy answer POST.
2. Coping Skills Card Battle: short coping pitch and unlocked vote.
3. Values Auction: whole-number bid within server-returned remaining purse.
4. Two Truths and a Goal: three statements, own goal selection, guess the
   focused participant's goal; other participants' goal indexes render only
   after counselor reveal.
5. Group Streak Board: own check-in, group progress and read-only goals.

Lobby/review/closed boards disable moves. Group game points are not awarded
badges or payroll/clinical completion. Only EMR-confirmed counselor awards display.

## How to test

1. Run `pnpm --filter @workspace/mase-mobile run typecheck` and
   `pnpm --filter @workspace/mase-mobile exec node --test scripts/*regression.test.*`.
   Regression fixtures are isolated synthetic data, never a live-mode fallback.
2. In an approved **SRC-TEST** EMR org only, use mock/test patient accounts
   rostered in counselor-created sessions. Never test with real patients.
3. Confirm staff Messages appears/disappears with the messages flag. Confirm
   `/intake` and `/take-home` open their live workflows with their flags true,
   and flags false/direct links/signed-out/staff paths are denied.
4. After EMR auth support is available, join each game from Patient Home or
   Telehealth by code and session link; use a nickname unrelated to identity.
   Verify lobby/live/review/closed transitions and each allowed move.
5. Make counselor changes on the web; confirm broadcast/poll reconciliation.
   Test disconnect/background/resume/logout and rejected/failed moves without
   success fabrication or duplicate POSTs.
6. Verify badges remain absent until counselor approval, then refresh the
   activity list to see confirmed awards. No mobile award action should exist.

If auth, public realtime settings or SRC-TEST accounts are unavailable, report
those as unverified prerequisites rather than testing against another org.
