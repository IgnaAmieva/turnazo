/**
 * Extras al reservar (032), del lado del servidor. NO es una server action:
 * solo lo llaman createBookingAction y startPaymentAction después de crear el turno.
 */
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";

const ExtrasSchema = z.array(z.object({ product_id: z.string().guid(), qty: z.number().int().min(1).max(20) })).max(20);

/** Lo que mandó la hoja de reserva (campo oculto "extras": [{product_id, qty}]). */
export function parseExtras(raw: FormDataEntryValue | null): { product_id: string; qty: number }[] {
  if (typeof raw !== "string" || !raw) return [];
  try {
    const parsed = ExtrasSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data.filter((i) => i.qty > 0) : [];
  } catch {
    return [];
  }
}

/**
 * Suma los extras al turno recién creado (o al hold antes de ir a Mercado
 * Pago). Si alguno se quedó sin stock en el medio, el turno sigue igual y sin
 * extras. Devuelve el monto a pagar online (con los extras si van con la seña).
 */
export async function addExtrasToBooking(bookingId: string, items: { product_id: string; qty: number }[]): Promise<{ ok: boolean; amountToPay?: number; error?: string }> {
  if (items.length === 0) return { ok: true };
  const admin = createAdminClient();
  const { data, error } = await admin.rpc("booking_add_extras", { p_booking_id: bookingId, p_items: items });
  const res = (data ?? {}) as { ok?: boolean; error?: string; amount_to_pay?: number };
  if (error || !res.ok) {
    console.error("[extras] booking_add_extras:", error?.message ?? res.error);
    return { ok: false, error: res.error ?? "error" };
  }
  return { ok: true, amountToPay: res.amount_to_pay !== undefined ? Number(res.amount_to_pay) : undefined };
}
