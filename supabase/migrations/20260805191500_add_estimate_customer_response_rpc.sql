begin;

create or replace function public.submit_estimate_customer_response(
  p_token_hash text,
  p_action text,
  p_responder_name text,
  p_responder_email text,
  p_comment text default null,
  p_user_agent text default null,
  p_ip_hash text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  v_now timestamptz := now();
  v_token public.estimate_review_tokens%rowtype;
  v_revision public.estimate_revisions%rowtype;
  v_estimate public.estimates%rowtype;
  v_existing_response public.estimate_customer_responses%rowtype;
  v_response public.estimate_customer_responses%rowtype;
  v_clean_name text;
  v_clean_email text;
  v_clean_comment text;
  v_resulting_status text;
begin
  if p_token_hash is null
     or p_token_hash !~ '^[0-9a-f]{64}$' then
    raise exception using
      errcode = '22023',
      message = 'Invalid Estimate review token';
  end if;

  if p_action not in (
    'approved',
    'changes_requested',
    'declined'
  ) then
    raise exception using
      errcode = '22023',
      message = 'Invalid Estimate response action';
  end if;

  v_clean_name := btrim(coalesce(p_responder_name, ''));
  v_clean_email := lower(btrim(coalesce(p_responder_email, '')));
  v_clean_comment := nullif(btrim(coalesce(p_comment, '')), '');

  if length(v_clean_name) < 1
     or length(v_clean_name) > 200 then
    raise exception using
      errcode = '22023',
      message = 'Responder name is required';
  end if;

  if length(v_clean_email) < 3
     or length(v_clean_email) > 320
     or position('@' in v_clean_email) <= 1 then
    raise exception using
      errcode = '22023',
      message = 'A valid responder email is required';
  end if;

  if v_clean_comment is not null
     and length(v_clean_comment) > 5000 then
    raise exception using
      errcode = '22023',
      message = 'Comment is too long';
  end if;

  if p_action = 'changes_requested'
     and v_clean_comment is null then
    raise exception using
      errcode = '22023',
      message = 'A comment is required when requesting changes';
  end if;

  select *
  into v_token
  from public.estimate_review_tokens
  where token_hash = p_token_hash
  for update;

  if not found then
    raise exception using
      errcode = 'P0002',
      message = 'Estimate review link was not found';
  end if;

  if v_token.revoked_at is not null then
    raise exception using
      errcode = 'P0001',
      message = 'Estimate review link has been revoked';
  end if;

  if v_token.expires_at is not null
     and v_token.expires_at <= v_now then
    raise exception using
      errcode = 'P0001',
      message = 'Estimate review link has expired';
  end if;

  select *
  into v_existing_response
  from public.estimate_customer_responses
  where estimate_review_token_id =
    v_token.estimate_review_token_id;

  if found then
    return jsonb_build_object(
      'ok', true,
      'already_recorded', true,
      'response_id',
        v_existing_response.estimate_customer_response_id,
      'estimate_id', v_existing_response.estimate_id,
      'revision_number',
        v_existing_response.revision_number,
      'action', v_existing_response.action,
      'status', v_existing_response.resulting_status,
      'responded_at', v_existing_response.responded_at
    );
  end if;

  select *
  into v_revision
  from public.estimate_revisions
  where estimate_revision_id =
      v_token.estimate_revision_id
    and estimate_id = v_token.estimate_id
    and company_id = v_token.company_id;

  if not found then
    raise exception using
      errcode = 'P0002',
      message = 'Estimate revision was not found';
  end if;

  select *
  into v_estimate
  from public.estimates
  where estimate_id = v_token.estimate_id
    and company_id = v_token.company_id
  for update;

  if not found then
    raise exception using
      errcode = 'P0002',
      message = 'Estimate was not found';
  end if;

  if v_estimate.status <> 'sent' then
    raise exception using
      errcode = 'P0001',
      message =
        'Only a sent Estimate can receive a customer response';
  end if;

  v_resulting_status :=
    case p_action
      when 'approved' then 'approved'
      when 'changes_requested' then 'changes_requested'
      when 'declined' then 'rejected'
    end;

  insert into public.estimate_customer_responses (
    estimate_id,
    estimate_revision_id,
    estimate_review_token_id,
    company_id,
    revision_number,
    action,
    responder_name,
    responder_email,
    comment,
    previous_status,
    resulting_status,
    source,
    user_agent,
    ip_hash,
    responded_at
  )
  values (
    v_token.estimate_id,
    v_token.estimate_revision_id,
    v_token.estimate_review_token_id,
    v_token.company_id,
    v_revision.revision_number,
    p_action,
    v_clean_name,
    v_clean_email,
    v_clean_comment,
    'sent',
    v_resulting_status,
    'public_portal',
    nullif(btrim(coalesce(p_user_agent, '')), ''),
    nullif(btrim(coalesce(p_ip_hash, '')), ''),
    v_now
  )
  returning *
  into v_response;

  update public.estimates
  set
    status = v_resulting_status,
    approved_by = null,
    approved_at =
      case
        when p_action = 'approved' then v_now
        else null
      end,
    rejected_by = null,
    rejected_at =
      case
        when p_action = 'declined' then v_now
        else null
      end,
    rejection_reason =
      case
        when p_action = 'declined' then v_clean_comment
        else null
      end,
    updated_at = v_now
  where estimate_id = v_token.estimate_id
    and company_id = v_token.company_id;

  update public.estimate_review_tokens
  set
    first_used_at = coalesce(first_used_at, v_now),
    last_used_at = v_now,
    use_count = use_count + 1,
    updated_at = v_now
  where estimate_review_token_id =
    v_token.estimate_review_token_id;

  return jsonb_build_object(
    'ok', true,
    'already_recorded', false,
    'response_id',
      v_response.estimate_customer_response_id,
    'estimate_id', v_response.estimate_id,
    'revision_number', v_response.revision_number,
    'action', v_response.action,
    'status', v_response.resulting_status,
    'responded_at', v_response.responded_at
  );
end;
$function$;

comment on function public.submit_estimate_customer_response(
  text,
  text,
  text,
  text,
  text,
  text,
  text
) is
  'Atomically records one public customer response and updates the corresponding sent Estimate.';

revoke all on function public.submit_estimate_customer_response(
  text,
  text,
  text,
  text,
  text,
  text,
  text
) from public;

revoke all on function public.submit_estimate_customer_response(
  text,
  text,
  text,
  text,
  text,
  text,
  text
) from anon;

revoke all on function public.submit_estimate_customer_response(
  text,
  text,
  text,
  text,
  text,
  text,
  text
) from authenticated;

grant execute on function public.submit_estimate_customer_response(
  text,
  text,
  text,
  text,
  text,
  text,
  text
) to service_role;

commit;
