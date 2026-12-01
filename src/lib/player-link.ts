import { createClient } from '@/lib/supabase/server';
import { isPlayerUser } from '@/lib/player-account';

/**
 * Después de reservar: si hay una cuenta de jugador con la sesión iniciada, el
 * turno queda en sus "Mis turnos" (link_my_booking, 036; prueba con el
 * cancel_token recién devuelto). Sin sesión no se hace nada: reservar sin
 * cuenta sigue igual. Nunca hace fallar la reserva.
 */
export async function linkBookingToPlayer(bookingId: unknown, cancelToken: unknown): Promise<void> {
  if (typeof bookingId !== 'string' || typeof cancelToken !== 'string') return;
  try {
    const supabase = await createClient();
    // Sesión local (sin pedirle nada a Auth): la base valida el token y el rol en el RPC
    const { data: { session } } = await supabase.auth.getSession();
    if (!session || !isPlayerUser(session.user)) return;
    const { error } = await supabase.rpc('link_my_booking', { p_booking_id: bookingId, p_cancel_token: cancelToken });
    if (error) console.error('[mis-turnos] link_my_booking', error.code);
  } catch (e) {
    console.error('[mis-turnos] link_my_booking', e instanceof Error ? e.name : 'error');
  }
}
