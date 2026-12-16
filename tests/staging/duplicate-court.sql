-- Solo datos sintéticos locales. Ejecutar con ON_ERROR_STOP.
begin;
select set_config('request.jwt.claim.sub', owner_id::text,true) from public.venues where id='b2c3d4e5-0000-0000-0000-000000000001';
set local role authenticated;
do $$
declare
  v uuid := 'b2c3d4e5-0000-0000-0000-000000000001';
  src uuid := 'c3d4e5f6-0000-0000-0000-000000000001';
  copy_id uuid; cfg jsonb; h jsonb; p jsonb;
begin
  select to_jsonb(c)||'{"name":"Prueba copia"}' into cfg from (select sport_id,slot_minutes,active,surface,covered,lit,has_locker_room,format,notes from public.courts where id=src) c;
  select jsonb_agg(t) into h from (select weekday,open_time,close_time from public.court_hours where court_id=src) t;
  select jsonb_agg(t) into p from (select weekday,from_time,to_time,price from public.court_prices where court_id=src) t;
  copy_id:=public.duplicate_court(v,src,cfg,h,p);
  assert copy_id<>src and jsonb_array_length(h)>0 and jsonb_array_length(p)>0;
  assert (select count(*) from public.court_hours where court_id=copy_id)=jsonb_array_length(h);
  assert (select count(*) from public.court_prices where court_id=copy_id)=jsonb_array_length(p);
  assert not exists(select from public.bookings where court_id=copy_id);
  delete from public.court_prices where court_id=copy_id;
  assert (select sum(price) from public.court_prices where court_id=src)=(select sum((x->>'price')::numeric) from jsonb_array_elements(p) x);
  begin
    perform public.duplicate_court(v,src,cfg||'{"name":"Parcial"}',h,'[{"weekday":0,"from_time":"bad"}]');
    raise exception 'accepted invalid price';
  exception when invalid_datetime_format then null; end;
  assert not exists(select from public.courts where name='Parcial');
  begin
    perform public.duplicate_court(gen_random_uuid(),src,cfg,h,p);
    raise exception 'accepted other venue';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
select set_config('request.jwt.claim.sub',profile_id::text,true) from public.venue_members where role='manager' and venue_id='b2c3d4e5-0000-0000-0000-000000000001' limit 1;
set local role authenticated;
do $$ begin
  perform public.duplicate_court('b2c3d4e5-0000-0000-0000-000000000001','c3d4e5f6-0000-0000-0000-000000000001','{}','[]','[]');
  raise exception 'accepted manager without permission';
exception when insufficient_privilege then null; end $$;
reset role;
update public.venue_members set permissions=ARRAY['canchas']
where profile_id=auth.uid() and venue_id='b2c3d4e5-0000-0000-0000-000000000001';
set local role authenticated;
do $$ begin
  perform public.duplicate_court(venue_id,id,to_jsonb(c)||'{"name":"Copia empleado"}','[]','[]')
  from (select id,venue_id,sport_id,slot_minutes,active,surface,covered,lit,has_locker_room,format,notes from public.courts) c where id='c3d4e5f6-0000-0000-0000-000000000001';
  assert found;
end $$;
rollback;
