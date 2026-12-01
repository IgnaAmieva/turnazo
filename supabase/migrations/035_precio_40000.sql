-- 035: la suscripción pasa a $40.000 por mes por complejo (siguen los 2 meses gratis; al 3ro se cobra).
--   - Default nuevo para las suscripciones que se crean desde ahora.
--   - Las que estaban en $50.000 sin débito automático en Mercado Pago pasan a $40.000.
--     (Las que ya tienen débito en MP no se tocan: su monto vive en el preapproval de MP.)
-- Aplicada por el revisor el 2026-12-01.

ALTER TABLE public.venue_subscriptions ALTER COLUMN price_ars SET DEFAULT 40000;
UPDATE public.venue_subscriptions SET price_ars = 40000 WHERE price_ars = 50000 AND mp_preapproval_id IS NULL;
