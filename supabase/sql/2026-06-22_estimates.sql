create table if not exists public.estimates (
    estimate_id uuid primary key default gen_random_uuid(),

    company_id uuid not null references public.companies(company_id) on delete cascade,
    customer_id uuid null references public.customers(customer_id) on delete set null,
    location_id uuid null references public.locations(location_id) on delete set null,

    source_customer_request_id uuid null references public.customer_requests(customer_request_id) on delete set null,
    converted_work_order_id uuid null references public.work_orders(work_order_id) on delete set null,

    estimate_number text null,

    title text not null,
    description text null,

    status text not null default 'draft',
    priority text not null default 'medium',

    customer_name text null,
    customer_email text null,
    customer_phone text null,

    site_label text null,
    service_address text null,

    requested_for timestamptz null,
    valid_until date null,

    subtotal_amount numeric(12, 2) not null default 0,
    tax_amount numeric(12, 2) not null default 0,
    total_amount numeric(12, 2) not null default 0,

    notes text null,
    internal_notes text null,
    rejection_reason text null,

    created_by uuid null default auth.uid(),
    sent_by uuid null,
    sent_at timestamptz null,

    approved_by uuid null,
    approved_at timestamptz null,

    rejected_by uuid null,
    rejected_at timestamptz null,

    converted_at timestamptz null,

    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),

    constraint estimates_status_check
        check (
            status in (
                'draft',
                'sent',
                'approved',
                'rejected',
                'converted_to_work_order',
                'cancelled'
            )
        ),

    constraint estimates_priority_check
        check (priority in ('low', 'medium', 'high', 'urgent'))
);

create table if not exists public.estimate_items (
    estimate_item_id uuid primary key default gen_random_uuid(),

    estimate_id uuid not null references public.estimates(estimate_id) on delete cascade,

    item_order integer not null default 0,

    description text not null,
    quantity numeric(12, 2) not null default 1,
    unit text not null default 'each',

    unit_price numeric(12, 2) not null default 0,
    tax_rate numeric(7, 4) not null default 0,

    subtotal_amount numeric(12, 2) not null default 0,
    tax_amount numeric(12, 2) not null default 0,
    total_amount numeric(12, 2) not null default 0,

    notes text null,

    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create index if not exists estimates_company_id_idx
    on public.estimates (company_id);

create index if not exists estimates_customer_id_idx
    on public.estimates (customer_id);

create index if not exists estimates_location_id_idx
    on public.estimates (location_id);

create index if not exists estimates_status_idx
    on public.estimates (status);

create index if not exists estimates_priority_idx
    on public.estimates (priority);

create index if not exists estimates_created_at_idx
    on public.estimates (created_at desc);

create index if not exists estimates_source_customer_request_id_idx
    on public.estimates (source_customer_request_id);

create index if not exists estimates_converted_work_order_id_idx
    on public.estimates (converted_work_order_id);

create index if not exists estimate_items_estimate_id_idx
    on public.estimate_items (estimate_id);

create index if not exists estimate_items_item_order_idx
    on public.estimate_items (estimate_id, item_order);

alter table public.estimates enable row level security;
alter table public.estimate_items enable row level security;

drop policy if exists estimates_select_admin_staff_viewer
    on public.estimates;

create policy estimates_select_admin_staff_viewer
    on public.estimates
    for select
    to authenticated
    using (
        is_company_role(
            company_id,
            array['owner'::text, 'admin'::text, 'office_staff'::text, 'viewer'::text]
        )
    );

drop policy if exists estimates_insert_admin_staff
    on public.estimates;

create policy estimates_insert_admin_staff
    on public.estimates
    for insert
    to authenticated
    with check (
        is_company_role(
            company_id,
            array['owner'::text, 'admin'::text, 'office_staff'::text]
        )
    );

drop policy if exists estimates_update_admin_staff
    on public.estimates;

create policy estimates_update_admin_staff
    on public.estimates
    for update
    to authenticated
    using (
        is_company_role(
            company_id,
            array['owner'::text, 'admin'::text, 'office_staff'::text]
        )
    )
    with check (
        is_company_role(
            company_id,
            array['owner'::text, 'admin'::text, 'office_staff'::text]
        )
    );

drop policy if exists estimate_items_select_admin_staff_viewer
    on public.estimate_items;

create policy estimate_items_select_admin_staff_viewer
    on public.estimate_items
    for select
    to authenticated
    using (
        exists (
            select 1
            from public.estimates e
            where e.estimate_id = estimate_items.estimate_id
              and is_company_role(
                  e.company_id,
                  array['owner'::text, 'admin'::text, 'office_staff'::text, 'viewer'::text]
              )
        )
    );

drop policy if exists estimate_items_insert_admin_staff
    on public.estimate_items;

create policy estimate_items_insert_admin_staff
    on public.estimate_items
    for insert
    to authenticated
    with check (
        exists (
            select 1
            from public.estimates e
            where e.estimate_id = estimate_items.estimate_id
              and is_company_role(
                  e.company_id,
                  array['owner'::text, 'admin'::text, 'office_staff'::text]
              )
        )
    );

drop policy if exists estimate_items_update_admin_staff
    on public.estimate_items;

create policy estimate_items_update_admin_staff
    on public.estimate_items
    for update
    to authenticated
    using (
        exists (
            select 1
            from public.estimates e
            where e.estimate_id = estimate_items.estimate_id
              and is_company_role(
                  e.company_id,
                  array['owner'::text, 'admin'::text, 'office_staff'::text]
              )
        )
    )
    with check (
        exists (
            select 1
            from public.estimates e
            where e.estimate_id = estimate_items.estimate_id
              and is_company_role(
                  e.company_id,
                  array['owner'::text, 'admin'::text, 'office_staff'::text]
              )
        )
    );

drop policy if exists estimate_items_delete_admin_staff
    on public.estimate_items;

create policy estimate_items_delete_admin_staff
    on public.estimate_items
    for delete
    to authenticated
    using (
        exists (
            select 1
            from public.estimates e
            where e.estimate_id = estimate_items.estimate_id
              and is_company_role(
                  e.company_id,
                  array['owner'::text, 'admin'::text, 'office_staff'::text]
              )
        )
    );
