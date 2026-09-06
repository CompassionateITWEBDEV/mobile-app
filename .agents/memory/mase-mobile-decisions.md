---
name: MASE Mobile decisions
description: Durable product boundaries for the MASE Mobile companion.
---

MASE Mobile is a companion bridge, not a clinical system of record. The existing MASE Behavioral Health OS owns authorization, clinical status, telehealth sessions, wearable authorization, and take-home verification decisions.

**Why:** The mobile client must remain safe to ship before all live MASE contracts are available and must not create competing clinical truth.

**How to apply:** Keep live integrations behind typed service interfaces, keep preview data visibly isolated in development mode, and never encode medication, role, or permission decisions in the client.