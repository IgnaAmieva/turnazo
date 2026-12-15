'use server';

import { createClient } from '@/lib/supabase/server';
import { addExtrasToBooking, parseExtras } from '@/lib/extras-server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { triggerPushSend } from '@/lib/push';
import { createAdminClient } from '@/lib/supabase/admin';
import { refundPayment } from '@/lib/mp/refunds';
import { RPC_ERROR_MESSAGES, GENERIC_BOOKING_ERROR } from '@/lib/booking-messages';
import { checkBookingAbuse } from '@/lib/abuse';
import { clubParam, withClub } from '@/lib/club-link';
import { linkBookingToPlayer } from '@/lib/player-link';
import { invalidateVenue } from '@/lib/supabase/public-live';

// ---------------------------------------------------------------------------
// Schema de validación
// ---------------------------------------------------------------------------

const BookingSchema = z.object({
  court_id:        z.string().guid(),
  venue_id:        z.string().guid(),
  start:           z.string().min(1),
  end:             z.string().min(1),
  customer_name:   z.string().trim().min(2).max(100),
  customer_phone:  z.string().min(8).max(20).regex(/^[0-9+\s\-(). ]+$/),
});

// Mensajes de error RPC → src/lib/booking-messages.ts (compartidos con el pago)

// ---------------------------------------------------------------------------
// createBookingAction — para useActionState
// ---------------------------------------------------------------------------

export type BookingActionState = {
  error?: string;
  fieldErrors?: Record<string, string[]>;
};

export type BoundBookingParams = {
  court_id: string;
  venue_id: string;
  start: string;
  end: string;
};

export async function createBookingAction(
  bound: BoundBookingParams,
  _prevState: BookingActionState,
  formData: FormData
): Promise<BookingActionState> {
  const raw = {
    court_id:       bound.court_id,
    venue_id:       bound.venue_id,
    start:          bound.start,
    end:            bound.end,
    customer_name:  formData.get('customer_name'),
    customer_phone: formData.get('customer_phone'),
  };

  const parsed = BookingSchema.safeParse(raw);

  if (!parsed.success) {
    const fieldErrors: Record<string, string[]> = {};
    for (const [field, messages] of Object.entries(parsed.error.flatten().fieldErrors)) {
      fieldErrors[field] = messages as string[];
    }
    return { fieldErrors };
  }

  const data = parsed.data;

  // Captcha + límites por IP y teléfono (S2), antes de tocar la base.
  // create_booking solo lo ejecuta service_role (migración 021): reservar
  // pasa siempre por acá.
  const abuse = await checkBookingAbuse(formData, data.customer_phone);
  if (abuse) return { error: abuse };

  const admin = createAdminClient();

  const reserve = () => admin.rpc('create_booking', {
    p_court_id:       data.court_id,
    p_venue_id:       data.venue_id,
    p_start:          data.start,
    p_end:            data.end,
    p_customer_name:  data.customer_name,
    p_customer_phone: data.customer_phone,
  });
  // En dos envíos simultáneos, PostgreSQL puede abortar uno por deadlock
  // antes de devolver slot_taken. Solo 40P01 garantiza aquí el aborto.
  const first = await reserve();
  const { data: result, error: rpcError } =
    first.error?.code === '40P01' ? await reserve() : first;

  if (rpcError) {
    // Complejo oculto por falta de pago (030): lo rechaza el trigger de bookings
    if (rpcError.message === 'venue_unavailable') return { error: RPC_ERROR_MESSAGES.venue_unavailable };
    console.error('[reserva] create_booking:', rpcError.code, rpcError.message);
    return { error: 'Ocurrió un error al procesar la reserva. Intentá de nuevo.' };
  }

  const res = result as Record<string, unknown>;

  // También si otro jugador ocupó el turno mientras la hoja estaba abierta.
  if (!res.error || res.error === 'slot_taken') invalidateVenue(data.venue_id);
  if (res.error) {
    const code = res.error as string;
    return { error: RPC_ERROR_MESSAGES[code] ?? GENERIC_BOOKING_ERROR };
  }

  const cancelToken = res.cancel_token as string;
  // Extras (032): "¿Sumás algo?". Si alguno se quedó sin stock, el turno sigue sin extras.
  const extras = parseExtras(formData.get('extras'));
  if (extras.length > 0 && typeof res.booking_id === 'string') await addExtrasToBooking(res.booking_id, extras);
  // Cuenta de jugador con la sesión iniciada: el turno queda en "Mis turnos" (036)
  await linkBookingToPlayer(res.booking_id, cancelToken);
  // El RPC ya insertó en notification_outbox; disparar envío inmediato (best-effort)
  void triggerPushSend();
  // Modo club (031): Mi turno sigue dentro del complejo (la página verifica que el link sea de este complejo)
  redirect(withClub('/turnos/' + cancelToken, clubParam(formData.get('club'))));
}

// ---------------------------------------------------------------------------
// cancelBookingAction
// ---------------------------------------------------------------------------

export type CancelActionState = {
  error?: string;
  success?: boolean;
  /** 'refunded': la plata ya volvió; 'pending': la devolución falló y la reintenta el cron; 'none': sin devolución */
  refund?: 'refunded' | 'pending' | 'none';
  refundAmount?: number;
};

export async function cancelBookingAction(
  token: string,
  _prevState: unknown,
  _formData: FormData
): Promise<CancelActionState> {
  const cancelToken = token;

  if (!cancelToken) {
    return { error: 'Token inválido.' };
  }

  const supabase = await createClient();

  // La base decide: cancela (o no) y dice si corresponde devolución según
  // cancel_limit_hours y refund_policy del complejo (migración 020).
  const { data: result, error: rpcError } = await supabase.rpc('cancel_booking_by_token', {
    p_cancel_token: cancelToken,
  });

  if (rpcError) {
    console.error('[reserva] cancel_booking_by_token:', rpcError.code, rpcError.message);
    return { error: 'Ocurrió un error al cancelar el turno. Intentá de nuevo.' };
  }

  const res = result as Record<string, unknown>;

  if (res.error) {
    const code = res.error as string;
    if (code === 'too_late') return { error: 'Ya no es posible cancelar este turno.' };
    if (code === 'not_found') return { error: 'Turno no encontrado o ya cancelado.' };
    return { error: 'Error al cancelar el turno.' };
  }

  let refund: CancelActionState['refund'] = 'none';
  let refundAmount = 0;

  // Devolución: la reserva ya quedó cancelada y el pago en 'refund_pending'.
  // Si el reembolso falla acá, el cron (/api/mp/refund-retry) lo reintenta.
  if (res.refund_due === true && typeof res.mp_order_id === 'string' && typeof res.mp_payment_id === 'string') {
    refundAmount = Number(res.refund_amount ?? 0);
    const r = await refundPayment(createAdminClient(), {
      bookingId:   String(res.booking_id),
      venueId:     String(res.venue_id),
      orderId:     res.mp_order_id,
      paymentId:   res.mp_payment_id,
      amount:      refundAmount,
      paymentType: res.payment_type === 'full' ? 'full' : 'deposit',
      reason:      'player_cancelled',
      source:      'player_cancel',
      markBookingRefunded: true,
    });
    refund = r.ok ? 'refunded' : 'pending';
  }

  // El horario vuelve a aparecer libre al toque (caché de 20 s)
  invalidateVenue(typeof res.venue_id === 'string' ? res.venue_id : null);
  // El RPC ya insertó en notification_outbox; disparar envío (best-effort)
  void triggerPushSend();
  revalidatePath('/turnos/' + cancelToken);
  return { success: true, refund, refundAmount };
}
