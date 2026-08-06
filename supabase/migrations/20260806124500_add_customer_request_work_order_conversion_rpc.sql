begin;

create or replace function public.convert_customer_request_to_work_order(
  p_customer_request_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  v_now timestamptz := now();
  v_uid uuid := auth.uid();
  v_request public.customer_requests%rowtype;
  v_work_order public.work_orders%rowtype;
  v_work_order_number text;
  v_customer_name text;
  v_customer_phone text;
  v_customer_email text;
  v_service_address text;
begin
  if v_uid is null then
    raise exception using
      errcode = '28000',
      message = 'Not authenticated';
  end if;

  if p_customer_request_id is null then
    raise exception using
      errcode = '22023',
      message = 'Customer Request ID is required';
  end if;

  select *
  into v_request
  from public.customer_requests
  where customer_request_id = p_customer_request_id
  for update;

  if not found then
    raise exception using
      errcode = 'P0002',
      message = 'Customer Request was not found';
  end if;

  if not public.app_is_company_role(
    v_request.company_id,
    array['owner', 'admin']
  ) then
    raise exception using
      errcode = '42501',
      message = 'Only an owner or admin can convert this Customer Request';
  end if;

  if v_request.converted_work_order_id is not null then
    select *
    into v_work_order
    from public.work_orders
    where work_order_id = v_request.converted_work_order_id
      and company_id = v_request.company_id;

    if not found then
      raise exception using
        errcode = 'P0001',
        message =
          'Customer Request points to a Work Order that no longer exists';
    end if;

    return jsonb_build_object(
      'ok', true,
      'already_converted', true,
      'customer_request_id', v_request.customer_request_id,
      'work_order_id', v_work_order.work_order_id,
      'work_order_number', v_work_order.work_order_number,
      'status', v_request.status,
      'converted_at', v_request.converted_at
    );
  end if;

  if v_request.status <> 'accepted' then
    raise exception using
      errcode = 'P0001',
      message =
        'Only an accepted Customer Request can be converted to a Work Order';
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
  where c.customer_id = v_request.customer_id
    and c.company_id = v_request.company_id;

  select l.address
  into v_service_address
  from public.locations l
  where l.location_id = v_request.location_id
    and l.company_id = v_request.company_id;

  v_customer_name :=
    coalesce(v_customer_name, v_request.customer_contact_name);

  v_customer_phone :=
    coalesce(v_customer_phone, v_request.customer_contact_phone);

  v_customer_email :=
    coalesce(v_customer_email, v_request.customer_contact_email);

  v_service_address :=
    coalesce(v_service_address, v_request.service_address);

  v_work_order_number :=
    public.allocate_next_work_order_number(v_request.company_id);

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
    v_request.company_id,
    v_uid,
    'new',
    coalesce(nullif(btrim(v_request.priority), ''), 'medium'),
    v_request.request_title,
    v_customer_name,
    v_customer_phone,
    v_customer_email,
    v_service_address,
    coalesce(
      nullif(btrim(v_request.request_description), ''),
      v_request.request_title
    ),
    v_request.requested_for,
    v_request.customer_id,
    v_request.location_id,
    v_work_order_number,
    v_now,
    v_now
  )
  returning *
  into v_work_order;

  update public.customer_requests
  set
    status = 'converted_to_work_order',
    converted_work_order_id = v_work_order.work_order_id,
    converted_at = v_now,
    updated_at = v_now
  where customer_request_id = v_request.customer_request_id
    and company_id = v_request.company_id;

  return jsonb_build_object(
    'ok', true,
    'already_converted', false,
    'customer_request_id', v_request.customer_request_id,
    'work_order_id', v_work_order.work_order_id,
    'work_order_number', v_work_order.work_order_number,
    'status', 'converted_to_work_order',
    'converted_at', v_now
  );
end;
$function$;

comment on function public.convert_customer_request_to_work_order(uuid) is
  'Atomically converts one accepted Customer Request into a Work Order and links both records.';

revoke all on function public.convert_customer_request_to_work_order(uuid)
from public;

revoke all on function public.convert_customer_request_to_work_order(uuid)
from anon;

revoke all on function public.convert_customer_request_to_work_order(uuid)
from authenticated;

grant execute
on function public.convert_customer_request_to_work_order(uuid)
to authenticated;

commit;
