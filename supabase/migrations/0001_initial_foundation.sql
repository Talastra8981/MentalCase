create extension if not exists pgcrypto;
create extension if not exists vector;
create extension if not exists citext;

create schema if not exists app;

create or replace function app.current_user_id()
returns uuid
language sql
stable
as $$
  select auth.uid()
$$;

create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug citext not null unique,
  settings jsonb not null default '{}'::jsonb,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.organization_memberships (
  org_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null,
  role text not null check (role in ('owner', 'admin', 'attorney', 'paralegal', 'viewer')),
  status text not null default 'active' check (status in ('active', 'invited', 'disabled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (org_id, user_id)
);

create table public.matters (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  name text not null,
  reference_code text,
  status text not null default 'active' check (status in ('active', 'hold', 'closed')),
  visibility text not null default 'private' check (visibility in ('private', 'organization')),
  description text,
  opened_at timestamptz,
  closed_at timestamptz,
  metadata jsonb not null default '{}'::jsonb,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (org_id, reference_code)
);

create table public.matter_memberships (
  matter_id uuid not null references public.matters(id) on delete cascade,
  user_id uuid not null,
  role text not null check (role in ('lead', 'contributor', 'reviewer', 'viewer')),
  status text not null default 'active' check (status in ('active', 'invited', 'disabled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (matter_id, user_id)
);

create table public.documents (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  matter_id uuid not null references public.matters(id) on delete cascade,
  title text not null,
  document_type text not null,
  source_type text not null check (source_type in ('upload', 'email', 'import', 'generated')),
  ingestion_status text not null default 'pending' check (
    ingestion_status in ('pending', 'processing', 'ready', 'failed', 'archived')
  ),
  storage_bucket text not null,
  storage_path text not null,
  mime_type text,
  file_size_bytes bigint,
  sha256 text,
  metadata jsonb not null default '{}'::jsonb,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.document_versions (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.documents(id) on delete cascade,
  version_number integer not null check (version_number > 0),
  storage_path text not null,
  mime_type text,
  file_size_bytes bigint,
  sha256 text,
  uploaded_by uuid,
  created_at timestamptz not null default now(),
  unique (document_id, version_number)
);

create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  matter_id uuid references public.matters(id) on delete cascade,
  title text not null,
  status text not null default 'active' check (status in ('active', 'archived')),
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.conversation_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  role text not null check (role in ('system', 'user', 'assistant', 'tool')),
  content jsonb not null,
  provider text,
  model text,
  metadata jsonb not null default '{}'::jsonb,
  created_by uuid,
  created_at timestamptz not null default now()
);

create table public.memory_entries (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  matter_id uuid references public.matters(id) on delete cascade,
  conversation_id uuid references public.conversations(id) on delete set null,
  source_document_id uuid references public.documents(id) on delete set null,
  entry_type text not null check (entry_type in ('fact', 'issue', 'strategy', 'instruction', 'summary')),
  title text not null,
  content jsonb not null,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  matter_id uuid references public.matters(id) on delete set null,
  actor_user_id uuid,
  action text not null,
  entity_type text not null,
  entity_id uuid,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index organizations_slug_idx on public.organizations (slug);
create index matters_org_id_idx on public.matters (org_id);
create index matters_status_idx on public.matters (status);
create index documents_org_matter_idx on public.documents (org_id, matter_id);
create index documents_ingestion_status_idx on public.documents (ingestion_status);
create index documents_sha256_idx on public.documents (sha256);
create index document_versions_document_idx on public.document_versions (document_id, version_number desc);
create index conversations_org_matter_idx on public.conversations (org_id, matter_id);
create index conversation_messages_conversation_idx on public.conversation_messages (conversation_id, created_at);
create index memory_entries_org_matter_idx on public.memory_entries (org_id, matter_id, entry_type);
create index audit_logs_org_matter_idx on public.audit_logs (org_id, matter_id, created_at desc);

create or replace function app.is_org_member(target_org_id uuid)
returns boolean
language sql
stable
as $$
  select exists (
    select 1
    from public.organization_memberships membership
    where membership.org_id = target_org_id
      and membership.user_id = app.current_user_id()
      and membership.status = 'active'
  )
$$;

create or replace function app.has_matter_access(target_matter_id uuid)
returns boolean
language sql
stable
as $$
  select exists (
    select 1
    from public.matters matter
    left join public.matter_memberships matter_membership
      on matter_membership.matter_id = matter.id
      and matter_membership.user_id = app.current_user_id()
      and matter_membership.status = 'active'
    where matter.id = target_matter_id
      and app.is_org_member(matter.org_id)
      and (
        matter_membership.user_id is not null
        or matter.visibility = 'organization'
      )
  )
$$;

alter table public.organizations enable row level security;
alter table public.organization_memberships enable row level security;
alter table public.matters enable row level security;
alter table public.matter_memberships enable row level security;
alter table public.documents enable row level security;
alter table public.document_versions enable row level security;
alter table public.conversations enable row level security;
alter table public.conversation_messages enable row level security;
alter table public.memory_entries enable row level security;
alter table public.audit_logs enable row level security;

create policy organizations_select
on public.organizations
for select
using (app.is_org_member(id));

create policy organizations_insert
on public.organizations
for insert
with check (created_by = app.current_user_id());

create policy organizations_update
on public.organizations
for update
using (app.is_org_member(id))
with check (app.is_org_member(id));

create policy organization_memberships_select
on public.organization_memberships
for select
using (app.is_org_member(org_id));

create policy organization_memberships_manage
on public.organization_memberships
for all
using (app.is_org_member(org_id))
with check (app.is_org_member(org_id));

create policy matters_select
on public.matters
for select
using (app.has_matter_access(id));

create policy matters_manage
on public.matters
for all
using (app.is_org_member(org_id))
with check (app.is_org_member(org_id));

create policy matter_memberships_select
on public.matter_memberships
for select
using (app.has_matter_access(matter_id));

create policy matter_memberships_manage
on public.matter_memberships
for all
using (app.has_matter_access(matter_id))
with check (app.has_matter_access(matter_id));

create policy documents_select
on public.documents
for select
using (app.has_matter_access(matter_id));

create policy documents_manage
on public.documents
for all
using (app.has_matter_access(matter_id))
with check (app.has_matter_access(matter_id));

create policy document_versions_access
on public.document_versions
for all
using (
  exists (
    select 1
    from public.documents document
    where document.id = document_versions.document_id
      and app.has_matter_access(document.matter_id)
  )
)
with check (
  exists (
    select 1
    from public.documents document
    where document.id = document_versions.document_id
      and app.has_matter_access(document.matter_id)
  )
);

create policy conversations_access
on public.conversations
for all
using (
  app.is_org_member(org_id)
  and (matter_id is null or app.has_matter_access(matter_id))
)
with check (
  app.is_org_member(org_id)
  and (matter_id is null or app.has_matter_access(matter_id))
);

create policy conversation_messages_access
on public.conversation_messages
for all
using (
  exists (
    select 1
    from public.conversations conversation
    where conversation.id = conversation_messages.conversation_id
      and app.is_org_member(conversation.org_id)
      and (conversation.matter_id is null or app.has_matter_access(conversation.matter_id))
  )
)
with check (
  exists (
    select 1
    from public.conversations conversation
    where conversation.id = conversation_messages.conversation_id
      and app.is_org_member(conversation.org_id)
      and (conversation.matter_id is null or app.has_matter_access(conversation.matter_id))
  )
);

create policy memory_entries_access
on public.memory_entries
for all
using (
  app.is_org_member(org_id)
  and (matter_id is null or app.has_matter_access(matter_id))
)
with check (
  app.is_org_member(org_id)
  and (matter_id is null or app.has_matter_access(matter_id))
);

create policy audit_logs_access
on public.audit_logs
for select
using (
  app.is_org_member(org_id)
  and (matter_id is null or app.has_matter_access(matter_id))
);

create or replace function app.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger organizations_set_updated_at
before update on public.organizations
for each row execute function app.touch_updated_at();

create trigger organization_memberships_set_updated_at
before update on public.organization_memberships
for each row execute function app.touch_updated_at();

create trigger matters_set_updated_at
before update on public.matters
for each row execute function app.touch_updated_at();

create trigger matter_memberships_set_updated_at
before update on public.matter_memberships
for each row execute function app.touch_updated_at();

create trigger documents_set_updated_at
before update on public.documents
for each row execute function app.touch_updated_at();

create trigger conversations_set_updated_at
before update on public.conversations
for each row execute function app.touch_updated_at();

create trigger memory_entries_set_updated_at
before update on public.memory_entries
for each row execute function app.touch_updated_at();
