# Phase 2A Portable Memory Roadmap

## Goal

This roadmap translates the Phase 2A architecture into an implementation sequence.

This roadmap is planning only.

- No runtime changes are included here.
- No legal-app workflows are included here.
- All validation should continue to use synthetic/demo data only.

## Recommended Milestone Sequence

### Milestone 2A.1 Package Specification

Objective:

Define the portable memory package contract before any exporter or importer is built.

Deliverables:

1. package manifest schema
2. snapshot payload schema
3. provenance schema
4. checksum and package identity rules
5. package classes and import modes

Exit criteria:

1. package sections are frozen for v1
2. version fields are defined
3. compatibility rules are documented

### Milestone 2A.2 Snapshot Boundary Design

Objective:

Define exactly what memory state is exportable and when.

Deliverables:

1. export boundary rules for matter memory
2. included versus excluded artifact list
3. attachment handling policy
4. reviewed versus unreviewed memory policy

Exit criteria:

1. export operates on a stable rebuild boundary conceptually
2. package counts can be asserted deterministically

### Milestone 2A.3 Import Compatibility Model

Objective:

Define how portable packages enter new workspaces without ambiguous merges.

Deliverables:

1. new-matter import strategy
2. merge import strategy
3. reference-only import strategy
4. conflict-class matrix
5. compatibility rejection rules

Exit criteria:

1. import conflict policy is explicit
2. version mismatch behavior is documented

### Milestone 2A.4 Provenance And Lineage Model

Objective:

Make imported memory traceable and defensible.

Deliverables:

1. source provenance record shape
2. import lineage record shape
3. reviewed-memory posture rules
4. package-origin identity rules

Exit criteria:

1. every imported package can answer where it came from
2. reused memory does not lose package origin

### Milestone 2A.5 Mode Compatibility Plan

Objective:

Ensure portability works for both current runtime modes.

Deliverables:

1. local/private mode export/import requirements
2. Supabase-backed export/import requirements
3. UUID and identity remapping rules
4. attachment path translation rules

Exit criteria:

1. local/private and hosted mode semantics are aligned at the package boundary
2. storage implementation details stay beneath the portability layer

### Milestone 2A.6 Validation Strategy

Objective:

Define how portable memory will be proven safe before implementation proceeds.

Deliverables:

1. synthetic fixture package set
2. export/import acceptance scenarios
3. duplicate-free reimport scenarios
4. cross-project reuse scenarios
5. local/private and hosted parity scenarios

Exit criteria:

1. a synthetic-only validation matrix exists before implementation begins

## Recommended First Implementation Order After Architecture Approval

When implementation starts later, the safest order is:

1. package manifest and schema definitions
2. exporter for synthetic matter snapshots in local/private mode
3. importer for new-matter local/private mode
4. acceptance harness for export/import round-trip
5. Supabase-backed compatibility layer
6. merge import mode
7. provenance surfacing and package registry concepts

This order minimizes risk because it proves the package boundary in the simplest runtime mode first.

## Risks To Manage

### Risk 1: Accidental Database Dump Design

If the package mirrors storage tables too literally, portability becomes brittle.

Mitigation:

Define package structure around matter memory concepts rather than raw persistence implementation.

### Risk 2: Provenance Loss During Import

If imported memory looks indistinguishable from native memory, trust and reuse degrade.

Mitigation:

Make provenance first-class in the package and in import lineage records.

### Risk 3: Local And Hosted Divergence

If the package depends too much on one runtime mode, parity breaks.

Mitigation:

Treat the package layer as runtime-independent and validate both modes with the same synthetic fixtures.

### Risk 4: Unbounded Merge Semantics

If merge behavior is underspecified, imports can silently corrupt memory shape.

Mitigation:

Start with new-matter import only, then add merge modes later with explicit conflict policy.

### Risk 5: Premature Personal-Memory Coupling

If package design assumes a future personal-memory model too early, the current matter-memory layer can become distorted.

Mitigation:

Preserve forward compatibility, but keep matter memory as the primary boundary in Phase 2A.

## Success Criteria For Phase 2A

Phase 2A is successful when the team has:

1. a complete portable memory package architecture
2. a complete importer/exporter lifecycle definition
3. explicit versioning and compatibility rules
4. explicit provenance and snapshot rules
5. a synthetic-only validation plan for local/private and Supabase-backed modes
6. a safe implementation order for later phases

## Recommended Next Step

The single safest next step after this architecture review is:

`Phase 2A.1 Package Specification`

That work should define the exact manifest, snapshot, provenance, and checksum shapes before any exporter or importer code is written.