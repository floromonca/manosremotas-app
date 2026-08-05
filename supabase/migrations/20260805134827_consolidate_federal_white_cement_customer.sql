do $$
declare
  v_old_customer_id constant uuid := '70158e66-4149-4544-8324-f070acc8f05d';
  v_primary_customer_id constant uuid := 'a0c7741c-fd51-4a66-9dbd-8a96cea30171';

  v_old_location_id constant uuid := '985fddc1-3f1f-44ee-a433-b2536b5cca67';
  v_primary_location_id constant uuid := 'b8d91c1d-a0b1-4ce8-9595-4e3197171bf6';

  v_old_company_id uuid;
  v_primary_company_id uuid;
  v_old_customer_name text;
  v_primary_customer_name text;
begin
  if not exists (
    select 1
    from public.customers
    where customer_id in (v_old_customer_id, v_primary_customer_id)
  ) then
    raise notice
      'Federal White Cement consolidation skipped: target records are not present';
    return;
  end if;

  select company_id, name
  into v_old_company_id, v_old_customer_name
  from public.customers
  where customer_id = v_old_customer_id;

  if not found then
    raise exception
      'Expected old Federal White Cement customer % was not found',
      v_old_customer_id;
  end if;

  select company_id, name
  into v_primary_company_id, v_primary_customer_name
  from public.customers
  where customer_id = v_primary_customer_id;

  if not found then
    raise exception
      'Expected primary Federal White Cement customer % was not found',
      v_primary_customer_id;
  end if;

  if v_old_company_id is distinct from v_primary_company_id then
    raise exception
      'Federal White Cement customer records belong to different companies';
  end if;

  if lower(trim(v_old_customer_name)) <> 'federal white cement'
     or lower(trim(v_primary_customer_name)) <> 'federal white cement' then
    raise exception
      'Customer names do not match the expected Federal White Cement records';
  end if;

  if not exists (
    select 1
    from public.locations
    where location_id = v_old_location_id
      and customer_id = v_old_customer_id
  ) then
    raise exception
      'Expected old Federal White Cement location % was not found',
      v_old_location_id;
  end if;

  if not exists (
    select 1
    from public.locations
    where location_id = v_primary_location_id
      and customer_id = v_primary_customer_id
  ) then
    raise exception
      'Expected primary Federal White Cement location % was not found',
      v_primary_location_id;
  end if;

  update public.customers
  set
    customer_type = 'company',
    name = 'Federal White Cement'
  where customer_id = v_primary_customer_id;

  update public.customer_requests
  set
    customer_id = v_primary_customer_id,
    location_id = case
      when location_id = v_old_location_id then v_primary_location_id
      else location_id
    end,
    updated_at = now()
  where customer_id = v_old_customer_id
     or location_id = v_old_location_id;

  update public.estimates
  set
    customer_id = v_primary_customer_id,
    location_id = case
      when location_id = v_old_location_id then v_primary_location_id
      else location_id
    end,
    updated_at = now()
  where customer_id = v_old_customer_id
     or location_id = v_old_location_id;

  -- These two guardrail triggers require an authenticated application user.
  -- Temporarily disable only them for this controlled administrative migration.
  execute
    'alter table public.work_orders disable trigger work_orders_lock_columns';
  execute
    'alter table public.work_orders disable trigger trg_work_orders_status_flow';

  update public.work_orders
  set
    customer_id = v_primary_customer_id,
    location_id = case
      when location_id = v_old_location_id then v_primary_location_id
      else location_id
    end
  where customer_id = v_old_customer_id
     or location_id = v_old_location_id;

  execute
    'alter table public.work_orders enable trigger trg_work_orders_status_flow';
  execute
    'alter table public.work_orders enable trigger work_orders_lock_columns';

  delete from public.locations
  where location_id = v_old_location_id
    and customer_id = v_old_customer_id;

  delete from public.customers
  where customer_id = v_old_customer_id
    and company_id = v_old_company_id;
end;
$$;
