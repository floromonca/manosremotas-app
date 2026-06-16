-- Partner Technical Service Report photo RPCs
-- Metadata is stored in partner_technical_service_report_photos.
-- Files can reuse the existing public storage bucket, but metadata writes go through RPCs.

create or replace function public.get_partner_technical_service_report_photos(
  p_partner_assignment_id uuid
)
returns table (
  photo_id uuid,
  partner_technical_service_report_id uuid,
  partner_assignment_id uuid,
  company_id uuid,
  partner_company_id uuid,
  uploaded_by uuid,
  category text,
  file_url text,
  caption text,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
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
$$;

create or replace function public.create_partner_technical_service_report_photo(
  p_partner_assignment_id uuid,
  p_category text,
  p_file_url text,
  p_caption text default null
)
returns table (
  photo_id uuid,
  partner_technical_service_report_id uuid,
  partner_assignment_id uuid,
  company_id uuid,
  partner_company_id uuid,
  uploaded_by uuid,
  category text,
  file_url text,
  caption text,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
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
$$;

create or replace function public.delete_partner_technical_service_report_photo(
  p_photo_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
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
$$;

do $$
declare
  v_function regprocedure;
begin
  for v_function in
    select p.oid::regprocedure
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in (
        'get_partner_technical_service_report_photos',
        'create_partner_technical_service_report_photo',
        'delete_partner_technical_service_report_photo'
      )
  loop
    execute format('revoke all on function %s from public', v_function);
    execute format('grant execute on function %s to authenticated', v_function);
  end loop;
end;
$$;
