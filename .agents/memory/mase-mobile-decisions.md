---
name: MASE Mobile decisions
description: Durable product boundaries for the MASE Mobile companion.
---

MASE Mobile is a companion bridge, not a clinical system of record. The existing MASE Behavioral Health OS owns authorization, clinical status, telehealth sessions, wearable authorization, and take-home verification decisions.

**Why:** The mobile client must remain safe to ship before all live MASE contracts are available and must not create competing clinical truth.

**How to apply:** Keep live integrations behind typed service interfaces, keep preview data visibly isolated in development mode, and never encode medication, role, or permission decisions in the client.

Role-specific Expo Router tabs must be separate fixed navigator configurations. Do not change individual tab `href` values during render when role changes.

**Why:** Dynamic role-based `href` updates caused Expo Router to repeatedly reconcile bottom-tab linking state and hit React's maximum update depth error.

**How to apply:** Select a memoized patient or staff tab navigator by role, use stable route sets, and use distinct tab route names for staff-only modules that also have stack screens.

Expo Router auto-registers every route file in a tab directory. A null `tabBarButton` only hides navigation; capability-restricted routes require navigator-level protected guards.

**Why:** Hidden routes remain directly deep-linkable. Live-only contract restrictions and signed-out boundaries must prevent mounting, not merely remove visible buttons.

**How to apply:** Keep role navigators stable, use protected groups for session or capability gates, and use null tab buttons only for supported routes that should remain reachable without a tab button.

Admin screen visibility stays limited to authenticated staff with the exact returned role `admin`, even when an EMR endpoint also permits super-admin or front-desk permissions.

**Why:** The user required strict Admin screens that are never visible to patients or ordinary staff. Wider server capability is not permission to widen the requested mobile product surface.

**How to apply:** Preserve the narrower screen guard unless the user explicitly changes it. EMR still owns authorization for each request; never infer clinical-action permissions from screen visibility.

Rejected requests must invalidate only the exact access token they used, and all asynchronous state commits must be scoped to the session that started them.

**Why:** A delayed 401 from an old token can otherwise clear a newly rotated session, while an in-flight request can restore prior-user clinical data after logout.

**How to apply:** Serialize token mutations, use compare-and-clear invalidation, and ignore results whose session generation no longer matches the active session.