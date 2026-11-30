-- 030_suscripcion.sql — Suscripción mensual de los complejos (rama suscripcion)
--
-- ESCRITA, SIN APLICAR. La aplica el revisor.
--
-- Reglas (términos para dueños):
--   - $50.000 por mes por complejo (todas sus canchas y deportes).
--   - 2 meses gratis desde que el superadmin aprueba el complejo.
--   - Mes adelantado. Si un cobro falla: 7 días de gracia; después el complejo
--     deja de mostrarse (las reservas ya hechas no se tocan) hasta que pague.
--   - Baja cuando quiera: no se cobra más; sigue visible hasta el fin de lo pagado.
--   - Arrepentimiento: 10 días corridos desde la contratación online.
--   - El superadmin marca pagos manuales, regala meses y cambia el precio.
--
-- Diseño:
--   - venue_subscriptions: una fila por complejo. `paid_until` es la fecha
--     hasta la que el complejo está cubierto (la prueba, los meses pagados y
--     los regalados la corren hacia adelante). El estado de pago va APARTE de
--     venues.status (aprobado/suspendido por el superadmin).
--   - venues.billing_hidden: espejo de "el pago bloquea al complejo". Solo lo
--     escriben las funciones de esta migración. Lo público muestra un complejo
--     si status = 'approved' Y billing_hidden = false.
--   - subscription_payments: historial (Mercado Pago, efectivo, transferencia,
--     meses regalados, devoluciones por arrepentimiento).
--   - subscription_tick(): pasa los estados una vez por día (pg_cron, solo SQL,
--     sin llamar a la app) y encola los avisos push en notification_outbox.
--   - Los avisos nuevos (tipos de notification_outbox) son:
--       subscription_trial_7d, subscription_trial_1d,
--       subscription_payment_failed, subscription_grace, subscription_expired.
--
-- Estados:
--   trial     → prueba gratis (hasta paid_until = aprobación + 2 meses).
--   active    → suscripción de Mercado Pago autorizada o meses pagados a mano.
--   grace     → venció paid_until sin cobro: 7 días (grace_ends_at) visible.
--   expired   → vencida: oculta hasta que pague.
--   cancelled → baja (o arrepentimiento): visible hasta paid_until, después oculta.
--
-- Transiciones de subscription_tick() (diaria, 06:00 de Mendoza):
--   trial, paid_until pasado:
--       con preaprobación de MP autorizada → active (el cobro lo hace MP ese día)
--       sin preaprobación                  → expired (oculta) + aviso
--   active, paid_until + 1 día pasado sin cobro → grace (grace_ends_at =
--       paid_until + 7 días) + aviso. El día de tolerancia es para que el
--       webhook del cobro del día llegue antes.
--   grace, grace_ends_at pasado → expired (oculta) + aviso
--   cancelled, paid_until pasado → oculta (el estado sigue cancelled)
--   trial: avisos 7 y 1 días antes de paid_until (una sola vez cada uno)
--
-- Un pago aprobado (MP o manual) o meses regalados pasan a active (salvo
-- cancelled), corren paid_until y vuelven a mostrar el complejo.

-- ── 1. Tipos y tablas ───────────────────────────────────────────────────
DO $$ BEGIN
  CREATE TYPE public.subscription_status AS ENUM ('trial', 'active', 'grace', 'expired', 'cancelled');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS public.venue_subscriptions (
  venue_id              uuid PRIMARY KEY REFERENCES public.venues(id) ON DELETE CASCADE,
  status                public.subscription_status NOT NULL DEFAULT 'trial',
  price_ars             numeric(12,2) NOT NULL DEFAULT 50000 CHECK (price_ars > 0),
  trial_started_at      timestamptz NOT NULL DEFAULT now(),
  trial_ends_at         timestamptz NOT NULL,
  paid_until            timestamptz NOT NULL,
  grace_ends_at         timestamptz,
  contracted_at         timestamptz,          -- primera autorización online (arrepentimiento: +10 días)
  cancelled_at          timestamptz,
  cancel_reason         text CHECK (cancel_reason IN ('owner', 'withdrawal', 'admin')),
  mp_preapproval_id     text UNIQUE,
  mp_preapproval_status text,                 -- pending / authorized / paused / cancelled (lo que diga MP)
  notice_trial_7d_at    timestamptz,
  notice_trial_1d_at    timestamptz,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_venue_subscriptions_updated_at ON public.venue_subscriptions;
CREATE TRIGGER trg_venue_subscriptions_updated_at
  BEFORE UPDATE ON public.venue_subscriptions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.subscription_payments (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  venue_id      uuid NOT NULL REFERENCES public.venues(id) ON DELETE CASCADE,
  kind          text NOT NULL CHECK (kind IN ('mercadopago', 'cash', 'transfer', 'gift', 'refund')),
  status        text NOT NULL CHECK (status IN ('approved', 'rejected', 'refunded')),
  amount_ars    numeric(12,2) NOT NULL DEFAULT 0 CHECK (amount_ars >= 0),
  months        integer NOT NULL DEFAULT 0 CHECK (months BETWEEN 0 AND 24),
  covered_from  timestamptz,
  covered_until timestamptz,
  mp_payment_id text UNIQUE,                  -- idempotencia del webhook
  note          text CHECK (char_length(note) <= 500),
  created_by    uuid REFERENCES public.profiles(id) ON DELETE SET NULL,  -- superadmin en los manuales
  raw           jsonb,
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_subscription_payments_venue
  ON public.subscription_payments (venue_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_venue_subscriptions_tick
  ON public.venue_subscriptions (status, paid_until);

ALTER TABLE public.venues
  ADD COLUMN IF NOT EXISTS billing_hidden boolean NOT NULL DEFAULT false;

-- Lo leen las políticas públicas (anon) y el panel. Nadie tiene UPDATE sobre
-- esta columna (los grants de UPDATE de venues son por columna desde la 021).
GRANT SELECT (billing_hidden) ON public.venues TO anon, authenticated;

-- ── 2. RLS: el dueño ve lo suyo, el superadmin todo, nadie escribe directo ─
ALTER TABLE public.venue_subscriptions   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscription_payments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS venue_subscriptions_owner_read ON public.venue_subscriptions;
CREATE POLICY venue_subscriptions_owner_read ON public.venue_subscriptions
  FOR SELECT TO authenticated USING (
    EXISTS (SELECT 1 FROM public.venues v WHERE v.id = venue_subscriptions.venue_id AND v.owner_id = auth.uid())
  );
DROP POLICY IF EXISTS venue_subscriptions_superadmin_read ON public.venue_subscriptions;
CREATE POLICY venue_subscriptions_superadmin_read ON public.venue_subscriptions
  FOR SELECT TO authenticated USING (public.auth_role() = 'superadmin');

DROP POLICY IF EXISTS subscription_payments_owner_read ON public.subscription_payments;
CREATE POLICY subscription_payments_owner_read ON public.subscription_payments
  FOR SELECT TO authenticated USING (
    EXISTS (SELECT 1 FROM public.venues v WHERE v.id = subscription_payments.venue_id AND v.owner_id = auth.uid())
  );
DROP POLICY IF EXISTS subscription_payments_superadmin_read ON public.subscription_payments;
CREATE POLICY subscription_payments_superadmin_read ON public.subscription_payments
  FOR SELECT TO authenticated USING (public.auth_role() = 'superadmin');

GRANT SELECT ON public.venue_subscriptions TO authenticated;
-- raw (respuesta de MP) no se expone al dueño
GRANT SELECT (id, venue_id, kind, status, amount_ars, months, covered_from, covered_until,
              mp_payment_id, note, created_at)
  ON public.subscription_payments TO authenticated;

-- ── 3. Lo público oculta si cualquiera de los dos estados bloquea ───────
DROP POLICY IF EXISTS venues_public_read ON public.venues;
CREATE POLICY venues_public_read ON public.venues
  FOR SELECT USING (status = 'approved' AND NOT billing_hidden);

DROP POLICY IF EXISTS courts_public_read ON public.courts;
CREATE POLICY courts_public_read ON public.courts FOR SELECT USING (
  active = true AND EXISTS (SELECT 1 FROM public.venues v
    WHERE v.id = courts.venue_id AND v.status = 'approved' AND NOT v.billing_hidden)
);

DROP POLICY IF EXISTS court_hours_public_read ON public.court_hours;
CREATE POLICY court_hours_public_read ON public.court_hours FOR SELECT USING (
  EXISTS (SELECT 1 FROM public.courts c JOIN public.venues v ON v.id = c.venue_id
    WHERE c.id = court_hours.court_id AND c.active = true
      AND v.status = 'approved' AND NOT v.billing_hidden)
);

DROP POLICY IF EXISTS court_prices_public_read ON public.court_prices;
CREATE POLICY court_prices_public_read ON public.court_prices FOR SELECT USING (
  EXISTS (SELECT 1 FROM public.courts c JOIN public.venues v ON v.id = c.venue_id
    WHERE c.id = court_prices.court_id AND c.active = true
      AND v.status = 'approved' AND NOT v.billing_hidden)
);

-- create_booking / create_booking_hold corren con service_role (auth.uid()
-- nulo) y no miran billing_hidden. En vez de reescribirlas, un trigger
-- rechaza las reservas nuevas de un complejo oculto por pago, salvo que las
-- cargue el dueño desde el panel o el superadmin. Las reservas existentes no
-- se tocan (es solo BEFORE INSERT).
CREATE OR REPLACE FUNCTION public.enforce_billing_visibility()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $fn$
DECLARE
  v_hidden boolean;
  v_owner  uuid;
BEGIN
  IF NEW.kind::text <> 'booking' THEN
    RETURN NEW;
  END IF;
  SELECT v.billing_hidden, v.owner_id INTO v_hidden, v_owner
  FROM public.venues v WHERE v.id = NEW.venue_id;
  IF coalesce(v_hidden, false)
     AND auth.uid() IS DISTINCT FROM v_owner
     AND NOT public.is_superadmin() THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'venue_unavailable';
  END IF;
  RETURN NEW;
END;
$fn$;

REVOKE ALL ON FUNCTION public.enforce_billing_visibility() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_bookings_billing_visibility ON public.bookings;
CREATE TRIGGER trg_bookings_billing_visibility
  BEFORE INSERT ON public.bookings
  FOR EACH ROW EXECUTE FUNCTION public.enforce_billing_visibility();

-- ── 4. Interno: recalcular billing_hidden ───────────────────────────────
CREATE OR REPLACE FUNCTION public._subscription_sync_hidden(p_venue_id uuid)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $fn$
  UPDATE public.venues v
     SET billing_hidden = coalesce((
           SELECT s.status = 'expired' OR (s.status = 'cancelled' AND s.paid_until <= now())
           FROM public.venue_subscriptions s WHERE s.venue_id = v.id), false)
   WHERE v.id = p_venue_id
     AND v.billing_hidden IS DISTINCT FROM coalesce((
           SELECT s.status = 'expired' OR (s.status = 'cancelled' AND s.paid_until <= now())
           FROM public.venue_subscriptions s WHERE s.venue_id = v.id), false);
$fn$;

REVOKE ALL ON FUNCTION public._subscription_sync_hidden(uuid) FROM PUBLIC, anon, authenticated;

-- ── 5. La prueba arranca cuando el superadmin aprueba ───────────────────
-- Solo la primera vez: si el complejo se suspende y se reactiva, o se
-- rechaza y se vuelve a aprobar, la suscripción existente no se toca.
CREATE OR REPLACE FUNCTION public.start_subscription_on_approval()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $fn$
BEGIN
  IF NEW.status::text = 'approved' AND OLD.status IS DISTINCT FROM NEW.status THEN
    INSERT INTO public.venue_subscriptions (venue_id, status, trial_started_at, trial_ends_at, paid_until)
    VALUES (NEW.id, 'trial', now(), now() + interval '2 months', now() + interval '2 months')
    ON CONFLICT (venue_id) DO NOTHING;
  END IF;
  RETURN NEW;
END;
$fn$;

REVOKE ALL ON FUNCTION public.start_subscription_on_approval() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_venues_start_subscription ON public.venues;
CREATE TRIGGER trg_venues_start_subscription
  AFTER UPDATE OF status ON public.venues
  FOR EACH ROW EXECUTE FUNCTION public.start_subscription_on_approval();

-- Complejos ya aprobados: arrancan su prueba de 2 meses al aplicar esta
-- migración (decisión a confirmar por Igna; ver la propuesta).
INSERT INTO public.venue_subscriptions (venue_id, status, trial_started_at, trial_ends_at, paid_until)
SELECT v.id, 'trial', now(), now() + interval '2 months', now() + interval '2 months'
FROM public.venues v
WHERE v.status::text = 'approved'
ON CONFLICT (venue_id) DO NOTHING;

-- ── 6. Webhook de Mercado Pago (solo service_role) ──────────────────────
-- 6a. Estado de la preaprobación (suscripción). La app la crea con el token
--     de plataforma y external_reference = venue_id; el webhook trae el
--     estado. La primera vez que queda 'authorized' fija contracted_at.
CREATE OR REPLACE FUNCTION public.subscription_set_preapproval(
  p_venue_id   uuid,
  p_preapproval_id text,
  p_mp_status  text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $fn$
DECLARE
  v_sub public.venue_subscriptions%ROWTYPE;
BEGIN
  SELECT * INTO v_sub FROM public.venue_subscriptions WHERE venue_id = p_venue_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'subscription_not_found');
  END IF;
  IF v_sub.mp_preapproval_id IS NOT NULL AND v_sub.mp_preapproval_id <> p_preapproval_id
     AND v_sub.mp_preapproval_status = 'authorized' AND p_mp_status = 'authorized' THEN
    -- Ya hay otra suscripción autorizada: la app tiene que cancelar la nueva en MP.
    RETURN jsonb_build_object('error', 'already_subscribed');
  END IF;

  UPDATE public.venue_subscriptions
     SET mp_preapproval_id     = p_preapproval_id,
         mp_preapproval_status = p_mp_status,
         contracted_at = CASE WHEN p_mp_status = 'authorized' AND contracted_at IS NULL
                              THEN now() ELSE contracted_at END,
         -- Volver a suscribirse después de una baja la reactiva
         status = CASE WHEN p_mp_status = 'authorized' AND status = 'cancelled'
                         THEN (CASE WHEN paid_until > now() THEN 'active' ELSE 'expired' END)::public.subscription_status
                       ELSE status END,
         cancelled_at  = CASE WHEN p_mp_status = 'authorized' THEN NULL ELSE cancelled_at END,
         cancel_reason = CASE WHEN p_mp_status = 'authorized' THEN NULL ELSE cancel_reason END
   WHERE venue_id = p_venue_id;

  INSERT INTO public.audit_log (profile_id, venue_id, entity, entity_id, action, old_data, new_data)
  VALUES (NULL, p_venue_id, 'subscription', p_venue_id, 'subscription_preapproval',
          jsonb_build_object('preapproval_id', v_sub.mp_preapproval_id, 'mp_status', v_sub.mp_preapproval_status),
          jsonb_build_object('preapproval_id', p_preapproval_id, 'mp_status', p_mp_status));

  PERFORM public._subscription_sync_hidden(p_venue_id);
  RETURN jsonb_build_object('ok', true);
END;
$fn$;

REVOKE ALL ON FUNCTION public.subscription_set_preapproval(uuid, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.subscription_set_preapproval(uuid, text, text) TO service_role;

-- 6b. Un cobro mensual (authorized_payment de MP). Idempotente por
--     mp_payment_id. Aprobado: corre paid_until 1 mes (desde paid_until si
--     estaba al día o en gracia, desde ahora si estaba vencida) y pasa a
--     active. Rechazado: queda en el historial y avisa al dueño.
CREATE OR REPLACE FUNCTION public.subscription_record_mp_payment(
  p_venue_id      uuid,
  p_mp_payment_id text,
  p_status        text,       -- 'approved' | 'rejected'
  p_amount        numeric,
  p_raw           jsonb DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $fn$
DECLARE
  v_sub   public.venue_subscriptions%ROWTYPE;
  v_name  text;
  v_from  timestamptz;
  v_until timestamptz;
BEGIN
  IF p_status NOT IN ('approved', 'rejected') THEN
    RETURN jsonb_build_object('error', 'invalid_status');
  END IF;
  IF EXISTS (SELECT 1 FROM public.subscription_payments WHERE mp_payment_id = p_mp_payment_id) THEN
    RETURN jsonb_build_object('ok', true, 'duplicate', true);
  END IF;

  SELECT * INTO v_sub FROM public.venue_subscriptions WHERE venue_id = p_venue_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'subscription_not_found');
  END IF;
  SELECT name INTO v_name FROM public.venues WHERE id = p_venue_id;

  IF p_status = 'rejected' THEN
    INSERT INTO public.subscription_payments (venue_id, kind, status, amount_ars, months, mp_payment_id, raw)
    VALUES (p_venue_id, 'mercadopago', 'rejected', coalesce(p_amount, 0), 0, p_mp_payment_id, p_raw);
    INSERT INTO public.notification_outbox (venue_id, type, payload)
    VALUES (p_venue_id, 'subscription_payment_failed',
            jsonb_build_object('venue_name', v_name, 'amount', p_amount));
    RETURN jsonb_build_object('ok', true, 'status', v_sub.status::text);
  END IF;

  v_from  := CASE WHEN v_sub.status = 'expired' OR v_sub.paid_until < now() - interval '7 days'
                  THEN now() ELSE v_sub.paid_until END;
  v_until := v_from + interval '1 month';

  INSERT INTO public.subscription_payments (venue_id, kind, status, amount_ars, months,
                                            covered_from, covered_until, mp_payment_id, raw)
  VALUES (p_venue_id, 'mercadopago', 'approved', coalesce(p_amount, 0), 1, v_from, v_until, p_mp_payment_id, p_raw);

  UPDATE public.venue_subscriptions
     SET paid_until    = v_until,
         status        = CASE WHEN status = 'cancelled' THEN status ELSE 'active' END,
         grace_ends_at = NULL
   WHERE venue_id = p_venue_id;

  INSERT INTO public.audit_log (profile_id, venue_id, entity, entity_id, action, old_data, new_data)
  VALUES (NULL, p_venue_id, 'subscription', p_venue_id, 'subscription_payment',
          jsonb_build_object('status', v_sub.status, 'paid_until', v_sub.paid_until),
          jsonb_build_object('paid_until', v_until, 'mp_payment_id', p_mp_payment_id, 'amount', p_amount));

  PERFORM public._subscription_sync_hidden(p_venue_id);
  RETURN jsonb_build_object('ok', true, 'paid_until', v_until);
END;
$fn$;

REVOKE ALL ON FUNCTION public.subscription_record_mp_payment(uuid, text, text, numeric, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.subscription_record_mp_payment(uuid, text, text, numeric, jsonb) TO service_role;

-- 6c. Devolución por arrepentimiento ya hecha en MP (la app la llama después
--     de que MP confirma la devolución). Idempotente.
CREATE OR REPLACE FUNCTION public.subscription_mark_refunded(p_mp_payment_id text, p_raw jsonb DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $fn$
DECLARE
  v_pay public.subscription_payments%ROWTYPE;
BEGIN
  SELECT * INTO v_pay FROM public.subscription_payments
  WHERE mp_payment_id = p_mp_payment_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'payment_not_found');
  END IF;
  IF v_pay.status = 'refunded' THEN
    RETURN jsonb_build_object('ok', true, 'duplicate', true);
  END IF;
  UPDATE public.subscription_payments
     SET status = 'refunded', raw = coalesce(raw, '{}'::jsonb) || jsonb_build_object('refund', p_raw)
   WHERE id = v_pay.id;
  INSERT INTO public.audit_log (profile_id, venue_id, entity, entity_id, action, new_data)
  VALUES (NULL, v_pay.venue_id, 'subscription', v_pay.venue_id, 'subscription_refund',
          jsonb_build_object('mp_payment_id', p_mp_payment_id, 'amount', v_pay.amount_ars));
  RETURN jsonb_build_object('ok', true);
END;
$fn$;

REVOKE ALL ON FUNCTION public.subscription_mark_refunded(text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.subscription_mark_refunded(text, jsonb) TO service_role;

-- ── 7. Acciones del dueño (authenticated, verifica que sea su complejo) ──
-- La app primero cancela la preaprobación en MP con el token de plataforma
-- y, si MP la acepta, llama a estas funciones como el dueño.

-- 7a. Baja: no se cobra más; sigue visible hasta paid_until.
CREATE OR REPLACE FUNCTION public.owner_cancel_subscription(p_venue_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $fn$
DECLARE
  v_sub public.venue_subscriptions%ROWTYPE;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.venues WHERE id = p_venue_id AND owner_id = auth.uid()) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'forbidden';
  END IF;
  SELECT * INTO v_sub FROM public.venue_subscriptions WHERE venue_id = p_venue_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'subscription_not_found');
  END IF;
  IF v_sub.status = 'cancelled' THEN
    RETURN jsonb_build_object('error', 'already_cancelled');
  END IF;

  UPDATE public.venue_subscriptions
     SET status = 'cancelled', cancelled_at = now(), cancel_reason = 'owner',
         mp_preapproval_status = CASE WHEN mp_preapproval_id IS NOT NULL THEN 'cancelled' END,
         grace_ends_at = NULL
   WHERE venue_id = p_venue_id;

  INSERT INTO public.audit_log (profile_id, venue_id, entity, entity_id, action, old_data, new_data)
  VALUES (auth.uid(), p_venue_id, 'subscription', p_venue_id, 'subscription_cancel',
          jsonb_build_object('status', v_sub.status),
          jsonb_build_object('status', 'cancelled', 'visible_until', v_sub.paid_until));

  PERFORM public._subscription_sync_hidden(p_venue_id);
  RETURN jsonb_build_object('ok', true, 'visible_until', v_sub.paid_until);
END;
$fn$;

REVOKE ALL ON FUNCTION public.owner_cancel_subscription(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_cancel_subscription(uuid) TO authenticated;

-- 7b. Arrepentimiento: hasta 10 días corridos desde contracted_at. Da de
--     baja, recorta paid_until a lo que no fue pagado (lo que quede de la
--     prueba) y devuelve los cobros de MP a devolver; la app los devuelve con
--     el token de plataforma y marca cada uno con subscription_mark_refunded.
CREATE OR REPLACE FUNCTION public.owner_withdraw_subscription(p_venue_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $fn$
DECLARE
  v_sub     public.venue_subscriptions%ROWTYPE;
  v_refunds jsonb;
  v_until   timestamptz;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.venues WHERE id = p_venue_id AND owner_id = auth.uid()) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'forbidden';
  END IF;
  SELECT * INTO v_sub FROM public.venue_subscriptions WHERE venue_id = p_venue_id FOR UPDATE;
  IF NOT FOUND OR v_sub.contracted_at IS NULL THEN
    RETURN jsonb_build_object('error', 'not_contracted');
  END IF;
  IF now() > v_sub.contracted_at + interval '10 days' THEN
    RETURN jsonb_build_object('error', 'withdrawal_expired');
  END IF;

  SELECT coalesce(jsonb_agg(jsonb_build_object('mp_payment_id', p.mp_payment_id, 'amount', p.amount_ars)), '[]'::jsonb)
    INTO v_refunds
  FROM public.subscription_payments p
  WHERE p.venue_id = p_venue_id AND p.kind = 'mercadopago' AND p.status = 'approved'
    AND p.created_at >= v_sub.contracted_at;

  -- Sin los meses devueltos, queda cubierto solo lo que reste de la prueba
  v_until := CASE WHEN jsonb_array_length(v_refunds) > 0
                  THEN greatest(v_sub.trial_ends_at, now()) ELSE v_sub.paid_until END;

  UPDATE public.venue_subscriptions
     SET status = 'cancelled', cancelled_at = now(), cancel_reason = 'withdrawal',
         mp_preapproval_status = CASE WHEN mp_preapproval_id IS NOT NULL THEN 'cancelled' END,
         paid_until = v_until, grace_ends_at = NULL
   WHERE venue_id = p_venue_id;

  INSERT INTO public.audit_log (profile_id, venue_id, entity, entity_id, action, old_data, new_data)
  VALUES (auth.uid(), p_venue_id, 'subscription', p_venue_id, 'subscription_withdrawal',
          jsonb_build_object('status', v_sub.status, 'paid_until', v_sub.paid_until),
          jsonb_build_object('status', 'cancelled', 'paid_until', v_until, 'refunds', v_refunds));

  PERFORM public._subscription_sync_hidden(p_venue_id);
  RETURN jsonb_build_object('ok', true, 'refunds', v_refunds, 'visible_until', v_until);
END;
$fn$;

REVOKE ALL ON FUNCTION public.owner_withdraw_subscription(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_withdraw_subscription(uuid) TO authenticated;

-- ── 8. Superadmin ───────────────────────────────────────────────────────
-- 8a. Lista para la columna "Pago" de /admin (se cruza con superadmin_venues).
CREATE OR REPLACE FUNCTION public.superadmin_subscriptions()
RETURNS TABLE (
  venue_id          uuid,
  status            text,
  price_ars         numeric,
  trial_ends_at     timestamptz,
  paid_until        timestamptz,
  grace_ends_at     timestamptz,
  billing_hidden    boolean,
  mp_subscribed     boolean,
  last_payment_at   timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $fn$
#variable_conflict use_column
BEGIN
  IF NOT public.is_superadmin() THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'forbidden';
  END IF;
  RETURN QUERY
  SELECT s.venue_id, s.status::text, s.price_ars, s.trial_ends_at, s.paid_until, s.grace_ends_at,
         v.billing_hidden,
         s.mp_preapproval_status = 'authorized',
         (SELECT max(p.created_at) FROM public.subscription_payments p
          WHERE p.venue_id = s.venue_id AND p.status = 'approved' AND p.kind <> 'gift')
  FROM public.venue_subscriptions s
  JOIN public.venues v ON v.id = s.venue_id;
END;
$fn$;

REVOKE ALL ON FUNCTION public.superadmin_subscriptions() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.superadmin_subscriptions() TO authenticated;

-- 8b. Pago manual (efectivo o transferencia) o meses regalados.
--     p_kind: 'cash' | 'transfer' | 'gift'. p_months 1 a 12. En 'gift' el
--     monto es 0. Corre paid_until (desde ahora si estaba vencida) y pasa a
--     active, salvo que esté dada de baja (ahí solo alarga lo visible).
CREATE OR REPLACE FUNCTION public.superadmin_subscription_credit(
  p_venue_id uuid,
  p_kind     text,
  p_months   integer,
  p_amount   numeric DEFAULT 0,
  p_note     text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $fn$
DECLARE
  v_sub   public.venue_subscriptions%ROWTYPE;
  v_from  timestamptz;
  v_until timestamptz;
  v_note  text := nullif(btrim(coalesce(p_note, '')), '');
BEGIN
  IF NOT public.is_superadmin() THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'forbidden';
  END IF;
  IF p_kind NOT IN ('cash', 'transfer', 'gift') THEN
    RETURN jsonb_build_object('error', 'invalid_kind');
  END IF;
  IF p_months IS NULL OR p_months < 1 OR p_months > 12 THEN
    RETURN jsonb_build_object('error', 'invalid_months');
  END IF;
  IF p_kind <> 'gift' AND (p_amount IS NULL OR p_amount <= 0) THEN
    RETURN jsonb_build_object('error', 'invalid_amount');
  END IF;
  IF v_note IS NOT NULL AND char_length(v_note) > 500 THEN
    RETURN jsonb_build_object('error', 'note_too_long');
  END IF;

  SELECT * INTO v_sub FROM public.venue_subscriptions WHERE venue_id = p_venue_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'subscription_not_found');
  END IF;

  v_from  := CASE WHEN v_sub.status = 'expired' OR v_sub.paid_until < now() THEN now() ELSE v_sub.paid_until END;
  v_until := v_from + make_interval(months => p_months);

  INSERT INTO public.subscription_payments (venue_id, kind, status, amount_ars, months,
                                            covered_from, covered_until, note, created_by)
  VALUES (p_venue_id, p_kind, 'approved', CASE WHEN p_kind = 'gift' THEN 0 ELSE p_amount END,
          p_months, v_from, v_until, v_note, auth.uid());

  UPDATE public.venue_subscriptions
     SET paid_until    = v_until,
         -- Un regalo durante la prueba la alarga (sigue en prueba)
         status        = CASE WHEN status IN ('cancelled') THEN status
                              WHEN status = 'trial' AND p_kind = 'gift' THEN status
                              ELSE 'active' END,
         trial_ends_at = CASE WHEN status = 'trial' AND p_kind = 'gift' THEN v_until ELSE trial_ends_at END,
         notice_trial_7d_at = CASE WHEN status = 'trial' AND p_kind = 'gift' THEN NULL ELSE notice_trial_7d_at END,
         notice_trial_1d_at = CASE WHEN status = 'trial' AND p_kind = 'gift' THEN NULL ELSE notice_trial_1d_at END,
         grace_ends_at = NULL
   WHERE venue_id = p_venue_id;

  INSERT INTO public.audit_log (profile_id, venue_id, entity, entity_id, action, old_data, new_data)
  VALUES (auth.uid(), p_venue_id, 'subscription', p_venue_id, 'subscription_' || p_kind,
          jsonb_build_object('status', v_sub.status, 'paid_until', v_sub.paid_until),
          jsonb_build_object('paid_until', v_until, 'months', p_months, 'amount', p_amount, 'note', v_note));

  PERFORM public._subscription_sync_hidden(p_venue_id);
  RETURN jsonb_build_object('ok', true, 'paid_until', v_until);
END;
$fn$;

REVOKE ALL ON FUNCTION public.superadmin_subscription_credit(uuid, text, integer, numeric, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.superadmin_subscription_credit(uuid, text, integer, numeric, text) TO authenticated;

-- 8c. Cambiar el precio de un complejo. Si tiene suscripción de MP, la app
--     primero actualiza el monto de la preaprobación en MP (rige desde el
--     próximo cobro) y después llama a esta función.
CREATE OR REPLACE FUNCTION public.superadmin_subscription_set_price(p_venue_id uuid, p_price numeric)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $fn$
DECLARE
  v_old numeric;
BEGIN
  IF NOT public.is_superadmin() THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'forbidden';
  END IF;
  IF p_price IS NULL OR p_price <= 0 OR p_price > 10000000 THEN
    RETURN jsonb_build_object('error', 'invalid_price');
  END IF;
  SELECT price_ars INTO v_old FROM public.venue_subscriptions WHERE venue_id = p_venue_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'subscription_not_found');
  END IF;
  UPDATE public.venue_subscriptions SET price_ars = round(p_price, 2) WHERE venue_id = p_venue_id;
  INSERT INTO public.audit_log (profile_id, venue_id, entity, entity_id, action, old_data, new_data)
  VALUES (auth.uid(), p_venue_id, 'subscription', p_venue_id, 'subscription_price',
          jsonb_build_object('price_ars', v_old), jsonb_build_object('price_ars', round(p_price, 2)));
  RETURN jsonb_build_object('ok', true, 'old_price', v_old, 'new_price', round(p_price, 2));
END;
$fn$;

REVOKE ALL ON FUNCTION public.superadmin_subscription_set_price(uuid, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.superadmin_subscription_set_price(uuid, numeric) TO authenticated;

-- ── 9. Paso diario de estados (pg_cron, solo SQL) ───────────────────────
CREATE OR REPLACE FUNCTION public.subscription_tick()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $fn$
DECLARE
  r        record;
  v_counts jsonb := '{}'::jsonb;
BEGIN
  -- Avisos de fin de prueba (7 y 1 días antes), una vez cada uno
  FOR r IN
    SELECT s.venue_id, s.paid_until, v.name FROM public.venue_subscriptions s
    JOIN public.venues v ON v.id = s.venue_id
    WHERE s.status = 'trial' AND s.notice_trial_7d_at IS NULL
      AND s.paid_until > now() AND s.paid_until <= now() + interval '7 days'
      AND s.paid_until > now() + interval '1 day'
    FOR UPDATE OF s
  LOOP
    INSERT INTO public.notification_outbox (venue_id, type, payload)
    VALUES (r.venue_id, 'subscription_trial_7d', jsonb_build_object('venue_name', r.name, 'trial_ends_at', r.paid_until));
    UPDATE public.venue_subscriptions SET notice_trial_7d_at = now() WHERE venue_id = r.venue_id;
  END LOOP;

  FOR r IN
    SELECT s.venue_id, s.paid_until, v.name FROM public.venue_subscriptions s
    JOIN public.venues v ON v.id = s.venue_id
    WHERE s.status = 'trial' AND s.notice_trial_1d_at IS NULL
      AND s.paid_until > now() AND s.paid_until <= now() + interval '1 day'
    FOR UPDATE OF s
  LOOP
    INSERT INTO public.notification_outbox (venue_id, type, payload)
    VALUES (r.venue_id, 'subscription_trial_1d', jsonb_build_object('venue_name', r.name, 'trial_ends_at', r.paid_until));
    UPDATE public.venue_subscriptions
       SET notice_trial_1d_at = now(), notice_trial_7d_at = coalesce(notice_trial_7d_at, now())
     WHERE venue_id = r.venue_id;
  END LOOP;

  -- Fin de la prueba: con suscripción autorizada → activa; sin ella → vencida
  FOR r IN
    SELECT s.venue_id, s.mp_preapproval_status, v.name FROM public.venue_subscriptions s
    JOIN public.venues v ON v.id = s.venue_id
    WHERE s.status = 'trial' AND s.paid_until <= now()
    FOR UPDATE OF s
  LOOP
    IF r.mp_preapproval_status = 'authorized' THEN
      UPDATE public.venue_subscriptions SET status = 'active' WHERE venue_id = r.venue_id;
    ELSE
      UPDATE public.venue_subscriptions SET status = 'expired' WHERE venue_id = r.venue_id;
      INSERT INTO public.notification_outbox (venue_id, type, payload)
      VALUES (r.venue_id, 'subscription_expired', jsonb_build_object('venue_name', r.name, 'after_trial', true));
    END IF;
    PERFORM public._subscription_sync_hidden(r.venue_id);
    v_counts := v_counts || jsonb_build_object('trial_ended', coalesce((v_counts->>'trial_ended')::int, 0) + 1);
  END LOOP;

  -- Activa sin cobro un día después del vencimiento → gracia de 7 días
  FOR r IN
    SELECT s.venue_id, s.paid_until, v.name FROM public.venue_subscriptions s
    JOIN public.venues v ON v.id = s.venue_id
    WHERE s.status = 'active' AND s.paid_until + interval '1 day' <= now()
    FOR UPDATE OF s
  LOOP
    UPDATE public.venue_subscriptions
       SET status = 'grace', grace_ends_at = r.paid_until + interval '7 days'
     WHERE venue_id = r.venue_id;
    INSERT INTO public.notification_outbox (venue_id, type, payload)
    VALUES (r.venue_id, 'subscription_grace',
            jsonb_build_object('venue_name', r.name, 'grace_ends_at', r.paid_until + interval '7 days'));
    v_counts := v_counts || jsonb_build_object('to_grace', coalesce((v_counts->>'to_grace')::int, 0) + 1);
  END LOOP;

  -- Gracia terminada → vencida (oculta)
  FOR r IN
    SELECT s.venue_id, v.name FROM public.venue_subscriptions s
    JOIN public.venues v ON v.id = s.venue_id
    WHERE s.status = 'grace' AND s.grace_ends_at <= now()
    FOR UPDATE OF s
  LOOP
    UPDATE public.venue_subscriptions SET status = 'expired' WHERE venue_id = r.venue_id;
    INSERT INTO public.notification_outbox (venue_id, type, payload)
    VALUES (r.venue_id, 'subscription_expired', jsonb_build_object('venue_name', r.name, 'after_trial', false));
    PERFORM public._subscription_sync_hidden(r.venue_id);
    v_counts := v_counts || jsonb_build_object('to_expired', coalesce((v_counts->>'to_expired')::int, 0) + 1);
  END LOOP;

  -- Bajas cuyo período cubierto terminó → ocultas
  FOR r IN
    SELECT s.venue_id FROM public.venue_subscriptions s
    JOIN public.venues v ON v.id = s.venue_id
    WHERE s.status = 'cancelled' AND s.paid_until <= now() AND NOT v.billing_hidden
  LOOP
    PERFORM public._subscription_sync_hidden(r.venue_id);
  END LOOP;

  RETURN v_counts;
END;
$fn$;

REVOKE EXECUTE ON FUNCTION public.subscription_tick() FROM PUBLIC, anon, authenticated;

SELECT cron.unschedule('turnazo-subscription-tick') WHERE EXISTS (
  SELECT 1 FROM cron.job WHERE jobname = 'turnazo-subscription-tick'
);
-- 09:00 UTC = 06:00 de Mendoza
SELECT cron.schedule(
  'turnazo-subscription-tick',
  '0 9 * * *',
  'SELECT public.subscription_tick()'
);
