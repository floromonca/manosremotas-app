-- Migration unit 1: schema_changes
-- Transaction mode: transactional
-- Boundary reason: default

SET check_function_bodies = false;

DROP EXTENSION pg_net;

DROP EXTENSION pg_graphql;

CREATE ROLE supabase_privileged_role;

GRANT supabase_privileged_role TO postgres;

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT DELETE, INSERT, SELECT, UPDATE ON TABLES TO anon;

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT SELECT, USAGE ON SEQUENCES TO anon;

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON ROUTINES TO anon;

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT DELETE, INSERT, SELECT, UPDATE ON TABLES TO authenticated;

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT SELECT, USAGE ON SEQUENCES TO authenticated;

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON ROUTINES TO authenticated;

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT DELETE, INSERT, SELECT, UPDATE ON TABLES TO service_role;

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT SELECT, USAGE ON SEQUENCES TO service_role;

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON ROUTINES TO service_role;

CREATE SEQUENCE public.auth_trigger_errors_id_seq;

CREATE FUNCTION public.accept_my_company_invites()
  RETURNS integer
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
declare
  v_uid uuid := auth.uid();
  v_email text;
  r record;
  v_count int := 0;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  -- email del usuario autenticado (usando auth.users desde SECURITY DEFINER)
  select email into v_email
  from auth.users
  where id = v_uid;

  if v_email is null then
    raise exception 'User email not found';
  end if;

  for r in
    select invite_id, company_id, role
    from public.company_invites
    where lower(email) = lower(v_email)
      and status = 'pending'
    order by created_at asc
  loop
    insert into public.company_members (company_id, user_id, role)
    values (r.company_id, v_uid, r.role)
    on conflict do nothing;

    update public.company_invites
      set status = 'accepted',
          accepted_at = now()
    where invite_id = r.invite_id;

    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$function$;

GRANT ALL ON FUNCTION public.accept_my_company_invites() TO anon;

GRANT ALL ON FUNCTION public.accept_my_company_invites() TO authenticated;

GRANT ALL ON FUNCTION public.accept_my_company_invites() TO service_role;

CREATE FUNCTION public.accept_my_pending_invites()
  RETURNS uuid
  LANGUAGE plpgsql
  SECURITY DEFINER
  AS $function$
declare
  v_email text;
  v_user_id uuid;
  v_company_id uuid;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    return null;
  end if;

  v_email := auth.email();
  if v_email is null or length(v_email) = 0 then
    return null;
  end if;

  select ci.company_id
    into v_company_id
  from public.company_invites as ci
  where lower(ci.email) = lower(v_email)
    and ci.status = 'pending'
  order by ci.created_at desc
  limit 1;

  if v_company_id is null then
    return null;
  end if;

  insert into public.company_members (company_id, user_id, role, email)
  values (v_company_id, v_user_id, 'tech', lower(v_email))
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

GRANT ALL ON FUNCTION public.accept_my_pending_invites() TO anon;

GRANT ALL ON FUNCTION public.accept_my_pending_invites() TO authenticated;

GRANT ALL ON FUNCTION public.accept_my_pending_invites() TO service_role;

CREATE FUNCTION public.adjust_and_approve_employee_shift (
  p_company_id            uuid,
  p_employee_user_id      uuid,
  p_period_start          date,
  p_period_end            date,
  p_shift_id              uuid,
  p_approved_check_in_at  timestamp with time zone,
  p_approved_check_out_at timestamp with time zone,
  p_adjustment_reason     text
)
  RETURNS uuid
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
declare
  v_payment_period_id uuid;
  v_company_timezone text;
  v_company_currency text;
  v_hourly_rate numeric(12, 2);
  v_currency_code text;
  v_period_start_at timestamptz;
  v_period_end_exclusive_at timestamptz;
  v_shift public.shifts%rowtype;
  v_approved_at timestamptz := now();
begin
  if auth.uid() is null then
    raise exception 'Authentication is required.';
  end if;

  if
    p_company_id is null
    or p_employee_user_id is null
    or p_shift_id is null
  then
    raise exception
      'Company, employee, and shift are required.';
  end if;

  if not public.app_is_company_role(
    p_company_id,
    array['owner', 'admin']
  ) then
    raise exception
      'Only a company owner or administrator can adjust and approve employee shifts.';
  end if;

  if p_period_start is null or p_period_end is null then
    raise exception
      'Payment period dates are required.';
  end if;

  if p_period_end < p_period_start then
    raise exception
      'Payment period end cannot be before its start.';
  end if;

  if
    p_approved_check_in_at is null
    or p_approved_check_out_at is null
  then
    raise exception
      'Approved check-in and check-out are required.';
  end if;

  if nullif(trim(coalesce(p_adjustment_reason, '')), '') is null then
    raise exception
      'An adjustment reason is required.';
  end if;

  select
    nullif(trim(company.timezone), ''),
    upper(
      coalesce(
        nullif(trim(company.currency_code), ''),
        'CAD'
      )
    )
  into
    v_company_timezone,
    v_company_currency
  from public.companies company
  where company.company_id = p_company_id;

  if not found then
    raise exception 'Company was not found.';
  end if;

  if v_company_timezone is null then
    raise exception
      'Configure the company timezone before approving employee payments.';
  end if;

  if not exists (
    select 1
    from pg_timezone_names timezone_name
    where timezone_name.name = v_company_timezone
  ) then
    raise exception
      'The company timezone configuration is invalid.';
  end if;

  select
    rate.hourly_rate,
    upper(
      coalesce(
        nullif(trim(rate.currency_code), ''),
        v_company_currency
      )
    )
  into
    v_hourly_rate,
    v_currency_code
  from public.member_pay_rates rate
  where rate.company_id = p_company_id
    and rate.user_id = p_employee_user_id
    -- The frozen rate is selected from the employee rate history
    -- using the shift's local check-in date, not the visible period.
    and rate.effective_from <= (
      select (
        selected_shift.check_in_at
        at time zone v_company_timezone
      )::date
      from public.shifts selected_shift
      where selected_shift.shift_id = p_shift_id
        and selected_shift.company_id = p_company_id
        and selected_shift.user_id = p_employee_user_id
    )
    and (
      rate.effective_to is null
      or rate.effective_to >= (
        select (
          selected_shift.check_in_at
          at time zone v_company_timezone
        )::date
        from public.shifts selected_shift
        where selected_shift.shift_id = p_shift_id
          and selected_shift.company_id = p_company_id
          and selected_shift.user_id = p_employee_user_id
      )
    )
  order by
    rate.effective_from desc,
    rate.created_at desc,
    rate.pay_rate_id desc
  limit 1;

  if not found or v_hourly_rate is null or v_hourly_rate <= 0 then
    raise exception
      'A valid employee hourly rate is required for this payment period.';
  end if;

  if
    v_currency_code is null
    or char_length(v_currency_code) <> 3
  then
    raise exception
      'A valid three-letter employee payment currency is required.';
  end if;

  v_period_start_at :=
    p_period_start::timestamp
      at time zone v_company_timezone;

  v_period_end_exclusive_at :=
    (p_period_end + 1)::timestamp
      at time zone v_company_timezone;

  select shift.*
  into v_shift
  from public.shifts shift
  where shift.shift_id = p_shift_id
    and shift.company_id = p_company_id
    and shift.user_id = p_employee_user_id
  for update;

  if not found then
    raise exception
      'The selected shift was not found for this employee and company.';
  end if;

  if v_shift.check_out_at is null then
    raise exception
      'An open shift cannot be adjusted and approved.';
  end if;

  if v_shift.check_out_at <= v_shift.check_in_at then
    raise exception
      'The selected shift has an invalid recorded time range.';
  end if;

  if v_shift.check_out_at - v_shift.check_in_at >= interval '24 hours' then
    raise exception
      'The selected recorded shift must be less than 24 hours.';
  end if;

  if
    v_shift.check_in_at < v_period_start_at
    or v_shift.check_out_at > v_period_end_exclusive_at
  then
    raise exception
      'The selected shift must be contained within the payment period.';
  end if;

  if exists (
    select 1
    from public.employee_payment_period_shifts approved_shift
    where approved_shift.company_id = p_company_id
      and approved_shift.shift_id = p_shift_id
  ) then
    raise exception
      'The selected shift has already been approved.';
  end if;

  if
    p_approved_check_in_at = v_shift.check_in_at
    and p_approved_check_out_at = v_shift.check_out_at
  then
    raise exception
      'Use recorded-time approval when no payable-time adjustment is required.';
  end if;

  insert into public.employee_payment_periods (
    company_id,
    employee_user_id,
    period_start,
    period_end,
    approved_hours,
    hourly_rate,
    currency_code,
    approved_amount,
    approval_status,
    created_by
  )
  values (
    p_company_id,
    p_employee_user_id,
    p_period_start,
    p_period_end,
    0,
    v_hourly_rate,
    v_currency_code,
    0,
    'draft',
    auth.uid()
  )
  returning payment_period_id
  into v_payment_period_id;

  insert into public.employee_payment_period_shifts (
    payment_period_id,
    company_id,
    shift_id,
    employee_user_id,
    original_check_in_at,
    original_check_out_at,
    original_hours,
    approved_check_in_at,
    approved_check_out_at,
    approved_hours,
    hourly_rate,
    currency_code,
    approved_amount,
    approval_mode,
    adjustment_reason,
    approved_by,
    approved_at
  )
  values (
    v_payment_period_id,
    p_company_id,
    p_shift_id,
    p_employee_user_id,

    v_shift.check_in_at,
    v_shift.check_out_at,
    1,

    p_approved_check_in_at,
    p_approved_check_out_at,
    1,

    v_hourly_rate,
    v_currency_code,
    0,

    'adjusted_time',
    trim(p_adjustment_reason),
    auth.uid(),
    v_approved_at
  );

  -- The employee_payment_period_shifts validation trigger replaces the
  -- temporary hour and amount values above with calculated snapshots.
  -- Its totals trigger then synchronizes the draft approval batch.

  update public.employee_payment_periods
  set
    approval_status = 'approved',
    approved_by = auth.uid(),
    approved_at = v_approved_at
  where payment_period_id = v_payment_period_id
    and company_id = p_company_id;

  if not found then
    raise exception
      'The adjusted employee payment approval batch could not be finalized.';
  end if;

  return v_payment_period_id;
end;
$function$;

REVOKE ALL ON FUNCTION public.adjust_and_approve_employee_shift(uuid, uuid, date, date, uuid, timestamp WITH time zone, timestamp WITH time zone, text) FROM PUBLIC;

GRANT ALL ON FUNCTION public.adjust_and_approve_employee_shift(uuid, uuid, date, date, uuid, timestamp WITH time zone, timestamp WITH time zone, text) TO anon;

GRANT ALL ON FUNCTION public.adjust_and_approve_employee_shift(uuid, uuid, date, date, uuid, timestamp WITH time zone, timestamp WITH time zone, text) TO authenticated;

GRANT ALL ON FUNCTION public.adjust_and_approve_employee_shift(uuid, uuid, date, date, uuid, timestamp WITH time zone, timestamp WITH time zone, text) TO service_role;

CREATE FUNCTION public.advance_work_order_partner_assignment (
  p_partner_assignment_id uuid,
  p_next_status           text
)
  RETURNS TABLE (
    partner_assignment_id uuid,
    assignment_status     text,
    accepted_at           timestamp with time zone,
    started_at            timestamp with time zone,
    completed_at          timestamp with time zone,
    updated_at            timestamp with time zone
  )
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
declare
  v_next_status text;
begin
  v_next_status := lower(trim(coalesce(p_next_status, '')));

  if v_next_status not in ('in_progress', 'completed') then
    raise exception 'Invalid partner assignment status. Use in_progress or completed.';
  end if;

  if v_next_status = 'in_progress' then
    return query
    update public.work_order_partner_assignments wopa
       set assignment_status = 'in_progress',
           started_at = coalesce(wopa.started_at, now()),
           updated_at = now()
     where wopa.partner_assignment_id = p_partner_assignment_id
       and wopa.assignment_status = 'accepted'
       and public.app_is_company_member(wopa.partner_company_id)
     returning
       wopa.partner_assignment_id,
       wopa.assignment_status,
       wopa.accepted_at,
       wopa.started_at,
       wopa.completed_at,
       wopa.updated_at;

    if not found then
      raise exception 'Partner assignment not found, not accepted, or not accessible for this user.';
    end if;

    return;
  end if;

  if v_next_status = 'completed' then
    return query
    update public.work_order_partner_assignments wopa
       set assignment_status = 'completed',
           completed_at = coalesce(wopa.completed_at, now()),
           updated_at = now()
     where wopa.partner_assignment_id = p_partner_assignment_id
       and wopa.assignment_status = 'in_progress'
       and public.app_is_company_member(wopa.partner_company_id)
     returning
       wopa.partner_assignment_id,
       wopa.assignment_status,
       wopa.accepted_at,
       wopa.started_at,
       wopa.completed_at,
       wopa.updated_at;

    if not found then
      raise exception 'Partner assignment not found, not in progress, or not accessible for this user.';
    end if;

    return;
  end if;
end;
$function$;

REVOKE ALL ON FUNCTION public.advance_work_order_partner_assignment(uuid, text) FROM PUBLIC;

GRANT ALL ON FUNCTION public.advance_work_order_partner_assignment(uuid, text) TO anon;

GRANT ALL ON FUNCTION public.advance_work_order_partner_assignment(uuid, text) TO authenticated;

GRANT ALL ON FUNCTION public.advance_work_order_partner_assignment(uuid, text) TO service_role;

CREATE FUNCTION public.allocate_next_invoice_number (
  p_company_id uuid
)
  RETURNS text
  LANGUAGE plpgsql
  SECURITY DEFINER
  AS $function$
declare
  v_prefix text;
  v_next integer;
  v_invoice_number text;
begin

  update companies
  set invoice_next_number = invoice_next_number + 1
  where company_id = p_company_id
  returning
    invoice_prefix,
    invoice_next_number - 1
  into v_prefix, v_next;

  if v_prefix is null then
    raise exception 'Company not found';
  end if;

  v_invoice_number :=
    v_prefix || '-' || lpad(v_next::text, 4, '0');

  return v_invoice_number;

end;
$function$;

GRANT ALL ON FUNCTION public.allocate_next_invoice_number(uuid) TO anon;

GRANT ALL ON FUNCTION public.allocate_next_invoice_number(uuid) TO authenticated;

GRANT ALL ON FUNCTION public.allocate_next_invoice_number(uuid) TO service_role;

CREATE FUNCTION public.allocate_next_work_order_number (
  p_company_id uuid
)
  RETURNS text
  LANGUAGE plpgsql
  SECURITY DEFINER
  AS $function$
declare
  v_prefix text;
  v_next integer;
  v_number text;
begin

  update companies
  set work_order_next_number = work_order_next_number + 1
  where company_id = p_company_id
  returning
    work_order_prefix,
    work_order_next_number - 1
  into v_prefix, v_next;

  if v_prefix is null then
    raise exception 'Company not found';
  end if;

  v_number := v_prefix || '-' || lpad(v_next::text, 4, '0');

  return v_number;

end;
$function$;

GRANT ALL ON FUNCTION public.allocate_next_work_order_number(uuid) TO anon;

GRANT ALL ON FUNCTION public.allocate_next_work_order_number(uuid) TO authenticated;

GRANT ALL ON FUNCTION public.allocate_next_work_order_number(uuid) TO service_role;

CREATE FUNCTION public.app_can_manage_work_order_photo_path (
  p_object_name text
)
  RETURNS boolean
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path TO 'public', 'storage'
  AS $function$
declare
  v_folders text[];
  v_company_id uuid;
  v_work_order_id uuid;
begin
  if nullif(btrim(coalesce(p_object_name, '')), '') is null then
    return false;
  end if;

  v_folders := storage.foldername(p_object_name);

  if coalesce(array_length(v_folders, 1), 0) < 2 then
    return false;
  end if;

  if v_folders[1] !~
       '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-5][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$'
     or v_folders[2] !~
       '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-5][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$'
  then
    return false;
  end if;

  v_company_id := v_folders[1]::uuid;
  v_work_order_id := v_folders[2]::uuid;

  return public.app_can_manage_work_order_photos(
    v_company_id,
    v_work_order_id
  );
exception
  when others then
    return false;
end;
$function$;

REVOKE ALL ON FUNCTION public.app_can_manage_work_order_photo_path(text) FROM PUBLIC;

GRANT ALL ON FUNCTION public.app_can_manage_work_order_photo_path(text) TO anon;

GRANT ALL ON FUNCTION public.app_can_manage_work_order_photo_path(text) TO authenticated;

GRANT ALL ON FUNCTION public.app_can_manage_work_order_photo_path(text) TO service_role;

CREATE FUNCTION public.app_can_manage_work_order_photos (
  p_company_id    uuid,
  p_work_order_id uuid
)
  RETURNS boolean
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
declare
  v_user_id uuid;
begin
  v_user_id := auth.uid();

  if v_user_id is null
     or p_company_id is null
     or p_work_order_id is null then
    return false;
  end if;

  if public.app_is_company_role(
    p_company_id,
    array['owner', 'admin', 'office_staff']
  ) then
    return exists (
      select 1
      from public.work_orders work_order
      where work_order.work_order_id = p_work_order_id
        and work_order.company_id = p_company_id
    );
  end if;

  if not public.app_is_company_role(
    p_company_id,
    array['tech']
  ) then
    return false;
  end if;

  return exists (
    select 1
    from public.work_orders work_order
    where work_order.work_order_id = p_work_order_id
      and work_order.company_id = p_company_id
      and work_order.assigned_to = v_user_id
      and exists (
        select 1
        from public.shifts shift
        where shift.company_id = p_company_id
          and shift.user_id = v_user_id
          and shift.check_out_at is null
      )
  );
end;
$function$;

REVOKE ALL ON FUNCTION public.app_can_manage_work_order_photos(uuid, uuid) FROM PUBLIC;

GRANT ALL ON FUNCTION public.app_can_manage_work_order_photos(uuid, uuid) TO anon;

GRANT ALL ON FUNCTION public.app_can_manage_work_order_photos(uuid, uuid) TO authenticated;

GRANT ALL ON FUNCTION public.app_can_manage_work_order_photos(uuid, uuid) TO service_role;

CREATE FUNCTION public.app_is_company_member (
  p_company_id uuid
)
  RETURNS boolean
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
  select exists (
    select 1
    from public.company_members cm
    where cm.company_id = p_company_id
      and cm.user_id = auth.uid()
      and coalesce(cm.active, true) = true
  );
$function$;

GRANT ALL ON FUNCTION public.app_is_company_member(uuid) TO anon;

GRANT ALL ON FUNCTION public.app_is_company_member(uuid) TO authenticated;

GRANT ALL ON FUNCTION public.app_is_company_member(uuid) TO service_role;

CREATE FUNCTION public.app_is_company_role (
  p_company_id uuid,
  p_roles      text[]
)
  RETURNS boolean
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
  select exists (
    select 1
    from public.company_members cm
    where cm.company_id = p_company_id
      and cm.user_id = auth.uid()
      and coalesce(cm.active, true) = true
      and cm.role = any(p_roles)
  );
$function$;

GRANT ALL ON FUNCTION public.app_is_company_role(uuid, text[]) TO anon;

GRANT ALL ON FUNCTION public.app_is_company_role(uuid, text[]) TO authenticated;

GRANT ALL ON FUNCTION public.app_is_company_role(uuid, text[]) TO service_role;

CREATE FUNCTION public.approve_recorded_employee_shifts (
  p_company_id       uuid,
  p_employee_user_id uuid,
  p_period_start     date,
  p_period_end       date,
  p_shift_ids        uuid[]
)
  RETURNS uuid
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
declare
  v_payment_period_id uuid;
  v_shift_ids uuid[];
  v_requested_count integer;
  v_found_count integer;

  v_company_timezone text;
  v_company_currency text;

  v_hourly_rate numeric(12, 2);
  v_currency_code text;

  v_period_start_at timestamptz;
  v_period_end_exclusive_at timestamptz;

  v_approved_at timestamptz := now();
begin
  if auth.uid() is null then
    raise exception 'Authentication is required.';
  end if;

  if p_company_id is null or p_employee_user_id is null then
    raise exception
      'Company and employee are required.';
  end if;

  if not public.app_is_company_role(
    p_company_id,
    array['owner', 'admin']
  ) then
    raise exception
      'Only a company owner or administrator can approve employee payments.';
  end if;

  if p_period_start is null or p_period_end is null then
    raise exception
      'Payment period dates are required.';
  end if;

  if p_period_end < p_period_start then
    raise exception
      'Payment period end cannot be before its start.';
  end if;

  select
    nullif(trim(company.timezone), ''),
    upper(
      coalesce(
        nullif(trim(company.currency_code), ''),
        'CAD'
      )
    )
  into
    v_company_timezone,
    v_company_currency
  from public.companies company
  where company.company_id = p_company_id;

  if not found then
    raise exception
      'Company was not found.';
  end if;

  if v_company_timezone is null then
    raise exception
      'Configure the company timezone before approving employee payments.';
  end if;

  -- Validate the configured IANA timezone before using it to construct
  -- the local reporting range.
  if not exists (
    select 1
    from pg_timezone_names timezone_name
    where timezone_name.name = v_company_timezone
  ) then
    raise exception
      'The company timezone configuration is invalid.';
  end if;

  select
    rate.hourly_rate,
    upper(
      coalesce(
        nullif(trim(rate.currency_code), ''),
        v_company_currency
      )
    )
  into
    v_hourly_rate,
    v_currency_code
  from public.member_pay_rates rate
  where rate.company_id = p_company_id
    and rate.user_id = p_employee_user_id

    -- One approval batch uses one frozen hourly rate.
    -- Therefore, the selected rate must cover the local check-in dates
    -- of every selected shift, rather than the complete visible period.
    and rate.effective_from <= (
      select min(
        (
          selected_shift.check_in_at
          at time zone v_company_timezone
        )::date
      )
      from public.shifts selected_shift
      where selected_shift.shift_id = any(
        coalesce(
          p_shift_ids,
          array[]::uuid[]
        )
      )
    )
    and (
      rate.effective_to is null
      or rate.effective_to >= (
        select max(
          (
            selected_shift.check_in_at
            at time zone v_company_timezone
          )::date
        )
        from public.shifts selected_shift
        where selected_shift.shift_id = any(
          coalesce(
            p_shift_ids,
            array[]::uuid[]
          )
        )
      )
    )
  order by
    rate.effective_from desc,
    rate.created_at desc,
    rate.pay_rate_id desc
  limit 1;

  if not found or v_hourly_rate is null or v_hourly_rate <= 0 then
    raise exception
      'A valid employee hourly rate is required for this payment period.';
  end if;

  if
    v_currency_code is null
    or char_length(v_currency_code) <> 3
  then
    raise exception
      'A valid three-letter employee payment currency is required.';
  end if;

  select array_agg(distinct shift_id)
  into v_shift_ids
  from unnest(
    coalesce(
      p_shift_ids,
      array[]::uuid[]
    )
  ) as selected(shift_id)
  where shift_id is not null;

  v_requested_count :=
    coalesce(cardinality(v_shift_ids), 0);

  if v_requested_count = 0 then
    raise exception
      'Select at least one closed shift to approve.';
  end if;

  -- Convert the company's local date range into absolute timestamps.
  v_period_start_at :=
    p_period_start::timestamp
      at time zone v_company_timezone;

  v_period_end_exclusive_at :=
    (p_period_end + 1)::timestamp
      at time zone v_company_timezone;

  select count(*)
  into v_found_count
  from public.shifts shift
  where shift.shift_id = any(v_shift_ids)
    and shift.company_id = p_company_id
    and shift.user_id = p_employee_user_id
    and shift.check_out_at is not null
    and shift.check_out_at > shift.check_in_at
    and shift.check_out_at - shift.check_in_at < interval '24 hours'
    and shift.check_in_at >= v_period_start_at
    and shift.check_out_at <= v_period_end_exclusive_at;

  if v_found_count <> v_requested_count then
    raise exception
      'Every selected shift must be closed, valid, under 24 hours, within the payment period, and assigned to this employee.';
  end if;

  if exists (
    select 1
    from public.employee_payment_period_shifts approved_shift
    where approved_shift.company_id = p_company_id
      and approved_shift.shift_id = any(v_shift_ids)
  ) then
    raise exception
      'One or more selected shifts have already been approved.';
  end if;

  insert into public.employee_payment_periods (
    company_id,
    employee_user_id,
    period_start,
    period_end,
    approved_hours,
    hourly_rate,
    currency_code,
    approved_amount,
    approval_status,
    created_by
  )
  values (
    p_company_id,
    p_employee_user_id,
    p_period_start,
    p_period_end,
    0,
    v_hourly_rate,
    v_currency_code,
    0,
    'draft',
    auth.uid()
  )
  returning payment_period_id
  into v_payment_period_id;

  insert into public.employee_payment_period_shifts (
    payment_period_id,
    company_id,
    shift_id,
    employee_user_id,
    original_check_in_at,
    original_check_out_at,
    original_hours,
    approved_check_in_at,
    approved_check_out_at,
    approved_hours,
    hourly_rate,
    currency_code,
    approved_amount,
    approval_mode,
    adjustment_reason,
    approved_by,
    approved_at
  )
  select
    v_payment_period_id,
    p_company_id,
    shift.shift_id,
    p_employee_user_id,

    shift.check_in_at,
    shift.check_out_at,

    round(
      (
        extract(
          epoch from (
            shift.check_out_at -
            shift.check_in_at
          )
        ) / 3600
      )::numeric,
      2
    ),

    shift.check_in_at,
    shift.check_out_at,

    round(
      (
        extract(
          epoch from (
            shift.check_out_at -
            shift.check_in_at
          )
        ) / 3600
      )::numeric,
      2
    ),

    v_hourly_rate,
    v_currency_code,

    round(
      (
        extract(
          epoch from (
            shift.check_out_at -
            shift.check_in_at
          )
        ) / 3600
      )::numeric * v_hourly_rate,
      2
    ),

    'recorded_time',
    null,
    auth.uid(),
    v_approved_at

  from public.shifts shift
  where shift.shift_id = any(v_shift_ids);

  update public.employee_payment_periods
  set
    approval_status = 'approved',
    approved_by = auth.uid(),
    approved_at = v_approved_at
  where payment_period_id = v_payment_period_id
    and company_id = p_company_id;

  if not found then
    raise exception
      'The employee payment approval batch could not be finalized.';
  end if;

  return v_payment_period_id;
end;
$function$;

REVOKE ALL ON FUNCTION public.approve_recorded_employee_shifts(uuid, uuid, date, date, uuid[]) FROM PUBLIC;

GRANT ALL ON FUNCTION public.approve_recorded_employee_shifts(uuid, uuid, date, date, uuid[]) TO anon;

GRANT ALL ON FUNCTION public.approve_recorded_employee_shifts(uuid, uuid, date, date, uuid[]) TO authenticated;

GRANT ALL ON FUNCTION public.approve_recorded_employee_shifts(uuid, uuid, date, date, uuid[]) TO service_role;

CREATE FUNCTION public.approve_work_order_partner_assignment (
  p_partner_assignment_id uuid
)
  RETURNS TABLE (
    partner_assignment_id uuid,
    assignment_status     text,
    accepted_at           timestamp with time zone,
    started_at            timestamp with time zone,
    completed_at          timestamp with time zone,
    approved_at           timestamp with time zone,
    updated_at            timestamp with time zone
  )
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
begin
  return query
  update public.work_order_partner_assignments wopa
     set assignment_status = 'approved',
         approved_at = coalesce(wopa.approved_at, now()),
         updated_at = now()
   where wopa.partner_assignment_id = p_partner_assignment_id
     and wopa.assignment_status = 'completed'
     and public.app_is_company_member(wopa.company_id)
   returning
     wopa.partner_assignment_id,
     wopa.assignment_status,
     wopa.accepted_at,
     wopa.started_at,
     wopa.completed_at,
     wopa.approved_at,
     wopa.updated_at;

  if not found then
    raise exception 'Partner assignment not found, not completed, or not accessible for this provider.';
  end if;
end;
$function$;

REVOKE ALL ON FUNCTION public.approve_work_order_partner_assignment(uuid) FROM PUBLIC;

GRANT ALL ON FUNCTION public.approve_work_order_partner_assignment(uuid) TO anon;

GRANT ALL ON FUNCTION public.approve_work_order_partner_assignment(uuid) TO authenticated;

GRANT ALL ON FUNCTION public.approve_work_order_partner_assignment(uuid) TO service_role;

CREATE FUNCTION public.assign_partner_assignment_technician (
  p_partner_assignment_id  uuid,
  p_assigned_technician_id uuid
)
  RETURNS TABLE (
    partner_assignment_id  uuid,
    company_id             uuid,
    partner_company_id     uuid,
    assigned_technician_id uuid,
    assigned_technician_at timestamp with time zone,
    assigned_technician_by uuid
  )
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
declare
  v_assignment public.work_order_partner_assignments%rowtype;
  v_member record;
begin
  select wopa.*
    into v_assignment
  from public.work_order_partner_assignments wopa
  where wopa.partner_assignment_id = p_partner_assignment_id;

  if not found then
    raise exception 'Partner assignment not found.';
  end if;

  if not public.app_is_company_role(
    v_assignment.partner_company_id,
    array['owner', 'admin']
  ) then
    raise exception 'Only partner company admins can assign internal technicians.';
  end if;

  select cm.user_id, cm.company_id, cm.role, cm.full_name
    into v_member
  from public.company_members cm
  where cm.company_id = v_assignment.partner_company_id
    and cm.user_id = p_assigned_technician_id
    and cm.role in ('tech', 'admin', 'owner')
  limit 1;

  if not found then
    raise exception 'Assigned technician must be a tech, admin, or owner of the partner company.';
  end if;

  update public.work_order_partner_assignments wopa
  set
    assigned_technician_id = p_assigned_technician_id,
    assigned_technician_at = now(),
    assigned_technician_by = auth.uid(),
    updated_at = now()
  where wopa.partner_assignment_id = p_partner_assignment_id;

  return query
  select
    updated_wopa.partner_assignment_id,
    updated_wopa.company_id,
    updated_wopa.partner_company_id,
    updated_wopa.assigned_technician_id,
    updated_wopa.assigned_technician_at,
    updated_wopa.assigned_technician_by
  from public.work_order_partner_assignments updated_wopa
  where updated_wopa.partner_assignment_id = p_partner_assignment_id;
end;
$function$;

REVOKE ALL ON FUNCTION public.assign_partner_assignment_technician(uuid, uuid) FROM PUBLIC;

GRANT ALL ON FUNCTION public.assign_partner_assignment_technician(uuid, uuid) TO anon;

GRANT ALL ON FUNCTION public.assign_partner_assignment_technician(uuid, uuid) TO authenticated;

GRANT ALL ON FUNCTION public.assign_partner_assignment_technician(uuid, uuid) TO service_role;

CREATE FUNCTION public.backfill_work_order_numbers()
  RETURNS integer
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
declare
  r record;
  v_count integer := 0;
begin
  for r in
    select work_order_id, company_id
    from work_orders
    where work_order_number is null
    order by created_at, work_order_id
  loop
    update work_orders
    set work_order_number = generate_document_number(r.company_id, 'work_order')
    where work_order_id = r.work_order_id;

    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$function$;

GRANT ALL ON FUNCTION public.backfill_work_order_numbers() TO anon;

GRANT ALL ON FUNCTION public.backfill_work_order_numbers() TO authenticated;

GRANT ALL ON FUNCTION public.backfill_work_order_numbers() TO service_role;

CREATE FUNCTION public.bootstrap_owner_company()
  RETURNS uuid
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
declare
  v_user_id uuid;
  v_company_id uuid;
begin
  -- 1. obtener usuario autenticado
  v_user_id := auth.uid();

  if v_user_id is null then
    raise exception 'Not authenticated';
  end if;

  -- 2. si ya tiene membership → devolver esa empresa
  select company_id
  into v_company_id
  from company_members
  where user_id = v_user_id
  limit 1;

  if v_company_id is not null then
    return v_company_id;
  end if;

  -- 3. crear empresa
  insert into companies (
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

  -- 4. crear membership owner
  insert into company_members (
    company_id,
    user_id,
    role
  )
  values (
    v_company_id,
    v_user_id,
    'owner'
  );

  return v_company_id;
end;
$function$;

GRANT ALL ON FUNCTION public.bootstrap_owner_company() TO anon;

GRANT ALL ON FUNCTION public.bootstrap_owner_company() TO authenticated;

GRANT ALL ON FUNCTION public.bootstrap_owner_company() TO service_role;

CREATE FUNCTION public.calculate_distance_meters (
  lat1 numeric,
  lng1 numeric,
  lat2 numeric,
  lng2 numeric
)
  RETURNS integer
  LANGUAGE sql
  IMMUTABLE
  AS $function$
select round(
    6371000 * acos(
        least(
            1,
            cos(radians(lat1::float8)) * cos(radians(lat2::float8)) *
            cos(radians((lng2 - lng1)::float8)) +
            sin(radians(lat1::float8)) * sin(radians(lat2::float8))
        )
    )
)::integer;
$function$;

GRANT ALL ON FUNCTION public.calculate_distance_meters(numeric, numeric, numeric, numeric) TO anon;

GRANT ALL ON FUNCTION public.calculate_distance_meters(numeric, numeric, numeric, numeric) TO authenticated;

GRANT ALL ON FUNCTION public.calculate_distance_meters(numeric, numeric, numeric, numeric) TO service_role;

CREATE FUNCTION public.check_in_to_work_order_test (
  p_company_id          uuid,
  p_work_order_id       uuid,
  p_user_id             uuid,
  p_check_in_lat        numeric,
  p_check_in_lng        numeric,
  p_check_in_accuracy_m integer DEFAULT NULL::integer
)
  RETURNS TABLE (
    allowed            boolean,
    reason_code        text,
    geofence_status    text,
    policy_applied     text,
    distance_to_site_m integer,
    location_verified  boolean,
    check_in_id        uuid
  )
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
declare
    v_user_id uuid;

    v_company_policy text;
    v_radius integer;

    v_location_rule text;

    v_location_lat numeric;
    v_location_lng numeric;
    v_location_verified boolean;

    v_effective_policy text;

    v_distance integer;

    v_check_in_id uuid;
begin

    v_user_id := p_user_id;

    if v_user_id is null then
        raise exception 'Missing test user_id';
    end if;

    select
        c.check_in_policy,
        c.default_geofence_radius_m
    into
        v_company_policy,
        v_radius
    from public.companies c
    where c.company_id = p_company_id;

    select
        wo.location_rule,
        l.location_lat,
        l.location_lng,
        l.location_verified
    into
        v_location_rule,
        v_location_lat,
        v_location_lng,
        v_location_verified
    from public.work_orders wo
    left join public.locations l
        on l.location_id = wo.location_id
    where wo.work_order_id = p_work_order_id
      and wo.company_id = p_company_id;

    if not found then
        return query
        select false, 'work_order_not_found', 'outside', coalesce(v_company_policy, 'allow_anywhere'), null::integer, false, null::uuid;
        return;
    end if;

    if v_location_rule = 'allow_anywhere' then
        v_effective_policy := 'allow_anywhere';
    elsif v_location_rule = 'on_site_only' then
        v_effective_policy := 'require_on_site';
    else
        v_effective_policy := v_company_policy;
    end if;

    if v_effective_policy = 'allow_anywhere' then
        insert into public.work_order_check_ins (
            company_id,
            work_order_id,
            user_id,
            check_in_lat,
            check_in_lng,
            check_in_accuracy_m,
            geofence_status,
            policy_applied,
            location_verified
        )
        values (
            p_company_id,
            p_work_order_id,
            v_user_id,
            p_check_in_lat,
            p_check_in_lng,
            p_check_in_accuracy_m,
            'not_required',
            v_effective_policy,
            coalesce(v_location_verified, false)
        )
        returning work_order_check_ins.check_in_id
        into v_check_in_id;

        return query
        select true, 'success_not_required', 'not_required', v_effective_policy, null::integer, coalesce(v_location_verified, false), v_check_in_id;
        return;
    end if;

    if p_check_in_lat is null or p_check_in_lng is null then
        return query
        select false, 'gps_required', 'gps_unavailable', v_effective_policy, null::integer, coalesce(v_location_verified, false), null::uuid;
        return;
    end if;

    if v_location_lat is null or v_location_lng is null then
        insert into public.work_order_check_ins (
            company_id,
            work_order_id,
            user_id,
            check_in_lat,
            check_in_lng,
            check_in_accuracy_m,
            geofence_status,
            policy_applied,
            location_verified
        )
        values (
            p_company_id,
            p_work_order_id,
            v_user_id,
            p_check_in_lat,
            p_check_in_lng,
            p_check_in_accuracy_m,
            'location_unverified',
            v_effective_policy,
            false
        )
        returning work_order_check_ins.check_in_id
        into v_check_in_id;

        return query
        select true, 'success_location_unverified', 'location_unverified', v_effective_policy, null::integer, false, v_check_in_id;
        return;
    end if;

    v_distance := public.calculate_distance_meters(
        p_check_in_lat,
        p_check_in_lng,
        v_location_lat,
        v_location_lng
    );

    if v_distance <= v_radius then
        insert into public.work_order_check_ins (
            company_id,
            work_order_id,
            user_id,
            check_in_lat,
            check_in_lng,
            check_in_accuracy_m,
            location_lat,
            location_lng,
            distance_to_site_m,
            geofence_status,
            policy_applied,
            location_verified
        )
        values (
            p_company_id,
            p_work_order_id,
            v_user_id,
            p_check_in_lat,
            p_check_in_lng,
            p_check_in_accuracy_m,
            v_location_lat,
            v_location_lng,
            v_distance,
            'inside',
            v_effective_policy,
            true
        )
        returning work_order_check_ins.check_in_id
        into v_check_in_id;

        return query
        select true, 'success_inside', 'inside', v_effective_policy, v_distance, true, v_check_in_id;
        return;
    end if;

    return query
    select false, 'outside_geofence', 'outside', v_effective_policy, v_distance, true, null::uuid;

end;
$function$;

GRANT ALL ON FUNCTION public.check_in_to_work_order_test(uuid, uuid, uuid, numeric, numeric, integer) TO anon;

GRANT ALL ON FUNCTION public.check_in_to_work_order_test(uuid, uuid, uuid, numeric, numeric, integer) TO authenticated;

GRANT ALL ON FUNCTION public.check_in_to_work_order_test(uuid, uuid, uuid, numeric, numeric, integer) TO service_role;

CREATE FUNCTION public.check_in_to_work_order (
  p_company_id          uuid,
  p_work_order_id       uuid,
  p_check_in_lat        numeric,
  p_check_in_lng        numeric,
  p_check_in_accuracy_m integer DEFAULT NULL::integer
)
  RETURNS TABLE (
    allowed            boolean,
    reason_code        text,
    geofence_status    text,
    policy_applied     text,
    distance_to_site_m integer,
    location_verified  boolean,
    check_in_id        uuid
  )
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
declare
    v_user_id uuid;

    v_company_policy text;
    v_radius integer;

    v_location_rule text;

    v_location_lat numeric;
    v_location_lng numeric;
    v_location_verified boolean;

    v_effective_policy text;

    v_distance integer;

    v_check_in_id uuid;
begin

    v_user_id := auth.uid();

    if v_user_id is null then
        raise exception 'Not authenticated';
    end if;

    -- company policy

    select
        c.check_in_policy,
        c.default_geofence_radius_m
    into
        v_company_policy,
        v_radius
    from public.companies c
    where c.company_id = p_company_id;

    -- work order + location

    select
        wo.location_rule,
        l.location_lat,
        l.location_lng,
        l.location_verified
    into
        v_location_rule,
        v_location_lat,
        v_location_lng,
        v_location_verified
    from public.work_orders wo
    left join public.locations l
        on l.location_id = wo.location_id
    where wo.work_order_id = p_work_order_id
      and wo.company_id = p_company_id;

    if not found then
        return query
        select false, 'work_order_not_found', 'outside', v_company_policy, null::integer, false, null::uuid;
        return;
    end if;

    -- resolve effective policy

    if v_location_rule = 'allow_anywhere' then
        v_effective_policy := 'allow_anywhere';

    elsif v_location_rule = 'on_site_only' then
        v_effective_policy := 'require_on_site';

    else
        v_effective_policy := v_company_policy;
    end if;

    -- if not required

    if v_effective_policy = 'allow_anywhere' then

        insert into public.work_order_check_ins (
            company_id,
            work_order_id,
            user_id,
            check_in_lat,
            check_in_lng,
            check_in_accuracy_m,
            geofence_status,
            policy_applied,
            location_verified
        )
        values (
            p_company_id,
            p_work_order_id,
            v_user_id,
            p_check_in_lat,
            p_check_in_lng,
            p_check_in_accuracy_m,
            'not_required',
            v_effective_policy,
            coalesce(v_location_verified, false)
        )
        returning work_order_check_ins.check_in_id
        into v_check_in_id;

        return query
        select true, 'success_not_required', 'not_required', v_effective_policy, null::integer, v_location_verified, v_check_in_id;

        return;
    end if;

    -- gps required

    if p_check_in_lat is null or p_check_in_lng is null then
        return query
        select false, 'gps_required', 'gps_unavailable', v_effective_policy, null::integer, v_location_verified, null::uuid;
        return;
    end if;

    -- location missing

    if v_location_lat is null or v_location_lng is null then

        insert into public.work_order_check_ins (
            company_id,
            work_order_id,
            user_id,
            check_in_lat,
            check_in_lng,
            check_in_accuracy_m,
            geofence_status,
            policy_applied,
            location_verified
        )
        values (
            p_company_id,
            p_work_order_id,
            v_user_id,
            p_check_in_lat,
            p_check_in_lng,
            p_check_in_accuracy_m,
            'location_unverified',
            v_effective_policy,
            false
        )
        returning work_order_check_ins.check_in_id
        into v_check_in_id;

        return query
        select true, 'success_location_unverified', 'location_unverified', v_effective_policy, null::integer, false, v_check_in_id;

        return;
    end if;

    -- distance

    v_distance := public.calculate_distance_meters(
        p_check_in_lat,
        p_check_in_lng,
        v_location_lat,
        v_location_lng
    );

    if v_distance <= v_radius then

        insert into public.work_order_check_ins (
            company_id,
            work_order_id,
            user_id,
            check_in_lat,
            check_in_lng,
            check_in_accuracy_m,
            location_lat,
            location_lng,
            distance_to_site_m,
            geofence_status,
            policy_applied,
            location_verified
        )
        values (
            p_company_id,
            p_work_order_id,
            v_user_id,
            p_check_in_lat,
            p_check_in_lng,
            p_check_in_accuracy_m,
            v_location_lat,
            v_location_lng,
            v_distance,
            'inside',
            v_effective_policy,
            true
        )
        returning work_order_check_ins.check_in_id
        into v_check_in_id;

        return query
        select true, 'success_inside', 'inside', v_effective_policy, v_distance, true, v_check_in_id;

        return;
    end if;

    return query
    select false, 'outside_geofence', 'outside', v_effective_policy, v_distance, true, null::uuid;

end;
$function$;

GRANT ALL ON FUNCTION public.check_in_to_work_order(uuid, uuid, numeric, numeric, integer) TO anon;

GRANT ALL ON FUNCTION public.check_in_to_work_order(uuid, uuid, numeric, numeric, integer) TO authenticated;

GRANT ALL ON FUNCTION public.check_in_to_work_order(uuid, uuid, numeric, numeric, integer) TO service_role;

CREATE FUNCTION public.clear_partner_assignment_technician (
  p_partner_assignment_id uuid
)
  RETURNS TABLE (
    partner_assignment_id  uuid,
    company_id             uuid,
    partner_company_id     uuid,
    assigned_technician_id uuid,
    assigned_technician_at timestamp with time zone,
    assigned_technician_by uuid
  )
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
declare
  v_assignment public.work_order_partner_assignments%rowtype;
begin
  select wopa.*
    into v_assignment
  from public.work_order_partner_assignments wopa
  where wopa.partner_assignment_id = p_partner_assignment_id;

  if not found then
    raise exception 'Partner assignment not found.';
  end if;

  if not public.app_is_company_role(
    v_assignment.partner_company_id,
    array['owner', 'admin']
  ) then
    raise exception 'Only partner company admins can clear internal technician assignment.';
  end if;

  update public.work_order_partner_assignments wopa
  set
    assigned_technician_id = null,
    assigned_technician_at = null,
    assigned_technician_by = null,
    updated_at = now()
  where wopa.partner_assignment_id = p_partner_assignment_id;

  return query
  select
    updated_wopa.partner_assignment_id,
    updated_wopa.company_id,
    updated_wopa.partner_company_id,
    updated_wopa.assigned_technician_id,
    updated_wopa.assigned_technician_at,
    updated_wopa.assigned_technician_by
  from public.work_order_partner_assignments updated_wopa
  where updated_wopa.partner_assignment_id = p_partner_assignment_id;
end;
$function$;

REVOKE ALL ON FUNCTION public.clear_partner_assignment_technician(uuid) FROM PUBLIC;

GRANT ALL ON FUNCTION public.clear_partner_assignment_technician(uuid) TO anon;

GRANT ALL ON FUNCTION public.clear_partner_assignment_technician(uuid) TO authenticated;

GRANT ALL ON FUNCTION public.clear_partner_assignment_technician(uuid) TO service_role;

CREATE FUNCTION public.correct_employee_shift (
  p_shift_id               uuid,
  p_corrected_check_in_at  timestamp with time zone,
  p_corrected_check_out_at timestamp with time zone,
  p_correction_reason      text
)
  RETURNS uuid
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
declare
  v_user_id uuid;
  v_shift public.shifts%rowtype;
  v_reason text;
  v_correction_id uuid;
begin
  v_user_id := auth.uid();

  if v_user_id is null then
    raise exception 'Authentication is required.';
  end if;

  if p_shift_id is null then
    raise exception 'Shift is required.';
  end if;

  v_reason := nullif(btrim(p_correction_reason), '');

  if v_reason is null then
    raise exception 'A correction reason is required.';
  end if;

  if
    p_corrected_check_in_at is null
    or p_corrected_check_out_at is null
  then
    raise exception
      'Corrected check-in and check-out are required.';
  end if;

  if p_corrected_check_out_at <= p_corrected_check_in_at then
    raise exception
      'Corrected check-out must be after corrected check-in.';
  end if;

  if
    p_corrected_check_out_at
      >= p_corrected_check_in_at + interval '24 hours'
  then
    raise exception
      'A corrected shift must be shorter than 24 hours.';
  end if;

  select *
  into v_shift
  from public.shifts
  where shift_id = p_shift_id
  for update;

  if not found then
    raise exception 'Employee shift was not found.';
  end if;

  if not public.app_is_company_role(
    v_shift.company_id,
    array['owner', 'admin']
  ) then
    raise exception
      'Only a company owner or administrator can correct an employee shift.';
  end if;

  if exists (
    select 1
    from public.employee_payment_period_shifts
    where shift_id = v_shift.shift_id
  ) then
    raise exception
      'This shift has already been used in an employee payment approval and cannot be corrected.';
  end if;

  if
    p_corrected_check_in_at is not distinct from v_shift.check_in_at
    and p_corrected_check_out_at is not distinct from v_shift.check_out_at
  then
    raise exception
      'The corrected shift times must differ from the recorded times.';
  end if;

  insert into public.employee_shift_corrections (
    shift_id,
    company_id,
    employee_user_id,
    previous_check_in_at,
    previous_check_out_at,
    corrected_check_in_at,
    corrected_check_out_at,
    correction_reason,
    corrected_by
  )
  values (
    v_shift.shift_id,
    v_shift.company_id,
    v_shift.user_id,
    v_shift.check_in_at,
    v_shift.check_out_at,
    p_corrected_check_in_at,
    p_corrected_check_out_at,
    v_reason,
    v_user_id
  )
  returning shift_correction_id
  into v_correction_id;

  update public.shifts
  set
    check_in_at = p_corrected_check_in_at,
    check_out_at = p_corrected_check_out_at
  where shift_id = v_shift.shift_id;

  return v_correction_id;
end;
$function$;

REVOKE ALL ON FUNCTION public.correct_employee_shift(uuid, timestamp WITH time zone, timestamp WITH time zone, text) FROM PUBLIC;

GRANT ALL ON FUNCTION public.correct_employee_shift(uuid, timestamp WITH time zone, timestamp WITH time zone, text) TO anon;

GRANT ALL ON FUNCTION public.correct_employee_shift(uuid, timestamp WITH time zone, timestamp WITH time zone, text) TO authenticated;

GRANT ALL ON FUNCTION public.correct_employee_shift(uuid, timestamp WITH time zone, timestamp WITH time zone, text) TO service_role;

CREATE FUNCTION public.create_child_work_order_from_parent (
  p_parent_work_order_id uuid,
  p_parent_company_id    uuid,
  p_child_company_id     uuid,
  p_relationship_id      uuid,
  p_job_type             text,
  p_description          text,
  p_priority             text,
  p_scheduled_for        timestamp with time zone,
  p_customer_name        text,
  p_customer_email       text,
  p_customer_phone       text,
  p_service_address      text,
  p_scope_items          jsonb                    DEFAULT '[]'::jsonb
)
  RETURNS TABLE (
    child_work_order_id     uuid,
    child_work_order_number text,
    link_id                 uuid
  )
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
declare
  v_user_id uuid := auth.uid();
  v_work_order_number text;
  v_child_work_order_id uuid;
  v_link_id uuid;
  v_item jsonb;
begin
  if v_user_id is null then
    raise exception 'Not authenticated';
  end if;

  if not public.is_company_role(
    p_parent_company_id,
    array['owner', 'admin', 'office_staff']
  ) then
    raise exception 'Not authorized to create child Work Orders for this parent company';
  end if;

  if not exists (
    select 1
    from public.work_orders wo
    where wo.work_order_id = p_parent_work_order_id
      and wo.company_id = p_parent_company_id
  ) then
    raise exception 'Parent Work Order does not belong to the parent company';
  end if;

  if not exists (
    select 1
    from public.company_relationships cr
    where cr.relationship_id = p_relationship_id
      and cr.company_id = p_parent_company_id
      and cr.related_company_id = p_child_company_id
      and cr.status = 'active'
      and cr.relationship_type in ('partner', 'subcontractor')
  ) then
    raise exception 'Active connected company relationship was not found';
  end if;

  if p_parent_company_id = p_child_company_id then
    raise exception 'Child company must be different from parent company';
  end if;

  v_work_order_number := public.allocate_next_work_order_number(p_child_company_id);

  if v_work_order_number is null or btrim(v_work_order_number) = '' then
    raise exception 'Could not allocate child Work Order number';
  end if;

  insert into public.work_orders (
    company_id,
    work_order_number,
    job_type,
    description,
    status,
    priority,
    scheduled_for,
    customer_name,
    customer_email,
    customer_phone,
    service_address,
    created_by
  )
  values (
    p_child_company_id,
    v_work_order_number,
    nullif(btrim(coalesce(p_job_type, '')), ''),
    nullif(btrim(coalesce(p_description, '')), ''),
    'new',
    coalesce(nullif(btrim(coalesce(p_priority, '')), ''), 'medium'),
    p_scheduled_for,
    nullif(btrim(coalesce(p_customer_name, '')), ''),
    nullif(btrim(coalesce(p_customer_email, '')), ''),
    nullif(btrim(coalesce(p_customer_phone, '')), ''),
    nullif(btrim(coalesce(p_service_address, '')), ''),
    v_user_id
  )
  returning work_order_id into v_child_work_order_id;

  -- Allow this trusted RPC to create the initial scope items.
  -- This setting is local to the current transaction.
  perform set_config('app.bypass_work_order_items_guardrails', 'on', true);

  if jsonb_typeof(p_scope_items) = 'array' then
    for v_item in select * from jsonb_array_elements(p_scope_items)
    loop
      if nullif(btrim(coalesce(v_item->>'description', '')), '') is not null then
        insert into public.work_order_items (
          company_id,
          work_order_id,
          item_type,
          description,
          catalog_item_id,
          uom,
          qty_planned,
          qty_done,
          unit_price,
          taxable,
          pending_pricing,
          pricing_status
        )
        values (
          p_child_company_id,
          v_child_work_order_id,
          'planned',
          nullif(btrim(coalesce(v_item->>'description', '')), ''),
          null,
          nullif(btrim(coalesce(v_item->>'uom', '')), ''),
          greatest(coalesce(nullif(v_item->>'qty_planned', '')::numeric, 1), 0),
          null,
          0,
          true,
          true,
          'pending_pricing'
        );
      end if;
    end loop;
  end if;

  insert into public.work_order_child_links (
    parent_work_order_id,
    child_work_order_id,
    parent_company_id,
    child_company_id,
    relationship_id,
    created_by,
    status
  )
  values (
    p_parent_work_order_id,
    v_child_work_order_id,
    p_parent_company_id,
    p_child_company_id,
    p_relationship_id,
    v_user_id,
    'active'
  )
  returning work_order_child_links.link_id into v_link_id;

  child_work_order_id := v_child_work_order_id;
  child_work_order_number := v_work_order_number;
  link_id := v_link_id;

  return next;
end;
$function$;

REVOKE ALL ON FUNCTION public.create_child_work_order_from_parent(uuid, uuid, uuid, uuid, text, text, text, timestamp WITH time zone, text, text, text, text, jsonb) FROM PUBLIC;

GRANT ALL ON FUNCTION public.create_child_work_order_from_parent(uuid, uuid, uuid, uuid, text, text, text, timestamp WITH time zone, text, text, text, text, jsonb) TO anon;

GRANT ALL ON FUNCTION public.create_child_work_order_from_parent(uuid, uuid, uuid, uuid, text, text, text, timestamp WITH time zone, text, text, text, text, jsonb) TO authenticated;

GRANT ALL ON FUNCTION public.create_child_work_order_from_parent(uuid, uuid, uuid, uuid, text, text, text, timestamp WITH time zone, text, text, text, text, jsonb) TO service_role;

CREATE FUNCTION public.create_company_for_current_user()
  RETURNS uuid
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
declare
  new_company_id uuid;
begin
  -- 1. Crear compañía
  insert into public.companies (name)
  values ('My Company')
  returning company_id into new_company_id;

  -- 2. Insertar membership como owner
  insert into public.company_members (company_id, user_id, role)
  values (new_company_id, auth.uid(), 'owner');

  return new_company_id;
end;
$function$;

GRANT ALL ON FUNCTION public.create_company_for_current_user() TO anon;

GRANT ALL ON FUNCTION public.create_company_for_current_user() TO authenticated;

GRANT ALL ON FUNCTION public.create_company_for_current_user() TO service_role;

CREATE FUNCTION public.create_company_for_current_user (
  p_company_name text DEFAULT 'My Company'::text
)
  RETURNS uuid
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
declare
  new_company_id uuid;
  existing_company_id uuid;
  v_uid uuid;
begin
  v_uid := auth.uid();

  if v_uid is null then
    raise exception 'Not authenticated: auth.uid() is null';
  end if;

  -- 1) Si ya es miembro de alguna company, devolver la primera (idempotente)
  select cm.company_id
    into existing_company_id
  from public.company_members cm
  where cm.user_id = v_uid
  order by cm.created_at asc
  limit 1;

  if existing_company_id is not null then
    return existing_company_id;
  end if;

  -- 2) Crear company
  insert into public.companies (company_name, status, created_at, created_by)
  values (p_company_name, 'active', now(), v_uid)
  returning company_id into new_company_id;

  -- 3) Crear membership owner
  insert into public.company_members (company_id, user_id, role)
  values (new_company_id, v_uid, 'owner');

  return new_company_id;
end;
$function$;

GRANT ALL ON FUNCTION public.create_company_for_current_user(text) TO anon;

GRANT ALL ON FUNCTION public.create_company_for_current_user(text) TO authenticated;

GRANT ALL ON FUNCTION public.create_company_for_current_user(text) TO service_role;

CREATE FUNCTION public.create_company_for_user (
  p_company_name text,
  p_country_code text DEFAULT 'CA'::text
)
  RETURNS uuid
  LANGUAGE plpgsql
  SECURITY DEFINER
  AS $function$
declare
  v_company_id uuid;
  v_currency text;
  v_locale text;
  v_prefix text;
  v_tax_name text;
  v_tax_rate numeric(7,4);
begin
  if auth.uid() is null then
    raise exception 'Not authenticated';
  end if;

  -- 1) Crear company
  insert into public.companies(company_name)
  values (p_company_name)
  returning company_id into v_company_id;

  -- 2) Crear profile del usuario como admin en esa company
  insert into public.profiles(user_id, company_id, role)
  values (auth.uid(), v_company_id, 'client_admin');

  -- 3) Settings por país
  if upper(p_country_code) = 'CO' then
    v_currency := 'COP';
    v_locale := 'es-CO';
    v_prefix := 'FAC';
    v_tax_name := 'IVA';
    v_tax_rate := 0.1900;
  else
    v_currency := 'CAD';
    v_locale := 'en-CA';
    v_prefix := 'INV';
    v_tax_name := 'HST';
    v_tax_rate := 0.1300;
  end if;

  insert into public.company_settings(company_id, country_code, currency_code, locale, invoice_prefix)
  values (v_company_id, upper(p_country_code), v_currency, v_locale, v_prefix);

  -- 4) Tax default
  insert into public.tax_profiles(company_id, tax_name, rate, is_default)
  values (v_company_id, v_tax_name, v_tax_rate, true);

  return v_company_id;
end $function$;

GRANT ALL ON FUNCTION public.create_company_for_user(text, text) TO anon;

GRANT ALL ON FUNCTION public.create_company_for_user(text, text) TO authenticated;

GRANT ALL ON FUNCTION public.create_company_for_user(text, text) TO service_role;

CREATE FUNCTION public.create_partner_assignment_update (
  p_partner_assignment_id uuid,
  p_update_type           text,
  p_body                  text
)
  RETURNS TABLE (
    update_id             uuid,
    partner_assignment_id uuid,
    company_id            uuid,
    partner_company_id    uuid,
    created_by            uuid,
    update_type           text,
    body                  text,
    created_at            timestamp with time zone,
    updated_at            timestamp with time zone
  )
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
declare
  v_assignment public.work_order_partner_assignments%rowtype;
  v_update_type text;
  v_body text;
begin
  v_update_type := lower(trim(coalesce(p_update_type, 'note')));
  v_body := trim(coalesce(p_body, ''));

  if v_update_type not in ('note', 'completion_note', 'issue', 'delay', 'clarification', 'material_note') then
    raise exception 'Invalid update type.';
  end if;

  if length(v_body) = 0 then
    raise exception 'Update body is required.';
  end if;

  select wopa.*
    into v_assignment
  from public.work_order_partner_assignments wopa
  where wopa.partner_assignment_id = p_partner_assignment_id;

  if not found then
    raise exception 'Partner assignment not found.';
  end if;

  if not public.app_is_company_member(v_assignment.partner_company_id) then
    raise exception 'Access denied for partner company.';
  end if;

  return query
  insert into public.work_order_partner_assignment_updates as updates (
    partner_assignment_id,
    company_id,
    partner_company_id,
    created_by,
    update_type,
    body
  )
  values (
    v_assignment.partner_assignment_id,
    v_assignment.company_id,
    v_assignment.partner_company_id,
    auth.uid(),
    v_update_type,
    v_body
  )
  returning
    updates.update_id,
    updates.partner_assignment_id,
    updates.company_id,
    updates.partner_company_id,
    updates.created_by,
    updates.update_type,
    updates.body,
    updates.created_at,
    updates.updated_at;
end;
$function$;

REVOKE ALL ON FUNCTION public.create_partner_assignment_update(uuid, text, text) FROM PUBLIC;

GRANT ALL ON FUNCTION public.create_partner_assignment_update(uuid, text, text) TO anon;

GRANT ALL ON FUNCTION public.create_partner_assignment_update(uuid, text, text) TO authenticated;

GRANT ALL ON FUNCTION public.create_partner_assignment_update(uuid, text, text) TO service_role;

CREATE FUNCTION public.create_partner_technical_service_report_photo (
  p_partner_assignment_id uuid,
  p_category              text,
  p_file_url              text,
  p_caption               text DEFAULT NULL::text
)
  RETURNS TABLE (
    photo_id                            uuid,
    partner_technical_service_report_id uuid,
    partner_assignment_id               uuid,
    company_id                          uuid,
    partner_company_id                  uuid,
    uploaded_by                         uuid,
    category                            text,
    file_url                            text,
    caption                             text,
    created_at                          timestamp with time zone
  )
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
declare
  v_assignment public.work_order_partner_assignments%rowtype;
  v_report public.partner_technical_service_reports%rowtype;
  v_inserted public.partner_technical_service_report_photos%rowtype;
begin
  if p_category not in ('before', 'during', 'after', 'issue', 'material', 'other') then
    raise exception 'Invalid photo category.';
  end if;

  if nullif(trim(p_file_url), '') is null then
    raise exception 'Photo file URL is required.';
  end if;

  select *
    into v_assignment
  from public.work_order_partner_assignments wopa
  where wopa.partner_assignment_id = p_partner_assignment_id;

  if not found then
    raise exception 'Partner assignment not found.';
  end if;

  select *
    into v_report
  from public.partner_technical_service_reports r
  where r.partner_assignment_id = p_partner_assignment_id;

  if not found then
    raise exception 'Save the technical service report before adding photos.';
  end if;

  if not (
    public.app_is_company_role(v_assignment.partner_company_id, array['owner', 'admin'])
    or v_assignment.assigned_technician_id = auth.uid()
  ) then
    raise exception 'Only the assigned technician or a partner admin can add photos.';
  end if;

  insert into public.partner_technical_service_report_photos (
    partner_technical_service_report_id,
    partner_assignment_id,
    company_id,
    partner_company_id,
    uploaded_by,
    category,
    file_url,
    caption
  )
  values (
    v_report.partner_technical_service_report_id,
    v_assignment.partner_assignment_id,
    v_assignment.company_id,
    v_assignment.partner_company_id,
    auth.uid(),
    p_category,
    trim(p_file_url),
    nullif(trim(coalesce(p_caption, '')), '')
  )
  returning *
  into v_inserted;

  return query
  select
    v_inserted.photo_id,
    v_inserted.partner_technical_service_report_id,
    v_inserted.partner_assignment_id,
    v_inserted.company_id,
    v_inserted.partner_company_id,
    v_inserted.uploaded_by,
    v_inserted.category,
    v_inserted.file_url,
    v_inserted.caption,
    v_inserted.created_at;
end;
$function$;

REVOKE ALL ON FUNCTION public.create_partner_technical_service_report_photo(uuid, text, text, text) FROM PUBLIC;

GRANT ALL ON FUNCTION public.create_partner_technical_service_report_photo(uuid, text, text, text) TO anon;

GRANT ALL ON FUNCTION public.create_partner_technical_service_report_photo(uuid, text, text, text) TO authenticated;

GRANT ALL ON FUNCTION public.create_partner_technical_service_report_photo(uuid, text, text, text) TO service_role;

CREATE FUNCTION public.current_company_id()
  RETURNS uuid
  LANGUAGE sql
  STABLE
  AS $function$
  select company_id from public.profiles where user_id = auth.uid()
$function$;

GRANT ALL ON FUNCTION public.current_company_id() TO anon;

GRANT ALL ON FUNCTION public.current_company_id() TO authenticated;

GRANT ALL ON FUNCTION public.current_company_id() TO service_role;

CREATE FUNCTION public.delete_partner_technical_service_report_photo (
  p_photo_id uuid
)
  RETURNS void
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
declare
  v_photo public.partner_technical_service_report_photos%rowtype;
begin
  select *
    into v_photo
  from public.partner_technical_service_report_photos p
  where p.photo_id = p_photo_id;

  if not found then
    raise exception 'Partner technical report photo not found.';
  end if;

  if not (
    public.app_is_company_role(v_photo.partner_company_id, array['owner', 'admin'])
    or v_photo.uploaded_by = auth.uid()
  ) then
    raise exception 'Only the uploader or a partner admin can delete this photo.';
  end if;

  delete from public.partner_technical_service_report_photos p
  where p.photo_id = p_photo_id;
end;
$function$;

REVOKE ALL ON FUNCTION public.delete_partner_technical_service_report_photo(uuid) FROM PUBLIC;

GRANT ALL ON FUNCTION public.delete_partner_technical_service_report_photo(uuid) TO anon;

GRANT ALL ON FUNCTION public.delete_partner_technical_service_report_photo(uuid) TO authenticated;

GRANT ALL ON FUNCTION public.delete_partner_technical_service_report_photo(uuid) TO service_role;

CREATE FUNCTION public.enforce_tech_status_only()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
declare
  is_tech boolean;
  old_sans jsonb;
  new_sans jsonb;
begin
  select exists (
    select 1
    from public.company_members cm
    where cm.user_id = auth.uid()
      and cm.company_id = old.company_id
      and cm.role = 'tech'
  ) into is_tech;

  if is_tech then
    if new.assigned_to is distinct from old.assigned_to then
      raise exception 'Tech cannot change assigned_to';
    end if;

    if new.company_id is distinct from old.company_id then
      raise exception 'Tech cannot change company_id';
    end if;

    old_sans := to_jsonb(old)
      - 'status'
      - 'site_report'
      - 'updated_at'
      - 'last_activity_at'
      - 'last_activity_by'
      - 'last_activity_msg';

    new_sans := to_jsonb(new)
      - 'status'
      - 'site_report'
      - 'updated_at'
      - 'last_activity_at'
      - 'last_activity_by'
      - 'last_activity_msg';

    if new_sans <> old_sans then
      raise exception 'Tech can only update status or site report';
    end if;
  end if;

  return new;
end;
$function$;

GRANT ALL ON FUNCTION public.enforce_tech_status_only() TO anon;

GRANT ALL ON FUNCTION public.enforce_tech_status_only() TO authenticated;

GRANT ALL ON FUNCTION public.enforce_tech_status_only() TO service_role;

CREATE FUNCTION public.enforce_wo_status_flow_for_tech()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  AS $function$
declare
  v_role text;
begin
  -- Solo nos importa si cambia status
  if new.status is not distinct from old.status then
    return new;
  end if;

  -- Obtener rol del usuario en esa company
  select cm.role
    into v_role
  from public.company_members cm
  where cm.company_id = old.company_id
    and cm.user_id = auth.uid()
  limit 1;

  -- Si no hay rol, bloquea (defensivo)
  if v_role is null then
    raise exception 'No role for this company';
  end if;

  -- Owner/Admin: pueden corregir cualquier cosa
  if v_role in ('owner', 'admin') then
    return new;
  end if;

  -- Tech: solo si la orden está asignada a él
  if v_role = 'tech' then
    if old.assigned_to is distinct from auth.uid() then
      raise exception 'Tech cannot change status of work orders not assigned to them';
    end if;

    -- Secuencia permitida para tech:
    -- new -> in_progress -> resolved -> closed
    if old.status = 'new' and new.status = 'in_progress' then
      return new;
    elsif old.status = 'in_progress' and new.status = 'resolved' then
      return new;
    elsif old.status = 'resolved' and new.status = 'closed' then
      return new;
    else
      raise exception 'Invalid status transition for tech: % -> %', old.status, new.status;
    end if;
  end if;

  -- Viewer u otros roles: no cambian status
  raise exception 'Role % cannot change status', v_role;
end;
$function$;

GRANT ALL ON FUNCTION public.enforce_wo_status_flow_for_tech() TO anon;

GRANT ALL ON FUNCTION public.enforce_wo_status_flow_for_tech() TO authenticated;

GRANT ALL ON FUNCTION public.enforce_wo_status_flow_for_tech() TO service_role;

CREATE FUNCTION public.f_wo_last_activity_on_update()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  AS $function$
begin
  if new.status is distinct from old.status then
    new.last_activity_at := now();
    new.last_activity_by := auth.uid();
    new.last_activity_msg := 'Status → ' || new.status;
    return new;
  end if;

  if new.assigned_to is distinct from old.assigned_to then
    new.last_activity_at := now();
    new.last_activity_by := auth.uid();
    new.last_activity_msg := case
      when new.assigned_to is null then 'Asignación removida'
      else 'Asignado/Reasignado'
    end;
    return new;
  end if;

  return new;
end;
$function$;

GRANT ALL ON FUNCTION public.f_wo_last_activity_on_update() TO anon;

GRANT ALL ON FUNCTION public.f_wo_last_activity_on_update() TO authenticated;

GRANT ALL ON FUNCTION public.f_wo_last_activity_on_update() TO service_role;

CREATE FUNCTION public.generate_document_number (
  p_company_id   uuid,
  p_sequence_key text
)
  RETURNS text
  LANGUAGE plpgsql
  AS $function$
declare
    v_seq bigint;
    v_prefix text;
begin
    v_seq := next_company_sequence(p_company_id, p_sequence_key);

    if p_sequence_key = 'work_order' then
        select coalesce(work_order_prefix, 'WO-')
        into v_prefix
        from company_settings
        where company_id = p_company_id;
    elsif p_sequence_key = 'invoice' then
        select coalesce(invoice_prefix, 'INV-')
        into v_prefix
        from company_settings
        where company_id = p_company_id;
    else
        raise exception 'Unsupported sequence_key: %', p_sequence_key;
    end if;

    return v_prefix || lpad(v_seq::text, 6, '0');
end;
$function$;

GRANT ALL ON FUNCTION public.generate_document_number(uuid, text) TO anon;

GRANT ALL ON FUNCTION public.generate_document_number(uuid, text) TO authenticated;

GRANT ALL ON FUNCTION public.generate_document_number(uuid, text) TO service_role;

CREATE FUNCTION public.generate_invoice_from_work_order (
  p_work_order_id uuid
)
  RETURNS uuid
  LANGUAGE plpgsql
  SECURITY DEFINER
  AS $function$
declare
  v_company_id uuid;
  v_prefix text;
  v_next_number integer;
  v_invoice_number text;
  v_currency text;
  v_tax_rate numeric;
  v_invoice_id uuid;
begin

  -- 1️⃣ Obtener company desde la work order
  select company_id
  into v_company_id
  from work_orders
  where work_order_id = p_work_order_id;

  if v_company_id is null then
    raise exception 'Work order not found';
  end if;

  -- 2️⃣ Bloquear company_settings (evita race condition)
  select invoice_prefix,
         next_invoice_number,
         currency_code
  into v_prefix,
       v_next_number,
       v_currency
  from company_settings
  where company_id = v_company_id
  for update;

  if v_prefix is null then
    raise exception 'Company settings not configured';
  end if;

  -- 3️⃣ Construir invoice_number
  v_invoice_number := v_prefix || v_next_number;

  -- 4️⃣ Obtener tax default
  select rate
  into v_tax_rate
  from tax_profiles
  where company_id = v_company_id
    and is_default = true
  limit 1;

  if v_tax_rate is null then
    v_tax_rate := 0;
  end if;

  -- 5️⃣ Crear invoice (sin items aún)
  insert into invoices (
    company_id,
    work_order_id,
    invoice_number,
    currency_code,
    subtotal,
    tax_total,
    total,
    balance_due,
    status
  )
  values (
    v_company_id,
    p_work_order_id,
    v_invoice_number,
    v_currency,
    0,
    0,
    0,
    0,
    'draft'
  )
  returning invoice_id into v_invoice_id;

  -- 6️⃣ Incrementar consecutivo
  update company_settings
  set next_invoice_number = next_invoice_number + 1
  where company_id = v_company_id;

  return v_invoice_id;

end;
$function$;

GRANT ALL ON FUNCTION public.generate_invoice_from_work_order(uuid) TO anon;

GRANT ALL ON FUNCTION public.generate_invoice_from_work_order(uuid) TO authenticated;

GRANT ALL ON FUNCTION public.generate_invoice_from_work_order(uuid) TO service_role;

CREATE FUNCTION public.generate_period_invoice_from_selection (
  p_company_id     uuid,
  p_customer_id    uuid,
  p_work_order_ids uuid[]
)
  RETURNS uuid
  LANGUAGE plpgsql
  AS $function$
declare
    v_invoice_id uuid;
    v_invoice_number text;
    v_customer_name text;
    v_customer_phone text;
    v_customer_email text;
    v_billing_address text;
    v_currency_code text;
    v_payment_terms_days integer;
    v_company_tax_rate numeric;
    v_default_tax_rate numeric;
    v_tax_profile_id uuid;
    v_tax_name text;
    v_tax_profile_rate numeric;
begin
    if array_length(p_work_order_ids, 1) is null then
        raise exception 'No work orders selected';
    end if;

    select
        c.name,
        c.phone,
        c.email,
        c.billing_address
    into
        v_customer_name,
        v_customer_phone,
        v_customer_email,
        v_billing_address
    from public.customers c
    where c.customer_id = p_customer_id
      and c.company_id = p_company_id;

    if v_customer_name is null then
        raise exception 'Customer not found for customer_id % and company_id %', p_customer_id, p_company_id;
    end if;

    select
        coalesce(nullif(trim(cs.currency_code), ''), nullif(trim(co.currency_code), ''), 'CAD'),
        coalesce(cs.payment_terms_days, co.payment_terms_days, 30),
        coalesce(co.tax_rate_default, 0.13)
    into
        v_currency_code,
        v_payment_terms_days,
        v_company_tax_rate
    from public.companies co
    left join public.company_settings cs
      on cs.company_id = co.company_id
    where co.company_id = p_company_id;

    select
        tp.tax_profile_id,
        tp.tax_name,
        case when tp.rate > 1 then tp.rate / 100 else tp.rate end
    into
        v_tax_profile_id,
        v_tax_name,
        v_tax_profile_rate
    from public.tax_profiles tp
    where tp.company_id = p_company_id
      and tp.is_default = true
    order by tp.created_at desc
    limit 1;

    if v_currency_code is null then
        v_currency_code := 'CAD';
    end if;

    if v_payment_terms_days is null then
        v_payment_terms_days := 30;
    end if;

    v_default_tax_rate := coalesce(v_tax_profile_rate, v_company_tax_rate, 0.13);

    if not exists (
        select 1
        from public.work_order_items woi
        where woi.work_order_id = any(p_work_order_ids)
          and coalesce(woi.pending_pricing, false) = false
          and coalesce(woi.pricing_status, '') <> 'pending_pricing'
    ) then
        raise exception 'Selected work orders do not contain invoiceable items';
    end if;

    select public.allocate_next_invoice_number(p_company_id)
    into v_invoice_number;

    if v_invoice_number is null or trim(v_invoice_number) = '' then
        raise exception 'Could not allocate invoice number';
    end if;

    insert into public.invoices (
        invoice_id,
        company_id,
        invoice_number,
        status,
        currency_code,
        invoice_date,
        due_date,
        customer_name,
        customer_phone,
        customer_email,
        billing_address,
        tax_profile_id,
        tax_name,
        tax_rate,
        subtotal,
        tax_total,
        total,
        balance_due,
        created_at,
        invoice_type
    )
    values (
        gen_random_uuid(),
        p_company_id,
        v_invoice_number,
        'draft',
        upper(v_currency_code),
        now()::date,
        (now()::date + v_payment_terms_days),
        v_customer_name,
        v_customer_phone,
        v_customer_email,
        v_billing_address,
        v_tax_profile_id,
        v_tax_name,
        v_default_tax_rate,
        0,
        0,
        0,
        0,
        now(),
        'period'
    )
    returning invoice_id into v_invoice_id;

    insert into public.invoice_work_orders (
        company_id,
        invoice_id,
        work_order_id,
        work_order_number_snapshot,
        service_address_snapshot,
        customer_name_snapshot,
        subtotal_snapshot,
        tax_snapshot,
        total_snapshot
    )
    select
        p_company_id,
        v_invoice_id,
        wo.work_order_id,
        wo.work_order_number,
        wo.service_address,
        wo.customer_name,
        coalesce(sum(
            coalesce(woi.qty_done, woi.qty_planned, woi.quantity, 0)
            * coalesce(woi.unit_price, 0)
        ), 0) as subtotal_snapshot,
        coalesce(sum(
            case
                when coalesce(woi.taxable, true)
                    then coalesce(woi.qty_done, woi.qty_planned, woi.quantity, 0)
                         * coalesce(woi.unit_price, 0)
                         * v_default_tax_rate
                else 0
            end
        ), 0) as tax_snapshot,
        coalesce(sum(
            case
                when coalesce(woi.taxable, true)
                    then (
                        coalesce(woi.qty_done, woi.qty_planned, woi.quantity, 0)
                        * coalesce(woi.unit_price, 0)
                    ) * (1 + v_default_tax_rate)
                else
                    coalesce(woi.qty_done, woi.qty_planned, woi.quantity, 0)
                    * coalesce(woi.unit_price, 0)
            end
        ), 0) as total_snapshot
    from public.work_orders wo
    left join public.work_order_items woi
        on woi.work_order_id = wo.work_order_id
       and coalesce(woi.pending_pricing, false) = false
       and coalesce(woi.pricing_status, '') <> 'pending_pricing'
    where wo.work_order_id = any(p_work_order_ids)
      and wo.company_id = p_company_id
    group by
        wo.work_order_id,
        wo.work_order_number,
        wo.service_address,
        wo.customer_name;

    insert into public.invoice_items (
        company_id,
        invoice_id,
        work_order_id,
        description,
        qty,
        uom,
        unit_price,
        tax_rate,
        synced_from_wo,
        created_at
    )
    select
        p_company_id,
        v_invoice_id,
        woi.work_order_id,
        case
            when woi.qty_planned is null then coalesce(nullif(trim(woi.description), ''), 'Item') || ' (Extra)'
            else coalesce(nullif(trim(woi.description), ''), 'Item')
        end,
        coalesce(woi.qty_done, woi.qty_planned, woi.quantity, 1),
        nullif(trim(woi.uom), ''),
        coalesce(woi.unit_price, 0),
        case
            when coalesce(woi.taxable, true) then v_default_tax_rate
            else 0
        end,
        true,
        now()
    from public.work_order_items woi
    where woi.work_order_id = any(p_work_order_ids)
      and coalesce(woi.pending_pricing, false) = false
      and coalesce(woi.pricing_status, '') <> 'pending_pricing';

    update public.work_orders wo
    set
        invoice_id = v_invoice_id,
        invoiced_at = now()
    where wo.work_order_id = any(p_work_order_ids)
      and wo.company_id = p_company_id;

    return v_invoice_id;
end;
$function$;

GRANT ALL ON FUNCTION public.generate_period_invoice_from_selection(uuid, uuid, uuid[]) TO anon;

GRANT ALL ON FUNCTION public.generate_period_invoice_from_selection(uuid, uuid, uuid[]) TO authenticated;

GRANT ALL ON FUNCTION public.generate_period_invoice_from_selection(uuid, uuid, uuid[]) TO service_role;

CREATE FUNCTION public.generate_period_invoice (
  p_company_id   uuid,
  p_customer_id  uuid,
  p_period_start date,
  p_period_end   date
)
  RETURNS uuid
  LANGUAGE plpgsql
  AS $function$
declare
    v_invoice_id uuid;
    v_invoice_number text;
    v_customer_name text;
begin
    -- traer nombre del cliente
    select c.name
    into v_customer_name
    from public.customers c
    where c.customer_id = p_customer_id
      and c.company_id = p_company_id;

    if v_customer_name is null then
        raise exception 'Customer not found for customer_id % and company_id %', p_customer_id, p_company_id;
    end if;

    -- validar que existan work orders elegibles no facturadas
    if not exists (
        select 1
        from public.work_orders wo
        where
            wo.company_id = p_company_id
            and wo.customer_id = p_customer_id
            and wo.created_at >= p_period_start
            and wo.created_at < p_period_end + interval '1 day'
            and not exists (
                select 1
                from public.invoice_work_orders iwo
                where iwo.work_order_id = wo.work_order_id
            )
    ) then
        raise exception 'No eligible work orders found for this customer in the selected period';
    end if;

    -- generar número de invoice
    v_invoice_number := 'INV-' || to_char(now(), 'YYYYMMDDHH24MISS');

    -- crear invoice
    insert into public.invoices (
        invoice_id,
        company_id,
        customer_name,
        invoice_number,
        status,
        currency_code,
        issue_date,
        due_date,
        subtotal,
        tax_total,
        total,
        balance_due,
        created_at,
        invoice_type,
        period_start,
        period_end
    )
    values (
        gen_random_uuid(),
        p_company_id,
        v_customer_name,
        v_invoice_number,
        'draft',
        'CAD',
        now()::date,
        (now()::date + 15),
        0,
        0,
        0,
        0,
        now(),
        'period',
        p_period_start,
        p_period_end
    )
    returning invoice_id into v_invoice_id;

    -- ligar work orders elegibles a la invoice
    insert into public.invoice_work_orders (
        company_id,
        invoice_id,
        work_order_id
    )
    select
        p_company_id,
        v_invoice_id,
        wo.work_order_id
    from public.work_orders wo
    where
        wo.company_id = p_company_id
        and wo.customer_id = p_customer_id
        and wo.created_at >= p_period_start
        and wo.created_at < p_period_end + interval '1 day'
        and not exists (
            select 1
            from public.invoice_work_orders iwo
            where iwo.work_order_id = wo.work_order_id
        );

    -- copiar items de las work orders elegibles a invoice_items
    insert into public.invoice_items (
        company_id,
        invoice_id,
        work_order_id,
        description,
        qty,
        unit_price,
        created_at
    )
    select
        p_company_id,
        v_invoice_id,
        woi.work_order_id,
        woi.description,
        coalesce(woi.qty_done, woi.qty_planned),
        woi.unit_price,
        now()
    from public.work_order_items woi
    join public.work_orders wo
        on wo.work_order_id = woi.work_order_id
    where
        wo.company_id = p_company_id
        and wo.customer_id = p_customer_id
        and wo.created_at >= p_period_start
        and wo.created_at < p_period_end + interval '1 day'
        and exists (
            select 1
            from public.invoice_work_orders iwo
            where iwo.invoice_id = v_invoice_id
              and iwo.work_order_id = woi.work_order_id
        );

    -- calcular totales de la invoice
    update public.invoices i
    set
        subtotal = (
            select coalesce(sum(ii.qty * ii.unit_price), 0)
            from public.invoice_items ii
            where ii.invoice_id = v_invoice_id
        ),
        tax_total = 0,
        total = (
            select coalesce(sum(ii.qty * ii.unit_price), 0)
            from public.invoice_items ii
            where ii.invoice_id = v_invoice_id
        ),
        balance_due = (
            select coalesce(sum(ii.qty * ii.unit_price), 0)
            from public.invoice_items ii
            where ii.invoice_id = v_invoice_id
        )
    where i.invoice_id = v_invoice_id;

    return v_invoice_id;
end;
$function$;

GRANT ALL ON FUNCTION public.generate_period_invoice(uuid, uuid, date, date) TO anon;

GRANT ALL ON FUNCTION public.generate_period_invoice(uuid, uuid, date, date) TO authenticated;

GRANT ALL ON FUNCTION public.generate_period_invoice(uuid, uuid, date, date) TO service_role;

CREATE FUNCTION public.get_eligible_work_orders_for_period (
  p_company_id   uuid,
  p_customer_id  uuid,
  p_period_start date,
  p_period_end   date
)
  RETURNS TABLE (
    work_order_id     uuid,
    work_order_number text,
    job_type          text,
    description       text,
    service_address   text,
    created_at        timestamp with time zone,
    subtotal          numeric
  )
  LANGUAGE sql
  AS $function$
    select
        wo.work_order_id,
        wo.work_order_number,
        wo.job_type,
        wo.description,
        wo.service_address,
        wo.created_at,
        coalesce(
            sum(
                coalesce(woi.qty_done, woi.qty_planned, woi.quantity, 0)
                * coalesce(woi.unit_price, 0)
            ),
            0
        ) as subtotal
    from public.work_orders wo
    left join public.work_order_items woi
        on woi.work_order_id = wo.work_order_id
    where
        wo.company_id = p_company_id
        and wo.customer_id = p_customer_id
        and wo.created_at >= p_period_start
        and wo.created_at < p_period_end + interval '1 day'
        and not exists (
            select 1
            from public.invoice_work_orders iwo
            where iwo.work_order_id = wo.work_order_id
        )
    group by
        wo.work_order_id,
        wo.work_order_number,
        wo.job_type,
        wo.description,
        wo.service_address,
        wo.created_at
    order by wo.created_at desc;
$function$;

GRANT ALL ON FUNCTION public.get_eligible_work_orders_for_period(uuid, uuid, date, date) TO anon;

GRANT ALL ON FUNCTION public.get_eligible_work_orders_for_period(uuid, uuid, date, date) TO authenticated;

GRANT ALL ON FUNCTION public.get_eligible_work_orders_for_period(uuid, uuid, date, date) TO service_role;

CREATE FUNCTION public.get_invoice_full (
  p_invoice_id uuid
)
  RETURNS jsonb
  LANGUAGE sql
  STABLE
  AS $function$
  select jsonb_build_object(
    'invoice', jsonb_build_object(
      'invoice_id', i.invoice_id,
      'company_id', i.company_id,
      'work_order_id', i.work_order_id,
      'work_order_number', w.work_order_number,
      'invoice_number', i.invoice_number,
      'status', i.status,
      'currency_code', i.currency_code,
      'issue_date', i.issue_date,
      'invoice_date', i.invoice_date,
      'due_date', i.due_date,
      'customer_name', i.customer_name,
      'customer_phone', i.customer_phone,
      'customer_email', i.customer_email,
      'billing_address', i.billing_address,
      'customer_billing_address', cust.billing_address,
      'tax_profile_id', i.tax_profile_id,
      'tax_name', i.tax_name,
      'tax_rate', i.tax_rate,
      'subtotal', i.subtotal,
      'tax_total', i.tax_total,
      'total', i.total,
      'balance_due', i.balance_due,
      'deposit_required', i.deposit_required,
      'notes', i.notes,
      'created_at', i.created_at,
      'updated_at', i.updated_at,
      'invoice_type', i.invoice_type
    ),
    'company', jsonb_build_object(
      'company_id', c.company_id,
      'company_name', c.company_name,
      'legal_name', c.legal_name,
      'address_line1', c.address_line_1,
      'address_line2', c.address_line_2,
      'city', c.city,
      'province', c.state_province,
      'postal_code', c.postal_code,
      'country', c.country_code,
      'country_code', c.country_code,
      'phone', c.company_phone,
      'email', c.company_email,
      'website', c.company_website,
      'tax_registration', c.tax_registration,
      'logo_url', c.logo_url,
      'invoice_footer', c.invoice_footer
    ),
    'items', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'invoice_item_id', ii.invoice_item_id,
          'work_order_id', ii.work_order_id,
          'description', ii.description,
          'qty', ii.qty,
          'uom', ii.uom,
          'unit_price', ii.unit_price,
          'tax_rate', ii.tax_rate,
          'line_subtotal', ii.line_subtotal,
          'line_tax', ii.line_tax,
          'line_total', ii.line_total,
          'created_at', ii.created_at
        )
        order by ii.created_at
      )
      from public.invoice_items ii
      where ii.invoice_id = i.invoice_id
    ), '[]'::jsonb),
    'payments', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'payment_id', ip.payment_id,
          'amount', ip.amount,
          'payment_method', ip.payment_method,
          'payment_date', ip.payment_date,
          'notes', ip.notes,
          'created_at', ip.created_at
        )
        order by ip.payment_date, ip.created_at
      )
      from public.invoice_payments ip
      where ip.invoice_id = i.invoice_id
    ), '[]'::jsonb),
    'invoice_work_orders', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'invoice_work_order_id', iwo.invoice_work_order_id,
          'work_order_id', iwo.work_order_id,
          'work_order_number_snapshot', iwo.work_order_number_snapshot,
          'live_work_order_number', wo_iwo.work_order_number,
          'service_address_snapshot', iwo.service_address_snapshot,
          'customer_name_snapshot', iwo.customer_name_snapshot,
          'subtotal_snapshot', iwo.subtotal_snapshot,
          'tax_snapshot', iwo.tax_snapshot,
          'total_snapshot', iwo.total_snapshot,
          'created_at', iwo.created_at
        )
        order by coalesce(iwo.work_order_number_snapshot, wo_iwo.work_order_number, ''), iwo.created_at
      )
      from public.invoice_work_orders iwo
      left join public.work_orders wo_iwo
        on wo_iwo.work_order_id = iwo.work_order_id
      where iwo.invoice_id = i.invoice_id
    ), '[]'::jsonb)
  )
  from public.invoices i
  left join public.companies c
    on c.company_id = i.company_id
  left join public.work_orders w
    on w.work_order_id = i.work_order_id
  left join public.customers cust
    on cust.customer_id = w.customer_id
   and cust.company_id = i.company_id
  where i.invoice_id = p_invoice_id;
$function$;

GRANT ALL ON FUNCTION public.get_invoice_full(uuid) TO anon;

GRANT ALL ON FUNCTION public.get_invoice_full(uuid) TO authenticated;

GRANT ALL ON FUNCTION public.get_invoice_full(uuid) TO service_role;

CREATE FUNCTION public.get_member_hours_summary (
  p_company_id uuid,
  p_user_id    uuid,
  p_start_date date,
  p_end_date   date
)
  RETURNS TABLE (
    total_shifts          bigint,
    closed_hours          numeric,
    running_hours         numeric,
    display_hours         numeric,
    hourly_rate           numeric,
    currency_code         text,
    estimated_pay_closed  numeric,
    estimated_pay_display numeric
  )
  LANGUAGE sql
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
  with active_rate as (
    select
      r.company_id,
      r.user_id,
      r.hourly_rate,
      r.currency_code
    from public.member_pay_rates r
    where r.company_id = p_company_id
      and r.user_id = p_user_id
      and r.effective_from <= p_end_date
      and (r.effective_to is null or r.effective_to >= p_start_date)
    order by r.effective_from desc, r.created_at desc
    limit 1
  ),
  period_shifts as (
    select
      s.shift_id,
      s.company_id,
      s.user_id,
      s.check_in_at,
      s.check_out_at,
      case
        when s.check_out_at is not null
          then extract(epoch from (s.check_out_at - s.check_in_at)) / 3600.0
        else 0
      end as closed_hours,
      case
        when s.check_out_at is null
          then extract(epoch from (now() - s.check_in_at)) / 3600.0
        else 0
      end as running_hours
    from public.shifts s
    where s.company_id = p_company_id
      and s.user_id = p_user_id
      and s.check_in_at >= p_start_date::timestamptz
      and s.check_in_at < (p_end_date::date + interval '1 day')
  )
  select
    count(*) as total_shifts,
    round(coalesce(sum(ps.closed_hours), 0)::numeric, 2) as closed_hours,
    round(coalesce(sum(ps.running_hours), 0)::numeric, 2) as running_hours,
    round(coalesce(sum(ps.closed_hours + ps.running_hours), 0)::numeric, 2) as display_hours,
    coalesce(max(ar.hourly_rate), 0)::numeric as hourly_rate,
    coalesce(max(ar.currency_code), 'CAD')::text as currency_code,
    round((coalesce(sum(ps.closed_hours), 0) * coalesce(max(ar.hourly_rate), 0))::numeric, 2) as estimated_pay_closed,
    round((coalesce(sum(ps.closed_hours + ps.running_hours), 0) * coalesce(max(ar.hourly_rate), 0))::numeric, 2) as estimated_pay_display
  from period_shifts ps
  left join active_rate ar on true;
$function$;

GRANT ALL ON FUNCTION public.get_member_hours_summary(uuid, uuid, date, date) TO anon;

GRANT ALL ON FUNCTION public.get_member_hours_summary(uuid, uuid, date, date) TO authenticated;

GRANT ALL ON FUNCTION public.get_member_hours_summary(uuid, uuid, date, date) TO service_role;

CREATE FUNCTION public.get_member_shift_details (
  p_company_id uuid,
  p_user_id    uuid,
  p_start_date date,
  p_end_date   date
)
  RETURNS TABLE (
    shift_id              uuid,
    check_in_at           timestamp with time zone,
    check_out_at          timestamp with time zone,
    closed_hours          numeric,
    running_hours         numeric,
    display_hours         numeric,
    hourly_rate           numeric,
    currency_code         text,
    estimated_pay_closed  numeric,
    estimated_pay_display numeric,
    note                  text
  )
  LANGUAGE sql
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
  with applicable_shifts as (
    select
      s.shift_id,
      s.company_id,
      s.user_id,
      s.check_in_at,
      s.check_out_at,
      s.note,
      case
        when s.check_out_at is not null
          then extract(epoch from (s.check_out_at - s.check_in_at)) / 3600.0
        else 0
      end as closed_hours,
      case
        when s.check_out_at is null
          then extract(epoch from (now() - s.check_in_at)) / 3600.0
        else 0
      end as running_hours
    from public.shifts s
    where s.company_id = p_company_id
      and s.user_id = p_user_id
      and s.check_in_at >= p_start_date::timestamptz
      and s.check_in_at < (p_end_date::date + interval '1 day')
  ),
  shifts_with_rate as (
    select
      s.*,
      (
        select r.hourly_rate
        from public.member_pay_rates r
        where r.company_id = s.company_id
          and r.user_id = s.user_id
          and r.effective_from <= s.check_in_at::date
          and (r.effective_to is null or r.effective_to >= s.check_in_at::date)
        order by r.effective_from desc, r.created_at desc
        limit 1
      ) as hourly_rate,
      (
        select r.currency_code
        from public.member_pay_rates r
        where r.company_id = s.company_id
          and r.user_id = s.user_id
          and r.effective_from <= s.check_in_at::date
          and (r.effective_to is null or r.effective_to >= s.check_in_at::date)
        order by r.effective_from desc, r.created_at desc
        limit 1
      ) as currency_code
    from applicable_shifts s
  )
  select
    swr.shift_id,
    swr.check_in_at,
    swr.check_out_at,
    round(coalesce(swr.closed_hours, 0)::numeric, 2) as closed_hours,
    round(coalesce(swr.running_hours, 0)::numeric, 2) as running_hours,
    round(coalesce(swr.closed_hours + swr.running_hours, 0)::numeric, 2) as display_hours,
    coalesce(swr.hourly_rate, 0)::numeric as hourly_rate,
    coalesce(swr.currency_code, 'CAD')::text as currency_code,
    round((coalesce(swr.closed_hours, 0) * coalesce(swr.hourly_rate, 0))::numeric, 2) as estimated_pay_closed,
    round(((coalesce(swr.closed_hours, 0) + coalesce(swr.running_hours, 0)) * coalesce(swr.hourly_rate, 0))::numeric, 2) as estimated_pay_display,
    swr.note
  from shifts_with_rate swr
  order by swr.check_in_at desc;
$function$;

GRANT ALL ON FUNCTION public.get_member_shift_details(uuid, uuid, date, date) TO anon;

GRANT ALL ON FUNCTION public.get_member_shift_details(uuid, uuid, date, date) TO authenticated;

GRANT ALL ON FUNCTION public.get_member_shift_details(uuid, uuid, date, date) TO service_role;

CREATE FUNCTION public.get_my_company_id()
  RETURNS uuid
  LANGUAGE sql
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
  select cm.company_id
  from public.company_members cm
  where cm.user_id = auth.uid()
  order by cm.created_at asc
  limit 1
$function$;

GRANT ALL ON FUNCTION public.get_my_company_id() TO anon;

GRANT ALL ON FUNCTION public.get_my_company_id() TO authenticated;

GRANT ALL ON FUNCTION public.get_my_company_id() TO service_role;

CREATE FUNCTION public.get_partner_assignment_updates (
  p_partner_assignment_id uuid
)
  RETURNS TABLE (
    update_id             uuid,
    partner_assignment_id uuid,
    company_id            uuid,
    partner_company_id    uuid,
    created_by            uuid,
    update_type           text,
    body                  text,
    created_at            timestamp with time zone,
    updated_at            timestamp with time zone
  )
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
declare
  v_assignment public.work_order_partner_assignments%rowtype;
begin
  select wopa.*
    into v_assignment
  from public.work_order_partner_assignments wopa
  where wopa.partner_assignment_id = p_partner_assignment_id;

  if not found then
    raise exception 'Partner assignment not found.';
  end if;

  if not (
    public.app_is_company_member(v_assignment.partner_company_id)
    or public.app_is_company_member(v_assignment.company_id)
  ) then
    raise exception 'Access denied for partner assignment updates.';
  end if;

  return query
  select
    updates.update_id,
    updates.partner_assignment_id,
    updates.company_id,
    updates.partner_company_id,
    updates.created_by,
    updates.update_type,
    updates.body,
    updates.created_at,
    updates.updated_at
  from public.work_order_partner_assignment_updates updates
  where updates.partner_assignment_id = p_partner_assignment_id
  order by updates.created_at asc;
end;
$function$;

REVOKE ALL ON FUNCTION public.get_partner_assignment_updates(uuid) FROM PUBLIC;

GRANT ALL ON FUNCTION public.get_partner_assignment_updates(uuid) TO anon;

GRANT ALL ON FUNCTION public.get_partner_assignment_updates(uuid) TO authenticated;

GRANT ALL ON FUNCTION public.get_partner_assignment_updates(uuid) TO service_role;

CREATE FUNCTION public.get_partner_technical_service_report_photos (
  p_partner_assignment_id uuid
)
  RETURNS TABLE (
    photo_id                            uuid,
    partner_technical_service_report_id uuid,
    partner_assignment_id               uuid,
    company_id                          uuid,
    partner_company_id                  uuid,
    uploaded_by                         uuid,
    category                            text,
    file_url                            text,
    caption                             text,
    created_at                          timestamp with time zone
  )
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
declare
  v_assignment public.work_order_partner_assignments%rowtype;
begin
  select *
    into v_assignment
  from public.work_order_partner_assignments wopa
  where wopa.partner_assignment_id = p_partner_assignment_id;

  if not found then
    raise exception 'Partner assignment not found.';
  end if;

  if not (
    public.app_is_company_member(v_assignment.company_id)
    or public.app_is_company_member(v_assignment.partner_company_id)
  ) then
    raise exception 'Access denied for partner technical report photos.';
  end if;

  return query
  select
    p.photo_id,
    p.partner_technical_service_report_id,
    p.partner_assignment_id,
    p.company_id,
    p.partner_company_id,
    p.uploaded_by,
    p.category,
    p.file_url,
    p.caption,
    p.created_at
  from public.partner_technical_service_report_photos p
  where p.partner_assignment_id = p_partner_assignment_id
  order by p.created_at asc;
end;
$function$;

REVOKE ALL ON FUNCTION public.get_partner_technical_service_report_photos(uuid) FROM PUBLIC;

GRANT ALL ON FUNCTION public.get_partner_technical_service_report_photos(uuid) TO anon;

GRANT ALL ON FUNCTION public.get_partner_technical_service_report_photos(uuid) TO authenticated;

GRANT ALL ON FUNCTION public.get_partner_technical_service_report_photos(uuid) TO service_role;

CREATE FUNCTION public.get_partner_technical_service_report (
  p_partner_assignment_id uuid
)
  RETURNS TABLE (
    partner_technical_service_report_id uuid,
    partner_assignment_id               uuid,
    company_id                          uuid,
    partner_company_id                  uuid,
    work_order_id                       uuid,
    report_number                       text,
    status                              text,
    service_type                        text,
    site_name                           text,
    city                                text,
    contact_name                        text,
    service_area                        text,
    system_serviced                     text,
    external_ticket_number              text,
    initial_operating_condition         text,
    reported_alarm_failure_or_event     text,
    work_performed                      text,
    diagnosis_cause                     text,
    corrective_actions_solution         text,
    final_operating_condition           text,
    materials_tools_spare_parts         text,
    observations_recommendations        text,
    started_at                          timestamp with time zone,
    completed_at                        timestamp with time zone,
    performed_by                        uuid,
    received_by_name                    text,
    has_pending_items                   boolean,
    pending_items_notes                 text,
    submitted_at                        timestamp with time zone,
    approved_at                         timestamp with time zone,
    rejected_at                         timestamp with time zone,
    rejection_reason                    text,
    created_by                          uuid,
    updated_by                          uuid,
    created_at                          timestamp with time zone,
    updated_at                          timestamp with time zone
  )
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
declare
  v_assignment public.work_order_partner_assignments%rowtype;
begin
  select wopa.*
    into v_assignment
  from public.work_order_partner_assignments wopa
  where wopa.partner_assignment_id = p_partner_assignment_id;

  if not found then
    raise exception 'Partner assignment not found.';
  end if;

  if not (
    public.app_is_company_member(v_assignment.company_id)
    or public.app_is_company_member(v_assignment.partner_company_id)
  ) then
    raise exception 'Access denied for partner technical service report.';
  end if;

  return query
  select
    report.partner_technical_service_report_id,
    report.partner_assignment_id,
    report.company_id,
    report.partner_company_id,
    report.work_order_id,
    report.report_number,
    report.status,
    report.service_type,
    report.site_name,
    report.city,
    report.contact_name,
    report.service_area,
    report.system_serviced,
    report.external_ticket_number,
    report.initial_operating_condition,
    report.reported_alarm_failure_or_event,
    report.work_performed,
    report.diagnosis_cause,
    report.corrective_actions_solution,
    report.final_operating_condition,
    report.materials_tools_spare_parts,
    report.observations_recommendations,
    report.started_at,
    report.completed_at,
    report.performed_by,
    report.received_by_name,
    report.has_pending_items,
    report.pending_items_notes,
    report.submitted_at,
    report.approved_at,
    report.rejected_at,
    report.rejection_reason,
    report.created_by,
    report.updated_by,
    report.created_at,
    report.updated_at
  from public.partner_technical_service_reports report
  where report.partner_assignment_id = p_partner_assignment_id;
end;
$function$;

REVOKE ALL ON FUNCTION public.get_partner_technical_service_report(uuid) FROM PUBLIC;

GRANT ALL ON FUNCTION public.get_partner_technical_service_report(uuid) TO anon;

GRANT ALL ON FUNCTION public.get_partner_technical_service_report(uuid) TO authenticated;

GRANT ALL ON FUNCTION public.get_partner_technical_service_report(uuid) TO service_role;

CREATE FUNCTION public.get_partner_visible_work_orders (
  p_partner_company_id uuid
)
  RETURNS TABLE (
    partner_assignment_id    uuid,
    work_order_id            uuid,
    work_order_number        text,
    provider_company_id      uuid,
    partner_company_id       uuid,
    job_type                 text,
    description              text,
    priority                 text,
    scheduled_for            timestamp with time zone,
    work_order_status        text,
    service_address          text,
    assignment_status        text,
    scope_summary            text,
    partner_instructions     text,
    assigned_at              timestamp with time zone,
    accepted_at              timestamp with time zone,
    started_at               timestamp with time zone,
    completed_at             timestamp with time zone,
    approved_at              timestamp with time zone,
    assigned_technician_id   uuid,
    assigned_technician_at   timestamp with time zone,
    assigned_technician_by   uuid,
    assigned_technician_name text,
    work_order_created_at    timestamp with time zone,
    assignment_created_at    timestamp with time zone,
    assignment_updated_at    timestamp with time zone
  )
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
begin
  if not public.app_is_company_member(p_partner_company_id) then
    raise exception 'Access denied for partner company.';
  end if;

  return query
  select
    wopa.partner_assignment_id,
    wo.work_order_id,
    wo.work_order_number,
    wopa.company_id as provider_company_id,
    wopa.partner_company_id,
    wo.job_type,
    wo.description,
    wo.priority,
    wo.scheduled_for,
    wo.status as work_order_status,
    wo.service_address,
    wopa.assignment_status,
    wopa.scope_summary,
    wopa.partner_instructions,
    wopa.assigned_at,
    wopa.accepted_at,
    wopa.started_at,
    wopa.completed_at,
    wopa.approved_at,
    wopa.assigned_technician_id,
    wopa.assigned_technician_at,
    wopa.assigned_technician_by,
    coalesce(
      nullif(cm.full_name, ''),
      nullif(p.full_name, ''),
      null
    ) as assigned_technician_name,
    wo.created_at as work_order_created_at,
    wopa.created_at as assignment_created_at,
    wopa.updated_at as assignment_updated_at
  from public.work_order_partner_assignments wopa
  join public.work_orders wo
    on wo.work_order_id = wopa.work_order_id
  left join public.company_members cm
    on cm.company_id = wopa.partner_company_id
   and cm.user_id = wopa.assigned_technician_id
  left join public.profiles p
    on p.user_id = wopa.assigned_technician_id
  where wopa.partner_company_id = p_partner_company_id
    and wopa.assignment_status in (
      'pending',
      'accepted',
      'in_progress',
      'completed',
      'approved'
    )
  order by
    coalesce(wo.scheduled_for, wo.created_at) desc,
    wopa.created_at desc;
end;
$function$;

REVOKE ALL ON FUNCTION public.get_partner_visible_work_orders(uuid) FROM PUBLIC;

GRANT ALL ON FUNCTION public.get_partner_visible_work_orders(uuid) TO anon;

GRANT ALL ON FUNCTION public.get_partner_visible_work_orders(uuid) TO authenticated;

GRANT ALL ON FUNCTION public.get_partner_visible_work_orders(uuid) TO service_role;

CREATE FUNCTION public.get_team_alerts_missing_pay_rates (
  p_company_id uuid
)
  RETURNS TABLE (
    user_id   uuid,
    full_name text,
    role      text
  )
  LANGUAGE sql
  STABLE
  AS $function$

select
    m.user_id,
    m.full_name,
    m.role
from company_members m
left join member_pay_rates r
    on r.company_id = m.company_id
    and r.user_id = m.user_id
    and (r.effective_to is null or r.effective_to >= now())
where m.company_id = p_company_id
  and m.role = 'tech'
  and m.full_name is not null
  and r.user_id is null
order by full_name asc;

$function$;

GRANT ALL ON FUNCTION public.get_team_alerts_missing_pay_rates(uuid) TO anon;

GRANT ALL ON FUNCTION public.get_team_alerts_missing_pay_rates(uuid) TO authenticated;

GRANT ALL ON FUNCTION public.get_team_alerts_missing_pay_rates(uuid) TO service_role;

CREATE FUNCTION public.get_team_payroll_summary (
  p_company_id uuid,
  p_start_date date,
  p_end_date   date
)
  RETURNS TABLE (
    user_id               uuid,
    full_name             text,
    role                  text,
    closed_hours          numeric,
    running_hours         numeric,
    visible_hours         numeric,
    hourly_rate           numeric,
    currency_code         text,
    estimated_pay_closed  numeric,
    estimated_pay_visible numeric
  )
  LANGUAGE sql
  STABLE
  AS $function$

select
    m.user_id,
    coalesce(m.full_name, 'Unnamed member') as full_name,
    m.role,

    coalesce(sum(
        case
            when s.check_out_at is not null
            then extract(epoch from (s.check_out_at - s.check_in_at)) / 3600
            else 0
        end
    ),0) as closed_hours,

    coalesce(sum(
        case
            when s.check_out_at is null
            then extract(epoch from (now() - s.check_in_at)) / 3600
            else 0
        end
    ),0) as running_hours,

    coalesce(sum(
        case
            when s.check_out_at is not null
            then extract(epoch from (s.check_out_at - s.check_in_at)) / 3600
            else extract(epoch from (now() - s.check_in_at)) / 3600
        end
    ),0) as visible_hours,

    r.hourly_rate,
    r.currency_code,

    coalesce(sum(
        case
            when s.check_out_at is not null
            then extract(epoch from (s.check_out_at - s.check_in_at)) / 3600
            else 0
        end
    ),0) * coalesce(r.hourly_rate,0) as estimated_pay_closed,

    coalesce(sum(
        case
            when s.check_out_at is not null
            then extract(epoch from (s.check_out_at - s.check_in_at)) / 3600
            else extract(epoch from (now() - s.check_in_at)) / 3600
        end
    ),0) * coalesce(r.hourly_rate,0) as estimated_pay_visible

from company_members m

left join shifts s
    on s.company_id = m.company_id
    and s.user_id = m.user_id
    and s.check_in_at::date between p_start_date and p_end_date

left join member_pay_rates r
    on r.company_id = m.company_id
    and r.user_id = m.user_id
    and (r.effective_to is null or r.effective_to >= now())

where m.company_id = p_company_id

group by
    m.user_id,
    m.full_name,
    m.role,
    r.hourly_rate,
    r.currency_code

having
coalesce(sum(
    case
        when s.check_out_at is not null
        then extract(epoch from (s.check_out_at - s.check_in_at)) / 3600
        else extract(epoch from (now() - s.check_in_at)) / 3600
    end
),0) > 0

order by estimated_pay_visible desc, full_name asc;

$function$;

GRANT ALL ON FUNCTION public.get_team_payroll_summary(uuid, date, date) TO anon;

GRANT ALL ON FUNCTION public.get_team_payroll_summary(uuid, date, date) TO authenticated;

GRANT ALL ON FUNCTION public.get_team_payroll_summary(uuid, date, date) TO service_role;

CREATE FUNCTION public.handle_new_user_add_to_default_company()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SECURITY DEFINER
  AS $function$
begin
  -- MVP: desactivado para evitar choque con create_company_and_owner
  return new;
end;
$function$;

CREATE TRIGGER on_auth_user_created_add_default_company
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user_add_to_default_company();

GRANT ALL ON FUNCTION public.handle_new_user_add_to_default_company() TO anon;

GRANT ALL ON FUNCTION public.handle_new_user_add_to_default_company() TO authenticated;

GRANT ALL ON FUNCTION public.handle_new_user_add_to_default_company() TO service_role;

CREATE FUNCTION public.handle_new_user_create_company_and_owner()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SECURITY DEFINER
  AS $function$
begin
  -- MVP: desactivado temporalmente para evitar que signup falle.
  -- Onboarding se manejará desde la app (bootstrap/manual) por ahora.
  return new;
end;
$function$;

CREATE TRIGGER on_auth_user_created_create_company_owner
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user_create_company_and_owner();

GRANT ALL ON FUNCTION public.handle_new_user_create_company_and_owner() TO anon;

GRANT ALL ON FUNCTION public.handle_new_user_create_company_and_owner() TO authenticated;

GRANT ALL ON FUNCTION public.handle_new_user_create_company_and_owner() TO service_role;

CREATE FUNCTION public.has_open_shift (
  p_company_id uuid
)
  RETURNS boolean
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
  select exists (
    select 1
    from public.shifts s
    where s.company_id = p_company_id
      and s.user_id = auth.uid()
      and s.check_out_at is null
  );
$function$;

GRANT ALL ON FUNCTION public.has_open_shift(uuid) TO anon;

GRANT ALL ON FUNCTION public.has_open_shift(uuid) TO authenticated;

GRANT ALL ON FUNCTION public.has_open_shift(uuid) TO service_role;

CREATE FUNCTION public.invoice_items_default_tax_rate()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  AS $function$
begin
  -- si el item no trae tax_rate, lo heredamos desde la factura
  if new.tax_rate is null then
    select tax_rate
    into new.tax_rate
    from public.invoices
    where invoice_id = new.invoice_id;
  end if;

  return new;
end;
$function$;

GRANT ALL ON FUNCTION public.invoice_items_default_tax_rate() TO anon;

GRANT ALL ON FUNCTION public.invoice_items_default_tax_rate() TO authenticated;

GRANT ALL ON FUNCTION public.invoice_items_default_tax_rate() TO service_role;

CREATE FUNCTION public.is_admin_or_owner (
  p_company_id uuid
)
  RETURNS boolean
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
  select exists (
    select 1
    from public.company_members cm
    where cm.company_id = p_company_id
      and cm.user_id = auth.uid()
      and cm.role in ('owner','admin')
  );
$function$;

GRANT ALL ON FUNCTION public.is_admin_or_owner(uuid) TO anon;

GRANT ALL ON FUNCTION public.is_admin_or_owner(uuid) TO authenticated;

GRANT ALL ON FUNCTION public.is_admin_or_owner(uuid) TO service_role;

CREATE FUNCTION public.is_company_admin (
  p_company_id uuid
)
  RETURNS boolean
  LANGUAGE sql
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
  select exists (
    select 1
    from public.company_members
    where company_id = p_company_id
      and user_id = auth.uid()
      and role in ('owner','admin')
  );
$function$;

GRANT ALL ON FUNCTION public.is_company_admin(uuid) TO anon;

GRANT ALL ON FUNCTION public.is_company_admin(uuid) TO authenticated;

GRANT ALL ON FUNCTION public.is_company_admin(uuid) TO service_role;

CREATE FUNCTION public.is_company_member (
  p_company_id uuid
)
  RETURNS boolean
  LANGUAGE sql
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
  select exists (
    select 1
    from public.company_members
    where company_id = p_company_id
      and user_id = auth.uid()
  );
$function$;

GRANT ALL ON FUNCTION public.is_company_member(uuid) TO anon;

GRANT ALL ON FUNCTION public.is_company_member(uuid) TO authenticated;

GRANT ALL ON FUNCTION public.is_company_member(uuid) TO service_role;

CREATE FUNCTION public.is_company_role (
  p_company_id uuid,
  p_roles      text[]
)
  RETURNS boolean
  LANGUAGE sql
  SECURITY DEFINER
  SET search_path TO 'public'
  SET row_security TO 'off'
  AS $function$
  select exists (
    select 1
    from public.company_members cm
    where cm.company_id = p_company_id
      and cm.user_id = auth.uid()
      and cm.role = any(p_roles)
  );
$function$;

GRANT ALL ON FUNCTION public.is_company_role(uuid, text[]) TO anon;

GRANT ALL ON FUNCTION public.is_company_role(uuid, text[]) TO authenticated;

GRANT ALL ON FUNCTION public.is_company_role(uuid, text[]) TO service_role;

CREATE FUNCTION public.is_company_role (
  p_company_id uuid,
  p_user_id    uuid,
  p_roles      text[]
)
  RETURNS boolean
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
  select exists (
    select 1
    from public.company_members cm
    where cm.company_id = p_company_id
      and cm.user_id = p_user_id
      and cm.role = any(p_roles)
  );
$function$;

REVOKE ALL ON FUNCTION public.is_company_role(uuid, uuid, text[]) FROM PUBLIC;

GRANT ALL ON FUNCTION public.is_company_role(uuid, uuid, text[]) TO anon;

GRANT ALL ON FUNCTION public.is_company_role(uuid, uuid, text[]) TO authenticated;

GRANT ALL ON FUNCTION public.is_company_role(uuid, uuid, text[]) TO service_role;

CREATE FUNCTION public.log_work_order_audit()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
begin
  if (tg_op = 'INSERT') then
    insert into public.work_order_audit (
      work_order_id, company_id, changed_by, action_type, new_data
    ) values (
      new.work_order_id, new.company_id, auth.uid(), 'created', to_jsonb(new)
    );
    return new;
  end if;

  if (tg_op = 'UPDATE') then
    insert into public.work_order_audit (
      work_order_id, company_id, changed_by, action_type, old_data, new_data
    ) values (
      new.work_order_id,
      new.company_id,
      auth.uid(),
      case when old.status is distinct from new.status then 'status_changed' else 'updated' end,
      to_jsonb(old),
      to_jsonb(new)
    );
    return new;
  end if;

  if (tg_op = 'DELETE') then
    insert into public.work_order_audit (
      work_order_id, company_id, changed_by, action_type, old_data
    ) values (
      old.work_order_id, old.company_id, auth.uid(), 'deleted', to_jsonb(old)
    );
    return old;
  end if;

  return null;
end;
$function$;

GRANT ALL ON FUNCTION public.log_work_order_audit() TO anon;

GRANT ALL ON FUNCTION public.log_work_order_audit() TO authenticated;

GRANT ALL ON FUNCTION public.log_work_order_audit() TO service_role;

CREATE FUNCTION public.next_company_sequence (
  p_company_id   uuid,
  p_sequence_key text
)
  RETURNS bigint
  LANGUAGE plpgsql
  AS $function$
declare
    v_next bigint;
begin

    update company_sequences
    set next_number = next_number + 1,
        updated_at = now()
    where company_id = p_company_id
      and sequence_key = p_sequence_key
    returning next_number - 1 into v_next;

    return v_next;

end;
$function$;

GRANT ALL ON FUNCTION public.next_company_sequence(uuid, text) TO anon;

GRANT ALL ON FUNCTION public.next_company_sequence(uuid, text) TO authenticated;

GRANT ALL ON FUNCTION public.next_company_sequence(uuid, text) TO service_role;

CREATE FUNCTION public.next_invoice_no (
  p_company_id uuid
)
  RETURNS text
  LANGUAGE plpgsql
  SECURITY DEFINER
  AS $function$
declare
  v_prefix text;
  v_next bigint;
  v_no text;
begin
  select invoice_prefix, next_invoice_number
    into v_prefix, v_next
  from public.company_settings
  where company_id = p_company_id
  for update;

  v_no := v_prefix || '-' || v_next::text;

  update public.company_settings
    set next_invoice_number = next_invoice_number + 1
  where company_id = p_company_id;

  return v_no;
end $function$;

GRANT ALL ON FUNCTION public.next_invoice_no(uuid) TO anon;

GRANT ALL ON FUNCTION public.next_invoice_no(uuid) TO authenticated;

GRANT ALL ON FUNCTION public.next_invoice_no(uuid) TO service_role;

CREATE FUNCTION public.prevent_tech_reassign_work_orders()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SECURITY DEFINER
  AS $function$
begin
  -- si el usuario es tech en esta empresa
  if exists (
    select 1
    from public.company_members cm
    where cm.user_id = auth.uid()
      and cm.company_id = old.company_id
      and cm.role = 'tech'
  ) then
    -- no puede cambiar assigned_to
    if new.assigned_to is distinct from old.assigned_to then
      raise exception 'Tech cannot change assigned_to';
    end if;

    -- (opcional) si quieres, también bloqueas cambio de company_id
    if new.company_id is distinct from old.company_id then
      raise exception 'Tech cannot change company_id';
    end if;
  end if;

  return new;
end;
$function$;

GRANT ALL ON FUNCTION public.prevent_tech_reassign_work_orders() TO anon;

GRANT ALL ON FUNCTION public.prevent_tech_reassign_work_orders() TO authenticated;

GRANT ALL ON FUNCTION public.prevent_tech_reassign_work_orders() TO service_role;

CREATE FUNCTION public.protect_employee_payment_period_shift_delete()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
declare
  v_approval_status text;
begin
  select period.approval_status
  into v_approval_status
  from public.employee_payment_periods period
  where period.payment_period_id = old.payment_period_id
    and period.company_id = old.company_id
  for update;

  if not found then
    raise exception
      'Employee payment approval batch was not found for this company.';
  end if;

  if v_approval_status <> 'draft' then
    raise exception
      'Shifts cannot be removed after the employee payment approval batch is approved.';
  end if;

  return old;
end;
$function$;

GRANT ALL ON FUNCTION public.protect_employee_payment_period_shift_delete() TO anon;

GRANT ALL ON FUNCTION public.protect_employee_payment_period_shift_delete() TO authenticated;

GRANT ALL ON FUNCTION public.protect_employee_payment_period_shift_delete() TO service_role;

CREATE FUNCTION public.protect_employee_payment_transaction()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
begin
  if tg_op = 'DELETE' then
    raise exception
      'Recorded employee payments cannot be deleted. Void the payment instead.';
  end if;

  if
    new.payment_transaction_id is distinct from old.payment_transaction_id
    or new.payment_period_id is distinct from old.payment_period_id
    or new.company_id is distinct from old.company_id
    or new.amount is distinct from old.amount
    or new.currency_code is distinct from old.currency_code
    or new.payment_date is distinct from old.payment_date
    or new.payment_method is distinct from old.payment_method
    or new.reference is distinct from old.reference
    or new.notes is distinct from old.notes
    or new.recorded_by is distinct from old.recorded_by
    or new.created_at is distinct from old.created_at
  then
    raise exception
      'Recorded employee payment details are immutable. Void the payment instead.';
  end if;

  if old.voided_at is not null then
    raise exception
      'A voided employee payment cannot be changed.';
  end if;

  return new;
end;
$function$;

GRANT ALL ON FUNCTION public.protect_employee_payment_transaction() TO anon;

GRANT ALL ON FUNCTION public.protect_employee_payment_transaction() TO authenticated;

GRANT ALL ON FUNCTION public.protect_employee_payment_transaction() TO service_role;

CREATE FUNCTION public.protect_employee_shift_correction()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
begin
  raise exception
    'Employee shift correction history is immutable.';
end;
$function$;

GRANT ALL ON FUNCTION public.protect_employee_shift_correction() TO anon;

GRANT ALL ON FUNCTION public.protect_employee_shift_correction() TO authenticated;

GRANT ALL ON FUNCTION public.protect_employee_shift_correction() TO service_role;

CREATE FUNCTION public.protect_invoice_item_pricing()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  AS $function$
begin
  -- Si no cambia precio ni tax, dejar pasar
  if (new.unit_price is not distinct from old.unit_price)
     and (new.tax_rate is not distinct from old.tax_rate) then
    return new;
  end if;

  -- Si es admin/owner de la company, permitir
  if exists (
    select 1
    from company_members m
    where m.company_id = old.company_id
      and m.user_id = auth.uid()
      and m.role in ('owner','admin')
  ) then
    return new;
  end if;

  -- Si llegó aquí, intentó cambiar pricing sin permiso
  raise exception 'No tienes permiso para modificar precio o impuesto en invoice_items';
end;
$function$;

GRANT ALL ON FUNCTION public.protect_invoice_item_pricing() TO anon;

GRANT ALL ON FUNCTION public.protect_invoice_item_pricing() TO authenticated;

GRANT ALL ON FUNCTION public.protect_invoice_item_pricing() TO service_role;

CREATE FUNCTION public.protect_paid_employee_payment_period()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
begin
  if exists (
    select 1
    from public.employee_payment_transactions
    where payment_period_id = old.payment_period_id
      and company_id = old.company_id
  )
  and (
    new.company_id is distinct from old.company_id
    or new.employee_user_id is distinct from old.employee_user_id
    or new.period_start is distinct from old.period_start
    or new.period_end is distinct from old.period_end
    or new.approved_hours is distinct from old.approved_hours
    or new.hourly_rate is distinct from old.hourly_rate
    or new.currency_code is distinct from old.currency_code
    or new.approved_amount is distinct from old.approved_amount
    or new.approval_status is distinct from old.approval_status
  ) then
    raise exception
      'An employee payment period with recorded payments cannot be changed.';
  end if;

  new.currency_code := upper(new.currency_code);

  return new;
end;
$function$;

GRANT ALL ON FUNCTION public.protect_paid_employee_payment_period() TO anon;

GRANT ALL ON FUNCTION public.protect_paid_employee_payment_period() TO authenticated;

GRANT ALL ON FUNCTION public.protect_paid_employee_payment_period() TO service_role;

CREATE FUNCTION public.recalc_invoice_lines()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  AS $function$
begin
  -- Calcular line_subtotal
  new.line_subtotal := coalesce(new.qty,0) * coalesce(new.unit_price,0);

  -- Calcular line_tax
  new.line_tax := new.line_subtotal * coalesce(new.tax_rate,0);

  -- Calcular line_total
  new.line_total := new.line_subtotal + new.line_tax;

  return new;
end;
$function$;

GRANT ALL ON FUNCTION public.recalc_invoice_lines() TO anon;

GRANT ALL ON FUNCTION public.recalc_invoice_lines() TO authenticated;

GRANT ALL ON FUNCTION public.recalc_invoice_lines() TO service_role;

CREATE FUNCTION public.recalc_invoice_totals()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  AS $function$
begin
  update public.invoices i
  set
    subtotal = coalesce((
      select sum(line_subtotal)
      from public.invoice_items
      where invoice_id = coalesce(new.invoice_id, old.invoice_id)
    ), 0),
    tax_total = coalesce((
      select sum(line_tax)
      from public.invoice_items
      where invoice_id = coalesce(new.invoice_id, old.invoice_id)
    ), 0),
    total = coalesce((
      select sum(line_total)
      from public.invoice_items
      where invoice_id = coalesce(new.invoice_id, old.invoice_id)
    ), 0),
    balance_due = coalesce((
      select sum(line_total)
      from public.invoice_items
      where invoice_id = coalesce(new.invoice_id, old.invoice_id)
    ), 0)
  where i.invoice_id = coalesce(new.invoice_id, old.invoice_id);

  return null;
end;
$function$;

GRANT ALL ON FUNCTION public.recalc_invoice_totals() TO anon;

GRANT ALL ON FUNCTION public.recalc_invoice_totals() TO authenticated;

GRANT ALL ON FUNCTION public.recalc_invoice_totals() TO service_role;

CREATE FUNCTION public.recalc_invoice_totals (
  p_invoice_id uuid
)
  RETURNS void
  LANGUAGE plpgsql
  AS $function$
begin
  update public.invoices i
  set
    subtotal = coalesce((
      select sum(line_subtotal)
      from public.invoice_items
      where invoice_id = p_invoice_id
    ),0),
    tax_total = coalesce((
      select sum(line_tax)
      from public.invoice_items
      where invoice_id = p_invoice_id
    ),0),
    total = coalesce((
      select sum(line_total)
      from public.invoice_items
      where invoice_id = p_invoice_id
    ),0),
    balance_due = coalesce((
      select sum(line_total)
      from public.invoice_items
      where invoice_id = p_invoice_id
    ),0)
  where i.invoice_id = p_invoice_id;
end;
$function$;

GRANT ALL ON FUNCTION public.recalc_invoice_totals(uuid) TO anon;

GRANT ALL ON FUNCTION public.recalc_invoice_totals(uuid) TO authenticated;

GRANT ALL ON FUNCTION public.recalc_invoice_totals(uuid) TO service_role;

CREATE FUNCTION public.recalculate_invoice_balance_from_payments()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  AS $function$
declare
  v_invoice_id uuid;
begin
  v_invoice_id := coalesce(new.invoice_id, old.invoice_id);

  update public.invoices i
  set balance_due = greatest(
    0,
    coalesce(i.total, 0)
    - coalesce(i.deposit_required, 0)
    - coalesce((
        select sum(p.amount)
        from public.invoice_payments p
        where p.invoice_id = v_invoice_id
      ), 0)
  )
  where i.invoice_id = v_invoice_id;

  return coalesce(new, old);
end;
$function$;

GRANT ALL ON FUNCTION public.recalculate_invoice_balance_from_payments() TO anon;

GRANT ALL ON FUNCTION public.recalculate_invoice_balance_from_payments() TO authenticated;

GRANT ALL ON FUNCTION public.recalculate_invoice_balance_from_payments() TO service_role;

CREATE FUNCTION public.recalculate_invoice_payment_state (
  p_invoice_id uuid
)
  RETURNS void
  LANGUAGE plpgsql
  AS $function$
declare
  v_total numeric := 0;
  v_paid numeric := 0;
  v_new_balance numeric := 0;
begin
  v_total := coalesce(
    (select total from invoices where invoice_id = p_invoice_id),
    0
  );

  v_paid := coalesce(
    (select sum(amount) from invoice_payments where invoice_id = p_invoice_id),
    0
  );

  v_new_balance := greatest(v_total - v_paid, 0);

  update invoices
  set
    balance_due = v_new_balance,
    status = case
      when v_paid = 0 then status
      when v_new_balance = 0 then 'paid'
      else 'partial'
    end
  where invoice_id = p_invoice_id;
end;
$function$;

GRANT ALL ON FUNCTION public.recalculate_invoice_payment_state(uuid) TO anon;

GRANT ALL ON FUNCTION public.recalculate_invoice_payment_state(uuid) TO authenticated;

GRANT ALL ON FUNCTION public.recalculate_invoice_payment_state(uuid) TO service_role;

CREATE FUNCTION public.respond_to_work_order_partner_assignment (
  p_partner_assignment_id uuid,
  p_response              text
)
  RETURNS TABLE (
    partner_assignment_id uuid,
    assignment_status     text,
    accepted_at           timestamp with time zone,
    cancelled_at          timestamp with time zone,
    updated_at            timestamp with time zone
  )
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
declare
  v_response text;
begin
  v_response := lower(trim(coalesce(p_response, '')));

  if v_response not in ('accepted', 'cancelled') then
    raise exception 'Invalid partner assignment response. Use accepted or cancelled.';
  end if;

  return query
  update public.work_order_partner_assignments wopa
     set assignment_status = v_response,
         accepted_at = case
           when v_response = 'accepted' then coalesce(wopa.accepted_at, now())
           else wopa.accepted_at
         end,
         cancelled_at = case
           when v_response = 'cancelled' then coalesce(wopa.cancelled_at, now())
           else wopa.cancelled_at
         end,
         updated_at = now()
   where wopa.partner_assignment_id = p_partner_assignment_id
     and wopa.assignment_status = 'pending'
     and public.app_is_company_member(wopa.partner_company_id)
   returning
     wopa.partner_assignment_id,
     wopa.assignment_status,
     wopa.accepted_at,
     wopa.cancelled_at,
     wopa.updated_at;

  if not found then
    raise exception 'Partner assignment not found, not pending, or not accessible for this user.';
  end if;
end;
$function$;

REVOKE ALL ON FUNCTION public.respond_to_work_order_partner_assignment(uuid, text) FROM PUBLIC;

GRANT ALL ON FUNCTION public.respond_to_work_order_partner_assignment(uuid, text) TO anon;

GRANT ALL ON FUNCTION public.respond_to_work_order_partner_assignment(uuid, text) TO authenticated;

GRANT ALL ON FUNCTION public.respond_to_work_order_partner_assignment(uuid, text) TO service_role;

CREATE FUNCTION public.set_comment_company_id()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  AS $function$
begin
  if new.company_id is null then
    select wo.company_id into new.company_id
    from public.work_orders wo
    where wo.work_order_id = new.work_order_id;
  end if;

  return new;
end;
$function$;

GRANT ALL ON FUNCTION public.set_comment_company_id() TO anon;

GRANT ALL ON FUNCTION public.set_comment_company_id() TO authenticated;

GRANT ALL ON FUNCTION public.set_comment_company_id() TO service_role;

CREATE FUNCTION public.set_updated_at()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  AS $function$
begin
  new.updated_at = now();
  return new;
end $function$;

GRANT ALL ON FUNCTION public.set_updated_at() TO anon;

GRANT ALL ON FUNCTION public.set_updated_at() TO authenticated;

GRANT ALL ON FUNCTION public.set_updated_at() TO service_role;

CREATE FUNCTION public.sync_employee_payment_period_totals()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
declare
  v_payment_period_id uuid;
  v_company_id uuid;
begin
  v_payment_period_id :=
    coalesce(new.payment_period_id, old.payment_period_id);

  v_company_id :=
    coalesce(new.company_id, old.company_id);

  update public.employee_payment_periods period
  set
    approved_hours = totals.approved_hours,
    approved_amount = totals.approved_amount
  from (
    select
      coalesce(sum(item.approved_hours), 0)::numeric(10, 2)
        as approved_hours,
      coalesce(sum(item.approved_amount), 0)::numeric(12, 2)
        as approved_amount
    from public.employee_payment_period_shifts item
    where item.payment_period_id = v_payment_period_id
      and item.company_id = v_company_id
  ) totals
  where period.payment_period_id = v_payment_period_id
    and period.company_id = v_company_id;

  return coalesce(new, old);
end;
$function$;

GRANT ALL ON FUNCTION public.sync_employee_payment_period_totals() TO anon;

GRANT ALL ON FUNCTION public.sync_employee_payment_period_totals() TO authenticated;

GRANT ALL ON FUNCTION public.sync_employee_payment_period_totals() TO service_role;

CREATE FUNCTION public.tgr_invoice_items_after()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  AS $function$
begin
  perform public.recalc_invoice_totals(coalesce(new.invoice_id, old.invoice_id));
  return null;
end $function$;

GRANT ALL ON FUNCTION public.tgr_invoice_items_after() TO anon;

GRANT ALL ON FUNCTION public.tgr_invoice_items_after() TO authenticated;

GRANT ALL ON FUNCTION public.tgr_invoice_items_after() TO service_role;

CREATE FUNCTION public.tgr_invoice_items_calc()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  AS $function$
begin
  -- cálculos por línea
  new.line_subtotal := round((new.qty * new.unit_price)::numeric, 2);
  new.line_tax := round((new.line_subtotal * coalesce(new.tax_rate,0))::numeric, 2);
  new.line_total := round((new.line_subtotal + new.line_tax)::numeric, 2);
  return new;
end $function$;

GRANT ALL ON FUNCTION public.tgr_invoice_items_calc() TO anon;

GRANT ALL ON FUNCTION public.tgr_invoice_items_calc() TO authenticated;

GRANT ALL ON FUNCTION public.tgr_invoice_items_calc() TO service_role;

CREATE FUNCTION public.tgr_payments_after()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  AS $function$
begin
  perform public.recalc_invoice_totals(coalesce(new.invoice_id, old.invoice_id));
  return null;
end $function$;

GRANT ALL ON FUNCTION public.tgr_payments_after() TO anon;

GRANT ALL ON FUNCTION public.tgr_payments_after() TO authenticated;

GRANT ALL ON FUNCTION public.tgr_payments_after() TO service_role;

CREATE FUNCTION public.trg_block_items_if_invoiced()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  AS $function$
declare
    v_invoice_id uuid;
    v_invoice_status text;
begin
    -- Obtener invoice_id desde work_orders
    select invoice_id
    into v_invoice_id
    from public.work_orders
    where work_order_id = coalesce(new.work_order_id, old.work_order_id);

    -- Si no hay invoice, permitir
    if v_invoice_id is null then
        return new;
    end if;

    -- Obtener estado de la invoice
    select status
    into v_invoice_status
    from public.invoices
    where invoice_id = v_invoice_id;

    -- Si está en draft, permitir
    if v_invoice_status = 'draft' then
        return new;
    end if;

    -- Si NO está en draft, bloquear
    raise exception 'This work order is already invoiced and items are read-only.';
end;
$function$;

GRANT ALL ON FUNCTION public.trg_block_items_if_invoiced() TO anon;

GRANT ALL ON FUNCTION public.trg_block_items_if_invoiced() TO authenticated;

GRANT ALL ON FUNCTION public.trg_block_items_if_invoiced() TO service_role;

CREATE FUNCTION public.trg_block_wo_reassign_non_admin()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  AS $function$
begin
  -- 1) Nadie debe poder cambiar company_id
  if new.company_id is distinct from old.company_id then
    raise exception 'company_id cannot be changed';
  end if;

  -- 2) Si cambia assigned_to, solo owner/admin puede hacerlo
  if new.assigned_to is distinct from old.assigned_to then
    if not exists (
      select 1
      from public.company_members cm
      where cm.user_id = auth.uid()
        and cm.company_id = old.company_id
        and cm.role in ('owner','admin')
    ) then
      raise exception 'Only owner/admin can change assigned_to';
    end if;
  end if;

  return new;
end;
$function$;

GRANT ALL ON FUNCTION public.trg_block_wo_reassign_non_admin() TO anon;

GRANT ALL ON FUNCTION public.trg_block_wo_reassign_non_admin() TO authenticated;

GRANT ALL ON FUNCTION public.trg_block_wo_reassign_non_admin() TO service_role;

CREATE FUNCTION public.trg_recalculate_invoice_payment_state()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  AS $function$
begin
  if tg_op = 'DELETE' then
    perform recalculate_invoice_payment_state(old.invoice_id);
    return old;
  else
    perform recalculate_invoice_payment_state(new.invoice_id);
    return new;
  end if;
end;
$function$;

GRANT ALL ON FUNCTION public.trg_recalculate_invoice_payment_state() TO anon;

GRANT ALL ON FUNCTION public.trg_recalculate_invoice_payment_state() TO authenticated;

GRANT ALL ON FUNCTION public.trg_recalculate_invoice_payment_state() TO service_role;

CREATE FUNCTION public.trg_set_invoice_number()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
begin
  if new.invoice_number is null then
    new.invoice_number := generate_document_number(new.company_id, 'invoice');
  end if;

  return new;
end;
$function$;

GRANT ALL ON FUNCTION public.trg_set_invoice_number() TO anon;

GRANT ALL ON FUNCTION public.trg_set_invoice_number() TO authenticated;

GRANT ALL ON FUNCTION public.trg_set_invoice_number() TO service_role;

CREATE FUNCTION public.trg_set_work_order_number()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
begin
  if new.work_order_number is null then
    new.work_order_number := generate_document_number(new.company_id, 'work_order');
  end if;

  return new;
end;
$function$;

GRANT ALL ON FUNCTION public.trg_set_work_order_number() TO anon;

GRANT ALL ON FUNCTION public.trg_set_work_order_number() TO authenticated;

GRANT ALL ON FUNCTION public.trg_set_work_order_number() TO service_role;

CREATE FUNCTION public.trg_update_invoice_totals()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  AS $function$
begin
  perform public.recalc_invoice_totals(
    coalesce(new.invoice_id, old.invoice_id)
  );
  return null;
end;
$function$;

GRANT ALL ON FUNCTION public.trg_update_invoice_totals() TO anon;

GRANT ALL ON FUNCTION public.trg_update_invoice_totals() TO authenticated;

GRANT ALL ON FUNCTION public.trg_update_invoice_totals() TO service_role;

CREATE FUNCTION public.trg_woc_set_company_id()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SECURITY DEFINER
  AS $function$
begin
  -- Tomar company_id desde la work_order
  select wo.company_id into new.company_id
  from public.work_orders wo
  where wo.work_order_id = new.work_order_id;

  if new.company_id is null then
    raise exception 'Work order no existe';
  end if;

  return new;
end;
$function$;

GRANT ALL ON FUNCTION public.trg_woc_set_company_id() TO anon;

GRANT ALL ON FUNCTION public.trg_woc_set_company_id() TO authenticated;

GRANT ALL ON FUNCTION public.trg_woc_set_company_id() TO service_role;

CREATE FUNCTION public.trg_work_order_items_guardrails()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
declare
  v_company_id uuid;
  v_work_order_id uuid;
  v_role text;
  v_is_admin boolean := false;
  v_has_shift boolean := false;
begin
  -- Controlled bypass used only by trusted server-side RPC operations.
  if current_setting('app.bypass_work_order_items_guardrails', true) = 'on' then
    if tg_op = 'DELETE' then
      return old;
    end if;

    return new;
  end if;

  if tg_op = 'INSERT' then
    v_company_id := new.company_id;
    v_work_order_id := new.work_order_id;
  else
    v_company_id := old.company_id;
    v_work_order_id := old.work_order_id;
  end if;

  if auth.uid() is null then
    raise exception 'Not authenticated';
  end if;

  select cm.role
    into v_role
  from public.company_members cm
  where cm.company_id = v_company_id
    and cm.user_id = auth.uid()
  limit 1;

  if v_role is null then
    raise exception 'Forbidden: not a member of this company';
  end if;

  v_is_admin := v_role in ('owner', 'admin');

  if not v_is_admin then
    if v_role <> 'tech' then
      raise exception 'Forbidden: this role cannot modify work order items';
    end if;

    select exists (
      select 1
      from public.shifts s
      where s.company_id = v_company_id
        and s.user_id = auth.uid()
        and s.check_out_at is null
    )
    into v_has_shift;

    if not v_has_shift then
      raise exception 'Shift closed: you cannot modify work order items';
    end if;

    if not exists (
      select 1
      from public.work_orders wo
      where wo.work_order_id = v_work_order_id
        and wo.company_id = v_company_id
        and wo.assigned_to = auth.uid()
    ) then
      raise exception 'Forbidden: technician can only modify items on assigned work orders';
    end if;
  end if;

  if tg_op = 'DELETE' then
    if not v_is_admin then
      raise exception 'Forbidden: technician cannot delete work order items';
    end if;

    return old;
  end if;

  if tg_op = 'INSERT' then
    if not exists (
      select 1
      from public.work_orders wo
      where wo.work_order_id = new.work_order_id
        and wo.company_id = new.company_id
    ) then
      raise exception 'Work order item company does not match its Work Order';
    end if;

    if not v_is_admin then
      new.item_type := 'extra';
      new.qty_planned := null;
      new.unit_price := 0;
      new.taxable := true;
      new.catalog_item_id := null;
      new.pricing_status := 'pending_pricing';
      new.pending_pricing := true;
    else
      new.item_type := coalesce(new.item_type, 'service');
      new.pricing_status := coalesce(new.pricing_status, 'priced');
      new.pending_pricing :=
        coalesce(new.pricing_status, 'priced') = 'pending_pricing';
      new.qty_planned := coalesce(new.qty_planned, new.quantity);
    end if;

    return new;
  end if;

  if tg_op = 'UPDATE' then
    if new.company_id is distinct from old.company_id then
      raise exception 'Forbidden: company_id cannot be changed';
    end if;

    if new.work_order_id is distinct from old.work_order_id then
      raise exception 'Forbidden: work_order_id cannot be changed';
    end if;

    if new.item_id is distinct from old.item_id then
      raise exception 'Forbidden: item_id cannot be changed';
    end if;

    if new.created_at is distinct from old.created_at then
      raise exception 'Forbidden: created_at cannot be changed';
    end if;

    if not v_is_admin then
      if new.item_type is distinct from old.item_type
        or new.quantity is distinct from old.quantity
        or new.unit_price is distinct from old.unit_price
        or new.line_total is distinct from old.line_total
        or new.taxable is distinct from old.taxable
        or new.uom is distinct from old.uom
        or new.qty_planned is distinct from old.qty_planned
        or new.pricing_status is distinct from old.pricing_status
        or new.catalog_item_id is distinct from old.catalog_item_id
        or new.pending_pricing is distinct from old.pending_pricing
      then
        raise exception 'TECH can only update qty_done and tech_note';
      end if;

      if new.description is distinct from old.description
         and coalesce(old.item_type, '') <> 'extra'
      then
        raise exception 'TECH can only edit description on extra items';
      end if;

      return new;
    end if;

    if coalesce(old.pricing_status, '') = 'pending_pricing'
       and coalesce(new.unit_price, 0) > 0 then
      new.pricing_status := 'priced';
      new.pending_pricing := false;
    end if;

    new.qty_planned := coalesce(new.qty_planned, new.quantity);

    return new;
  end if;

  return new;
end;
$function$;

GRANT ALL ON FUNCTION public.trg_work_order_items_guardrails() TO anon;

GRANT ALL ON FUNCTION public.trg_work_order_items_guardrails() TO authenticated;

GRANT ALL ON FUNCTION public.trg_work_order_items_guardrails() TO service_role;

CREATE FUNCTION public.trg_work_order_photos_guardrails()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
declare
  v_company_id uuid;
  v_work_order_id uuid;
  v_uploaded_by uuid;
  v_is_admin boolean;
begin
  if tg_op = 'DELETE' then
    v_company_id := old.company_id;
    v_work_order_id := old.work_order_id;
    v_uploaded_by := old.uploaded_by;
  else
    v_company_id := new.company_id;
    v_work_order_id := new.work_order_id;
    v_uploaded_by := new.uploaded_by;
  end if;

  v_is_admin := public.app_is_company_role(
    v_company_id,
    array['owner', 'admin', 'office_staff']
  );

  if v_is_admin then
    if not exists (
      select 1
      from public.work_orders work_order
      where work_order.work_order_id = v_work_order_id
        and work_order.company_id = v_company_id
    ) then
      raise exception
        'The Work Order does not belong to the selected company.';
    end if;

    if tg_op = 'DELETE' then
      return old;
    end if;

    return new;
  end if;

  if v_uploaded_by is distinct from auth.uid() then
    raise exception
      'Technicians may manage only their own Work Order photos.';
  end if;

  if not public.app_can_manage_work_order_photos(
    v_company_id,
    v_work_order_id
  ) then
    raise exception
      'An assigned Work Order and active shift are required to manage photos.';
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;

  return new;
end;
$function$;

GRANT ALL ON FUNCTION public.trg_work_order_photos_guardrails() TO anon;

GRANT ALL ON FUNCTION public.trg_work_order_photos_guardrails() TO authenticated;

GRANT ALL ON FUNCTION public.trg_work_order_photos_guardrails() TO service_role;

CREATE FUNCTION public.trg_work_orders_block_sensitive_changes()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SECURITY DEFINER
  AS $function$
declare
  v_role text;
  v_user uuid;
begin
  -- Obtener user_id desde JWT correctamente
  v_user := current_setting('request.jwt.claim.sub', true)::uuid;

  -- Detectar rol real
  select cm.role into v_role
  from public.company_members cm
  where cm.user_id = v_user
    and cm.company_id = old.company_id
  limit 1;

  -- Bloquear cambio de company_id siempre
  if new.company_id is distinct from old.company_id then
    raise exception 'No se permite cambiar company_id';
  end if;

  -- Si es tech: NO puede cambiar assigned_to
  if v_role = 'tech' then
    if new.assigned_to is distinct from old.assigned_to then
      raise exception 'Tech no puede cambiar assigned_to';
    end if;
  end if;

  return new;
end;
$function$;

GRANT ALL ON FUNCTION public.trg_work_orders_block_sensitive_changes() TO anon;

GRANT ALL ON FUNCTION public.trg_work_orders_block_sensitive_changes() TO authenticated;

GRANT ALL ON FUNCTION public.trg_work_orders_block_sensitive_changes() TO service_role;

CREATE FUNCTION public.trg_work_orders_lock_columns()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
declare
  v_role text;
begin
  -- Permitir backfill administrativo desde SQL Editor
  -- solo si cambia work_order_number y opcionalmente updated_at
  if auth.uid() is null then
    if new.work_order_number is distinct from old.work_order_number
       and new.company_id is not distinct from old.company_id
       and new.created_by is not distinct from old.created_by
       and new.assigned_to is not distinct from old.assigned_to
       and new.created_at is not distinct from old.created_at
       and new.job_type is not distinct from old.job_type
       and new.priority is not distinct from old.priority
       and new.customer_name is not distinct from old.customer_name
       and new.customer_phone is not distinct from old.customer_phone
       and new.customer_email is not distinct from old.customer_email
       and new.service_address is not distinct from old.service_address
       and new.description is not distinct from old.description
       and new.scheduled_for is not distinct from old.scheduled_for
       and new.status is not distinct from old.status
    then
      return new;
    end if;

    raise exception 'Not authenticated';
  end if;

  select cm.role
    into v_role
  from public.company_members cm
  where cm.user_id = auth.uid()
    and cm.company_id = old.company_id
  limit 1;

  if v_role is null then
    raise exception 'Forbidden: not a member of this company';
  end if;

  if v_role in ('owner','admin') then
    return new;
  end if;

  if v_role = 'viewer' then
    raise exception 'Forbidden: viewer cannot update work orders';
  end if;

  if new.company_id is distinct from old.company_id then
    raise exception 'Forbidden: cannot change company_id';
  end if;

  if new.created_by is distinct from old.created_by then
    raise exception 'Forbidden: cannot change created_by';
  end if;

  if new.assigned_to is distinct from old.assigned_to then
    raise exception 'Forbidden: cannot change assigned_to';
  end if;

  if new.created_at is distinct from old.created_at then
    raise exception 'Forbidden: cannot change created_at';
  end if;

  if (new.job_type is distinct from old.job_type)
     or (new.priority is distinct from old.priority)
     or (new.customer_name is distinct from old.customer_name)
     or (new.customer_phone is distinct from old.customer_phone)
     or (new.customer_email is distinct from old.customer_email)
     or (new.service_address is distinct from old.service_address)
     or (new.description is distinct from old.description)
     or (new.scheduled_for is distinct from old.scheduled_for)
     or (new.work_order_number is distinct from old.work_order_number)
  then
    raise exception 'Forbidden: tech can only change status';
  end if;

  return new;
end;
$function$;

GRANT ALL ON FUNCTION public.trg_work_orders_lock_columns() TO anon;

GRANT ALL ON FUNCTION public.trg_work_orders_lock_columns() TO authenticated;

GRANT ALL ON FUNCTION public.trg_work_orders_lock_columns() TO service_role;

CREATE FUNCTION public.trg_work_orders_status_flow()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
declare
  v_role text;
begin
  if auth.uid() is null then
    raise exception 'Not authenticated';
  end if;

  -- rol del usuario en esa company
  select cm.role
    into v_role
  from public.company_members cm
  where cm.user_id = auth.uid()
    and cm.company_id = old.company_id
  limit 1;

  if v_role is null then
    raise exception 'Forbidden: not a member of this company';
  end if;

  -- Owner/Admin: pueden mover status libremente
  if v_role in ('owner','admin') then
    return new;
  end if;

  -- Tech: sólo si la WO está asignada a él
  if v_role = 'tech' then
    if old.assigned_to is distinct from auth.uid() then
      raise exception 'Forbidden: tech can only change status on assigned work orders';
    end if;

    -- Si no cambió status, ok
    if new.status is not distinct from old.status then
      return new;
    end if;

    -- Sólo permitir avance
    if (old.status = 'new' and new.status = 'in_progress')
       or (old.status = 'in_progress' and new.status = 'resolved')
       or (old.status = 'resolved' and new.status = 'closed')
    then
      return new;
    end if;

    raise exception 'Invalid status transition for tech: % -> %', old.status, new.status;
  end if;

  -- Viewer u otros roles: no pueden
  raise exception 'Forbidden: role cannot change status';
end;
$function$;

GRANT ALL ON FUNCTION public.trg_work_orders_status_flow() TO anon;

GRANT ALL ON FUNCTION public.trg_work_orders_status_flow() TO authenticated;

GRANT ALL ON FUNCTION public.trg_work_orders_status_flow() TO service_role;

CREATE FUNCTION public.update_invoice_status_after_payment()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  AS $function$
declare
    v_invoice_id uuid;
    v_balance numeric;
    v_total numeric;
    v_payment_count integer;
begin
    v_invoice_id := coalesce(new.invoice_id, old.invoice_id);

    select
        coalesce(balance_due, 0),
        coalesce(total, 0)
    into
        v_balance,
        v_total
    from public.invoices
    where invoice_id = v_invoice_id;

    select count(*)
    into v_payment_count
    from public.invoice_payments
    where invoice_id = v_invoice_id;

    update public.invoices
    set status =
        case
            when v_balance <= 0 then 'paid'
            when v_payment_count > 0 and v_balance < v_total then 'partial'
            else 'sent'
        end
    where invoice_id = v_invoice_id;

    return coalesce(new, old);
end;
$function$;

GRANT ALL ON FUNCTION public.update_invoice_status_after_payment() TO anon;

GRANT ALL ON FUNCTION public.update_invoice_status_after_payment() TO authenticated;

GRANT ALL ON FUNCTION public.update_invoice_status_after_payment() TO service_role;

CREATE FUNCTION public.upsert_partner_technical_service_report (
  p_partner_assignment_id           uuid,
  p_service_type                    text    DEFAULT NULL::text,
  p_site_name                       text    DEFAULT NULL::text,
  p_city                            text    DEFAULT NULL::text,
  p_contact_name                    text    DEFAULT NULL::text,
  p_service_area                    text    DEFAULT NULL::text,
  p_system_serviced                 text    DEFAULT NULL::text,
  p_external_ticket_number          text    DEFAULT NULL::text,
  p_initial_operating_condition     text    DEFAULT NULL::text,
  p_reported_alarm_failure_or_event text    DEFAULT NULL::text,
  p_work_performed                  text    DEFAULT NULL::text,
  p_diagnosis_cause                 text    DEFAULT NULL::text,
  p_corrective_actions_solution     text    DEFAULT NULL::text,
  p_final_operating_condition       text    DEFAULT NULL::text,
  p_materials_tools_spare_parts     text    DEFAULT NULL::text,
  p_observations_recommendations    text    DEFAULT NULL::text,
  p_received_by_name                text    DEFAULT NULL::text,
  p_has_pending_items               boolean DEFAULT false,
  p_pending_items_notes             text    DEFAULT NULL::text
)
  RETURNS TABLE (
    partner_technical_service_report_id uuid,
    partner_assignment_id               uuid,
    company_id                          uuid,
    partner_company_id                  uuid,
    work_order_id                       uuid,
    report_number                       text,
    status                              text,
    service_type                        text,
    site_name                           text,
    city                                text,
    contact_name                        text,
    service_area                        text,
    system_serviced                     text,
    external_ticket_number              text,
    initial_operating_condition         text,
    reported_alarm_failure_or_event     text,
    work_performed                      text,
    diagnosis_cause                     text,
    corrective_actions_solution         text,
    final_operating_condition           text,
    materials_tools_spare_parts         text,
    observations_recommendations        text,
    started_at                          timestamp with time zone,
    completed_at                        timestamp with time zone,
    performed_by                        uuid,
    received_by_name                    text,
    has_pending_items                   boolean,
    pending_items_notes                 text,
    submitted_at                        timestamp with time zone,
    approved_at                         timestamp with time zone,
    rejected_at                         timestamp with time zone,
    rejection_reason                    text,
    created_by                          uuid,
    updated_by                          uuid,
    created_at                          timestamp with time zone,
    updated_at                          timestamp with time zone
  )
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
declare
  v_assignment public.work_order_partner_assignments%rowtype;
  v_service_type text;
  v_can_edit boolean;
begin
  v_service_type := nullif(trim(coalesce(p_service_type, '')), '');

  if v_service_type is not null
    and v_service_type not in (
      'preventive_maintenance',
      'corrective_maintenance',
      'technical_assistance',
      'emergency_attention'
    )
  then
    raise exception 'Invalid service type.';
  end if;

  select wopa.*
    into v_assignment
  from public.work_order_partner_assignments wopa
  where wopa.partner_assignment_id = p_partner_assignment_id;

  if not found then
    raise exception 'Partner assignment not found.';
  end if;

  if v_assignment.assignment_status not in ('accepted', 'in_progress', 'completed') then
    raise exception 'Partner technical service report can only be edited for accepted, in progress, or completed partner work.';
  end if;

  v_can_edit :=
    public.app_is_company_role(v_assignment.partner_company_id, array['owner', 'admin'])
    or (
      public.app_is_company_member(v_assignment.partner_company_id)
      and v_assignment.assigned_technician_id = auth.uid()
    );

  if not v_can_edit then
    raise exception 'Only the partner admin or assigned partner technician can edit this report.';
  end if;

  return query
  insert into public.partner_technical_service_reports (
    partner_assignment_id,
    company_id,
    partner_company_id,
    work_order_id,
    status,
    service_type,
    site_name,
    city,
    contact_name,
    service_area,
    system_serviced,
    external_ticket_number,
    initial_operating_condition,
    reported_alarm_failure_or_event,
    work_performed,
    diagnosis_cause,
    corrective_actions_solution,
    final_operating_condition,
    materials_tools_spare_parts,
    observations_recommendations,
    started_at,
    completed_at,
    performed_by,
    received_by_name,
    has_pending_items,
    pending_items_notes,
    created_by,
    updated_by
  )
  values (
    v_assignment.partner_assignment_id,
    v_assignment.company_id,
    v_assignment.partner_company_id,
    v_assignment.work_order_id,
    'draft',
    v_service_type,
    nullif(trim(coalesce(p_site_name, '')), ''),
    nullif(trim(coalesce(p_city, '')), ''),
    nullif(trim(coalesce(p_contact_name, '')), ''),
    nullif(trim(coalesce(p_service_area, '')), ''),
    nullif(trim(coalesce(p_system_serviced, '')), ''),
    nullif(trim(coalesce(p_external_ticket_number, '')), ''),
    nullif(trim(coalesce(p_initial_operating_condition, '')), ''),
    nullif(trim(coalesce(p_reported_alarm_failure_or_event, '')), ''),
    nullif(trim(coalesce(p_work_performed, '')), ''),
    nullif(trim(coalesce(p_diagnosis_cause, '')), ''),
    nullif(trim(coalesce(p_corrective_actions_solution, '')), ''),
    nullif(trim(coalesce(p_final_operating_condition, '')), ''),
    nullif(trim(coalesce(p_materials_tools_spare_parts, '')), ''),
    nullif(trim(coalesce(p_observations_recommendations, '')), ''),
    v_assignment.started_at,
    v_assignment.completed_at,
    coalesce(v_assignment.assigned_technician_id, auth.uid()),
    nullif(trim(coalesce(p_received_by_name, '')), ''),
    coalesce(p_has_pending_items, false),
    nullif(trim(coalesce(p_pending_items_notes, '')), ''),
    auth.uid(),
    auth.uid()
  )
  on conflict on constraint partner_technical_service_reports_unique_assignment
  do update set
    service_type = excluded.service_type,
    site_name = excluded.site_name,
    city = excluded.city,
    contact_name = excluded.contact_name,
    service_area = excluded.service_area,
    system_serviced = excluded.system_serviced,
    external_ticket_number = excluded.external_ticket_number,
    initial_operating_condition = excluded.initial_operating_condition,
    reported_alarm_failure_or_event = excluded.reported_alarm_failure_or_event,
    work_performed = excluded.work_performed,
    diagnosis_cause = excluded.diagnosis_cause,
    corrective_actions_solution = excluded.corrective_actions_solution,
    final_operating_condition = excluded.final_operating_condition,
    materials_tools_spare_parts = excluded.materials_tools_spare_parts,
    observations_recommendations = excluded.observations_recommendations,
    started_at = v_assignment.started_at,
    completed_at = v_assignment.completed_at,
    performed_by = coalesce(v_assignment.assigned_technician_id, auth.uid()),
    received_by_name = excluded.received_by_name,
    has_pending_items = excluded.has_pending_items,
    pending_items_notes = excluded.pending_items_notes,
    updated_by = auth.uid(),
    updated_at = now()
  returning
    partner_technical_service_reports.partner_technical_service_report_id,
    partner_technical_service_reports.partner_assignment_id,
    partner_technical_service_reports.company_id,
    partner_technical_service_reports.partner_company_id,
    partner_technical_service_reports.work_order_id,
    partner_technical_service_reports.report_number,
    partner_technical_service_reports.status,
    partner_technical_service_reports.service_type,
    partner_technical_service_reports.site_name,
    partner_technical_service_reports.city,
    partner_technical_service_reports.contact_name,
    partner_technical_service_reports.service_area,
    partner_technical_service_reports.system_serviced,
    partner_technical_service_reports.external_ticket_number,
    partner_technical_service_reports.initial_operating_condition,
    partner_technical_service_reports.reported_alarm_failure_or_event,
    partner_technical_service_reports.work_performed,
    partner_technical_service_reports.diagnosis_cause,
    partner_technical_service_reports.corrective_actions_solution,
    partner_technical_service_reports.final_operating_condition,
    partner_technical_service_reports.materials_tools_spare_parts,
    partner_technical_service_reports.observations_recommendations,
    partner_technical_service_reports.started_at,
    partner_technical_service_reports.completed_at,
    partner_technical_service_reports.performed_by,
    partner_technical_service_reports.received_by_name,
    partner_technical_service_reports.has_pending_items,
    partner_technical_service_reports.pending_items_notes,
    partner_technical_service_reports.submitted_at,
    partner_technical_service_reports.approved_at,
    partner_technical_service_reports.rejected_at,
    partner_technical_service_reports.rejection_reason,
    partner_technical_service_reports.created_by,
    partner_technical_service_reports.updated_by,
    partner_technical_service_reports.created_at,
    partner_technical_service_reports.updated_at;
end;
$function$;

REVOKE ALL ON FUNCTION
  public.upsert_partner_technical_service_report(uuid, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, boolean, text) FROM PUBLIC;

GRANT ALL ON FUNCTION
  public.upsert_partner_technical_service_report(uuid, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, boolean, text) TO anon;

GRANT ALL ON FUNCTION
  public.upsert_partner_technical_service_report(uuid, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, boolean, text) TO
  authenticated;

GRANT ALL ON FUNCTION
  public.upsert_partner_technical_service_report(uuid, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, boolean, text) TO
  service_role;

CREATE FUNCTION public.validate_employee_payment_period_shift()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
declare
  v_period public.employee_payment_periods%rowtype;
  v_shift public.shifts%rowtype;
  v_original_hours numeric(10, 2);
  v_approved_hours numeric(10, 2);
begin
  select *
  into v_period
  from public.employee_payment_periods
  where payment_period_id = new.payment_period_id
    and company_id = new.company_id
  for update;

  if not found then
    raise exception
      'Employee payment approval batch was not found for this company.';
  end if;

  if v_period.approval_status <> 'draft' then
    raise exception
      'Shifts can only be added or adjusted while the approval batch is in draft.';
  end if;

  select *
  into v_shift
  from public.shifts
  where shift_id = new.shift_id
  for share;

  if not found then
    raise exception 'The selected shift was not found.';
  end if;

  if v_shift.company_id <> new.company_id then
    raise exception
      'The selected shift does not belong to this company.';
  end if;

  if v_shift.user_id <> v_period.employee_user_id then
    raise exception
      'The selected shift does not belong to the employee in this approval batch.';
  end if;

  if new.employee_user_id <> v_period.employee_user_id then
    raise exception
      'The approval item employee must match the approval batch employee.';
  end if;

  if v_shift.check_out_at is null then
    raise exception
      'An open shift cannot be approved.';
  end if;

  if v_shift.check_out_at <= v_shift.check_in_at then
    raise exception
      'The selected shift has an invalid recorded time range.';
  end if;

  if new.approved_check_out_at <= new.approved_check_in_at then
    raise exception
      'Approved check-out must be after approved check-in.';
  end if;

  if
    new.approved_check_in_at < v_shift.check_in_at
    or new.approved_check_out_at > v_shift.check_out_at
  then
    raise exception
      'Approved payable time must remain within the employee recorded shift.';
  end if;

  v_original_hours :=
    round(
      (
        extract(
          epoch from (
            v_shift.check_out_at - v_shift.check_in_at
          )
        ) / 3600
      )::numeric,
      2
    );

  v_approved_hours :=
    round(
      (
        extract(
          epoch from (
            new.approved_check_out_at -
            new.approved_check_in_at
          )
        ) / 3600
      )::numeric,
      2
    );

  if v_approved_hours <= 0 or v_approved_hours >= 24 then
    raise exception
      'Approved shift duration must be greater than zero and less than 24 hours.';
  end if;

  new.employee_user_id := v_period.employee_user_id;

  new.original_check_in_at := v_shift.check_in_at;
  new.original_check_out_at := v_shift.check_out_at;
  new.original_hours := v_original_hours;

  new.approved_hours := v_approved_hours;

  -- The approval item inherits the frozen rate and currency
  -- from its payment approval batch.
  new.hourly_rate := v_period.hourly_rate;
  new.currency_code := upper(v_period.currency_code);

  new.approved_amount :=
    round(
      new.approved_hours * new.hourly_rate,
      2
    );

  if
    new.approved_check_in_at = v_shift.check_in_at
    and new.approved_check_out_at = v_shift.check_out_at
  then
    new.approval_mode := 'recorded_time';
    new.adjustment_reason := null;
  else
    new.approval_mode := 'adjusted_time';

    if nullif(trim(coalesce(new.adjustment_reason, '')), '') is null then
      raise exception
        'An adjustment reason is required when approved time differs from recorded time.';
    end if;
  end if;

  return new;
end;
$function$;

GRANT ALL ON FUNCTION public.validate_employee_payment_period_shift() TO anon;

GRANT ALL ON FUNCTION public.validate_employee_payment_period_shift() TO authenticated;

GRANT ALL ON FUNCTION public.validate_employee_payment_period_shift() TO service_role;

CREATE FUNCTION public.validate_employee_payment_transaction()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
declare
  v_period public.employee_payment_periods%rowtype;
  v_existing_paid numeric(12, 2);
begin
  select *
  into v_period
  from public.employee_payment_periods
  where payment_period_id = new.payment_period_id
    and company_id = new.company_id
  for update;

  if not found then
    raise exception
      'Employee payment period was not found for this company.';
  end if;

  if v_period.approval_status <> 'approved' then
    raise exception
      'Payments can only be recorded against an approved employee payment period.';
  end if;

  if upper(new.currency_code) <> upper(v_period.currency_code) then
    raise exception
      'Payment currency must match the approved employee payment period currency.';
  end if;

  select coalesce(sum(amount), 0)
  into v_existing_paid
  from public.employee_payment_transactions
  where payment_period_id = new.payment_period_id
    and company_id = new.company_id
    and voided_at is null
    and (
      tg_op <> 'UPDATE'
      or payment_transaction_id <> new.payment_transaction_id
    );

  if new.voided_at is null
    and v_existing_paid + new.amount > v_period.approved_amount then
    raise exception
      'Recorded payments cannot exceed the approved employee payment amount.';
  end if;

  new.currency_code := upper(new.currency_code);

  return new;
end;
$function$;

GRANT ALL ON FUNCTION public.validate_employee_payment_transaction() TO anon;

GRANT ALL ON FUNCTION public.validate_employee_payment_transaction() TO authenticated;

GRANT ALL ON FUNCTION public.validate_employee_payment_transaction() TO service_role;

CREATE FUNCTION public.void_employee_payment_transaction (
  p_payment_transaction_id uuid,
  p_void_reason            text
)
  RETURNS uuid
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
declare
  v_user_id uuid;
  v_transaction public.employee_payment_transactions%rowtype;
  v_reason text;
begin
  v_user_id := auth.uid();

  if v_user_id is null then
    raise exception 'Authentication is required.';
  end if;

  v_reason := nullif(btrim(p_void_reason), '');

  if v_reason is null then
    raise exception 'A void reason is required.';
  end if;

  select *
  into v_transaction
  from public.employee_payment_transactions
  where payment_transaction_id = p_payment_transaction_id
  for update;

  if not found then
    raise exception 'Employee payment transaction was not found.';
  end if;

  if not public.app_is_company_role(
    v_transaction.company_id,
    array['owner', 'admin']
  ) then
    raise exception
      'Only a company owner or administrator can void an employee payment.';
  end if;

  if v_transaction.voided_at is not null then
    raise exception 'This employee payment is already voided.';
  end if;

  update public.employee_payment_transactions
  set
    voided_at = now(),
    voided_by = v_user_id,
    void_reason = v_reason
  where payment_transaction_id = p_payment_transaction_id;

  return p_payment_transaction_id;
end;
$function$;

REVOKE ALL ON FUNCTION public.void_employee_payment_transaction(uuid, text) FROM PUBLIC;

GRANT ALL ON FUNCTION public.void_employee_payment_transaction(uuid, text) TO anon;

GRANT ALL ON FUNCTION public.void_employee_payment_transaction(uuid, text) TO authenticated;

GRANT ALL ON FUNCTION public.void_employee_payment_transaction(uuid, text) TO service_role;

CREATE FUNCTION public.wo_item_calculate_line_total()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  AS $function$
begin
  new.line_total = new.quantity * new.unit_price;
  return new;
end;
$function$;

GRANT ALL ON FUNCTION public.wo_item_calculate_line_total() TO anon;

GRANT ALL ON FUNCTION public.wo_item_calculate_line_total() TO authenticated;

GRANT ALL ON FUNCTION public.wo_item_calculate_line_total() TO service_role;

CREATE TABLE public.app_settings (
  key   text NOT NULL,
  value text NOT NULL
);

ALTER TABLE public.app_settings
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.app_settings
  ADD CONSTRAINT app_settings_pkey PRIMARY KEY (key);

GRANT ALL ON public.app_settings TO anon;

GRANT ALL ON public.app_settings TO authenticated;

GRANT ALL ON public.app_settings TO service_role;

CREATE TABLE public.auth_trigger_errors (
  id            bigint                   DEFAULT nextval('public.auth_trigger_errors_id_seq'::regclass) NOT NULL,
  created_at    timestamp with time zone DEFAULT now() NOT NULL,
  user_id       uuid,
  email         text,
  error_message text,
  error_detail  text
);

ALTER SEQUENCE public.auth_trigger_errors_id_seq OWNED BY public.auth_trigger_errors.id;

GRANT ALL ON SEQUENCE public.auth_trigger_errors_id_seq TO anon;

GRANT ALL ON SEQUENCE public.auth_trigger_errors_id_seq TO authenticated;

GRANT ALL ON SEQUENCE public.auth_trigger_errors_id_seq TO service_role;

ALTER TABLE public.auth_trigger_errors
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.auth_trigger_errors
  ADD CONSTRAINT auth_trigger_errors_pkey PRIMARY KEY (id);

GRANT ALL ON public.auth_trigger_errors TO anon;

GRANT ALL ON public.auth_trigger_errors TO authenticated;

GRANT ALL ON public.auth_trigger_errors TO service_role;

CREATE TABLE public.companies (
  company_id                uuid                     DEFAULT gen_random_uuid() NOT NULL,
  company_name              text                     NOT NULL,
  status                    text                     DEFAULT 'active'::text NOT NULL,
  created_at                timestamp with time zone DEFAULT now() NOT NULL,
  created_by                uuid,
  country_code              text                     DEFAULT 'CA'::text,
  tax_rate_default          numeric(6,4)             DEFAULT 0.1300,
  company_email             text,
  company_phone             text,
  company_website           text,
  address_line_1            text,
  address_line_2            text,
  city                      text,
  state_province            text,
  postal_code               text,
  currency_code             text,
  timezone                  text,
  legal_name                text,
  address_line1             text,
  address_line2             text,
  province                  text,
  country                   text,
  phone                     text,
  email                     text,
  website                   text,
  tax_registration          text,
  logo_url                  text,
  invoice_footer            text,
  payment_terms_days        integer                  DEFAULT 30 NOT NULL,
  invoice_prefix            text                     DEFAULT 'INV'::text NOT NULL,
  invoice_next_number       integer                  DEFAULT 1 NOT NULL,
  work_order_prefix         text                     DEFAULT 'WO'::text,
  work_order_next_number    integer                  DEFAULT 1,
  check_in_policy           text                     DEFAULT 'allow_anywhere'::text NOT NULL,
  default_geofence_radius_m integer                  DEFAULT 100 NOT NULL,
  plan_key                  text                     DEFAULT 'business'::text NOT NULL,
  trial_started_at          timestamp with time zone,
  trial_ends_at             timestamp with time zone,
  subscription_status       text                     DEFAULT 'active'::text NOT NULL,
  subscription_started_at   timestamp with time zone,
  subscription_ends_at      timestamp with time zone
);

ALTER TABLE public.companies
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.companies
  ADD CONSTRAINT companies_check_in_policy_check CHECK (check_in_policy = ANY (ARRAY['allow_anywhere'::text, 'require_on_site'::text, 'require_on_site_with_exceptions'::text]));

ALTER TABLE public.companies
  ADD CONSTRAINT companies_default_geofence_radius_m_check CHECK (default_geofence_radius_m > 0 AND default_geofence_radius_m <= 1000);

ALTER TABLE public.companies
  ADD CONSTRAINT companies_pkey PRIMARY KEY (company_id);

ALTER TABLE public.companies
  ADD CONSTRAINT companies_plan_key_check CHECK (plan_key = ANY (ARRAY['starter'::text, 'pro'::text, 'business'::text]));

GRANT ALL ON public.companies TO anon;

GRANT ALL ON public.companies TO authenticated;

GRANT ALL ON public.companies TO service_role;

CREATE POLICY companies_delete_none ON public.companies
  FOR DELETE
  TO authenticated
  USING (false);

CREATE POLICY companies_insert_basic ON public.companies
  FOR INSERT
  TO authenticated
  WITH CHECK ((created_by IS NOT NULL));

CREATE POLICY companies_select_own_company ON public.companies
  FOR SELECT
  USING ((company_id = public.current_company_id()));

CREATE POLICY companies_update_none ON public.companies
  FOR UPDATE
  TO authenticated
  USING (false);

CREATE TABLE public.company_invites (
  invite_id   uuid                     DEFAULT gen_random_uuid() NOT NULL,
  company_id  uuid                     NOT NULL,
  email       text                     NOT NULL,
  role        text                     DEFAULT 'tech'::text NOT NULL,
  status      text                     DEFAULT 'pending'::text NOT NULL,
  invited_by  uuid,
  created_at  timestamp with time zone DEFAULT now() NOT NULL,
  accepted_at timestamp with time zone
);

ALTER TABLE public.company_invites
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.company_invites
  ADD CONSTRAINT company_invites_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(company_id) ON DELETE CASCADE;

ALTER TABLE public.company_invites
  ADD CONSTRAINT company_invites_pkey PRIMARY KEY (invite_id);

ALTER TABLE public.company_invites
  ADD CONSTRAINT company_invites_status_check CHECK (status = ANY (ARRAY['pending'::text, 'accepted'::text, 'expired'::text]));

GRANT ALL ON public.company_invites TO anon;

GRANT ALL ON public.company_invites TO authenticated;

GRANT ALL ON public.company_invites TO service_role;

CREATE INDEX company_invites_company_email_idx ON public.company_invites (company_id, lower(email));

CREATE UNIQUE INDEX company_invites_unique_pending ON public.company_invites (company_id, lower(email))
  WHERE status = 'pending'::text;

CREATE TABLE public.company_members (
  company_id                   uuid                     NOT NULL,
  user_id                      uuid                     NOT NULL,
  role                         text                     NOT NULL,
  created_at                   timestamp with time zone DEFAULT now() NOT NULL,
  full_name                    text,
  email                        text,
  active                       boolean                  DEFAULT true NOT NULL,
  include_in_employee_payments boolean                  DEFAULT true NOT NULL,
  work_time_mode               text                     DEFAULT 'scheduled'::text NOT NULL
);

CREATE FUNCTION public.update_my_company_member_profile (
  p_company_id uuid,
  p_full_name  text
)
  RETURNS public.company_members
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
declare
  v_row public.company_members;
begin
  if auth.uid() is null then
    raise exception 'Not authenticated';
  end if;

  update public.company_members
  set
    full_name = nullif(btrim(p_full_name), '')
  where company_id = p_company_id
    and user_id = auth.uid()
  returning * into v_row;

  if v_row is null then
    raise exception 'Membership not found or not allowed';
  end if;

  return v_row;
end;
$function$;

GRANT ALL ON FUNCTION public.update_my_company_member_profile(uuid, text) TO anon;

GRANT ALL ON FUNCTION public.update_my_company_member_profile(uuid, text) TO authenticated;

GRANT ALL ON FUNCTION public.update_my_company_member_profile(uuid, text) TO service_role;

CREATE POLICY companies_select_member ON public.companies
  FOR SELECT
  TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM public.company_members cm
  WHERE ((cm.company_id = companies.company_id) AND (cm.user_id = auth.uid())))));

CREATE POLICY companies_update_owner ON public.companies
  FOR UPDATE
  USING ((EXISTS ( SELECT 1
   FROM public.company_members cm
  WHERE ((cm.company_id = companies.company_id) AND (cm.user_id = auth.uid()) AND (cm.role = 'owner'::text)))))
  WITH CHECK ((EXISTS ( SELECT 1
   FROM public.company_members cm
  WHERE ((cm.company_id = companies.company_id) AND (cm.user_id = auth.uid()) AND (cm.role = 'owner'::text)))));

CREATE POLICY company_invites_delete_admin ON public.company_invites
  FOR DELETE
  TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM public.company_members cm
  WHERE ((cm.company_id = company_invites.company_id) AND (cm.user_id = auth.uid()) AND (cm.role = ANY (ARRAY['owner'::text, 'admin'::text]))))));

CREATE POLICY company_invites_insert_admin ON public.company_invites
  FOR INSERT
  TO authenticated
  WITH CHECK ((EXISTS ( SELECT 1
   FROM public.company_members cm
  WHERE ((cm.company_id = company_invites.company_id) AND (cm.user_id = auth.uid()) AND (cm.role = ANY (ARRAY['owner'::text, 'admin'::text]))))));

CREATE POLICY company_invites_select_admin ON public.company_invites
  FOR SELECT
  TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM public.company_members cm
  WHERE ((cm.company_id = company_invites.company_id) AND (cm.user_id = auth.uid()) AND (cm.role = ANY (ARRAY['owner'::text, 'admin'::text]))))));

CREATE POLICY company_invites_update_admin ON public.company_invites
  FOR UPDATE
  TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM public.company_members cm
  WHERE ((cm.company_id = company_invites.company_id) AND (cm.user_id = auth.uid()) AND (cm.role = ANY (ARRAY['owner'::text, 'admin'::text]))))))
  WITH CHECK ((EXISTS ( SELECT 1
   FROM public.company_members cm
  WHERE ((cm.company_id = company_invites.company_id) AND (cm.user_id = auth.uid()) AND (cm.role = ANY (ARRAY['owner'::text, 'admin'::text]))))));

COMMENT ON COLUMN public.company_members.include_in_employee_payments IS 'Controls whether this company member appears in Employee Payments calculations and payment tracking.';

COMMENT ON COLUMN public.company_members.work_time_mode IS 'Controls how Employee Payments calculates payable time. scheduled compares recorded shifts with assigned work schedules; flexible_hourly uses closed recorded shift duration without requiring a schedule.';

ALTER TABLE public.company_members
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.company_members
  ADD CONSTRAINT company_members_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(company_id) ON DELETE CASCADE;

ALTER TABLE public.company_members
  ADD CONSTRAINT company_members_pkey PRIMARY KEY (company_id, user_id);

ALTER TABLE public.company_members
  ADD CONSTRAINT company_members_role_check CHECK (role = ANY (ARRAY['owner'::text, 'admin'::text, 'tech'::text, 'viewer'::text]));

ALTER TABLE public.company_members
  ADD CONSTRAINT company_members_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE public.company_members
  ADD CONSTRAINT company_members_work_time_mode_check CHECK (work_time_mode = ANY (ARRAY['scheduled'::text, 'flexible_hourly'::text]));

GRANT ALL ON public.company_members TO anon;

GRANT ALL ON public.company_members TO authenticated;

GRANT ALL ON public.company_members TO service_role;

CREATE INDEX idx_company_members_user_company ON public.company_members (user_id, company_id);

CREATE INDEX idx_company_members_user ON public.company_members (user_id);

CREATE UNIQUE INDEX company_members_company_user_uniq ON public.company_members (company_id, user_id);

CREATE INDEX company_members_employee_payments_idx ON public.company_members (company_id, active, include_in_employee_payments);

CREATE INDEX company_members_work_time_mode_idx ON public.company_members (company_id, active, include_in_employee_payments, work_time_mode);

CREATE UNIQUE INDEX company_members_unique ON public.company_members (company_id, user_id);

CREATE INDEX idx_company_members_company_user ON public.company_members (company_id, user_id);

CREATE POLICY cm_delete_owner_admin ON public.company_members
  FOR DELETE
  TO authenticated
  USING (public.is_company_role(company_id, ARRAY['owner'::text, 'admin'::text]));

CREATE POLICY cm_delete_owner_only ON public.company_members
  FOR DELETE
  TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM public.company_members me
  WHERE ((me.company_id = company_members.company_id) AND (me.user_id = auth.uid()) AND (me.role = 'owner'::text)))));

CREATE POLICY cm_insert_owner_admin ON public.company_members
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_company_role(company_id, ARRAY['owner'::text, 'admin'::text]));

CREATE POLICY cm_insert_owner_only ON public.company_members
  FOR INSERT
  TO authenticated
  WITH CHECK ((EXISTS ( SELECT 1
   FROM public.company_members me
  WHERE ((me.company_id = company_members.company_id) AND (me.user_id = auth.uid()) AND (me.role = 'owner'::text)))));

CREATE POLICY cm_select_same_company ON public.company_members
  FOR SELECT
  TO authenticated
  USING (public.is_company_member(company_id));

CREATE POLICY cm_update_owner_admin ON public.company_members
  FOR UPDATE
  TO authenticated
  USING (public.is_company_role(company_id, ARRAY['owner'::text, 'admin'::text]))
  WITH CHECK (public.is_company_role(company_id, ARRAY['owner'::text, 'admin'::text]));

CREATE POLICY cm_update_owner_only ON public.company_members
  FOR UPDATE
  TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM public.company_members me
  WHERE ((me.company_id = company_members.company_id) AND (me.user_id = auth.uid()) AND (me.role = 'owner'::text)))))
  WITH CHECK ((EXISTS ( SELECT 1
   FROM public.company_members me
  WHERE ((me.company_id = company_members.company_id) AND (me.user_id = auth.uid()) AND (me.role = 'owner'::text)))));

CREATE POLICY company_members_insert_admin ON public.company_members
  FOR INSERT
  TO authenticated
  WITH CHECK (public.app_is_company_role(company_id, ARRAY['owner'::text, 'admin'::text]));

CREATE POLICY company_members_select_same_company ON public.company_members
  FOR SELECT
  TO authenticated
  USING (public.is_company_member(company_id));

CREATE POLICY company_members_select_secure ON public.company_members
  FOR SELECT
  TO authenticated
  USING (((user_id = auth.uid()) OR public.app_is_company_role(company_id, ARRAY['owner'::text, 'admin'::text])));

CREATE POLICY company_members_select_self ON public.company_members
  FOR SELECT
  TO authenticated
  USING ((user_id = auth.uid()));

CREATE POLICY company_members_update_admin ON public.company_members
  FOR UPDATE
  TO authenticated
  USING (public.app_is_company_role(company_id, ARRAY['owner'::text, 'admin'::text]))
  WITH CHECK (public.app_is_company_role(company_id, ARRAY['owner'::text, 'admin'::text]));

CREATE TABLE public.company_relationships (
  relationship_id    uuid                     DEFAULT gen_random_uuid() NOT NULL,
  company_id         uuid                     NOT NULL,
  related_company_id uuid                     NOT NULL,
  relationship_type  text                     NOT NULL,
  status             text                     DEFAULT 'active'::text NOT NULL,
  display_name       text,
  notes              text,
  created_by         uuid,
  created_at         timestamp with time zone DEFAULT now() NOT NULL,
  updated_at         timestamp with time zone DEFAULT now() NOT NULL
);

ALTER TABLE public.company_relationships
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.company_relationships
  ADD CONSTRAINT company_relationships_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(company_id) ON DELETE CASCADE;

ALTER TABLE public.company_relationships
  ADD CONSTRAINT company_relationships_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE public.company_relationships
  ADD CONSTRAINT company_relationships_not_self_check CHECK (company_id <> related_company_id);

ALTER TABLE public.company_relationships
  ADD CONSTRAINT company_relationships_pkey PRIMARY KEY (relationship_id);

ALTER TABLE public.company_relationships
  ADD CONSTRAINT company_relationships_related_company_id_fkey FOREIGN KEY (related_company_id) REFERENCES public.companies(company_id) ON DELETE CASCADE;

ALTER TABLE public.company_relationships
  ADD CONSTRAINT company_relationships_status_check CHECK (status = ANY (ARRAY['pending'::text, 'active'::text, 'inactive'::text, 'blocked'::text]));

ALTER TABLE public.company_relationships
  ADD CONSTRAINT company_relationships_type_check CHECK (relationship_type = ANY (ARRAY['customer'::text, 'provider'::text, 'partner'::text, 'subcontractor'::text]));

ALTER TABLE public.company_relationships
  ADD CONSTRAINT company_relationships_unique UNIQUE (company_id, related_company_id, relationship_type);

GRANT ALL ON public.company_relationships TO anon;

GRANT ALL ON public.company_relationships TO authenticated;

GRANT ALL ON public.company_relationships TO service_role;

CREATE INDEX idx_company_relationships_status ON public.company_relationships (status);

CREATE INDEX idx_company_relationships_related_company ON public.company_relationships (related_company_id);

CREATE INDEX idx_company_relationships_company ON public.company_relationships (company_id);

CREATE POLICY company_relationships_delete_owner_admin ON public.company_relationships
  FOR DELETE
  TO authenticated
  USING (public.app_is_company_role(company_id, ARRAY['owner'::text, 'admin'::text]));

CREATE POLICY company_relationships_insert_owner_admin ON public.company_relationships
  FOR INSERT
  TO authenticated
  WITH CHECK (public.app_is_company_role(company_id, ARRAY['owner'::text, 'admin'::text]));

CREATE POLICY company_relationships_select_members ON public.company_relationships
  FOR SELECT
  TO authenticated
  USING ((public.app_is_company_member(company_id) OR public.app_is_company_member(related_company_id)));

CREATE POLICY company_relationships_update_owner_admin ON public.company_relationships
  FOR UPDATE
  TO authenticated
  USING (public.app_is_company_role(company_id, ARRAY['owner'::text, 'admin'::text]))
  WITH CHECK (public.app_is_company_role(company_id, ARRAY['owner'::text, 'admin'::text]));

CREATE TABLE public.company_sequences (
  company_id   uuid                     NOT NULL,
  sequence_key text                     NOT NULL,
  next_number  bigint                   DEFAULT 1 NOT NULL,
  created_at   timestamp with time zone DEFAULT now(),
  updated_at   timestamp with time zone DEFAULT now()
);

ALTER TABLE public.company_sequences
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.company_sequences
  ADD CONSTRAINT company_sequences_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(company_id) ON DELETE CASCADE;

ALTER TABLE public.company_sequences
  ADD CONSTRAINT company_sequences_pkey PRIMARY KEY (company_id, sequence_key);

GRANT ALL ON public.company_sequences TO anon;

GRANT ALL ON public.company_sequences TO authenticated;

GRANT ALL ON public.company_sequences TO service_role;

CREATE TABLE public.company_settings (
  company_id                      uuid                     NOT NULL,
  country_code                    text                     DEFAULT 'CA'::text NOT NULL,
  currency_code                   text                     DEFAULT 'CAD'::text NOT NULL,
  timezone                        text                     DEFAULT 'America/Toronto'::text NOT NULL,
  locale                          text                     DEFAULT 'en-CA'::text NOT NULL,
  invoice_prefix                  text                     DEFAULT 'INV'::text NOT NULL,
  next_invoice_number             bigint                   DEFAULT 1000 NOT NULL,
  created_at                      timestamp with time zone DEFAULT now() NOT NULL,
  updated_at                      timestamp with time zone DEFAULT now() NOT NULL,
  payment_terms_days              integer                  DEFAULT 14,
  work_order_prefix               text,
  payment_instructions            text,
  invoice_footer_note             text,
  tax_name                        text,
  default_tax_rate                numeric,
  prices_include_tax              boolean                  DEFAULT false,
  default_language                text,
  date_format                     text,
  time_format                     text,
  measurement_system              text,
  require_work_order_notes        boolean                  DEFAULT false NOT NULL,
  show_customer_email_on_invoice  boolean                  DEFAULT true NOT NULL,
  show_customer_phone_on_invoice  boolean                  DEFAULT true NOT NULL,
  auto_open_pdf_after_generate    boolean                  DEFAULT false NOT NULL,
  compact_invoice_view            boolean                  DEFAULT false NOT NULL,
  enable_internal_reference_field boolean                  DEFAULT true NOT NULL
);

ALTER TABLE public.company_settings
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.company_settings
  ADD CONSTRAINT company_settings_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(company_id) ON DELETE CASCADE;

ALTER TABLE public.company_settings
  ADD CONSTRAINT company_settings_pkey PRIMARY KEY (company_id);

GRANT ALL ON public.company_settings TO anon;

GRANT ALL ON public.company_settings TO authenticated;

GRANT ALL ON public.company_settings TO service_role;

CREATE TRIGGER trg_company_settings_updated_at
  BEFORE UPDATE ON public.company_settings
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE POLICY company_settings_insert_own ON public.company_settings
  FOR INSERT
  TO authenticated
  WITH CHECK ((company_id = public.current_company_id()));

CREATE POLICY company_settings_select_admin ON public.company_settings
  FOR SELECT
  TO authenticated
  USING (public.app_is_company_role(company_id, ARRAY['owner'::text, 'admin'::text, 'office_staff'::text, 'accountant'::text]));

CREATE POLICY company_settings_select_own ON public.company_settings
  FOR SELECT
  USING ((company_id = public.current_company_id()));

CREATE POLICY company_settings_update_own ON public.company_settings
  FOR UPDATE
  USING ((company_id = public.current_company_id()))
  WITH CHECK ((company_id = public.current_company_id()));

CREATE POLICY company_settings_write_admin ON public.company_settings
  TO authenticated
  USING (public.app_is_company_role(company_id, ARRAY['owner'::text, 'admin'::text]))
  WITH CHECK (public.app_is_company_role(company_id, ARRAY['owner'::text, 'admin'::text]));

CREATE TABLE public.customer_requests (
  customer_request_id     uuid                     DEFAULT gen_random_uuid() NOT NULL,
  company_id              uuid                     NOT NULL,
  customer_id             uuid,
  location_id             uuid,
  request_title           text                     NOT NULL,
  request_description     text,
  priority                text                     DEFAULT 'medium'::text NOT NULL,
  status                  text                     DEFAULT 'submitted'::text NOT NULL,
  customer_contact_name   text,
  customer_contact_email  text,
  customer_contact_phone  text,
  site_label              text,
  service_address         text,
  requested_for           timestamp with time zone,
  submitted_by            uuid                     DEFAULT auth.uid(),
  submitted_at            timestamp with time zone DEFAULT now() NOT NULL,
  reviewed_by             uuid,
  reviewed_at             timestamp with time zone,
  converted_work_order_id uuid,
  converted_at            timestamp with time zone,
  provider_notes          text,
  rejection_reason        text,
  created_at              timestamp with time zone DEFAULT now() NOT NULL,
  updated_at              timestamp with time zone DEFAULT now() NOT NULL
);

ALTER TABLE public.customer_requests
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.customer_requests
  ADD CONSTRAINT customer_requests_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(company_id) ON DELETE CASCADE;

ALTER TABLE public.customer_requests
  ADD CONSTRAINT customer_requests_pkey PRIMARY KEY (customer_request_id);

ALTER TABLE public.customer_requests
  ADD CONSTRAINT customer_requests_priority_check CHECK (priority = ANY (ARRAY['low'::text, 'medium'::text, 'high'::text, 'urgent'::text]));

ALTER TABLE public.customer_requests
  ADD CONSTRAINT customer_requests_status_check
    CHECK
    (status = ANY (ARRAY['submitted'::text, 'under_review'::text, 'needs_more_info'::text, 'accepted'::text, 'rejected'::text, 'converted_to_work_order'::text, 'cancelled'::text]));

GRANT ALL ON public.customer_requests TO anon;

GRANT ALL ON public.customer_requests TO authenticated;

GRANT ALL ON public.customer_requests TO service_role;

CREATE INDEX customer_requests_status_idx ON public.customer_requests (status);

CREATE INDEX customer_requests_company_id_idx ON public.customer_requests (company_id);

CREATE INDEX customer_requests_customer_id_idx ON public.customer_requests (customer_id);

CREATE INDEX customer_requests_location_id_idx ON public.customer_requests (location_id);

CREATE INDEX customer_requests_priority_idx ON public.customer_requests (priority);

CREATE INDEX customer_requests_converted_work_order_id_idx ON public.customer_requests (converted_work_order_id);

CREATE INDEX customer_requests_submitted_at_idx ON public.customer_requests (submitted_at DESC);

CREATE POLICY customer_requests_insert_admin_staff ON public.customer_requests
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_company_role(company_id, ARRAY['owner'::text, 'admin'::text, 'office_staff'::text]));

CREATE POLICY customer_requests_select_admin_viewer ON public.customer_requests
  FOR SELECT
  TO authenticated
  USING (public.is_company_role(company_id, ARRAY['owner'::text, 'admin'::text, 'office_staff'::text, 'viewer'::text]));

CREATE POLICY customer_requests_update_admin_staff ON public.customer_requests
  FOR UPDATE
  TO authenticated
  USING (public.is_company_role(company_id, ARRAY['owner'::text, 'admin'::text, 'office_staff'::text]))
  WITH CHECK (public.is_company_role(company_id, ARRAY['owner'::text, 'admin'::text, 'office_staff'::text]));

CREATE TABLE public.customers (
  customer_id     uuid                     DEFAULT gen_random_uuid() NOT NULL,
  company_id      uuid                     NOT NULL,
  customer_type   text                     DEFAULT 'person'::text NOT NULL,
  name            text                     NOT NULL,
  email           text,
  phone           text,
  billing_address text,
  notes           text,
  created_at      timestamp with time zone DEFAULT now() NOT NULL
);

ALTER TABLE public.customers
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.customers
  ADD CONSTRAINT customers_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(company_id) ON DELETE CASCADE;

ALTER TABLE public.customers
  ADD CONSTRAINT customers_customer_type_check CHECK (customer_type = ANY (ARRAY['person'::text, 'company'::text]));

ALTER TABLE public.customers
  ADD CONSTRAINT customers_pkey PRIMARY KEY (customer_id);

ALTER TABLE public.customer_requests
  ADD CONSTRAINT customer_requests_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES public.customers(customer_id) ON DELETE SET NULL;

GRANT ALL ON public.customers TO anon;

GRANT ALL ON public.customers TO authenticated;

GRANT ALL ON public.customers TO service_role;

CREATE INDEX customers_company_id_idx ON public.customers (company_id);

CREATE INDEX customers_company_name_idx ON public.customers (company_id, name);

CREATE POLICY customers_delete_owner ON public.customers
  FOR DELETE
  USING ((EXISTS ( SELECT 1
   FROM public.company_members cm
  WHERE ((cm.company_id = customers.company_id) AND (cm.user_id = auth.uid()) AND (cm.role = 'owner'::text)))));

CREATE POLICY customers_read_by_role ON public.customers
  FOR SELECT
  TO authenticated
  USING ((public.is_company_role(company_id, ARRAY['owner'::text, 'admin'::text]) OR public.is_company_role(company_id, ARRAY['viewer'::text])));

CREATE POLICY customers_update_owner ON public.customers
  FOR UPDATE
  USING ((EXISTS ( SELECT 1
   FROM public.company_members cm
  WHERE ((cm.company_id = customers.company_id) AND (cm.user_id = auth.uid()) AND (cm.role = 'owner'::text)))))
  WITH CHECK ((EXISTS ( SELECT 1
   FROM public.company_members cm
  WHERE ((cm.company_id = customers.company_id) AND (cm.user_id = auth.uid()) AND (cm.role = 'owner'::text)))));

CREATE POLICY customers_write_owner ON public.customers
  FOR INSERT
  WITH CHECK ((EXISTS ( SELECT 1
   FROM public.company_members cm
  WHERE ((cm.company_id = customers.company_id) AND (cm.user_id = auth.uid()) AND (cm.role = 'owner'::text)))));

CREATE TABLE public.early_access_requests (
  id                uuid                     DEFAULT gen_random_uuid() NOT NULL,
  full_name         text                     NOT NULL,
  company_name      text                     NOT NULL,
  email             text                     NOT NULL,
  phone             text,
  location          text,
  business_type     text,
  message           text,
  source            text                     DEFAULT 'public_landing'::text NOT NULL,
  status            text                     DEFAULT 'new'::text NOT NULL,
  created_at        timestamp with time zone DEFAULT now() NOT NULL,
  internal_note     text,
  next_follow_up_at timestamp with time zone
);

ALTER TABLE public.early_access_requests
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.early_access_requests
  ADD CONSTRAINT early_access_requests_pkey PRIMARY KEY (id);

GRANT ALL ON public.early_access_requests TO anon;

GRANT ALL ON public.early_access_requests TO authenticated;

GRANT ALL ON public.early_access_requests TO service_role;

CREATE INDEX early_access_requests_created_at_idx ON public.early_access_requests (created_at DESC);

CREATE INDEX early_access_requests_email_idx ON public.early_access_requests (email);

CREATE TABLE public.employee_payment_period_shifts (
  payment_period_shift_id uuid                     DEFAULT gen_random_uuid() NOT NULL,
  payment_period_id       uuid                     NOT NULL,
  company_id              uuid                     NOT NULL,
  shift_id                uuid                     NOT NULL,
  employee_user_id        uuid                     NOT NULL,
  original_check_in_at    timestamp with time zone NOT NULL,
  original_check_out_at   timestamp with time zone NOT NULL,
  original_hours          numeric(10,2)            NOT NULL,
  approved_check_in_at    timestamp with time zone NOT NULL,
  approved_check_out_at   timestamp with time zone NOT NULL,
  approved_hours          numeric(10,2)            NOT NULL,
  hourly_rate             numeric(12,2)            NOT NULL,
  currency_code           text                     DEFAULT 'CAD'::text NOT NULL,
  approved_amount         numeric(12,2)            NOT NULL,
  approval_mode           text                     NOT NULL,
  adjustment_reason       text,
  approved_by             uuid                     DEFAULT auth.uid() NOT NULL,
  approved_at             timestamp with time zone DEFAULT now() NOT NULL,
  created_at              timestamp with time zone DEFAULT now() NOT NULL,
  updated_at              timestamp with time zone DEFAULT now() NOT NULL
);

COMMENT ON TABLE public.employee_payment_period_shifts IS 'Selected shifts included in an employee payment approval batch. Original recorded time is preserved separately from approved payable time.';

COMMENT ON COLUMN public.employee_payment_period_shifts.original_check_in_at IS 'Immutable snapshot of the employee recorded check-in time when the shift was approved.';

COMMENT ON COLUMN public.employee_payment_period_shifts.original_check_out_at IS 'Immutable snapshot of the employee recorded check-out time when the shift was approved.';

COMMENT ON COLUMN public.employee_payment_period_shifts.approved_check_in_at IS 'Administrator-approved payable start time.';

COMMENT ON COLUMN public.employee_payment_period_shifts.approved_check_out_at IS 'Administrator-approved payable end time.';

COMMENT ON COLUMN public.employee_payment_period_shifts.adjustment_reason IS 'Required explanation when approved payable time differs from recorded time.';

ALTER TABLE public.employee_payment_period_shifts
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.employee_payment_period_shifts
  ADD CONSTRAINT employee_payment_period_shifts_adjustment_reason
    CHECK (approval_mode = 'recorded_time'::text AND adjustment_reason IS NULL OR approval_mode = 'adjusted_time'::text AND NULLIF(TRIM(BOTH FROM adjustment_reason), ''::text) IS
    NOT NULL);

ALTER TABLE public.employee_payment_period_shifts
  ADD CONSTRAINT employee_payment_period_shifts_approval_mode_check CHECK (approval_mode = ANY (ARRAY['recorded_time'::text, 'adjusted_time'::text]));

ALTER TABLE public.employee_payment_period_shifts
  ADD CONSTRAINT employee_payment_period_shifts_approved_amount_check CHECK (approved_amount >= 0::numeric);

ALTER TABLE public.employee_payment_period_shifts
  ADD CONSTRAINT employee_payment_period_shifts_approved_hours_check CHECK (approved_hours > 0::numeric);

ALTER TABLE public.employee_payment_period_shifts
  ADD CONSTRAINT employee_payment_period_shifts_approved_range CHECK (approved_check_out_at > approved_check_in_at);

ALTER TABLE public.employee_payment_period_shifts
  ADD CONSTRAINT employee_payment_period_shifts_currency_code_check CHECK (char_length(currency_code) = 3 AND currency_code = upper(currency_code));

ALTER TABLE public.employee_payment_period_shifts
  ADD CONSTRAINT employee_payment_period_shifts_hourly_rate_check CHECK (hourly_rate > 0::numeric);

ALTER TABLE public.employee_payment_period_shifts
  ADD CONSTRAINT employee_payment_period_shifts_original_hours_check CHECK (original_hours > 0::numeric);

ALTER TABLE public.employee_payment_period_shifts
  ADD CONSTRAINT employee_payment_period_shifts_original_range CHECK (original_check_out_at > original_check_in_at);

ALTER TABLE public.employee_payment_period_shifts
  ADD CONSTRAINT employee_payment_period_shifts_pkey PRIMARY KEY (payment_period_shift_id);

ALTER TABLE public.employee_payment_period_shifts
  ADD CONSTRAINT employee_payment_period_shifts_unique_shift UNIQUE (company_id, shift_id);

GRANT ALL ON public.employee_payment_period_shifts TO anon;

GRANT ALL ON public.employee_payment_period_shifts TO authenticated;

GRANT ALL ON public.employee_payment_period_shifts TO service_role;

CREATE INDEX employee_payment_period_shifts_period_idx ON public.employee_payment_period_shifts (payment_period_id, approved_check_in_at);

CREATE INDEX employee_payment_period_shifts_employee_idx ON public.employee_payment_period_shifts (company_id, employee_user_id, approved_check_in_at DESC);

CREATE TRIGGER employee_payment_period_shifts_protect_delete
  BEFORE DELETE ON public.employee_payment_period_shifts
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_employee_payment_period_shift_delete();

CREATE TRIGGER employee_payment_period_shifts_set_updated_at
  BEFORE UPDATE ON public.employee_payment_period_shifts
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER employee_payment_period_shifts_sync_totals
  AFTER INSERT OR DELETE OR UPDATE ON public.employee_payment_period_shifts
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_employee_payment_period_totals();

CREATE TRIGGER employee_payment_period_shifts_validate
  BEFORE INSERT OR UPDATE ON public.employee_payment_period_shifts
  FOR EACH ROW
  EXECUTE FUNCTION public.validate_employee_payment_period_shift();

CREATE POLICY employee_payment_period_shifts_admin_only ON public.employee_payment_period_shifts
  TO authenticated
  USING (public.app_is_company_role(company_id, ARRAY['owner'::text, 'admin'::text]))
  WITH CHECK (public.app_is_company_role(company_id, ARRAY['owner'::text, 'admin'::text]));

CREATE TABLE public.employee_payment_periods (
  payment_period_id uuid                     DEFAULT gen_random_uuid() NOT NULL,
  company_id        uuid                     NOT NULL,
  employee_user_id  uuid                     NOT NULL,
  period_start      date                     NOT NULL,
  period_end        date                     NOT NULL,
  approved_hours    numeric(10,2)            DEFAULT 0 NOT NULL,
  hourly_rate       numeric(12,2)            NOT NULL,
  currency_code     text                     DEFAULT 'CAD'::text NOT NULL,
  approved_amount   numeric(12,2)            NOT NULL,
  approval_status   text                     DEFAULT 'draft'::text NOT NULL,
  approved_by       uuid,
  approved_at       timestamp with time zone,
  notes             text,
  created_by        uuid                     DEFAULT auth.uid(),
  created_at        timestamp with time zone DEFAULT now() NOT NULL,
  updated_at        timestamp with time zone DEFAULT now() NOT NULL
);

COMMENT ON TABLE public.employee_payment_periods IS 'Approved employee hours and payment amount for one company, employee, and date range. This is not regulated payroll.';

COMMENT ON COLUMN public.employee_payment_periods.approved_hours IS 'Hours reviewed and accepted by an owner or administrator.';

COMMENT ON COLUMN public.employee_payment_periods.approved_amount IS 'Frozen approved payment amount before recorded payment transactions.';

ALTER TABLE public.employee_payment_periods
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.employee_payment_periods
  ADD CONSTRAINT employee_payment_periods_approval_metadata
    CHECK (approval_status = 'draft'::text AND approved_by IS NULL AND approved_at IS NULL OR approval_status = 'approved'::text AND approved_by IS NOT NULL AND approved_at IS
    NOT NULL);

ALTER TABLE public.employee_payment_periods
  ADD CONSTRAINT employee_payment_periods_approval_status_check CHECK (approval_status = ANY (ARRAY['draft'::text, 'approved'::text]));

ALTER TABLE public.employee_payment_periods
  ADD CONSTRAINT employee_payment_periods_approved_amount_check CHECK (approved_amount >= 0::numeric);

ALTER TABLE public.employee_payment_periods
  ADD CONSTRAINT employee_payment_periods_approved_hours_check CHECK (approved_hours >= 0::numeric);

ALTER TABLE public.employee_payment_periods
  ADD CONSTRAINT employee_payment_periods_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(company_id) ON DELETE CASCADE;

ALTER TABLE public.employee_payment_periods
  ADD CONSTRAINT employee_payment_periods_company_pair UNIQUE (payment_period_id, company_id);

ALTER TABLE public.employee_payment_period_shifts
  ADD CONSTRAINT employee_payment_period_shifts_period_company_fk FOREIGN KEY (payment_period_id, company_id)
    REFERENCES public.employee_payment_periods(payment_period_id, company_id) ON DELETE CASCADE;

ALTER TABLE public.employee_payment_periods
  ADD CONSTRAINT employee_payment_periods_currency_code_check CHECK (char_length(currency_code) = 3 AND currency_code = upper(currency_code));

ALTER TABLE public.employee_payment_periods
  ADD CONSTRAINT employee_payment_periods_hourly_rate_check CHECK (hourly_rate > 0::numeric);

ALTER TABLE public.employee_payment_periods
  ADD CONSTRAINT employee_payment_periods_pkey PRIMARY KEY (payment_period_id);

ALTER TABLE public.employee_payment_periods
  ADD CONSTRAINT employee_payment_periods_valid_range CHECK (period_end >= period_start);

GRANT ALL ON public.employee_payment_periods TO anon;

GRANT ALL ON public.employee_payment_periods TO authenticated;

GRANT ALL ON public.employee_payment_periods TO service_role;

CREATE INDEX employee_payment_periods_company_status_idx ON public.employee_payment_periods (company_id, approval_status, period_end DESC);

CREATE INDEX employee_payment_periods_employee_range_idx ON public.employee_payment_periods (company_id, employee_user_id, period_start, period_end);

CREATE INDEX employee_payment_periods_company_employee_idx ON public.employee_payment_periods (company_id, employee_user_id, period_start DESC, period_end DESC);

CREATE TRIGGER employee_payment_periods_protect_paid
  BEFORE UPDATE ON public.employee_payment_periods
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_paid_employee_payment_period();

CREATE TRIGGER employee_payment_periods_set_updated_at
  BEFORE UPDATE ON public.employee_payment_periods
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE POLICY employee_payment_periods_admin_only ON public.employee_payment_periods
  TO authenticated
  USING (public.app_is_company_role(company_id, ARRAY['owner'::text, 'admin'::text]))
  WITH CHECK (public.app_is_company_role(company_id, ARRAY['owner'::text, 'admin'::text]));

CREATE TABLE public.employee_payment_transactions (
  payment_transaction_id uuid                     DEFAULT gen_random_uuid() NOT NULL,
  payment_period_id      uuid                     NOT NULL,
  company_id             uuid                     NOT NULL,
  amount                 numeric(12,2)            NOT NULL,
  currency_code          text                     DEFAULT 'CAD'::text NOT NULL,
  payment_date           date                     DEFAULT CURRENT_DATE NOT NULL,
  payment_method         text                     NOT NULL,
  reference              text,
  notes                  text,
  recorded_by            uuid                     DEFAULT auth.uid(),
  created_at             timestamp with time zone DEFAULT now() NOT NULL,
  updated_at             timestamp with time zone DEFAULT now() NOT NULL,
  voided_at              timestamp with time zone,
  voided_by              uuid,
  void_reason            text
);

COMMENT ON TABLE public.employee_payment_transactions IS 'Payments recorded against an approved employee payment period. No money is transferred by this table.';

COMMENT ON COLUMN public.employee_payment_transactions.voided_at IS 'Timestamp when this recorded payment was voided. The original payment remains preserved for audit.';

COMMENT ON COLUMN public.employee_payment_transactions.voided_by IS 'Authenticated owner or administrator who voided the recorded payment.';

COMMENT ON COLUMN public.employee_payment_transactions.void_reason IS 'Required audit reason explaining why the recorded payment was voided.';

ALTER TABLE public.employee_payment_transactions
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.employee_payment_transactions
  ADD CONSTRAINT employee_payment_transactions_amount_check CHECK (amount > 0::numeric);

ALTER TABLE public.employee_payment_transactions
  ADD CONSTRAINT employee_payment_transactions_currency_code_check CHECK (char_length(currency_code) = 3 AND currency_code = upper(currency_code));

ALTER TABLE public.employee_payment_transactions
  ADD CONSTRAINT employee_payment_transactions_payment_method_check
    CHECK (payment_method = ANY (ARRAY['cash'::text, 'e_transfer'::text, 'cheque'::text, 'bank_transfer'::text, 'other'::text]));

ALTER TABLE public.employee_payment_transactions
  ADD CONSTRAINT employee_payment_transactions_period_company_fk FOREIGN KEY (payment_period_id, company_id)
    REFERENCES public.employee_payment_periods(payment_period_id, company_id) ON DELETE CASCADE;

ALTER TABLE public.employee_payment_transactions
  ADD CONSTRAINT employee_payment_transactions_pkey PRIMARY KEY (payment_transaction_id);

ALTER TABLE public.employee_payment_transactions
  ADD CONSTRAINT employee_payment_transactions_void_metadata CHECK (voided_at IS NULL AND voided_by IS NULL AND void_reason IS NULL OR voided_at IS NOT NULL AND voided_by IS
    NOT NULL AND NULLIF(btrim(void_reason), ''::text) IS NOT NULL);

GRANT ALL ON public.employee_payment_transactions TO anon;

GRANT ALL ON public.employee_payment_transactions TO authenticated;

GRANT ALL ON public.employee_payment_transactions TO service_role;

CREATE INDEX employee_payment_transactions_period_idx ON public.employee_payment_transactions (payment_period_id, payment_date DESC, created_at DESC);

CREATE INDEX employee_payment_transactions_company_idx ON public.employee_payment_transactions (company_id, payment_date DESC);

CREATE INDEX employee_payment_transactions_active_period_idx ON public.employee_payment_transactions (payment_period_id, company_id, payment_date DESC, created_at DESC)
  WHERE voided_at IS NULL;

CREATE TRIGGER employee_payment_transactions_protect
  BEFORE DELETE OR UPDATE ON public.employee_payment_transactions
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_employee_payment_transaction();

CREATE TRIGGER employee_payment_transactions_set_updated_at
  BEFORE UPDATE ON public.employee_payment_transactions
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER employee_payment_transactions_validate
  BEFORE INSERT OR UPDATE ON public.employee_payment_transactions
  FOR EACH ROW
  EXECUTE FUNCTION public.validate_employee_payment_transaction();

CREATE POLICY employee_payment_transactions_admin_insert ON public.employee_payment_transactions
  FOR INSERT
  TO authenticated
  WITH CHECK (public.app_is_company_role(company_id, ARRAY['owner'::text, 'admin'::text]));

CREATE POLICY employee_payment_transactions_admin_select ON public.employee_payment_transactions
  FOR SELECT
  TO authenticated
  USING (public.app_is_company_role(company_id, ARRAY['owner'::text, 'admin'::text]));

CREATE TABLE public.employee_shift_corrections (
  shift_correction_id    uuid                     DEFAULT gen_random_uuid() NOT NULL,
  shift_id               uuid                     NOT NULL,
  company_id             uuid                     NOT NULL,
  employee_user_id       uuid                     NOT NULL,
  previous_check_in_at   timestamp with time zone NOT NULL,
  previous_check_out_at  timestamp with time zone,
  corrected_check_in_at  timestamp with time zone NOT NULL,
  corrected_check_out_at timestamp with time zone NOT NULL,
  correction_reason      text                     NOT NULL,
  corrected_by           uuid                     NOT NULL,
  corrected_at           timestamp with time zone DEFAULT now() NOT NULL
);

COMMENT ON TABLE public.employee_shift_corrections IS 'Immutable audit history for administrator corrections to recorded employee shifts.';

ALTER TABLE public.employee_shift_corrections
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.employee_shift_corrections
  ADD CONSTRAINT employee_shift_corrections_changed_time
    CHECK (corrected_check_in_at IS DISTINCT FROM previous_check_in_at OR corrected_check_out_at IS DISTINCT FROM previous_check_out_at);

ALTER TABLE public.employee_shift_corrections
  ADD CONSTRAINT employee_shift_corrections_correction_reason_check CHECK (NULLIF(btrim(correction_reason), ''::text) IS NOT NULL);

ALTER TABLE public.employee_shift_corrections
  ADD CONSTRAINT employee_shift_corrections_pkey PRIMARY KEY (shift_correction_id);

ALTER TABLE public.employee_shift_corrections
  ADD CONSTRAINT employee_shift_corrections_valid_range
    CHECK (corrected_check_out_at > corrected_check_in_at AND corrected_check_out_at < (corrected_check_in_at + '24:00:00'::interval));

GRANT ALL ON public.employee_shift_corrections TO anon;

GRANT ALL ON public.employee_shift_corrections TO authenticated;

GRANT ALL ON public.employee_shift_corrections TO service_role;

CREATE INDEX employee_shift_corrections_shift_idx ON public.employee_shift_corrections (shift_id, corrected_at DESC);

CREATE INDEX employee_shift_corrections_company_idx ON public.employee_shift_corrections (company_id, corrected_at DESC);

CREATE TRIGGER employee_shift_corrections_protect
  BEFORE DELETE OR UPDATE ON public.employee_shift_corrections
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_employee_shift_correction();

CREATE POLICY employee_shift_corrections_admin_select ON public.employee_shift_corrections
  FOR SELECT
  TO authenticated
  USING (public.app_is_company_role(company_id, ARRAY['owner'::text, 'admin'::text]));

CREATE TABLE public.estimate_items (
  estimate_item_id uuid                     DEFAULT gen_random_uuid() NOT NULL,
  estimate_id      uuid                     NOT NULL,
  item_order       integer                  DEFAULT 0 NOT NULL,
  description      text                     NOT NULL,
  quantity         numeric(12,2)            DEFAULT 1 NOT NULL,
  unit             text                     DEFAULT 'each'::text NOT NULL,
  unit_price       numeric(12,2)            DEFAULT 0 NOT NULL,
  tax_rate         numeric(7,4)             DEFAULT 0 NOT NULL,
  subtotal_amount  numeric(12,2)            DEFAULT 0 NOT NULL,
  tax_amount       numeric(12,2)            DEFAULT 0 NOT NULL,
  total_amount     numeric(12,2)            DEFAULT 0 NOT NULL,
  notes            text,
  created_at       timestamp with time zone DEFAULT now() NOT NULL,
  updated_at       timestamp with time zone DEFAULT now() NOT NULL
);

ALTER TABLE public.estimate_items
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.estimate_items
  ADD CONSTRAINT estimate_items_pkey PRIMARY KEY (estimate_item_id);

GRANT ALL ON public.estimate_items TO anon;

GRANT ALL ON public.estimate_items TO authenticated;

GRANT ALL ON public.estimate_items TO service_role;

CREATE INDEX estimate_items_estimate_id_idx ON public.estimate_items (estimate_id);

CREATE INDEX estimate_items_item_order_idx ON public.estimate_items (estimate_id, item_order);

CREATE TABLE public.estimates (
  estimate_id                uuid                     DEFAULT gen_random_uuid() NOT NULL,
  company_id                 uuid                     NOT NULL,
  customer_id                uuid,
  location_id                uuid,
  source_customer_request_id uuid,
  converted_work_order_id    uuid,
  estimate_number            text,
  title                      text                     NOT NULL,
  description                text,
  status                     text                     DEFAULT 'draft'::text NOT NULL,
  priority                   text                     DEFAULT 'medium'::text NOT NULL,
  customer_name              text,
  customer_email             text,
  customer_phone             text,
  site_label                 text,
  service_address            text,
  requested_for              timestamp with time zone,
  valid_until                date,
  subtotal_amount            numeric(12,2)            DEFAULT 0 NOT NULL,
  tax_amount                 numeric(12,2)            DEFAULT 0 NOT NULL,
  total_amount               numeric(12,2)            DEFAULT 0 NOT NULL,
  notes                      text,
  internal_notes             text,
  rejection_reason           text,
  created_by                 uuid                     DEFAULT auth.uid(),
  sent_by                    uuid,
  sent_at                    timestamp with time zone,
  approved_by                uuid,
  approved_at                timestamp with time zone,
  rejected_by                uuid,
  rejected_at                timestamp with time zone,
  converted_at               timestamp with time zone,
  created_at                 timestamp with time zone DEFAULT now() NOT NULL,
  updated_at                 timestamp with time zone DEFAULT now() NOT NULL
);

CREATE POLICY estimate_items_delete_admin_staff ON public.estimate_items
  FOR DELETE
  TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM public.estimates e
  WHERE ((e.estimate_id = estimate_items.estimate_id) AND public.is_company_role(e.company_id, ARRAY['owner'::text, 'admin'::text, 'office_staff'::text])))));

CREATE POLICY estimate_items_insert_admin_staff ON public.estimate_items
  FOR INSERT
  TO authenticated
  WITH CHECK ((EXISTS ( SELECT 1
   FROM public.estimates e
  WHERE ((e.estimate_id = estimate_items.estimate_id) AND public.is_company_role(e.company_id, ARRAY['owner'::text, 'admin'::text, 'office_staff'::text])))));

CREATE POLICY estimate_items_select_admin_staff_viewer ON public.estimate_items
  FOR SELECT
  TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM public.estimates e
  WHERE ((e.estimate_id = estimate_items.estimate_id) AND public.is_company_role(e.company_id, ARRAY['owner'::text, 'admin'::text, 'office_staff'::text, 'viewer'::text])))));

CREATE POLICY estimate_items_update_admin_staff ON public.estimate_items
  FOR UPDATE
  TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM public.estimates e
  WHERE ((e.estimate_id = estimate_items.estimate_id) AND public.is_company_role(e.company_id, ARRAY['owner'::text, 'admin'::text, 'office_staff'::text])))))
  WITH CHECK ((EXISTS ( SELECT 1
   FROM public.estimates e
  WHERE ((e.estimate_id = estimate_items.estimate_id) AND public.is_company_role(e.company_id, ARRAY['owner'::text, 'admin'::text, 'office_staff'::text])))));

ALTER TABLE public.estimates
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.estimates
  ADD CONSTRAINT estimates_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(company_id) ON DELETE CASCADE;

ALTER TABLE public.estimates
  ADD CONSTRAINT estimates_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES public.customers(customer_id) ON DELETE SET NULL;

ALTER TABLE public.estimates
  ADD CONSTRAINT estimates_pkey PRIMARY KEY (estimate_id);

ALTER TABLE public.estimate_items
  ADD CONSTRAINT estimate_items_estimate_id_fkey FOREIGN KEY (estimate_id) REFERENCES public.estimates(estimate_id) ON DELETE CASCADE;

ALTER TABLE public.estimates
  ADD CONSTRAINT estimates_priority_check CHECK (priority = ANY (ARRAY['low'::text, 'medium'::text, 'high'::text, 'urgent'::text]));

ALTER TABLE public.estimates
  ADD CONSTRAINT estimates_source_customer_request_id_fkey FOREIGN KEY (source_customer_request_id) REFERENCES public.customer_requests(customer_request_id) ON DELETE SET NULL;

ALTER TABLE public.estimates
  ADD CONSTRAINT estimates_status_check
    CHECK (status = ANY (ARRAY['draft'::text, 'sent'::text, 'approved'::text, 'rejected'::text, 'converted_to_work_order'::text, 'cancelled'::text]));

GRANT ALL ON public.estimates TO anon;

GRANT ALL ON public.estimates TO authenticated;

GRANT ALL ON public.estimates TO service_role;

CREATE INDEX estimates_created_at_idx ON public.estimates (created_at DESC);

CREATE INDEX estimates_status_idx ON public.estimates (status);

CREATE INDEX estimates_location_id_idx ON public.estimates (location_id);

CREATE INDEX estimates_converted_work_order_id_idx ON public.estimates (converted_work_order_id);

CREATE INDEX estimates_company_id_idx ON public.estimates (company_id);

CREATE INDEX estimates_customer_id_idx ON public.estimates (customer_id);

CREATE INDEX estimates_source_customer_request_id_idx ON public.estimates (source_customer_request_id);

CREATE INDEX estimates_priority_idx ON public.estimates (priority);

CREATE POLICY estimates_insert_admin_staff ON public.estimates
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_company_role(company_id, ARRAY['owner'::text, 'admin'::text, 'office_staff'::text]));

CREATE POLICY estimates_select_admin_staff_viewer ON public.estimates
  FOR SELECT
  TO authenticated
  USING (public.is_company_role(company_id, ARRAY['owner'::text, 'admin'::text, 'office_staff'::text, 'viewer'::text]));

CREATE POLICY estimates_update_admin_staff ON public.estimates
  FOR UPDATE
  TO authenticated
  USING (public.is_company_role(company_id, ARRAY['owner'::text, 'admin'::text, 'office_staff'::text]))
  WITH CHECK (public.is_company_role(company_id, ARRAY['owner'::text, 'admin'::text, 'office_staff'::text]));

CREATE TABLE public.invoice_items (
  invoice_item_id uuid                     DEFAULT gen_random_uuid() NOT NULL,
  company_id      uuid                     NOT NULL,
  invoice_id      uuid                     NOT NULL,
  description     text                     NOT NULL,
  qty             numeric(12,2)            DEFAULT 1 NOT NULL,
  unit_price      numeric(12,2)            DEFAULT 0 NOT NULL,
  tax_rate        numeric(7,4),
  line_subtotal   numeric(12,2)            DEFAULT 0 NOT NULL,
  line_tax        numeric(12,2)            DEFAULT 0 NOT NULL,
  line_total      numeric(12,2)            DEFAULT 0 NOT NULL,
  created_at      timestamp with time zone DEFAULT now() NOT NULL,
  synced_from_wo  boolean                  DEFAULT false NOT NULL,
  work_order_id   uuid,
  uom             text
);

ALTER TABLE public.invoice_items
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.invoice_items
  ADD CONSTRAINT invoice_items_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(company_id) ON DELETE CASCADE;

ALTER TABLE public.invoice_items
  ADD CONSTRAINT invoice_items_pkey PRIMARY KEY (invoice_item_id);

GRANT ALL ON public.invoice_items TO anon;

GRANT ALL ON public.invoice_items TO authenticated;

GRANT ALL ON public.invoice_items TO service_role;

CREATE INDEX idx_invoice_items_invoice ON public.invoice_items (invoice_id);

CREATE INDEX idx_invoice_items_work_order_id ON public.invoice_items (work_order_id);

CREATE TRIGGER trg_invoice_items_after_del
  AFTER DELETE ON public.invoice_items
  FOR EACH ROW
  EXECUTE FUNCTION public.tgr_invoice_items_after();

CREATE TRIGGER trg_invoice_items_after_ins
  AFTER INSERT ON public.invoice_items
  FOR EACH ROW
  EXECUTE FUNCTION public.tgr_invoice_items_after();

CREATE TRIGGER trg_invoice_items_after_upd
  AFTER UPDATE ON public.invoice_items
  FOR EACH ROW
  EXECUTE FUNCTION public.tgr_invoice_items_after();

CREATE TRIGGER trg_invoice_items_calc
  BEFORE INSERT OR UPDATE ON public.invoice_items
  FOR EACH ROW
  EXECUTE FUNCTION public.tgr_invoice_items_calc();

CREATE TRIGGER trg_invoice_items_default_tax_rate
  BEFORE INSERT ON public.invoice_items
  FOR EACH ROW
  EXECUTE FUNCTION public.invoice_items_default_tax_rate();

CREATE TRIGGER trg_protect_invoice_item_pricing
  BEFORE UPDATE ON public.invoice_items
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_invoice_item_pricing();

CREATE TRIGGER trg_recalc_invoice_lines
  BEFORE INSERT OR UPDATE ON public.invoice_items
  FOR EACH ROW
  EXECUTE FUNCTION public.recalc_invoice_lines();

CREATE TRIGGER trg_recalc_invoice_totals
  AFTER INSERT OR DELETE OR UPDATE ON public.invoice_items
  FOR EACH ROW
  EXECUTE FUNCTION public.recalc_invoice_totals();

CREATE TRIGGER trg_update_invoice_totals
  AFTER INSERT OR DELETE OR UPDATE ON public.invoice_items
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_update_invoice_totals();

CREATE POLICY invoice_items_select ON public.invoice_items
  FOR SELECT
  TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM public.company_members m
  WHERE ((m.company_id = invoice_items.company_id) AND (m.user_id = auth.uid())))));

CREATE POLICY invoice_items_select_invoice_admin ON public.invoice_items
  FOR SELECT
  TO authenticated
  USING (public.app_is_company_role(company_id, ARRAY['owner'::text, 'admin'::text, 'office_staff'::text, 'accountant'::text]));

CREATE POLICY invoice_items_write_invoice_admin ON public.invoice_items
  TO authenticated
  USING (public.app_is_company_role(company_id, ARRAY['owner'::text, 'admin'::text, 'office_staff'::text, 'accountant'::text]))
  WITH CHECK (public.app_is_company_role(company_id, ARRAY['owner'::text, 'admin'::text, 'office_staff'::text, 'accountant'::text]));

CREATE TABLE public.invoice_payments (
  payment_id     uuid                     DEFAULT gen_random_uuid() NOT NULL,
  company_id     uuid                     NOT NULL,
  invoice_id     uuid                     NOT NULL,
  amount         numeric                  NOT NULL,
  payment_method text,
  payment_date   date                     DEFAULT CURRENT_DATE NOT NULL,
  notes          text,
  created_at     timestamp with time zone DEFAULT now()
);

ALTER TABLE public.invoice_payments
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.invoice_payments
  ADD CONSTRAINT invoice_payments_pkey PRIMARY KEY (payment_id);

GRANT ALL ON public.invoice_payments TO anon;

GRANT ALL ON public.invoice_payments TO authenticated;

GRANT ALL ON public.invoice_payments TO service_role;

CREATE TRIGGER invoice_payments_recalculate_invoice_state
  AFTER INSERT OR DELETE OR UPDATE ON public.invoice_payments
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_recalculate_invoice_payment_state();

CREATE TRIGGER trg_invoice_payment_status
  AFTER INSERT OR DELETE OR UPDATE ON public.invoice_payments
  FOR EACH ROW
  EXECUTE FUNCTION public.update_invoice_status_after_payment();

CREATE TRIGGER trg_recalculate_invoice_balance_from_payments
  AFTER INSERT OR DELETE OR UPDATE ON public.invoice_payments
  FOR EACH ROW
  EXECUTE FUNCTION public.recalculate_invoice_balance_from_payments();

CREATE TRIGGER trg_update_invoice_status_after_payment
  AFTER INSERT OR DELETE OR UPDATE ON public.invoice_payments
  FOR EACH ROW
  EXECUTE FUNCTION public.update_invoice_status_after_payment();

CREATE TABLE public.invoice_work_orders (
  invoice_work_order_id      uuid                     DEFAULT gen_random_uuid() NOT NULL,
  company_id                 uuid                     NOT NULL,
  invoice_id                 uuid                     NOT NULL,
  work_order_id              uuid                     NOT NULL,
  work_order_number_snapshot text,
  service_address_snapshot   text,
  customer_name_snapshot     text,
  subtotal_snapshot          numeric(12,2)            DEFAULT 0 NOT NULL,
  tax_snapshot               numeric(12,2)            DEFAULT 0 NOT NULL,
  total_snapshot             numeric(12,2)            DEFAULT 0 NOT NULL,
  created_at                 timestamp with time zone DEFAULT now() NOT NULL
);

ALTER TABLE public.invoice_work_orders
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.invoice_work_orders
  ADD CONSTRAINT invoice_work_orders_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(company_id);

ALTER TABLE public.invoice_work_orders
  ADD CONSTRAINT invoice_work_orders_pkey PRIMARY KEY (invoice_work_order_id);

GRANT ALL ON public.invoice_work_orders TO anon;

GRANT ALL ON public.invoice_work_orders TO authenticated;

GRANT ALL ON public.invoice_work_orders TO service_role;

CREATE INDEX idx_invoice_work_orders_invoice_id ON public.invoice_work_orders (invoice_id);

CREATE UNIQUE INDEX ux_invoice_work_orders_invoice_work_order ON public.invoice_work_orders (invoice_id, work_order_id);

CREATE INDEX idx_invoice_work_orders_work_order_id ON public.invoice_work_orders (work_order_id);

CREATE POLICY invoice_work_orders_select_company_members ON public.invoice_work_orders
  FOR SELECT
  TO authenticated
  USING (public.is_company_role(company_id, ARRAY['owner'::text, 'admin'::text, 'office_staff'::text, 'tech'::text]));

CREATE TABLE public.invoices (
  invoice_id       uuid                     DEFAULT gen_random_uuid() NOT NULL,
  company_id       uuid                     NOT NULL,
  work_order_id    uuid,
  invoice_number   text                     NOT NULL,
  status           text                     DEFAULT 'draft'::text NOT NULL,
  currency_code    text                     DEFAULT 'CAD'::text NOT NULL,
  issue_date       date                     DEFAULT (now())::date NOT NULL,
  due_date         date,
  customer_name    text,
  customer_phone   text,
  customer_email   text,
  billing_address  text,
  subtotal         numeric(12,2)            DEFAULT 0 NOT NULL,
  tax_total        numeric(12,2)            DEFAULT 0 NOT NULL,
  total            numeric(12,2)            DEFAULT 0 NOT NULL,
  balance_due      numeric(12,2)            DEFAULT 0 NOT NULL,
  created_at       timestamp with time zone DEFAULT now() NOT NULL,
  updated_at       timestamp with time zone DEFAULT now() NOT NULL,
  invoice_date     date,
  tax_profile_id   uuid,
  tax_name         text,
  tax_rate         numeric(10,4)            DEFAULT 0 NOT NULL,
  notes            text,
  deposit_required numeric,
  invoice_type     text                     DEFAULT 'single'::text NOT NULL,
  period_start     date,
  period_end       date
);

CREATE POLICY invoice_items_insert_owner_admin ON public.invoice_items
  FOR INSERT
  TO authenticated
  WITH CHECK ((EXISTS ( SELECT 1
   FROM (public.invoices inv
     JOIN public.company_members cm ON (((cm.company_id = inv.company_id) AND (cm.user_id = auth.uid()))))
  WHERE ((inv.invoice_id = invoice_items.invoice_id) AND (cm.role = ANY (ARRAY['owner'::text, 'admin'::text]))))));

CREATE POLICY invoice_payments_invoice_admin ON public.invoice_payments
  TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM public.invoices inv
  WHERE
    ((inv.invoice_id = invoice_payments.invoice_id) AND public.app_is_company_role(inv.company_id, ARRAY['owner'::text, 'admin'::text, 'office_staff'::text,
    'accountant'::text])))))
  WITH CHECK ((EXISTS ( SELECT 1
   FROM public.invoices inv
  WHERE
    ((inv.invoice_id = invoice_payments.invoice_id) AND public.app_is_company_role(inv.company_id, ARRAY['owner'::text, 'admin'::text, 'office_staff'::text,
    'accountant'::text])))));

ALTER TABLE public.invoices
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.invoices
  ADD CONSTRAINT invoices_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(company_id) ON DELETE CASCADE;

ALTER TABLE public.invoices
  ADD CONSTRAINT invoices_company_id_invoice_number_key UNIQUE (company_id, invoice_number);

ALTER TABLE public.invoices
  ADD CONSTRAINT invoices_pkey PRIMARY KEY (invoice_id);

ALTER TABLE public.invoice_items
  ADD CONSTRAINT invoice_items_invoice_id_fkey FOREIGN KEY (invoice_id) REFERENCES public.invoices(invoice_id) ON DELETE CASCADE;

ALTER TABLE public.invoice_payments
  ADD CONSTRAINT fk_invoice_payments_invoice FOREIGN KEY (invoice_id) REFERENCES public.invoices(invoice_id) ON DELETE CASCADE;

ALTER TABLE public.invoice_work_orders
  ADD CONSTRAINT invoice_work_orders_invoice_id_fkey FOREIGN KEY (invoice_id) REFERENCES public.invoices(invoice_id) ON DELETE CASCADE;

ALTER TABLE public.invoices
  ADD CONSTRAINT invoices_unique_work_order UNIQUE (work_order_id);

GRANT ALL ON public.invoices TO anon;

GRANT ALL ON public.invoices TO authenticated;

GRANT ALL ON public.invoices TO service_role;

CREATE INDEX idx_invoices_work_order ON public.invoices (work_order_id);

CREATE INDEX idx_invoices_company ON public.invoices (company_id);

CREATE UNIQUE INDEX invoices_one_per_work_order ON public.invoices (company_id, work_order_id)
  WHERE work_order_id IS NOT NULL;

CREATE TRIGGER invoices_set_number
  BEFORE INSERT ON public.invoices
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_set_invoice_number();

CREATE TRIGGER trg_invoices_updated_at
  BEFORE UPDATE ON public.invoices
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE POLICY invoices_delete_admin ON public.invoices
  FOR DELETE
  TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM public.company_members cm
  WHERE ((cm.company_id = invoices.company_id) AND (cm.user_id = auth.uid()) AND (cm.role = ANY (ARRAY['owner'::text, 'admin'::text]))))));

CREATE POLICY invoices_insert_admin ON public.invoices
  FOR INSERT
  TO authenticated
  WITH CHECK ((EXISTS ( SELECT 1
   FROM public.company_members cm
  WHERE ((cm.company_id = invoices.company_id) AND (cm.user_id = auth.uid()) AND (cm.role = ANY (ARRAY['owner'::text, 'admin'::text]))))));

CREATE POLICY invoices_select_by_role ON public.invoices
  FOR SELECT
  TO authenticated
  USING ((public.is_company_role(company_id, ARRAY['owner'::text, 'admin'::text]) OR public.is_company_role(company_id, ARRAY['viewer'::text])));

CREATE POLICY invoices_select_invoice_admin ON public.invoices
  FOR SELECT
  TO authenticated
  USING (public.app_is_company_role(company_id, ARRAY['owner'::text, 'admin'::text, 'office_staff'::text, 'accountant'::text]));

CREATE POLICY invoices_update_admin ON public.invoices
  FOR UPDATE
  TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM public.company_members cm
  WHERE ((cm.company_id = invoices.company_id) AND (cm.user_id = auth.uid()) AND (cm.role = ANY (ARRAY['owner'::text, 'admin'::text]))))))
  WITH CHECK ((EXISTS ( SELECT 1
   FROM public.company_members cm
  WHERE ((cm.company_id = invoices.company_id) AND (cm.user_id = auth.uid()) AND (cm.role = ANY (ARRAY['owner'::text, 'admin'::text]))))));

CREATE POLICY invoices_write_invoice_admin ON public.invoices
  TO authenticated
  USING (public.app_is_company_role(company_id, ARRAY['owner'::text, 'admin'::text, 'office_staff'::text, 'accountant'::text]))
  WITH CHECK (public.app_is_company_role(company_id, ARRAY['owner'::text, 'admin'::text, 'office_staff'::text, 'accountant'::text]));

CREATE POLICY shift_gate_invoices_insert ON public.invoices
  AS RESTRICTIVE
  FOR INSERT
  TO authenticated
  WITH CHECK ((public.has_open_shift(company_id) OR public.is_admin_or_owner(company_id)));

CREATE TABLE public.locations (
  location_id       uuid                     DEFAULT gen_random_uuid() NOT NULL,
  company_id        uuid                     NOT NULL,
  customer_id       uuid,
  location_type     text                     DEFAULT 'other'::text NOT NULL,
  label             text,
  address           text                     NOT NULL,
  created_at        timestamp with time zone DEFAULT now() NOT NULL,
  location_lat      numeric(9,6),
  location_lng      numeric(9,6),
  location_verified boolean                  DEFAULT false NOT NULL,
  geocoded_at       timestamp with time zone
);

ALTER TABLE public.locations
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.locations
  ADD CONSTRAINT locations_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(company_id) ON DELETE CASCADE;

ALTER TABLE public.locations
  ADD CONSTRAINT locations_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES public.customers(customer_id) ON DELETE SET NULL;

ALTER TABLE public.locations
  ADD CONSTRAINT locations_location_type_check
    CHECK (location_type = ANY (ARRAY['apartment'::text, 'house'::text, 'factory'::text, 'commercial'::text, 'office'::text, 'warehouse'::text, 'other'::text]));

ALTER TABLE public.locations
  ADD CONSTRAINT locations_pkey PRIMARY KEY (location_id);

ALTER TABLE public.customer_requests
  ADD CONSTRAINT customer_requests_location_id_fkey FOREIGN KEY (location_id) REFERENCES public.locations(location_id) ON DELETE SET NULL;

ALTER TABLE public.estimates
  ADD CONSTRAINT estimates_location_id_fkey FOREIGN KEY (location_id) REFERENCES public.locations(location_id) ON DELETE SET NULL;

GRANT ALL ON public.locations TO anon;

GRANT ALL ON public.locations TO authenticated;

GRANT ALL ON public.locations TO service_role;

CREATE INDEX locations_company_id_idx ON public.locations (company_id);

CREATE INDEX locations_customer_id_idx ON public.locations (customer_id);

CREATE POLICY locations_delete_owner ON public.locations
  FOR DELETE
  USING ((EXISTS ( SELECT 1
   FROM public.company_members cm
  WHERE ((cm.company_id = locations.company_id) AND (cm.user_id = auth.uid()) AND (cm.role = 'owner'::text)))));

CREATE POLICY locations_read_owner_tech ON public.locations
  FOR SELECT
  USING ((EXISTS ( SELECT 1
   FROM public.company_members cm
  WHERE ((cm.company_id = locations.company_id) AND (cm.user_id = auth.uid()) AND (cm.role = ANY (ARRAY['owner'::text, 'tech'::text]))))));

CREATE POLICY locations_update_owner ON public.locations
  FOR UPDATE
  USING ((EXISTS ( SELECT 1
   FROM public.company_members cm
  WHERE ((cm.company_id = locations.company_id) AND (cm.user_id = auth.uid()) AND (cm.role = 'owner'::text)))))
  WITH CHECK ((EXISTS ( SELECT 1
   FROM public.company_members cm
  WHERE ((cm.company_id = locations.company_id) AND (cm.user_id = auth.uid()) AND (cm.role = 'owner'::text)))));

CREATE POLICY locations_write_owner ON public.locations
  FOR INSERT
  WITH CHECK ((EXISTS ( SELECT 1
   FROM public.company_members cm
  WHERE ((cm.company_id = locations.company_id) AND (cm.user_id = auth.uid()) AND (cm.role = 'owner'::text)))));

CREATE TABLE public.member_pay_rates (
  pay_rate_id    uuid                     DEFAULT gen_random_uuid() NOT NULL,
  company_id     uuid                     NOT NULL,
  user_id        uuid                     NOT NULL,
  hourly_rate    numeric(10,2)            NOT NULL,
  currency_code  text                     DEFAULT 'CAD'::text NOT NULL,
  effective_from date                     DEFAULT CURRENT_DATE NOT NULL,
  effective_to   date,
  created_at     timestamp with time zone DEFAULT now() NOT NULL,
  created_by     uuid
);

ALTER TABLE public.member_pay_rates
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.member_pay_rates
  ADD CONSTRAINT member_pay_rates_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(company_id) ON DELETE CASCADE;

ALTER TABLE public.member_pay_rates
  ADD CONSTRAINT member_pay_rates_effective_dates_valid CHECK (effective_to IS NULL OR effective_to >= effective_from);

ALTER TABLE public.member_pay_rates
  ADD CONSTRAINT member_pay_rates_hourly_rate_positive CHECK (hourly_rate > 0::numeric);

ALTER TABLE public.member_pay_rates
  ADD CONSTRAINT member_pay_rates_pkey PRIMARY KEY (pay_rate_id);

GRANT ALL ON public.member_pay_rates TO anon;

GRANT ALL ON public.member_pay_rates TO authenticated;

GRANT ALL ON public.member_pay_rates TO service_role;

CREATE INDEX idx_member_pay_rates_company_user ON public.member_pay_rates (company_id, user_id);

CREATE INDEX idx_member_pay_rates_effective_from ON public.member_pay_rates (company_id, user_id, effective_from DESC);

CREATE POLICY member_pay_rates_admin_only ON public.member_pay_rates
  TO authenticated
  USING (public.app_is_company_role(company_id, ARRAY['owner'::text, 'admin'::text]))
  WITH CHECK (public.app_is_company_role(company_id, ARRAY['owner'::text, 'admin'::text]));

CREATE TABLE public.member_work_schedules (
  id                   uuid                     DEFAULT gen_random_uuid() NOT NULL,
  company_id           uuid                     NOT NULL,
  user_id              uuid                     NOT NULL,
  day_of_week          integer                  NOT NULL,
  is_working_day       boolean                  DEFAULT true NOT NULL,
  start_time           time without time zone,
  end_time             time without time zone,
  unpaid_break_minutes integer                  DEFAULT 0 NOT NULL,
  timezone             text,
  created_at           timestamp with time zone DEFAULT now() NOT NULL,
  updated_at           timestamp with time zone DEFAULT now() NOT NULL
);

ALTER TABLE public.member_work_schedules
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.member_work_schedules
  ADD CONSTRAINT member_work_schedules_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(company_id) ON DELETE CASCADE;

ALTER TABLE public.member_work_schedules
  ADD CONSTRAINT member_work_schedules_day_of_week_check CHECK (day_of_week >= 0 AND day_of_week <= 6);

ALTER TABLE public.member_work_schedules
  ADD CONSTRAINT member_work_schedules_pkey PRIMARY KEY (id);

ALTER TABLE public.member_work_schedules
  ADD CONSTRAINT member_work_schedules_time_order CHECK (start_time IS NULL OR end_time IS NULL OR end_time > start_time);

ALTER TABLE public.member_work_schedules
  ADD CONSTRAINT member_work_schedules_unique_day UNIQUE (company_id, user_id, day_of_week);

ALTER TABLE public.member_work_schedules
  ADD CONSTRAINT member_work_schedules_unpaid_break_minutes_check CHECK (unpaid_break_minutes >= 0);

ALTER TABLE public.member_work_schedules
  ADD CONSTRAINT member_work_schedules_working_day_times_required CHECK (is_working_day = false OR start_time IS NOT NULL AND end_time IS NOT NULL);

GRANT ALL ON public.member_work_schedules TO anon;

GRANT ALL ON public.member_work_schedules TO authenticated;

GRANT ALL ON public.member_work_schedules TO service_role;

CREATE INDEX member_work_schedules_company_user_idx ON public.member_work_schedules (company_id, user_id);

CREATE POLICY member_work_schedules_admin_only ON public.member_work_schedules
  TO authenticated
  USING (public.app_is_company_role(company_id, ARRAY['owner'::text, 'admin'::text]))
  WITH CHECK (public.app_is_company_role(company_id, ARRAY['owner'::text, 'admin'::text]));

CREATE POLICY member_work_schedules_select_own ON public.member_work_schedules
  FOR SELECT
  TO authenticated
  USING (((user_id = auth.uid()) AND public.app_is_company_member(company_id)));

CREATE TABLE public.partner_technical_service_report_photos (
  photo_id                            uuid                     DEFAULT gen_random_uuid() NOT NULL,
  partner_technical_service_report_id uuid                     NOT NULL,
  partner_assignment_id               uuid                     NOT NULL,
  company_id                          uuid                     NOT NULL,
  partner_company_id                  uuid                     NOT NULL,
  uploaded_by                         uuid                     NOT NULL,
  category                            text                     NOT NULL,
  file_url                            text                     NOT NULL,
  caption                             text,
  created_at                          timestamp with time zone DEFAULT now() NOT NULL
);

ALTER TABLE public.partner_technical_service_report_photos
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.partner_technical_service_report_photos
  ADD CONSTRAINT partner_technical_service_report_photos_category_check
    CHECK (category = ANY (ARRAY['before'::text, 'during'::text, 'after'::text, 'issue'::text, 'material'::text, 'other'::text]));

ALTER TABLE public.partner_technical_service_report_photos
  ADD CONSTRAINT partner_technical_service_report_photos_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(company_id) ON DELETE CASCADE;

ALTER TABLE public.partner_technical_service_report_photos
  ADD CONSTRAINT partner_technical_service_report_photos_partner_company_id_fkey FOREIGN KEY (partner_company_id) REFERENCES public.companies(company_id) ON DELETE CASCADE;

ALTER TABLE public.partner_technical_service_report_photos
  ADD CONSTRAINT partner_technical_service_report_photos_pkey PRIMARY KEY (photo_id);

ALTER TABLE public.partner_technical_service_report_photos
  ADD CONSTRAINT partner_technical_service_report_photos_uploaded_by_fkey FOREIGN KEY (uploaded_by) REFERENCES auth.users(id);

GRANT ALL ON public.partner_technical_service_report_photos TO anon;

GRANT ALL ON public.partner_technical_service_report_photos TO authenticated;

GRANT ALL ON public.partner_technical_service_report_photos TO service_role;

CREATE INDEX idx_partner_tsr_photos_report ON public.partner_technical_service_report_photos (partner_technical_service_report_id);

CREATE INDEX idx_partner_tsr_photos_assignment ON public.partner_technical_service_report_photos (partner_assignment_id);

CREATE INDEX idx_partner_tsr_photos_partner_company ON public.partner_technical_service_report_photos (partner_company_id);

CREATE POLICY partner_tsr_photos_select_members ON public.partner_technical_service_report_photos
  FOR SELECT
  TO authenticated
  USING ((public.app_is_company_member(company_id) OR public.app_is_company_member(partner_company_id)));

CREATE TABLE public.partner_technical_service_reports (
  partner_technical_service_report_id uuid                     DEFAULT gen_random_uuid() NOT NULL,
  partner_assignment_id               uuid                     NOT NULL,
  company_id                          uuid                     NOT NULL,
  partner_company_id                  uuid                     NOT NULL,
  work_order_id                       uuid                     NOT NULL,
  report_number                       text,
  status                              text                     DEFAULT 'draft'::text NOT NULL,
  service_type                        text,
  site_name                           text,
  city                                text,
  contact_name                        text,
  service_area                        text,
  system_serviced                     text,
  external_ticket_number              text,
  initial_operating_condition         text,
  reported_alarm_failure_or_event     text,
  work_performed                      text,
  diagnosis_cause                     text,
  corrective_actions_solution         text,
  final_operating_condition           text,
  materials_tools_spare_parts         text,
  observations_recommendations        text,
  started_at                          timestamp with time zone,
  completed_at                        timestamp with time zone,
  performed_by                        uuid,
  received_by_name                    text,
  has_pending_items                   boolean                  DEFAULT false,
  pending_items_notes                 text,
  submitted_at                        timestamp with time zone,
  approved_at                         timestamp with time zone,
  rejected_at                         timestamp with time zone,
  rejection_reason                    text,
  created_by                          uuid,
  updated_by                          uuid,
  created_at                          timestamp with time zone DEFAULT now() NOT NULL,
  updated_at                          timestamp with time zone DEFAULT now() NOT NULL
);

ALTER TABLE public.partner_technical_service_reports
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.partner_technical_service_reports
  ADD CONSTRAINT partner_technical_service_reports_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(company_id) ON DELETE CASCADE;

ALTER TABLE public.partner_technical_service_reports
  ADD CONSTRAINT partner_technical_service_reports_company_match CHECK (company_id <> partner_company_id);

ALTER TABLE public.partner_technical_service_reports
  ADD CONSTRAINT partner_technical_service_reports_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id);

ALTER TABLE public.partner_technical_service_reports
  ADD CONSTRAINT partner_technical_service_reports_partner_company_id_fkey FOREIGN KEY (partner_company_id) REFERENCES public.companies(company_id) ON DELETE CASCADE;

ALTER TABLE public.partner_technical_service_reports
  ADD CONSTRAINT partner_technical_service_reports_performed_by_fkey FOREIGN KEY (performed_by) REFERENCES auth.users(id);

ALTER TABLE public.partner_technical_service_reports
  ADD CONSTRAINT partner_technical_service_reports_pkey PRIMARY KEY (partner_technical_service_report_id);

ALTER TABLE public.partner_technical_service_report_photos
  ADD CONSTRAINT partner_technical_service_rep_partner_technical_service_re_fkey FOREIGN KEY (partner_technical_service_report_id)
    REFERENCES public.partner_technical_service_reports(partner_technical_service_report_id) ON DELETE CASCADE;

ALTER TABLE public.partner_technical_service_reports
  ADD CONSTRAINT partner_technical_service_reports_service_type_check
    CHECK
    (service_type IS NULL OR (service_type = ANY (ARRAY['preventive_maintenance'::text, 'corrective_maintenance'::text, 'technical_assistance'::text,
    'emergency_attention'::text])));

ALTER TABLE public.partner_technical_service_reports
  ADD CONSTRAINT partner_technical_service_reports_status_check CHECK (status = ANY (ARRAY['draft'::text, 'submitted'::text, 'approved'::text, 'rejected'::text]));

ALTER TABLE public.partner_technical_service_reports
  ADD CONSTRAINT partner_technical_service_reports_time_check CHECK (started_at IS NULL OR completed_at IS NULL OR completed_at >= started_at);

ALTER TABLE public.partner_technical_service_reports
  ADD CONSTRAINT partner_technical_service_reports_unique_assignment UNIQUE (partner_assignment_id);

ALTER TABLE public.partner_technical_service_reports
  ADD CONSTRAINT partner_technical_service_reports_updated_by_fkey FOREIGN KEY (updated_by) REFERENCES auth.users(id);

GRANT ALL ON public.partner_technical_service_reports TO anon;

GRANT ALL ON public.partner_technical_service_reports TO authenticated;

GRANT ALL ON public.partner_technical_service_reports TO service_role;

CREATE INDEX idx_partner_tsr_status ON public.partner_technical_service_reports (status);

CREATE INDEX idx_partner_tsr_work_order ON public.partner_technical_service_reports (work_order_id);

CREATE INDEX idx_partner_tsr_partner_company ON public.partner_technical_service_reports (partner_company_id);

CREATE INDEX idx_partner_tsr_provider_company ON public.partner_technical_service_reports (company_id);

CREATE INDEX idx_partner_tsr_assignment ON public.partner_technical_service_reports (partner_assignment_id);

CREATE POLICY partner_tsr_select_members ON public.partner_technical_service_reports
  FOR SELECT
  TO authenticated
  USING ((public.app_is_company_member(company_id) OR public.app_is_company_member(partner_company_id)));

CREATE TABLE public.payments (
  payment_id    uuid                     DEFAULT gen_random_uuid() NOT NULL,
  company_id    uuid                     NOT NULL,
  invoice_id    uuid                     NOT NULL,
  amount        numeric(12,2)            NOT NULL,
  currency_code text                     NOT NULL,
  method        text                     NOT NULL,
  reference     text,
  paid_at       timestamp with time zone DEFAULT now() NOT NULL,
  created_at    timestamp with time zone DEFAULT now() NOT NULL
);

ALTER TABLE public.payments
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.payments
  ADD CONSTRAINT payments_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(company_id) ON DELETE CASCADE;

ALTER TABLE public.payments
  ADD CONSTRAINT payments_invoice_id_fkey FOREIGN KEY (invoice_id) REFERENCES public.invoices(invoice_id) ON DELETE CASCADE;

ALTER TABLE public.payments
  ADD CONSTRAINT payments_pkey PRIMARY KEY (payment_id);

GRANT ALL ON public.payments TO anon;

GRANT ALL ON public.payments TO authenticated;

GRANT ALL ON public.payments TO service_role;

CREATE INDEX idx_payments_invoice ON public.payments (invoice_id);

CREATE TRIGGER trg_payments_after_del
  AFTER DELETE ON public.payments
  FOR EACH ROW
  EXECUTE FUNCTION public.tgr_payments_after();

CREATE TRIGGER trg_payments_after_ins
  AFTER INSERT ON public.payments
  FOR EACH ROW
  EXECUTE FUNCTION public.tgr_payments_after();

CREATE POLICY payments_rw_own ON public.payments
  USING ((company_id = public.current_company_id()))
  WITH CHECK ((company_id = public.current_company_id()));

CREATE TABLE public.profiles (
  user_id    uuid                     NOT NULL,
  company_id uuid,
  role       text                     DEFAULT 'client_admin'::text NOT NULL,
  full_name  text,
  language   text                     DEFAULT 'en'::text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);

ALTER TABLE public.profiles
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(company_id) ON DELETE CASCADE;

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_pkey PRIMARY KEY (user_id);

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

GRANT ALL ON public.profiles TO anon;

GRANT ALL ON public.profiles TO authenticated;

GRANT ALL ON public.profiles TO service_role;

CREATE INDEX idx_profiles_company ON public.profiles (company_id);

CREATE POLICY profiles_insert_own ON public.profiles
  FOR INSERT
  WITH CHECK ((user_id = auth.uid()));

CREATE POLICY profiles_select_own ON public.profiles
  FOR SELECT
  USING ((user_id = auth.uid()));

CREATE POLICY profiles_update_own ON public.profiles
  FOR UPDATE
  USING ((user_id = auth.uid()))
  WITH CHECK ((user_id = auth.uid()));

CREATE TABLE public.service_catalog_items (
  service_catalog_item_id uuid                     DEFAULT gen_random_uuid() NOT NULL,
  company_id              uuid                     NOT NULL,
  name                    text                     NOT NULL,
  description             text,
  uom                     text                     DEFAULT 'each'::text NOT NULL,
  unit_price              numeric(12,2),
  taxable                 boolean                  DEFAULT true NOT NULL,
  active                  boolean                  DEFAULT true NOT NULL,
  created_at              timestamp with time zone DEFAULT now() NOT NULL,
  updated_at              timestamp with time zone DEFAULT now() NOT NULL
);

ALTER TABLE public.service_catalog_items
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.service_catalog_items
  ADD CONSTRAINT service_catalog_items_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(company_id) ON DELETE CASCADE;

ALTER TABLE public.service_catalog_items
  ADD CONSTRAINT service_catalog_items_name_not_empty CHECK (length(TRIM(BOTH FROM name)) > 0);

ALTER TABLE public.service_catalog_items
  ADD CONSTRAINT service_catalog_items_pkey PRIMARY KEY (service_catalog_item_id);

ALTER TABLE public.service_catalog_items
  ADD CONSTRAINT service_catalog_items_unit_price_non_negative CHECK (unit_price IS NULL OR unit_price >= 0::numeric);

ALTER TABLE public.service_catalog_items
  ADD CONSTRAINT service_catalog_items_uom_not_empty CHECK (length(TRIM(BOTH FROM uom)) > 0);

GRANT ALL ON public.service_catalog_items TO anon;

GRANT ALL ON public.service_catalog_items TO authenticated;

GRANT ALL ON public.service_catalog_items TO service_role;

CREATE INDEX service_catalog_items_company_active_name_idx ON public.service_catalog_items (company_id, active, name);

CREATE POLICY service_catalog_items_insert_admin ON public.service_catalog_items
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_company_role(company_id, ARRAY['owner'::text, 'admin'::text, 'office_staff'::text]));

CREATE POLICY service_catalog_items_select_company ON public.service_catalog_items
  FOR SELECT
  TO authenticated
  USING (public.is_company_member(company_id));

CREATE POLICY service_catalog_items_update_admin ON public.service_catalog_items
  FOR UPDATE
  TO authenticated
  USING (public.is_company_role(company_id, ARRAY['owner'::text, 'admin'::text, 'office_staff'::text]))
  WITH CHECK (public.is_company_role(company_id, ARRAY['owner'::text, 'admin'::text, 'office_staff'::text]));

CREATE TABLE public.shifts (
  shift_id     uuid                     DEFAULT gen_random_uuid() NOT NULL,
  company_id   uuid                     NOT NULL,
  user_id      uuid                     NOT NULL,
  check_in_at  timestamp with time zone DEFAULT now() NOT NULL,
  check_out_at timestamp with time zone,
  note         text,
  created_at   timestamp with time zone DEFAULT now() NOT NULL
);

CREATE POLICY invoice_items_delete ON public.invoice_items
  FOR DELETE
  TO authenticated
  USING (((EXISTS ( SELECT 1
   FROM public.company_members m
  WHERE ((m.company_id = invoice_items.company_id) AND (m.user_id = auth.uid())))) AND (EXISTS ( SELECT 1
   FROM public.shifts s
  WHERE ((s.company_id = invoice_items.company_id) AND (s.user_id = auth.uid()) AND (s.check_out_at IS NULL))))));

CREATE POLICY invoice_items_delete_admin ON public.invoice_items
  FOR DELETE
  TO authenticated
  USING (((EXISTS ( SELECT 1
   FROM (public.invoices i
     JOIN public.company_members cm ON ((cm.company_id = i.company_id)))
  WHERE ((i.invoice_id = invoice_items.invoice_id) AND (cm.user_id = auth.uid()) AND (cm.role = ANY (ARRAY['owner'::text, 'admin'::text]))))) AND (EXISTS ( SELECT 1
   FROM public.shifts s
  WHERE ((s.company_id = invoice_items.company_id) AND (s.user_id = auth.uid()) AND (s.check_out_at IS NULL))))));

CREATE POLICY invoice_items_insert ON public.invoice_items
  FOR INSERT
  TO authenticated
  WITH CHECK (((EXISTS ( SELECT 1
   FROM public.company_members m
  WHERE ((m.company_id = invoice_items.company_id) AND (m.user_id = auth.uid())))) AND (EXISTS ( SELECT 1
   FROM public.shifts s
  WHERE ((s.company_id = invoice_items.company_id) AND (s.user_id = auth.uid()) AND (s.check_out_at IS NULL))))));

CREATE POLICY invoice_items_insert_admin ON public.invoice_items
  FOR INSERT
  TO authenticated
  WITH CHECK (((EXISTS ( SELECT 1
   FROM (public.invoices i
     JOIN public.company_members cm ON ((cm.company_id = i.company_id)))
  WHERE ((i.invoice_id = invoice_items.invoice_id) AND (cm.user_id = auth.uid()) AND (cm.role = ANY (ARRAY['owner'::text, 'admin'::text]))))) AND (EXISTS ( SELECT 1
   FROM public.shifts s
  WHERE ((s.company_id = invoice_items.company_id) AND (s.user_id = auth.uid()) AND (s.check_out_at IS NULL))))));

CREATE POLICY invoice_items_update ON public.invoice_items
  FOR UPDATE
  TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM public.company_members m
  WHERE ((m.company_id = invoice_items.company_id) AND (m.user_id = auth.uid())))))
  WITH CHECK (((EXISTS ( SELECT 1
   FROM public.company_members m
  WHERE ((m.company_id = invoice_items.company_id) AND (m.user_id = auth.uid())))) AND (EXISTS ( SELECT 1
   FROM public.shifts s
  WHERE ((s.company_id = invoice_items.company_id) AND (s.user_id = auth.uid()) AND (s.check_out_at IS NULL))))));

CREATE POLICY invoice_items_update_admin ON public.invoice_items
  FOR UPDATE
  TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM (public.invoices i
     JOIN public.company_members cm ON ((cm.company_id = i.company_id)))
  WHERE ((i.invoice_id = invoice_items.invoice_id) AND (cm.user_id = auth.uid()) AND (cm.role = ANY (ARRAY['owner'::text, 'admin'::text]))))))
  WITH CHECK (((EXISTS ( SELECT 1
   FROM (public.invoices i
     JOIN public.company_members cm ON ((cm.company_id = i.company_id)))
  WHERE ((i.invoice_id = invoice_items.invoice_id) AND (cm.user_id = auth.uid()) AND (cm.role = ANY (ARRAY['owner'::text, 'admin'::text]))))) AND (EXISTS ( SELECT 1
   FROM public.shifts s
  WHERE ((s.company_id = invoice_items.company_id) AND (s.user_id = auth.uid()) AND (s.check_out_at IS NULL))))));

ALTER TABLE public.shifts
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.shifts
  ADD CONSTRAINT shifts_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(company_id) ON DELETE CASCADE;

ALTER TABLE public.shifts
  ADD CONSTRAINT shifts_pkey PRIMARY KEY (shift_id);

ALTER TABLE public.employee_payment_period_shifts
  ADD CONSTRAINT employee_payment_period_shifts_shift_id_fkey FOREIGN KEY (shift_id) REFERENCES public.shifts(shift_id) ON DELETE RESTRICT;

ALTER TABLE public.employee_shift_corrections
  ADD CONSTRAINT employee_shift_corrections_shift_id_fkey FOREIGN KEY (shift_id) REFERENCES public.shifts(shift_id) ON DELETE RESTRICT;

ALTER TABLE public.shifts
  ADD CONSTRAINT shifts_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

GRANT ALL ON public.shifts TO anon;

GRANT ALL ON public.shifts TO authenticated;

GRANT ALL ON public.shifts TO service_role;

CREATE UNIQUE INDEX shifts_one_open_per_user_company ON public.shifts (company_id, user_id)
  WHERE check_out_at IS NULL;

CREATE UNIQUE INDEX uniq_open_shift_per_user_company ON public.shifts (company_id, user_id)
  WHERE check_out_at IS NULL;

CREATE UNIQUE INDEX shifts_one_open_per_user_idx ON public.shifts (user_id)
  WHERE check_out_at IS NULL;

CREATE POLICY shifts_admin_close_company_shifts ON public.shifts
  FOR UPDATE
  TO authenticated
  USING (public.is_company_role(company_id, ARRAY['owner'::text, 'admin'::text, 'office_staff'::text]))
  WITH CHECK (public.is_company_role(company_id, ARRAY['owner'::text, 'admin'::text, 'office_staff'::text]));

CREATE POLICY shifts_insert_own_member ON public.shifts
  FOR INSERT
  TO authenticated
  WITH CHECK (((user_id = auth.uid()) AND public.app_is_company_member(company_id)));

CREATE POLICY shifts_insert_self_member ON public.shifts
  FOR INSERT
  TO authenticated
  WITH CHECK (((user_id = auth.uid()) AND (EXISTS ( SELECT 1
   FROM public.company_members cm
  WHERE ((cm.company_id = shifts.company_id) AND (cm.user_id = auth.uid()) AND (cm.role = ANY (ARRAY['owner'::text, 'admin'::text, 'tech'::text])))))));

CREATE POLICY shifts_select_by_role ON public.shifts
  FOR SELECT
  TO authenticated
  USING ((public.is_company_role(company_id, ARRAY['owner'::text, 'admin'::text]) OR (public.is_company_role(company_id, ARRAY['tech'::text]) AND (user_id = auth.uid()))));

CREATE POLICY shifts_select_secure ON public.shifts
  FOR SELECT
  TO authenticated
  USING (((user_id = auth.uid()) OR public.app_is_company_role(company_id, ARRAY['owner'::text, 'admin'::text])));

CREATE POLICY shifts_update_own ON public.shifts
  FOR UPDATE
  TO authenticated
  USING (((user_id = auth.uid()) AND public.app_is_company_member(company_id)))
  WITH CHECK (((user_id = auth.uid()) AND public.app_is_company_member(company_id)));

CREATE POLICY shifts_update_self_or_claim ON public.shifts
  FOR UPDATE
  TO authenticated
  USING (((user_id = auth.uid()) OR ((user_id IS NULL) AND (EXISTS ( SELECT 1
   FROM public.company_members cm
  WHERE ((cm.company_id = shifts.company_id) AND (cm.user_id = auth.uid()) AND (cm.role = ANY (ARRAY['owner'::text, 'admin'::text, 'tech'::text]))))))))
  WITH CHECK (((user_id = auth.uid()) AND (EXISTS ( SELECT 1
   FROM public.company_members cm
  WHERE ((cm.company_id = shifts.company_id) AND (cm.user_id = auth.uid()) AND (cm.role = ANY (ARRAY['owner'::text, 'admin'::text, 'tech'::text])))))));

CREATE TABLE public.tax_profiles (
  tax_profile_id uuid                     DEFAULT gen_random_uuid() NOT NULL,
  company_id     uuid                     NOT NULL,
  tax_name       text                     NOT NULL,
  rate           numeric(7,4)             NOT NULL,
  is_default     boolean                  DEFAULT false NOT NULL,
  created_at     timestamp with time zone DEFAULT now() NOT NULL
);

ALTER TABLE public.tax_profiles
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.tax_profiles
  ADD CONSTRAINT tax_profiles_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(company_id) ON DELETE CASCADE;

ALTER TABLE public.tax_profiles
  ADD CONSTRAINT tax_profiles_pkey PRIMARY KEY (tax_profile_id);

ALTER TABLE public.invoices
  ADD CONSTRAINT invoices_tax_profile_id_fkey FOREIGN KEY (tax_profile_id) REFERENCES public.tax_profiles(tax_profile_id) ON DELETE SET NULL;

GRANT ALL ON public.tax_profiles TO anon;

GRANT ALL ON public.tax_profiles TO authenticated;

GRANT ALL ON public.tax_profiles TO service_role;

CREATE INDEX idx_tax_profiles_company ON public.tax_profiles (company_id);

CREATE POLICY tax_profiles_rw_own ON public.tax_profiles
  USING ((company_id = public.current_company_id()))
  WITH CHECK ((company_id = public.current_company_id()));

CREATE POLICY tax_profiles_select_invoice_admin ON public.tax_profiles
  FOR SELECT
  TO authenticated
  USING (public.app_is_company_role(company_id, ARRAY['owner'::text, 'admin'::text, 'office_staff'::text, 'accountant'::text]));

CREATE POLICY tax_profiles_write_admin ON public.tax_profiles
  TO authenticated
  USING (public.app_is_company_role(company_id, ARRAY['owner'::text, 'admin'::text]))
  WITH CHECK (public.app_is_company_role(company_id, ARRAY['owner'::text, 'admin'::text]));

CREATE TABLE public.work_order_audit (
  audit_id      uuid                     DEFAULT gen_random_uuid() NOT NULL,
  work_order_id uuid                     NOT NULL,
  company_id    uuid                     NOT NULL,
  changed_by    uuid,
  action_type   text                     NOT NULL,
  old_data      jsonb,
  new_data      jsonb,
  changed_at    timestamp with time zone DEFAULT now() NOT NULL
);

ALTER TABLE public.work_order_audit
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.work_order_audit
  ADD CONSTRAINT work_order_audit_pkey PRIMARY KEY (audit_id);

GRANT ALL ON public.work_order_audit TO anon;

GRANT ALL ON public.work_order_audit TO authenticated;

GRANT ALL ON public.work_order_audit TO service_role;

CREATE POLICY "Company members can view audit" ON public.work_order_audit
  FOR SELECT
  USING ((company_id IN ( SELECT company_members.company_id
   FROM public.company_members
  WHERE (company_members.user_id = auth.uid()))));

CREATE TABLE public.work_order_check_ins (
  check_in_id         uuid                     DEFAULT gen_random_uuid() NOT NULL,
  company_id          uuid                     NOT NULL,
  work_order_id       uuid                     NOT NULL,
  user_id             uuid                     NOT NULL,
  check_in_at         timestamp with time zone DEFAULT now() NOT NULL,
  check_in_lat        numeric(9,6),
  check_in_lng        numeric(9,6),
  check_in_accuracy_m integer,
  location_lat        numeric(9,6),
  location_lng        numeric(9,6),
  distance_to_site_m  integer,
  geofence_status     text                     NOT NULL,
  policy_applied      text                     NOT NULL,
  override_used       boolean                  DEFAULT false NOT NULL,
  location_verified   boolean                  DEFAULT false NOT NULL,
  created_at          timestamp with time zone DEFAULT now() NOT NULL,
  check_out_at        timestamp with time zone
);

ALTER TABLE public.work_order_check_ins
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.work_order_check_ins
  ADD CONSTRAINT work_order_check_ins_geofence_status_check
    CHECK (geofence_status = ANY (ARRAY['inside'::text, 'outside'::text, 'override'::text, 'location_unverified'::text, 'gps_unavailable'::text, 'not_required'::text]));

ALTER TABLE public.work_order_check_ins
  ADD CONSTRAINT work_order_check_ins_pkey PRIMARY KEY (check_in_id);

GRANT ALL ON public.work_order_check_ins TO anon;

GRANT ALL ON public.work_order_check_ins TO authenticated;

GRANT ALL ON public.work_order_check_ins TO service_role;

CREATE INDEX idx_work_order_check_ins_company ON public.work_order_check_ins (company_id);

CREATE INDEX idx_work_order_check_ins_time ON public.work_order_check_ins (check_in_at DESC);

CREATE INDEX idx_work_order_check_ins_user ON public.work_order_check_ins (user_id);

CREATE INDEX idx_work_order_check_ins_work_order ON public.work_order_check_ins (work_order_id);

CREATE POLICY work_order_check_ins_insert_own_member ON public.work_order_check_ins
  FOR INSERT
  TO authenticated
  WITH CHECK (((user_id = auth.uid()) AND public.app_is_company_member(company_id)));

CREATE POLICY work_order_check_ins_select_secure ON public.work_order_check_ins
  FOR SELECT
  TO authenticated
  USING (((user_id = auth.uid()) OR public.app_is_company_role(company_id, ARRAY['owner'::text, 'admin'::text])));

CREATE POLICY work_order_check_ins_update_own_or_admin ON public.work_order_check_ins
  FOR UPDATE
  TO authenticated
  USING (((user_id = auth.uid()) OR public.app_is_company_role(company_id, ARRAY['owner'::text, 'admin'::text])))
  WITH CHECK (((user_id = auth.uid()) OR public.app_is_company_role(company_id, ARRAY['owner'::text, 'admin'::text])));

CREATE TABLE public.work_order_child_links (
  link_id              uuid                     DEFAULT gen_random_uuid() NOT NULL,
  parent_work_order_id uuid                     NOT NULL,
  child_work_order_id  uuid                     NOT NULL,
  parent_company_id    uuid                     NOT NULL,
  child_company_id     uuid                     NOT NULL,
  relationship_id      uuid,
  status               text                     DEFAULT 'active'::text NOT NULL,
  created_by           uuid,
  cancelled_by         uuid,
  cancelled_at         timestamp with time zone,
  created_at           timestamp with time zone DEFAULT now() NOT NULL,
  updated_at           timestamp with time zone DEFAULT now() NOT NULL
);

ALTER TABLE public.work_order_child_links
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.work_order_child_links
  ADD CONSTRAINT work_order_child_links_cancelled_by_fkey FOREIGN KEY (cancelled_by) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE public.work_order_child_links
  ADD CONSTRAINT work_order_child_links_child_company_id_fkey FOREIGN KEY (child_company_id) REFERENCES public.companies(company_id) ON DELETE CASCADE;

ALTER TABLE public.work_order_child_links
  ADD CONSTRAINT work_order_child_links_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE public.work_order_child_links
  ADD CONSTRAINT work_order_child_links_no_self_company CHECK (parent_company_id <> child_company_id);

ALTER TABLE public.work_order_child_links
  ADD CONSTRAINT work_order_child_links_no_self_work_order CHECK (parent_work_order_id <> child_work_order_id);

ALTER TABLE public.work_order_child_links
  ADD CONSTRAINT work_order_child_links_parent_company_id_fkey FOREIGN KEY (parent_company_id) REFERENCES public.companies(company_id) ON DELETE CASCADE;

ALTER TABLE public.work_order_child_links
  ADD CONSTRAINT work_order_child_links_pkey PRIMARY KEY (link_id);

ALTER TABLE public.work_order_child_links
  ADD CONSTRAINT work_order_child_links_relationship_id_fkey FOREIGN KEY (relationship_id) REFERENCES public.company_relationships(relationship_id) ON DELETE SET NULL;

ALTER TABLE public.work_order_child_links
  ADD CONSTRAINT work_order_child_links_status_check CHECK (status = ANY (ARRAY['active'::text, 'cancelled'::text]));

ALTER TABLE public.work_order_child_links
  ADD CONSTRAINT work_order_child_links_unique_child UNIQUE (child_work_order_id);

ALTER TABLE public.work_order_child_links
  ADD CONSTRAINT work_order_child_links_unique_parent_child UNIQUE (parent_work_order_id, child_work_order_id);

GRANT ALL ON public.work_order_child_links TO anon;

GRANT ALL ON public.work_order_child_links TO authenticated;

GRANT ALL ON public.work_order_child_links TO service_role;

CREATE INDEX work_order_child_links_child_company_idx ON public.work_order_child_links (child_company_id);

CREATE INDEX work_order_child_links_parent_company_idx ON public.work_order_child_links (parent_company_id);

CREATE INDEX work_order_child_links_child_work_order_idx ON public.work_order_child_links (child_work_order_id);

CREATE INDEX work_order_child_links_parent_work_order_idx ON public.work_order_child_links (parent_work_order_id);

CREATE TRIGGER set_work_order_child_links_updated_at
  BEFORE UPDATE ON public.work_order_child_links
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE POLICY work_order_child_links_insert_parent_admin ON public.work_order_child_links
  FOR INSERT
  WITH CHECK (public.is_company_role(parent_company_id, ARRAY['owner'::text, 'admin'::text, 'office_staff'::text]));

CREATE POLICY work_order_child_links_select_company_members ON public.work_order_child_links
  FOR SELECT
  USING
    ((public.is_company_role(parent_company_id, ARRAY['owner'::text, 'admin'::text, 'office_staff'::text, 'viewer'::text, 'tech'::text]) OR public.is_company_role(child_company_id,
    ARRAY['owner'::text, 'admin'::text, 'office_staff'::text, 'viewer'::text, 'tech'::text])));

CREATE POLICY work_order_child_links_update_parent_admin ON public.work_order_child_links
  FOR UPDATE
  USING (public.is_company_role(parent_company_id, ARRAY['owner'::text, 'admin'::text, 'office_staff'::text]))
  WITH CHECK (public.is_company_role(parent_company_id, ARRAY['owner'::text, 'admin'::text, 'office_staff'::text]));

CREATE TABLE public.work_order_comments (
  comment_id    uuid                     DEFAULT gen_random_uuid() NOT NULL,
  company_id    uuid                     DEFAULT public.current_company_id() NOT NULL,
  work_order_id uuid                     NOT NULL,
  user_id       uuid                     DEFAULT auth.uid() NOT NULL,
  comment       text                     NOT NULL,
  created_at    timestamp with time zone DEFAULT now() NOT NULL
);

ALTER TABLE public.work_order_comments
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.work_order_comments
  ADD CONSTRAINT work_order_comments_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(company_id) ON DELETE CASCADE;

ALTER TABLE public.work_order_comments
  ADD CONSTRAINT work_order_comments_pkey PRIMARY KEY (comment_id);

ALTER TABLE public.work_order_comments
  ADD CONSTRAINT work_order_comments_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE RESTRICT;

GRANT ALL ON public.work_order_comments TO anon;

GRANT ALL ON public.work_order_comments TO authenticated;

GRANT ALL ON public.work_order_comments TO service_role;

CREATE INDEX idx_work_order_comments_company ON public.work_order_comments (company_id);

CREATE INDEX idx_work_order_comments_work_order ON public.work_order_comments (work_order_id);

CREATE INDEX idx_woc_work_order_created_at ON public.work_order_comments (work_order_id, created_at DESC);

CREATE TRIGGER trg_set_comment_company_id
  BEFORE INSERT ON public.work_order_comments
  FOR EACH ROW
  EXECUTE FUNCTION public.set_comment_company_id();

CREATE TRIGGER woc_set_company_id
  BEFORE INSERT ON public.work_order_comments
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_woc_set_company_id();

CREATE POLICY shift_gate_work_order_comments_insert ON public.work_order_comments
  AS RESTRICTIVE
  FOR INSERT
  TO authenticated
  WITH CHECK ((public.has_open_shift(company_id) OR public.is_admin_or_owner(company_id)));

CREATE TABLE public.work_order_items (
  item_id         uuid                     DEFAULT gen_random_uuid() NOT NULL,
  company_id      uuid                     NOT NULL,
  work_order_id   uuid                     NOT NULL,
  item_type       text                     DEFAULT 'service'::text,
  description     text                     NOT NULL,
  quantity        numeric                  DEFAULT 1 NOT NULL,
  unit_price      numeric                  DEFAULT 0 NOT NULL,
  line_total      numeric                  DEFAULT 0 NOT NULL,
  taxable         boolean                  DEFAULT true NOT NULL,
  created_at      timestamp with time zone DEFAULT now() NOT NULL,
  uom             text,
  qty_planned     numeric,
  qty_done        numeric,
  tech_note       text,
  pricing_status  text,
  catalog_item_id uuid,
  pending_pricing boolean                  DEFAULT false NOT NULL
);

ALTER TABLE public.work_order_items
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.work_order_items
  ADD CONSTRAINT work_order_items_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(company_id) ON DELETE CASCADE;

ALTER TABLE public.work_order_items
  ADD CONSTRAINT work_order_items_pkey PRIMARY KEY (item_id);

GRANT ALL ON public.work_order_items TO anon;

GRANT ALL ON public.work_order_items TO authenticated;

GRANT ALL ON public.work_order_items TO service_role;

CREATE INDEX idx_work_order_items_work_order_id ON public.work_order_items (work_order_id);

CREATE TRIGGER trg_block_work_order_items
  BEFORE INSERT OR DELETE OR UPDATE ON public.work_order_items
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_block_items_if_invoiced();

CREATE TRIGGER trg_wo_item_line_total
  BEFORE INSERT OR UPDATE ON public.work_order_items
  FOR EACH ROW
  EXECUTE FUNCTION public.wo_item_calculate_line_total();

CREATE TRIGGER trg_work_order_items_guardrails
  BEFORE INSERT OR DELETE OR UPDATE ON public.work_order_items
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_work_order_items_guardrails();

CREATE POLICY wo_items_delete_admin_owner ON public.work_order_items
  FOR DELETE
  USING (public.is_company_role(company_id, ARRAY['owner'::text, 'admin'::text]));

CREATE POLICY wo_items_delete_owner_admin_shift ON public.work_order_items
  FOR DELETE
  USING (((EXISTS ( SELECT 1
   FROM public.company_members cm
  WHERE ((cm.company_id = work_order_items.company_id) AND (cm.user_id = auth.uid()) AND (cm.role = ANY (ARRAY['owner'::text, 'admin'::text]))))) AND (EXISTS ( SELECT 1
   FROM public.shifts s
  WHERE ((s.company_id = work_order_items.company_id) AND (s.user_id = auth.uid()) AND (s.check_out_at IS NULL))))));

CREATE POLICY wo_items_delete_shift ON public.work_order_items
  FOR DELETE
  USING (((EXISTS ( SELECT 1
   FROM public.company_members cm
  WHERE ((cm.company_id = work_order_items.company_id) AND (cm.user_id = auth.uid())))) AND (EXISTS ( SELECT 1
   FROM public.shifts s
  WHERE ((s.company_id = work_order_items.company_id) AND (s.user_id = auth.uid()) AND (s.check_out_at IS NULL))))));

CREATE POLICY wo_items_insert_admin_owner ON public.work_order_items
  FOR INSERT
  WITH CHECK (public.is_company_role(company_id, ARRAY['owner'::text, 'admin'::text]));

CREATE POLICY wo_items_insert_owner_admin_shift ON public.work_order_items
  FOR INSERT
  WITH CHECK (((EXISTS ( SELECT 1
   FROM public.company_members cm
  WHERE ((cm.company_id = work_order_items.company_id) AND (cm.user_id = auth.uid()) AND (cm.role = ANY (ARRAY['owner'::text, 'admin'::text]))))) AND (EXISTS ( SELECT 1
   FROM public.shifts s
  WHERE ((s.company_id = work_order_items.company_id) AND (s.user_id = auth.uid()) AND (s.check_out_at IS NULL))))));

CREATE POLICY wo_items_select_company_members ON public.work_order_items
  FOR SELECT
  USING ((EXISTS ( SELECT 1
   FROM public.company_members cm
  WHERE ((cm.company_id = work_order_items.company_id) AND (cm.user_id = auth.uid())))));

CREATE POLICY wo_items_select_member ON public.work_order_items
  FOR SELECT
  USING ((EXISTS ( SELECT 1
   FROM public.company_members cm
  WHERE ((cm.company_id = work_order_items.company_id) AND (cm.user_id = auth.uid())))));

CREATE POLICY wo_items_select_members ON public.work_order_items
  FOR SELECT
  USING ((EXISTS ( SELECT 1
   FROM public.company_members cm
  WHERE ((cm.company_id = work_order_items.company_id) AND (cm.user_id = auth.uid())))));

CREATE POLICY wo_items_update_admin_owner ON public.work_order_items
  FOR UPDATE
  USING (public.is_company_role(company_id, ARRAY['owner'::text, 'admin'::text]))
  WITH CHECK (public.is_company_role(company_id, ARRAY['owner'::text, 'admin'::text]));

CREATE POLICY wo_items_update_owner_admin_shift ON public.work_order_items
  FOR UPDATE
  USING (((EXISTS ( SELECT 1
   FROM public.company_members cm
  WHERE ((cm.company_id = work_order_items.company_id) AND (cm.user_id = auth.uid()) AND (cm.role = ANY (ARRAY['owner'::text, 'admin'::text]))))) AND (EXISTS ( SELECT 1
   FROM public.shifts s
  WHERE ((s.company_id = work_order_items.company_id) AND (s.user_id = auth.uid()) AND (s.check_out_at IS NULL))))))
  WITH CHECK (((EXISTS ( SELECT 1
   FROM public.company_members cm
  WHERE ((cm.company_id = work_order_items.company_id) AND (cm.user_id = auth.uid()) AND (cm.role = ANY (ARRAY['owner'::text, 'admin'::text]))))) AND (EXISTS ( SELECT 1
   FROM public.shifts s
  WHERE ((s.company_id = work_order_items.company_id) AND (s.user_id = auth.uid()) AND (s.check_out_at IS NULL))))));

CREATE TABLE public.work_order_partner_assignment_updates (
  update_id             uuid                     DEFAULT gen_random_uuid() NOT NULL,
  partner_assignment_id uuid                     NOT NULL,
  company_id            uuid                     NOT NULL,
  partner_company_id    uuid                     NOT NULL,
  created_by            uuid,
  update_type           text                     DEFAULT 'note'::text NOT NULL,
  body                  text                     NOT NULL,
  created_at            timestamp with time zone DEFAULT now() NOT NULL,
  updated_at            timestamp with time zone DEFAULT now() NOT NULL
);

ALTER TABLE public.work_order_partner_assignment_updates
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.work_order_partner_assignment_updates
  ADD CONSTRAINT work_order_partner_assignment_updates_body_not_blank CHECK (length(TRIM(BOTH FROM body)) > 0);

ALTER TABLE public.work_order_partner_assignment_updates
  ADD CONSTRAINT work_order_partner_assignment_updates_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(company_id) ON DELETE CASCADE;

ALTER TABLE public.work_order_partner_assignment_updates
  ADD CONSTRAINT work_order_partner_assignment_updates_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE public.work_order_partner_assignment_updates
  ADD CONSTRAINT work_order_partner_assignment_updates_partner_company_id_fkey FOREIGN KEY (partner_company_id) REFERENCES public.companies(company_id) ON DELETE CASCADE;

ALTER TABLE public.work_order_partner_assignment_updates
  ADD CONSTRAINT work_order_partner_assignment_updates_pkey PRIMARY KEY (update_id);

ALTER TABLE public.work_order_partner_assignment_updates
  ADD CONSTRAINT work_order_partner_assignment_updates_type_check
    CHECK (update_type = ANY (ARRAY['note'::text, 'completion_note'::text, 'issue'::text, 'delay'::text, 'clarification'::text, 'material_note'::text]));

GRANT ALL ON public.work_order_partner_assignment_updates TO anon;

GRANT ALL ON public.work_order_partner_assignment_updates TO authenticated;

GRANT ALL ON public.work_order_partner_assignment_updates TO service_role;

CREATE INDEX work_order_partner_assignment_updates_company_idx ON public.work_order_partner_assignment_updates (company_id, created_at DESC);

CREATE INDEX work_order_partner_assignment_updates_partner_company_idx ON public.work_order_partner_assignment_updates (partner_company_id, created_at DESC);

CREATE INDEX work_order_partner_assignment_updates_assignment_idx ON public.work_order_partner_assignment_updates (partner_assignment_id, created_at DESC);

CREATE POLICY "No direct delete partner assignment updates" ON public.work_order_partner_assignment_updates
  FOR DELETE
  TO authenticated
  USING (false);

CREATE POLICY "No direct insert partner assignment updates" ON public.work_order_partner_assignment_updates
  FOR INSERT
  TO authenticated
  WITH CHECK (false);

CREATE POLICY "No direct select partner assignment updates" ON public.work_order_partner_assignment_updates
  FOR SELECT
  TO authenticated
  USING (false);

CREATE POLICY "No direct update partner assignment updates" ON public.work_order_partner_assignment_updates
  FOR UPDATE
  TO authenticated
  USING (false)
  WITH CHECK (false);

CREATE TABLE public.work_order_partner_assignments (
  partner_assignment_id  uuid                     DEFAULT gen_random_uuid() NOT NULL,
  company_id             uuid                     NOT NULL,
  work_order_id          uuid                     NOT NULL,
  relationship_id        uuid,
  partner_company_id     uuid                     NOT NULL,
  assignment_status      text                     DEFAULT 'pending'::text NOT NULL,
  scope_summary          text,
  partner_instructions   text,
  assigned_by            uuid,
  assigned_at            timestamp with time zone DEFAULT now() NOT NULL,
  accepted_at            timestamp with time zone,
  started_at             timestamp with time zone,
  completed_at           timestamp with time zone,
  cancelled_at           timestamp with time zone,
  created_at             timestamp with time zone DEFAULT now() NOT NULL,
  updated_at             timestamp with time zone DEFAULT now() NOT NULL,
  approved_at            timestamp with time zone,
  assigned_technician_id uuid,
  assigned_technician_at timestamp with time zone,
  assigned_technician_by uuid
);

ALTER TABLE public.work_order_partner_assignments
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.work_order_partner_assignments
  ADD CONSTRAINT work_order_partner_assignments_assigned_by_fkey FOREIGN KEY (assigned_by) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE public.work_order_partner_assignments
  ADD CONSTRAINT work_order_partner_assignments_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(company_id) ON DELETE CASCADE;

ALTER TABLE public.work_order_partner_assignments
  ADD CONSTRAINT work_order_partner_assignments_not_self_check CHECK (company_id <> partner_company_id);

ALTER TABLE public.work_order_partner_assignments
  ADD CONSTRAINT work_order_partner_assignments_partner_company_id_fkey FOREIGN KEY (partner_company_id) REFERENCES public.companies(company_id) ON DELETE CASCADE;

ALTER TABLE public.work_order_partner_assignments
  ADD CONSTRAINT work_order_partner_assignments_pkey PRIMARY KEY (partner_assignment_id);

ALTER TABLE public.partner_technical_service_report_photos
  ADD CONSTRAINT partner_technical_service_report_pho_partner_assignment_id_fkey FOREIGN KEY (partner_assignment_id)
    REFERENCES public.work_order_partner_assignments(partner_assignment_id) ON DELETE CASCADE;

ALTER TABLE public.partner_technical_service_reports
  ADD CONSTRAINT partner_technical_service_reports_partner_assignment_id_fkey FOREIGN KEY (partner_assignment_id)
    REFERENCES public.work_order_partner_assignments(partner_assignment_id) ON DELETE CASCADE;

ALTER TABLE public.work_order_partner_assignment_updates
  ADD CONSTRAINT work_order_partner_assignment_update_partner_assignment_id_fkey FOREIGN KEY (partner_assignment_id)
    REFERENCES public.work_order_partner_assignments(partner_assignment_id) ON DELETE CASCADE;

ALTER TABLE public.work_order_partner_assignments
  ADD CONSTRAINT work_order_partner_assignments_relationship_id_fkey FOREIGN KEY (relationship_id) REFERENCES public.company_relationships(relationship_id) ON DELETE SET NULL;

ALTER TABLE public.work_order_partner_assignments
  ADD CONSTRAINT work_order_partner_assignments_status_check
    CHECK (assignment_status = ANY (ARRAY['pending'::text, 'accepted'::text, 'in_progress'::text, 'completed'::text, 'approved'::text, 'cancelled'::text]));

ALTER TABLE public.work_order_partner_assignments
  ADD CONSTRAINT work_order_partner_assignments_unique UNIQUE (company_id, work_order_id, partner_company_id);

GRANT ALL ON public.work_order_partner_assignments TO anon;

GRANT ALL ON public.work_order_partner_assignments TO authenticated;

GRANT ALL ON public.work_order_partner_assignments TO service_role;

CREATE INDEX idx_work_order_partner_assignments_status ON public.work_order_partner_assignments (assignment_status);

CREATE INDEX work_order_partner_assignments_assigned_technician_idx ON public.work_order_partner_assignments (assigned_technician_id);

CREATE INDEX idx_work_order_partner_assignments_company ON public.work_order_partner_assignments (company_id);

CREATE INDEX idx_work_order_partner_assignments_partner_company ON public.work_order_partner_assignments (partner_company_id);

CREATE INDEX idx_work_order_partner_assignments_work_order ON public.work_order_partner_assignments (work_order_id);

CREATE POLICY work_order_partner_assignments_delete_owner_admin ON public.work_order_partner_assignments
  FOR DELETE
  TO authenticated
  USING (public.app_is_company_role(company_id, ARRAY['owner'::text, 'admin'::text]));

CREATE POLICY work_order_partner_assignments_select_members ON public.work_order_partner_assignments
  FOR SELECT
  TO authenticated
  USING ((public.app_is_company_member(company_id) OR public.app_is_company_member(partner_company_id)));

CREATE TABLE public.work_order_photos (
  photo_id      uuid                     DEFAULT gen_random_uuid() NOT NULL,
  company_id    uuid                     NOT NULL,
  work_order_id uuid                     NOT NULL,
  uploaded_by   uuid                     NOT NULL,
  category      text                     NOT NULL,
  file_url      text                     NOT NULL,
  created_at    timestamp with time zone DEFAULT now()
);

ALTER TABLE public.work_order_photos
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.work_order_photos
  ADD CONSTRAINT work_order_photos_category_check CHECK (category = ANY (ARRAY['before'::text, 'during'::text, 'after'::text]));

ALTER TABLE public.work_order_photos
  ADD CONSTRAINT work_order_photos_pkey PRIMARY KEY (photo_id);

GRANT ALL ON public.work_order_photos TO anon;

GRANT ALL ON public.work_order_photos TO authenticated;

GRANT ALL ON public.work_order_photos TO service_role;

CREATE TRIGGER trg_work_order_photos_guardrails
  BEFORE INSERT OR DELETE ON public.work_order_photos
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_work_order_photos_guardrails();

CREATE POLICY work_order_photos_delete_authorized ON public.work_order_photos
  FOR DELETE
  TO authenticated
  USING
    ((public.app_is_company_role(company_id, ARRAY['owner'::text, 'admin'::text, 'office_staff'::text]) OR ((uploaded_by = auth.uid()) AND
    public.app_can_manage_work_order_photos(company_id, work_order_id))));

CREATE POLICY work_order_photos_insert_authorized ON public.work_order_photos
  FOR INSERT
  TO authenticated
  WITH CHECK (((uploaded_by = auth.uid()) AND public.app_can_manage_work_order_photos(company_id, work_order_id)));

CREATE POLICY work_order_photos_select_company_members ON public.work_order_photos
  FOR SELECT
  TO authenticated
  USING (public.is_company_role(company_id, ARRAY['owner'::text, 'admin'::text, 'office_staff'::text, 'tech'::text]));

CREATE POLICY work_order_photos_update_company_admins ON public.work_order_photos
  FOR UPDATE
  TO authenticated
  USING (public.is_company_role(company_id, ARRAY['owner'::text, 'admin'::text, 'office_staff'::text]))
  WITH CHECK (public.is_company_role(company_id, ARRAY['owner'::text, 'admin'::text, 'office_staff'::text]));

CREATE TABLE public.work_order_reports (
  work_order_report_id   uuid                     DEFAULT gen_random_uuid() NOT NULL,
  company_id             uuid                     NOT NULL,
  work_order_id          uuid                     NOT NULL,
  report_number          text,
  status                 text                     DEFAULT 'draft'::text NOT NULL,
  work_completed_summary text,
  recommendations        text,
  customer_facing_note   text,
  completion_statement   text,
  generated_summary      text,
  generated_at           timestamp with time zone,
  created_by             uuid,
  updated_by             uuid,
  created_at             timestamp with time zone DEFAULT now() NOT NULL,
  updated_at             timestamp with time zone DEFAULT now() NOT NULL
);

ALTER TABLE public.work_order_reports
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.work_order_reports
  ADD CONSTRAINT work_order_reports_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(company_id) ON DELETE CASCADE;

ALTER TABLE public.work_order_reports
  ADD CONSTRAINT work_order_reports_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id);

ALTER TABLE public.work_order_reports
  ADD CONSTRAINT work_order_reports_pkey PRIMARY KEY (work_order_report_id);

ALTER TABLE public.work_order_reports
  ADD CONSTRAINT work_order_reports_status_check CHECK (status = ANY (ARRAY['draft'::text, 'generated'::text, 'sent'::text, 'archived'::text]));

ALTER TABLE public.work_order_reports
  ADD CONSTRAINT work_order_reports_unique_work_order UNIQUE (company_id, work_order_id);

ALTER TABLE public.work_order_reports
  ADD CONSTRAINT work_order_reports_updated_by_fkey FOREIGN KEY (updated_by) REFERENCES auth.users(id);

GRANT ALL ON public.work_order_reports TO anon;

GRANT ALL ON public.work_order_reports TO authenticated;

GRANT ALL ON public.work_order_reports TO service_role;

CREATE INDEX work_order_reports_company_id_idx ON public.work_order_reports (company_id);

CREATE INDEX work_order_reports_work_order_id_idx ON public.work_order_reports (work_order_id);

CREATE POLICY work_order_reports_delete_admin_owner ON public.work_order_reports
  FOR DELETE
  TO authenticated
  USING (public.is_company_role(company_id, ARRAY['owner'::text, 'admin'::text]));

CREATE POLICY work_order_reports_select_admin_owner ON public.work_order_reports
  FOR SELECT
  TO authenticated
  USING (public.is_company_role(company_id, ARRAY['owner'::text, 'admin'::text]));

CREATE TABLE public.work_orders (
  work_order_id     uuid                     DEFAULT gen_random_uuid() NOT NULL,
  company_id        uuid                     DEFAULT public.current_company_id() NOT NULL,
  created_by        uuid                     DEFAULT auth.uid() NOT NULL,
  assigned_to       uuid,
  status            text                     DEFAULT 'new'::text NOT NULL,
  priority          text                     DEFAULT 'medium'::text NOT NULL,
  job_type          text,
  customer_name     text,
  customer_phone    text,
  customer_email    text,
  service_address   text,
  description       text,
  scheduled_for     timestamp with time zone,
  created_at        timestamp with time zone DEFAULT now() NOT NULL,
  updated_at        timestamp with time zone DEFAULT now() NOT NULL,
  last_activity_at  timestamp with time zone,
  last_activity_by  uuid,
  last_activity_msg text,
  customer_id       uuid,
  location_id       uuid,
  invoice_id        uuid,
  invoiced_at       timestamp with time zone,
  work_order_number text,
  location_rule     text                     DEFAULT 'use_company_default'::text NOT NULL,
  tech_report       text,
  site_report       text
);

ALTER PUBLICATION supabase_realtime ADD TABLE public.work_order_audit, TABLE public.work_order_comments, TABLE public.work_orders;

CREATE POLICY invoice_work_orders_insert_company_staff ON public.invoice_work_orders
  FOR INSERT
  TO authenticated
  WITH CHECK ((public.is_company_role(company_id, ARRAY['owner'::text, 'admin'::text, 'office_staff'::text]) AND (EXISTS ( SELECT 1
   FROM public.invoices inv
  WHERE ((inv.invoice_id = invoice_work_orders.invoice_id) AND (inv.company_id = invoice_work_orders.company_id)))) AND (EXISTS ( SELECT 1
   FROM public.work_orders wo
  WHERE ((wo.work_order_id = invoice_work_orders.work_order_id) AND (wo.company_id = invoice_work_orders.company_id))))));

CREATE POLICY woc_delete_owner_admin_only ON public.work_order_comments
  FOR DELETE
  TO authenticated
  USING (((EXISTS ( SELECT 1
   FROM public.work_orders wo
  WHERE (wo.work_order_id = work_order_comments.work_order_id))) AND (EXISTS ( SELECT 1
   FROM public.company_members cm
  WHERE ((cm.user_id = auth.uid()) AND (cm.company_id = work_order_comments.company_id) AND (cm.role = ANY (ARRAY['owner'::text, 'admin'::text])))))));

CREATE POLICY woc_insert_if_can_see_wo ON public.work_order_comments
  FOR INSERT
  TO authenticated
  WITH CHECK (((user_id = auth.uid()) AND (EXISTS ( SELECT 1
   FROM public.work_orders wo
  WHERE (wo.work_order_id = work_order_comments.work_order_id)))));

CREATE POLICY woc_select_if_can_see_wo ON public.work_order_comments
  FOR SELECT
  TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM public.work_orders wo
  WHERE (wo.work_order_id = work_order_comments.work_order_id))));

CREATE POLICY woc_update_owner_admin_only ON public.work_order_comments
  FOR UPDATE
  TO authenticated
  USING (((EXISTS ( SELECT 1
   FROM public.work_orders wo
  WHERE (wo.work_order_id = work_order_comments.work_order_id))) AND (EXISTS ( SELECT 1
   FROM public.company_members cm
  WHERE ((cm.user_id = auth.uid()) AND (cm.company_id = work_order_comments.company_id) AND (cm.role = ANY (ARRAY['owner'::text, 'admin'::text])))))))
  WITH CHECK ((EXISTS ( SELECT 1
   FROM public.company_members cm
  WHERE ((cm.user_id = auth.uid()) AND (cm.company_id = work_order_comments.company_id) AND (cm.role = ANY (ARRAY['owner'::text, 'admin'::text]))))));

CREATE POLICY wo_items_insert_member ON public.work_order_items
  FOR INSERT
  WITH CHECK (((EXISTS ( SELECT 1
   FROM public.company_members cm
  WHERE ((cm.company_id = work_order_items.company_id) AND (cm.user_id = auth.uid())))) AND (EXISTS ( SELECT 1
   FROM public.work_orders wo
  WHERE ((wo.work_order_id = work_order_items.work_order_id) AND (wo.company_id = work_order_items.company_id))))));

CREATE POLICY wo_items_select_membership ON public.work_order_items
  FOR SELECT
  TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM (public.work_orders wo
     JOIN public.company_members cm ON ((cm.company_id = wo.company_id)))
  WHERE ((wo.work_order_id = work_order_items.work_order_id) AND (cm.user_id = auth.uid())))));

CREATE POLICY wo_items_update_shift ON public.work_order_items
  FOR UPDATE
  USING (((EXISTS ( SELECT 1
   FROM public.company_members cm
  WHERE ((cm.company_id = work_order_items.company_id) AND (cm.user_id = auth.uid())))) AND (EXISTS ( SELECT 1
   FROM public.shifts s
  WHERE ((s.company_id = work_order_items.company_id) AND (s.user_id = auth.uid()) AND (s.check_out_at IS NULL))))))
  WITH CHECK (((EXISTS ( SELECT 1
   FROM public.company_members cm
  WHERE ((cm.company_id = work_order_items.company_id) AND (cm.user_id = auth.uid())))) AND (EXISTS ( SELECT 1
   FROM public.shifts s
  WHERE ((s.company_id = work_order_items.company_id) AND (s.user_id = auth.uid()) AND (s.check_out_at IS NULL)))) AND (EXISTS ( SELECT 1
   FROM public.work_orders wo
  WHERE ((wo.work_order_id = work_order_items.work_order_id) AND (wo.company_id = work_order_items.company_id))))));

CREATE POLICY work_order_partner_assignments_insert_owner_admin ON public.work_order_partner_assignments
  FOR INSERT
  TO authenticated
  WITH CHECK ((public.app_is_company_role(company_id, ARRAY['owner'::text, 'admin'::text]) AND (EXISTS ( SELECT 1
   FROM public.work_orders wo
  WHERE ((wo.work_order_id = work_order_partner_assignments.work_order_id) AND (wo.company_id = work_order_partner_assignments.company_id))))));

CREATE POLICY work_order_partner_assignments_update_owner_admin ON public.work_order_partner_assignments
  FOR UPDATE
  TO authenticated
  USING (public.app_is_company_role(company_id, ARRAY['owner'::text, 'admin'::text]))
  WITH CHECK ((public.app_is_company_role(company_id, ARRAY['owner'::text, 'admin'::text]) AND (EXISTS ( SELECT 1
   FROM public.work_orders wo
  WHERE ((wo.work_order_id = work_order_partner_assignments.work_order_id) AND (wo.company_id = work_order_partner_assignments.company_id))))));

CREATE POLICY work_order_reports_insert_admin_owner ON public.work_order_reports
  FOR INSERT
  TO authenticated
  WITH CHECK ((public.is_company_role(company_id, ARRAY['owner'::text, 'admin'::text]) AND (EXISTS ( SELECT 1
   FROM public.work_orders wo
  WHERE ((wo.work_order_id = work_order_reports.work_order_id) AND (wo.company_id = work_order_reports.company_id))))));

CREATE POLICY work_order_reports_update_admin_owner ON public.work_order_reports
  FOR UPDATE
  TO authenticated
  USING (public.is_company_role(company_id, ARRAY['owner'::text, 'admin'::text]))
  WITH CHECK ((public.is_company_role(company_id, ARRAY['owner'::text, 'admin'::text]) AND (EXISTS ( SELECT 1
   FROM public.work_orders wo
  WHERE ((wo.work_order_id = work_order_reports.work_order_id) AND (wo.company_id = work_order_reports.company_id))))));

ALTER TABLE public.work_orders
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.work_orders
  REPLICA IDENTITY FULL;

ALTER TABLE public.work_orders
  ADD CONSTRAINT work_orders_assigned_to_fkey FOREIGN KEY (assigned_to) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE public.work_orders
  ADD CONSTRAINT work_orders_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(company_id) ON DELETE CASCADE;

ALTER TABLE public.work_orders
  ADD CONSTRAINT work_orders_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE RESTRICT;

ALTER TABLE public.work_orders
  ADD CONSTRAINT work_orders_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES public.customers(customer_id) ON DELETE SET NULL;

ALTER TABLE public.work_orders
  ADD CONSTRAINT work_orders_invoice_id_fkey FOREIGN KEY (invoice_id) REFERENCES public.invoices(invoice_id);

ALTER TABLE public.work_orders
  ADD CONSTRAINT work_orders_location_id_fkey FOREIGN KEY (location_id) REFERENCES public.locations(location_id) ON DELETE SET NULL;

ALTER TABLE public.work_orders
  ADD CONSTRAINT work_orders_location_rule_check CHECK (location_rule = ANY (ARRAY['use_company_default'::text, 'on_site_only'::text, 'allow_anywhere'::text]));

ALTER TABLE public.work_orders
  ADD CONSTRAINT work_orders_pkey PRIMARY KEY (work_order_id);

ALTER TABLE public.customer_requests
  ADD CONSTRAINT customer_requests_converted_work_order_id_fkey FOREIGN KEY (converted_work_order_id) REFERENCES public.work_orders(work_order_id) ON DELETE SET NULL;

ALTER TABLE public.estimates
  ADD CONSTRAINT estimates_converted_work_order_id_fkey FOREIGN KEY (converted_work_order_id) REFERENCES public.work_orders(work_order_id) ON DELETE SET NULL;

ALTER TABLE public.invoice_items
  ADD CONSTRAINT invoice_items_work_order_id_fkey FOREIGN KEY (work_order_id) REFERENCES public.work_orders(work_order_id);

ALTER TABLE public.invoice_work_orders
  ADD CONSTRAINT invoice_work_orders_work_order_id_fkey FOREIGN KEY (work_order_id) REFERENCES public.work_orders(work_order_id);

ALTER TABLE public.invoices
  ADD CONSTRAINT invoices_work_order_id_fkey FOREIGN KEY (work_order_id) REFERENCES public.work_orders(work_order_id) ON DELETE SET NULL;

ALTER TABLE public.partner_technical_service_reports
  ADD CONSTRAINT partner_technical_service_reports_work_order_id_fkey FOREIGN KEY (work_order_id) REFERENCES public.work_orders(work_order_id) ON DELETE CASCADE;

ALTER TABLE public.work_order_audit
  ADD CONSTRAINT work_order_audit_work_order_id_fkey FOREIGN KEY (work_order_id) REFERENCES public.work_orders(work_order_id) ON DELETE CASCADE;

ALTER TABLE public.work_order_child_links
  ADD CONSTRAINT work_order_child_links_child_work_order_id_fkey FOREIGN KEY (child_work_order_id) REFERENCES public.work_orders(work_order_id) ON DELETE CASCADE;

ALTER TABLE public.work_order_child_links
  ADD CONSTRAINT work_order_child_links_parent_work_order_id_fkey FOREIGN KEY (parent_work_order_id) REFERENCES public.work_orders(work_order_id) ON DELETE CASCADE;

ALTER TABLE public.work_order_comments
  ADD CONSTRAINT work_order_comments_work_order_id_fkey FOREIGN KEY (work_order_id) REFERENCES public.work_orders(work_order_id) ON DELETE CASCADE;

ALTER TABLE public.work_order_items
  ADD CONSTRAINT work_order_items_work_order_id_fkey FOREIGN KEY (work_order_id) REFERENCES public.work_orders(work_order_id) ON DELETE CASCADE;

ALTER TABLE public.work_order_partner_assignments
  ADD CONSTRAINT work_order_partner_assignments_work_order_id_fkey FOREIGN KEY (work_order_id) REFERENCES public.work_orders(work_order_id) ON DELETE CASCADE;

ALTER TABLE public.work_order_reports
  ADD CONSTRAINT work_order_reports_work_order_id_fkey FOREIGN KEY (work_order_id) REFERENCES public.work_orders(work_order_id) ON DELETE CASCADE;

GRANT ALL ON public.work_orders TO anon;

GRANT ALL ON public.work_orders TO authenticated;

GRANT ALL ON public.work_orders TO service_role;

CREATE INDEX idx_work_orders_company ON public.work_orders (company_id);

CREATE UNIQUE INDEX work_orders_company_number_idx ON public.work_orders (company_id, work_order_number);

CREATE INDEX work_orders_location_id_idx ON public.work_orders (location_id);

CREATE INDEX work_orders_customer_id_idx ON public.work_orders (customer_id);

CREATE INDEX idx_work_orders_company_assigned_to ON public.work_orders (company_id, assigned_to);

CREATE INDEX idx_work_orders_company_created_at ON public.work_orders (company_id, created_at DESC);

CREATE INDEX idx_work_orders_status ON public.work_orders (status);

CREATE TRIGGER aaa_wo_last_activity_on_update
  BEFORE UPDATE ON public.work_orders
  FOR EACH ROW
  EXECUTE FUNCTION public.f_wo_last_activity_on_update();

CREATE TRIGGER trg_block_wo_reassign_non_admin
  BEFORE UPDATE ON public.work_orders
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_block_wo_reassign_non_admin();

CREATE TRIGGER trg_enforce_tech_status_only
  BEFORE UPDATE ON public.work_orders
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_tech_status_only();

CREATE TRIGGER trg_prevent_tech_reassign_work_orders
  BEFORE UPDATE ON public.work_orders
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_tech_reassign_work_orders();

CREATE TRIGGER trg_work_orders_audit
  AFTER INSERT OR DELETE OR UPDATE ON public.work_orders
  FOR EACH ROW
  EXECUTE FUNCTION public.log_work_order_audit();

CREATE TRIGGER trg_work_orders_status_flow
  BEFORE UPDATE OF status ON public.work_orders
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_work_orders_status_flow();

CREATE TRIGGER trg_work_orders_updated_at
  BEFORE UPDATE ON public.work_orders
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER work_orders_block_sensitive_changes
  BEFORE UPDATE ON public.work_orders
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_work_orders_block_sensitive_changes();

CREATE TRIGGER work_orders_lock_columns
  BEFORE UPDATE ON public.work_orders
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_work_orders_lock_columns();

CREATE TRIGGER work_orders_set_number
  BEFORE INSERT ON public.work_orders
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_set_work_order_number();

CREATE POLICY shift_gate_work_orders_update ON public.work_orders
  AS RESTRICTIVE
  FOR UPDATE
  TO authenticated
  USING ((public.has_open_shift(company_id) OR public.is_admin_or_owner(company_id)))
  WITH CHECK ((public.has_open_shift(company_id) OR public.is_admin_or_owner(company_id)));

CREATE POLICY wo_delete_owner_only ON public.work_orders
  FOR DELETE
  TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM public.company_members cm
  WHERE ((cm.user_id = auth.uid()) AND (cm.company_id = work_orders.company_id) AND (cm.role = 'owner'::text)))));

CREATE POLICY wo_insert_owner_admin ON public.work_orders
  FOR INSERT
  TO authenticated
  WITH CHECK ((EXISTS ( SELECT 1
   FROM public.company_members cm
  WHERE ((cm.user_id = auth.uid()) AND (cm.company_id = work_orders.company_id) AND (cm.role = ANY (ARRAY['owner'::text, 'admin'::text]))))));

CREATE POLICY wo_select_by_role ON public.work_orders
  FOR SELECT
  TO authenticated
  USING
    ((public.is_company_role(company_id, ARRAY['owner'::text, 'admin'::text]) OR public.is_company_role(company_id, ARRAY['viewer'::text]) OR (public.is_company_role(company_id,
    ARRAY['tech'::text]) AND (assigned_to = auth.uid()))));

CREATE POLICY wo_update_admin_owner ON public.work_orders
  FOR UPDATE
  TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM public.company_members cm
  WHERE ((cm.user_id = auth.uid()) AND (cm.company_id = work_orders.company_id) AND (cm.role = ANY (ARRAY['owner'::text, 'admin'::text]))))))
  WITH CHECK ((EXISTS ( SELECT 1
   FROM public.company_members cm
  WHERE ((cm.user_id = auth.uid()) AND (cm.company_id = work_orders.company_id) AND (cm.role = ANY (ARRAY['owner'::text, 'admin'::text]))))));

CREATE POLICY wo_update_tech_assigned_only ON public.work_orders
  FOR UPDATE
  TO authenticated
  USING (((assigned_to = auth.uid()) AND (EXISTS ( SELECT 1
   FROM public.company_members cm
  WHERE ((cm.user_id = auth.uid()) AND (cm.company_id = work_orders.company_id) AND (cm.role = 'tech'::text))))))
  WITH CHECK (((assigned_to = auth.uid()) AND (EXISTS ( SELECT 1
   FROM public.company_members cm
  WHERE ((cm.user_id = auth.uid()) AND (cm.company_id = work_orders.company_id) AND (cm.role = 'tech'::text))))));

CREATE POLICY wo_update_tech_claim_unassigned ON public.work_orders
  FOR UPDATE
  TO authenticated
  USING (((assigned_to IS NULL) AND (EXISTS ( SELECT 1
   FROM public.company_members cm
  WHERE ((cm.company_id = work_orders.company_id) AND (cm.user_id = auth.uid()) AND (cm.role = 'tech'::text))))))
  WITH CHECK (((assigned_to = auth.uid()) AND (EXISTS ( SELECT 1
   FROM public.company_members cm
  WHERE ((cm.company_id = work_orders.company_id) AND (cm.user_id = auth.uid()) AND (cm.role = 'tech'::text))))));

COMMENT ON INDEX public.shifts_one_open_per_user_idx IS 'Guarantees at most one open shift per user across all companies.';

CREATE VIEW public.employee_payment_period_balances WITH (security_invoker=true) AS SELECT period.payment_period_id,
    period.company_id,
    period.employee_user_id,
    period.period_start,
    period.period_end,
    period.approved_hours,
    period.hourly_rate,
    period.currency_code,
    period.approved_amount,
    period.approval_status,
    period.approved_by,
    period.approved_at,
    period.notes,
    period.created_by,
    period.created_at,
    period.updated_at,
    (COALESCE(sum(payment.amount) FILTER (WHERE (payment.voided_at IS NULL)), (0)::numeric))::numeric(12,2) AS amount_paid,
    (GREATEST((period.approved_amount - COALESCE(sum(payment.amount) FILTER (WHERE (payment.voided_at IS NULL)), (0)::numeric)), (0)::numeric))::numeric(12,2) AS balance_due,
        CASE
            WHEN (period.approval_status = 'draft'::text) THEN 'draft'::text
            WHEN (COALESCE(sum(payment.amount) FILTER (WHERE (payment.voided_at IS NULL)), (0)::numeric) <= (0)::numeric) THEN 'approved'::text
            WHEN (COALESCE(sum(payment.amount) FILTER (WHERE (payment.voided_at IS NULL)), (0)::numeric) < period.approved_amount) THEN 'partially_paid'::text
            ELSE 'paid'::text
        END AS payment_status
   FROM (public.employee_payment_periods period
     LEFT JOIN public.employee_payment_transactions payment ON (((payment.payment_period_id = period.payment_period_id) AND (payment.company_id = period.company_id))))
  GROUP BY period.payment_period_id, period.company_id, period.employee_user_id, period.period_start, period.period_end, period.approved_hours, period.hourly_rate, period.currency_code, period.approved_amount, period.approval_status, period.approved_by, period.approved_at, period.notes, period.created_by, period.created_at, period.updated_at;

COMMENT ON VIEW public.employee_payment_period_balances IS 'Approved employee payment periods with active recorded payment total, remaining balance, and derived payment status. Voided payments remain preserved but do not affect balances.';

GRANT ALL ON public.employee_payment_period_balances TO anon;

GRANT ALL ON public.employee_payment_period_balances TO authenticated;

GRANT ALL ON public.employee_payment_period_balances TO service_role;

CREATE VIEW public.employee_payment_range_balances WITH (security_invoker=true) AS SELECT company_id,
    employee_user_id,
    period_start,
    period_end,
    (count(*) FILTER (WHERE (approval_status = 'approved'::text)))::integer AS approved_batch_count,
    (count(*) FILTER (WHERE (approval_status = 'draft'::text)))::integer AS draft_batch_count,
    (COALESCE(sum(approved_hours) FILTER (WHERE (approval_status = 'approved'::text)), (0)::numeric))::numeric(10,2) AS approved_hours,
    (COALESCE(sum(approved_amount) FILTER (WHERE (approval_status = 'approved'::text)), (0)::numeric))::numeric(12,2) AS approved_amount,
    (COALESCE(sum(amount_paid) FILTER (WHERE (approval_status = 'approved'::text)), (0)::numeric))::numeric(12,2) AS amount_paid,
    (COALESCE(sum(balance_due) FILTER (WHERE (approval_status = 'approved'::text)), (0)::numeric))::numeric(12,2) AS balance_due,
        CASE
            WHEN (count(*) FILTER (WHERE (approval_status = 'approved'::text)) = 0) THEN 'draft'::text
            WHEN (COALESCE(sum(amount_paid) FILTER (WHERE (approval_status = 'approved'::text)), (0)::numeric) <= (0)::numeric) THEN 'approved'::text
            WHEN (COALESCE(sum(balance_due) FILTER (WHERE (approval_status = 'approved'::text)), (0)::numeric) > (0)::numeric) THEN 'partially_paid'::text
            ELSE 'paid'::text
        END AS payment_status
   FROM public.employee_payment_period_balances balance
  GROUP BY company_id, employee_user_id, period_start, period_end;

COMMENT ON VIEW public.employee_payment_range_balances IS 'Aggregated employee payment approval batches and recorded balances for one employee and date range.';

GRANT ALL ON public.employee_payment_range_balances TO anon;

GRANT ALL ON public.employee_payment_range_balances TO authenticated;

GRANT ALL ON public.employee_payment_range_balances TO service_role;

CREATE VIEW public.v_work_order_audit_timeline WITH (security_invoker=true) AS SELECT a.audit_id,
    a.work_order_id,
    a.company_id,
    a.changed_at,
    to_char(a.changed_at, 'YYYY-MM-DD HH24:MI'::text) AS changed_at_ui,
    to_char(a.changed_at, 'Mon DD, YYYY HH24:MI'::text) AS changed_at_pretty,
    a.action_type,
    a.changed_by,
    COALESCE(p.full_name, 'Usuario'::text) AS changed_by_name,
    (a.old_data ->> 'status'::text) AS old_status,
    (a.new_data ->> 'status'::text) AS new_status,
    (a.old_data ->> 'assigned_to'::text) AS old_assigned_to,
    (a.new_data ->> 'assigned_to'::text) AS new_assigned_to,
    COALESCE(p_old.full_name,
        CASE
            WHEN ((a.old_data ->> 'assigned_to'::text) IS NULL) THEN NULL::text
            ELSE 'Usuario'::text
        END) AS old_assigned_name,
    COALESCE(p_new.full_name,
        CASE
            WHEN ((a.new_data ->> 'assigned_to'::text) IS NULL) THEN NULL::text
            ELSE 'Usuario'::text
        END) AS new_assigned_name,
        CASE
            WHEN (a.action_type = 'created'::text) THEN 'Work order creada'::text
            WHEN (a.action_type = 'deleted'::text) THEN 'Work order eliminada'::text
            WHEN ((a.old_data ->> 'status'::text) IS DISTINCT FROM (a.new_data ->> 'status'::text)) THEN ((('Status: '::text || COALESCE((a.old_data ->> 'status'::text), '-'::text)) || ' → '::text) || COALESCE((a.new_data ->> 'status'::text), '-'::text))
            WHEN ((a.old_data ->> 'assigned_to'::text) IS DISTINCT FROM (a.new_data ->> 'assigned_to'::text)) THEN ((('Reasignación: '::text || COALESCE(p_old.full_name, '(sin asignar)'::text)) || ' → '::text) || COALESCE(p_new.full_name, '(sin asignar)'::text))
            ELSE 'Actualización'::text
        END AS message
   FROM (((public.work_order_audit a
     LEFT JOIN public.profiles p ON ((p.user_id = a.changed_by)))
     LEFT JOIN public.profiles p_old ON (((p_old.user_id)::text = (a.old_data ->> 'assigned_to'::text))))
     LEFT JOIN public.profiles p_new ON (((p_new.user_id)::text = (a.new_data ->> 'assigned_to'::text))));

GRANT ALL ON public.v_work_order_audit_timeline TO anon;

GRANT ALL ON public.v_work_order_audit_timeline TO authenticated;

GRANT ALL ON public.v_work_order_audit_timeline TO service_role;
