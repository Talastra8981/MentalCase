# Memory Engine MVP Status

Last validated: 2026-06-22

## Scope

This status is for the Memory Engine only.

- No legal-app workflows are included in this milestone.
- Validation uses only synthetic demo documents.
- Validation covers local/private mode and Supabase-backed mode.

## Current Phase Status

| Phase | Area | Status | Notes |
| --- | --- | --- | --- |
| 1A | Foundation | 100% | Next.js scaffold, TypeScript config, local store, Supabase integration, migrations, hosted runtime verification, lint, and build are working. |
| 1B | Local Memory | MVP complete | Local fallback persistence, synthetic seeded matter reset/reseed, rebuild, retrieval, and duplicate-free reruns are verified. |
| 1C | Ingestion | 100% | Text, PDF, and image ingestion paths are implemented with storage persistence and ingestion lineage. |
| 1D | Retrieval | 100% | Chunking, deterministic embeddings, hybrid retrieval, and result display are working. |
| 1E | Citations | 100% | Source spans and citations are generated and used downstream. |
| 1F | Entities/Relationships | 85% | Canonical entity consolidation and relationship dedupe work, but semantic quality remains heuristic. |
| 1G | Timelines | 80% | Matter-level event consolidation works, but event typing and normalization still need quality work. |
| 1H | Matter Memory MVP | MVP complete | Reset, ingest, rebuild, retrieve, assert, and rerun now pass in both local/private and Supabase-backed modes. |

## What Was Validated

The following checks passed on 2026-06-22:

1. `npm run verify:demo-memory`
2. `npm run lint`
3. `npm run build`
4. `npm run verify:hosted`

`verify:demo-memory` passed in both runtime modes:

1. `local-fallback`
2. `supabase-ready`

The acceptance harness validated a seeded synthetic matter with these exact outputs:

- 3 documents
- 3 chunks
- 6 citations
- 8 canonical entities
- 7 relationships
- 4 timeline events
- 16 graph nodes
- 14 graph edges
- 27 evidence links

It also confirmed that rerunning the same seeded demo matter does not create duplicate documents, duplicate canonical entities, duplicate relationships, or duplicate timeline rows.

## MVP Completion Definition

Memory Engine MVP is considered complete when all of the following are true using only synthetic/demo data:

1. A seeded matter can be reset or recreated into a known state.
2. Seeded documents can be ingested repeatedly without duplicate drift.
3. Matter memory can be rebuilt from stored evidence.
4. Retrieval returns matter-scoped results with citations.
5. Canonical entities, relationships, and timelines are stable for the seeded matter.
6. The same acceptance flow passes in local/private mode and in Supabase-backed mode.

That definition is now satisfied by the current repository.

## Remaining Non-MVP Gaps

These are quality and hardening gaps, not MVP blockers:

1. Entity resolution is still heuristic rather than analyst-grade.
2. Relationship semantics are still shallow and mostly co-mention based.
3. Timeline/event normalization is still deterministic and pattern-driven.
4. Model-backed extraction is implemented but still credential-gated.
5. Private-mode UX and fixture ergonomics are still minimal.

## Immediate Conclusion

The Memory Engine MVP is ready.

- 1A is complete.
- 1B is ready for use and can be treated as complete for MVP scope.
- 1H is complete for MVP scope.
- The next work should improve quality in 1F and 1G before starting legal-app workflows.