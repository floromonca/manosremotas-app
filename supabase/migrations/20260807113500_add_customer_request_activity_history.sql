-- Customer Request activity history
-- Preserves an immutable audit trail for provider review decisions.

create table if not exists public.customer_request_activity (
  activity_id uuid primary key default gen_random_uuid(),
  company_id uuid not null
    references public.companies(company_id) on delete cascade,
  customer_request_id uuid not null
    references public.customer_requests(customer_request_id) on delete cascade,

  actor_user_id uuid null
    references auth.users(id) on delete set null,
  actor_name text not null,
  actor_role text not null,

  action text not null,
  from_status text null,
  to_status text null,
  message text null,

  created_at timestamptz not null default now(),

  constraint customer_request_activity_action_check
    check (
      action in (
        'under_review',
        'needs_more_info',
        'accepted',
        'rejected',
        'cancelled',
        'note',
        'legacy_provider_note',
        'legacy_rejection_reason'
      )
    )
);

create index if not exists customer_request_activity_request_created_idx
  on public.customer_request_activity(customer_request_id, created_at asc);

create index if not exists customer_request_activity_company_idx
  on public.customer_request_activity(company_id);

alter table public.customer_request_activity
  enable row level security;

revoke all on table public.customer_request_activity from anon;
revoke insert, update, delete on table public.customer_request_activity
  from authenticated;

grant select on table public.customer_request_activity to authenticated;
grant all on table public.customer_request_activity to service_role;

drop policy if exists customer_request_activity_select_company
  on public.customer_request_activity;

create policy customer_request_activity_select_company
on public.customer_request_activity
for select
to authenticated
using (
  public.is_company_role(
    company_id,
    array['owner', 'admin', 'office_staff', 'viewer']
  )
);

create or replace function public.transition_customer_request(
  p_customer_request_id uuid,
  p_status text,
  p_message text default null
)
returns public.customer_request_activity
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  v_request public.customer_requests%rowtype;
  v_member public.company_members%rowtype;
  v_activity public.customer_request_activity%rowtype;
  v_message text := nullif(btrim(coalesce(p_message, '')), '');
  v_author_name text;
  v_now timestamptz := now();
begin
  if auth.uid() is null then
    raise exception 'Not authenticated';
  end if;

  if p_customer_request_id is null then
    raise exception 'Customer Request ID is required';
  end if;

  if p_status not in (
    'under_review',
    'needs_more_info',
    'accepted',
    'rejected',
    'cancelled'
  ) then
    raise exception 'Unsupported Customer Request status';
  end if;

  select *
  into v_request
  from public.customer_requests
  where customer_request_id = p_customer_request_id
  for update;

  if not found then
    raise exception 'Customer Request not found';
  end if;

  if v_request.status = 'converted_to_work_order' then
    raise exception 'Converted Customer Requests can no longer be reviewed';
  end if;

  select *
  into v_member
  from public.company_members
  where company_id = v_request.company_id
    and user_id = auth.uid()
    and coalesce(active, true) = true
  limit 1;

  if not found then
    raise exception 'Forbidden: not a member of this company';
  end if;

  if v_member.role not in ('owner', 'admin', 'office_staff') then
    raise exception 'Forbidden: this role cannot review Customer Requests';
  end if;

  if p_status = 'needs_more_info' and v_message is null then
    raise exception 'Describe what information is needed';
  end if;

  if p_status = 'rejected' and v_message is null then
    raise exception 'A rejection reason is required';
  end if;

  v_author_name :=
    nullif(btrim(coalesce(v_member.full_name, '')), '');

  if v_author_name is null then
    select nullif(btrim(coalesce(email, '')), '')
    into v_author_name
    from auth.users
    where id = auth.uid();
  end if;

  v_author_name := coalesce(v_author_name, 'Team member');

  update public.customer_requests
  set
    status = p_status,
    reviewed_by = auth.uid(),
    reviewed_at = v_now,
    updated_at = v_now,

    -- Compatibility snapshots only.
    provider_notes =
      case
        when p_status <> 'rejected' and v_message is not null
          then v_message
        else provider_notes
      end,

    rejection_reason =
      case
        when p_status = 'rejected'
          then v_message
        else null
      end

  where customer_request_id = v_request.customer_request_id;

  insert into public.customer_request_activity (
    company_id,
    customer_request_id,
    actor_user_id,
    actor_name,
    actor_role,
    action,
    from_status,
    to_status,
    message,
    created_at
  )
  values (
    v_request.company_id,
    v_request.customer_request_id,
    auth.uid(),
    v_author_name,
    v_member.role,
    p_status,
    v_request.status,
    p_status,
    v_message,
    v_now
  )
  returning *
  into v_activity;

  return v_activity;
end;
$function$;

revoke all
on function public.transition_customer_request(uuid, text, text)
from public;

revoke all
on function public.transition_customer_request(uuid, text, text)
from anon;

grant execute
on function public.transition_customer_request(uuid, text, text)
to authenticated;

-- Preserve existing provider notes without inventing an author.
insert into public.customer_request_activity (
  company_id,
  customer_request_id,
  actor_user_id,
  actor_name,
  actor_role,
  action,
  from_status,
  to_status,
  message,
  created_at
)
select
  cr.company_id,
  cr.customer_request_id,
  null,
  'Legacy note',
  'legacy',
  'legacy_provider_note',
  null,
  null,
  btrim(cr.provider_notes),
  coalesce(cr.reviewed_at, cr.updated_at, cr.created_at)
from public.customer_requests cr
where nullif(btrim(coalesce(cr.provider_notes, '')), '') is not null
  and not exists (
    select 1
    from public.customer_request_activity cra
    where cra.customer_request_id = cr.customer_request_id
      and cra.action = 'legacy_provider_note'
      and cra.message = btrim(cr.provider_notes)
  );

-- Preserve existing rejection reasons without inventing an author.
insert into public.customer_request_activity (
  company_id,
  customer_request_id,
  actor_user_id,
  actor_name,
  actor_role,
  action,
  from_status,
  to_status,
  message,
  created_at
)
select
  cr.company_id,
  cr.customer_request_id,
  null,
  'Legacy rejection reason',
  'legacy',
  'legacy_rejection_reason',
  null,
  'rejected',
  btrim(cr.rejection_reason),
  coalesce(cr.reviewed_at, cr.updated_at, cr.created_at)
from public.customer_requests cr
where nullif(btrim(coalesce(cr.rejection_reason, '')), '') is not null
  and not exists (
    select 1
    from public.customer_request_activity cra
    where cra.customer_request_id = cr.customer_request_id
      and cra.action = 'legacy_rejection_reason'
      and cra.message = btrim(cr.rejection_reason)
  );

-- Realtime activity updates.
do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'customer_request_activity'
  ) then
    alter publication supabase_realtime
      add table public.customer_request_activity;
  end if;
end
$$;
