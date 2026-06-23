create table public.ingestion_jobs (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  matter_id uuid not null references public.matters(id) on delete cascade,
  document_id uuid not null references public.documents(id) on delete cascade,
  pipeline text not null check (pipeline in ('upload', 'email', 'ocr', 'parse', 'classify')),
  status text not null default 'queued' check (status in ('queued', 'running', 'completed', 'failed', 'cancelled')),
  priority integer not null default 100,
  attempt_count integer not null default 0,
  error_message text,
  payload jsonb not null default '{}'::jsonb,
  created_by uuid,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  completed_at timestamptz
);

create table public.document_artifacts (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  matter_id uuid not null references public.matters(id) on delete cascade,
  document_id uuid not null references public.documents(id) on delete cascade,
  artifact_type text not null check (
    artifact_type in (
      'ocr_text',
      'parsed_text',
      'email_headers',
      'email_body',
      'attachment_manifest',
      'page_map'
    )
  ),
  status text not null default 'ready' check (status in ('pending', 'ready', 'failed', 'superseded')),
  version_number integer not null default 1 check (version_number > 0),
  text_content text,
  content jsonb not null default '{}'::jsonb,
  metadata jsonb not null default '{}'::jsonb,
  source_job_id uuid references public.ingestion_jobs(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (document_id, artifact_type, version_number)
);

create table public.document_pages (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  matter_id uuid not null references public.matters(id) on delete cascade,
  document_id uuid not null references public.documents(id) on delete cascade,
  artifact_id uuid references public.document_artifacts(id) on delete set null,
  page_number integer not null check (page_number > 0),
  extracted_text text,
  geometry jsonb not null default '{}'::jsonb,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique (document_id, page_number)
);

create index ingestion_jobs_document_idx on public.ingestion_jobs (document_id, created_at desc);
create index ingestion_jobs_status_idx on public.ingestion_jobs (status, pipeline, priority);
create index document_artifacts_document_idx on public.document_artifacts (document_id, artifact_type, version_number desc);
create index document_pages_document_idx on public.document_pages (document_id, page_number);

alter table public.ingestion_jobs enable row level security;
alter table public.document_artifacts enable row level security;
alter table public.document_pages enable row level security;

create policy ingestion_jobs_access
on public.ingestion_jobs
for all
using (app.has_matter_access(matter_id))
with check (app.has_matter_access(matter_id));

create policy document_artifacts_access
on public.document_artifacts
for all
using (app.has_matter_access(matter_id))
with check (app.has_matter_access(matter_id));

create policy document_pages_access
on public.document_pages
for all
using (app.has_matter_access(matter_id))
with check (app.has_matter_access(matter_id));
