-- Ejecutar con el mismo rol y search_path antes y despu?s.
with f as (
  select proname, md5(pg_get_functiondef(oid)) h, prosecdef, proconfig,
         has_function_privilege('anon',oid,'execute') a,
         has_function_privilege('authenticated',oid,'execute') b
  from pg_proc where pronamespace='public'::regnamespace and prokind='f'
  and not exists (select from pg_depend d where d.objid=pg_proc.oid and d.deptype='e')
), p as (
  select tablename,policyname,qual,with_check,roles,cmd
  from pg_policies where schemaname='public'
), c as (
  select table_name,column_name,data_type,is_nullable
  from information_schema.columns where table_schema='public'
), g as (
  select table_name,column_name,privilege_type,grantee
  from information_schema.column_privileges where table_schema='public'
    and grantee in ('anon','authenticated','PUBLIC')
)
select
  (select md5(string_agg(f::text,'' order by f::text)) from f) functions,
  (select md5(string_agg(p::text,'' order by p::text)) from p) policies,
  (select md5(string_agg(c::text,'' order by c::text)) from c) cols,
  (select md5(string_agg(g::text,'' order by g::text)) from g) grants,
  count(*) filter(where prosecdef) sd,
  count(*) filter(where prosecdef and proconfig is null) unset,
  count(*) filter(where prosecdef and a) anon_exec,
  count(*) filter(where prosecdef and b) authenticated_exec
from f;
