-- Alta independiente con la configuración revisada por el operador.
create function public.duplicate_court(p_venue uuid, p_source uuid, p_court jsonb, p_hours jsonb, p_prices jsonb)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  result uuid;
  label text := btrim(p_court->>'name');
begin
  if public.has_venue_perm(p_venue, '{canchas}') is not true or not exists (
    select 1 from public.courts where venue_id=p_venue and id=p_source
  ) then raise insufficient_privilege; end if;
  if coalesce(length(label),0) not between 1 and 60
     or (p_court->>'slot_minutes')::int not between 30 and 240
     or jsonb_typeof(p_hours) is distinct from 'array'
     or jsonb_typeof(p_prices) is distinct from 'array' then
    raise invalid_parameter_value;
  end if;
  perform pg_catalog.pg_advisory_xact_lock(hashtext(p_venue::text), hashtext(lower(label)));
  if exists (select from public.courts where venue_id=p_venue and lower(btrim(name))=lower(label))
    then raise unique_violation; end if;
  insert into public.courts(venue_id,name,sport_id,slot_minutes,active,surface,covered,lit,has_locker_room,format,notes)
    values(p_venue,label,(p_court->>'sport_id')::uuid,(p_court->>'slot_minutes')::int,
      (p_court->>'active')::boolean,p_court->>'surface',(p_court->>'covered')::boolean,
      (p_court->>'lit')::boolean,(p_court->>'has_locker_room')::boolean,p_court->>'format',p_court->>'notes')
    returning id into result;
  insert into public.court_hours(court_id,weekday,open_time,close_time)
    select result,weekday,open_time,close_time from jsonb_to_recordset(p_hours)
      as h(weekday smallint,open_time time,close_time time);
  insert into public.court_prices(court_id,weekday,from_time,to_time,price)
    select result,weekday,from_time,to_time,price from jsonb_to_recordset(p_prices)
      as p(weekday smallint,from_time time,to_time time,price numeric);
  insert into public.audit_log(profile_id,venue_id,entity,entity_id,action,new_data)
    values(auth.uid(),p_venue,'court',result,'create',jsonb_build_object('source',p_source,'name',label));
  return result;
end $$;
revoke all on function public.duplicate_court(uuid,uuid,jsonb,jsonb,jsonb) from public, anon;
grant execute on function public.duplicate_court(uuid,uuid,jsonb,jsonb,jsonb) to authenticated;
