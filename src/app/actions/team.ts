"use server";

/**
 * Equipo (032): el dueño invita por mail, cancela invitaciones y saca gente.
 * Las RPC vuelven a verificar que sea el dueño (is_venue_owner).
 */
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { requireVenueRole } from "@/lib/supabase/panel-access";

export type TeamState = { ok?: true; error?: string; invitedEmail?: string; existingUser?: boolean } | null;

const ERRORS: Record<string, string> = {
  not_owner: "Esto lo puede hacer solo el dueño del complejo.",
  invalid_email: "Revisá el mail.",
  already_member: "Esa persona ya está en el equipo.",
  too_many_invites: "Tenés muchas invitaciones sin usar. Cancelá alguna.",
  cannot_remove_owner: "Al dueño no se lo puede sacar.",
  not_member: "Esa persona ya no estaba en el equipo.",
};

export async function inviteMemberAction(venueId: string, _s: TeamState, formData: FormData): Promise<TeamState> {
  const access = await requireVenueRole(venueId, "owner");
  if ("error" in access) return { error: access.error };
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  if (!z.email().safeParse(email).success) return { error: ERRORS.invalid_email };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("panel_invite_member", { p_venue_id: venueId, p_email: email });
  const res = (data ?? {}) as { ok?: boolean; error?: string; email?: string; existing_user?: boolean };
  if (error || !res.ok) return { error: ERRORS[res.error ?? ""] ?? "No se pudo invitar. Intentá de nuevo." };
  // La RPC ya escribió audit_log
  revalidatePath(`/panel/complejos/${venueId}/equipo`);
  return { ok: true, invitedEmail: res.email ?? email, existingUser: !!res.existing_user };
}

export async function revokeInviteAction(venueId: string, inviteId: string): Promise<TeamState> {
  const access = await requireVenueRole(venueId, "owner");
  if ("error" in access) return { error: access.error };
  if (!z.string().guid().safeParse(inviteId).success) return { error: "No encontramos esa invitación." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("panel_revoke_invite", { p_invite_id: inviteId });
  const res = (data ?? {}) as { ok?: boolean; error?: string };
  if (error || !res.ok) return { error: ERRORS[res.error ?? ""] ?? "No se pudo cancelar." };
  revalidatePath(`/panel/complejos/${venueId}/equipo`);
  return { ok: true };
}

export async function removeMemberAction(venueId: string, profileId: string): Promise<TeamState> {
  const access = await requireVenueRole(venueId, "owner");
  if ("error" in access) return { error: access.error };
  if (!z.string().guid().safeParse(profileId).success) return { error: ERRORS.not_member };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("panel_remove_member", { p_venue_id: venueId, p_profile_id: profileId });
  const res = (data ?? {}) as { ok?: boolean; error?: string };
  if (error || !res.ok) return { error: ERRORS[res.error ?? ""] ?? "No se pudo sacar. Intentá de nuevo." };
  revalidatePath(`/panel/complejos/${venueId}/equipo`);
  return { ok: true };
}
