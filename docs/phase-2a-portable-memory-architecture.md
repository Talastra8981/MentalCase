# Phase 2A Portable Memory Architecture

## Objective

Phase 2A defines how Memory Engine outputs become portable, versioned, provenance-aware packages that can move across environments and eventually across products.

This phase is architecture only.

- No runtime implementation is included in this phase.
- No legal-app workflows are included in this phase.
- No real legal documents are required or assumed.
- All examples and validation inputs should remain synthetic/demo data.

## Why Portable Memory Exists

Memory Engine MVP v1 established a matter-scoped system that can:

1. ingest evidence
2. derive chunks and citations
3. build canonical entities, relationships, and timelines
4. rebuild matter memory deterministically
5. validate the result in local/private mode and Supabase-backed mode

Phase 2A answers the next question:

How should that memory move safely between environments, projects, and future personal-memory systems without losing trust, provenance, or compatibility?

## Design Goals

Portable memory packages must support:

1. deterministic export from an existing matter memory state
2. deterministic import into a compatible memory engine
3. stable versioning for package formats and schema evolution
4. provenance for where each memory package came from and how it was produced
5. immutable snapshots for audit and reproducibility
6. selective cross-project reuse
7. compatibility with local/private mode
8. compatibility with Supabase-backed mode
9. future compatibility with a personal-memory layer

Portable memory should preserve trust boundaries.

It should not be treated as an uncontrolled blob export. It should be a structured, inspectable, and versioned memory package with evidence lineage intact.

## Core Concept

The portable unit is a `Memory Package`.

A memory package is a structured export of matter memory at a point in time.

It contains:

1. package manifest
2. package version metadata
3. source matter metadata
4. derived memory artifacts
5. provenance chain
6. integrity metadata
7. optional binary attachments or attachment references

The package is not a database dump.

The package is a portable memory representation centered on the matter memory model rather than raw storage tables.

## Architecture Overview

```mermaid
flowchart LR
    A[Local/Private Memory Engine] --> D[Portable Memory Exporter]
    B[Supabase-Backed Memory Engine] --> D
    D --> E[Memory Package Manifest]
    D --> F[Snapshot Payload]
    D --> G[Provenance Record]
    D --> H[Integrity Metadata]
    E --> I[Portable Package]
    F --> I
    G --> I
    H --> I
    I --> J[Package Registry or Local Archive]
    I --> K[Portable Memory Importer]
    K --> L[New Local/Private Workspace]
    K --> M[New Supabase-Backed Workspace]
    K --> N[Future Personal Memory Layer]
```

## 1. Portable Memory Packages

### Definition

A portable memory package is a self-describing bundle representing one exported memory snapshot.

### Minimum Package Sections

1. `manifest.json`
2. `snapshot.json`
3. `provenance.json`
4. `checksums.json`
5. optional `attachments/` directory or attachment index

### Package Boundaries

The package should capture memory-layer content, not unrelated application state.

Included:

1. matter metadata required for import context
2. document metadata required to interpret evidence lineage
3. source spans and citations
4. chunks and retrieval-supporting memory artifacts when portability requires them
5. canonical entities, aliases, relationships, events, timelines, graph projections, and evidence links
6. review status where review posture affects memory quality

Excluded by default:

1. user sessions
2. UI preferences
3. ephemeral ingestion job state
4. machine-local temporary files
5. unrelated application workflow state

### Package Variants

Define package classes early even if only one is implemented first.

1. `full-memory-package`: includes full matter memory payload and attachment references
2. `derived-memory-package`: includes derived memory layer without original binary attachments
3. `review-package`: includes only reviewed/canonical memory intended for reuse

## 2. Export/Import Workflow

### Export Workflow

Export should follow these stages:

1. select source matter and package class
2. resolve compatible snapshot boundary
3. serialize package manifest and payload
4. compute checksums and package identity
5. stamp provenance metadata
6. write portable artifact

### Import Workflow

Import should follow these stages:

1. validate package structure and version
2. validate checksums and manifest integrity
3. evaluate compatibility rules
4. preview import scope and conflicts
5. choose import mode
6. materialize memory into target runtime
7. record import provenance and package lineage

### Import Modes

1. `new-matter-import`: create a new matter from the package
2. `merge-into-existing-matter`: merge package memory into an existing matter with explicit conflict policy
3. `reference-only-import`: ingest package metadata and provenance without full materialization

### Conflict Policy

Conflict handling must be explicit, not implicit.

Supported conflict classes should include:

1. matter identity conflict
2. document identity conflict
3. canonical entity conflict
4. timeline overlap conflict
5. attachment availability conflict
6. package-version compatibility conflict

## 3. Memory Versioning

Versioning must exist at three levels.

### Package Format Version

Tracks the portable package specification itself.

Example:

- `packageFormatVersion: 1.0.0`

### Memory Schema Version

Tracks the memory model expected by the exporter/importer.

Example:

- `memorySchemaVersion: phase1-memory-v1`

### Snapshot Revision

Tracks the exported state instance.

Example:

- `snapshotRevision: 2026-06-22T23:00:00Z`

### Versioning Rules

1. package format changes follow semantic versioning
2. importers must declare supported package format ranges
3. breaking schema changes require migration adapters or explicit rejection
4. the importer must never silently coerce incompatible package content

## 4. Memory Provenance

Provenance is mandatory because portable memory must remain defensible.

Each package should capture:

1. source runtime mode
2. source repository or system identity
3. source matter identifier and reference code
4. export timestamp
5. exporter version
6. snapshot source counts
7. attachment handling policy
8. whether the package includes reviewed or unreviewed memory

Each imported package should also generate import provenance:

1. imported package id
2. import timestamp
3. importer version
4. target runtime mode
5. merge policy applied
6. compatibility checks performed

### Provenance Principle

Portable memory should always answer:

1. where did this memory come from
2. what evidence and derived state were included
3. what version produced it
4. how did it enter the current workspace

## 5. Memory Snapshots

Snapshots are immutable point-in-time exports.

They exist to support:

1. reproducibility
2. rollback
3. auditability
4. package comparison
5. offline transfer

### Snapshot Shape

A snapshot should represent the selected matter memory at a stable rebuild boundary.

That means export should occur after:

1. ingestion is complete
2. derived memory has been rebuilt
3. package counts can be asserted consistently

### Snapshot Identity

Snapshot identity should be content-aware rather than timestamp-only.

Recommended fields:

1. package id
2. source matter id
3. snapshot revision
4. checksum digest for the payload

## 6. Cross-Project Reuse

Portable memory packages should support reuse without collapsing trust boundaries.

### Reuse Scenarios

1. move a synthetic memory fixture from one workspace into another
2. seed demo environments consistently across projects
3. reuse reviewed canonical memory in a related project
4. prepare future shared knowledge bundles with traceable provenance

### Reuse Guardrails

1. reuse should be explicit and operator-controlled
2. package import should preserve original package identity
3. imported memory should retain provenance rather than masquerading as native source data
4. review state should be clearly marked as imported if it did not originate locally

## 7. Compatibility With Local/Private Mode

Portable memory must work without hosted infrastructure.

### Local/Private Requirements

1. export can run from `.data/workspace.json` based state
2. import can materialize memory into local/private state only
3. packages can be stored entirely on local disk
4. attachment handling can remain file-based and offline-capable
5. no hosted service dependency is required to inspect a package

### Local/Private Principle

Portable memory should strengthen private mode, not weaken it.

The package must remain inspectable and usable even when network access is unavailable.

## 8. Compatibility With Supabase-Backed Mode

Portable memory must also map cleanly into the hosted runtime.

### Supabase-Backed Requirements

1. export can derive from Supabase-backed memory state
2. import can materialize into hosted tables and storage-compatible structures
3. imported package provenance must remain visible after hosted materialization
4. package import must tolerate stable UUID remapping where required by the target runtime
5. package import must preserve evidence linkage and review state semantics

### Hosted Principle

Portable memory should not require raw database dumps or manual table-by-table migration.

The package format should sit above storage implementation details.

## 9. Future Compatibility With A Personal-Memory Layer

Phase 2A should anticipate a future personal-memory layer without implementing it now.

### Future Personal-Memory Requirements

1. a personal-memory importer can consume package metadata without needing the entire application runtime
2. package provenance can distinguish matter-scoped memory from person-scoped memory
3. selected reviewed memory can be promoted into future personal-memory stores with explicit policy
4. shared concepts can remain linked back to package origin and evidence lineage

### Separation Principle

Matter memory and personal memory should be compatible, but not conflated.

Portable package design should preserve that distinction from the start.

## Recommended Package Schema Shape

### Manifest

Recommended fields:

1. package id
2. package format version
3. memory schema version
4. package class
5. created at
6. source runtime mode
7. source matter reference
8. source counts summary
9. attachment policy
10. checksum summary

### Snapshot Payload

Recommended sections:

1. matter
2. documents
3. chunks
4. source spans
5. citations
6. canonical entities
7. aliases
8. relationships
9. extracted events
10. timeline events
11. evidence links
12. graph projection

### Provenance Payload

Recommended sections:

1. exporter metadata
2. source runtime metadata
3. source snapshot metrics
4. review posture summary
5. import lineage log

## Security And Trust Notes

Portable memory packages are not assumed safe merely because they are local files.

Importers should eventually validate:

1. package structure
2. version compatibility
3. checksums
4. attachment references
5. provenance claims

Portable memory import should default to preview and validation before write.

## Non-Goals For Phase 2A

Phase 2A does not implement:

1. legal-app workflows
2. production sharing UX
3. user-facing collaboration features
4. automatic multi-party sync
5. personal-memory promotion logic
6. advanced cryptographic signing

## Architectural Exit Criteria

Phase 2A architecture is complete when the team has:

1. a stable portable memory package definition
2. a defined export/import lifecycle
3. a versioning strategy
4. a provenance strategy
5. a snapshot strategy
6. clear local/private and Supabase-backed compatibility rules
7. a forward-compatible boundary for future personal-memory integration