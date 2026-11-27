-- =============================================================================
-- ObraFlow — initial multi-tenant schema
--
-- Field notes (audio / photo / text) → structured progress proposals →
-- human-in-the-loop decisions → progress certificates, with an append-only
-- audit trail. Every tenant table carries organization_id and is protected by
-- row level security scoped through organization_members.
--
-- Demo mode: organizations.is_public_demo = true exposes ONE organization for
-- read-only anonymous access so the public portfolio demo can read seed data.
-- See "Locking down for production" at the end of this file.
-- =============================================================================

create extension if not exists pgcrypto;

-- -----------------------------------------------------------------------------
-- Tables
-- -----------------------------------------------------------------------------

create table if not exists public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text unique,
  is_public_demo boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.organization_members (
  organization_id uuid not null references public.organizations (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null default 'member'
    check (role in ('owner', 'admin', 'reviewer', 'member', 'viewer')),
  created_at timestamptz not null default now(),
  primary key (organization_id, user_id)
);

create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  name text not null,
  location text,
  contract_value_usd numeric(14, 2) not null check (contract_value_usd >= 0),
  currency text not null default 'USD',
  contractor text,
  client text,
  status text not null default 'active' check (status in ('active', 'paused', 'closed')),
  created_at timestamptz not null default now()
);

create table if not exists public.budget_items (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  -- Stable slug the extraction pipeline uses as budgetItemId (e.g. 'concrete').
  ref text not null,
  code text not null,
  -- Primary (Spanish) name and English name for the bilingual UI.
  name text not null,
  name_en text,
  budget_usd numeric(14, 2) not null check (budget_usd >= 0),
  unit text,
  contract_qty numeric(14, 2),
  planned_pct numeric(5, 2) not null default 0 check (planned_pct between 0 and 100),
  -- Cumulative % certified up to the last issued certificate.
  certified_pct numeric(5, 2) not null default 0 check (certified_pct between 0 and 100),
  -- Latest approved cumulative % (moves when a reviewer approves a field note).
  current_pct numeric(5, 2) not null default 0 check (current_pct between 0 and 100),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  unique (project_id, ref)
);

create table if not exists public.submissions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  -- Human-readable reference shown in the UI (e.g. 'SUB-0141').
  ref text not null,
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'edited', 'rejected')),
  locale text not null default 'es' check (locale in ('en', 'es')),
  title text,
  transcript text,
  audio_path text,
  photo_path text,
  confidence numeric(4, 3) check (confidence between 0 and 1),
  model text,
  transcription_model text,
  mode text not null default 'live' check (mode in ('live', 'demo-simulated')),
  latency_ms integer check (latency_ms >= 0),
  cost_usd numeric(10, 6) check (cost_usd >= 0),
  submitter_name text,
  -- Full structured output: rationale, alerts, guardrails, warnings.
  extraction jsonb not null default '{}'::jsonb,
  decided_at timestamptz,
  decided_by text,
  decision_note text,
  created_at timestamptz not null default now(),
  unique (project_id, ref)
);

create table if not exists public.proposed_changes (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  submission_id uuid not null references public.submissions (id) on delete cascade,
  budget_item_id uuid not null references public.budget_items (id) on delete cascade,
  previous_pct numeric(5, 2) not null check (previous_pct between 0 and 100),
  proposed_pct numeric(5, 2) not null check (proposed_pct between 0 and 100),
  -- Raw value stated in the note before clamping (null when inferred).
  reported_pct numeric(6, 2),
  -- Value applied by the reviewer (null while pending or when rejected).
  final_pct numeric(5, 2) check (final_pct between 0 and 100),
  evidence_quote text not null,
  rationale text,
  confidence numeric(4, 3) check (confidence between 0 and 1),
  created_at timestamptz not null default now()
);

create table if not exists public.alerts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  submission_id uuid references public.submissions (id) on delete set null,
  budget_item_id uuid references public.budget_items (id) on delete set null,
  ref text,
  type text not null
    check (type in ('material_shortage', 'schedule_delay', 'quality_issue', 'safety', 'other')),
  message text not null,
  severity text not null default 'medium' check (severity in ('low', 'medium', 'high')),
  status text not null default 'open' check (status in ('open', 'resolved')),
  reported_by text,
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by text
);

create table if not exists public.certificates (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  number text not null,
  period_start date,
  period_end date,
  issued_at timestamptz,
  status text not null default 'draft' check (status in ('draft', 'issued', 'signed', 'void')),
  -- Snapshot of line items, totals and supporting submission refs.
  payload jsonb not null default '{}'::jsonb,
  -- sha256 over the payload + approved submission refs (same algorithm as the UI seal).
  audit_hash text,
  created_at timestamptz not null default now(),
  unique (project_id, number)
);

create table if not exists public.audit_logs (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  project_id uuid references public.projects (id) on delete cascade,
  actor text not null,
  action text not null,
  target_type text not null,
  target_id text not null,
  before jsonb,
  after jsonb,
  model text,
  latency_ms integer,
  cost_usd numeric(10, 6),
  created_at timestamptz not null default now()
);

-- -----------------------------------------------------------------------------
-- Indexes
-- -----------------------------------------------------------------------------

create index if not exists projects_org_idx on public.projects (organization_id);
create index if not exists budget_items_project_idx on public.budget_items (project_id, sort_order);
create index if not exists submissions_project_status_idx on public.submissions (project_id, status, created_at desc);
create index if not exists proposed_changes_submission_idx on public.proposed_changes (submission_id);
create index if not exists alerts_project_status_idx on public.alerts (project_id, status, created_at desc);
create index if not exists certificates_project_idx on public.certificates (project_id, number);
create index if not exists audit_logs_project_created_idx on public.audit_logs (project_id, created_at desc);
create index if not exists audit_logs_org_idx on public.audit_logs (organization_id);

-- -----------------------------------------------------------------------------
-- Audit log is append-only (no UPDATE / DELETE, even for the service role).
-- -----------------------------------------------------------------------------

create or replace function public.prevent_audit_mutation()
returns trigger
language plpgsql
as $$
begin
  raise exception 'audit_logs is append-only';
end;
$$;

drop trigger if exists audit_logs_append_only on public.audit_logs;
create trigger audit_logs_append_only
  before update or delete on public.audit_logs
  for each row execute function public.prevent_audit_mutation();

-- -----------------------------------------------------------------------------
-- RLS helpers (security definer so policies don't recurse into members RLS)
-- -----------------------------------------------------------------------------

create or replace function public.is_org_member(org uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.organization_members m
    where m.organization_id = org and m.user_id = auth.uid()
  );
$$;

create or replace function public.has_org_role(org uuid, roles text[])
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.organization_members m
    where m.organization_id = org and m.user_id = auth.uid() and m.role = any (roles)
  );
$$;

create or replace function public.is_public_demo_org(org uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.organizations o where o.id = org and o.is_public_demo);
$$;

-- -----------------------------------------------------------------------------
-- Row level security
-- -----------------------------------------------------------------------------

alter table public.organizations enable row level security;
alter table public.organization_members enable row level security;
alter table public.projects enable row level security;
alter table public.budget_items enable row level security;
alter table public.submissions enable row level security;
alter table public.proposed_changes enable row level security;
alter table public.alerts enable row level security;
alter table public.certificates enable row level security;
alter table public.audit_logs enable row level security;

-- organizations ---------------------------------------------------------------
create policy "org: members read" on public.organizations
  for select to authenticated using (public.is_org_member(id));
create policy "org: admins update" on public.organizations
  for update to authenticated
  using (public.has_org_role(id, array['owner', 'admin']))
  with check (public.has_org_role(id, array['owner', 'admin']));
create policy "org: public demo read" on public.organizations
  for select to anon, authenticated using (is_public_demo);

-- organization_members ---------------------------------------------------------
create policy "members: read own org memberships" on public.organization_members
  for select to authenticated
  using (user_id = auth.uid() or public.is_org_member(organization_id));
create policy "members: admins manage" on public.organization_members
  for all to authenticated
  using (public.has_org_role(organization_id, array['owner', 'admin']))
  with check (public.has_org_role(organization_id, array['owner', 'admin']));

-- Tenant tables: members read, contributors write, admins delete, demo org read.
do $$
declare
  t text;
begin
  foreach t in array array['projects', 'budget_items', 'submissions', 'proposed_changes', 'alerts', 'certificates']
  loop
    execute format(
      'create policy "%1$s: members read" on public.%1$I for select to authenticated using (public.is_org_member(organization_id))', t);
    execute format(
      'create policy "%1$s: contributors insert" on public.%1$I for insert to authenticated with check (public.has_org_role(organization_id, array[''owner'',''admin'',''reviewer'',''member'']))', t);
    execute format(
      'create policy "%1$s: contributors update" on public.%1$I for update to authenticated using (public.has_org_role(organization_id, array[''owner'',''admin'',''reviewer'',''member''])) with check (public.has_org_role(organization_id, array[''owner'',''admin'',''reviewer'',''member'']))', t);
    execute format(
      'create policy "%1$s: admins delete" on public.%1$I for delete to authenticated using (public.has_org_role(organization_id, array[''owner'',''admin'']))', t);
    -- Public demo org: read-only for anonymous visitors of the portfolio demo.
    execute format(
      'create policy "%1$s: public demo read" on public.%1$I for select to anon, authenticated using (public.is_public_demo_org(organization_id))', t);
  end loop;
end;
$$;

-- audit_logs: read + insert only (the trigger above blocks UPDATE/DELETE).
create policy "audit_logs: members read" on public.audit_logs
  for select to authenticated using (public.is_org_member(organization_id));
create policy "audit_logs: members insert" on public.audit_logs
  for insert to authenticated
  with check (public.has_org_role(organization_id, array['owner', 'admin', 'reviewer', 'member']));
create policy "audit_logs: public demo read" on public.audit_logs
  for select to anon, authenticated using (public.is_public_demo_org(organization_id));

-- -----------------------------------------------------------------------------
-- Storage: private "field-media" bucket for audio notes and photos.
-- Object path convention: {organization_id}/{project_id}/{submission_ref}/{file}
-- The API route uploads with the service role key; members can read their own
-- organization's media through signed URLs.
-- -----------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'field-media',
  'field-media',
  false,
  26214400, -- 25 MB
  array[
    'audio/mpeg', 'audio/mp3', 'audio/wav', 'audio/x-wav', 'audio/mp4', 'audio/x-m4a', 'audio/m4a',
    'audio/aac', 'audio/ogg', 'audio/webm', 'video/webm',
    'image/jpeg', 'image/png', 'image/webp', 'image/heic'
  ]
)
on conflict (id) do nothing;

create policy "field-media: members read" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'field-media'
    and exists (
      select 1 from public.organization_members m
      where m.user_id = auth.uid()
        and m.organization_id::text = (storage.foldername(name))[1]
    )
  );

create policy "field-media: contributors upload" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'field-media'
    and exists (
      select 1 from public.organization_members m
      where m.user_id = auth.uid()
        and m.role in ('owner', 'admin', 'reviewer', 'member')
        and m.organization_id::text = (storage.foldername(name))[1]
    )
  );

-- -----------------------------------------------------------------------------
-- Locking down for production
-- -----------------------------------------------------------------------------
-- 1. Set organizations.is_public_demo = false for every real tenant (default).
--    Only the seeded demo org should ever be public.
-- 2. To remove anonymous access entirely, drop the "public demo read" policies:
--      drop policy "org: public demo read" on public.organizations;
--      drop policy "audit_logs: public demo read" on public.audit_logs;
--      -- and for each tenant table:
--      drop policy "projects: public demo read" on public.projects;  -- etc.
-- 3. Keep SUPABASE_SERVICE_ROLE_KEY server-side only (Vercel env var without the
--    NEXT_PUBLIC_ prefix). The browser must only ever see the anon key.
-- 4. Replace the demo reviewer ("Juan Morales") with auth.uid()-based actors and
--    write audit_logs from a security definer function if you need tamper-proof
--    actor attribution.
