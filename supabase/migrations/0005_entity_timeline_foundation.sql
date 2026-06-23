create table public.extracted_entities (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  matter_id uuid not null references public.matters(id) on delete cascade,
  document_id uuid not null references public.documents(id) on delete cascade,
  source_span_id uuid references public.source_spans(id) on delete set null,
  chunk_id uuid references public.chunks(id) on delete set null,
  entity_type text not null check (entity_type in ('person', 'organization', 'location', 'court', 'date', 'agreement', 'email', 'monetary_amount')),
  label text not null,
  normalized_label text not null,
  confidence double precision not null default 0.5,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table public.canonical_entities (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  matter_id uuid not null references public.matters(id) on delete cascade,
  entity_type text not null check (entity_type in ('person', 'organization', 'location', 'court', 'date', 'agreement', 'email', 'monetary_amount')),
  preferred_label text not null,
  normalized_label text not null,
  confidence double precision not null default 0.5,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique (matter_id, entity_type, normalized_label)
);

create table public.entity_aliases (
  id uuid primary key default gen_random_uuid(),
  canonical_entity_id uuid not null references public.canonical_entities(id) on delete cascade,
  extracted_entity_id uuid references public.extracted_entities(id) on delete cascade,
  alias text not null,
  created_at timestamptz not null default now()
);

create table public.entity_relationships (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  matter_id uuid not null references public.matters(id) on delete cascade,
  subject_entity_id uuid not null references public.canonical_entities(id) on delete cascade,
  object_entity_id uuid not null references public.canonical_entities(id) on delete cascade,
  relationship_type text not null,
  confidence double precision not null default 0.5,
  evidence_span_id uuid references public.source_spans(id) on delete set null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table public.extracted_events (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  matter_id uuid not null references public.matters(id) on delete cascade,
  document_id uuid not null references public.documents(id) on delete cascade,
  source_span_id uuid references public.source_spans(id) on delete set null,
  chunk_id uuid references public.chunks(id) on delete set null,
  event_type text not null,
  label text not null,
  event_date date,
  event_timestamp timestamptz,
  confidence double precision not null default 0.5,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table public.matter_timeline_events (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  matter_id uuid not null references public.matters(id) on delete cascade,
  extracted_event_id uuid references public.extracted_events(id) on delete set null,
  title text not null,
  event_date date,
  event_timestamp timestamptz,
  chronology_order integer,
  confidence double precision not null default 0.5,
  review_status text not null default 'candidate' check (review_status in ('candidate', 'approved', 'rejected')),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index extracted_entities_matter_idx on public.extracted_entities (matter_id, entity_type, normalized_label);
create index canonical_entities_matter_idx on public.canonical_entities (matter_id, entity_type, normalized_label);
create index entity_relationships_matter_idx on public.entity_relationships (matter_id, relationship_type);
create index extracted_events_matter_idx on public.extracted_events (matter_id, event_date, event_timestamp);
create index matter_timeline_events_matter_idx on public.matter_timeline_events (matter_id, chronology_order, event_date);

alter table public.extracted_entities enable row level security;
alter table public.canonical_entities enable row level security;
alter table public.entity_aliases enable row level security;
alter table public.entity_relationships enable row level security;
alter table public.extracted_events enable row level security;
alter table public.matter_timeline_events enable row level security;

create policy extracted_entities_access
on public.extracted_entities
for all
using (app.has_matter_access(matter_id))
with check (app.has_matter_access(matter_id));

create policy canonical_entities_access
on public.canonical_entities
for all
using (app.has_matter_access(matter_id))
with check (app.has_matter_access(matter_id));

create policy entity_aliases_access
on public.entity_aliases
for all
using (
  exists (
    select 1
    from public.canonical_entities entity
    where entity.id = entity_aliases.canonical_entity_id
      and app.has_matter_access(entity.matter_id)
  )
)
with check (
  exists (
    select 1
    from public.canonical_entities entity
    where entity.id = entity_aliases.canonical_entity_id
      and app.has_matter_access(entity.matter_id)
  )
);

create policy entity_relationships_access
on public.entity_relationships
for all
using (app.has_matter_access(matter_id))
with check (app.has_matter_access(matter_id));

create policy extracted_events_access
on public.extracted_events
for all
using (app.has_matter_access(matter_id))
with check (app.has_matter_access(matter_id));

create policy matter_timeline_events_access
on public.matter_timeline_events
for all
using (app.has_matter_access(matter_id))
with check (app.has_matter_access(matter_id));