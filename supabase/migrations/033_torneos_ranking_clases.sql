-- ============================================================================
-- 033 — Torneos, ranking y clases (rama "torneos"). Va DESPUÉS de la 032
-- (usa is_venue_member, sales/caja y created_by en bookings).
--
--  - tournaments: nombre, rama, categoría (una, o dos seguidas: 3ª+4ª; nunca
--    salteadas ni tres), fechas, cupo de parejas, precio por pareja, flyer.
--  - tournament_teams: la dupla (los dos nombres, el celular y la categoría).
--    "Pagó" registra método y quién cobró; entra a la Caja como "Torneo".
--    Con el cupo lleno no se anota nadie más (se bloquea la fila del torneo).
--  - ranking_players: nombre, rama, categoría, puntos y torneos ganados por
--    categoría ({"3": 2, "4": 1}). Lo ve todo el mundo en la página del complejo.
--  - classes: entrenamientos (días, horario, cancha, lugares/ocupados, precio,
--    profe y su WhatsApp). La cancha queda bloqueada: se crean bloqueos
--    (bookings kind='block', class_id) para las próximas 12 semanas.
--
-- Los celulares de las duplas solo los ve el equipo del complejo. El público
-- ve los torneos (con lugares que quedan), el ranking y las clases.
-- Todo lo que escribe va por RPC: las tablas son de solo lectura para
-- authenticated. Re-ejecutable (DROP POLICY IF EXISTS antes de cada CREATE).
-- ============================================================================

-- ---------------------------------------------------------------------------
-- Tablas
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.tournaments (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  venue_id    uuid NOT NULL REFERENCES public.venues(id) ON DELETE CASCADE,
  name        text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 2 AND 80),
  rama        text NOT NULL CHECK (rama IN ('masculino', 'femenino')),
  cat_min     smallint NOT NULL CHECK (cat_min BETWEEN 1 AND 8),
  cat_max     smallint NOT NULL CHECK (cat_max BETWEEN 1 AND 8),
  start_date  date NOT NULL,
  end_date    date NOT NULL,
  capacity    integer NOT NULL CHECK (capacity BETWEEN 2 AND 256),
  price       numeric(12,2) NOT NULL DEFAULT 0 CHECK (price >= 0),
  flyer_path  text,
  closed      boolean NOT NULL DEFAULT false,
  created_by  uuid DEFAULT auth.uid(),
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  deleted_at  timestamptz,
  -- Una categoría, o dos seguidas (3ª+4ª). Nunca salteadas ni tres.
  CONSTRAINT tournaments_categories CHECK (cat_max = cat_min OR cat_max = cat_min + 1),
  CONSTRAINT tournaments_dates CHECK (end_date >= start_date AND end_date <= start_date + 13)
);
CREATE INDEX IF NOT EXISTS tournaments_venue_date ON public.tournaments (venue_id, start_date) WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS public.tournament_teams (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id uuid NOT NULL REFERENCES public.tournaments(id) ON DELETE CASCADE,
  venue_id      uuid NOT NULL REFERENCES public.venues(id) ON DELETE CASCADE,
  player1       text NOT NULL CHECK (char_length(btrim(player1)) BETWEEN 2 AND 60),
  player2       text NOT NULL CHECK (char_length(btrim(player2)) BETWEEN 2 AND 60),
  phone         text NOT NULL CHECK (phone ~ '^549[0-9]{8,11}$'),
  category      smallint NOT NULL CHECK (category BETWEEN 1 AND 8),
  paid_at       timestamptz,
  paid_method   text CHECK (paid_method IN ('efectivo', 'transferencia')),
  paid_amount   numeric(12,2),
  paid_by       uuid,
  created_by    uuid,               -- NULL = se anotó desde la app
  created_at    timestamptz NOT NULL DEFAULT now(),
  removed_at    timestamptz,
  removed_by    uuid
);
CREATE INDEX IF NOT EXISTS tournament_teams_t ON public.tournament_teams (tournament_id) WHERE removed_at IS NULL;
CREATE INDEX IF NOT EXISTS tournament_teams_paid ON public.tournament_teams (venue_id, paid_at) WHERE paid_at IS NOT NULL;
-- La misma dupla (mismo celular) no se anota dos veces en el mismo torneo
CREATE UNIQUE INDEX IF NOT EXISTS tournament_teams_phone_once
  ON public.tournament_teams (tournament_id, phone) WHERE removed_at IS NULL;

CREATE TABLE IF NOT EXISTS public.ranking_players (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  venue_id    uuid NOT NULL REFERENCES public.venues(id) ON DELETE CASCADE,
  rama        text NOT NULL CHECK (rama IN ('masculino', 'femenino')),
  name        text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 2 AND 60),
  category    smallint NOT NULL CHECK (category BETWEEN 1 AND 8),
  points      integer NOT NULL DEFAULT 0 CHECK (points BETWEEN 0 AND 1000000),
  wins        jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(wins) = 'object'),
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  updated_by  uuid
);
CREATE INDEX IF NOT EXISTS ranking_players_venue ON public.ranking_players (venue_id, rama, points DESC);

CREATE TABLE IF NOT EXISTS public.classes (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  venue_id    uuid NOT NULL REFERENCES public.venues(id) ON DELETE CASCADE,
  court_id    uuid NOT NULL REFERENCES public.courts(id) ON DELETE CASCADE,
  name        text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 2 AND 60),
  -- Días ISO: 1 = lunes … 7 = domingo
  days        smallint[] NOT NULL CHECK (cardinality(days) BETWEEN 1 AND 7 AND days <@ ARRAY[1,2,3,4,5,6,7]::smallint[]),
  start_time  time NOT NULL,
  end_time    time NOT NULL,
  capacity    integer NOT NULL CHECK (capacity BETWEEN 1 AND 100),
  taken       integer NOT NULL DEFAULT 0 CHECK (taken >= 0),
  price       numeric(12,2) NOT NULL DEFAULT 0 CHECK (price >= 0),
  coach_name  text NOT NULL CHECK (char_length(btrim(coach_name)) BETWEEN 2 AND 60),
  coach_phone text NOT NULL CHECK (coach_phone ~ '^549[0-9]{8,11}$'),
  created_by  uuid DEFAULT auth.uid(),
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  deleted_at  timestamptz,
  CONSTRAINT classes_taken_le_capacity CHECK (taken <= capacity),
  CONSTRAINT classes_times CHECK (end_time <> start_time)
);
CREATE INDEX IF NOT EXISTS classes_venue ON public.classes (venue_id) WHERE deleted_at IS NULL;

-- Bloqueos de la cancha que crea una clase
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS class_id uuid REFERENCES public.classes(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS bookings_class ON public.bookings (class_id) WHERE class_id IS NOT NULL;
GRANT SELECT (class_id) ON public.bookings TO authenticated;

-- ---------------------------------------------------------------------------
-- RLS y grants
-- ---------------------------------------------------------------------------

ALTER TABLE public.tournaments      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tournament_teams ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ranking_players  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.classes          ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.tournaments, public.tournament_teams, public.ranking_players, public.classes FROM anon, authenticated;

DROP POLICY IF EXISTS tournaments_member_read ON public.tournaments;
CREATE POLICY tournaments_member_read ON public.tournaments
  FOR SELECT TO authenticated USING (public.is_venue_member(venue_id));
DROP POLICY IF EXISTS tournament_teams_member_read ON public.tournament_teams;
CREATE POLICY tournament_teams_member_read ON public.tournament_teams
  FOR SELECT TO authenticated USING (public.is_venue_member(venue_id));
DROP POLICY IF EXISTS ranking_players_member_read ON public.ranking_players;
CREATE POLICY ranking_players_member_read ON public.ranking_players
  FOR SELECT TO authenticated USING (public.is_venue_member(venue_id));
DROP POLICY IF EXISTS classes_member_read ON public.classes;
CREATE POLICY classes_member_read ON public.classes
  FOR SELECT TO authenticated USING (public.is_venue_member(venue_id));

-- Público: solo de complejos publicados (aprobados y no ocultos por la suscripción)
DROP POLICY IF EXISTS tournaments_public_read ON public.tournaments;
CREATE POLICY tournaments_public_read ON public.tournaments
  FOR SELECT USING (
    deleted_at IS NULL
    AND EXISTS (SELECT 1 FROM public.venues v WHERE v.id = tournaments.venue_id AND v.status = 'approved' AND NOT v.billing_hidden)
  );
DROP POLICY IF EXISTS ranking_players_public_read ON public.ranking_players;
CREATE POLICY ranking_players_public_read ON public.ranking_players
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM public.venues v WHERE v.id = ranking_players.venue_id AND v.status = 'approved' AND NOT v.billing_hidden)
  );
DROP POLICY IF EXISTS classes_public_read ON public.classes;
CREATE POLICY classes_public_read ON public.classes
  FOR SELECT USING (
    deleted_at IS NULL
    AND EXISTS (SELECT 1 FROM public.venues v WHERE v.id = classes.venue_id AND v.status = 'approved' AND NOT v.billing_hidden)
  );

GRANT SELECT ON public.tournaments, public.tournament_teams, public.ranking_players, public.classes TO authenticated;
GRANT SELECT (id, venue_id, name, rama, cat_min, cat_max, start_date, end_date, capacity, price, flyer_path, closed, deleted_at)
  ON public.tournaments TO anon;
GRANT SELECT (id, venue_id, rama, name, category, points, wins) ON public.ranking_players TO anon;
GRANT SELECT (id, venue_id, court_id, name, days, start_time, end_time, capacity, taken, price, coach_name, coach_phone, deleted_at)
  ON public.classes TO anon;
-- tournament_teams: nada para anon (tiene celulares). Los lugares que quedan salen de tournament_spots().
GRANT ALL ON public.tournaments, public.tournament_teams, public.ranking_players, public.classes TO service_role;

-- ---------------------------------------------------------------------------
-- Lugares ocupados (público, sin datos de las duplas)
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.tournament_spots(p_ids uuid[])
RETURNS TABLE (tournament_id uuid, taken integer)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT t.id, count(tt.id)::integer
  FROM public.tournaments t
  JOIN public.venues v ON v.id = t.venue_id
  LEFT JOIN public.tournament_teams tt ON tt.tournament_id = t.id AND tt.removed_at IS NULL
  WHERE t.id = ANY (p_ids) AND t.deleted_at IS NULL
    AND (public.is_venue_member(t.venue_id) OR (v.status = 'approved' AND NOT v.billing_hidden))
  GROUP BY t.id;
$$;

-- ---------------------------------------------------------------------------
-- Torneos (panel: dueño y encargado)
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.panel_save_tournament(
  p_venue_id   uuid,
  p_id         uuid,
  p_name       text,
  p_rama       text,
  p_cat_min    integer,
  p_cat_max    integer,
  p_start_date date,
  p_end_date   date,
  p_capacity   integer,
  p_price      numeric,
  p_flyer_path text DEFAULT NULL,
  p_keep_flyer boolean DEFAULT true
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_id    uuid;
  v_old   text;
  v_teams integer;
  v_today date := (now() AT TIME ZONE 'America/Argentina/Mendoza')::date;
BEGIN
  IF NOT public.is_venue_member(p_venue_id) THEN
    RETURN jsonb_build_object('error', 'not_member');
  END IF;
  IF p_name IS NULL OR char_length(btrim(p_name)) NOT BETWEEN 2 AND 80 THEN
    RETURN jsonb_build_object('error', 'invalid_name');
  END IF;
  IF p_rama NOT IN ('masculino', 'femenino') THEN
    RETURN jsonb_build_object('error', 'invalid_rama');
  END IF;
  IF p_cat_min IS NULL OR p_cat_max IS NULL OR p_cat_min NOT BETWEEN 1 AND 8 OR p_cat_max NOT BETWEEN 1 AND 8
     OR NOT (p_cat_max = p_cat_min OR p_cat_max = p_cat_min + 1) THEN
    RETURN jsonb_build_object('error', 'invalid_category');
  END IF;
  IF p_start_date IS NULL OR p_end_date IS NULL OR p_end_date < p_start_date OR p_end_date > p_start_date + 13 THEN
    RETURN jsonb_build_object('error', 'invalid_dates');
  END IF;
  IF p_capacity IS NULL OR p_capacity NOT BETWEEN 2 AND 256 THEN
    RETURN jsonb_build_object('error', 'invalid_capacity');
  END IF;
  IF p_price IS NULL OR p_price < 0 OR p_price > 10000000 THEN
    RETURN jsonb_build_object('error', 'invalid_price');
  END IF;
  IF p_flyer_path IS NOT NULL AND p_flyer_path NOT LIKE p_venue_id::text || '/torneos/%' THEN
    RETURN jsonb_build_object('error', 'invalid_flyer');
  END IF;

  IF p_id IS NULL THEN
    IF p_start_date < v_today THEN
      RETURN jsonb_build_object('error', 'past_date');
    END IF;
    INSERT INTO public.tournaments (venue_id, name, rama, cat_min, cat_max, start_date, end_date, capacity, price, flyer_path)
    VALUES (p_venue_id, btrim(p_name), p_rama, p_cat_min, p_cat_max, p_start_date, p_end_date, p_capacity, p_price, p_flyer_path)
    RETURNING id INTO v_id;
    RETURN jsonb_build_object('ok', true, 'id', v_id);
  END IF;

  SELECT flyer_path INTO v_old FROM public.tournaments
  WHERE id = p_id AND venue_id = p_venue_id AND deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'not_found');
  END IF;
  SELECT count(*) INTO v_teams FROM public.tournament_teams WHERE tournament_id = p_id AND removed_at IS NULL;
  IF p_capacity < v_teams THEN
    RETURN jsonb_build_object('error', 'capacity_below_teams', 'teams', v_teams);
  END IF;
  UPDATE public.tournaments SET
    name = btrim(p_name), rama = p_rama, cat_min = p_cat_min, cat_max = p_cat_max,
    start_date = p_start_date, end_date = p_end_date, capacity = p_capacity, price = p_price,
    flyer_path = CASE WHEN p_flyer_path IS NOT NULL THEN p_flyer_path WHEN p_keep_flyer THEN flyer_path ELSE NULL END,
    updated_at = now()
  WHERE id = p_id;
  RETURN jsonb_build_object('ok', true, 'id', p_id,
    'old_flyer', CASE WHEN p_flyer_path IS NOT NULL OR NOT p_keep_flyer THEN v_old END);
END;
$$;

CREATE OR REPLACE FUNCTION public.panel_delete_tournament(p_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_venue uuid;
BEGIN
  SELECT venue_id INTO v_venue FROM public.tournaments WHERE id = p_id AND deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND OR NOT public.is_venue_member(v_venue) THEN
    RETURN jsonb_build_object('error', 'not_found');
  END IF;
  UPDATE public.tournaments SET deleted_at = now(), updated_at = now() WHERE id = p_id;
  RETURN jsonb_build_object('ok', true, 'venue_id', v_venue);
END;
$$;

-- Cerrar / abrir la inscripción a mano (además del cupo)
CREATE OR REPLACE FUNCTION public.panel_close_tournament(p_id uuid, p_closed boolean)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_venue uuid;
BEGIN
  SELECT venue_id INTO v_venue FROM public.tournaments WHERE id = p_id AND deleted_at IS NULL;
  IF NOT FOUND OR NOT public.is_venue_member(v_venue) THEN
    RETURN jsonb_build_object('error', 'not_found');
  END IF;
  UPDATE public.tournaments SET closed = coalesce(p_closed, false), updated_at = now() WHERE id = p_id;
  RETURN jsonb_build_object('ok', true, 'venue_id', v_venue);
END;
$$;

-- Anotar una dupla. Interna: la usan el panel (created_by = el usuario) y la app (NULL).
-- Bloquea la fila del torneo: con el cupo lleno no entra nadie más.
CREATE OR REPLACE FUNCTION public._tournament_add_team(
  p_tournament_id uuid, p_player1 text, p_player2 text, p_phone text, p_category integer, p_created_by uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_t     record;
  v_taken integer;
  v_id    uuid;
  v_today date := (now() AT TIME ZONE 'America/Argentina/Mendoza')::date;
BEGIN
  SELECT * INTO v_t FROM public.tournaments WHERE id = p_tournament_id AND deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'not_found');
  END IF;
  IF v_t.closed OR v_t.start_date < v_today THEN
    RETURN jsonb_build_object('error', 'closed');
  END IF;
  IF p_category IS NULL OR p_category NOT BETWEEN v_t.cat_min AND v_t.cat_max THEN
    RETURN jsonb_build_object('error', 'invalid_category');
  END IF;
  IF p_player1 IS NULL OR p_player2 IS NULL
     OR char_length(btrim(p_player1)) NOT BETWEEN 2 AND 60 OR char_length(btrim(p_player2)) NOT BETWEEN 2 AND 60 THEN
    RETURN jsonb_build_object('error', 'invalid_name');
  END IF;
  IF p_phone IS NULL OR p_phone !~ '^549[0-9]{8,11}$' THEN
    RETURN jsonb_build_object('error', 'invalid_phone');
  END IF;
  SELECT count(*) INTO v_taken FROM public.tournament_teams WHERE tournament_id = p_tournament_id AND removed_at IS NULL;
  IF v_taken >= v_t.capacity THEN
    RETURN jsonb_build_object('error', 'full');
  END IF;
  BEGIN
    INSERT INTO public.tournament_teams (tournament_id, venue_id, player1, player2, phone, category, created_by)
    VALUES (p_tournament_id, v_t.venue_id, btrim(p_player1), btrim(p_player2), p_phone, p_category, p_created_by)
    RETURNING id INTO v_id;
  EXCEPTION WHEN unique_violation THEN
    RETURN jsonb_build_object('error', 'already_registered');
  END;
  RETURN jsonb_build_object('ok', true, 'id', v_id, 'venue_id', v_t.venue_id,
    'spots_left', v_t.capacity - v_taken - 1);
END;
$$;

CREATE OR REPLACE FUNCTION public.panel_add_team(
  p_tournament_id uuid, p_player1 text, p_player2 text, p_phone text, p_category integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_venue uuid;
BEGIN
  SELECT venue_id INTO v_venue FROM public.tournaments WHERE id = p_tournament_id AND deleted_at IS NULL;
  IF NOT FOUND OR NOT public.is_venue_member(v_venue) THEN
    RETURN jsonb_build_object('error', 'not_found');
  END IF;
  RETURN public._tournament_add_team(p_tournament_id, p_player1, p_player2, p_phone, p_category, auth.uid());
END;
$$;

-- Desde la app ("Anotarme"): solo el servidor (service_role), con su control de abuso
CREATE OR REPLACE FUNCTION public.tournament_register(
  p_tournament_id uuid, p_player1 text, p_player2 text, p_phone text, p_category integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.tournaments t JOIN public.venues v ON v.id = t.venue_id
    WHERE t.id = p_tournament_id AND t.deleted_at IS NULL AND v.status = 'approved' AND NOT v.billing_hidden
  ) THEN
    RETURN jsonb_build_object('error', 'not_found');
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.tournaments t JOIN public.blocked_phones bp ON bp.venue_id = t.venue_id
    WHERE t.id = p_tournament_id AND bp.phone = p_phone
  ) THEN
    RETURN jsonb_build_object('error', 'phone_blocked');
  END IF;
  RETURN public._tournament_add_team(p_tournament_id, p_player1, p_player2, p_phone, p_category, NULL);
END;
$$;

-- "Pagó" / "Debe". Lo cobrado entra a la Caja como "Torneo" (paid_at, paid_method, paid_by).
CREATE OR REPLACE FUNCTION public.panel_team_paid(p_team_id uuid, p_paid boolean, p_method text DEFAULT 'efectivo')
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_tt record;
  v_price numeric;
BEGIN
  SELECT tt.*, t.price AS t_price INTO v_tt
  FROM public.tournament_teams tt JOIN public.tournaments t ON t.id = tt.tournament_id
  WHERE tt.id = p_team_id AND tt.removed_at IS NULL FOR UPDATE OF tt;
  IF NOT FOUND OR NOT public.is_venue_member(v_tt.venue_id) THEN
    RETURN jsonb_build_object('error', 'not_found');
  END IF;
  IF p_paid THEN
    IF coalesce(p_method, '') NOT IN ('efectivo', 'transferencia') THEN
      RETURN jsonb_build_object('error', 'invalid_method');
    END IF;
    IF v_tt.paid_at IS NOT NULL THEN
      RETURN jsonb_build_object('ok', true, 'already', true, 'venue_id', v_tt.venue_id);
    END IF;
    UPDATE public.tournament_teams
    SET paid_at = now(), paid_method = p_method, paid_amount = v_tt.t_price, paid_by = auth.uid()
    WHERE id = p_team_id;
  ELSE
    UPDATE public.tournament_teams
    SET paid_at = NULL, paid_method = NULL, paid_amount = NULL, paid_by = NULL
    WHERE id = p_team_id;
  END IF;
  RETURN jsonb_build_object('ok', true, 'venue_id', v_tt.venue_id, 'amount', v_tt.t_price);
END;
$$;

-- "Mover de categoría":
--  - si la categoría nueva juega en este torneo, solo cambia la categoría;
--  - si no, p_target = otro torneo abierto del complejo (misma rama, esa
--    categoría, con lugar) o p_remove = true para sacarlos de este torneo.
-- Devuelve los datos para avisarles por WhatsApp.
CREATE OR REPLACE FUNCTION public.panel_move_team(
  p_team_id uuid, p_category integer, p_target uuid DEFAULT NULL, p_remove boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_tt    record;
  v_t     record;
  v_dst   record;
  v_taken integer;
  v_today date := (now() AT TIME ZONE 'America/Argentina/Mendoza')::date;
BEGIN
  SELECT * INTO v_tt FROM public.tournament_teams WHERE id = p_team_id AND removed_at IS NULL FOR UPDATE;
  IF NOT FOUND OR NOT public.is_venue_member(v_tt.venue_id) THEN
    RETURN jsonb_build_object('error', 'not_found');
  END IF;
  IF p_category IS NULL OR p_category NOT BETWEEN 1 AND 8 THEN
    RETURN jsonb_build_object('error', 'invalid_category');
  END IF;
  SELECT * INTO v_t FROM public.tournaments WHERE id = v_tt.tournament_id;

  IF p_category BETWEEN v_t.cat_min AND v_t.cat_max THEN
    UPDATE public.tournament_teams SET category = p_category WHERE id = p_team_id;
    RETURN jsonb_build_object('ok', true, 'result', 'category', 'venue_id', v_tt.venue_id);
  END IF;

  IF p_target IS NOT NULL THEN
    SELECT * INTO v_dst FROM public.tournaments
    WHERE id = p_target AND venue_id = v_tt.venue_id AND deleted_at IS NULL FOR UPDATE;
    IF NOT FOUND OR v_dst.id = v_t.id THEN
      RETURN jsonb_build_object('error', 'invalid_target');
    END IF;
    IF v_dst.closed OR v_dst.start_date < v_today OR v_dst.rama <> v_t.rama
       OR p_category NOT BETWEEN v_dst.cat_min AND v_dst.cat_max THEN
      RETURN jsonb_build_object('error', 'invalid_target');
    END IF;
    SELECT count(*) INTO v_taken FROM public.tournament_teams WHERE tournament_id = v_dst.id AND removed_at IS NULL;
    IF v_taken >= v_dst.capacity THEN
      RETURN jsonb_build_object('error', 'full');
    END IF;
    IF EXISTS (SELECT 1 FROM public.tournament_teams WHERE tournament_id = v_dst.id AND phone = v_tt.phone AND removed_at IS NULL) THEN
      RETURN jsonb_build_object('error', 'already_registered');
    END IF;
    -- Lo que ya pagaron viaja con ellos
    UPDATE public.tournament_teams SET tournament_id = v_dst.id, category = p_category WHERE id = p_team_id;
    RETURN jsonb_build_object('ok', true, 'result', 'moved', 'venue_id', v_tt.venue_id,
      'target_name', v_dst.name, 'target_date', v_dst.start_date);
  END IF;

  IF p_remove THEN
    UPDATE public.tournament_teams
    SET category = p_category, removed_at = now(), removed_by = auth.uid()
    WHERE id = p_team_id;
    RETURN jsonb_build_object('ok', true, 'result', 'removed', 'venue_id', v_tt.venue_id);
  END IF;

  RETURN jsonb_build_object('error', 'choose_target');
END;
$$;

CREATE OR REPLACE FUNCTION public.panel_remove_team(p_team_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_venue uuid;
BEGIN
  SELECT venue_id INTO v_venue FROM public.tournament_teams WHERE id = p_team_id AND removed_at IS NULL FOR UPDATE;
  IF NOT FOUND OR NOT public.is_venue_member(v_venue) THEN
    RETURN jsonb_build_object('error', 'not_found');
  END IF;
  UPDATE public.tournament_teams SET removed_at = now(), removed_by = auth.uid() WHERE id = p_team_id;
  RETURN jsonb_build_object('ok', true, 'venue_id', v_venue);
END;
$$;

-- ---------------------------------------------------------------------------
-- Ranking (panel)
-- ---------------------------------------------------------------------------

-- p_wins: {"3": 2, "4": 1} — torneos ganados por categoría
CREATE OR REPLACE FUNCTION public.panel_save_ranking_player(
  p_venue_id uuid, p_id uuid, p_rama text, p_name text, p_category integer, p_points integer, p_wins jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_id   uuid;
  v_key  text;
  v_val  jsonb;
  v_wins jsonb := '{}'::jsonb;
BEGIN
  IF NOT public.is_venue_member(p_venue_id) THEN
    RETURN jsonb_build_object('error', 'not_member');
  END IF;
  IF p_name IS NULL OR char_length(btrim(p_name)) NOT BETWEEN 2 AND 60 THEN
    RETURN jsonb_build_object('error', 'invalid_name');
  END IF;
  IF p_rama NOT IN ('masculino', 'femenino') THEN
    RETURN jsonb_build_object('error', 'invalid_rama');
  END IF;
  IF p_category IS NULL OR p_category NOT BETWEEN 1 AND 8 THEN
    RETURN jsonb_build_object('error', 'invalid_category');
  END IF;
  IF p_points IS NULL OR p_points NOT BETWEEN 0 AND 1000000 THEN
    RETURN jsonb_build_object('error', 'invalid_points');
  END IF;
  -- Solo categorías 1..8 con cantidades 1..999; los ceros se descartan
  IF p_wins IS NOT NULL AND jsonb_typeof(p_wins) = 'object' THEN
    FOR v_key, v_val IN SELECT key, value FROM jsonb_each(p_wins) LOOP
      IF v_key !~ '^[1-8]$' OR jsonb_typeof(v_val) <> 'number' OR (v_val::text)::numeric NOT BETWEEN 0 AND 999
         OR (v_val::text)::numeric <> trunc((v_val::text)::numeric) THEN
        RETURN jsonb_build_object('error', 'invalid_wins');
      END IF;
      IF (v_val::text)::integer > 0 THEN
        v_wins := v_wins || jsonb_build_object(v_key, (v_val::text)::integer);
      END IF;
    END LOOP;
  END IF;

  IF p_id IS NULL THEN
    INSERT INTO public.ranking_players (venue_id, rama, name, category, points, wins, updated_by)
    VALUES (p_venue_id, p_rama, btrim(p_name), p_category, p_points, v_wins, auth.uid())
    RETURNING id INTO v_id;
    RETURN jsonb_build_object('ok', true, 'id', v_id);
  END IF;
  UPDATE public.ranking_players SET
    rama = p_rama, name = btrim(p_name), category = p_category, points = p_points, wins = v_wins,
    updated_at = now(), updated_by = auth.uid()
  WHERE id = p_id AND venue_id = p_venue_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'not_found');
  END IF;
  RETURN jsonb_build_object('ok', true, 'id', p_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.panel_delete_ranking_player(p_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_venue uuid;
BEGIN
  SELECT venue_id INTO v_venue FROM public.ranking_players WHERE id = p_id;
  IF NOT FOUND OR NOT public.is_venue_member(v_venue) THEN
    RETURN jsonb_build_object('error', 'not_found');
  END IF;
  DELETE FROM public.ranking_players WHERE id = p_id;
  RETURN jsonb_build_object('ok', true, 'venue_id', v_venue);
END;
$$;

-- ---------------------------------------------------------------------------
-- Clases / entrenamientos (panel)
-- ---------------------------------------------------------------------------

-- Crea los bloqueos de la cancha de una clase hasta 12 semanas adelante.
-- Las fechas donde la cancha ya está ocupada se saltean y se devuelven.
CREATE OR REPLACE FUNCTION public._class_fill_blocks(p_class_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_c        record;
  v_today    date := (now() AT TIME ZONE 'America/Argentina/Mendoza')::date;
  v_day      date;
  v_start    timestamptz;
  v_end      timestamptz;
  v_created  integer := 0;
  v_conflict date[] := '{}';
BEGIN
  SELECT * INTO v_c FROM public.classes WHERE id = p_class_id AND deleted_at IS NULL;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('created', 0, 'conflicts', '[]'::jsonb);
  END IF;
  FOR v_day IN SELECT d::date FROM generate_series(v_today, v_today + 83, interval '1 day') d LOOP
    CONTINUE WHEN NOT (extract(isodow FROM v_day)::smallint = ANY (v_c.days));
    v_start := (v_day + v_c.start_time) AT TIME ZONE 'America/Argentina/Mendoza';
    v_end   := (v_day + v_c.end_time) AT TIME ZONE 'America/Argentina/Mendoza';
    IF v_c.end_time <= v_c.start_time THEN
      v_end := v_end + interval '1 day';  -- cruza la medianoche
    END IF;
    CONTINUE WHEN v_start <= now();
    CONTINUE WHEN EXISTS (
      SELECT 1 FROM public.bookings b
      WHERE b.class_id = v_c.id AND b.period = tstzrange(v_start, v_end, '[)') AND b.status = 'confirmed'
    );
    BEGIN
      INSERT INTO public.bookings (
        court_id, venue_id, period, kind, status,
        customer_name, customer_phone, price_total, deposit_amount, amount_paid,
        payment_status, cancel_token, created_by, class_id
      ) VALUES (
        v_c.court_id, v_c.venue_id, tstzrange(v_start, v_end, '[)'), 'block', 'confirmed',
        'Clase: ' || v_c.name, NULL, 0, 0, 0,
        'unpaid',
        replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''),
        auth.uid(), v_c.id
      );
      v_created := v_created + 1;
    EXCEPTION WHEN exclusion_violation THEN
      v_conflict := v_conflict || v_day;
    END;
  END LOOP;
  RETURN jsonb_build_object('created', v_created, 'conflicts', to_jsonb(v_conflict));
END;
$$;

-- Saca los bloqueos futuros de una clase (al editarla o borrarla)
CREATE OR REPLACE FUNCTION public._class_clear_blocks(p_class_id uuid)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  UPDATE public.bookings SET status = 'cancelled'
  WHERE class_id = p_class_id AND kind = 'block' AND status = 'confirmed' AND lower(period) > now();
$$;

CREATE OR REPLACE FUNCTION public.panel_save_class(
  p_venue_id    uuid,
  p_id          uuid,
  p_court_id    uuid,
  p_name        text,
  p_days        smallint[],
  p_start_time  time,
  p_end_time    time,
  p_capacity    integer,
  p_taken       integer,
  p_price       numeric,
  p_coach_name  text,
  p_coach_phone text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_id   uuid := p_id;
  v_old  record;
  v_fill jsonb;
  v_sched_changed boolean := true;
BEGIN
  IF NOT public.is_venue_member(p_venue_id) THEN
    RETURN jsonb_build_object('error', 'not_member');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.courts WHERE id = p_court_id AND venue_id = p_venue_id) THEN
    RETURN jsonb_build_object('error', 'invalid_court');
  END IF;
  IF p_name IS NULL OR char_length(btrim(p_name)) NOT BETWEEN 2 AND 60 THEN
    RETURN jsonb_build_object('error', 'invalid_name');
  END IF;
  IF p_days IS NULL OR cardinality(p_days) NOT BETWEEN 1 AND 7 OR NOT (p_days <@ ARRAY[1,2,3,4,5,6,7]::smallint[]) THEN
    RETURN jsonb_build_object('error', 'invalid_days');
  END IF;
  IF p_start_time IS NULL OR p_end_time IS NULL OR p_start_time = p_end_time THEN
    RETURN jsonb_build_object('error', 'invalid_times');
  END IF;
  IF p_capacity IS NULL OR p_capacity NOT BETWEEN 1 AND 100 OR p_taken IS NULL OR p_taken < 0 OR p_taken > p_capacity THEN
    RETURN jsonb_build_object('error', 'invalid_capacity');
  END IF;
  IF p_price IS NULL OR p_price < 0 OR p_price > 10000000 THEN
    RETURN jsonb_build_object('error', 'invalid_price');
  END IF;
  IF p_coach_name IS NULL OR char_length(btrim(p_coach_name)) NOT BETWEEN 2 AND 60 THEN
    RETURN jsonb_build_object('error', 'invalid_coach');
  END IF;
  IF p_coach_phone IS NULL OR p_coach_phone !~ '^549[0-9]{8,11}$' THEN
    RETURN jsonb_build_object('error', 'invalid_phone');
  END IF;

  IF p_id IS NULL THEN
    INSERT INTO public.classes (venue_id, court_id, name, days, start_time, end_time, capacity, taken, price, coach_name, coach_phone)
    VALUES (p_venue_id, p_court_id, btrim(p_name), (SELECT array_agg(DISTINCT d ORDER BY d) FROM unnest(p_days) d),
            p_start_time, p_end_time, p_capacity, p_taken, p_price, btrim(p_coach_name), p_coach_phone)
    RETURNING id INTO v_id;
  ELSE
    SELECT * INTO v_old FROM public.classes WHERE id = p_id AND venue_id = p_venue_id AND deleted_at IS NULL FOR UPDATE;
    IF NOT FOUND THEN
      RETURN jsonb_build_object('error', 'not_found');
    END IF;
    v_sched_changed := v_old.court_id <> p_court_id OR v_old.start_time <> p_start_time OR v_old.end_time <> p_end_time
      OR v_old.days <> (SELECT array_agg(DISTINCT d ORDER BY d) FROM unnest(p_days) d);
    UPDATE public.classes SET
      court_id = p_court_id, name = btrim(p_name), days = (SELECT array_agg(DISTINCT d ORDER BY d) FROM unnest(p_days) d),
      start_time = p_start_time, end_time = p_end_time, capacity = p_capacity, taken = p_taken, price = p_price,
      coach_name = btrim(p_coach_name), coach_phone = p_coach_phone, updated_at = now()
    WHERE id = p_id;
    IF v_sched_changed THEN
      PERFORM public._class_clear_blocks(p_id);
    ELSE
      -- Solo cambió el nombre: los bloqueos lo muestran
      UPDATE public.bookings SET customer_name = 'Clase: ' || btrim(p_name)
      WHERE class_id = p_id AND status = 'confirmed' AND lower(period) > now();
    END IF;
  END IF;

  v_fill := public._class_fill_blocks(v_id);
  RETURN jsonb_build_object('ok', true, 'id', v_id) || v_fill;
END;
$$;

-- "+ / −" en ocupados
CREATE OR REPLACE FUNCTION public.panel_class_taken(p_id uuid, p_delta integer)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_c record;
  v_new integer;
BEGIN
  SELECT * INTO v_c FROM public.classes WHERE id = p_id AND deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND OR NOT public.is_venue_member(v_c.venue_id) THEN
    RETURN jsonb_build_object('error', 'not_found');
  END IF;
  v_new := greatest(0, least(v_c.capacity, v_c.taken + coalesce(p_delta, 0)));
  UPDATE public.classes SET taken = v_new, updated_at = now() WHERE id = p_id;
  RETURN jsonb_build_object('ok', true, 'taken', v_new, 'venue_id', v_c.venue_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.panel_delete_class(p_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_venue uuid;
BEGIN
  SELECT venue_id INTO v_venue FROM public.classes WHERE id = p_id AND deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND OR NOT public.is_venue_member(v_venue) THEN
    RETURN jsonb_build_object('error', 'not_found');
  END IF;
  UPDATE public.classes SET deleted_at = now(), updated_at = now() WHERE id = p_id;
  PERFORM public._class_clear_blocks(p_id);
  RETURN jsonb_build_object('ok', true, 'venue_id', v_venue);
END;
$$;

-- Mantiene los bloqueos 12 semanas adelante (se llama al abrir "Clases")
CREATE OR REPLACE FUNCTION public.panel_class_topup(p_venue_id uuid)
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
  FOR v_id IN SELECT id FROM public.classes WHERE venue_id = p_venue_id AND deleted_at IS NULL LOOP
    v_n := v_n + coalesce((public._class_fill_blocks(v_id) ->> 'created')::integer, 0);
  END LOOP;
  RETURN jsonb_build_object('ok', true, 'created', v_n);
END;
$$;

-- ---------------------------------------------------------------------------
-- Permisos de ejecución
-- ---------------------------------------------------------------------------

REVOKE ALL ON FUNCTION public.tournament_spots(uuid[]) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.panel_save_tournament(uuid, uuid, text, text, integer, integer, date, date, integer, numeric, text, boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.panel_delete_tournament(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.panel_close_tournament(uuid, boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public._tournament_add_team(uuid, text, text, text, integer, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.panel_add_team(uuid, text, text, text, integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.tournament_register(uuid, text, text, text, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.panel_team_paid(uuid, boolean, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.panel_move_team(uuid, integer, uuid, boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.panel_remove_team(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.panel_save_ranking_player(uuid, uuid, text, text, integer, integer, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.panel_delete_ranking_player(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public._class_fill_blocks(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._class_clear_blocks(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.panel_save_class(uuid, uuid, uuid, text, smallint[], time, time, integer, integer, numeric, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.panel_class_taken(uuid, integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.panel_delete_class(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.panel_class_topup(uuid) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.tournament_spots(uuid[]) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.panel_save_tournament(uuid, uuid, text, text, integer, integer, date, date, integer, numeric, text, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.panel_delete_tournament(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.panel_close_tournament(uuid, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.panel_add_team(uuid, text, text, text, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.tournament_register(uuid, text, text, text, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.panel_team_paid(uuid, boolean, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.panel_move_team(uuid, integer, uuid, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.panel_remove_team(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.panel_save_ranking_player(uuid, uuid, text, text, integer, integer, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.panel_delete_ranking_player(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.panel_save_class(uuid, uuid, uuid, text, smallint[], time, time, integer, integer, numeric, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.panel_class_taken(uuid, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.panel_delete_class(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.panel_class_topup(uuid) TO authenticated;
-- _tournament_add_team, _class_fill_blocks y _class_clear_blocks: internas, sin EXECUTE para nadie

-- ---------------------------------------------------------------------------
-- /torneos es una ruta pública nueva: no puede ser el link de un club (031).
-- Misma lista que CLUB_RESERVED en src/lib/club-link.ts, con 'torneo' y 'torneos'.
-- (Verificado antes de escribir esto: ningún complejo usa esos links.)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.club_slug_reserved(p_slug text)
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  SELECT p_slug = ANY (ARRAY[
    'actions','admin','api','apple-icon','app','assets','auth','ayuda','buscar','c','calendario',
    'club','clubes','complejo','complejos','contacto','cuenta','depoturnos','favicon','file',
    'globe','home','icon','icons','inicio','login','logout','manifest','mi-turno','next',
    'nuevo','offline','pago','pagos','panel','perfil','privacidad','registro','reservar',
    'reservas','robots','salir','sitemap','soporte','static','sw','terminos','torneo','torneos','turnazo','turnos',
    'vercel','window','www'
  ])
  OR EXISTS (SELECT 1 FROM public.localities l WHERE l.slug = p_slug)
  OR EXISTS (SELECT 1 FROM public.sports s WHERE s.slug = p_slug);
$$;
