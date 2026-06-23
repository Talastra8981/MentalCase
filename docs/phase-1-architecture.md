# Phase 1 Architecture

## Objective

Phase 1 establishes the matter-centric system of record for a multi-tenant legal intelligence platform.

The immediate goal is not drafting automation. The immediate goal is a defensible evidence substrate:

- tenant-safe organizations and memberships
- matter-scoped collaboration boundaries
- document storage and versioning
- conversation persistence
- structured memory tied to matters and evidence

## System Shape

```mermaid
flowchart LR
    A[Next.js App] --> B[Application API]
    B --> C[Supabase Auth]
    B --> D[Postgres + RLS]
    B --> E[Supabase Storage]
    E --> F[Document Ingestion Workers]
    F --> D
```

## Service Boundaries

### Org and Access

- organizations
- organization memberships
- roles and permissions
- row-level security enforcement

### Matter Workspace

- matters
- matter memberships
- matter visibility rules
- matter-scoped collaboration

### Document Core

- document records
- document versions
- storage paths and metadata
- ingestion lifecycle state

### Conversation and Memory

- conversations
- messages
- matter memory
- source-linked facts and summaries

## Database Principles

- Every tenant-owned row carries `org_id`.
- Every matter-owned row carries `matter_id` when applicable.
- Source records are immutable or versioned.
- Derived intelligence will be added later, not mixed into the source model prematurely.
- RLS is part of the product architecture, not a later hardening task.

## Immediate Next Backend Additions

After this foundation, the next backend increments should be:

1. document artifacts for OCR text, page text, and parsing outputs
2. ingestion jobs and workflow state tables
3. chunk, citation, and embedding tables for retrieval
4. entity and event extraction tables for timeline and graph layers

## Why This Shape

This structure keeps the legal platform grounded in matters and evidence rather than in chat threads.

That is the key architectural distinction: conversations consume legal intelligence, but they do not define the system of record.
