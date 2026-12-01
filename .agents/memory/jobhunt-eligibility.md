---
name: Job opportunity matching
description: Product rules for matching student profiles to official job and exam notices.
---

Job eligibility must use deterministic comparisons against structured rules taken from an official notice. Keep the official source evidence visible. Missing profile details must remain unknown or require more information, not become an automatic failure. Do not assume a higher qualification is equivalent unless the notice explicitly says so. Never present an eligibility match as a prediction of selection.

**Why:** The JobHunt specification requires explainable notice-based checks and does not allow unsupported equivalence or selection predictions.

**How to apply:** JobHunt should discover official notices online across central and state recruitment sources. Preserve the official source and last-checked time, and keep uncertain or manually curated records hidden until a Superadmin reviews them. Use these rules when changing search, indexing, matching, or eligibility language. Keep personal recommendations separate from the recruiting authority's final decision.
