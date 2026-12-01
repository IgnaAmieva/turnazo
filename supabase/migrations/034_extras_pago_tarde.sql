-- =============================================================================
-- 034 — Pago de Mercado Pago que llega después de que venció el hold con extras
-- (va después de la 032 y la 033; SIN APLICAR: la aplica el revisor)
--
-- Caso: el jugador reservó con extras (bebidas, paletas…), el hold venció
-- antes de que pagara → booking_extras_release() devolvió los extras al stock
-- y anuló la venta. Después llega el pago y confirm_order_payment() confirma
-- el turno (los 'expired' se pueden pagar), pero los extras quedaban anulados.
--
-- Ahora, si el turno estaba 'expired' al confirmarse:
--   · por cada venta de la app que se anuló al vencer: si hay stock de TODO lo
--     que tenía, se vuelve a descontar y la venta vuelve a valer (si iba con la
--     seña, entra a la caja como Mercado Pago, igual que un pago a tiempo);
--   · si falta algo, la venta queda anulada y se avisa al dueño
--     (notification_outbox 'extras_sin_stock': push y aviso en la agenda).
--
-- Re-ejecutable. No cambia tablas: solo funciones.
-- =============================================================================

CREATE OR REPLACE FUNCTION public._booking_extras_restore(p_booking_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_b        record;
  v_s        record;
  v_it       record;
  v_missing  jsonb;
  v_restored int := 0;
  v_failed   int := 0;
BEGIN
  SELECT * INTO v_b FROM public.bookings WHERE id = p_booking_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('restored', 0, 'failed', 0);
  END IF;

  -- Solo las ventas de la app que anuló el vencimiento (el dueño no anula ventas de la app)
  FOR v_s IN
    SELECT * FROM public.sales
    WHERE booking_id = p_booking_id AND source = 'app' AND voided_at IS NOT NULL AND voided_by IS NULL
    ORDER BY created_at
    FOR UPDATE
  LOOP
    -- Bloquear los productos (en orden, para no trabarse con otra venta)
    PERFORM 1 FROM public.products p
    WHERE p.id IN (SELECT si.product_id FROM public.sale_items si WHERE si.sale_id = v_s.id AND si.product_id IS NOT NULL)
    ORDER BY p.id FOR UPDATE;

    -- ¿Alcanza el stock de todo? (un producto borrado cuenta como que no hay)
    SELECT jsonb_agg(jsonb_build_object('name', x.name, 'qty', x.qty, 'stock', coalesce(x.stock, 0)) ORDER BY x.name)
    INTO v_missing
    FROM (
      SELECT si.name, sum(si.qty)::int AS qty, p.stock, p.deleted_at, p.id
      FROM public.sale_items si
      LEFT JOIN public.products p ON p.id = si.product_id
      WHERE si.sale_id = v_s.id
      GROUP BY si.name, p.id, p.stock, p.deleted_at
    ) x
    WHERE x.id IS NULL OR x.deleted_at IS NOT NULL OR (x.stock IS NOT NULL AND x.stock < x.qty);

    IF v_missing IS NULL THEN
      FOR v_it IN
        SELECT si.product_id, sum(si.qty)::int AS qty FROM public.sale_items si
        WHERE si.sale_id = v_s.id AND si.product_id IS NOT NULL
        GROUP BY si.product_id ORDER BY si.product_id
      LOOP
        UPDATE public.products SET stock = stock - v_it.qty, updated_at = now()
        WHERE id = v_it.product_id AND stock IS NOT NULL;
        IF FOUND THEN
          INSERT INTO public.stock_movements (venue_id, product_id, delta, stock_after, reason, sale_id)
          SELECT v_s.venue_id, v_it.product_id, -v_it.qty, p.stock, 'reserva', v_s.id
          FROM public.products p WHERE p.id = v_it.product_id;
        END IF;
      END LOOP;
      UPDATE public.sales SET voided_at = NULL WHERE id = v_s.id;
      v_restored := v_restored + 1;
    ELSE
      v_failed := v_failed + 1;
      INSERT INTO public.notification_outbox (venue_id, type, payload)
      VALUES (v_b.venue_id, 'extras_sin_stock', jsonb_build_object(
        'booking_id',     p_booking_id,
        'sale_id',        v_s.id,
        'customer_name',  v_b.customer_name,
        'customer_phone', v_b.customer_phone,
        'start',          lower(v_b.period),
        'end',            upper(v_b.period),
        'total',          v_s.total,
        'paid_online',    v_s.method = 'sena',
        'missing',        v_missing,
        'items',          (SELECT jsonb_agg(jsonb_build_object('name', si.name, 'qty', si.qty) ORDER BY si.name)
                           FROM public.sale_items si WHERE si.sale_id = v_s.id)
      ));
    END IF;
  END LOOP;

  RETURN jsonb_build_object('restored', v_restored, 'failed', v_failed);
END;
$$;
REVOKE ALL ON FUNCTION public._booking_extras_restore(uuid) FROM PUBLIC, anon, authenticated;

-- confirm_order_payment: igual a la 032, más la vuelta de los extras si el turno estaba vencido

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
  v_restore  jsonb;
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

  -- El hold había vencido: sus extras volvieron al stock. Se vuelven a descontar
  -- si hay; si no, queda el aviso al dueño (034)
  IF v_b.status = 'expired' THEN
    v_restore := public._booking_extras_restore(p_booking_id);
  END IF;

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
    'payment_status', v_pstatus,
    'extras', v_restore
  );
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.confirm_order_payment(uuid, text, text, numeric, jsonb) FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION public.confirm_order_payment(uuid, text, text, numeric, jsonb) TO service_role;
