-- ============================================================
-- 036 — Cuentas de jugador (rama mejoras-dic). SIN APLICAR: la aplica el revisor.
--
-- Hoy todo usuario nuevo nace 'owner' (009). Con esto:
--   1. Rol nuevo 'player'. El trigger lo asigna si el alta viene con
--      raw_user_meta_data.tipo = 'jugador' (lo manda /registro "Quiero reservar").
--      Cualquier otro alta sigue naciendo 'owner' (el flujo de dueño no cambia).
--      Nombre y teléfono del jugador van en user_metadata (los edita él mismo).
--   2. Un jugador NO puede dar de alta complejos (venues_owner_insert pide rol
--      'owner'). Si después tiene un complejo: become_owner() (solo de player a owner).
--   3. bookings.player_id: el turno hecho con la cuenta iniciada. Lo marca
--      link_my_booking() justo después de reservar, probando que el turno es
--      suyo con el cancel_token que devolvió create_booking (create_booking no cambia).
--   4. my_bookings(): "Mis turnos" (próximos y pasados) SOLO de los turnos
--      marcados con su player_id. A propósito NO se buscan turnos por teléfono:
--      el teléfono de la cuenta no está verificado y cualquiera podría escribir
--      el de otro y ver sus turnos (nombre, complejo, horario).
--      Sin columnas de pago ni el cancel_token completo: se devuelve el token
--      solo para armar el link /turnos/<token> del propio turno.
--   Reservar sin cuenta sigue exactamente igual (player_id queda NULL).
-- ============================================================

-- ── 1. Rol 'player' y trigger ────────────────────────────────────────────
ALTER TYPE public.user_role ADD VALUE IF NOT EXISTS 'player';

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.profiles (id, role)
  VALUES (
    NEW.id,
    (CASE WHEN NEW.raw_user_meta_data ->> 'tipo' = 'jugador' THEN 'player' ELSE 'owner' END)::public.user_role
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;

-- ── 2. Solo los dueños dan de alta complejos ─────────────────────────────
DROP POLICY IF EXISTS venues_owner_insert ON public.venues;
CREATE POLICY venues_owner_insert ON public.venues
  FOR INSERT TO authenticated
  WITH CHECK (owner_id = auth.uid() AND public.auth_role() = 'owner');

-- El jugador que después tiene un complejo pasa a dueño (nunca al revés, nunca a superadmin)
CREATE OR REPLACE FUNCTION public.become_owner()
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $fn$
  UPDATE public.profiles SET role = 'owner', updated_at = now()
  WHERE id = auth.uid() AND role::text = 'player'  -- ::text: el valor nuevo del enum no se puede usar literal en la misma transacción
  RETURNING true;
$fn$;
REVOKE ALL ON FUNCTION public.become_owner() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.become_owner() TO authenticated;

-- ── 3. Turnos de la cuenta ───────────────────────────────────────────────
ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS player_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS bookings_player_id ON public.bookings (player_id) WHERE player_id IS NOT NULL;

-- Marca como suyo un turno recién hecho. Prueba de que es suyo: el cancel_token.
CREATE OR REPLACE FUNCTION public.link_my_booking(p_booking_id uuid, p_cancel_token text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $fn$
DECLARE v_n integer;
BEGIN
  IF auth.uid() IS NULL OR public.auth_role()::text <> 'player' THEN
    RETURN false;
  END IF;
  UPDATE public.bookings
     SET player_id = auth.uid()
   WHERE id = p_booking_id
     AND cancel_token = p_cancel_token
     AND kind = 'booking'
     AND player_id IS NULL
     AND created_at > now() - interval '1 hour';
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN v_n = 1;
END;
$fn$;
REVOKE ALL ON FUNCTION public.link_my_booking(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.link_my_booking(uuid, text) TO authenticated;

-- "Mis turnos": los del jugador, con complejo, cancha y deporte. Próximos primero.
CREATE OR REPLACE FUNCTION public.my_bookings()
RETURNS TABLE (
  id            uuid,
  starts_at     timestamptz,
  ends_at       timestamptz,
  status        text,
  venue_id      uuid,
  venue_name    text,
  venue_address text,
  court_name    text,
  sport_slug    text,
  locality_slug text,
  price_total   numeric,
  cancel_token  text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $fn$
  SELECT b.id, lower(b.period), upper(b.period), b.status::text,
         v.id, v.name, v.address, c.name, s.slug, l.slug,
         b.price_total, b.cancel_token
    FROM public.bookings b
    JOIN public.courts c     ON c.id = b.court_id
    JOIN public.venues v     ON v.id = b.venue_id
    JOIN public.sports s     ON s.id = c.sport_id
    JOIN public.localities l ON l.id = v.locality_id
   WHERE b.player_id = auth.uid()
     AND b.kind = 'booking'
     AND b.status IN ('confirmed', 'completed', 'cancelled', 'no_show')
   ORDER BY lower(b.period) DESC
   LIMIT 200;
$fn$;
REVOKE ALL ON FUNCTION public.my_bookings() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_bookings() TO authenticated;
