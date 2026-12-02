-- ============================================================
-- 040 — Complejos de prueba: venues.is_test
-- SIN APLICAR: la aplica el revisor.
--
-- Un complejo de prueba no se publicita: no sale en el inicio, el buscador,
-- el mapa, las listas ni las franjas de torneos (lo filtra la app, ver
-- src/lib/supabase/test-venues.ts). Su página directa, las reservas y el
-- panel del dueño siguen andando igual (con noindex), así que esto NO toca
-- RLS: anon tiene que poder seguir leyendo el complejo y reservar.
--
-- Nadie lo cambia desde la app: los grants de UPDATE de venues son por
-- columna desde la 021 y is_test no está entre ellos.
-- ============================================================

ALTER TABLE public.venues
  ADD COLUMN IF NOT EXISTS is_test boolean NOT NULL DEFAULT false;

-- La app lo lee con el cliente anon (lista de ids de prueba, cacheada).
GRANT SELECT (is_test) ON public.venues TO anon, authenticated;

UPDATE public.venues
   SET is_test = true
 WHERE id IN (
   'b2c3d4e5-0000-0000-0000-000000000001', -- Complejo Padelero Tunuyán (E2E)
   'ec296ff4-ef0c-4bed-a572-430a87ddce03'  -- Complejo Test Concurrencia
 )
   AND NOT is_test;
