# Legal Intelligence Platform

Legal Intelligence Platform is a multi-tenant SaaS system for matter-centric legal work.

It is being designed to support:

- Document ingestion for PDFs, emails, OCR, contracts, pleadings, exhibits, depositions, and court orders
- Semantic retrieval with citations and cross-document reasoning
- Timeline extraction and matter chronology
- Entity extraction, entity resolution, and relationship mapping
- Knowledge graph workflows for legal intelligence and litigation support
- Copilot workflows for evidence discovery, deposition generation, and legal drafting

## Core Stack

- Next.js
- TypeScript
- Supabase
- PostgreSQL
- pgvector
- OpenAI-compatible models
- Claude-compatible models

## Product Model

The core platform objects are:

- Organizations
- Matters
- Documents
- Conversations
- Memory

## Current Status

This repository now contains:

- A manual Next.js + TypeScript application scaffold
- A matter workspace with ingestion, retrieval, extraction, graph review, and analyst-facing graph visualization
- A staged Supabase schema for organizations, matters, documents, conversations, ingestion, retrieval, entities, timelines, graph review, and evidence links
- Phase 1 architecture documentation

The current implementation supports:

1. Matter creation and document ingestion for text, PDFs, and images
2. Hybrid retrieval with chunking, embeddings, and citations
3. Deterministic extraction with model-backed extraction fallback when provider env vars are set
4. Timeline, entity, relationship, evidence-link, and graph projection review
5. A dedicated graph review surface at `/graph`

## Local Setup

Node.js and npm are required before the app can be installed and run in this workspace.

After Node is installed, the initial setup commands are:

```bash
npm install
npm run dev
```

## Supabase Remote Setup

The app can run in local fallback mode using `.data/workspace.json`, but the production-shaped path is Supabase-backed.

1. Copy `.env.example` to `.env.local` and fill in the Supabase app credentials.
2. Export `SUPABASE_PROJECT_REF` and `SUPABASE_DB_PASSWORD` for the CLI session.
3. Link the workspace to the target Supabase project.
4. Push the migrations.

```bash
cp .env.example .env.local
export SUPABASE_PROJECT_REF=your-project-ref
export SUPABASE_DB_PASSWORD='your-db-password'
npm run supabase:link
npm run supabase:push
```

If you also want model-backed extraction during ingestion, add either the `OPENAI_*` variables or the `ANTHROPIC_*` variables to `.env.local`.