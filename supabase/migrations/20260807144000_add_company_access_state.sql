-- Resolve the authenticated user's company access state without exposing
-- inactive membership rows through normal RLS.
--
-- active   = at least one active company membership exists
-- inactive = historical membership exists, but none are active
-- none     = user has never had a company membership

create or replace function public.get_my_company_access_state()
returns jsonb
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_user_id uuid;
  v_company_name text;
begin
  v_user_id := auth.uid();

  if v_user_id is null then
    raise exception 'Not authenticated';
  end if;

  if exists (
    select 1
    from public.company_members cm
    where cm.user_id = v_user_id
      and coalesce(cm.active, true) = true
  ) then
    return jsonb_build_object(
      'state', 'active',
      'company_name', null
    );
  end if;

  select c.company_name
    into v_company_name
  from public.company_members cm
  left join public.companies c
    on c.company_id = cm.company_id
  where cm.user_id = v_user_id
    and coalesce(cm.active, true) = false
  order by cm.created_at desc nulls last
  limit 1;

  if found then
    return jsonb_build_object(
      'state', 'inactive',
      'company_name', v_company_name
    );
  end if;

  return jsonb_build_object(
    'state', 'none',
    'company_name', null
  );
end;
$function$;

revoke all on function public.get_my_company_access_state() from public;
grant execute on function public.get_my_company_access_state() to authenticated;
grant execute on function public.get_my_company_access_state() to service_role;
