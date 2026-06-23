# Master Planning Prompt

## Current Position

The project is in early Phase 1.

What is already implemented in the repository:

- manual Next.js + TypeScript scaffold
- product-oriented landing page
- tenant-aware foundation schema
- organizations and organization memberships
- matters and matter memberships
- documents and document versions
- conversations and conversation messages
- memory entries
- audit logs
- ingestion jobs
- document artifacts
- document pages
- row-level security design for tenant and matter isolation

What is not built yet:

- running document upload workflow
- PDF parsing execution
- email ingestion execution
- OCR execution
- chunking
- embeddings
- semantic retrieval
- citations
- cross-document reasoning
- timeline extraction
- entity extraction and entity resolution
- relationship mapping
- knowledge graph layer
- legal copilot workflows

## Status Against The Original Brief

### Layer 1

Partially modeled, not operational.

- document records exist
- ingestion state exists
- artifacts and page records exist
- actual ingestion workers and parsing pipelines do not exist yet

### Layer 2

Not built.

Missing:

- chunks
- embeddings
- citations
- retrieval ranking
- cross-document reasoning substrate

### Layer 3

Not built.

Missing:

- event extraction
- date normalization
- matter chronology tables

### Layer 4

Not built.

Missing:

- extracted entities
- canonical entities
- aliases
- relationship edges

### Layer 5

Not built.

Missing:

- graph nodes and edges
- graph projections
- litigation intelligence workflows

### Layer 6

Not built.

Missing:

- evidence discovery workflows
- deposition generation
- drafting flows
- matter-aware copilot orchestration

## Recommended Build Order

### Phase 1A: Complete Evidence Substrate

Goal:

- make Layer 1 operational, not just modeled

Must add next:

- Supabase local configuration
- storage bucket conventions
- document upload flow
- ingestion worker contract
- artifact lineage and provenance rules
- normalized text block model beyond page-level text

Recommended tables and services:

- document_upload_sessions
- ingestion_attempts or job step records
- text_blocks
- source_spans or source_offsets
- storage service
- ingestion worker service
- parser adapter interface

Do not move past this phase until:

- a document can be uploaded into a matter
- a job can run asynchronously
- parsed text can be persisted with provenance
- failures are visible and retryable

### Phase 1B: Retrieval and Citation Core

Goal:

- create legally defensible retrieval before any higher-order reasoning

Add next:

- chunks
- embeddings
- chunk metadata
- citation spans
- retrieval logs
- hybrid lexical plus vector search design

Recommended tables and services:

- chunks
- chunk_embeddings
- citations
- retrieval_runs
- retrieval_results
- retrieval service
- model provider gateway

Why this comes before timelines and entities:

- every later reasoning layer needs source-grounded retrieval
- timelines and entities are not trustworthy unless their outputs can cite underlying source locations
- legal drafting and review require evidence traceability first

### Phase 1C: Entity and Timeline Intelligence

Goal:

- transform retrieved evidence into structured matter understanding

Add next:

- extracted_events
- canonical_events
- extracted_entities
- canonical_entities
- entity_aliases
- relationships
- confidence and review states

Recommended services:

- event extraction service
- temporal normalization service
- entity extraction service
- entity resolution service

Why this comes before the graph:

- the graph should be built from resolved entities and events, not from raw unnormalized mentions

### Phase 2: Graph and Matter Intelligence

Goal:

- add cross-document legal intelligence on top of resolved entities and events

Add next:

- graph_nodes
- graph_edges
- evidence_links
- contradiction and corroboration markers
- matter projections for litigation support

Recommended storage strategy:

- keep the graph in Postgres first
- use relational node and edge tables plus materialized projections
- introduce a dedicated graph database only if traversal complexity and scale justify it later

### Phase 3: Copilot and High-Value Legal Workflows

Goal:

- use the evidence, retrieval, entity, timeline, and graph layers to power legal workflows

Add next:

- evidence discovery workflows
- deposition outline workflows
- legal drafting workflows
- human approval and review states
- workflow orchestration and audit trails

Rule:

- do not build these as generic chat flows
- every output must be matter-scoped and evidence-grounded

## Main Architectural Guardrails

- Do not build chatbot UX before evidence and retrieval are reliable.
- Do not make vectors the only access pattern.
- Do not generate timelines before citation structure exists.
- Do not introduce a graph database before Postgres graph tables become a real bottleneck.
- Do not store only final answers; store intermediate evidence, extraction lineage, and review state.

## Copy-Paste Prompt For ChatGPT

```text
You are acting as a Principal AI Architect, Legal Tech Architect, and Staff Software Engineer.

I am building a Legal Intelligence Platform.

This is NOT a chatbot.
This is NOT a simple RAG application.

Platform target:

Layer 1
- Document storage
- PDF ingestion
- Email ingestion
- OCR
- Contracts
- Pleadings
- Exhibits
- Depositions
- Court orders

Layer 2
- Semantic retrieval
- Citations
- Cross-document reasoning

Layer 3
- Timeline extraction
- Event chronology
- Matter timelines

Layer 4
- Entity extraction
- Entity resolution
- Relationship mapping

Layer 5
- Knowledge graph
- Legal intelligence
- Litigation support

Layer 6
- Legal copilot
- Evidence discovery
- Deposition generation
- Legal drafting

Core product requirements:
- Multi-tenant SaaS
- Team collaboration
- Organizations
- Matters
- Documents
- Conversations
- Memory

Tech stack:
- Next.js
- TypeScript
- Supabase
- PostgreSQL
- pgvector
- OpenAI-compatible providers
- Claude-compatible providers

Current implementation status:
- We have an initial app scaffold only.
- We have Phase 1 architecture docs.
- We have initial tenant-aware schema for:
  - organizations
  - organization memberships
  - matters
  - matter memberships
  - documents
  - document versions
  - conversations
  - conversation messages
  - memory entries
  - audit logs
- We also have early ingestion schema for:
  - ingestion jobs
  - document artifacts
  - document pages
- Row-level security and matter/org isolation are part of the current design.
- We have NOT yet built:
  - actual document ingestion execution
  - OCR pipeline
  - retrieval tables
  - chunking
  - embeddings
  - citations
  - timeline extraction
  - entity extraction/resolution
  - graph model
  - drafting/copilot workflows

I want you to evaluate whether we are moving in the right order.

Please do the following:
1. Assess whether our current sequencing is correct.
2. Identify what is missing in Phase 1 that must exist before we move to retrieval.
3. Propose the next 3 implementation phases in the correct order.
4. For each next phase, specify:
   - goals
   - required tables/services
   - dependencies
   - risks if done too early
5. Tell me whether retrieval/citations should come before timeline/entity work, and why.
6. Tell me whether we should keep the graph in Postgres first or introduce a graph database later.
7. Highlight any architectural mistakes or omissions in the current direction.

Optimize for platform architecture, legal defensibility, provenance, multi-tenant SaaS design, and implementation order.
Do not give generic SaaS advice.
Be opinionated and specific.
```