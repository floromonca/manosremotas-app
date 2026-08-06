begin;

create or replace function public.convert_estimate_to_work_order(
  p_estimate_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  v_now timestamptz := now();
  v_uid uuid := auth.uid();
  v_estimate public.estimates%rowtype;
  v_work_order public.work_orders%rowtype;
  v_customer_request public.customer_requests%rowtype;
  v_work_order_number text;
  v_customer_name text;
  v_customer_phone text;
  v_customer_email text;
  v_service_address text;
  v_item_summary text;
  v_work_order_description text;
  v_items_copied integer := 0;
begin
  if v_uid is null then
    raise exception using
      errcode = '28000',
      message = 'Not authenticated';
  end if;

  if p_estimate_id is null then
    raise exception using
      errcode = '22023',
      message = 'Estimate ID is required';
  end if;

  select *
  into v_estimate
  from public.estimates
  where estimate_id = p_estimate_id
  for update;

  if not found then
    raise exception using
      errcode = 'P0002',
      message = 'Estimate was not found';
  end if;

  if not public.app_is_company_role(
    v_estimate.company_id,
    array['owner', 'admin']
  ) then
    raise exception using
      errcode = '42501',
      message = 'Only an owner or admin can convert this Estimate';
  end if;

  if v_estimate.converted_work_order_id is not null then
    select *
    into v_work_order
    from public.work_orders
    where work_order_id = v_estimate.converted_work_order_id
      and company_id = v_estimate.company_id;

    if not found then
      raise exception using
        errcode = 'P0001',
        message =
          'Estimate points to a Work Order that no longer exists';
    end if;

    return jsonb_build_object(
      'ok', true,
      'already_converted', true,
      'estimate_id', v_estimate.estimate_id,
      'work_order_id', v_work_order.work_order_id,
      'work_order_number', v_work_order.work_order_number,
      'items_copied', (
        select count(*)
        from public.work_order_items woi
        where woi.work_order_id = v_work_order.work_order_id
      ),
      'status', v_estimate.status,
      'converted_at', v_estimate.converted_at
    );
  end if;

  if v_estimate.status <> 'approved' then
    raise exception using
      errcode = 'P0001',
      message =
        'Only an approved Estimate can be converted to a Work Order';
  end if;

  if v_estimate.source_customer_request_id is not null then
    select *
    into v_customer_request
    from public.customer_requests
    where customer_request_id =
      v_estimate.source_customer_request_id
      and company_id = v_estimate.company_id
    for update;

    if not found then
      raise exception using
        errcode = 'P0002',
        message = 'Source Customer Request was not found';
    end if;

    if v_customer_request.converted_work_order_id is not null then
      raise exception using
        errcode = 'P0001',
        message =
          'Source Customer Request is already linked to another Work Order';
    end if;
  end if;

  select
    c.name,
    c.phone,
    c.email
  into
    v_customer_name,
    v_customer_phone,
    v_customer_email
  from public.customers c
  where c.customer_id = v_estimate.customer_id
    and c.company_id = v_estimate.company_id;

  select l.address
  into v_service_address
  from public.locations l
  where l.location_id = v_estimate.location_id
    and l.company_id = v_estimate.company_id;

  v_customer_name :=
    coalesce(v_estimate.customer_name, v_customer_name);

  v_customer_phone :=
    coalesce(v_estimate.customer_phone, v_customer_phone);

  v_customer_email :=
    coalesce(v_estimate.customer_email, v_customer_email);

  v_service_address :=
    coalesce(v_estimate.service_address, v_service_address);

  select string_agg(
    format(
      '- %s — Qty %s %s — $%s',
      ei.description,
      trim(to_char(ei.quantity, 'FM999999990.##')),
      ei.unit,
      trim(to_char(ei.total_amount, 'FM999999990.00'))
    ),
    E'\n'
    order by ei.item_order, ei.created_at, ei.estimate_item_id
  )
  into v_item_summary
  from public.estimate_items ei
  where ei.estimate_id = v_estimate.estimate_id
    and nullif(btrim(ei.description), '') is not null;

  v_work_order_description := concat_ws(
    E'\n',
    coalesce(
      nullif(btrim(v_estimate.description), ''),
      v_estimate.title
    ),
    '',
    'Approved estimate scope:',
    coalesce(v_item_summary, 'No estimate items were added.'),
    '',
    format(
      'Approved estimate total: $%s',
      trim(to_char(v_estimate.total_amount, 'FM999999990.00'))
    )
  );

  v_work_order_number :=
    public.allocate_next_work_order_number(v_estimate.company_id);

  insert into public.work_orders (
    company_id,
    created_by,
    status,
    priority,
    job_type,
    customer_name,
    customer_phone,
    customer_email,
    service_address,
    description,
    scheduled_for,
    customer_id,
    location_id,
    work_order_number,
    created_at,
    updated_at
  )
  values (
    v_estimate.company_id,
    v_uid,
    'new',
    coalesce(nullif(btrim(v_estimate.priority), ''), 'medium'),
    v_estimate.title,
    v_customer_name,
    v_customer_phone,
    v_customer_email,
    v_service_address,
    v_work_order_description,
    v_estimate.requested_for,
    v_estimate.customer_id,
    v_estimate.location_id,
    v_work_order_number,
    v_now,
    v_now
  )
  returning *
  into v_work_order;

  insert into public.work_order_items (
    company_id,
    work_order_id,
    item_type,
    description,
    quantity,
    unit_price,
    taxable,
    uom,
    qty_planned,
    qty_done,
    pricing_status,
    catalog_item_id,
    pending_pricing,
    created_at
  )
  select
    v_estimate.company_id,
    v_work_order.work_order_id,
    'service',
    btrim(ei.description),
    ei.quantity,
    ei.unit_price,
    ei.tax_rate > 0,
    ei.unit,
    ei.quantity,
    null,
    'priced',
    null,
    false,
    v_now
  from public.estimate_items ei
  where ei.estimate_id = v_estimate.estimate_id
    and nullif(btrim(ei.description), '') is not null
  order by ei.item_order, ei.created_at, ei.estimate_item_id;

  get diagnostics v_items_copied = row_count;

  update public.estimates
  set
    status = 'converted_to_work_order',
    converted_work_order_id = v_work_order.work_order_id,
    converted_at = v_now,
    updated_at = v_now
  where estimate_id = v_estimate.estimate_id
    and company_id = v_estimate.company_id;

  if v_estimate.source_customer_request_id is not null then
    update public.customer_requests
    set
      status = 'converted_to_work_order',
      converted_work_order_id = v_work_order.work_order_id,
      converted_at = v_now,
      updated_at = v_now
    where customer_request_id =
      v_estimate.source_customer_request_id
      and company_id = v_estimate.company_id;
  end if;

  return jsonb_build_object(
    'ok', true,
    'already_converted', false,
    'estimate_id', v_estimate.estimate_id,
    'work_order_id', v_work_order.work_order_id,
    'work_order_number', v_work_order.work_order_number,
    'items_copied', v_items_copied,
    'status', 'converted_to_work_order',
    'converted_at', v_now
  );
end;
$function$;

comment on function public.convert_estimate_to_work_order(uuid) is
  'Atomically converts an approved Estimate into a Work Order, copies its items, and links its source Customer Request when applicable.';

revoke all
on function public.convert_estimate_to_work_order(uuid)
from public;

revoke all
on function public.convert_estimate_to_work_order(uuid)
from anon;

revoke all
on function public.convert_estimate_to_work_order(uuid)
from authenticated;

grant execute
on function public.convert_estimate_to_work_order(uuid)
to authenticated;

commit;
