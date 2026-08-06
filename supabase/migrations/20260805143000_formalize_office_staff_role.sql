alter table public.company_members
  drop constraint if exists company_members_role_check;

alter table public.company_members
  add constraint company_members_role_check
  check (
    role = any (
      array[
        'owner'::text,
        'admin'::text,
        'office_staff'::text,
        'tech'::text,
        'viewer'::text
      ]
    )
  );

alter table public.company_invites
  drop constraint if exists company_invites_role_check;

alter table public.company_invites
  add constraint company_invites_role_check
  check (
    role = any (
      array[
        'admin'::text,
        'office_staff'::text,
        'tech'::text
      ]
    )
  );

create or replace function public.accept_my_pending_invites()
  returns uuid
  language plpgsql
  security definer
  set search_path to 'public'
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
    email
  )
  values (
    v_company_id,
    v_user_id,
    v_role,
    lower(v_email)
  )
  on conflict (company_id, user_id)
  do update set
    email = excluded.email;

  update public.company_invites as ci
     set status = 'accepted',
         accepted_at = now()
   where ci.company_id = v_company_id
     and lower(ci.email) = lower(v_email)
     and ci.status = 'pending';

  return v_company_id;
end;
$function$;

drop policy if exists customers_read_by_role
  on public.customers;

create policy customers_read_by_role
  on public.customers
  for select
  to authenticated
  using (
    public.is_company_role(
      company_id,
      array['owner', 'admin', 'office_staff', 'viewer']
    )
  );

drop policy if exists customers_write_owner
  on public.customers;

create policy customers_insert_commercial_staff
  on public.customers
  for insert
  to authenticated
  with check (
    public.is_company_role(
      company_id,
      array['owner', 'admin', 'office_staff']
    )
  );

drop policy if exists customers_update_owner
  on public.customers;

create policy customers_update_commercial_staff
  on public.customers
  for update
  to authenticated
  using (
    public.is_company_role(
      company_id,
      array['owner', 'admin', 'office_staff']
    )
  )
  with check (
    public.is_company_role(
      company_id,
      array['owner', 'admin', 'office_staff']
    )
  );

drop policy if exists locations_read_owner_tech
  on public.locations;

create policy locations_read_by_role
  on public.locations
  for select
  to authenticated
  using (
    public.is_company_role(
      company_id,
      array[
        'owner',
        'admin',
        'office_staff',
        'viewer',
        'tech'
      ]
    )
  );

drop policy if exists locations_write_owner
  on public.locations;

create policy locations_insert_commercial_staff
  on public.locations
  for insert
  to authenticated
  with check (
    public.is_company_role(
      company_id,
      array['owner', 'admin', 'office_staff']
    )
  );

drop policy if exists locations_update_owner
  on public.locations;

create policy locations_update_commercial_staff
  on public.locations
  for update
  to authenticated
  using (
    public.is_company_role(
      company_id,
      array['owner', 'admin', 'office_staff']
    )
  )
  with check (
    public.is_company_role(
      company_id,
      array['owner', 'admin', 'office_staff']
    )
  );
