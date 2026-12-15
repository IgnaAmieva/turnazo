-- ============================================================
-- 041 — Permisos por empleado, por sección del panel.
-- SIN APLICAR: la aplica el revisor. Va después de la 040.
--
-- Hasta la 040 el encargado (venue_members.role = 'manager') podía todo lo
-- que pasa por is_venue_member. Ahora cada empleado tiene una lista de
-- secciones (venue_members.permissions) y la base la hace cumplir en RLS y en
-- cada RPC del panel con has_venue_perm(complejo, secciones).
--
-- Secciones que se le pueden habilitar a un empleado:
--   agenda     Agenda y turnos (crear, cancelar, bloquear horarios, cobrar,
--              "no vino", bloquear/desbloquear teléfonos)
--   fijos      Turnos fijos
--   canchas    Canchas, horarios y precios
--   stock      Stock y ventas del kiosco
--   caja       Caja (lo que entró: turnos, kiosco, torneos)
--   torneos    Torneos e inscripciones
--   clases     Clases
--   ranking    Ranking
--   historias  Compartir turnos libres (historias)
-- Solo del dueño, NUNCA de un empleado (no están en la lista, el CHECK no las
-- deja guardar): suscripción, Mercado Pago y cobros online, datos del
-- complejo, invitar/quitar empleados y sus permisos.
--
-- - Empleado nuevo: arranca solo con 'agenda'.
-- - Encargados y invitaciones pendientes que ya existían: conservan lo que
--   tenían (agenda, fijos, stock, caja, torneos, clases, ranking). Se hace
--   una sola vez, al crear la columna (re-ejecutar no pisa cambios del dueño).
-- - Leer el complejo y sus canchas/horarios/precios sigue abierto a todo el
--   equipo (is_venue_member): lo necesitan todas las secciones.
-- - Las RPC del panel se reescriben desde su definición actual cambiando
--   solo el chequeo is_venue_member(x) por has_venue_perm(x, '{...}'): el
--   bloque falla si alguna no existe o no tiene ese chequeo.
-- Re-ejecutable.
-- ============================================================

-- ── 1. Columnas ──────────────────────────────────────────────────────────
DO $$
DECLARE
  v_legacy text[] := ARRAY['agenda','fijos','stock','caja','torneos','clases','ranking'];
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                 WHERE table_schema = 'public' AND table_name = 'venue_members' AND column_name = 'permissions') THEN
    ALTER TABLE public.venue_members ADD COLUMN permissions text[] NOT NULL DEFAULT ARRAY['agenda']::text[];
    UPDATE public.venue_members SET permissions = v_legacy WHERE role = 'manager';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                 WHERE table_schema = 'public' AND table_name = 'venue_invites' AND column_name = 'permissions') THEN
    ALTER TABLE public.venue_invites ADD COLUMN permissions text[] NOT NULL DEFAULT ARRAY['agenda']::text[];
    UPDATE public.venue_invites SET permissions = v_legacy WHERE accepted_at IS NULL AND revoked_at IS NULL;
  END IF;
END $$;

ALTER TABLE public.venue_members DROP CONSTRAINT IF EXISTS venue_members_permissions_valid;
ALTER TABLE public.venue_members ADD CONSTRAINT venue_members_permissions_valid
  CHECK (permissions <@ ARRAY['agenda','fijos','canchas','stock','caja','torneos','clases','ranking','historias']::text[]);
ALTER TABLE public.venue_invites DROP CONSTRAINT IF EXISTS venue_invites_permissions_valid;
ALTER TABLE public.venue_invites ADD CONSTRAINT venue_invites_permissions_valid
  CHECK (permissions <@ ARRAY['agenda','fijos','canchas','stock','caja','torneos','clases','ranking','historias']::text[]);

-- El empleado lee sus propios permisos (venue_members_self_read, 032)
GRANT SELECT (permissions) ON public.venue_members TO authenticated;

-- ── 2. has_venue_perm ────────────────────────────────────────────────────
-- Dueño: todo. Empleado: alguna de las secciones pedidas.
CREATE OR REPLACE FUNCTION public.has_venue_perm(p_venue_id uuid, p_perms text[])
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT auth.uid() IS NOT NULL AND (
    EXISTS (SELECT 1 FROM public.venues v WHERE v.id = p_venue_id AND v.owner_id = auth.uid())
    OR EXISTS (SELECT 1 FROM public.venue_members m
               WHERE m.venue_id = p_venue_id AND m.profile_id = auth.uid()
                 AND (m.role = 'owner' OR m.permissions && p_perms))
  );
$$;
REVOKE ALL ON FUNCTION public.has_venue_perm(uuid, text[]) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.has_venue_perm(uuid, text[]) TO authenticated, service_role;

-- Normaliza una lista de permisos (sin repetidos, ordenada). NULL si hay alguna inválida.
CREATE OR REPLACE FUNCTION public.normalize_venue_perms(p_perms text[])
RETURNS text[]
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT CASE
    WHEN coalesce(p_perms, '{}'::text[]) <@ ARRAY['agenda','fijos','canchas','stock','caja','torneos','clases','ranking','historias']::text[]
    THEN ARRAY(SELECT DISTINCT x FROM unnest(coalesce(p_perms, '{}'::text[])) x ORDER BY x)
    ELSE NULL
  END;
$$;
REVOKE ALL ON FUNCTION public.normalize_venue_perms(text[]) FROM public, anon;

-- ── 3. RLS ───────────────────────────────────────────────────────────────
-- Turnos: escribe Agenda; leen Agenda, Caja (lo que entró) y Stock (turnos de hoy para cargarles extras).
DROP POLICY IF EXISTS bookings_member_all ON public.bookings;
DROP POLICY IF EXISTS bookings_agenda_all ON public.bookings;
CREATE POLICY bookings_agenda_all ON public.bookings
  FOR ALL TO authenticated
  USING (public.has_venue_perm(venue_id, ARRAY['agenda']))
  WITH CHECK (public.has_venue_perm(venue_id, ARRAY['agenda']));
DROP POLICY IF EXISTS bookings_team_read ON public.bookings;
CREATE POLICY bookings_team_read ON public.bookings
  FOR SELECT TO authenticated
  USING (public.has_venue_perm(venue_id, ARRAY['agenda','caja','stock']));

DROP POLICY IF EXISTS payments_member_read ON public.payments;
CREATE POLICY payments_member_read ON public.payments
  FOR SELECT TO authenticated USING (EXISTS (
    SELECT 1 FROM public.bookings b WHERE b.id = payments.booking_id AND public.has_venue_perm(b.venue_id, ARRAY['agenda','caja'])));

DROP POLICY IF EXISTS blocked_phones_member_all ON public.blocked_phones;
CREATE POLICY blocked_phones_member_all ON public.blocked_phones
  FOR ALL TO authenticated
  USING (public.has_venue_perm(venue_id, ARRAY['agenda']))
  WITH CHECK (public.has_venue_perm(venue_id, ARRAY['agenda']));

DROP POLICY IF EXISTS recurring_member_all ON public.recurring_bookings;
CREATE POLICY recurring_member_all ON public.recurring_bookings
  FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.courts c WHERE c.id = recurring_bookings.court_id AND public.has_venue_perm(c.venue_id, ARRAY['fijos'])))
  WITH CHECK (EXISTS (SELECT 1 FROM public.courts c WHERE c.id = recurring_bookings.court_id AND public.has_venue_perm(c.venue_id, ARRAY['fijos'])));

-- Kiosco
DROP POLICY IF EXISTS products_member_read ON public.products;
CREATE POLICY products_member_read ON public.products
  FOR SELECT TO authenticated USING (public.has_venue_perm(venue_id, ARRAY['stock']));
DROP POLICY IF EXISTS stock_movements_member_read ON public.stock_movements;
CREATE POLICY stock_movements_member_read ON public.stock_movements
  FOR SELECT TO authenticated USING (public.has_venue_perm(venue_id, ARRAY['stock']));
DROP POLICY IF EXISTS sales_member_read ON public.sales;
CREATE POLICY sales_member_read ON public.sales
  FOR SELECT TO authenticated USING (public.has_venue_perm(venue_id, ARRAY['stock','caja']));
DROP POLICY IF EXISTS sale_items_member_read ON public.sale_items;
CREATE POLICY sale_items_member_read ON public.sale_items
  FOR SELECT TO authenticated USING (EXISTS (
    SELECT 1 FROM public.sales s WHERE s.id = sale_items.sale_id AND public.has_venue_perm(s.venue_id, ARRAY['stock','caja'])));

-- Torneos, clases y ranking (la Caja lee las inscripciones cobradas y el nombre del torneo)
DROP POLICY IF EXISTS tournaments_member_read ON public.tournaments;
CREATE POLICY tournaments_member_read ON public.tournaments
  FOR SELECT TO authenticated USING (public.has_venue_perm(venue_id, ARRAY['torneos','caja']));
DROP POLICY IF EXISTS tournament_teams_member_read ON public.tournament_teams;
CREATE POLICY tournament_teams_member_read ON public.tournament_teams
  FOR SELECT TO authenticated USING (public.has_venue_perm(venue_id, ARRAY['torneos','caja']));
DROP POLICY IF EXISTS classes_member_read ON public.classes;
CREATE POLICY classes_member_read ON public.classes
  FOR SELECT TO authenticated USING (public.has_venue_perm(venue_id, ARRAY['clases']));
DROP POLICY IF EXISTS ranking_players_member_read ON public.ranking_players;
CREATE POLICY ranking_players_member_read ON public.ranking_players
  FOR SELECT TO authenticated USING (public.has_venue_perm(venue_id, ARRAY['ranking']));

-- Canchas, horarios y precios: el empleado con 'canchas' escribe (antes solo el dueño, *_owner_all)
DROP POLICY IF EXISTS courts_canchas_write ON public.courts;
CREATE POLICY courts_canchas_write ON public.courts
  FOR ALL TO authenticated
  USING (public.has_venue_perm(venue_id, ARRAY['canchas']))
  WITH CHECK (public.has_venue_perm(venue_id, ARRAY['canchas']));
DROP POLICY IF EXISTS court_hours_canchas_write ON public.court_hours;
CREATE POLICY court_hours_canchas_write ON public.court_hours
  FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.courts c WHERE c.id = court_hours.court_id AND public.has_venue_perm(c.venue_id, ARRAY['canchas'])))
  WITH CHECK (EXISTS (SELECT 1 FROM public.courts c WHERE c.id = court_hours.court_id AND public.has_venue_perm(c.venue_id, ARRAY['canchas'])));
DROP POLICY IF EXISTS court_prices_canchas_write ON public.court_prices;
CREATE POLICY court_prices_canchas_write ON public.court_prices
  FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.courts c WHERE c.id = court_prices.court_id AND public.has_venue_perm(c.venue_id, ARRAY['canchas'])))
  WITH CHECK (EXISTS (SELECT 1 FROM public.courts c WHERE c.id = court_prices.court_id AND public.has_venue_perm(c.venue_id, ARRAY['canchas'])));

-- ── 4. RPC del panel: is_venue_member(x) → has_venue_perm(x, secciones) ──
-- Quedan con is_venue_member (todo el equipo): panel_member_names (nombres de
-- quién cobró), tournament_spots (lugares libres, público) y
-- enforce_billing_visibility (trigger).
DO $$
DECLARE
  r      record;
  v_oid  oid;
  v_def  text;
  v_new  text;
  v_seen integer;
BEGIN
  FOR r IN SELECT * FROM (VALUES
    ('panel_cancel_booking',        'agenda'),
    ('panel_create_block',          'agenda'),
    ('panel_create_booking',        'agenda'),
    ('panel_mark_no_show',          'agenda'),
    ('panel_mark_paid',             'agenda'),
    ('panel_recurring_topup',       'agenda,fijos'),
    ('panel_create_recurring',      'fijos'),
    ('panel_end_recurring',         'fijos'),
    ('panel_save_product',          'stock'),
    ('panel_delete_product',        'stock'),
    ('panel_restore_product',       'stock'),
    ('panel_sell',                  'stock'),
    ('panel_undo_sale',             'stock'),
    ('panel_save_tournament',       'torneos'),
    ('panel_save_tournament_v2',    'torneos'),
    ('panel_delete_tournament',     'torneos'),
    ('panel_close_tournament',      'torneos'),
    ('panel_add_team',              'torneos'),
    ('panel_move_team',             'torneos'),
    ('panel_remove_team',           'torneos'),
    ('panel_team_paid',             'torneos'),
    ('panel_save_class',            'clases'),
    ('panel_delete_class',          'clases'),
    ('panel_class_taken',           'clases'),
    ('panel_class_topup',           'clases'),
    ('panel_save_ranking_player',   'ranking'),
    ('panel_delete_ranking_player', 'ranking')
  ) AS t(fn, perms)
  LOOP
    v_seen := 0;
    FOR v_oid IN
      SELECT p.oid FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public' AND p.proname = r.fn
    LOOP
      v_seen := v_seen + 1;
      v_def := pg_get_functiondef(v_oid);
      v_new := regexp_replace(v_def, '(public\.)?is_venue_member\(([^()]*)\)',
                              'public.has_venue_perm(\2, ''{' || r.perms || '}''::text[])', 'g');
      IF v_new = v_def THEN
        -- Ya reescrita (re-ejecución): tiene que tener has_venue_perm
        IF position('has_venue_perm' IN v_def) = 0 THEN
          RAISE EXCEPTION '041: % no tiene el chequeo is_venue_member', r.fn;
        END IF;
      ELSE
        EXECUTE v_new;
      END IF;
    END LOOP;
    IF v_seen = 0 THEN
      RAISE EXCEPTION '041: no existe la función %', r.fn;
    END IF;
  END LOOP;
END $$;

-- ── 5. Equipo: invitar con permisos, cambiarlos, verlos ─────────────────
-- La firma vieja (complejo, mail) se reemplaza por (complejo, mail, permisos).
DROP FUNCTION IF EXISTS public.panel_invite_member(uuid, text);

CREATE OR REPLACE FUNCTION public.panel_invite_member(p_venue_id uuid, p_email text, p_permissions text[] DEFAULT ARRAY['agenda'])
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_perms text[] := public.normalize_venue_perms(p_permissions);
  v_id    uuid;
BEGIN
  IF NOT public.is_venue_owner(p_venue_id) THEN
    RETURN jsonb_build_object('error', 'not_owner');
  END IF;
  IF v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' OR char_length(v_email) > 254 THEN
    RETURN jsonb_build_object('error', 'invalid_email');
  END IF;
  IF v_perms IS NULL THEN
    RETURN jsonb_build_object('error', 'invalid_permissions');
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
    INSERT INTO public.venue_invites (venue_id, email, invited_by, permissions)
    VALUES (p_venue_id, v_email, auth.uid(), v_perms)
    RETURNING id INTO v_id;
  ELSE
    -- Volver a invitar el mismo mail actualiza lo que se le habilita
    UPDATE public.venue_invites SET permissions = v_perms WHERE id = v_id;
  END IF;

  INSERT INTO public.audit_log (profile_id, venue_id, entity, entity_id, action, new_data)
  VALUES (auth.uid(), p_venue_id, 'venue_invite', v_id, 'create', jsonb_build_object('email', v_email, 'permissions', v_perms));

  RETURN jsonb_build_object('ok', true, 'invite_id', v_id, 'email', v_email,
    'existing_user', EXISTS (SELECT 1 FROM auth.users u WHERE lower(u.email) = v_email));
END;
$function$;
REVOKE ALL ON FUNCTION public.panel_invite_member(uuid, text, text[]) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.panel_invite_member(uuid, text, text[]) TO authenticated;

-- Cambiar lo que tiene habilitado un empleado (o una invitación pendiente). Solo el dueño.
CREATE OR REPLACE FUNCTION public.panel_set_member_permissions(p_venue_id uuid, p_profile_id uuid, p_permissions text[])
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_perms text[] := public.normalize_venue_perms(p_permissions);
BEGIN
  IF NOT public.is_venue_owner(p_venue_id) THEN
    RETURN jsonb_build_object('error', 'not_owner');
  END IF;
  IF v_perms IS NULL THEN
    RETURN jsonb_build_object('error', 'invalid_permissions');
  END IF;
  UPDATE public.venue_members SET permissions = v_perms
  WHERE venue_id = p_venue_id AND profile_id = p_profile_id AND role = 'manager';
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'not_found');
  END IF;
  INSERT INTO public.audit_log (profile_id, venue_id, entity, entity_id, action, new_data)
  VALUES (auth.uid(), p_venue_id, 'venue_member', p_profile_id, 'update_permissions', jsonb_build_object('permissions', v_perms));
  RETURN jsonb_build_object('ok', true, 'permissions', v_perms);
END;
$function$;
REVOKE ALL ON FUNCTION public.panel_set_member_permissions(uuid, uuid, text[]) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.panel_set_member_permissions(uuid, uuid, text[]) TO authenticated;

CREATE OR REPLACE FUNCTION public.panel_set_invite_permissions(p_invite_id uuid, p_permissions text[])
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_perms text[] := public.normalize_venue_perms(p_permissions);
  v_venue uuid;
BEGIN
  SELECT i.venue_id INTO v_venue FROM public.venue_invites i
  WHERE i.id = p_invite_id AND i.accepted_at IS NULL AND i.revoked_at IS NULL;
  IF v_venue IS NULL OR NOT public.is_venue_owner(v_venue) THEN
    RETURN jsonb_build_object('error', 'not_found');
  END IF;
  IF v_perms IS NULL THEN
    RETURN jsonb_build_object('error', 'invalid_permissions');
  END IF;
  UPDATE public.venue_invites SET permissions = v_perms WHERE id = p_invite_id;
  INSERT INTO public.audit_log (profile_id, venue_id, entity, entity_id, action, new_data)
  VALUES (auth.uid(), v_venue, 'venue_invite', p_invite_id, 'update_permissions', jsonb_build_object('permissions', v_perms));
  RETURN jsonb_build_object('ok', true, 'permissions', v_perms);
END;
$function$;
REVOKE ALL ON FUNCTION public.panel_set_invite_permissions(uuid, text[]) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.panel_set_invite_permissions(uuid, text[]) TO authenticated;

-- El equipo, ahora con los permisos de cada uno
CREATE OR REPLACE FUNCTION public.panel_team(p_venue_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF NOT public.is_venue_owner(p_venue_id) THEN
    RETURN jsonb_build_object('error', 'not_owner');
  END IF;
  RETURN jsonb_build_object(
    'members', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'profile_id',  m.profile_id,
        'role',        m.role,
        'email',       u.email,
        'name',        coalesce(nullif(u.raw_user_meta_data->>'full_name', ''), nullif(u.raw_user_meta_data->>'name', ''), split_part(u.email, '@', 1)),
        'created_at',  m.created_at,
        'permissions', to_jsonb(m.permissions)
      ) ORDER BY (m.role = 'owner') DESC, m.created_at)
      FROM public.venue_members m JOIN auth.users u ON u.id = m.profile_id
      WHERE m.venue_id = p_venue_id
    ), '[]'::jsonb),
    'invites', coalesce((
      SELECT jsonb_agg(jsonb_build_object('id', i.id, 'email', i.email, 'created_at', i.created_at,
                                          'permissions', to_jsonb(i.permissions)) ORDER BY i.created_at DESC)
      FROM public.venue_invites i
      WHERE i.venue_id = p_venue_id AND i.accepted_at IS NULL AND i.revoked_at IS NULL
    ), '[]'::jsonb)
  );
END;
$function$;

-- Al aceptar la invitación, el empleado arranca con lo que marcó el dueño
CREATE OR REPLACE FUNCTION public.accept_my_invites()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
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
    INSERT INTO public.venue_members (venue_id, profile_id, role, added_by, permissions)
    VALUES (v_i.venue_id, v_uid, v_i.role, v_i.invited_by, v_i.permissions)
    ON CONFLICT (venue_id, profile_id) DO NOTHING;
    UPDATE public.venue_invites SET accepted_at = now(), accepted_by = v_uid WHERE id = v_i.id;
    INSERT INTO public.audit_log (profile_id, venue_id, entity, entity_id, action, new_data)
    VALUES (v_uid, v_i.venue_id, 'venue_member', v_uid, 'create',
            jsonb_build_object('role', v_i.role, 'invite_id', v_i.id, 'permissions', v_i.permissions));
    v_n := v_n + 1;
  END LOOP;
  RETURN v_n;
END;
$function$;
