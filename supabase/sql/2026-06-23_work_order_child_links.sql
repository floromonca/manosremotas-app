-- 2026-06-23_work_order_child_links.sql
-- Links a parent Work Order to a child Work Order created for a connected company.
-- This supports scalable chains like Oldoak -> Lemus -> Cytelsat without mixing pricing.

create table if not exists public.work_order_child_links (
  link_id uuid primary key default gen_random_uuid(),

  parent_work_order_id uuid not null references public.work_orders(work_order_id) on delete cascade,
  child_work_order_id uuid not null references public.work_orders(work_order_id) on delete cascade,

  parent_company_id uuid not null references public.companies(company_id) on delete cascade,
  child_company_id uuid not null references public.companies(company_id) on delete cascade,

  relationship_id uuid references public.company_relationships(relationship_id) on delete set null,

  status text not null default 'active'
    check (status in ('active', 'cancelled')),

  created_by uuid references auth.users(id) on delete set null,
  cancelled_by uuid references auth.users(id) on delete set null,
  cancelled_at timestamptz,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint work_order_child_links_no_self_company
    check (parent_company_id <> child_company_id),

  constraint work_order_child_links_no_self_work_order
    check (parent_work_order_id <> child_work_order_id),

  constraint work_order_child_links_unique_child
    unique (child_work_order_id),

  constraint work_order_child_links_unique_parent_child
    unique (parent_work_order_id, child_work_order_id)
);

create index if not exists work_order_child_links_parent_work_order_idx
  on public.work_order_child_links(parent_work_order_id);

create index if not exists work_order_child_links_child_work_order_idx
  on public.work_order_child_links(child_work_order_id);

create index if not exists work_order_child_links_parent_company_idx
  on public.work_order_child_links(parent_company_id);

create index if not exists work_order_child_links_child_company_idx
  on public.work_order_child_links(child_company_id);

create trigger set_work_order_child_links_updated_at
before update on public.work_order_child_links
for each row
execute function public.set_updated_at();

alter table public.work_order_child_links enable row level security;

drop policy if exists "work_order_child_links_select_company_members"
  on public.work_order_child_links;

create policy "work_order_child_links_select_company_members"
on public.work_order_child_links
for select
using (
  public.is_company_role(parent_company_id, array['owner', 'admin', 'office_staff', 'viewer', 'tech'])
  or
  public.is_company_role(child_company_id, array['owner', 'admin', 'office_staff', 'viewer', 'tech'])
);

drop policy if exists "work_order_child_links_insert_parent_admin"
  on public.work_order_child_links;

create policy "work_order_child_links_insert_parent_admin"
on public.work_order_child_links
for insert
with check (
  public.is_company_role(parent_company_id, array['owner', 'admin', 'office_staff'])
);

drop policy if exists "work_order_child_links_update_parent_admin"
  on public.work_order_child_links;

create policy "work_order_child_links_update_parent_admin"
on public.work_order_child_links
for update
using (
  public.is_company_role(parent_company_id, array['owner', 'admin', 'office_staff'])
)
with check (
  public.is_company_role(parent_company_id, array['owner', 'admin', 'office_staff'])
);
