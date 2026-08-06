-- Work Order item note history
-- Adds immutable, attributed notes per Work Order item.

create table if not exists public.work_order_item_notes (
  note_id uuid primary key default gen_random_uuid(),
  company_id uuid not null
    references public.companies(company_id) on delete cascade,
  work_order_id uuid not null
    references public.work_orders(work_order_id) on delete cascade,
  item_id uuid not null
    references public.work_order_items(item_id) on delete cascade,
  author_user_id uuid null
    references auth.users(id) on delete set null,
  author_name text not null,
  author_role text not null,
  note text not null,
  created_at timestamptz not null default now(),

  constraint work_order_item_notes_note_not_blank
    check (length(btrim(note)) > 0)
);

create index if not exists work_order_item_notes_item_created_idx
  on public.work_order_item_notes(item_id, created_at asc);

create index if not exists work_order_item_notes_work_order_idx
  on public.work_order_item_notes(work_order_id);

create index if not exists work_order_item_notes_company_idx
  on public.work_order_item_notes(company_id);

alter table public.work_order_item_notes
  enable row level security;

revoke all on table public.work_order_item_notes from anon;
revoke insert, update, delete on table public.work_order_item_notes
  from authenticated;

grant select on table public.work_order_item_notes to authenticated;
grant all on table public.work_order_item_notes to service_role;

drop policy if exists work_order_item_notes_select_company_members
  on public.work_order_item_notes;

create policy work_order_item_notes_select_company_members
on public.work_order_item_notes
for select
to authenticated
using (
  exists (
    select 1
    from public.company_members cm
    where cm.company_id = work_order_item_notes.company_id
      and cm.user_id = auth.uid()
      and coalesce(cm.active, true) = true
  )
);

create or replace function public.add_work_order_item_note(
  p_item_id uuid,
  p_note text
)
returns public.work_order_item_notes
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_item public.work_order_items%rowtype;
  v_work_order public.work_orders%rowtype;
  v_member public.company_members%rowtype;
  v_author_name text;
  v_note public.work_order_item_notes%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Not authenticated';
  end if;

  if p_item_id is null then
    raise exception 'Item is required';
  end if;

  if length(btrim(coalesce(p_note, ''))) = 0 then
    raise exception 'Note cannot be empty';
  end if;

  select *
  into v_item
  from public.work_order_items
  where item_id = p_item_id;

  if not found then
    raise exception 'Work Order item not found';
  end if;

  select *
  into v_work_order
  from public.work_orders
  where work_order_id = v_item.work_order_id
    and company_id = v_item.company_id;

  if not found then
    raise exception 'Work Order not found';
  end if;

  select *
  into v_member
  from public.company_members
  where company_id = v_item.company_id
    and user_id = auth.uid()
    and coalesce(active, true) = true
  limit 1;

  if not found then
    raise exception 'Forbidden: not a member of this company';
  end if;

  if v_member.role not in ('owner', 'admin', 'tech') then
    raise exception 'Forbidden: this role cannot add item notes';
  end if;

  if v_member.role = 'tech' then
    if v_work_order.assigned_to is distinct from auth.uid() then
      raise exception 'Forbidden: technician can only add notes to assigned Work Orders';
    end if;

    if not exists (
      select 1
      from public.shifts s
      where s.company_id = v_item.company_id
        and s.user_id = auth.uid()
        and s.check_out_at is null
    ) then
      raise exception 'Shift closed: start your shift before adding item notes';
    end if;
  end if;

  v_author_name :=
    nullif(btrim(coalesce(v_member.full_name, '')), '');

  if v_author_name is null then
    select nullif(btrim(coalesce(au.email, '')), '')
    into v_author_name
    from auth.users au
    where au.id = auth.uid();
  end if;

  v_author_name := coalesce(v_author_name, 'Team member');

  insert into public.work_order_item_notes (
    company_id,
    work_order_id,
    item_id,
    author_user_id,
    author_name,
    author_role,
    note
  )
  values (
    v_item.company_id,
    v_item.work_order_id,
    v_item.item_id,
    auth.uid(),
    v_author_name,
    v_member.role,
    btrim(p_note)
  )
  returning *
  into v_note;

  return v_note;
end;
$function$;

revoke all on function public.add_work_order_item_note(uuid, text)
  from public;

revoke all on function public.add_work_order_item_note(uuid, text)
  from anon;

grant execute on function public.add_work_order_item_note(uuid, text)
  to authenticated;

-- Preserve existing single-field notes without inventing an author.
insert into public.work_order_item_notes (
  company_id,
  work_order_id,
  item_id,
  author_user_id,
  author_name,
  author_role,
  note,
  created_at
)
select
  woi.company_id,
  woi.work_order_id,
  woi.item_id,
  null,
  'Legacy note',
  'legacy',
  btrim(woi.tech_note),
  woi.created_at
from public.work_order_items woi
where length(btrim(coalesce(woi.tech_note, ''))) > 0
  and not exists (
    select 1
    from public.work_order_item_notes existing
    where existing.item_id = woi.item_id
      and existing.author_role = 'legacy'
      and existing.note = btrim(woi.tech_note)
  );

-- Realtime delivery for newly inserted notes.
do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'work_order_item_notes'
  ) then
    alter publication supabase_realtime
      add table public.work_order_item_notes;
  end if;
end
$$;
