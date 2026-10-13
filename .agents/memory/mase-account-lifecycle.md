---
name: MASE account lifecycle
description: Patient account-deletion scope and legally retained clinical records.
---

In-app account deletion is for patients who originally created their accounts through self-signup only. Staff accounts and staff-created or staff-invited patient accounts are managed and disabled by EMR admins.

**Why:** The user requires an in-app deletion path for self-signup patients for Apple App Review Guideline 5.1.1(v), without extending account-management authority to other account types.

**How to apply:** Use authoritative original account provenance from EMR. Do not infer creation source from current admission status, intake completion, patient role, or staff-review flags. Self-signup eligibility must survive completion of intake/admission.

Account deletion disables the login and requests actual account deletion; legally required medical records remain subject to MASE's retention policy and applicable HIPAA/state-law obligations.

**Why:** The user explicitly prohibited deleting clinical records. Disabling a login alone must not be represented as completed account erasure.

**How to apply:** Require deliberate confirmation and server-confirmed request acceptance before signing out. Missing backend support stays explicitly unavailable. Clinical retention and permanent deletion of non-retained account data belong to EMR, not this companion.
