-- Ejecutar con psql -XAtq antes de 042. Conservar el resultado fuera del repositorio.
select 'BEGIN;';
select 'SET LOCAL lock_timeout = ''5s'';';
select pg_get_functiondef(oid)||';' from pg_proc
where pronamespace='public'::regnamespace and proname in
('panel_sell','panel_member_names','panel_set_invite_permissions');
select format('DROP POLICY IF EXISTS %I ON public.%I; CREATE POLICY %I ON public.%I FOR %s TO authenticated USING (%s)%s;',
 policyname,tablename,policyname,tablename,cmd,qual,
 case when with_check is null then '' else ' WITH CHECK ('||with_check||')' end)
from pg_policies where schemaname='public' and roles='{authenticated}' and policyname in
('bookings_team_read','payments_member_read','sales_member_read','sale_items_member_read',
'tournaments_member_read','tournament_teams_member_read','recurring_member_all');
select 'REVOKE SELECT (id,venue_id,court_id,weekday,start_time,duration_min,customer_name,customer_phone,starts_on,ends_on,active) ON public.recurring_bookings FROM authenticated;';
select format('GRANT SELECT (%I) ON public.%I TO %I;',column_name,table_name,grantee)
from information_schema.column_privileges
where table_schema='public' and privilege_type='SELECT' and
((table_name='bookings' and column_name='cancel_token' and grantee in ('anon','authenticated'))
or (table_name='recurring_bookings' and grantee='authenticated'
and not has_table_privilege('authenticated','public.recurring_bookings','SELECT')));
select 'DROP FUNCTION public.panel_stock_turnos(uuid), public.panel_extras_avisos(uuid),
public.panel_extras_listo(uuid,uuid), public.panel_caja_resumen(uuid,timestamptz,timestamptz);
NOTIFY pgrst, ''reload schema'';
COMMIT;';
