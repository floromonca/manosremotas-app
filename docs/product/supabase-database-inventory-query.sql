-- Supabase Database Inventory Query — ManosRemotas
-- Purpose:
-- Inspect the real Supabase schema before implementing:
-- - company_relationships
-- - work_order_partner_assignments
--
-- Run this query in Supabase SQL Editor.
-- It is read-only.

with target_tables(table_name) as (
  values
    ('companies'),
    ('company_members'),
    ('profiles'),
    ('work_orders'),
    ('work_order_items'),
    ('work_order_photos'),
    ('work_order_check_ins'),
    ('work_order_reports'),
    ('invoices'),
    ('invoice_items'),
    ('invoice_work_orders'),
    ('shifts')
),

columns_inventory as (
  select
    'columns' as section,
    c.table_name as object_name,
    c.ordinal_position::text as sort_key,
    jsonb_build_object(
      'table_schema', c.table_schema,
      'table_name', c.table_name,
      'column_name', c.column_name,
      'ordinal_position', c.ordinal_position,
      'data_type', c.data_type,
      'udt_name', c.udt_name,
      'is_nullable', c.is_nullable,
      'column_default', c.column_default
    ) as details
  from information_schema.columns c
  join target_tables t on t.table_name = c.table_name
  where c.table_schema = 'public'
),

constraints_inventory as (
  select
    'constraints' as section,
    cls.relname as object_name,
    con.conname as sort_key,
    jsonb_build_object(
      'table_name', cls.relname,
      'constraint_name', con.conname,
      'constraint_type', con.contype,
      'definition', pg_get_constraintdef(con.oid)
    ) as details
  from pg_constraint con
  join pg_class cls on cls.oid = con.conrelid
  join pg_namespace ns on ns.oid = cls.relnamespace
  join target_tables t on t.table_name = cls.relname
  where ns.nspname = 'public'
),

indexes_inventory as (
  select
    'indexes' as section,
    i.tablename as object_name,
    i.indexname as sort_key,
    jsonb_build_object(
      'table_name', i.tablename,
      'index_name', i.indexname,
      'definition', i.indexdef
    ) as details
  from pg_indexes i
  join target_tables t on t.table_name = i.tablename
  where i.schemaname = 'public'
),

rls_inventory as (
  select
    'rls_status' as section,
    cls.relname as object_name,
    cls.relname as sort_key,
    jsonb_build_object(
      'table_name', cls.relname,
      'rls_enabled', cls.relrowsecurity,
      'rls_forced', cls.relforcerowsecurity
    ) as details
  from pg_class cls
  join pg_namespace ns on ns.oid = cls.relnamespace
  join target_tables t on t.table_name = cls.relname
  where ns.nspname = 'public'
    and cls.relkind in ('r', 'p')
),

policies_inventory as (
  select
    'policies' as section,
    p.tablename as object_name,
    p.policyname as sort_key,
    jsonb_build_object(
      'schema_name', p.schemaname,
      'table_name', p.tablename,
      'policy_name', p.policyname,
      'permissive', p.permissive,
      'roles', p.roles,
      'command', p.cmd,
      'using_expression', p.qual,
      'with_check_expression', p.with_check
    ) as details
  from pg_policies p
  join target_tables t on t.table_name = p.tablename
  where p.schemaname = 'public'
),

triggers_inventory as (
  select
    'triggers' as section,
    event_object_table as object_name,
    trigger_name as sort_key,
    jsonb_build_object(
      'trigger_name', trigger_name,
      'event_object_table', event_object_table,
      'event_manipulation', event_manipulation,
      'action_timing', action_timing,
      'action_statement', action_statement
    ) as details
  from information_schema.triggers
  join target_tables t on t.table_name = event_object_table
  where trigger_schema = 'public'
),

functions_inventory as (
  select
    'functions' as section,
    p.proname as object_name,
    p.proname as sort_key,
    jsonb_build_object(
      'function_name', p.proname,
      'arguments', pg_get_function_arguments(p.oid),
      'returns', pg_get_function_result(p.oid),
      'language', l.lanname,
      'security_definer', p.prosecdef,
      'definition_preview', left(pg_get_functiondef(p.oid), 4000)
    ) as details
  from pg_proc p
  join pg_namespace ns on ns.oid = p.pronamespace
  join pg_language l on l.oid = p.prolang
  where ns.nspname = 'public'
    and (
      p.proname ilike '%company%'
      or p.proname ilike '%work_order%'
      or p.proname ilike '%invoice%'
      or p.proname ilike '%member%'
      or p.proname ilike '%shift%'
      or p.proname ilike 'app_%'
    )
)

select *
from columns_inventory

union all
select *
from constraints_inventory

union all
select *
from indexes_inventory

union all
select *
from rls_inventory

union all
select *
from policies_inventory

union all
select *
from triggers_inventory

union all
select *
from functions_inventory

order by section, object_name, sort_key;
