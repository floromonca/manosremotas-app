-- 2026-06-23_child_work_order_items_guardrail_bypass.sql
-- Allows the secure child Work Order RPC to create initial operational scope items
-- without requiring a technician shift, while preserving normal guardrails.

create or replace function public.trg_work_order_items_guardrails()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  is_admin boolean;
  has_shift boolean;
begin
  -- Controlled bypass used only by trusted server-side RPC operations.
  -- This does not affect normal frontend item operations.
  if current_setting('app.bypass_work_order_items_guardrails', true) = 'on' then
    return new;
  end if;

  -- ¿Es admin/owner en esta company?
  is_admin := is_company_role(new.company_id, auth.uid(), array['owner','admin']);

  -- Shift gate solo para TECH (no-admin)
  if not is_admin then
    select exists(
      select 1
      from public.shifts s
      where s.company_id = new.company_id
        and s.user_id = auth.uid()
        and s.check_out_at is null
    ) into has_shift;

    if not has_shift then
      raise exception 'Shift cerrado: no puedes operar work_order_items';
    end if;
  end if;

  -- INSERT rules
  if tg_op = 'INSERT' then
    if not is_admin then
      new.item_type := coalesce(new.item_type, 'extra');
      new.pricing_status := 'pending_pricing';
      new.unit_price := 0;
      new.qty_planned := null;
    else
      new.item_type := coalesce(new.item_type, 'planned');
      new.pricing_status := coalesce(new.pricing_status, 'priced');
      new.qty_planned := coalesce(new.qty_planned, new.quantity);
    end if;

    return new;
  end if;

  -- UPDATE rules
  if tg_op = 'UPDATE' then
    if not is_admin then
      if new.unit_price is distinct from old.unit_price
        or new.taxable is distinct from old.taxable
        or new.uom is distinct from old.uom
        or new.qty_planned is distinct from old.qty_planned
        or new.pricing_status is distinct from old.pricing_status
        or new.catalog_item_id is distinct from old.catalog_item_id
        or new.quantity is distinct from old.quantity
      then
        raise exception 'TECH solo puede actualizar qty_done y tech_note';
      end if;

      if new.description is distinct from old.description then
        if coalesce(old.item_type, '') <> 'extra' then
          raise exception 'TECH solo puede editar description en extras';
        end if;
      end if;

      return new;
    end if;

    if coalesce(old.pricing_status, '') = 'pending_pricing'
       and coalesce(new.unit_price, 0) > 0 then
      new.pricing_status := 'priced';
    end if;

    new.qty_planned := coalesce(new.qty_planned, new.quantity);

    return new;
  end if;

  return new;
end;
$function$;

create or replace function public.create_child_work_order_from_parent(
  p_parent_work_order_id uuid,
  p_parent_company_id uuid,
  p_child_company_id uuid,
  p_relationship_id uuid,
  p_job_type text,
  p_description text,
  p_priority text,
  p_scheduled_for timestamptz,
  p_customer_name text,
  p_customer_email text,
  p_customer_phone text,
  p_service_address text,
  p_scope_items jsonb default '[]'::jsonb
)
returns table (
  child_work_order_id uuid,
  child_work_order_number text,
  link_id uuid
)
language plpgsql
security definer
set search_path = public
as $$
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
$$;

revoke all on function public.create_child_work_order_from_parent(
  uuid, uuid, uuid, uuid, text, text, text, timestamptz, text, text, text, text, jsonb
) from public;

grant execute on function public.create_child_work_order_from_parent(
  uuid, uuid, uuid, uuid, text, text, text, timestamptz, text, text, text, text, jsonb
) to authenticated;
