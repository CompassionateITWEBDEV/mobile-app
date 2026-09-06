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

Expo Router auto-registers every route file in a tab directory, so each role-specific navigator must statically register inactive route files with a null `tabBarButton`.

**Why:** A fixed navigator can still display auto-discovered routes from the other role unless those files are explicitly rendered as non-buttons; dynamic `href` changes are unsafe for this purpose.

**How to apply:** Keep the inactive registrations static in each memoized navigator, and verify the visible tab labels in the preview after router upgrades.