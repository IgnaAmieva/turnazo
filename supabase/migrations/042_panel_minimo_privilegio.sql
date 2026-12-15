-- Requiere 041. Aplicar en una transacción junto con el cambio de aplicación.
-- Agenda conserva la operación de cobros. Caja y Stock reciben proyecciones.
DROP POLICY bookings_team_read ON public.bookings;
REVOKE SELECT (cancel_token) ON public.bookings FROM authenticated, anon, public;
ALTER POLICY payments_member_read ON public.payments USING (
  EXISTS (SELECT 1 FROM public.bookings b WHERE b.id = payments.booking_id
    AND public.has_venue_perm(b.venue_id, '{agenda}')));
ALTER POLICY sales_member_read ON public.sales USING (public.has_venue_perm(venue_id, '{caja}'));
ALTER POLICY sale_items_member_read ON public.sale_items USING (
  EXISTS (SELECT 1 FROM public.sales s WHERE s.id = sale_items.sale_id
    AND public.has_venue_perm(s.venue_id, '{caja}')));
ALTER POLICY tournament_teams_member_read ON public.tournament_teams
  USING (public.has_venue_perm(venue_id, '{torneos}'));
ALTER POLICY tournaments_member_read ON public.tournaments
  USING (public.has_venue_perm(venue_id, '{torneos}'));

-- Fijos usa la sesión y RLS, sin service_role.
ALTER POLICY recurring_member_all ON public.recurring_bookings
  USING (public.has_venue_perm(venue_id, '{fijos}'))
  WITH CHECK (public.has_venue_perm(venue_id, '{fijos}'));
GRANT SELECT (id,venue_id,court_id,weekday,start_time,duration_min,customer_name,
  customer_phone,starts_on,ends_on,active) ON public.recurring_bookings TO authenticated;

CREATE FUNCTION public.panel_stock_turnos(p_venue_id uuid)
RETURNS TABLE(id uuid, inicio timestamptz, cancha text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT b.id, lower(b.period), c.name::text
  FROM public.bookings b JOIN public.courts c ON c.id=b.court_id AND c.venue_id=b.venue_id
  WHERE public.has_venue_perm(p_venue_id,'{stock}') AND b.venue_id=p_venue_id
    AND b.kind='booking' AND b.status='confirmed'
    AND b.period && tstzrange(
      date_trunc('day',now(),'America/Argentina/Mendoza'),
      date_trunc('day',now(),'America/Argentina/Mendoza') + interval '24 hours','[)')
  ORDER BY lower(b.period),c.name
$$;

-- No exponer la cola de notificaciones ni permitir borrar otros tipos de aviso.
CREATE FUNCTION public.panel_extras_avisos(p_venue_id uuid)
RETURNS TABLE(id uuid, payload jsonb, created_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT n.id, jsonb_build_object('customer_name',n.payload->'customer_name',
    'customer_phone',n.payload->'customer_phone','start',n.payload->'start',
    'total',n.payload->'total','paid_online',n.payload->'paid_online','missing',n.payload->'missing'), n.created_at
  FROM public.notification_outbox n
  WHERE public.has_venue_perm(p_venue_id,'{agenda}') AND n.venue_id=p_venue_id
    AND n.type='extras_sin_stock' ORDER BY n.created_at DESC LIMIT 20
$$;

CREATE FUNCTION public.panel_extras_listo(p_venue_id uuid,p_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  DELETE FROM public.notification_outbox WHERE id=p_id AND venue_id=p_venue_id
    AND type='extras_sin_stock' AND public.has_venue_perm(p_venue_id,'{agenda}');
  RETURN FOUND;
END
$$;

-- Una sola instantánea para Caja y Excel. Nada de teléfonos, tokens o datos de MP.
CREATE FUNCTION public.panel_caja_resumen(p_venue_id uuid,p_desde timestamptz,p_hasta timestamptz)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF public.has_venue_perm(p_venue_id,'{caja}') IS NOT TRUE OR p_desde IS NULL
    OR p_hasta IS NULL OR p_hasta <= p_desde THEN RETURN NULL; END IF;
  RETURN (
    WITH turnos AS (
      SELECT b.id,b.customer_name,c.name AS court_name,lower(b.period) AS start,
        upper(b.period) AS "end",b.status,b.payment_status,coalesce(b.price_total,0) AS price_total,
        coalesce(b.amount_paid,0) AS amount_paid,coalesce(b.extras_total,0) AS extras_total,
        b.extras_in_deposit,b.paid_method,b.paid_by,b.paid_at,b.source,b.created_by
      FROM public.bookings b JOIN public.courts c ON c.id=b.court_id AND c.venue_id=b.venue_id
      WHERE b.venue_id=p_venue_id AND b.kind='booking' AND (
        b.period && tstzrange(p_desde,p_hasta,'[)') OR (b.paid_at>=p_desde AND b.paid_at<p_hasta)
        OR EXISTS (SELECT 1 FROM public.payments p WHERE p.booking_id=b.id AND p.status='approved'
          AND p.created_at>=p_desde AND p.created_at<p_hasta))
    ), pagos AS (
      SELECT p.id,p.booking_id,p.amount,p.created_at FROM public.payments p
      JOIN turnos b ON b.id=p.booking_id WHERE p.status='approved'
    ), inscripciones AS (
      SELECT t.id,t.player1,t.player2,t.paid_at,t.paid_method,t.paid_amount,t.paid_by,tr.name
      FROM public.tournament_teams t JOIN public.tournaments tr
        ON tr.id=t.tournament_id AND tr.venue_id=t.venue_id
      WHERE t.venue_id=p_venue_id AND t.removed_at IS NULL AND t.paid_at>=p_desde AND t.paid_at<p_hasta
    )
    SELECT jsonb_build_object('bookings',coalesce((SELECT jsonb_agg(b) FROM turnos b),'[]'),
      'payments',coalesce((SELECT jsonb_agg(p) FROM pagos p),'[]'),
      'teams',coalesce((SELECT jsonb_agg(t) FROM inscripciones t),'[]'))
  );
END
$$;

-- Serializar la edición con la aceptación y la revocación.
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
  WHERE i.id = p_invite_id AND i.accepted_at IS NULL AND i.revoked_at IS NULL
    AND public.is_venue_owner(i.venue_id) FOR UPDATE;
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

-- La venta a cuenta solo admite los turnos que muestra el selector de Stock.
DO $$
DECLARE src text := pg_get_functiondef('public.panel_sell(uuid,jsonb,text,uuid)'::regprocedure);
BEGIN
  IF position('WHERE b.id = p_booking_id AND b.venue_id = p_venue_id' in src)=0 THEN
    RAISE EXCEPTION 'Revisar panel_sell antes de migrar';
  END IF;
  EXECUTE replace(src,'WHERE b.id = p_booking_id AND b.venue_id = p_venue_id',
    'WHERE b.id = p_booking_id AND b.venue_id = p_venue_id
     AND EXISTS (SELECT 1 FROM public.panel_stock_turnos(p_venue_id) t WHERE t.id = b.id)');
END $$;

-- Los nombres históricos solo se usan en la rendición de Caja.
DO $$
DECLARE src text := pg_get_functiondef('public.panel_member_names(uuid)'::regprocedure);
BEGIN
  IF position('public.is_venue_member(p_venue_id)' in src)=0 THEN
    RAISE EXCEPTION 'Revisar panel_member_names antes de migrar';
  END IF;
  EXECUTE replace(src,'public.is_venue_member(p_venue_id)',
    'public.has_venue_perm(p_venue_id, ''{caja}'')');
END $$;

REVOKE ALL ON FUNCTION public.panel_stock_turnos(uuid), public.panel_extras_avisos(uuid),
  public.panel_extras_listo(uuid,uuid), public.panel_caja_resumen(uuid,timestamptz,timestamptz)
  FROM public, anon;
GRANT EXECUTE ON FUNCTION public.panel_stock_turnos(uuid), public.panel_extras_avisos(uuid),
  public.panel_extras_listo(uuid,uuid), public.panel_caja_resumen(uuid,timestamptz,timestamptz)
  TO authenticated;
