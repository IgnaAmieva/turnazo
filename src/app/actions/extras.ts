"use server";

/**
 * Extras al reservar (032): cómo se pagan (lo elige el dueño) y sumarlos a un
 * turno recién creado. El jugador nunca toca el stock: booking_add_extras solo
 * la ejecuta el servidor (service_role) y descuenta lo que se sumó.
 */
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireVenueRole } from "@/lib/supabase/panel-access";
import type { PanelActionState } from "@/app/actions/panel";
import { invalidateVenue } from "@/lib/supabase/public-live";

export async function updateExtrasPaymentAction(venueId: string, _s: PanelActionState, formData: FormData): Promise<PanelActionState> {
  const access = await requireVenueRole(venueId, "owner");
  if ("error" in access) return { error: access.error };
  const value = formData.get("extras_payment");
  if (value !== "complejo" && value !== "sena") return { error: "Elegí una opción." };

  const supabase = await createClient();
  const { error } = await supabase.from("venues").update({ extras_payment: value }).eq("id", venueId).eq("owner_id", access.user.id);
  if (error) return { error: "No se pudo guardar. Intentá de nuevo." };
  const { error: auditErr } = await supabase.from("audit_log").insert({
    profile_id: access.user.id, venue_id: venueId, entity: "venue", entity_id: venueId, action: "update",
    new_data: { extras_payment: value },
  });
  if (auditErr) return { error: "No se pudo registrar el cambio. Intentá de nuevo." };
  invalidateVenue(venueId);
  revalidatePath(`/panel/complejos/${venueId}/cobros`);
  return {};
}
