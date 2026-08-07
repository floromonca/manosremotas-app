-- Harden company membership flows for multi-company users.
--
-- A single auth user may:
--   - be inactive in Company A
--   - remain active in Company B
--
-- Historical memberships must never cause automatic owner-company bootstrap.
-- A fresh invitation to the same company intentionally reactivates the
-- historical membership and applies the invited role.

create or replace function public.bootstrap_owner_company()
returns uuid
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_user_id uuid;
  v_company_id uuid;
begin
  v_user_id := auth.uid();

  if v_user_id is null then
    raise exception 'Not authenticated';
  end if;

  -- Existing ACTIVE membership wins.
  select cm.company_id
    into v_company_id
  from public.company_members cm
  where cm.user_id = v_user_id
    and coalesce(cm.active, true) = true
  order by cm.created_at asc nulls last
  limit 1;

  if v_company_id is not null then
    return v_company_id;
  end if;

  -- Historical/inactive memberships mean this is not a brand-new account.
  -- Do not silently create a new owner company.
  if exists (
    select 1
    from public.company_members cm
    where cm.user_id = v_user_id
  ) then
    raise exception 'Company access disabled';
  end if;

  -- Truly new account: create its first company.
  insert into public.companies (
    company_name,
    status,
    created_by
  )
  values (
    'My Company',
    'active',
    v_user_id
  )
  returning company_id into v_company_id;

  insert into public.company_members (
    company_id,
    user_id,
    role,
    active
  )
  values (
    v_company_id,
    v_user_id,
    'owner',
    true
  );

  return v_company_id;
end;
$function$;


create or replace function public.accept_my_pending_invites()
returns uuid
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_email text;
  v_user_id uuid;
  v_company_id uuid;
  v_role text;
begin
  v_user_id := auth.uid();

  if v_user_id is null then
    return null;
  end if;

  v_email := auth.email();

  if v_email is null or length(v_email) = 0 then
    return null;
  end if;

  select
    ci.company_id,
    ci.role
  into
    v_company_id,
    v_role
  from public.company_invites as ci
  where lower(ci.email) = lower(v_email)
    and ci.status = 'pending'
  order by ci.created_at desc
  limit 1;

  if v_company_id is null then
    return null;
  end if;

  if v_role not in ('admin', 'office_staff', 'tech') then
    raise exception 'Invalid company invitation role: %', v_role;
  end if;

  insert into public.company_members (
    company_id,
    user_id,
    role,
    email,
    active
  )
  values (
    v_company_id,
    v_user_id,
    v_role,
    lower(v_email),
    true
  )
  on conflict (company_id, user_id)
  do update set
    email = excluded.email,
    role = excluded.role,
    active = true;

  update public.company_invites as ci
     set status = 'accepted',
         accepted_at = now()
   where ci.company_id = v_company_id
     and lower(ci.email) = lower(v_email)
     and ci.status = 'pending';

  return v_company_id;
end;
$function$;


create or replace function public.accept_my_company_invites()
returns integer
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_uid uuid := auth.uid();
  v_email text;
  r record;
  v_count int := 0;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  select au.email
    into v_email
  from auth.users au
  where au.id = v_uid;

  if v_email is null then
    raise exception 'User email not found';
  end if;

  for r in
    select
      ci.invite_id,
      ci.company_id,
      ci.role
    from public.company_invites ci
    where lower(ci.email) = lower(v_email)
      and ci.status = 'pending'
    order by ci.created_at asc
  loop
    insert into public.company_members (
      company_id,
      user_id,
      role,
      email,
      active
    )
    values (
      r.company_id,
      v_uid,
      r.role,
      lower(v_email),
      true
    )
    on conflict (company_id, user_id)
    do update set
      email = excluded.email,
      role = excluded.role,
      active = true;

    update public.company_invites
       set status = 'accepted',
           accepted_at = now()
     where invite_id = r.invite_id;

    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$function$;
