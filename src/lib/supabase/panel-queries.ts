/**
 * Queries del panel (dueño) — usan el cliente con sesión del usuario.
 * Solo devuelven datos del complejo propio.
 */
import { createClient } from "@/lib/supabase/server";
import { getPanelVenues, requireVenuePerm, getVenueRole, getPanelUser } from "@/lib/supabase/panel-access";

// ---------------------------------------------------------------------------
// Complejos
// ---------------------------------------------------------------------------

/** Los complejos del usuario: los suyos y donde es encargado (032), con el rol. */
export async function getOwnerVenues() {
  return getPanelVenues();
}

export async function getOwnerVenue(venueId: string) {
  const supabase = await createClient();
  const user = await getPanelUser(); // una sola vez por pedido (React cache)
  if (!user) return null;

  const { data, error } = await supabase
    .from("venues")
    .select("name, phone, address, lat, lng, payment_alias, payment_link, whatsapp_template, club_slug, logo_path, cover_path, extras_payment, deposit_required, deposit_type, deposit_value, allow_full_payment, allow_pay_at_venue, cancel_limit_hours, refund_policy, localities(name)")
    .eq("id", venueId)
    .eq("owner_id", user.id)
    .single();

  if (error) return null;
  const { localities, ...venue } = data;
  return { ...venue, locality_name: (localities as { name: string } | null)?.name ?? "" };
}

// ---------------------------------------------------------------------------
// Canchas
// ---------------------------------------------------------------------------

export async function getVenueCourts(venueId: string) {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("courts")
    .select("id, name, slot_minutes, active, sport_id, sports(name, slug)")
    .eq("venue_id", venueId)
    .order("name");

  if (error) throw error;
  return (data ?? []).map((c) => ({
    id: c.id,
    name: c.name,
    slot_minutes: c.slot_minutes,
    active: c.active,
    sport_id: c.sport_id,
    sport_name: (c.sports as { name: string } | null)?.name ?? "",
    sport_slug: (c.sports as { slug: string } | null)?.slug ?? "",
  }));
}

export async function getCourt(venueId: string, courtId: string) {
  if ("error" in await requireVenuePerm(venueId, "canchas")) return null;
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("courts")
    .select(`
      id, name, slot_minutes, active, venue_id, sport_id,
      surface, covered, lit, has_locker_room, format, notes,
      sports(name, slug),
      court_hours(id, weekday, open_time, close_time),
      court_prices(id, weekday, from_time, to_time, price)
    `)
    .eq("venue_id", venueId).eq("id", courtId)
    .single();

  if (error) return null;
  return {
    id: data.id,
    name: data.name,
    slot_minutes: data.slot_minutes,
    active: data.active,
    surface: data.surface,
    covered: data.covered,
    lit: data.lit,
    has_locker_room: data.has_locker_room,
    format: data.format,
    notes: data.notes,
    venue_id: data.venue_id,
    sport_id: data.sport_id,
    sport_name: (data.sports as { name: string } | null)?.name ?? "",
    hours: (data.court_hours as { id: string; weekday: number; open_time: string; close_time: string }[]) ?? [],
    prices: (data.court_prices as { id: string; weekday: number; from_time: string; to_time: string; price: number }[]) ?? [],
  };
}

// ---------------------------------------------------------------------------
// Agenda
// ---------------------------------------------------------------------------

export type AgendaBooking = {
  id: string;
  court_id: string;
  customer_name: string | null;
  customer_phone: string | null;
  start: string; // ISO UTC
  end: string;   // ISO UTC
  status: string;
  booking_kind: string;
  price_total: number;
  amount_paid: number;
  payment_status: string;
  /** Lo acreditado por Mercado Pago (pagos 'approved'); se devuelve si el dueño cancela */
  online_paid: number;
  cancel_token: string | null;
  /** Bloqueo de una clase (033): se muestra con el ícono del deporte de la cancha */
  class_id: string | null;
  /** Deporte de la cancha (futbol | padel | tenis) */
  sport_slug: string;
  /** Turno fijo (037): la serie semanal a la que pertenece */
  recurring_id: string | null;
};

export type AgendaCourtHour = {
  weekday: number;
  open_time: string;  // "HH:MM:SS"
  close_time: string; // "HH:MM:SS"
};

export type AgendaCourt = {
  id: string;
  name: string;
  slot_minutes: number;
  sport_name: string;
  sport_slug: string;
  sport_id: string;
  hours: AgendaCourtHour[];
};

export type AgendaData = {
  venueId: string;
  venueName: string;
  whatsappTemplate: string | null;
  date: string;
  courts: AgendaCourt[];
  bookings: AgendaBooking[];
};

export async function getAgendaData(venueId: string, date: string): Promise<AgendaData | null> {
  const supabase = await createClient();
  const user = await getPanelUser(); // una sola vez por pedido (React cache)
  if (!user) return null;

  // Mendoza is UTC-3 year-round. The day [date] starts at 03:00 UTC and ends at 03:00 UTC next day.
  const [y, mo, d] = date.split("-").map(Number);
  const dayStart = new Date(Date.UTC(y, mo - 1, d,     3, 0, 0));
  const dayEnd   = new Date(Date.UTC(y, mo - 1, d + 1, 3, 0, 0));

  const rangeFilter = `[${dayStart.toISOString()},${dayEnd.toISOString()})`;

  // Dueño o encargado de este complejo (032). Leer el complejo no alcanza:
  // cualquiera lee los aprobados (venues_public_read).
  // A la vez: turnos fijos (037) hasta 12 semanas adelante, así la agenda los muestra
  // (la función verifica que sea del equipo y no repite días ya creados ni cancelados)
  if ("error" in await requireVenuePerm(venueId, "agenda")) return null;
  const { error: topupError } = await supabase.rpc("panel_recurring_topup", { p_venue_id: venueId });
  if (topupError) console.error("[agenda] panel_recurring_topup", topupError.code);

  // Complejo, canchas y reservas a la vez (antes, tres pasos seguidos)
  const [{ data: venue }, { data: rawCourts, error: courtsError }, { data: rawBookings, error: bookingsError }] = await Promise.all([
    supabase
      .from("venues")
      .select("id, name, whatsapp_template")
      .eq("id", venueId)
      .single(),
    supabase
      .from("courts")
      .select("id, name, slot_minutes, sport_id, sports(name, slug), court_hours(weekday, open_time, close_time)")
      .eq("venue_id", venueId)
      .eq("active", true)
      .order("name"),
    supabase
      .from("bookings")
      .select("id, court_id, customer_name, customer_phone, period, status, kind, price_total, amount_paid, payment_status, class_id, recurring_id, payments(amount, status)")
      .eq("venue_id", venueId)
      .filter("period", "ov", rangeFilter)
      .in("status", ["confirmed", "hold", "completed", "no_show", "cancelled"]),
  ]);
  if (courtsError || bookingsError) throw courtsError ?? bookingsError;
  if (!venue) return null;

  const courts: AgendaCourt[] = (rawCourts ?? []).map((c) => ({
    id:           c.id,
    name:         c.name,
    slot_minutes: c.slot_minutes,
    sport_name:   (c.sports as { name: string } | null)?.name ?? "",
    sport_slug:   (c.sports as { slug: string } | null)?.slug ?? "",
    sport_id:     c.sport_id,
    hours:        (c.court_hours as AgendaCourtHour[]) ?? [],
  }));

  // Parse tstzrange → {start, end} ISO strings
  // PostgREST returns ranges as strings like: ["2026-11-12T11:00:00+00:00","2026-11-12T12:30:00+00:00")
  const bookings: AgendaBooking[] = (rawBookings ?? []).map((b) => {
    const rawPeriod = b.period as string;
    const inner     = rawPeriod.replace(/^[\[(]/, "").replace(/[\])]$/, "");
    const comma     = inner.indexOf(",");
    const start     = inner.slice(0, comma).trim().replace(/"/g, "");
    const end       = inner.slice(comma + 1).trim().replace(/"/g, "");
    return {
      id:             b.id,
      court_id:       b.court_id,
      customer_name:  b.customer_name,
      customer_phone: b.customer_phone,
      start,
      end,
      status:         b.status,
      booking_kind:   b.kind,
      price_total:    b.price_total ?? 0,
      amount_paid:    b.amount_paid,
      payment_status: b.payment_status,
      online_paid:    ((b.payments ?? []) as { amount: number; status: string }[])
        .filter((p) => p.status === "approved")
        .reduce((sum, p) => sum + Number(p.amount), 0),
      cancel_token:   null,
      class_id:       b.class_id ?? null,
      recurring_id:   b.recurring_id ?? null,
      sport_slug:     courts.find((c) => c.id === b.court_id)?.sport_slug ?? "",
    };
  });

  return {
    venueId:          venue.id,
    venueName:        venue.name,
    whatsappTemplate: (venue as { whatsapp_template?: string | null }).whatsapp_template ?? null,
    date,
    courts,
    bookings,
  };
}

// ---------------------------------------------------------------------------
// Teléfonos bloqueados
// ---------------------------------------------------------------------------

export async function getBlockedPhones(venueId: string) {
  const supabase = await createClient();
  const user = await getPanelUser(); // una sola vez por pedido (React cache)
  if (!user) return [];

  // Dueño o encargado de este complejo (032)
  if ("error" in await requireVenuePerm(venueId, "agenda")) return [];

  const { data, error } = await supabase
    .from("blocked_phones")
    .select("id, phone, created_at")
    .eq("venue_id", venueId)
    .order("created_at", { ascending: false });

  if (error) throw error;
  return (data ?? []) as { id: string; phone: string; created_at: string }[];
}

// ---------------------------------------------------------------------------
// MP connection status
// ---------------------------------------------------------------------------

export async function getMpConnectionStatus(venueId: string) {
  if (await getVenueRole(venueId) !== "owner") return null;
  const supabase = await createClient();
  const user = await getPanelUser(); // una sola vez por pedido (React cache)
  if (!user) return null;

  // authenticated can SELECT mp_user_id, mp_email, expires_at (column GRANT)
  const { data } = await supabase
    .from("mp_accounts")
    .select("mp_user_id, mp_email, expires_at")
    .eq("venue_id", venueId)
    .single();

  return data;
}

// Todas las canchas del complejo con sus horarios y precios (para "copiar desde otra cancha")
export async function getVenueCourtsWithSchedules(venueId: string, excludeCourtId?: string) {
  if ("error" in await requireVenuePerm(venueId, "canchas")) return [];
  const supabase = await createClient();

  let query = supabase
    .from("courts")
    .select(`
      id, name,
      court_hours(weekday, open_time, close_time),
      court_prices(weekday, from_time, to_time, price)
    `)
    .eq("venue_id", venueId)
    .order("name");

  if (excludeCourtId) {
    query = query.neq("id", excludeCourtId);
  }

  const { data, error } = await query;
  if (error) throw error;

  return (data ?? []).map((c) => ({
    id:   c.id,
    name: c.name,
    hours: (c.court_hours as { weekday: number; open_time: string; close_time: string }[]) ?? [],
    prices: (c.court_prices as { weekday: number; from_time: string; to_time: string; price: number }[]) ?? [],
  }));
}
