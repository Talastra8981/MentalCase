# Memory Engine Roadmap Current

Last updated: 2026-06-22

## Current Roadmap View

| Phase | Status | Current Assessment |
| --- | --- | --- |
| 1A Foundation | 100% | Complete |
| 1B Local Memory | 100% for MVP scope | Complete for Memory Engine MVP |
| 1C Ingestion | 100% | Complete |
| 1D Retrieval | 100% | Complete |
| 1E Citations | 100% | Complete |
| 1F Entities/Relationships | 85% | Functional but still heuristic |
| 1G Timelines | 80% | Functional but still heuristic |
| 1H Matter Memory MVP | 100% for MVP scope | Complete |

## What Changed In The Roadmap

The key shift is that the repository is no longer blocked on local memory or matter memory assembly.

The following capabilities now exist and are verified:

1. Synthetic seeded matter reset/recreate
2. Synthetic document ingest
3. Matter memory rebuild
4. Retrieval with citations
5. Stable entities, relationships, and timelines for the seeded fixture
6. Duplicate-free reruns
7. Validation in both local/private and Supabase-backed modes

That moves 1B and 1H from partial implementation into MVP-complete status.

## Recommended Next Sequence

The next roadmap should stay inside the Memory Engine quality layer before any legal-app workflow work starts.

### Priority 1: Phase 1F Quality Hardening

Focus:

1. Better deterministic alias resolution
2. Better organization/person disambiguation
3. Stronger typed relationships beyond co-mention
4. Review-aware merge/split operations for canonical entities

Exit condition:

The seeded synthetic fixture continues to pass while relationship and entity outputs become more semantically specific.

### Priority 2: Phase 1G Quality Hardening

Focus:

1. Better event normalization across paraphrases
2. Stronger event typing
3. Better handling for undated chronology
4. Stable timeline assertions for the seeded fixture

Exit condition:

Equivalent synthetic events collapse reliably into the same matter timeline representation.

### Priority 3: Local/Private Ergonomics

Focus:

1. Explicit private-mode reset/reseed commands
2. Better fixture controls and documentation
3. Optional UI controls for demo-only local verification

Exit condition:

An operator can verify the Memory Engine entirely with synthetic data without manual cleanup.

## What Should Not Start Yet

Do not begin these until 1F and 1G quality are stronger:

1. Legal drafting workflows
2. Deposition generation workflows
3. Evidence discovery copilots
4. Any workflow that assumes analyst-grade semantic memory quality

## Current Recommended Milestone Target

The next milestone should be:

`Memory Engine Quality Pass 1`

Its goal should be to raise the quality of entities, relationships, and timelines while keeping the existing synthetic-only acceptance harness green in both local and Supabase-backed modes.