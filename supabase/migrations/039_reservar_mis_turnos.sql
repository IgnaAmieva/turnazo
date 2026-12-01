-- ============================================================
-- 039 — "mis-turnos" pasa a ser palabra reservada del link del club.
-- SIN APLICAR: la aplica el revisor.
--
-- /mis-turnos es la página nueva de la cuenta de jugador (036): un complejo no
-- puede usar ese link (depoturnos.com/mis-turnos). Misma lista que
-- CLUB_RESERVED en src/lib/club-link.ts (el test lo compara con esta función).
-- Hoy ningún complejo lo usa (verificado con un SELECT el 2026-12-01).
-- ============================================================

CREATE OR REPLACE FUNCTION public.club_slug_reserved(p_slug text)
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  SELECT p_slug = ANY (ARRAY[
    'actions','admin','api','apple-icon','app','assets','auth','ayuda','buscar','c','calendario',
    'club','clubes','complejo','complejos','contacto','cuenta','depoturnos','favicon','file',
    'globe','home','icon','icons','inicio','login','logout','manifest','mi-turno','mis-turnos','next',
    'nuevo','offline','pago','pagos','panel','perfil','privacidad','registro','reservar',
    'reservas','robots','salir','sitemap','soporte','static','sw','terminos','torneo','torneos','turnazo','turnos',
    'vercel','window','www'
  ])
  OR EXISTS (SELECT 1 FROM public.localities l WHERE l.slug = p_slug)
  OR EXISTS (SELECT 1 FROM public.sports s WHERE s.slug = p_slug);
$$;
