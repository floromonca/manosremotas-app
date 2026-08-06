create table if not exists public.customer_requests (
    customer_request_id uuid primary key default gen_random_uuid(),

    company_id uuid not null references public.companies(company_id) on delete cascade,
    customer_id uuid null references public.customers(customer_id) on delete set null,
    location_id uuid null references public.locations(location_id) on delete set null,

    request_title text not null,
    request_description text null,

    priority text not null default 'medium',
    status text not null default 'submitted',

    customer_contact_name text null,
    customer_contact_email text null,
    customer_contact_phone text null,

    site_label text null,
    service_address text null,

    requested_for timestamptz null,

    submitted_by uuid null default auth.uid(),
    submitted_at timestamptz not null default now(),

    reviewed_by uuid null,
    reviewed_at timestamptz null,

    converted_work_order_id uuid null references public.work_orders(work_order_id) on delete set null,
    converted_at timestamptz null,

    provider_notes text null,
    rejection_reason text null,

    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),

    constraint customer_requests_priority_check
        check (priority in ('low', 'medium', 'high', 'urgent')),

    constraint customer_requests_status_check
        check (
            status in (
                'submitted',
                'under_review',
                'needs_more_info',
                'accepted',
                'rejected',
                'converted_to_work_order',
                'cancelled'
            )
        )
);

create index if not exists customer_requests_company_id_idx
    on public.customer_requests (company_id);

create index if not exists customer_requests_customer_id_idx
    on public.customer_requests (customer_id);

create index if not exists customer_requests_location_id_idx
    on public.customer_requests (location_id);

create index if not exists customer_requests_status_idx
    on public.customer_requests (status);

create index if not exists customer_requests_priority_idx
    on public.customer_requests (priority);

create index if not exists customer_requests_submitted_at_idx
    on public.customer_requests (submitted_at desc);

create index if not exists customer_requests_converted_work_order_id_idx
    on public.customer_requests (converted_work_order_id);

alter table public.customer_requests enable row level security;

drop policy if exists customer_requests_select_admin_viewer
    on public.customer_requests;

create policy customer_requests_select_admin_viewer
    on public.customer_requests
    for select
    to authenticated
    using (
        is_company_role(
            company_id,
            array['owner'::text, 'admin'::text, 'office_staff'::text, 'viewer'::text]
        )
    );

drop policy if exists customer_requests_insert_admin_staff
    on public.customer_requests;

create policy customer_requests_insert_admin_staff
    on public.customer_requests
    for insert
    to authenticated
    with check (
        is_company_role(
            company_id,
            array['owner'::text, 'admin'::text, 'office_staff'::text]
        )
    );

drop policy if exists customer_requests_update_admin_staff
    on public.customer_requests;

create policy customer_requests_update_admin_staff
    on public.customer_requests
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
