---
name: Staff time-clock boundaries
description: User requirements for the MASE staff GPS clock-in/out feature and its integration boundary.
---

Staff time clock is staff-only and reachable from Home behind an EMR capabilities flag. Show authoritative status and since time, and today's punch history. Support clock_in, clock_out, break_start, and break_end, with Clock In, Clock Out, Start Break, and End Break actions. Staff act only on their own record using the existing bearer JWT.

**Why:** The user specified this feature and updated the EMR design to include breaks and non-blocking flagged punches.

**How to apply:** Attempt fresh GPS at each event and send latitude, longitude, and accuracyMeters when available. The server decides geofence using per-location radii (approximately 150 m default); do not enforce a client-side radius. Outside-area and GPS-denied/unavailable punches are allowed, never blocked: display the server's flag/reason for manager review as a non-blocking notice. Do not fabricate coordinates or reuse stale GPS when unavailable; its exact request representation awaits the contract. Invalid transitions return 409 with allowed event types; display those and reconcile authoritative status. No passive/background tracking is implied.

Use the normal OS location permission prompt. No separate consent screen and no facial/biometric check.

**Why:** The user explicitly replaced the earlier consent-screen and blocking-location proposal.

**How to apply:** Permission denial or location acquisition failure must not prevent submission. Distinguish accepted-but-flagged events from actual request failures and never show a successful event before server confirmation.

The EMR side is being built separately. Use a clean adapter/stub and list required endpoints until the real contract is supplied. App side only; no backend changes or publishing.

**Why:** The user explicitly reserved the EMR implementation for separate work.

**How to apply:** The EMR design places three operations under /api/v1/mobile/time-clock: current status, record an event, and history. Exact paths/JSON await the EMR PR; earlier /staff-clock endpoint and consent proposals are superseded. Unsupported stubs must never manufacture a recorded punch.
