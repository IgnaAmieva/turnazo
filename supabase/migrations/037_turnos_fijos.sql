-- ============================================================
-- 037 — Turnos fijos (rama mejoras-dic). SIN APLICAR: la aplica el revisor.
--
-- Ya existía la tabla recurring_bookings (001: cancha, día, hora, nombre y
-- teléfono) y bookings.recurring_id, pero ninguna pantalla los usaba. Se
-- completa la tabla y se usa el mismo mecanismo que las clases (033): la
-- serie genera turnos reales en bookings, 12 semanas adelante, y se repone
-- sola (panel_recurring_topup al abrir la agenda).
--
--  - Cada día es un turno normal (kind 'booking', source 'manual',
--    recurring_id = la serie), con el precio de la cancha a esa hora: el
--    público no lo puede reservar (la restricción no_overlap ya lo impide) y la
--    caja lo cobra como cualquier turno cuando se marca pagado.
--  - Cancelar UN día: el botón "Cancelar" de siempre de la agenda (status
--    cancelled). El repositor no lo vuelve a crear: se saltea toda fecha que ya
--    tenga un turno de la serie, cancelado o no.
--  - Dar de baja la serie desde una fecha: ends_on = fecha - 1 y se cancelan los
--    turnos futuros de la serie desde esa fecha (panel_end_recurring).
--  - Las fechas donde la cancha ya está ocupada se saltean y se devuelven
--    (conflicts) para avisarle al dueño.
-- ============================================================

-- ── Columnas nuevas ──────────────────────────────────────────────────────
ALTER TABLE public.recurring_bookings
  ADD COLUMN IF NOT EXISTS venue_id     uuid REFERENCES public.venues(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS duration_min integer,
  ADD COLUMN IF NOT EXISTS starts_on    date,
  ADD COLUMN IF NOT EXISTS ends_on      date,
  ADD COLUMN IF NOT EXISTS created_by   uuid REFERENCES public.profiles(id) ON DELETE SET NULL;

-- Filas viejas (si hubiera): completar desde la cancha
UPDATE public.recurring_bookings r
   SET venue_id = c.venue_id, duration_min = coalesce(r.duration_min, c.slot_minutes), starts_on = coalesce(r.starts_on, r.created_at::date)
  FROM public.courts c
 WHERE c.id = r.court_id AND (r.venue_id IS NULL OR r.duration_min IS NULL OR r.starts_on IS NULL);

ALTER TABLE public.recurring_bookings
  ALTER COLUMN venue_id SET NOT NULL,
  ALTER COLUMN duration_min SET NOT NULL,
  ALTER COLUMN starts_on SET NOT NULL;

DO $$ BEGIN
  ALTER TABLE public.recurring_bookings ADD CONSTRAINT recurring_duration CHECK (duration_min BETWEEN 30 AND 300);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.recurring_bookings ADD CONSTRAINT recurring_dates CHECK (ends_on IS NULL OR ends_on >= starts_on);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE INDEX IF NOT EXISTS recurring_bookings_venue ON public.recurring_bookings (venue_id) WHERE active;
CREATE INDEX IF NOT EXISTS bookings_recurring ON public.bookings (recurring_id) WHERE recurring_id IS NOT NULL;

-- RLS: la política recurring_member_all (032) ya deja leer y escribir al equipo
-- del complejo. El panel igual escribe solo por las funciones de abajo.
-- La agenda necesita saber qué turno es de una serie (marca "Fijo"):
GRANT SELECT (recurring_id) ON public.bookings TO authenticated;

-- ── Precio de la cancha a esa hora (el de court_prices, o NULL) ───────────
CREATE OR REPLACE FUNCTION public._court_price_at(p_court_id uuid, p_weekday smallint, p_time time)
RETURNS numeric
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT price FROM public.court_prices
   WHERE court_id = p_court_id AND weekday = p_weekday
     AND from_time <= p_time AND (to_time > p_time OR to_time <= from_time)
   ORDER BY from_time DESC LIMIT 1;
$$;

-- ── Genera los turnos de una serie hasta 12 semanas adelante ─────────────
CREATE OR REPLACE FUNCTION public._recurring_fill(p_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_r        record;
  v_today    date := (now() AT TIME ZONE 'America/Argentina/Mendoza')::date;
  v_from     date;
  v_to       date;
  v_day      date;
  v_start    timestamptz;
  v_end      timestamptz;
  v_price    numeric;
  v_created  integer := 0;
  v_conflict date[] := '{}';
BEGIN
  SELECT * INTO v_r FROM public.recurring_bookings WHERE id = p_id AND active;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('created', 0, 'conflicts', '[]'::jsonb);
  END IF;
  v_from := greatest(v_today, v_r.starts_on);
  v_to   := least(v_today + 83, coalesce(v_r.ends_on, v_today + 83));
  IF v_to < v_from THEN
    RETURN jsonb_build_object('created', 0, 'conflicts', '[]'::jsonb);
  END IF;
  v_price := public._court_price_at(v_r.court_id, v_r.weekday, v_r.start_time);

  FOR v_day IN SELECT d::date FROM generate_series(v_from, v_to, interval '1 day') d LOOP
    CONTINUE WHEN extract(dow FROM v_day)::smallint <> v_r.weekday;
    v_start := (v_day + v_r.start_time) AT TIME ZONE 'America/Argentina/Mendoza';
    v_end   := v_start + make_interval(mins => v_r.duration_min);
    CONTINUE WHEN v_start <= now();
    -- Ya hay un turno de la serie ese día (aunque esté cancelado: cancelar un día no se deshace solo)
    CONTINUE WHEN EXISTS (
      SELECT 1 FROM public.bookings b WHERE b.recurring_id = v_r.id AND lower(b.period) = v_start
    );
    BEGIN
      INSERT INTO public.bookings (
        court_id, venue_id, period, kind, source, status,
        customer_name, customer_phone, price_total, deposit_amount, amount_paid,
        payment_status, cancel_token, created_by, recurring_id
      ) VALUES (
        v_r.court_id, v_r.venue_id, tstzrange(v_start, v_end, '[)'), 'booking', 'manual', 'confirmed',
        v_r.customer_name, v_r.customer_phone, v_price, 0, 0,
        'unpaid',
        replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''),
        coalesce(auth.uid(), v_r.created_by), v_r.id
      );
      v_created := v_created + 1;
    EXCEPTION WHEN exclusion_violation THEN
      v_conflict := v_conflict || v_day;
    END;
  END LOOP;
  RETURN jsonb_build_object('created', v_created, 'conflicts', to_jsonb(v_conflict));
END;
$$;

-- ── Alta de un turno fijo ────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.panel_create_recurring(
  p_venue_id     uuid,
  p_court_id     uuid,
  p_weekday      smallint,   -- 0 = domingo … 6 = sábado (como court_hours)
  p_start_time   time,
  p_duration_min integer,
  p_name         text,
  p_phone        text,       -- normalizado 549…
  p_starts_on    date,
  p_ends_on      date DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_id   uuid;
  v_fill jsonb;
  v_today date := (now() AT TIME ZONE 'America/Argentina/Mendoza')::date;
BEGIN
  IF NOT public.is_venue_member(p_venue_id) THEN
    RETURN jsonb_build_object('error', 'not_member');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.courts WHERE id = p_court_id AND venue_id = p_venue_id AND active) THEN
    RETURN jsonb_build_object('error', 'invalid_court');
  END IF;
  IF p_weekday IS NULL OR p_weekday NOT BETWEEN 0 AND 6 THEN
    RETURN jsonb_build_object('error', 'invalid_weekday');
  END IF;
  IF p_start_time IS NULL OR p_duration_min IS NULL OR p_duration_min NOT BETWEEN 30 AND 300 THEN
    RETURN jsonb_build_object('error', 'invalid_times');
  END IF;
  IF p_name IS NULL OR char_length(btrim(p_name)) NOT BETWEEN 2 AND 60 THEN
    RETURN jsonb_build_object('error', 'invalid_name');
  END IF;
  IF p_phone IS NULL OR p_phone !~ '^549[0-9]{8,11}$' THEN
    RETURN jsonb_build_object('error', 'invalid_phone');
  END IF;
  IF p_starts_on IS NULL OR p_starts_on < v_today - 7 OR (p_ends_on IS NOT NULL AND p_ends_on < p_starts_on) THEN
    RETURN jsonb_build_object('error', 'invalid_dates');
  END IF;

  INSERT INTO public.recurring_bookings (court_id, venue_id, weekday, start_time, duration_min, customer_name, customer_phone, starts_on, ends_on, created_by)
  VALUES (p_court_id, p_venue_id, p_weekday, p_start_time, p_duration_min, btrim(p_name), p_phone, p_starts_on, p_ends_on, auth.uid())
  RETURNING id INTO v_id;

  v_fill := public._recurring_fill(v_id);
  INSERT INTO public.audit_log (profile_id, venue_id, entity, entity_id, action, new_data)
  VALUES (auth.uid(), p_venue_id, 'recurring_booking', v_id, 'create',
          jsonb_build_object('court_id', p_court_id, 'weekday', p_weekday, 'start_time', p_start_time,
                             'duration_min', p_duration_min, 'starts_on', p_starts_on, 'ends_on', p_ends_on) || v_fill);
  RETURN jsonb_build_object('ok', true, 'id', v_id) || v_fill;
END;
$$;

-- ── Baja de la serie desde una fecha (incluida) ──────────────────────────
CREATE OR REPLACE FUNCTION public.panel_end_recurring(p_id uuid, p_from date)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_r record;
  v_n integer;
  v_from timestamptz;
BEGIN
  SELECT * INTO v_r FROM public.recurring_bookings WHERE id = p_id FOR UPDATE;
  IF NOT FOUND OR NOT public.is_venue_member(v_r.venue_id) THEN
    RETURN jsonb_build_object('error', 'not_found');
  END IF;
  IF p_from IS NULL THEN
    RETURN jsonb_build_object('error', 'invalid_dates');
  END IF;
  v_from := p_from::timestamp AT TIME ZONE 'America/Argentina/Mendoza';

  UPDATE public.recurring_bookings
     SET ends_on = greatest(starts_on, p_from - 1),
         active  = (p_from > starts_on),
         updated_at = now()
   WHERE id = p_id;

  -- Turnos de la serie desde esa fecha que todavía no se jugaron ni se pagaron
  UPDATE public.bookings SET status = 'cancelled', updated_at = now()
   WHERE recurring_id = p_id AND status = 'confirmed'
     AND lower(period) >= greatest(v_from, now())
     AND amount_paid = 0;
  GET DIAGNOSTICS v_n = ROW_COUNT;

  INSERT INTO public.audit_log (profile_id, venue_id, entity, entity_id, action, new_data)
  VALUES (auth.uid(), v_r.venue_id, 'recurring_booking', p_id, 'end', jsonb_build_object('from', p_from, 'cancelled', v_n));
  RETURN jsonb_build_object('ok', true, 'venue_id', v_r.venue_id, 'cancelled', v_n);
END;
$$;

-- ── Repone las series del complejo (se llama al abrir la agenda) ─────────
CREATE OR REPLACE FUNCTION public.panel_recurring_topup(p_venue_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_id uuid;
  v_n  integer := 0;
BEGIN
  IF NOT public.is_venue_member(p_venue_id) THEN
    RETURN jsonb_build_object('error', 'not_member');
  END IF;
  FOR v_id IN SELECT id FROM public.recurring_bookings WHERE venue_id = p_venue_id AND active LOOP
    v_n := v_n + coalesce((public._recurring_fill(v_id) ->> 'created')::integer, 0);
  END LOOP;
  RETURN jsonb_build_object('ok', true, 'created', v_n);
END;
$$;

-- ── Permisos ─────────────────────────────────────────────────────────────
REVOKE ALL ON FUNCTION public._court_price_at(uuid, smallint, time) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._recurring_fill(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.panel_create_recurring(uuid, uuid, smallint, time, integer, text, text, date, date) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.panel_end_recurring(uuid, date) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.panel_recurring_topup(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.panel_create_recurring(uuid, uuid, smallint, time, integer, text, text, date, date) TO authenticated;
GRANT EXECUTE ON FUNCTION public.panel_end_recurring(uuid, date) TO authenticated;
GRANT EXECUTE ON FUNCTION public.panel_recurring_topup(uuid) TO authenticated;
