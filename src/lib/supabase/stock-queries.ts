/**
 * Stock, caja y equipo (032): consultas del panel con la sesión del usuario.
 * La base filtra por complejo (RLS is_venue_member); igual se pide el rol antes.
 */
import { createClient } from "@/lib/supabase/server";
import { ALL_PERMS, LEGACY_MANAGER_PERMS, cleanPerms, type Perm } from "@/lib/panel-perms";
import { liveCache, venueTag } from "@/lib/supabase/public-live";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPanelUser, getVenueRole, isMissing032 } from "@/lib/supabase/panel-access";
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
  if (!(await getVenueRole(venueId))) return [];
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
export async function getTodayBookings(venueId: string, today: string): Promise<OpenBooking[]> {
  const supabase = await createClient();
  const from = new Date(`${today}T03:00:00.000Z`);
  const to = new Date(from.getTime() + 86_400_000);
  const { data } = await supabase.from("bookings")
    .select("id, customer_name, period, courts!bookings_court_id_fkey(name)")
    .eq("venue_id", venueId).eq("kind", "booking").eq("status", "confirmed")
    .filter("period", "ov", `[${from.toISOString()},${to.toISOString()})`);
  return (data ?? [])
    .map((b) => {
      const start = String(b.period).match(/"?([^",[()]+)"?,/)?.[1] ?? "";
      const t = start ? new Date(new Date(start).getTime() - 3 * 3600_000).toISOString().slice(11, 16) : "";
      return { id: b.id, start, label: `${t} · ${(b.courts as { name: string } | null)?.name ?? "Cancha"} · ${b.customer_name ?? ""}`.trim() };
    })
    .sort((a, b) => a.start.localeCompare(b.start))
    .map(({ id, label }) => ({ id, label }));
}

const parseRange = (period: unknown) => {
  const m = String(period).match(/^[[(]"?([^",]+)"?,"?([^")\]]+)"?[)\]]$/);
  return m ? { start: new Date(m[1]).toISOString(), end: new Date(m[2]).toISOString() } : null;
};

/** Todo lo que hace falta para la caja del rango. null si falta la 032. */
export async function getCajaData(venueId: string, from: Date, to: Date) {
  if (!(await getVenueRole(venueId))) return null;
  const supabase = await createClient();
  const user = await getPanelUser();

  const bookingCols = "id, customer_name, period, status, payment_status, price_total, amount_paid, extras_total, extras_in_deposit, paid_method, paid_by, paid_at, source, created_by, courts!bookings_court_id_fkey(name)";
  const range = `[${from.toISOString()},${to.toISOString()})`;
  const [played, paidAt, online, salesRes, namesRes] = await Promise.all([
    // jugados en el rango (para "falta cobrar" y los cobrados sin fecha de antes de la 032)
    supabase.from("bookings").select(bookingCols).eq("venue_id", venueId).eq("kind", "booking").filter("period", "ov", range),
    // cobrados en el complejo dentro del rango
    supabase.from("bookings").select(bookingCols).eq("venue_id", venueId).eq("kind", "booking")
      .gte("paid_at", from.toISOString()).lt("paid_at", to.toISOString()),
    // pagos online aprobados en el rango
    supabase.from("payments").select("id, booking_id, amount, created_at, bookings!inner(venue_id)")
      .eq("bookings.venue_id", venueId).eq("status", "approved")
      .gte("created_at", from.toISOString()).lt("created_at", to.toISOString()),
    supabase.from("sales").select("id, source, method, paid_method, paid_at, total, created_at, created_by, booking_id, voided_at, sale_items(name, qty)")
      .eq("venue_id", venueId).is("voided_at", null)
      .or(`and(paid_at.gte.${from.toISOString()},paid_at.lt.${to.toISOString()}),and(paid_at.is.null,created_at.gte.${from.toISOString()},created_at.lt.${to.toISOString()})`),
    supabase.rpc("panel_member_names", { p_venue_id: venueId }),
  ]);
  for (const r of [played, paidAt, online, salesRes]) {
    if (isMissing032(r.error)) return null;
    if (r.error) throw r.error;
  }

  // Turnos de esos pagos online que no estaban en las otras listas
  const known = new Map<string, NonNullable<typeof played.data>[number]>();
  for (const b of [...(played.data ?? []), ...(paidAt.data ?? [])]) known.set(b.id, b);
  const missing = [...new Set((online.data ?? []).map((p) => p.booking_id))].filter((id) => !known.has(id));
  if (missing.length) {
    const { data } = await supabase.from("bookings").select(bookingCols).in("id", missing);
    for (const b of data ?? []) known.set(b.id, b);
  }
  // Todos los pagos online de esos turnos (para saber cuánto faltaba)
  const ids = [...known.keys()];
  const allPayments = ids.length
    ? (await supabase.from("payments").select("id, booking_id, amount, created_at").in("booking_id", ids).eq("status", "approved")).data ?? []
    : [];

  const bookings: CajaBooking[] = [...known.values()].flatMap((b) => {
    const r = parseRange(b.period);
    if (!r) return [];
    return [{
      id: b.id, customer_name: b.customer_name, court_name: (b.courts as { name: string } | null)?.name ?? "Cancha",
      start: r.start, end: r.end, status: b.status, payment_status: b.payment_status,
      price_total: Number(b.price_total ?? 0), amount_paid: Number(b.amount_paid ?? 0),
      extras_total: Number(b.extras_total ?? 0), extras_in_deposit: !!b.extras_in_deposit,
      paid_method: b.paid_method ?? null, paid_by: b.paid_by ?? null, paid_at: b.paid_at ?? null,
      source: b.source ?? null, created_by: b.created_by ?? null,
    }];
  });
  const payments: CajaPayment[] = allPayments.map((p) => ({ id: p.id, booking_id: p.booking_id, amount: Number(p.amount), created_at: p.created_at }));
  const sales: CajaSale[] = (salesRes.data ?? []).map((s) => ({
    id: s.id, source: s.source, method: s.method, paid_method: s.paid_method, paid_at: s.paid_at,
    total: Number(s.total), created_at: s.created_at, created_by: s.created_by, booking_id: s.booking_id,
    items: (s.sale_items as { name: string; qty: number }[] | null) ?? [],
  }));
  const names: Record<string, string> = {};
  for (const n of (namesRes.data as { profile_id: string; name: string }[] | null) ?? []) names[n.profile_id] = n.name;

  // Inscripciones de torneos cobradas en el rango (033). Sin la 033: nada.
  const teamsRes = await supabase.from("tournament_teams")
    .select("id, player1, player2, paid_at, paid_method, paid_amount, paid_by, tournaments(name)")
    .eq("venue_id", venueId).is("removed_at", null)
    .gte("paid_at", from.toISOString()).lt("paid_at", to.toISOString());
  if (teamsRes.error && !isMissing032(teamsRes.error)) throw teamsRes.error;
  const torneos: CajaTorneo[] = (teamsRes.error ? [] : teamsRes.data ?? []).flatMap((t) => t.paid_at ? [{
    id: t.id,
    label: `🏆 ${(t.tournaments as { name: string } | null)?.name ?? "Torneo"} · ${t.player1.split(" ").slice(-1)[0]} / ${t.player2.split(" ").slice(-1)[0]}`,
    paid_at: t.paid_at, paid_method: t.paid_method, paid_amount: Number(t.paid_amount ?? 0), paid_by: t.paid_by,
  }] : []);

  return { bookings, payments, sales, names, me: user?.id ?? null, torneos };
}

export type TeamMember = { profile_id: string; role: "owner" | "manager"; email: string; name: string; created_at: string; permissions: Perm[] };
export type TeamInvite = { id: string; email: string; created_at: string; permissions: Perm[] };
/** hasPerms: la 041 está aplicada (se pueden elegir permisos) */
export type Team = { members: TeamMember[]; invites: TeamInvite[]; fetchedAt: number; hasPerms: boolean };

/** Equipo (solo el dueño), con los permisos de cada uno. null si falta la 032. */
export async function getTeam(venueId: string): Promise<Team | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("panel_team", { p_venue_id: venueId });
  if (isMissing032(error)) return null;
  if (error) throw error;
  type Raw = { permissions?: unknown[] };
  const res = data as { error?: string; members?: (Omit<TeamMember, "permissions"> & Raw)[]; invites?: (Omit<TeamInvite, "permissions"> & Raw)[] };
  if (res.error) return { members: [], invites: [], fetchedAt: Date.now(), hasPerms: false };
  // Sin la 041 la respuesta no trae permisos: los encargados tienen lo de siempre
  const hasPerms = (res.members ?? []).some((m) => Array.isArray(m.permissions));
  const perms = (r: Raw, role: "owner" | "manager") =>
    role === "owner" ? ALL_PERMS : hasPerms ? cleanPerms(r.permissions ?? []) : LEGACY_MANAGER_PERMS;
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
  if (!(await getVenueRole(venueId))) return [];
  const supabase = await createClient();
  const { data, error } = await supabase.from("notification_outbox")
    .select("id, payload, created_at").eq("venue_id", venueId).eq("type", "extras_sin_stock")
    .order("created_at", { ascending: false }).limit(20);
  if (error) return [];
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
