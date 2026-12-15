-- Contención de altas simultáneas en la misma cancha y hora de inicio.
-- Adquirir antes del INSERT evita que dos tuplas especulativas se esperen
-- entre sí al verificar la exclusión GiST. no_overlap sigue siendo obligatoria
-- para cualquier solapamiento, incluso cuando difieren los horarios de inicio.
create function public.lock_booking_start() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext(new.court_id::text),
    pg_catalog.hashtext(extract(epoch from lower(new.period))::text)
  );
  return new;
end;
$$;

revoke all on function public.lock_booking_start() from public, anon, authenticated;

create trigger booking_start_lock
before insert on public.bookings
for each row when (new.status in ('hold', 'confirmed'))
execute function public.lock_booking_start();
