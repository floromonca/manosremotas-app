-- Harden company authorization so inactive memberships never grant access.
--
-- A company_members row is historical when active = false.
-- It must not authorize company membership, roles, administration,
-- company selection, or self-profile mutation.

create or replace function public.is_company_member(
  p_company_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = public
set row_security = off
as $function$
  select exists (
    select 1
    from public.company_members cm
    where cm.company_id = p_company_id
      and cm.user_id = auth.uid()
      and coalesce(cm.active, true) = true
  );
$function$;


create or replace function public.is_company_role(
  p_company_id uuid,
  p_roles text[]
)
returns boolean
language sql
stable
security definer
set search_path = public
set row_security = off
as $function$
  select exists (
    select 1
    from public.company_members cm
    where cm.company_id = p_company_id
      and cm.user_id = auth.uid()
      and coalesce(cm.active, true) = true
      and cm.role = any(p_roles)
  );
$function$;


create or replace function public.is_company_role(
  p_company_id uuid,
  p_user_id uuid,
  p_roles text[]
)
returns boolean
language sql
stable
security definer
set search_path = public
set row_security = off
as $function$
  select exists (
    select 1
    from public.company_members cm
    where cm.company_id = p_company_id
      and cm.user_id = p_user_id
      and coalesce(cm.active, true) = true
      and cm.role = any(p_roles)
  );
$function$;


create or replace function public.is_company_admin(
  p_company_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = public
set row_security = off
as $function$
  select exists (
    select 1
    from public.company_members cm
    where cm.company_id = p_company_id
      and cm.user_id = auth.uid()
      and coalesce(cm.active, true) = true
      and cm.role in ('owner', 'admin')
  );
$function$;


create or replace function public.is_admin_or_owner(
  p_company_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = public
set row_security = off
as $function$
  select exists (
    select 1
    from public.company_members cm
    where cm.company_id = p_company_id
      and cm.user_id = auth.uid()
      and coalesce(cm.active, true) = true
      and cm.role in ('owner', 'admin')
  );
$function$;


create or replace function public.get_my_company_id()
returns uuid
language sql
stable
security definer
set search_path = public
set row_security = off
as $function$
  select cm.company_id
  from public.company_members cm
  where cm.user_id = auth.uid()
    and coalesce(cm.active, true) = true
  order by cm.created_at asc
  limit 1
$function$;


create or replace function public.update_my_company_member_profile(
  p_company_id uuid,
  p_full_name text
)
returns public.company_members
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_row public.company_members;
begin
  if auth.uid() is null then
    raise exception 'Not authenticated';
  end if;

  update public.company_members
  set full_name = nullif(btrim(p_full_name), '')
  where company_id = p_company_id
    and user_id = auth.uid()
    and coalesce(active, true) = true
  returning *
  into v_row;

  if v_row is null then
    raise exception 'Active membership not found or not allowed';
  end if;

  return v_row;
end;
$function$;
