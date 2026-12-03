/**
 * Quién puede entrar a qué complejo del panel (032).
 *
 * - Dueño ('owner'): venues.owner_id. Todo.
 * - Empleado ('manager'): fila en venue_members con sus secciones
 *   (permissions, 041; ver lib/panel-perms.ts). Nunca suscripción, Mercado
 *   Pago, datos del complejo ni equipo. Sin la 041, los encargados tienen lo
 *   de siempre (LEGACY_MANAGER_PERMS).
 *
 * Ojo: venues_public_read deja leer cualquier complejo aprobado, así que leer
 * el complejo NO alcanza: siempre se mira owner_id o la fila de venue_members.
 * La base lo vuelve a verificar (RLS e is_venue_member en cada RPC).
 *
 * Sin la 032 aplicada no existe venue_members: todo sigue como antes (solo el dueño).
 */
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { ALL_PERMS, LEGACY_MANAGER_PERMS, can, cleanPerms, permLabel, type Perm } from "@/lib/panel-perms";

export type PanelRole = "owner" | "manager";

export type PanelVenue = {
  id: string;
  name: string;
  address: string;
  status: string;
  status_reason: string | null;
  locality_name: string;
  role: PanelRole;
  /** Secciones habilitadas (el dueño, todas) */
  permissions: Perm[];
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
  const members = (cols: string) =>
    supabase.from("venue_members").select(`venue_id, ${cols}venues(${select})`).eq("profile_id", user.id).eq("role", "manager");
  const [{ data: owned, error }, first] = await Promise.all([
    supabase.from("venues").select(select).eq("owner_id", user.id).order("created_at", { ascending: false }),
    members("permissions, "),
  ]);
  if (error) throw error;
  // Sin la 041 no existe la columna: los encargados conservan lo de siempre
  const has041 = !isMissing032(first.error);
  const { data: rows, error: mErr } = has041 ? first : await members("");

  type Row = NonNullable<typeof owned>[number];
  type MemberRow = { venue: Row; permissions: Perm[] };
  const managed: MemberRow[] = mErr ? [] : ((rows ?? []) as unknown as { venues: Row | null; permissions?: unknown[] }[])
    .flatMap((r) => r.venues ? [{ venue: r.venues, permissions: has041 ? cleanPerms(r.permissions ?? []) : LEGACY_MANAGER_PERMS }] : [])
    .sort((a, b) => b.venue.created_at.localeCompare(a.venue.created_at));

  const toVenue = (v: NonNullable<typeof owned>[number], role: PanelRole, permissions: Perm[]): PanelVenue => ({
    id: v.id,
    name: v.name,
    address: v.address,
    status: v.status,
    status_reason: v.status_reason,
    locality_name: (v.localities as { name: string } | null)?.name ?? "",
    role,
    permissions,
  });
  const ownedIds = new Set((owned ?? []).map((v) => v.id));
  return [
    ...(owned ?? []).map((v) => toVenue(v, "owner", ALL_PERMS)),
    ...managed.filter((m) => !ownedIds.has(m.venue.id)).map((m) => toVenue(m.venue, "manager", m.permissions)),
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

/** El complejo del panel (con rol y permisos), o null. */
export async function getPanelVenue(venueId: string): Promise<PanelVenue | null> {
  return (await getPanelVenues()).find((v) => v.id === venueId) ?? null;
}

/** El mensaje cuando un empleado no tiene habilitada una sección. */
export function noPermMessage(perm: Perm): string {
  return `No tenés habilitada la sección "${permLabel(perm)}". Pedíselo al dueño del complejo.`;
}

/**
 * Para acciones: el usuario si puede usar esa sección del complejo, o un error
 * listo para mostrar. La base lo vuelve a verificar (has_venue_perm).
 */
export async function requireVenuePerm(venueId: string, perm: Perm, ...orPerms: Perm[]) {
  const user = await getPanelUser();
  if (!user) return { error: "No autenticado." } as const;
  const venue = await getPanelVenue(venueId);
  if (!venue) return { error: "Complejo no encontrado." } as const;
  if (!can(venue, perm, ...orPerms)) return { error: noPermMessage(perm) } as const;
  return { user, role: venue.role, venue } as const;
}

/** Al entrar al panel: las invitaciones pendientes para mi mail se aceptan solas. */
export async function acceptMyInvites(): Promise<number> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("accept_my_invites" as never);
  if (error) return 0; // sin la 032, nada
  return Number(data ?? 0);
}
