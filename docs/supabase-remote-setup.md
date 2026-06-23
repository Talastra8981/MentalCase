# Supabase Remote Setup

This repository can run in two modes:

1. Local fallback mode using `.data/workspace.json`
2. Supabase-backed mode using the migrations in `supabase/migrations/`

## What Is Already Ready

- The app-level environment keys are declared in `.env.example`
- The schema is staged through `0006_graph_review_foundation.sql`
- The package scripts now expose the required CLI entry points

## What Still Requires Your Real Project

Applying the migrations to a real Supabase environment requires a linked project and valid credentials. That step cannot be completed from this workspace unless the machine is authenticated against your actual Supabase project.

## Commands

```bash
cp .env.example .env.local
export SUPABASE_PROJECT_REF=your-project-ref
export SUPABASE_DB_PASSWORD='your-db-password'
npm run supabase:link
npm run supabase:push
```

## Runtime Variables

Set these in `.env.local` for the app itself:

```bash
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=
SUPABASE_STORAGE_BUCKET=legal-documents
```

## Model Extraction Variables

Set one provider group if you want ingestion to use model-backed extraction:

```bash
OPENAI_API_KEY=
OPENAI_BASE_URL=
OPENAI_MODEL=
```

or

```bash
ANTHROPIC_API_KEY=
ANTHROPIC_BASE_URL=
ANTHROPIC_MODEL=
```