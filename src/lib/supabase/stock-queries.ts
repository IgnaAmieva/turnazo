/**
 * Stock, caja y equipo (032): consultas del panel con la sesión del usuario.
 * La base filtra por complejo (RLS y RPC); igual se pide el rol antes.
 */
import { createClient } from "@/lib/supabase/server";
import { ALL_PERMS, cleanPerms, type Perm } from "@/lib/panel-perms";
import { liveCache, venueTag } from "@/lib/supabase/public-live";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireVenuePerm, getVenueRole, isMissing032 } from "@/lib/supabase/panel-access";
import type { CajaBooking, CajaPayment, CajaSale, CajaTorneo } from "@/lib/caja";

export type Product = {
  id: string;
  name: string;
  price: number;
  stock: number | null;     // null = "siempre hay"
  low_at: number;
  photo_path: string | null;
  show_in_app: boolean;
};

/** Productos del complejo; null si falta la 032. */
export async function getProducts(venueId: string): Promise<Product[] | null> {
  if ("error" in await requireVenuePerm(venueId, "stock")) return [];
  const supabase = await createClient();
  const { data, error } = await supabase.from("products")
    .select("id, name, price, stock, low_at, photo_path, show_in_app")
    .eq("venue_id", venueId).is("deleted_at", null).order("name");
  if (isMissing032(error)) return null;
  if (error) throw error;
  return (data ?? []).map((p) => ({ ...p, price: Number(p.price) }));
}

export type OpenBooking = { id: string; label: string };

/** Turnos de hoy (confirmados) para "a la cuenta de un turno". */
export async function getTodayBookings(venueId: string): Promise<OpenBooking[]> {
  if ("error" in await requireVenuePerm(venueId, "stock")) return [];
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("panel_stock_turnos", { p_venue_id: venueId });
  if (error) throw error;
  return (data ?? []).map(({ id, inicio, cancha }) => ({
    id, label: new Date(Date.parse(inicio) - 3 * 3600_000).toISOString().slice(11, 16) + " · " + cancha,
  }));
}

type CajaResumen = {
  bookings: CajaBooking[];
  payments: CajaPayment[];
  teams: (Omit<CajaTorneo, "label"> & { name: string; player1: string; player2: string })[];
};

export async function getCajaData(venueId: string, from: Date, to: Date) {
  const access = await requireVenuePerm(venueId, "caja");
  if ("error" in access) return null;
  const supabase = await createClient();
  const [summary, salesRes, namesRes] = await Promise.all([
    supabase.rpc("panel_caja_resumen", {
      p_venue_id: venueId, p_desde: from.toISOString(), p_hasta: to.toISOString(),
    }),
    supabase.from("sales").select("id, source, method, paid_method, paid_at, total, created_at, created_by, booking_id, voided_at, sale_items(name, qty)")
      .eq("venue_id", venueId).is("voided_at", null)
      .or(`and(paid_at.gte.${from.toISOString()},paid_at.lt.${to.toISOString()}),and(paid_at.is.null,created_at.gte.${from.toISOString()},created_at.lt.${to.toISOString()})`),
    supabase.rpc("panel_member_names", { p_venue_id: venueId }),
  ]);
  for (const r of [summary, salesRes, namesRes]) if (r.error) throw r.error;
  if (!summary.data) return null;
  const { bookings, payments, teams } = summary.data as unknown as CajaResumen;
  const sales: CajaSale[] = (salesRes.data ?? []).map(({ sale_items, ...s }) => ({
    ...s, total: Number(s.total), items: sale_items ?? [],
  }));
  const names: Record<string, string> = {};
  for (const n of namesRes.data ?? []) names[n.profile_id] = n.name;
  const torneos: CajaTorneo[] = teams.map(({ name, player1, player2, ...t }) => ({
    ...t, label: `🏆 ${name} · ${player1.split(" ").at(-1)} / ${player2.split(" ").at(-1)}`,
    paid_amount: Number(t.paid_amount ?? 0),
  }));
  return { bookings, payments, sales, names, me: access.user.id, torneos };
}

export type TeamMember = { profile_id: string; role: "owner" | "manager"; email: string; name: string; created_at: string; permissions: Perm[] };
export type TeamInvite = { id: string; email: string; created_at: string; permissions: Perm[] };
/** hasPerms: la 041 está aplicada (se pueden elegir permisos) */
export type Team = { members: TeamMember[]; invites: TeamInvite[]; fetchedAt: number; hasPerms: boolean };

/** Equipo (solo el dueño), con los permisos de cada uno. null si falta la 032. */
export async function getTeam(venueId: string): Promise<Team | null> {
  if (await getVenueRole(venueId) !== "owner") return null;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("panel_team", { p_venue_id: venueId });
  if (isMissing032(error)) return null;
  if (error) throw error;
  type Raw = { permissions?: unknown[] };
  const res = data as { error?: string; members?: (Omit<TeamMember, "permissions"> & Raw)[]; invites?: (Omit<TeamInvite, "permissions"> & Raw)[] };
  if (!res || res.error || !Array.isArray(res.members) || !Array.isArray(res.invites)) return null;
  const hasPerms = (res.members ?? []).every((m) => Array.isArray(m.permissions))
    && (res.invites ?? []).every((i) => Array.isArray(i.permissions));
  if (!hasPerms) return null;
  const perms = (r: Raw, role: "owner" | "manager") =>
    role === "owner" ? ALL_PERMS : cleanPerms(r.permissions ?? []);
  return {
    members: (res.members ?? []).map((m) => ({ ...m, permissions: perms(m, m.role) })),
    invites: (res.invites ?? []).map((i) => ({ ...i, permissions: perms(i, "manager") })),
    fetchedAt: Date.now(),
    hasPerms,
  };
}

/** Productos para el jugador (marcados para la app y con stock). [] sin la 032. Caché de 20 s que se borra al cambiar stock o vender. */
export const getAppProducts = liveCache(async (venueId: string): Promise<{ products: Pick<Product, "id" | "name" | "price" | "stock" | "photo_path">[]; extrasPayment: "complejo" | "sena" }> => {
  const admin = createAdminClient();
  const [{ data, error }, { data: venue }] = await Promise.all([
    admin.from("products").select("id, name, price, stock, photo_path")
      .eq("venue_id", venueId).eq("show_in_app", true).is("deleted_at", null).order("name"),
    admin.from("venues").select("extras_payment").eq("id", venueId).maybeSingle(),
  ]);
  if (error) return { products: [], extrasPayment: "complejo" };
  return {
    products: (data ?? []).filter((p) => p.stock === null || p.stock > 0).map((p) => ({ ...p, price: Number(p.price) })),
    extrasPayment: (venue as { extras_payment?: string } | null)?.extras_payment === "sena" ? "sena" : "complejo",
  };
}, "appProducts", (venueId) => [venueTag(venueId)]);

/** Aviso de la 034: un pago llegó después de que venció la reserva y no había stock para sus extras. */
export type ExtrasSinStock = {
  id: string;
  customer_name: string;
  customer_phone: string;
  start: string;
  total: number;
  paid_online: boolean;
  missing: { name: string; qty: number; stock: number }[];
};

export async function getExtrasSinStock(venueId: string): Promise<ExtrasSinStock[]> {
  if ("error" in await requireVenuePerm(venueId, "agenda")) return [];
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("panel_extras_avisos", { p_venue_id: venueId });
  if (error) throw error;
  return (data ?? []).map((r) => {
    const p = (r.payload ?? {}) as Record<string, unknown>;
    return {
      id: r.id,
      customer_name: String(p.customer_name ?? "Un cliente"),
      customer_phone: String(p.customer_phone ?? ""),
      start: String(p.start ?? r.created_at),
      total: Number(p.total ?? 0),
      paid_online: p.paid_online === true,
      missing: Array.isArray(p.missing) ? (p.missing as ExtrasSinStock["missing"]) : [],
    };
  });
}
