-- Customer Request activity notes
-- Adds immutable follow-up notes without changing request status.

create or replace function public.add_customer_request_note(
  p_customer_request_id uuid,
  p_message text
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
begin
  if auth.uid() is null then
    raise exception 'Not authenticated';
  end if;

  if p_customer_request_id is null then
    raise exception 'Customer Request ID is required';
  end if;

  if v_message is null then
    raise exception 'Note cannot be empty';
  end if;

  select *
  into v_request
  from public.customer_requests
  where customer_request_id = p_customer_request_id;

  if not found then
    raise exception 'Customer Request not found';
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
    raise exception 'Forbidden: this role cannot add Customer Request notes';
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

  insert into public.customer_request_activity (
    company_id,
    customer_request_id,
    actor_user_id,
    actor_name,
    actor_role,
    action,
    from_status,
    to_status,
    message
  )
  values (
    v_request.company_id,
    v_request.customer_request_id,
    auth.uid(),
    v_author_name,
    v_member.role,
    'note',
    v_request.status,
    v_request.status,
    v_message
  )
  returning *
  into v_activity;

  update public.customer_requests
  set updated_at = now()
  where customer_request_id = v_request.customer_request_id;

  return v_activity;
end;
$function$;

revoke all
on function public.add_customer_request_note(uuid, text)
from public;

revoke all
on function public.add_customer_request_note(uuid, text)
from anon;

grant execute
on function public.add_customer_request_note(uuid, text)
to authenticated;
