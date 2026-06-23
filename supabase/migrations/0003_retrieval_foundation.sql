create table public.text_blocks (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  matter_id uuid not null references public.matters(id) on delete cascade,
  document_id uuid not null references public.documents(id) on delete cascade,
  page_id uuid references public.document_pages(id) on delete set null,
  artifact_id uuid references public.document_artifacts(id) on delete set null,
  block_type text not null check (block_type in ('page_header', 'paragraph', 'list_item', 'table_cell', 'footnote', 'signature_block')),
  block_index integer not null check (block_index >= 0),
  text_content text not null,
  token_count integer,
  char_start integer,
  char_end integer,
  bbox jsonb not null default '{}'::jsonb,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique (document_id, page_id, block_index)
);

create table public.chunks (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  matter_id uuid not null references public.matters(id) on delete cascade,
  document_id uuid not null references public.documents(id) on delete cascade,
  source_artifact_id uuid references public.document_artifacts(id) on delete set null,
  chunk_index integer not null check (chunk_index >= 0),
  chunk_strategy text not null,
  text_content text not null,
  token_count integer,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique (document_id, chunk_strategy, chunk_index)
);

create table public.chunk_text_blocks (
  chunk_id uuid not null references public.chunks(id) on delete cascade,
  text_block_id uuid not null references public.text_blocks(id) on delete cascade,
  block_order integer not null check (block_order >= 0),
  primary key (chunk_id, text_block_id)
);

create table public.chunk_embeddings (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  matter_id uuid not null references public.matters(id) on delete cascade,
  chunk_id uuid not null references public.chunks(id) on delete cascade,
  provider text not null,
  model text not null,
  dimensions integer not null check (dimensions > 0),
  embedding vector(1536) not null,
  created_at timestamptz not null default now(),
  unique (chunk_id, provider, model)
);

create table public.source_spans (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  matter_id uuid not null references public.matters(id) on delete cascade,
  document_id uuid not null references public.documents(id) on delete cascade,
  page_id uuid references public.document_pages(id) on delete set null,
  text_block_id uuid references public.text_blocks(id) on delete set null,
  chunk_id uuid references public.chunks(id) on delete set null,
  label text not null,
  quoted_text text not null,
  char_start integer,
  char_end integer,
  bbox jsonb not null default '{}'::jsonb,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table public.citations (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  matter_id uuid not null references public.matters(id) on delete cascade,
  document_id uuid not null references public.documents(id) on delete cascade,
  chunk_id uuid references public.chunks(id) on delete set null,
  source_span_id uuid not null references public.source_spans(id) on delete cascade,
  citation_label text not null,
  citation_type text not null check (citation_type in ('page', 'paragraph', 'exhibit', 'email', 'deposition', 'order')),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table public.retrieval_runs (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  matter_id uuid not null references public.matters(id) on delete cascade,
  conversation_id uuid references public.conversations(id) on delete set null,
  query_text text not null,
  retrieval_mode text not null check (retrieval_mode in ('lexical', 'semantic', 'hybrid')),
  provider text,
  model text,
  top_k integer not null default 20 check (top_k > 0),
  filters jsonb not null default '{}'::jsonb,
  created_by uuid,
  created_at timestamptz not null default now()
);

create table public.retrieval_results (
  retrieval_run_id uuid not null references public.retrieval_runs(id) on delete cascade,
  chunk_id uuid not null references public.chunks(id) on delete cascade,
  rank integer not null check (rank > 0),
  lexical_score double precision,
  semantic_score double precision,
  final_score double precision,
  selected_for_context boolean not null default false,
  primary key (retrieval_run_id, chunk_id)
);

create index text_blocks_document_page_idx on public.text_blocks (document_id, page_id, block_index);
create index chunks_document_idx on public.chunks (document_id, chunk_index);
create index chunk_text_blocks_block_idx on public.chunk_text_blocks (text_block_id, block_order);
create index chunk_embeddings_chunk_idx on public.chunk_embeddings (chunk_id);
create index chunk_embeddings_vector_idx on public.chunk_embeddings using hnsw (embedding vector_cosine_ops);
create index source_spans_document_idx on public.source_spans (document_id, page_id);
create index citations_document_idx on public.citations (document_id, citation_type);
create index retrieval_runs_matter_idx on public.retrieval_runs (matter_id, created_at desc);
create index retrieval_results_run_idx on public.retrieval_results (retrieval_run_id, rank);

alter table public.text_blocks enable row level security;
alter table public.chunks enable row level security;
alter table public.chunk_text_blocks enable row level security;
alter table public.chunk_embeddings enable row level security;
alter table public.source_spans enable row level security;
alter table public.citations enable row level security;
alter table public.retrieval_runs enable row level security;
alter table public.retrieval_results enable row level security;

create policy text_blocks_access
on public.text_blocks
for all
using (app.has_matter_access(matter_id))
with check (app.has_matter_access(matter_id));

create policy chunks_access
on public.chunks
for all
using (app.has_matter_access(matter_id))
with check (app.has_matter_access(matter_id));

create policy chunk_text_blocks_access
on public.chunk_text_blocks
for all
using (
  exists (
    select 1
    from public.chunks chunk
    where chunk.id = chunk_text_blocks.chunk_id
      and app.has_matter_access(chunk.matter_id)
  )
)
with check (
  exists (
    select 1
    from public.chunks chunk
    where chunk.id = chunk_text_blocks.chunk_id
      and app.has_matter_access(chunk.matter_id)
  )
);

create policy chunk_embeddings_access
on public.chunk_embeddings
for all
using (app.has_matter_access(matter_id))
with check (app.has_matter_access(matter_id));

create policy source_spans_access
on public.source_spans
for all
using (app.has_matter_access(matter_id))
with check (app.has_matter_access(matter_id));

create policy citations_access
on public.citations
for all
using (app.has_matter_access(matter_id))
with check (app.has_matter_access(matter_id));

create policy retrieval_runs_access
on public.retrieval_runs
for all
using (app.has_matter_access(matter_id))
with check (app.has_matter_access(matter_id));

create policy retrieval_results_access
on public.retrieval_results
for all
using (
  exists (
    select 1
    from public.retrieval_runs run
    where run.id = retrieval_results.retrieval_run_id
      and app.has_matter_access(run.matter_id)
  )
)
with check (
  exists (
    select 1
    from public.retrieval_runs run
    where run.id = retrieval_results.retrieval_run_id
      and app.has_matter_access(run.matter_id)
  )
);
