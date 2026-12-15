-- ============================================================================
-- 022 — Fase 7 S2: límites de pedidos por IP, por teléfono y por token
-- ============================================================================
-- Contador de ventana fija que usa el servidor (service_role) antes de crear
-- una reserva o un hold, y antes de consultar una orden en Mercado Pago.
--
-- * La tabla no guarda IPs ni teléfonos: guarda un HMAC-SHA256 que calcula el
--   servidor (clave = SUPABASE_SERVICE_ROLE_KEY), así la base no tiene datos
--   personales nuevos.
-- * anon / authenticated no tienen ningún permiso sobre la tabla ni la función.
-- * Una sola sentencia (INSERT … ON CONFLICT … RETURNING) cuenta y decide:
--   dos pedidos simultáneos no pueden pasar los dos el límite.
-- ============================================================================

CREATE TABLE public.rate_limit_hits (
  bucket       text        NOT NULL CHECK (char_length(bucket) BETWEEN 1 AND 40),
  key_hash     text        NOT NULL CHECK (char_length(key_hash) = 64),
  window_start timestamptz NOT NULL,
  hits         integer     NOT NULL DEFAULT 1 CHECK (hits >= 1),
  PRIMARY KEY (bucket, key_hash, window_start)
);

CREATE INDEX rate_limit_hits_window_idx ON public.rate_limit_hits (window_start);

ALTER TABLE public.rate_limit_hits ENABLE ROW LEVEL SECURITY;
-- Sin políticas: solo service_role (que saltea RLS) la usa.
REVOKE ALL ON public.rate_limit_hits FROM PUBLIC, anon, authenticated;
-- El servidor solo cuenta por la función; leer/borrar es para los tests y soporte.
GRANT SELECT, DELETE ON public.rate_limit_hits TO service_role;

-- ----------------------------------------------------------------------------
-- rate_limit_hit: suma un pedido y dice si todavía entra en el límite.
--   p_bucket         'booking_ip' | 'booking_phone' | 'reconcile_token' | …
--   p_key_hash       HMAC-SHA256 en hex (64 caracteres) de la IP / teléfono / token
--   p_max            pedidos permitidos por ventana
--   p_window_seconds largo de la ventana (60 s a 1 día)
-- Devuelve true si el pedido entra (hits <= p_max), false si se pasó.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.rate_limit_hit(
  p_bucket         text,
  p_key_hash       text,
  p_max            integer,
  p_window_seconds integer
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_window timestamptz;
  v_hits   integer;
BEGIN
  IF p_bucket IS NULL OR p_key_hash IS NULL OR p_key_hash !~ '^[0-9a-f]{64}$'
     OR p_max IS NULL OR p_max < 1
     OR p_window_seconds IS NULL OR p_window_seconds NOT BETWEEN 10 AND 86400 THEN
    RAISE EXCEPTION 'rate_limit_hit: parámetros inválidos';
  END IF;

  v_window := to_timestamp(floor(extract(epoch FROM now()) / p_window_seconds) * p_window_seconds);

  INSERT INTO public.rate_limit_hits AS r (bucket, key_hash, window_start, hits)
  VALUES (p_bucket, p_key_hash, v_window, 1)
  ON CONFLICT (bucket, key_hash, window_start)
  DO UPDATE SET hits = r.hits + 1
  RETURNING r.hits INTO v_hits;

  RETURN v_hits <= p_max;
END;
$$;

REVOKE ALL ON FUNCTION public.rate_limit_hit(text, text, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rate_limit_hit(text, text, integer, integer) TO service_role;

-- ----------------------------------------------------------------------------
-- Limpieza: las ventanas más largas son de 1 día; se borra lo de más de 2 días.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.purge_rate_limit_hits()
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  DELETE FROM public.rate_limit_hits WHERE window_start < now() - interval '2 days';
$$;

REVOKE ALL ON FUNCTION public.purge_rate_limit_hits() FROM PUBLIC, anon, authenticated;

SELECT cron.schedule('turnazo-purge-rate-limits', '17 4 * * *', 'SELECT public.purge_rate_limit_hits()');
