"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { CLUB_SLUG_MESSAGES, clubSlugProblem, normalizeClubSlug } from "@/lib/club-link";
import type { PanelActionState } from "@/app/actions/panel";

/**
 * Link propio del complejo (031): el dueño elige depoturnos.com/<nombre>.
 * Vacío = sin link. Lo que no se puede saber acá (otro complejo con el mismo
 * link, una localidad nueva) lo frena la base: índice único y trigger.
 */
export async function updateClubSlugAction(
  venueId: string,
  _state: PanelActionState,
  formData: FormData,
): Promise<PanelActionState> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "No autenticado" };

  const raw = String(formData.get("club_slug") ?? "");
  const slug = normalizeClubSlug(raw);
  const value = slug === "" ? null : slug;

  if (value) {
    // Que no choque con una localidad ni con un deporte (las rutas fijas ya están en la lista)
    const [{ data: loc }, { data: sport }] = await Promise.all([
      supabase.from("localities").select("slug").eq("slug", value).maybeSingle(),
      supabase.from("sports").select("slug").eq("slug", value).maybeSingle(),
    ]);
    const problem = clubSlugProblem(value, [loc?.slug, sport?.slug].filter((s): s is string => !!s));
    if (problem) return { fieldErrors: { club_slug: [CLUB_SLUG_MESSAGES[problem]] } };
  }

  const { data: updated, error } = await supabase
    .from("venues")
    .update({ club_slug: value })
    .eq("id", venueId)
    .eq("owner_id", user.id)
    .select("id");

  if (error) {
    if (error.code === "23505") return { fieldErrors: { club_slug: [CLUB_SLUG_MESSAGES.taken] } };
    if (error.message?.includes("club_slug_reserved")) return { fieldErrors: { club_slug: [CLUB_SLUG_MESSAGES.reserved] } };
    if (error.code === "23514") return { fieldErrors: { club_slug: [CLUB_SLUG_MESSAGES.format] } };
    console.error("[panel] club_slug:", error.code ?? "", error.message);
    return { error: "No se pudo guardar. Intentá de nuevo." };
  }
  if (!updated || updated.length === 0) return { error: "No autorizado" };

  const { error: auditErr } = await supabase.from("audit_log").insert({
    profile_id: user.id,
    venue_id:   venueId,
    entity:     "venue",
    entity_id:  venueId,
    action:     "update",
    new_data:   { club_slug: value },
  });
  if (auditErr) {
    console.error("[panel] audit_log insert failed:", auditErr.code ?? "", auditErr.message);
    return { error: "No se pudo registrar el cambio. Intentá de nuevo." };
  }

  revalidatePath(`/panel/complejos/${venueId}`);
  return {};
}
