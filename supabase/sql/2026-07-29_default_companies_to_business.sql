-- Temporarily grant full product access to all companies.
--
-- The Starter, Pro, and Business plan architecture remains intact.
-- During the current product validation stage:
--   - existing companies are moved to Business
--   - new companies default to Business
--   - subscriptions remain active
--   - trial dates and subscription end dates are cleared
--
-- Plan restrictions can be re-enabled later without rebuilding the
-- entitlement architecture.

begin;

alter table public.companies
    alter column plan_key set default 'business'::text,
    alter column subscription_status set default 'active'::text;

update public.companies
set
    plan_key = 'business',
    subscription_status = 'active',
    trial_started_at = null,
    trial_ends_at = null,
    subscription_started_at = coalesce(subscription_started_at, now()),
    subscription_ends_at = null
where
    plan_key is distinct from 'business'
    or subscription_status is distinct from 'active'
    or trial_started_at is not null
    or trial_ends_at is not null
    or subscription_started_at is null
    or subscription_ends_at is not null;

commit;
