---
name: MASE extension boundaries
description: User-set scope for Eva, take-home dose accountability, and patient/staff alerts.
---

For the Eva, take-home dose accountability, and chart/callback alerts work: propose a plan first and do not build until approved. Finish Delete my account first. App side only; no backend changes. Integrate approved live EMR contracts and keep unsupported features explicitly unavailable. Never publish.

**Why:** The user explicitly set these boundaries.

**How to apply:** Do not treat approval of mobile implementation as approval to change EMR or publish. Unsupported checks and notification delivery must remain explicitly unavailable, not simulated successful clinical operations.

Eva must use a configurable patient/staff phone line, not the sales line. Take-home verification must respect facial-biometric and location consents from self-signup. Keep separate, uncluttered screens and do not cache PHI beyond the session.

**Why:** These are explicit product and privacy requirements from the user.

**How to apply:** Read authoritative consent and authorization from EMR, distinguish device permissions from consent, and clear session-scoped clinical information when the session ends.

Mobile requests must use the existing bearer JWT and never send `role` or `patient_id`. Gate screens on the EMR capabilities response. Eva chat/voice stay disabled while `evaSessions` is false.

**Why:** The user explicitly required these boundaries when authorizing the live-contract integration.

**How to apply:** Do not bypass a disabled feature or add client identity selectors to recover an unsupported legacy flow; require a compatible EMR contract instead.

The approved take-home plan uses a live-camera patient attestation, not retained consumption video or automated proof of ingestion.

**Why:** The approved plan limits captured evidence to the requested metadata and transient identity verification, avoiding an unapproved clinical-video retention policy.

**How to apply:** Retained video, biometric enrollment and actual identity/liveness decisions require separate EMR authorization and policy; do not add them implicitly as mobile enhancements.
