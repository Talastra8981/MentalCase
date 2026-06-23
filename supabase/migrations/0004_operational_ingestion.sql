create table public.document_upload_sessions (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  matter_id uuid not null references public.matters(id) on delete cascade,
  document_id uuid references public.documents(id) on delete set null,
  initiated_by uuid,
  original_filename text not null,
  mime_type text,
  file_size_bytes bigint,
  storage_bucket text not null,
  storage_path text not null,
  status text not null default 'pending' check (status in ('pending', 'uploaded', 'processing', 'completed', 'failed', 'cancelled')),
  checksum_sha256 text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.ingestion_job_steps (
  id uuid primary key default gen_random_uuid(),
  ingestion_job_id uuid not null references public.ingestion_jobs(id) on delete cascade,
  org_id uuid not null references public.organizations(id) on delete cascade,
  matter_id uuid not null references public.matters(id) on delete cascade,
  document_id uuid not null references public.documents(id) on delete cascade,
  step_key text not null,
  status text not null default 'queued' check (status in ('queued', 'running', 'completed', 'failed', 'skipped')),
  started_at timestamptz,
  completed_at timestamptz,
  details jsonb not null default '{}'::jsonb,
  error_message text,
  created_at timestamptz not null default now(),
  unique (ingestion_job_id, step_key)
);

create index document_upload_sessions_matter_idx on public.document_upload_sessions (matter_id, created_at desc);
create index document_upload_sessions_status_idx on public.document_upload_sessions (status, created_at desc);
create index ingestion_job_steps_job_idx on public.ingestion_job_steps (ingestion_job_id, created_at);
create index ingestion_job_steps_status_idx on public.ingestion_job_steps (status, step_key);

alter table public.document_upload_sessions enable row level security;
alter table public.ingestion_job_steps enable row level security;

create policy document_upload_sessions_access
on public.document_upload_sessions
for all
using (app.has_matter_access(matter_id))
with check (app.has_matter_access(matter_id));

create policy ingestion_job_steps_access
on public.ingestion_job_steps
for all
using (app.has_matter_access(matter_id))
with check (app.has_matter_access(matter_id));

create trigger document_upload_sessions_set_updated_at
before update on public.document_upload_sessions
for each row execute function app.touch_updated_at();