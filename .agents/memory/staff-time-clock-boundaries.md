---
name: Staff time-clock boundaries
description: User requirements for the MASE staff GPS clock-in/out feature and its integration boundary.
---

Staff time clock is staff-only and reachable from Home behind an EMR capabilities flag. Show authoritative status and since time, and today's punch history. Support clock_in, clock_out, break_start, and break_end, with Clock In, Clock Out, Start Break, and End Break actions. Staff act only on their own record using the existing bearer JWT.

**Why:** The user specified this feature and updated the EMR design to include breaks and non-blocking flagged punches.

**How to apply:** Attempt fresh GPS at each event. The server decides geofence using per-location radii (approximately 150 m default); do not enforce a client-side radius. Outside-area, poor-accuracy, and GPS-denied/unavailable/timeout punches are allowed, never blocked: display the server's flag/reason for manager review as a non-blocking notice. Do not fabricate coordinates or reuse stale GPS when unavailable. Invalid transitions return 409 with allowed event types; display those and reconcile authoritative status. No passive/background tracking is implied.

Use the normal OS location permission prompt. No separate consent screen and no facial/biometric check.

**Why:** The user explicitly replaced the earlier consent-screen and blocking-location proposal.

**How to apply:** Permission denial or location acquisition failure must not prevent submission. Distinguish accepted-but-flagged events from actual request failures and never show a successful event before server confirmation.

A recorded, flagged punch is not proof of payroll approval. Supervisor-approved and rejected records must remain distinct even when neither is flagged.

**Why:** The EMR contract separates event recording from manager review; promising that a flagged punch "counts" could imply an unconfirmed payroll outcome.

**How to apply:** Say saved/recorded for review, not approved or payable, unless the authoritative review result supports that statement.

The EMR side is built separately. Use the supplied mobile contract behind a clean adapter. App side only; no backend changes or publishing.

**Why:** The user explicitly reserved the EMR implementation for separate work.

**How to apply:** The supplied EMR contract has three operations: current status, record an event, and history. Earlier /staff-clock and consent proposals are superseded. Unsupported adapters must never manufacture a recorded punch. Do not equate an HR employee ID with an authentication user ID, infer access from EVV, or silently enable the feature when its capability is absent.
