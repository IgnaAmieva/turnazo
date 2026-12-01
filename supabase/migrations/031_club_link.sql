-- ============================================================
-- 031_club_link.sql — Link propio del complejo (depoturnos.com/<nombre>)
-- ============================================================
-- Aplica DESPUÉS de 030_suscripcion.sql. Correr como postgres.
-- ESCRITA, SIN APLICAR (la aplica el revisor).
--
-- venues.club_slug: el nombre del link que elige el dueño en el panel
-- (ej. 'padelmates' → depoturnos.com/padelmates). NULL = sin link propio.
--
--   · Formato: minúsculas, números y guiones; de 3 a 40 caracteres; empieza
--     y termina con letra o número; sin "--".
--   · Único entre complejos (índice único).
--   · No puede chocar con rutas de la app (lista fija, la misma que
--     src/lib/club-link.ts: un test compara las dos) ni con el slug de una
--     localidad o de un deporte. Y al revés: una localidad nueva no puede
--     usar el link de un complejo.
--   · Grants por columna (patrón de la 021/029): anon y authenticated la
--     leen; authenticated la actualiza (la política RLS de venues limita la
--     fila a los complejos del dueño).
--
-- Nada de datos: ningún complejo arranca con link. Lo elige el dueño.
-- ============================================================

ALTER TABLE public.venues
  ADD COLUMN IF NOT EXISTS club_slug text;

ALTER TABLE public.venues
  DROP CONSTRAINT IF EXISTS venues_club_slug_format;
ALTER TABLE public.venues
  ADD CONSTRAINT venues_club_slug_format CHECK (
    club_slug IS NULL
    OR (club_slug ~ '^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$' AND club_slug NOT LIKE '%--%')
  );

CREATE UNIQUE INDEX IF NOT EXISTS venues_club_slug_key
  ON public.venues (club_slug)
  WHERE club_slug IS NOT NULL;

-- Rutas de la app y palabras reservadas (mantener igual a CLUB_RESERVED en src/lib/club-link.ts)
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
    'reservas','robots','salir','sitemap','soporte','static','sw','terminos','turnazo','turnos',
    'vercel','window','www'
  ])
  OR EXISTS (SELECT 1 FROM public.localities l WHERE l.slug = p_slug)
  OR EXISTS (SELECT 1 FROM public.sports s WHERE s.slug = p_slug);
$$;

CREATE OR REPLACE FUNCTION public.venues_club_slug_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.club_slug IS NOT NULL AND public.club_slug_reserved(NEW.club_slug) THEN
    RAISE EXCEPTION 'club_slug_reserved';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_venues_club_slug_guard ON public.venues;
CREATE TRIGGER trg_venues_club_slug_guard
  BEFORE INSERT OR UPDATE OF club_slug ON public.venues
  FOR EACH ROW EXECUTE FUNCTION public.venues_club_slug_guard();

-- Una localidad o un deporte nuevos no pueden tomar el link de un complejo
CREATE OR REPLACE FUNCTION public.slug_vs_club_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.venues v WHERE v.club_slug = NEW.slug) THEN
    RAISE EXCEPTION 'slug_used_by_club';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_localities_slug_vs_club ON public.localities;
CREATE TRIGGER trg_localities_slug_vs_club
  BEFORE INSERT OR UPDATE OF slug ON public.localities
  FOR EACH ROW EXECUTE FUNCTION public.slug_vs_club_guard();

DROP TRIGGER IF EXISTS trg_sports_slug_vs_club ON public.sports;
CREATE TRIGGER trg_sports_slug_vs_club
  BEFORE INSERT OR UPDATE OF slug ON public.sports
  FOR EACH ROW EXECUTE FUNCTION public.slug_vs_club_guard();

REVOKE ALL ON FUNCTION public.club_slug_reserved(text) FROM public;
REVOKE ALL ON FUNCTION public.venues_club_slug_guard() FROM public;
REVOKE ALL ON FUNCTION public.slug_vs_club_guard() FROM public;
-- Aplicada por el revisor: search_path vacío; los triggers sin EXECUTE para anon/authenticated
REVOKE ALL ON FUNCTION public.venues_club_slug_guard() FROM anon, authenticated;
REVOKE ALL ON FUNCTION public.slug_vs_club_guard() FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.club_slug_reserved(text) TO anon, authenticated;

GRANT SELECT (club_slug) ON public.venues TO anon, authenticated;
GRANT UPDATE (club_slug) ON public.venues TO authenticated;
