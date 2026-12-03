"use server";

/**
 * Equipo (032): el dueño invita por mail, cancela invitaciones y saca gente.
 * Permisos (041): al invitar marca qué secciones le habilita, y después los
 * cambia cuando quiera. Las RPC vuelven a verificar que sea el dueño
 * (is_venue_owner) y que los permisos sean de la lista (nunca lo del dueño).
 */
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { isMissing032, requireVenueRole } from "@/lib/supabase/panel-access";
import { DEFAULT_PERMS, cleanPerms, type Perm } from "@/lib/panel-perms";

export type TeamState = { ok?: true; error?: string; invitedEmail?: string; existingUser?: boolean } | null;

const ERRORS: Record<string, string> = {
  not_owner: "Esto lo puede hacer solo el dueño del complejo.",
  invalid_email: "Revisá el mail.",
  already_member: "Esa persona ya está en el equipo.",
  too_many_invites: "Tenés muchas invitaciones sin usar. Cancelá alguna.",
  cannot_remove_owner: "Al dueño no se lo puede sacar.",
  not_member: "Esa persona ya no estaba en el equipo.",
  not_found: "Esa persona ya no estaba en el equipo.",
  invalid_permissions: "Elegí secciones de la lista.",
};
const NEEDS_041 = "Para elegir qué puede usar cada uno falta un paso en la base (migración 041).";

export async function inviteMemberAction(venueId: string, _s: TeamState, formData: FormData): Promise<TeamState> {
  const access = await requireVenueRole(venueId, "owner");
  if ("error" in access) return { error: access.error };
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  if (!z.email().safeParse(email).success) return { error: ERRORS.invalid_email };

  // Las casillas marcadas; si no llega ninguna, arranca solo con agenda
  const perms = formData.has("perms_sent") ? cleanPerms(formData.getAll("perm")) : DEFAULT_PERMS;

  const supabase = await createClient();
  const first = await supabase.rpc("panel_invite_member" as never, { p_venue_id: venueId, p_email: email, p_permissions: perms } as never);
  // Sin la 041 la función no tiene permisos: se invita como antes (encargado)
  const { data, error } = first.error && isMissing032(first.error)
    ? await supabase.rpc("panel_invite_member", { p_venue_id: venueId, p_email: email })
    : (first as { data: unknown; error: typeof first.error });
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

export type PermsResult = { ok?: true; error?: string; permissions?: Perm[] };

/** Cambiar lo que tiene habilitado un empleado (o sacarle todo). */
export async function setMemberPermissionsAction(venueId: string, profileId: string, perms: string[]): Promise<PermsResult> {
  const access = await requireVenueRole(venueId, "owner");
  if ("error" in access) return { error: access.error };
  if (!z.string().guid().safeParse(profileId).success) return { error: ERRORS.not_member };
  const clean = cleanPerms(perms);
  if (clean.length !== new Set(perms).size) return { error: ERRORS.invalid_permissions };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("panel_set_member_permissions" as never,
    { p_venue_id: venueId, p_profile_id: profileId, p_permissions: clean } as never);
  if (error && isMissing032(error)) return { error: NEEDS_041 };
  const res = (data ?? {}) as { ok?: boolean; error?: string };
  if (error || !res.ok) return { error: ERRORS[res.error ?? ""] ?? "No se pudo guardar. Intentá de nuevo." };
  revalidatePath(`/panel/complejos/${venueId}`, "layout");
  return { ok: true, permissions: clean };
}

/** Cambiar lo que va a tener una invitación que todavía no se usó. */
export async function setInvitePermissionsAction(venueId: string, inviteId: string, perms: string[]): Promise<PermsResult> {
  const access = await requireVenueRole(venueId, "owner");
  if ("error" in access) return { error: access.error };
  if (!z.string().guid().safeParse(inviteId).success) return { error: "No encontramos esa invitación." };
  const clean = cleanPerms(perms);
  if (clean.length !== new Set(perms).size) return { error: ERRORS.invalid_permissions };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("panel_set_invite_permissions" as never,
    { p_invite_id: inviteId, p_permissions: clean } as never);
  if (error && isMissing032(error)) return { error: NEEDS_041 };
  const res = (data ?? {}) as { ok?: boolean; error?: string };
  if (error || !res.ok) return { error: res.error === "not_found" ? "No encontramos esa invitación." : ERRORS[res.error ?? ""] ?? "No se pudo guardar." };
  revalidatePath(`/panel/complejos/${venueId}/equipo`);
  return { ok: true, permissions: clean };
}
