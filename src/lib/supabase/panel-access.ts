/**
 * Quién puede entrar a qué complejo del panel (032).
 *
 * - Dueño ('owner'): venues.owner_id. Todo.
 * - Encargado ('manager'): fila en venue_members. Agenda, turnos, bloqueos,
 *   stock y caja de SU complejo; nada de suscripción, Mercado Pago, precios
 *   de canchas ni equipo.
 *
 * Ojo: venues_public_read deja leer cualquier complejo aprobado, así que leer
 * el complejo NO alcanza: siempre se mira owner_id o la fila de venue_members.
 * La base lo vuelve a verificar (RLS e is_venue_member en cada RPC).
 *
 * Sin la 032 aplicada no existe venue_members: todo sigue como antes (solo el dueño).
 */
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";

export type PanelRole = "owner" | "manager";

export type PanelVenue = {
  id: string;
  name: string;
  address: string;
  status: string;
  status_reason: string | null;
  locality_name: string;
  role: PanelRole;
};

/** La tabla o la función todavía no existe (032 sin aplicar). */
export function isMissing032(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  return ["42P01", "PGRST205", "PGRST202", "42883", "42703"].includes(error.code ?? "")
    || /does not exist|Could not find the (table|function)/i.test(error.message ?? "");
}

/** ¿Está aplicada la 032? (una vez por pedido) */
export const has032 = cache(async (): Promise<boolean> => {
  const supabase = await createClient();
  const { error } = await supabase.from("venue_members").select("venue_id").limit(1);
  return !isMissing032(error);
});

export const getPanelUser = cache(async () => {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  return user;
});

/** Los complejos del usuario: los suyos (dueño) y donde es encargado. */
export const getPanelVenues = cache(async (): Promise<PanelVenue[]> => {
  const user = await getPanelUser();
  if (!user) return [];
  const supabase = await createClient();

  const select = "id, name, address, status, status_reason, owner_id, created_at, localities(name)";
  // Los propios y donde es encargado, a la vez (antes, tres consultas seguidas)
  const [{ data: owned, error }, { data: rows, error: mErr }] = await Promise.all([
    supabase.from("venues").select(select).eq("owner_id", user.id).order("created_at", { ascending: false }),
    supabase.from("venue_members").select(`venue_id, venues(${select})`).eq("profile_id", user.id).eq("role", "manager"),
  ]);
  if (error) throw error;

  type Row = NonNullable<typeof owned>[number];
  const managed: Row[] = mErr ? [] : (rows ?? [])
    .map((r) => r.venues as unknown as Row | null)
    .filter((v): v is Row => !!v)
    .sort((a, b) => b.created_at.localeCompare(a.created_at));

  const toVenue = (v: NonNullable<typeof owned>[number], role: PanelRole): PanelVenue => ({
    id: v.id,
    name: v.name,
    address: v.address,
    status: v.status,
    status_reason: v.status_reason,
    locality_name: (v.localities as { name: string } | null)?.name ?? "",
    role,
  });
  const ownedIds = new Set((owned ?? []).map((v) => v.id));
  return [
    ...(owned ?? []).map((v) => toVenue(v, "owner")),
    ...(managed ?? []).filter((v) => !ownedIds.has(v.id)).map((v) => toVenue(v, "manager")),
  ];
});

/** El rol del usuario en ese complejo, o null si no tiene nada que ver. */
export async function getVenueRole(venueId: string): Promise<PanelRole | null> {
  const venues = await getPanelVenues();
  return venues.find((v) => v.id === venueId)?.role ?? null;
}

/** Para acciones: el usuario y su rol en el complejo, o un error listo para mostrar. */
export async function requireVenueRole(venueId: string, need: PanelRole | "member" = "member") {
  const user = await getPanelUser();
  if (!user) return { error: "No autenticado." } as const;
  const role = await getVenueRole(venueId);
  if (!role) return { error: "Complejo no encontrado." } as const;
  if (need === "owner" && role !== "owner") return { error: "Esto lo puede hacer solo el dueño del complejo." } as const;
  return { user, role } as const;
}

/** Al entrar al panel: las invitaciones pendientes para mi mail se aceptan solas. */
export async function acceptMyInvites(): Promise<number> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("accept_my_invites" as never);
  if (error) return 0; // sin la 032, nada
  return Number(data ?? 0);
}
