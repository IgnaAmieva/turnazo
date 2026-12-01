-- =============================================================================
-- 032 · Stock y venta, extras al reservar, caja y equipo (varios administradores)
-- =============================================================================
-- La aplica el revisor. Claude NO la aplica.
--
-- 1. EQUIPO
--    venue_members (complejo, persona, rol). El dueño es venues.owner_id y
--    queda también como miembro 'owner'. El encargado ('manager') ve y maneja
--    agenda, turnos, bloqueos, stock y caja SOLO de su complejo; nada de
--    suscripción, Mercado Pago, precios de canchas ni equipo.
--    venue_invites: el dueño invita por mail; al entrar con ese mail la
--    invitación se acepta sola (accept_my_invites).
--
--    Funciones de acceso (todas con search_path vacío):
--      is_venue_owner(venue)  → venues.owner_id = auth.uid()
--      is_venue_member(venue) → dueño o miembro
--
--    Políticas que hoy usan owner_id y pasan a "miembro del complejo":
--      bookings, blocked_phones, notification_outbox, audit_log,
--      recurring_bookings, payments (lectura), venues (lectura),
--      courts / court_hours / court_prices (solo lectura; escribir sigue siendo del dueño).
--    Quedan SOLO para el dueño: venues (update/insert), courts/court_hours/
--      court_prices (escritura), mp_accounts, venue_subscriptions,
--      subscription_payments, storage venue-logos (logo y portada).
--    RPC del panel que hoy chequean owner_id y pasan a is_venue_member:
--      panel_cancel_booking, panel_create_block, panel_create_booking,
--      panel_mark_no_show, panel_mark_paid (+ forma de pago y quién),
--      enforce_billing_visibility.
--    Siguen solo para el dueño: owner_cancel_subscription,
--      owner_withdraw_subscription.
--
-- 2. STOCK Y VENTA: products, sales, sale_items, stock_movements.
--    El panel NO escribe tablas directo: todo pasa por RPC que verifican el
--    complejo y guardan quién lo hizo. El jugador nunca toca el stock: solo
--    booking_add_extras (service_role, desde el servidor) descuenta lo que suma
--    al reservar, y se devuelve solo si el turno se cancela o vence.
--
-- 3. CAJA: bookings guarda quién cargó el turno (created_by) y cómo/quién/cuándo
--    se cobró en el complejo (paid_method, paid_by, paid_at). Sin cierre de caja.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Equipo
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.venue_members (
  venue_id   uuid NOT NULL REFERENCES public.venues(id) ON DELETE CASCADE,
  profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role       text NOT NULL CHECK (role IN ('owner', 'manager')),
  added_by   uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (venue_id, profile_id)
);
CREATE INDEX IF NOT EXISTS venue_members_profile_idx ON public.venue_members (profile_id);

-- Los dueños actuales quedan como miembros 'owner'
INSERT INTO public.venue_members (venue_id, profile_id, role)
SELECT v.id, v.owner_id, 'owner' FROM public.venues v
WHERE v.owner_id IS NOT NULL
ON CONFLICT (venue_id, profile_id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.venue_invites (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  venue_id    uuid NOT NULL REFERENCES public.venues(id) ON DELETE CASCADE,
  email       text NOT NULL CHECK (email = lower(btrim(email)) AND email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  role        text NOT NULL DEFAULT 'manager' CHECK (role = 'manager'),
  invited_by  uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  accepted_at timestamptz,
  accepted_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  revoked_at  timestamptz
);
-- Una sola invitación pendiente por mail y complejo
CREATE UNIQUE INDEX IF NOT EXISTS venue_invites_pending_key
  ON public.venue_invites (venue_id, email) WHERE accepted_at IS NULL AND revoked_at IS NULL;

CREATE OR REPLACE FUNCTION public.is_venue_owner(p_venue_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (SELECT 1 FROM public.venues v WHERE v.id = p_venue_id AND v.owner_id = auth.uid());
$$;

CREATE OR REPLACE FUNCTION public.is_venue_member(p_venue_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT auth.uid() IS NOT NULL AND (
    EXISTS (SELECT 1 FROM public.venues v WHERE v.id = p_venue_id AND v.owner_id = auth.uid())
    OR EXISTS (SELECT 1 FROM public.venue_members m WHERE m.venue_id = p_venue_id AND m.profile_id = auth.uid())
  );
$$;

-- Complejo nuevo: el dueño queda como miembro 'owner'
CREATE OR REPLACE FUNCTION public.venue_owner_membership()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.owner_id IS NOT NULL THEN
    INSERT INTO public.venue_members (venue_id, profile_id, role)
    VALUES (NEW.id, NEW.owner_id, 'owner')
    ON CONFLICT (venue_id, profile_id) DO UPDATE SET role = 'owner';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_venue_owner_membership ON public.venues;
CREATE TRIGGER trg_venue_owner_membership
  AFTER INSERT ON public.venues
  FOR EACH ROW EXECUTE FUNCTION public.venue_owner_membership();

ALTER TABLE public.venue_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.venue_invites ENABLE ROW LEVEL SECURITY;
-- Cada uno ve sus propias membresías (para armar el panel). El equipo
-- completo se lee con panel_team (solo el dueño). Nadie escribe directo.
DROP POLICY IF EXISTS venue_members_self_read ON public.venue_members;
CREATE POLICY venue_members_self_read ON public.venue_members
  FOR SELECT TO authenticated USING (profile_id = auth.uid());
REVOKE ALL ON public.venue_members FROM anon, authenticated;
REVOKE ALL ON public.venue_invites FROM anon, authenticated;
GRANT SELECT (venue_id, profile_id, role, created_at) ON public.venue_members TO authenticated;

-- Equipo del complejo (solo el dueño): miembros e invitaciones pendientes
CREATE OR REPLACE FUNCTION public.panel_team(p_venue_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT public.is_venue_owner(p_venue_id) THEN
    RETURN jsonb_build_object('error', 'not_owner');
  END IF;
  RETURN jsonb_build_object(
    'members', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'profile_id', m.profile_id,
        'role',       m.role,
        'email',      u.email,
        'name',       coalesce(nullif(u.raw_user_meta_data->>'full_name', ''), nullif(u.raw_user_meta_data->>'name', ''), split_part(u.email, '@', 1)),
        'created_at', m.created_at
      ) ORDER BY (m.role = 'owner') DESC, m.created_at)
      FROM public.venue_members m JOIN auth.users u ON u.id = m.profile_id
      WHERE m.venue_id = p_venue_id
    ), '[]'::jsonb),
    'invites', coalesce((
      SELECT jsonb_agg(jsonb_build_object('id', i.id, 'email', i.email, 'created_at', i.created_at) ORDER BY i.created_at DESC)
      FROM public.venue_invites i
      WHERE i.venue_id = p_venue_id AND i.accepted_at IS NULL AND i.revoked_at IS NULL
    ), '[]'::jsonb)
  );
END;
$$;

-- Nombres del equipo, para "quién lo cargó" (cualquier miembro)
CREATE OR REPLACE FUNCTION public.panel_member_names(p_venue_id uuid)
RETURNS TABLE (profile_id uuid, name text)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT public.is_venue_member(p_venue_id) THEN
    RETURN;
  END IF;
  RETURN QUERY
    SELECT u.id, coalesce(nullif(u.raw_user_meta_data->>'full_name', ''), nullif(u.raw_user_meta_data->>'name', ''), split_part(u.email, '@', 1))::text
    FROM auth.users u
    WHERE u.id IN (
      SELECT m.profile_id FROM public.venue_members m WHERE m.venue_id = p_venue_id
      UNION SELECT v.owner_id FROM public.venues v WHERE v.id = p_venue_id
      -- quien ya no está en el equipo sigue apareciendo en lo que cargó
      UNION SELECT s.created_by FROM public.sales s WHERE s.venue_id = p_venue_id
      UNION SELECT b.created_by FROM public.bookings b WHERE b.venue_id = p_venue_id AND b.created_by IS NOT NULL
      UNION SELECT b.paid_by FROM public.bookings b WHERE b.venue_id = p_venue_id AND b.paid_by IS NOT NULL
    );
END;
$$;

CREATE OR REPLACE FUNCTION public.panel_invite_member(p_venue_id uuid, p_email text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_id    uuid;
BEGIN
  IF NOT public.is_venue_owner(p_venue_id) THEN
    RETURN jsonb_build_object('error', 'not_owner');
  END IF;
  IF v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' OR char_length(v_email) > 254 THEN
    RETURN jsonb_build_object('error', 'invalid_email');
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.venue_members m JOIN auth.users u ON u.id = m.profile_id
    WHERE m.venue_id = p_venue_id AND lower(u.email) = v_email
  ) THEN
    RETURN jsonb_build_object('error', 'already_member');
  END IF;
  IF (SELECT count(*) FROM public.venue_invites i
      WHERE i.venue_id = p_venue_id AND i.accepted_at IS NULL AND i.revoked_at IS NULL) >= 20 THEN
    RETURN jsonb_build_object('error', 'too_many_invites');
  END IF;

  SELECT i.id INTO v_id FROM public.venue_invites i
  WHERE i.venue_id = p_venue_id AND i.email = v_email AND i.accepted_at IS NULL AND i.revoked_at IS NULL;
  IF v_id IS NULL THEN
    INSERT INTO public.venue_invites (venue_id, email, invited_by)
    VALUES (p_venue_id, v_email, auth.uid())
    RETURNING id INTO v_id;
  END IF;

  INSERT INTO public.audit_log (profile_id, venue_id, entity, entity_id, action, new_data)
  VALUES (auth.uid(), p_venue_id, 'venue_invite', v_id, 'create', jsonb_build_object('email', v_email));

  RETURN jsonb_build_object('ok', true, 'invite_id', v_id, 'email', v_email,
    'existing_user', EXISTS (SELECT 1 FROM auth.users u WHERE lower(u.email) = v_email));
END;
$$;

CREATE OR REPLACE FUNCTION public.panel_revoke_invite(p_invite_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_i record;
BEGIN
  SELECT * INTO v_i FROM public.venue_invites WHERE id = p_invite_id FOR UPDATE;
  IF NOT FOUND OR NOT public.is_venue_owner(v_i.venue_id) THEN
    RETURN jsonb_build_object('error', 'not_owner');
  END IF;
  UPDATE public.venue_invites SET revoked_at = now() WHERE id = p_invite_id AND accepted_at IS NULL;
  INSERT INTO public.audit_log (profile_id, venue_id, entity, entity_id, action, new_data)
  VALUES (auth.uid(), v_i.venue_id, 'venue_invite', p_invite_id, 'delete', jsonb_build_object('email', v_i.email));
  RETURN jsonb_build_object('ok', true);
END;
$$;

-- El dueño saca a alguien cuando quiere (nunca al dueño)
CREATE OR REPLACE FUNCTION public.panel_remove_member(p_venue_id uuid, p_profile_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT public.is_venue_owner(p_venue_id) THEN
    RETURN jsonb_build_object('error', 'not_owner');
  END IF;
  IF EXISTS (SELECT 1 FROM public.venues v WHERE v.id = p_venue_id AND v.owner_id = p_profile_id) THEN
    RETURN jsonb_build_object('error', 'cannot_remove_owner');
  END IF;
  DELETE FROM public.venue_members WHERE venue_id = p_venue_id AND profile_id = p_profile_id AND role <> 'owner';
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'not_member');
  END IF;
  INSERT INTO public.audit_log (profile_id, venue_id, entity, entity_id, action, new_data)
  VALUES (auth.uid(), p_venue_id, 'venue_member', p_profile_id, 'delete', '{}'::jsonb);
  RETURN jsonb_build_object('ok', true);
END;
$$;

-- Al entrar: las invitaciones pendientes para mi mail se aceptan solas.
-- Solo con el mail confirmado de la sesión (auth.users), nunca uno que mande el cliente.
CREATE OR REPLACE FUNCTION public.accept_my_invites()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid   uuid := auth.uid();
  v_email text;
  v_n     integer := 0;
  v_i     record;
BEGIN
  IF v_uid IS NULL THEN RETURN 0; END IF;
  SELECT lower(u.email) INTO v_email FROM auth.users u
  WHERE u.id = v_uid AND u.email_confirmed_at IS NOT NULL;
  IF v_email IS NULL THEN RETURN 0; END IF;

  FOR v_i IN
    SELECT * FROM public.venue_invites i
    WHERE i.email = v_email AND i.accepted_at IS NULL AND i.revoked_at IS NULL
    FOR UPDATE
  LOOP
    INSERT INTO public.venue_members (venue_id, profile_id, role, added_by)
    VALUES (v_i.venue_id, v_uid, v_i.role, v_i.invited_by)
    ON CONFLICT (venue_id, profile_id) DO NOTHING;
    UPDATE public.venue_invites SET accepted_at = now(), accepted_by = v_uid WHERE id = v_i.id;
    INSERT INTO public.audit_log (profile_id, venue_id, entity, entity_id, action, new_data)
    VALUES (v_uid, v_i.venue_id, 'venue_member', v_uid, 'create', jsonb_build_object('role', v_i.role, 'invite_id', v_i.id));
    v_n := v_n + 1;
  END LOOP;
  RETURN v_n;
END;
$$;

-- -----------------------------------------------------------------------------
-- 1b. Políticas: de owner_id a "miembro del complejo"
-- -----------------------------------------------------------------------------

DROP POLICY IF EXISTS bookings_owner_all ON public.bookings;
DROP POLICY IF EXISTS bookings_member_all ON public.bookings;
CREATE POLICY bookings_member_all ON public.bookings
  FOR ALL TO authenticated USING (public.is_venue_member(venue_id)) WITH CHECK (public.is_venue_member(venue_id));

DROP POLICY IF EXISTS blocked_phones_owner_all ON public.blocked_phones;
DROP POLICY IF EXISTS blocked_phones_member_all ON public.blocked_phones;
CREATE POLICY blocked_phones_member_all ON public.blocked_phones
  FOR ALL TO authenticated USING (public.is_venue_member(venue_id)) WITH CHECK (public.is_venue_member(venue_id));

DROP POLICY IF EXISTS notif_outbox_owner_delete ON public.notification_outbox;
DROP POLICY IF EXISTS notif_outbox_owner_insert ON public.notification_outbox;
DROP POLICY IF EXISTS notif_outbox_owner_read   ON public.notification_outbox;
DROP POLICY IF EXISTS notif_outbox_member_delete ON public.notification_outbox;
CREATE POLICY notif_outbox_member_delete ON public.notification_outbox
  FOR DELETE TO authenticated USING (public.is_venue_owner(venue_id) OR (public.is_venue_member(venue_id) AND type NOT LIKE 'subscription%'));
DROP POLICY IF EXISTS notif_outbox_member_insert ON public.notification_outbox;
CREATE POLICY notif_outbox_member_insert ON public.notification_outbox
  FOR INSERT TO authenticated WITH CHECK (public.is_venue_member(venue_id));
DROP POLICY IF EXISTS notif_outbox_member_read ON public.notification_outbox;
-- El encargado no ve (ni borra) los avisos de suscripción: son del dueño
CREATE POLICY notif_outbox_member_read ON public.notification_outbox
  FOR SELECT TO authenticated USING (public.is_venue_owner(venue_id) OR (public.is_venue_member(venue_id) AND type NOT LIKE 'subscription%'));

DROP POLICY IF EXISTS audit_log_owner_insert ON public.audit_log;
DROP POLICY IF EXISTS audit_log_owner_read   ON public.audit_log;
DROP POLICY IF EXISTS audit_log_member_insert ON public.audit_log;
CREATE POLICY audit_log_member_insert ON public.audit_log
  FOR INSERT TO authenticated WITH CHECK (profile_id = auth.uid() AND (venue_id IS NULL OR public.is_venue_member(venue_id)));
DROP POLICY IF EXISTS audit_log_member_read ON public.audit_log;
-- El encargado no ve la auditoría de suscripción ni la del equipo (invitaciones, miembros)
CREATE POLICY audit_log_member_read ON public.audit_log
  FOR SELECT TO authenticated USING (public.is_venue_owner(venue_id) OR (public.is_venue_member(venue_id)
    AND entity <> ALL (ARRAY['subscription', 'venue_invite', 'venue_member'])));

DROP POLICY IF EXISTS recurring_owner_all ON public.recurring_bookings;
DROP POLICY IF EXISTS recurring_member_all ON public.recurring_bookings;
CREATE POLICY recurring_member_all ON public.recurring_bookings
  FOR ALL TO authenticated USING (EXISTS (SELECT 1 FROM public.courts c WHERE c.id = recurring_bookings.court_id AND public.is_venue_member(c.venue_id)))
  WITH CHECK (EXISTS (SELECT 1 FROM public.courts c WHERE c.id = recurring_bookings.court_id AND public.is_venue_member(c.venue_id)));

DROP POLICY IF EXISTS payments_owner_read ON public.payments;
DROP POLICY IF EXISTS payments_member_read ON public.payments;
CREATE POLICY payments_member_read ON public.payments
  FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.bookings b WHERE b.id = payments.booking_id AND public.is_venue_member(b.venue_id)));

-- El encargado lee el complejo (nombre, horarios, plantilla de WhatsApp) pero no lo edita
DROP POLICY IF EXISTS venues_member_read ON public.venues;
CREATE POLICY venues_member_read ON public.venues
  FOR SELECT TO authenticated USING (public.is_venue_member(id));

-- Canchas, horarios y precios: el encargado los lee (agenda); escribir sigue siendo del dueño
DROP POLICY IF EXISTS courts_member_read ON public.courts;
CREATE POLICY courts_member_read ON public.courts
  FOR SELECT TO authenticated USING (public.is_venue_member(venue_id));
DROP POLICY IF EXISTS court_hours_member_read ON public.court_hours;
CREATE POLICY court_hours_member_read ON public.court_hours
  FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.courts c WHERE c.id = court_hours.court_id AND public.is_venue_member(c.venue_id)));
DROP POLICY IF EXISTS court_prices_member_read ON public.court_prices;
CREATE POLICY court_prices_member_read ON public.court_prices
  FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.courts c WHERE c.id = court_prices.court_id AND public.is_venue_member(c.venue_id)));

-- -----------------------------------------------------------------------------
-- 2. Columnas nuevas: quién cargó y cómo se cobró; extras; cómo se pagan
-- -----------------------------------------------------------------------------

ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS created_by        uuid REFERENCES public.profiles(id) ON DELETE SET NULL DEFAULT auth.uid(),
  ADD COLUMN IF NOT EXISTS paid_method       text CHECK (paid_method IN ('efectivo', 'transferencia')),
  ADD COLUMN IF NOT EXISTS paid_by           uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS paid_at           timestamptz,
  ADD COLUMN IF NOT EXISTS extras_total      numeric(12,2) NOT NULL DEFAULT 0 CHECK (extras_total >= 0),
  ADD COLUMN IF NOT EXISTS extras_in_deposit boolean NOT NULL DEFAULT false;

GRANT SELECT (created_by, paid_method, paid_by, paid_at, extras_total, extras_in_deposit, source, created_at)
  ON public.bookings TO authenticated;
GRANT SELECT (id, created_at, type) ON public.payments TO authenticated;

-- 'complejo': los extras se pagan en el complejo. 'sena': se suman a la seña online.
ALTER TABLE public.venues
  ADD COLUMN IF NOT EXISTS extras_payment text NOT NULL DEFAULT 'complejo' CHECK (extras_payment IN ('complejo', 'sena'));
GRANT SELECT (extras_payment) ON public.venues TO anon, authenticated;
GRANT UPDATE (extras_payment) ON public.venues TO authenticated;

-- -----------------------------------------------------------------------------
-- 3. Stock y venta
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.products (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  venue_id     uuid NOT NULL REFERENCES public.venues(id) ON DELETE CASCADE,
  name         text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 60),
  price        numeric(12,2) NOT NULL CHECK (price >= 0 AND price <= 10000000),
  stock        integer CHECK (stock IS NULL OR stock BETWEEN 0 AND 100000),  -- NULL = "siempre hay"
  low_at       integer NOT NULL DEFAULT 3 CHECK (low_at BETWEEN 0 AND 1000),
  photo_path   text,
  show_in_app  boolean NOT NULL DEFAULT false,
  deleted_at   timestamptz,
  created_by   uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_by   uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS products_venue_idx ON public.products (venue_id) WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS public.sales (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  venue_id    uuid NOT NULL REFERENCES public.venues(id) ON DELETE CASCADE,
  -- panel: vendido en el mostrador; app: el jugador lo sumó al reservar
  source      text NOT NULL CHECK (source IN ('panel', 'app')),
  -- efectivo / transferencia: cobrado en el momento
  -- cuenta: a la cuenta de un turno (se cobra con el turno)
  -- complejo: extra de la app que se paga en el complejo
  -- sena: extra de la app que se pagó con la seña online
  method      text NOT NULL CHECK (method IN ('efectivo', 'transferencia', 'cuenta', 'complejo', 'sena')),
  booking_id  uuid REFERENCES public.bookings(id) ON DELETE SET NULL,
  total       numeric(12,2) NOT NULL CHECK (total >= 0),
  -- Cuándo entró la plata (NULL = falta cobrar) y cómo se cobró al final
  paid_at     timestamptz,
  paid_method text CHECK (paid_method IN ('efectivo', 'transferencia', 'mercadopago')),
  created_by  uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  voided_at   timestamptz,
  voided_by   uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  CHECK (method NOT IN ('cuenta') OR booking_id IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS sales_venue_created_idx ON public.sales (venue_id, created_at);
CREATE INDEX IF NOT EXISTS sales_booking_idx ON public.sales (booking_id) WHERE booking_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.sale_items (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sale_id    uuid NOT NULL REFERENCES public.sales(id) ON DELETE CASCADE,
  product_id uuid REFERENCES public.products(id) ON DELETE SET NULL,
  name       text NOT NULL,
  unit_price numeric(12,2) NOT NULL CHECK (unit_price >= 0),
  qty        integer NOT NULL CHECK (qty BETWEEN 1 AND 999)
);
CREATE INDEX IF NOT EXISTS sale_items_sale_idx ON public.sale_items (sale_id);

CREATE TABLE IF NOT EXISTS public.stock_movements (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  venue_id   uuid NOT NULL REFERENCES public.venues(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  delta      integer NOT NULL,
  stock_after integer,
  reason     text NOT NULL CHECK (reason IN ('alta', 'carga', 'ajuste', 'venta', 'deshacer', 'reserva', 'reserva_cancelada', 'borrado')),
  sale_id    uuid REFERENCES public.sales(id) ON DELETE SET NULL,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS stock_movements_product_idx ON public.stock_movements (product_id, created_at);

ALTER TABLE public.products        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sale_items      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_movements ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.products, public.sales, public.sale_items, public.stock_movements FROM anon, authenticated;

-- Miembros: leen todo lo de SU complejo. Nadie escribe directo (solo por RPC).
DROP POLICY IF EXISTS products_member_read ON public.products;
CREATE POLICY products_member_read ON public.products
  FOR SELECT TO authenticated USING (public.is_venue_member(venue_id));
DROP POLICY IF EXISTS sales_member_read ON public.sales;
CREATE POLICY sales_member_read ON public.sales
  FOR SELECT TO authenticated USING (public.is_venue_member(venue_id));
DROP POLICY IF EXISTS sale_items_member_read ON public.sale_items;
CREATE POLICY sale_items_member_read ON public.sale_items
  FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.sales s WHERE s.id = sale_items.sale_id AND public.is_venue_member(s.venue_id)));
DROP POLICY IF EXISTS stock_movements_member_read ON public.stock_movements;
CREATE POLICY stock_movements_member_read ON public.stock_movements
  FOR SELECT TO authenticated USING (public.is_venue_member(venue_id));

-- Jugador: solo los productos marcados para la app, con stock, de complejos publicados
DROP POLICY IF EXISTS products_public_read ON public.products;
CREATE POLICY products_public_read ON public.products
  FOR SELECT USING (
    show_in_app AND deleted_at IS NULL AND (stock IS NULL OR stock > 0)
    AND EXISTS (SELECT 1 FROM public.venues v WHERE v.id = products.venue_id AND v.status = 'approved' AND NOT v.billing_hidden)
  );

GRANT SELECT ON public.products, public.sales, public.sale_items, public.stock_movements TO authenticated;
-- El servidor (service_role) y la limpieza de los E2E
GRANT ALL ON public.products, public.sales, public.sale_items, public.stock_movements, public.venue_members, public.venue_invites TO service_role;
GRANT SELECT (id, venue_id, name, price, stock, photo_path, show_in_app, deleted_at) ON public.products TO anon;

-- Alta o edición de un producto. p_stock NULL = "siempre hay".
CREATE OR REPLACE FUNCTION public.panel_save_product(
  p_venue_id    uuid,
  p_product_id  uuid,
  p_name        text,
  p_price       numeric,
  p_stock       integer,
  p_show_in_app boolean,
  p_photo_path  text DEFAULT NULL,
  p_keep_photo  boolean DEFAULT true
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid  uuid := auth.uid();
  v_name text := btrim(coalesce(p_name, ''));
  v_p    record;
  v_id   uuid;
  v_delta integer;
BEGIN
  IF NOT public.is_venue_member(p_venue_id) THEN
    RETURN jsonb_build_object('error', 'not_member');
  END IF;
  IF char_length(v_name) < 1 OR char_length(v_name) > 60 THEN
    RETURN jsonb_build_object('error', 'invalid_name');
  END IF;
  IF p_price IS NULL OR p_price < 0 OR p_price > 10000000 THEN
    RETURN jsonb_build_object('error', 'invalid_price');
  END IF;
  IF p_stock IS NOT NULL AND (p_stock < 0 OR p_stock > 100000) THEN
    RETURN jsonb_build_object('error', 'invalid_stock');
  END IF;
  IF p_photo_path IS NOT NULL AND p_photo_path NOT LIKE p_venue_id::text || '/productos/%' THEN
    RETURN jsonb_build_object('error', 'invalid_photo');
  END IF;

  IF p_product_id IS NULL THEN
    INSERT INTO public.products (venue_id, name, price, stock, show_in_app, photo_path, created_by, updated_by)
    VALUES (p_venue_id, v_name, p_price, p_stock, coalesce(p_show_in_app, false), p_photo_path, v_uid, v_uid)
    RETURNING id INTO v_id;
    IF p_stock IS NOT NULL THEN
      INSERT INTO public.stock_movements (venue_id, product_id, delta, stock_after, reason, created_by)
      VALUES (p_venue_id, v_id, p_stock, p_stock, 'alta', v_uid);
    END IF;
    RETURN jsonb_build_object('ok', true, 'product_id', v_id, 'created', true);
  END IF;

  SELECT * INTO v_p FROM public.products
  WHERE id = p_product_id AND venue_id = p_venue_id AND deleted_at IS NULL
  FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'not_found');
  END IF;

  UPDATE public.products SET
    name        = v_name,
    price       = p_price,
    stock       = p_stock,
    show_in_app = coalesce(p_show_in_app, false),
    photo_path  = CASE WHEN p_keep_photo AND p_photo_path IS NULL THEN photo_path ELSE p_photo_path END,
    updated_by  = v_uid,
    updated_at  = now()
  WHERE id = p_product_id;

  IF p_stock IS DISTINCT FROM v_p.stock THEN
    v_delta := coalesce(p_stock, 0) - coalesce(v_p.stock, 0);
    INSERT INTO public.stock_movements (venue_id, product_id, delta, stock_after, reason, created_by)
    VALUES (p_venue_id, p_product_id, v_delta, p_stock,
            CASE WHEN v_delta > 0 THEN 'carga' ELSE 'ajuste' END, v_uid);
  END IF;

  RETURN jsonb_build_object('ok', true, 'product_id', p_product_id, 'created', false,
                            'old_photo', CASE WHEN v_p.photo_path IS DISTINCT FROM
                              (CASE WHEN p_keep_photo AND p_photo_path IS NULL THEN v_p.photo_path ELSE p_photo_path END)
                              THEN v_p.photo_path END);
END;
$$;

CREATE OR REPLACE FUNCTION public.panel_delete_product(p_venue_id uuid, p_product_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_p record;
BEGIN
  IF NOT public.is_venue_member(p_venue_id) THEN
    RETURN jsonb_build_object('error', 'not_member');
  END IF;
  SELECT * INTO v_p FROM public.products
  WHERE id = p_product_id AND venue_id = p_venue_id AND deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'not_found');
  END IF;
  -- Borrado lógico: las ventas viejas siguen mostrando el producto
  UPDATE public.products SET deleted_at = now(), show_in_app = false, updated_by = auth.uid(), updated_at = now()
  WHERE id = p_product_id;
  INSERT INTO public.stock_movements (venue_id, product_id, delta, stock_after, reason, created_by)
  VALUES (p_venue_id, p_product_id, 0, v_p.stock, 'borrado', auth.uid());
  RETURN jsonb_build_object('ok', true, 'photo_path', v_p.photo_path);
END;
$$;

-- "Deshacer" después de borrar (hasta 10 minutos)
CREATE OR REPLACE FUNCTION public.panel_restore_product(p_venue_id uuid, p_product_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_p record;
BEGIN
  IF NOT public.is_venue_member(p_venue_id) THEN
    RETURN jsonb_build_object('error', 'not_member');
  END IF;
  SELECT * INTO v_p FROM public.products
  WHERE id = p_product_id AND venue_id = p_venue_id AND deleted_at IS NOT NULL FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'not_found');
  END IF;
  IF v_p.deleted_at < now() - interval '10 minutes' THEN
    RETURN jsonb_build_object('error', 'too_late');
  END IF;
  UPDATE public.products SET deleted_at = NULL, updated_by = auth.uid(), updated_at = now() WHERE id = p_product_id;
  INSERT INTO public.stock_movements (venue_id, product_id, delta, stock_after, reason, created_by)
  VALUES (p_venue_id, p_product_id, 0, v_p.stock, 'ajuste', auth.uid());
  RETURN jsonb_build_object('ok', true);
END;
$$;

-- Descuenta el stock de una lista [{product_id, qty}] y arma la venta.
-- Interno: lo llaman panel_sell y booking_add_extras.
CREATE OR REPLACE FUNCTION public._sale_create(
  p_venue_id   uuid,
  p_items      jsonb,
  p_source     text,
  p_method     text,
  p_booking_id uuid,
  p_only_app   boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid   uuid := auth.uid();
  v_sale  uuid;
  v_total numeric := 0;
  v_it    record;
  v_p     record;
  v_paid  boolean := p_method IN ('efectivo', 'transferencia');
BEGIN
  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RETURN jsonb_build_object('error', 'empty');
  END IF;
  IF jsonb_array_length(p_items) > 50 THEN
    RETURN jsonb_build_object('error', 'too_many_items');
  END IF;

  INSERT INTO public.sales (venue_id, source, method, booking_id, total, paid_at, paid_method, created_by)
  VALUES (p_venue_id, p_source, p_method, p_booking_id, 0,
          CASE WHEN v_paid THEN now() END,
          CASE WHEN v_paid THEN p_method END,
          v_uid)
  RETURNING id INTO v_sale;

  -- Agrupado por producto y en orden de id: dos ventas a la vez no se trancan
  FOR v_it IN
    SELECT (e->>'product_id')::uuid AS product_id, sum((e->>'qty')::integer) AS qty
    FROM jsonb_array_elements(p_items) e
    GROUP BY 1 ORDER BY 1
  LOOP
    IF v_it.product_id IS NULL OR v_it.qty IS NULL OR v_it.qty < 1 OR v_it.qty > 999 THEN
      RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'invalid_items';
    END IF;
    SELECT * INTO v_p FROM public.products
    WHERE id = v_it.product_id AND venue_id = p_venue_id AND deleted_at IS NULL
    FOR UPDATE;
    IF NOT FOUND OR (p_only_app AND NOT v_p.show_in_app) THEN
      RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'product_unavailable';
    END IF;
    IF v_p.stock IS NOT NULL AND v_p.stock < v_it.qty THEN
      RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'out_of_stock', DETAIL = v_p.name;
    END IF;

    INSERT INTO public.sale_items (sale_id, product_id, name, unit_price, qty)
    VALUES (v_sale, v_p.id, v_p.name, v_p.price, v_it.qty);
    v_total := v_total + v_p.price * v_it.qty;

    IF v_p.stock IS NOT NULL THEN
      UPDATE public.products SET stock = stock - v_it.qty, updated_at = now() WHERE id = v_p.id;
      INSERT INTO public.stock_movements (venue_id, product_id, delta, stock_after, reason, sale_id, created_by)
      VALUES (p_venue_id, v_p.id, -v_it.qty, v_p.stock - v_it.qty,
              CASE WHEN p_source = 'app' THEN 'reserva' ELSE 'venta' END, v_sale, v_uid);
    END IF;
  END LOOP;

  UPDATE public.sales SET total = v_total WHERE id = v_sale;
  RETURN jsonb_build_object('ok', true, 'sale_id', v_sale, 'total', v_total);
END;
$$;

-- Venta del mostrador: "Vender" + "Cobrar"
CREATE OR REPLACE FUNCTION public.panel_sell(
  p_venue_id   uuid,
  p_items      jsonb,
  p_method     text,
  p_booking_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_res    jsonb;
  v_msg    text;
  v_detail text;
BEGIN
  IF NOT public.is_venue_member(p_venue_id) THEN
    RETURN jsonb_build_object('error', 'not_member');
  END IF;
  IF coalesce(p_method, '') NOT IN ('efectivo', 'transferencia', 'cuenta') THEN
    RETURN jsonb_build_object('error', 'invalid_method');
  END IF;
  IF p_method = 'cuenta' AND NOT EXISTS (
    SELECT 1 FROM public.bookings b
    WHERE b.id = p_booking_id AND b.venue_id = p_venue_id AND b.kind = 'booking' AND b.status = 'confirmed'
  ) THEN
    RETURN jsonb_build_object('error', 'invalid_booking');
  END IF;

  BEGIN
    v_res := public._sale_create(p_venue_id, p_items, 'panel', p_method,
                                 CASE WHEN p_method = 'cuenta' THEN p_booking_id END, false);
  EXCEPTION WHEN raise_exception THEN
    -- El bloque se deshace entero: ni venta ni stock descontado
    GET STACKED DIAGNOSTICS v_msg = MESSAGE_TEXT, v_detail = PG_EXCEPTION_DETAIL;
    RETURN jsonb_build_object('error', v_msg, 'product', nullif(v_detail, ''));
  END;
  RETURN v_res;
END;
$$;

-- "Deshacer" (unos segundos después de cobrar): devuelve el stock y anula la venta
CREATE OR REPLACE FUNCTION public.panel_undo_sale(p_sale_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_s  record;
  v_it record;
BEGIN
  SELECT * INTO v_s FROM public.sales WHERE id = p_sale_id FOR UPDATE;
  IF NOT FOUND OR NOT public.is_venue_member(v_s.venue_id) OR v_s.source <> 'panel' THEN
    RETURN jsonb_build_object('error', 'not_found');
  END IF;
  IF v_s.voided_at IS NOT NULL THEN
    RETURN jsonb_build_object('ok', true, 'already', true);
  END IF;
  IF v_s.created_at < now() - interval '10 minutes' THEN
    RETURN jsonb_build_object('error', 'too_late');
  END IF;

  FOR v_it IN
    SELECT si.product_id, si.qty FROM public.sale_items si
    WHERE si.sale_id = p_sale_id AND si.product_id IS NOT NULL ORDER BY si.product_id
  LOOP
    UPDATE public.products SET stock = stock + v_it.qty, updated_at = now()
    WHERE id = v_it.product_id AND stock IS NOT NULL;
    IF FOUND THEN
      INSERT INTO public.stock_movements (venue_id, product_id, delta, stock_after, reason, sale_id, created_by)
      SELECT v_s.venue_id, v_it.product_id, v_it.qty, p.stock, 'deshacer', p_sale_id, auth.uid()
      FROM public.products p WHERE p.id = v_it.product_id;
    END IF;
  END LOOP;

  UPDATE public.sales SET voided_at = now(), voided_by = auth.uid() WHERE id = p_sale_id;
  RETURN jsonb_build_object('ok', true);
END;
$$;

-- El jugador suma extras al reservar. Lo llama el servidor (service_role)
-- justo después de crear el turno o el hold. Si el dueño eligió "con la seña"
-- y el turno es un hold con seña online, los extras se suman a la seña.
CREATE OR REPLACE FUNCTION public.booking_add_extras(p_booking_id uuid, p_items jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_b      record;
  v_mode   text;
  v_method text;
  v_res    jsonb;
  v_total  numeric;
  v_msg    text;
  v_detail text;
BEGIN
  SELECT * INTO v_b FROM public.bookings WHERE id = p_booking_id FOR UPDATE;
  IF NOT FOUND OR v_b.kind <> 'booking' OR v_b.status NOT IN ('hold', 'confirmed') THEN
    RETURN jsonb_build_object('error', 'booking_not_found');
  END IF;
  IF EXISTS (SELECT 1 FROM public.sales s WHERE s.booking_id = p_booking_id AND s.source = 'app' AND s.voided_at IS NULL) THEN
    RETURN jsonb_build_object('error', 'already_added');
  END IF;

  SELECT v.extras_payment INTO v_mode FROM public.venues v WHERE v.id = v_b.venue_id;
  v_method := CASE WHEN v_mode = 'sena' AND v_b.status = 'hold' AND coalesce(v_b.deposit_amount, 0) > 0
                   THEN 'sena' ELSE 'complejo' END;

  BEGIN
    v_res := public._sale_create(v_b.venue_id, p_items, 'app', v_method, p_booking_id, true);
  EXCEPTION WHEN raise_exception THEN
    GET STACKED DIAGNOSTICS v_msg = MESSAGE_TEXT, v_detail = PG_EXCEPTION_DETAIL;
    RETURN jsonb_build_object('error', v_msg, 'product', nullif(v_detail, ''));
  END;
  v_total := (v_res->>'total')::numeric;

  UPDATE public.bookings SET
    extras_total      = v_total,
    extras_in_deposit = (v_method = 'sena'),
    deposit_amount    = CASE WHEN v_method = 'sena' THEN deposit_amount + v_total ELSE deposit_amount END,
    updated_at        = now()
  WHERE id = p_booking_id;

  RETURN jsonb_build_object('ok', true, 'sale_id', v_res->>'sale_id', 'total', v_total, 'method', v_method,
    'amount_to_pay', (SELECT deposit_amount FROM public.bookings WHERE id = p_booking_id));
END;
$$;

-- Turno cancelado o vencido: lo que el jugador sumó desde la app vuelve al stock
CREATE OR REPLACE FUNCTION public.booking_extras_release()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_s  record;
  v_it record;
BEGIN
  IF NEW.status IN ('cancelled', 'expired') AND OLD.status IS DISTINCT FROM NEW.status THEN
    FOR v_s IN
      SELECT * FROM public.sales
      WHERE booking_id = NEW.id AND source = 'app' AND voided_at IS NULL
      FOR UPDATE
    LOOP
      FOR v_it IN
        SELECT si.product_id, si.qty FROM public.sale_items si
        WHERE si.sale_id = v_s.id AND si.product_id IS NOT NULL ORDER BY si.product_id
      LOOP
        UPDATE public.products SET stock = stock + v_it.qty, updated_at = now()
        WHERE id = v_it.product_id AND stock IS NOT NULL;
        IF FOUND THEN
          INSERT INTO public.stock_movements (venue_id, product_id, delta, stock_after, reason, sale_id)
          SELECT v_s.venue_id, v_it.product_id, v_it.qty, p.stock, 'reserva_cancelada', v_s.id
          FROM public.products p WHERE p.id = v_it.product_id;
        END IF;
      END LOOP;
      UPDATE public.sales SET voided_at = now() WHERE id = v_s.id;
    END LOOP;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_booking_extras_release ON public.bookings;
CREATE TRIGGER trg_booking_extras_release
  AFTER UPDATE OF status ON public.bookings
  FOR EACH ROW EXECUTE FUNCTION public.booking_extras_release();

-- -----------------------------------------------------------------------------
-- 4. RPC del panel: de owner_id a is_venue_member (mismo cuerpo, otro chequeo)
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.enforce_billing_visibility()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_hidden boolean;
BEGIN
  IF NEW.kind::text <> 'booking' THEN
    RETURN NEW;
  END IF;
  SELECT v.billing_hidden INTO v_hidden FROM public.venues v WHERE v.id = NEW.venue_id;
  IF coalesce(v_hidden, false) AND NOT public.is_venue_member(NEW.venue_id) AND NOT public.is_superadmin() THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'venue_unavailable';
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.panel_cancel_booking(p_booking_id uuid, p_venue_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_uid        uuid := auth.uid();
  v_b          record;
  v_pay        record;
  v_refund_due boolean := false;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('error', 'not_authenticated');
  END IF;
  IF NOT public.is_venue_member(p_venue_id) THEN
    RETURN jsonb_build_object('error', 'not_owner');
  END IF;

  SELECT * INTO v_b
  FROM public.bookings
  WHERE id = p_booking_id AND venue_id = p_venue_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'not_owner');
  END IF;
  IF v_b.status <> 'confirmed' THEN
    RETURN jsonb_build_object('error', 'not_confirmed');
  END IF;

  SELECT * INTO v_pay
  FROM public.payments
  WHERE booking_id = v_b.id AND status = 'approved'
  ORDER BY created_at DESC
  LIMIT 1;
  v_refund_due := FOUND AND v_pay.amount > 0 AND v_pay.mp_order_id IS NOT NULL;

  UPDATE public.bookings
  SET status = 'cancelled', updated_at = now()
  WHERE id = v_b.id;

  IF v_refund_due THEN
    UPDATE public.payments
    SET status     = 'refund_pending',
        raw        = coalesce(raw, '{}'::jsonb) || jsonb_build_object('reason', 'owner_cancelled'),
        updated_at = now()
    WHERE id = v_pay.id;
  END IF;

  RETURN jsonb_build_object(
    'ok',             true,
    'booking_id',     v_b.id,
    'customer_name',  v_b.customer_name,
    'customer_phone', v_b.customer_phone,
    'start',          lower(v_b.period),
    'amount_paid',    v_b.amount_paid,
    'refund_due',     v_refund_due,
    'refund_amount',  CASE WHEN v_refund_due THEN v_pay.amount ELSE 0 END,
    'mp_order_id',    CASE WHEN v_refund_due THEN v_pay.mp_order_id   ELSE NULL END,
    'mp_payment_id',  CASE WHEN v_refund_due THEN v_pay.mp_payment_id ELSE NULL END,
    'payment_type',   CASE WHEN v_refund_due THEN v_pay.type::text    ELSE NULL END
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.panel_create_block(p_venue_id uuid, p_court_id uuid, p_start timestamp with time zone, p_end timestamp with time zone, p_note text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_uid  uuid := auth.uid();
  v_note text := coalesce(nullif(btrim(p_note), ''), 'Bloqueo');
  v_id   uuid;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('error', 'not_authenticated');
  END IF;
  IF NOT public.is_venue_member(p_venue_id) THEN
    RETURN jsonb_build_object('error', 'not_owner');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.courts WHERE id = p_court_id AND venue_id = p_venue_id) THEN
    RETURN jsonb_build_object('error', 'court_not_in_venue');
  END IF;
  IF p_start IS NULL OR p_end IS NULL OR p_end <= p_start THEN
    RETURN jsonb_build_object('error', 'invalid_period');
  END IF;
  IF p_end <= now() THEN
    RETURN jsonb_build_object('error', 'past_period');
  END IF;
  IF p_end - p_start > interval '7 days' THEN
    RETURN jsonb_build_object('error', 'period_too_long');
  END IF;
  IF char_length(v_note) > 80 THEN
    RETURN jsonb_build_object('error', 'invalid_note');
  END IF;

  BEGIN
    INSERT INTO public.bookings (
      court_id, venue_id, period, kind, status,
      customer_name, customer_phone, price_total, deposit_amount, amount_paid,
      payment_status, cancel_token, created_by
    ) VALUES (
      p_court_id, p_venue_id, tstzrange(p_start, p_end, '[)'), 'block', 'confirmed',
      v_note, NULL, 0, 0, 0,
      'unpaid',
      replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''),
      v_uid
    )
    RETURNING id INTO v_id;
  EXCEPTION
    WHEN exclusion_violation THEN
      RETURN jsonb_build_object('error', 'slot_taken');
  END;

  RETURN jsonb_build_object('ok', true, 'booking_id', v_id, 'note', v_note);
END;
$function$;

CREATE OR REPLACE FUNCTION public.panel_create_booking(p_venue_id uuid, p_court_id uuid, p_start timestamp with time zone, p_end timestamp with time zone, p_customer_name text, p_customer_phone text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_val record;
  v_id uuid;
  v_cancel_token text;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('error', 'not_authenticated');
  END IF;
  IF NOT public.is_venue_member(p_venue_id) THEN
    RETURN jsonb_build_object('error', 'not_owner');
  END IF;

  SELECT * INTO v_val
  FROM public._validate_booking_slot(p_court_id, p_venue_id, p_start, p_end, p_customer_name, p_customer_phone);
  IF v_val.error_code IS NOT NULL THEN
    RETURN jsonb_build_object('error', v_val.error_code);
  END IF;

  v_cancel_token := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');

  BEGIN
    INSERT INTO public.bookings (
      court_id, venue_id, period, kind, source, status,
      customer_name, customer_phone, price_total, deposit_amount, amount_paid,
      payment_status, cancel_token, created_by
    ) VALUES (
      p_court_id, p_venue_id, tstzrange(p_start, p_end, '[)'), 'booking', 'manual', 'confirmed',
      v_val.norm_name, v_val.norm_phone, v_val.price_total, 0, 0,
      'unpaid', v_cancel_token, v_uid
    )
    RETURNING id INTO v_id;
  EXCEPTION
    WHEN exclusion_violation THEN
      RETURN jsonb_build_object('error', 'slot_taken');
  END;

  RETURN jsonb_build_object('ok', true, 'booking_id', v_id, 'price_total', v_val.price_total, 'cancel_token', v_cancel_token);
END;
$function$;

CREATE OR REPLACE FUNCTION public.panel_mark_no_show(p_booking_id uuid, p_venue_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_b   record;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('error', 'not_authenticated');
  END IF;
  IF NOT public.is_venue_member(p_venue_id) THEN
    RETURN jsonb_build_object('error', 'not_owner');
  END IF;

  SELECT * INTO v_b
  FROM public.bookings
  WHERE id = p_booking_id AND venue_id = p_venue_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'not_owner');
  END IF;
  IF v_b.kind <> 'booking' OR v_b.status <> 'confirmed' THEN
    RETURN jsonb_build_object('error', 'not_confirmed');
  END IF;

  IF lower(v_b.period) > now() AND EXISTS (
    SELECT 1 FROM public.payments
    WHERE booking_id = v_b.id AND status = 'approved' AND amount > 0
  ) THEN
    RETURN jsonb_build_object('error', 'no_show_before_start');
  END IF;

  UPDATE public.bookings
  SET status = 'no_show', updated_at = now()
  WHERE id = v_b.id;

  RETURN jsonb_build_object('ok', true);
END;
$function$;

-- Cobrado en el complejo: ahora guarda cómo (efectivo/transferencia), quién y
-- cuándo, y cobra también lo que estaba "a la cuenta" del turno.
DROP FUNCTION IF EXISTS public.panel_mark_paid(uuid, uuid);
CREATE OR REPLACE FUNCTION public.panel_mark_paid(p_booking_id uuid, p_venue_id uuid, p_method text DEFAULT 'efectivo')
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_uid    uuid := auth.uid();
  v_b      record;
  v_online numeric;
  v_extras numeric;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('error', 'not_authenticated');
  END IF;
  IF NOT public.is_venue_member(p_venue_id) THEN
    RETURN jsonb_build_object('error', 'not_owner');
  END IF;
  IF coalesce(p_method, 'efectivo') NOT IN ('efectivo', 'transferencia') THEN
    RETURN jsonb_build_object('error', 'invalid_method');
  END IF;

  SELECT * INTO v_b
  FROM public.bookings
  WHERE id = p_booking_id AND venue_id = p_venue_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'not_owner');
  END IF;
  IF v_b.kind <> 'booking' OR v_b.status <> 'confirmed' THEN
    RETURN jsonb_build_object('error', 'not_confirmed');
  END IF;
  IF v_b.payment_status = 'paid' THEN
    RETURN jsonb_build_object('error', 'already_paid');
  END IF;

  SELECT coalesce(sum(amount), 0) INTO v_online
  FROM public.payments
  WHERE booking_id = v_b.id AND status = 'approved';

  UPDATE public.bookings
  SET payment_status = 'paid',
      -- lo pagado: el turno completo, más los extras si se pagaron con la seña
      amount_paid    = coalesce(v_b.price_total, 0) + CASE WHEN v_b.extras_in_deposit THEN v_b.extras_total ELSE 0 END,
      paid_method    = coalesce(p_method, 'efectivo'),
      paid_by        = v_uid,
      paid_at        = now(),
      updated_at     = now()
  WHERE id = v_b.id;

  -- Lo que estaba a la cuenta del turno (o extras a pagar en el complejo) se cobra junto
  UPDATE public.sales
  SET paid_at = now(), paid_method = coalesce(p_method, 'efectivo')
  WHERE booking_id = v_b.id AND paid_at IS NULL AND voided_at IS NULL AND method IN ('cuenta', 'complejo');
  SELECT coalesce(sum(total), 0) INTO v_extras FROM public.sales
  WHERE booking_id = v_b.id AND voided_at IS NULL AND method IN ('cuenta', 'complejo');

  INSERT INTO public.notification_outbox (venue_id, type, payload)
  VALUES (
    v_b.venue_id,
    'payment_received',
    jsonb_build_object(
      'booking_id',     v_b.id,
      'customer_name',  v_b.customer_name,
      'customer_phone', v_b.customer_phone,
      'start',          lower(v_b.period),
      'price_total',    coalesce(v_b.price_total, 0)
    )
  );

  RETURN jsonb_build_object(
    'ok',          true,
    'price_total', coalesce(v_b.price_total, 0),
    'online_paid', v_online,
    'extras',      v_extras
  );
END;
$function$;

-- Pago online confirmado: igual que antes, pero si la seña incluye extras,
-- "pagó todo" se mide contra el turno + los extras, y los extras quedan cobrados.
CREATE OR REPLACE FUNCTION public.confirm_order_payment(p_booking_id uuid, p_mp_order_id text, p_mp_payment_id text, p_amount numeric, p_raw jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_b        record;
  v_pay      record;
  v_pstatus  public.payment_status;
  v_ptype    public.payment_type;
  v_extras   numeric;
BEGIN
  IF p_booking_id IS NULL OR p_mp_order_id IS NULL OR p_mp_payment_id IS NULL THEN
    RETURN jsonb_build_object('error', 'invalid_params');
  END IF;

  SELECT * INTO v_b
  FROM public.bookings
  WHERE id = p_booking_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'booking_not_found');
  END IF;

  SELECT * INTO v_pay
  FROM public.payments
  WHERE mp_payment_id = p_mp_payment_id;

  IF FOUND THEN
    IF v_pay.booking_id = p_booking_id AND v_b.status = 'confirmed' THEN
      RETURN jsonb_build_object(
        'ok', true,
        'already_processed', true,
        'status', v_b.status,
        'payment_status', v_b.payment_status
      );
    END IF;
    RETURN jsonb_build_object(
      'error', 'payment_already_recorded',
      'recorded_status', v_pay.status
    );
  END IF;

  IF v_b.mp_order_id IS DISTINCT FROM p_mp_order_id THEN
    RETURN jsonb_build_object('error', 'order_mismatch');
  END IF;

  IF v_b.status = 'cancelled' THEN
    RETURN jsonb_build_object('error', 'booking_cancelled');
  END IF;

  IF v_b.status = 'confirmed' THEN
    RETURN jsonb_build_object('error', 'already_paid');
  END IF;

  IF v_b.status NOT IN ('hold', 'expired') THEN
    RETURN jsonb_build_object('error', 'booking_not_payable', 'status', v_b.status);
  END IF;

  IF p_amount IS NULL OR p_amount <= 0
     OR v_b.deposit_amount IS NULL OR p_amount <> v_b.deposit_amount THEN
    RETURN jsonb_build_object('error', 'amount_mismatch');
  END IF;

  v_extras := CASE WHEN v_b.extras_in_deposit THEN v_b.extras_total ELSE 0 END;
  IF v_b.deposit_amount - v_extras >= v_b.price_total THEN
    v_pstatus := 'paid';
    v_ptype   := 'full';
  ELSE
    v_pstatus := 'deposit_paid';
    v_ptype   := 'deposit';
  END IF;

  BEGIN
    UPDATE public.bookings
    SET    status         = 'confirmed',
           payment_status = v_pstatus,
           amount_paid    = p_amount,
           updated_at     = now()
    WHERE  id = p_booking_id;
  EXCEPTION
    WHEN exclusion_violation THEN
      RETURN jsonb_build_object('error', 'slot_taken');
  END;

  -- Extras pagados con la seña: entran a la caja ahora
  UPDATE public.sales SET paid_at = now(), paid_method = 'mercadopago'
  WHERE booking_id = p_booking_id AND method = 'sena' AND paid_at IS NULL AND voided_at IS NULL;

  INSERT INTO public.payments (
    booking_id, mp_order_id, mp_payment_id,
    amount, type, status, platform_fee, currency, raw
  ) VALUES (
    p_booking_id, p_mp_order_id, p_mp_payment_id,
    p_amount, v_ptype, 'approved', 0, 'ARS', COALESCE(p_raw, '{}'::jsonb)
  );

  INSERT INTO public.notification_outbox (venue_id, type, payload)
  VALUES (
    v_b.venue_id,
    'payment_received',
    jsonb_build_object(
      'booking_id',     p_booking_id,
      'customer_name',  v_b.customer_name,
      'customer_phone', v_b.customer_phone,
      'start',          lower(v_b.period),
      'end',            upper(v_b.period),
      'amount',         p_amount,
      'price_total',    v_b.price_total,
      'payment_status', v_pstatus,
      'online',         true
    )
  );

  RETURN jsonb_build_object(
    'ok', true,
    'already_processed', false,
    'status', 'confirmed',
    'payment_status', v_pstatus
  );
END;
$function$;

-- -----------------------------------------------------------------------------
-- 5. Permisos de ejecución
-- -----------------------------------------------------------------------------

REVOKE ALL ON FUNCTION public.is_venue_owner(uuid)  FROM public, anon;
REVOKE ALL ON FUNCTION public.is_venue_member(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.is_venue_owner(uuid)  TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_venue_member(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.venue_owner_membership()  FROM public, anon, authenticated;
REVOKE ALL ON FUNCTION public.booking_extras_release()  FROM public, anon, authenticated;
REVOKE ALL ON FUNCTION public._sale_create(uuid, jsonb, text, text, uuid, boolean) FROM public, anon, authenticated;
REVOKE ALL ON FUNCTION public.booking_add_extras(uuid, jsonb) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.booking_add_extras(uuid, jsonb) TO service_role;

REVOKE ALL ON FUNCTION public.panel_team(uuid)                         FROM public, anon;
REVOKE ALL ON FUNCTION public.panel_member_names(uuid)                 FROM public, anon;
REVOKE ALL ON FUNCTION public.panel_invite_member(uuid, text)          FROM public, anon;
REVOKE ALL ON FUNCTION public.panel_revoke_invite(uuid)                FROM public, anon;
REVOKE ALL ON FUNCTION public.panel_remove_member(uuid, uuid)          FROM public, anon;
REVOKE ALL ON FUNCTION public.accept_my_invites()                      FROM public, anon;
REVOKE ALL ON FUNCTION public.panel_save_product(uuid, uuid, text, numeric, integer, boolean, text, boolean) FROM public, anon;
REVOKE ALL ON FUNCTION public.panel_delete_product(uuid, uuid)         FROM public, anon;
REVOKE ALL ON FUNCTION public.panel_restore_product(uuid, uuid)        FROM public, anon;
REVOKE ALL ON FUNCTION public.panel_sell(uuid, jsonb, text, uuid)      FROM public, anon;
REVOKE ALL ON FUNCTION public.panel_undo_sale(uuid)                    FROM public, anon;
REVOKE ALL ON FUNCTION public.panel_mark_paid(uuid, uuid, text)        FROM public, anon;
GRANT EXECUTE ON FUNCTION public.panel_team(uuid)                      TO authenticated;
GRANT EXECUTE ON FUNCTION public.panel_member_names(uuid)              TO authenticated;
GRANT EXECUTE ON FUNCTION public.panel_invite_member(uuid, text)       TO authenticated;
GRANT EXECUTE ON FUNCTION public.panel_revoke_invite(uuid)             TO authenticated;
GRANT EXECUTE ON FUNCTION public.panel_remove_member(uuid, uuid)       TO authenticated;
GRANT EXECUTE ON FUNCTION public.accept_my_invites()                   TO authenticated;
GRANT EXECUTE ON FUNCTION public.panel_save_product(uuid, uuid, text, numeric, integer, boolean, text, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.panel_delete_product(uuid, uuid)      TO authenticated;
GRANT EXECUTE ON FUNCTION public.panel_restore_product(uuid, uuid)     TO authenticated;
GRANT EXECUTE ON FUNCTION public.panel_sell(uuid, jsonb, text, uuid)   TO authenticated;
GRANT EXECUTE ON FUNCTION public.panel_undo_sale(uuid)                 TO authenticated;
GRANT EXECUTE ON FUNCTION public.panel_mark_paid(uuid, uuid, text)     TO authenticated;
