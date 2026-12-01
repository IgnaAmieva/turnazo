-- ============================================================
-- 038 — Torneos de fútbol, pádel y tenis (rama mejoras-dic). SIN APLICAR: la aplica el revisor.
--
-- Hoy un torneo es implícitamente de pádel (rama masculino/femenino y
-- categoría 1ª–8ª obligatorias, "parejas"). Con esto:
--   - tournaments.sport: 'futbol' | 'padel' | 'tenis' (los existentes quedan 'padel').
--   - rama: además 'mixto' (los tres deportes).
--   - Categoría (nivel): obligatoria en pádel como hoy; opcional en tenis;
--     nunca en fútbol (cat_min y cat_max NULL).
--   - Fútbol: "equipos" de 5, 7 u 11 (team_size, obligatorio solo en fútbol).
--     Cada equipo: player1 = nombre del equipo, player2 = capitán, phone = del capitán.
--   - Pádel y tenis: "parejas" como hoy (player1 / player2).
--   - Las clases NO cambian: su deporte sale de la cancha (classes.court_id).
--
-- Compatible con el código de hoy: panel_save_tournament (el de la 033) sigue
-- igual y crea torneos de pádel. El código nuevo usa panel_save_tournament_v2.
-- _tournament_add_team mantiene su firma: solo acepta categoría NULL cuando el
-- torneo no tiene categorías.
-- ============================================================

-- ── Columnas y reglas ────────────────────────────────────────────────────
ALTER TABLE public.tournaments
  ADD COLUMN IF NOT EXISTS sport     text NOT NULL DEFAULT 'padel',
  ADD COLUMN IF NOT EXISTS team_size smallint;

ALTER TABLE public.tournaments DROP CONSTRAINT IF EXISTS tournaments_rama_check;
ALTER TABLE public.tournaments DROP CONSTRAINT IF EXISTS tournaments_cat_min_check;
ALTER TABLE public.tournaments DROP CONSTRAINT IF EXISTS tournaments_cat_max_check;
ALTER TABLE public.tournaments DROP CONSTRAINT IF EXISTS tournaments_categories;
ALTER TABLE public.tournaments ALTER COLUMN cat_min DROP NOT NULL, ALTER COLUMN cat_max DROP NOT NULL;

ALTER TABLE public.tournaments
  ADD CONSTRAINT tournaments_sport CHECK (sport IN ('futbol', 'padel', 'tenis')),
  ADD CONSTRAINT tournaments_rama_check CHECK (rama IN ('masculino', 'femenino', 'mixto')),
  -- Una categoría, o dos seguidas (3ª+4ª); o ninguna (fútbol, tenis sin nivel)
  ADD CONSTRAINT tournaments_categories CHECK (
    (cat_min IS NULL AND cat_max IS NULL)
    OR (cat_min BETWEEN 1 AND 8 AND cat_max BETWEEN 1 AND 8 AND (cat_max = cat_min OR cat_max = cat_min + 1))
  ),
  ADD CONSTRAINT tournaments_padel_cats CHECK (sport <> 'padel' OR cat_min IS NOT NULL),
  ADD CONSTRAINT tournaments_futbol_shape CHECK (
    (sport = 'futbol' AND team_size IN (5, 7, 11) AND cat_min IS NULL)
    OR (sport <> 'futbol' AND team_size IS NULL)
  );

ALTER TABLE public.tournament_teams DROP CONSTRAINT IF EXISTS tournament_teams_category_check;
ALTER TABLE public.tournament_teams ALTER COLUMN category DROP NOT NULL;
ALTER TABLE public.tournament_teams ADD CONSTRAINT tournament_teams_category_check CHECK (category IS NULL OR category BETWEEN 1 AND 8);

CREATE INDEX IF NOT EXISTS tournaments_sport ON public.tournaments (sport, start_date) WHERE deleted_at IS NULL;

-- Público: también el deporte y el tamaño del equipo (de las parejas/equipos nada: siguen sin grant para anon)
GRANT SELECT (sport, team_size) ON public.tournaments TO anon;

-- ── Crear / editar torneo con deporte ────────────────────────────────────
CREATE OR REPLACE FUNCTION public.panel_save_tournament_v2(
  p_venue_id   uuid,
  p_id         uuid,
  p_sport      text,
  p_name       text,
  p_rama       text,
  p_cat_min    integer,
  p_cat_max    integer,
  p_team_size  integer,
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
  v_cmin  integer := p_cat_min;
  v_cmax  integer := p_cat_max;
  v_size  integer := p_team_size;
  v_today date := (now() AT TIME ZONE 'America/Argentina/Mendoza')::date;
BEGIN
  IF NOT public.is_venue_member(p_venue_id) THEN
    RETURN jsonb_build_object('error', 'not_member');
  END IF;
  IF p_sport IS NULL OR p_sport NOT IN ('futbol', 'padel', 'tenis') THEN
    RETURN jsonb_build_object('error', 'invalid_sport');
  END IF;
  -- El complejo tiene que tener canchas activas de ese deporte
  IF NOT EXISTS (
    SELECT 1 FROM public.courts c JOIN public.sports s ON s.id = c.sport_id
    WHERE c.venue_id = p_venue_id AND c.active AND s.slug = p_sport
  ) THEN
    RETURN jsonb_build_object('error', 'no_courts_for_sport');
  END IF;
  IF p_name IS NULL OR char_length(btrim(p_name)) NOT BETWEEN 2 AND 80 THEN
    RETURN jsonb_build_object('error', 'invalid_name');
  END IF;
  IF p_rama IS NULL OR p_rama NOT IN ('masculino', 'femenino', 'mixto') THEN
    RETURN jsonb_build_object('error', 'invalid_rama');
  END IF;
  IF p_sport = 'futbol' THEN
    v_cmin := NULL; v_cmax := NULL;
    IF v_size IS NULL OR v_size NOT IN (5, 7, 11) THEN
      RETURN jsonb_build_object('error', 'invalid_team_size');
    END IF;
  ELSE
    v_size := NULL;
    IF p_sport = 'tenis' AND v_cmin IS NULL AND v_cmax IS NULL THEN
      NULL;  -- tenis sin nivel
    ELSIF v_cmin IS NULL OR v_cmax IS NULL OR v_cmin NOT BETWEEN 1 AND 8 OR v_cmax NOT BETWEEN 1 AND 8
       OR NOT (v_cmax = v_cmin OR v_cmax = v_cmin + 1) THEN
      RETURN jsonb_build_object('error', 'invalid_category');
    END IF;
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
    INSERT INTO public.tournaments (venue_id, sport, name, rama, cat_min, cat_max, team_size, start_date, end_date, capacity, price, flyer_path)
    VALUES (p_venue_id, p_sport, btrim(p_name), p_rama, v_cmin, v_cmax, v_size, p_start_date, p_end_date, p_capacity, p_price, p_flyer_path)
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
  -- Con anotados no se cambia el deporte (las parejas no son equipos)
  IF v_teams > 0 AND EXISTS (SELECT 1 FROM public.tournaments WHERE id = p_id AND sport <> p_sport) THEN
    RETURN jsonb_build_object('error', 'sport_locked');
  END IF;
  UPDATE public.tournaments SET
    sport = p_sport, name = btrim(p_name), rama = p_rama, cat_min = v_cmin, cat_max = v_cmax, team_size = v_size,
    start_date = p_start_date, end_date = p_end_date, capacity = p_capacity, price = p_price,
    flyer_path = CASE WHEN p_flyer_path IS NOT NULL THEN p_flyer_path WHEN p_keep_flyer THEN flyer_path ELSE NULL END,
    updated_at = now()
  WHERE id = p_id;
  RETURN jsonb_build_object('ok', true, 'id', p_id,
    'old_flyer', CASE WHEN p_flyer_path IS NOT NULL OR NOT p_keep_flyer THEN v_old END);
END;
$$;

-- ── Anotar: categoría NULL solo si el torneo no tiene categorías ────────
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
  v_cat   integer := p_category;
  v_today date := (now() AT TIME ZONE 'America/Argentina/Mendoza')::date;
BEGIN
  SELECT * INTO v_t FROM public.tournaments WHERE id = p_tournament_id AND deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'not_found');
  END IF;
  IF v_t.closed OR v_t.start_date < v_today THEN
    RETURN jsonb_build_object('error', 'closed');
  END IF;
  IF v_t.cat_min IS NULL THEN
    v_cat := NULL;  -- fútbol y tenis sin nivel
  ELSIF v_cat IS NULL OR v_cat NOT BETWEEN v_t.cat_min AND v_t.cat_max THEN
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
    VALUES (p_tournament_id, v_t.venue_id, btrim(p_player1), btrim(p_player2), p_phone, v_cat, p_created_by)
    RETURNING id INTO v_id;
  EXCEPTION WHEN unique_violation THEN
    RETURN jsonb_build_object('error', 'already_registered');
  END;
  RETURN jsonb_build_object('ok', true, 'id', v_id, 'venue_id', v_t.venue_id,
    'spots_left', v_t.capacity - v_taken - 1);
END;
$$;

REVOKE ALL ON FUNCTION public._tournament_add_team(uuid, text, text, text, integer, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.panel_save_tournament_v2(uuid, uuid, text, text, text, integer, integer, integer, date, date, integer, numeric, text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.panel_save_tournament_v2(uuid, uuid, text, text, text, integer, integer, integer, date, date, integer, numeric, text, boolean) TO authenticated;
