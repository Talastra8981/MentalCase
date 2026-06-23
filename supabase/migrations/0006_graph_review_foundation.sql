alter table public.canonical_entities
add column review_status text not null default 'candidate' check (review_status in ('candidate', 'approved', 'rejected'));

alter table public.entity_relationships
add column review_status text not null default 'candidate' check (review_status in ('candidate', 'approved', 'rejected'));

create table public.evidence_links (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  matter_id uuid not null references public.matters(id) on delete cascade,
  source_span_id uuid references public.source_spans(id) on delete set null,
  citation_id uuid references public.citations(id) on delete set null,
  extracted_entity_id uuid references public.extracted_entities(id) on delete set null,
  extracted_event_id uuid references public.extracted_events(id) on delete set null,
  link_type text not null check (link_type in ('entity_evidence', 'event_evidence', 'relationship_evidence', 'timeline_evidence')),
  confidence double precision not null default 0.5,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table public.graph_nodes (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  matter_id uuid not null references public.matters(id) on delete cascade,
  node_type text not null check (node_type in ('entity', 'event', 'document', 'matter')),
  label text not null,
  source_entity_id uuid references public.canonical_entities(id) on delete set null,
  source_event_id uuid references public.matter_timeline_events(id) on delete set null,
  source_document_id uuid references public.documents(id) on delete set null,
  review_status text not null default 'candidate' check (review_status in ('candidate', 'approved', 'rejected')),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table public.graph_edges (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  matter_id uuid not null references public.matters(id) on delete cascade,
  from_node_id uuid not null references public.graph_nodes(id) on delete cascade,
  to_node_id uuid not null references public.graph_nodes(id) on delete cascade,
  edge_type text not null,
  confidence double precision not null default 0.5,
  source_relationship_id uuid references public.entity_relationships(id) on delete set null,
  source_timeline_event_id uuid references public.matter_timeline_events(id) on delete set null,
  review_status text not null default 'candidate' check (review_status in ('candidate', 'approved', 'rejected')),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index evidence_links_matter_idx on public.evidence_links (matter_id, link_type);
create index graph_nodes_matter_idx on public.graph_nodes (matter_id, node_type, review_status);
create index graph_edges_matter_idx on public.graph_edges (matter_id, edge_type, review_status);

alter table public.evidence_links enable row level security;
alter table public.graph_nodes enable row level security;
alter table public.graph_edges enable row level security;

create policy evidence_links_access
on public.evidence_links
for all
using (app.has_matter_access(matter_id))
with check (app.has_matter_access(matter_id));

create policy graph_nodes_access
on public.graph_nodes
for all
using (app.has_matter_access(matter_id))
with check (app.has_matter_access(matter_id));

create policy graph_edges_access
on public.graph_edges
for all
using (app.has_matter_access(matter_id))
with check (app.has_matter_access(matter_id));