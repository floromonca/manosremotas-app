-- 2026-08-04_secure_work_order_item_mutations.sql
-- Secures direct mutations on work_order_items.
--
-- Rules:
-- - owner/admin may manage items without an open shift.
-- - tech must have an open shift and be assigned to the Work Order.
-- - other company roles cannot mutate Work Order items.
-- - tech inserts are always unpriced extra items.
-- - tech may update only qty_done, tech_note, and the description of extras.
-- - only owner/admin may delete items.
-- - existing trusted RPC bypass remains supported.

create or replace function public.trg_work_order_items_guardrails()
returns trigger
language plpgsql
security definer
set search_path = public
as $function$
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

drop trigger if exists trg_work_order_items_guardrails
on public.work_order_items;

create trigger trg_work_order_items_guardrails
before insert or update or delete
on public.work_order_items
for each row
execute function public.trg_work_order_items_guardrails();
