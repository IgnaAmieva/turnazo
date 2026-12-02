/**
 * Queries públicas (lado servidor) — usan el cliente anon con RLS.
 * Ninguna devuelve datos personales de reservas.
 */
import { createClient } from "@/lib/supabase/server";
import { cache } from "react";
import { formatLabel } from "@/lib/court-format";
import { publicCache, publicDb } from "@/lib/supabase/public-db";
import { liveCache, venueTag } from "@/lib/supabase/public-live";
import { createAdminClient } from "@/lib/supabase/admin";
import { parseTstzrange, type BookedPeriod } from "@/lib/slots";
import { withoutTestVenues } from "@/lib/supabase/test-venues";

// ---------------------------------------------------------------------------
// Localidades
// ---------------------------------------------------------------------------

export const getLocalities = cache(publicCache(async () => {
  const supabase = publicDb();
  const { data, error } = await supabase
    .from("localities")
    .select("id, name, slug")
    .order("name");
  if (error) throw error;
  return data;
}, "getLocalities"));


export const getLocalityBySlug = cache(publicCache(async (slug: string) => {
  const supabase = publicDb();
  const { data, error } = await supabase
    .from("localities")
    .select("id, name, slug")
    .eq("slug", slug)
    .single();
  if (error) return null;
  return data;
}, "getLocalityBySlug"));


// ---------------------------------------------------------------------------
// Deportes
// ---------------------------------------------------------------------------

export const getSports = cache(publicCache(async () => {
  const supabase = publicDb();
  const { data, error } = await supabase
    .from("sports")
    .select("id, name, slug, default_slot_minutes")
    .order("name");
  if (error) throw error;
  return data;
}, "getSports"));


export const getSportBySlug = cache(publicCache(async (slug: string) => {
  const supabase = publicDb();
  const { data, error } = await supabase
    .from("sports")
    .select("id, name, slug, default_slot_minutes")
    .eq("slug", slug)
    .single();
  if (error) return null;
  return data;
}, "getSportBySlug"));


// ---------------------------------------------------------------------------
// Complejos (venues)
// ---------------------------------------------------------------------------

/**
 * Devuelve complejos aprobados de una localidad que tengan canchas activas
 * del deporte solicitado, con la cantidad de canchas de ese deporte.
 */
export async function getVenuesByLocalityAndSport(
  localitySlug: string,
  sportSlug: string
) {
  const supabase = await createClient();

  // Resolvemos los IDs primero
  const [locality, sport] = await Promise.all([
    getLocalityBySlug(localitySlug),
    getSportBySlug(sportSlug),
  ]);
  if (!locality || !sport) return [];

  const { data, error } = await supabase
    .from("venues")
    .select(
      `id, name, address, lat, lng, phone, payment_alias, payment_link,
       courts!inner(id, sport_id, active)`
    )
    .eq("locality_id", locality.id)
    .eq("status", "approved")
    .eq("billing_hidden", false) // oculto por falta de pago (030)
    .eq("courts.sport_id", sport.id)
    .eq("courts.active", true);

  if (error) throw error;

  // Deduplicamos venues y contamos canchas
  const map = new Map<
    string,
    { id: string; name: string; address: string; lat: number; lng: number; phone: string; payment_alias: string | null; payment_link: string | null; courtCount: number }
  >();

  for (const v of data ?? []) {
    if (!map.has(v.id)) {
      map.set(v.id, {
        id: v.id,
        name: v.name,
        address: v.address,
        lat: v.lat,
        lng: v.lng,
        phone: v.phone,
        payment_alias: v.payment_alias,
        payment_link: v.payment_link,
        courtCount: 0,
      });
    }
    // Contar las canchas del deporte
    const courts = (v as { courts: { id: string }[] }).courts;
    map.get(v.id)!.courtCount += courts.length;
  }

  return Array.from(map.values());
}

// ---------------------------------------------------------------------------
// Detalle de complejo con canchas
// ---------------------------------------------------------------------------

export type VenueWithCourts = {
  id: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
  phone: string;
  payment_alias: string | null;
  payment_link: string | null;
  deposit_required: boolean;
  deposit_type: "fixed" | "percent" | null;
  deposit_value: number | null;
  allow_full_payment: boolean;
  allow_pay_at_venue: boolean;
  /** Migración 024: ruta en el bucket venue-logos, o null (iniciales) */
  logo_path: string | null;
  /** Migración 029: foto de portada (mismo bucket), o null (portada verde con líneas) */
  cover_path: string | null;
  courts: CourtWithSchedule[];
};

export type CourtWithSchedule = {
  id: string;
  name: string;
  slot_minutes: number;
  sport_id: string;
  /** Migración 023 (etiquetas) */
  surface: string | null;
  covered: boolean;
  lit: boolean;
  has_locker_room: boolean;
  /** Migración 027: formato de fútbol (futbol_5…futsal) o null */
  format: string | null;
  /** Migración 027: aclaraciones del dueño (texto plano, se muestra escapado). Solo la trae getVenueWithCourts. */
  notes?: string | null;
  hours: { weekday: number; open_time: string; close_time: string }[];
  prices: { weekday: number; from_time: string; to_time: string; price: number }[];
};

/**
 * Complejo aprobado con sus canchas activas del deporte. Deporte, complejo y
 * canchas se piden a la vez (las canchas se filtran por el slug del deporte);
 * React cache: generateMetadata y la página comparten el resultado.
 */
export const getVenueWithCourts = cache(publicCache(async (
  venueId: string,
  sportSlug: string
): Promise<VenueWithCourts | null> => {
  const supabase = publicDb();

  const [sport, { data: venue, error: venueErr }, { data: courts, error: courtsErr }] = await Promise.all([
    getSportBySlug(sportSlug),
    supabase
      .from("venues")
      .select(
        `id, name, address, lat, lng, phone,
         payment_alias, payment_link,
         deposit_required, deposit_type, deposit_value,
         allow_full_payment, allow_pay_at_venue, logo_path, cover_path`
      )
      .eq("id", venueId)
      .eq("status", "approved")
      .eq("billing_hidden", false)
      .single(),
    supabase
      .from("courts")
      .select(
        `id, name, slot_minutes, sport_id, surface, covered, lit, has_locker_room, format, notes,
         sports!inner(slug),
         court_hours(weekday, open_time, close_time),
         court_prices(weekday, from_time, to_time, price)`
      )
      .eq("venue_id", venueId)
      .eq("sports.slug", sportSlug)
      .eq("active", true)
      .order("name"),
  ]);

  if (!sport || venueErr || !venue) return null;
  if (courtsErr) throw courtsErr;

  return {
    ...venue,
    courts: (courts ?? []).map((c) => ({
      id: c.id,
      name: c.name,
      slot_minutes: c.slot_minutes,
      sport_id: c.sport_id,
      surface: c.surface, covered: c.covered, lit: c.lit, has_locker_room: c.has_locker_room,
      format: c.format,
      notes: c.notes,
      hours: (c.court_hours as { weekday: number; open_time: string; close_time: string }[]) ?? [],
      prices: (c.court_prices as { weekday: number; from_time: string; to_time: string; price: number }[]) ?? [],
    })),
  };
}, "getVenueWithCourts"));


// ---------------------------------------------------------------------------
// Turnos ocupados de varias canchas, en UNA consulta y con caché corta
// ---------------------------------------------------------------------------

type BookedRow = { court_id: string; period: string; status: string; hold_expires_at: string | null };

/**
 * Lo mismo que get_court_availability (confirmados y holds vigentes que se
 * cruzan con el rango) pero para todas las canchas a la vez: antes era una
 * llamada por cancha (el inicio hacía hasta 24). Solo sale la cancha, el
 * horario y el estado: nunca nombres ni teléfonos. Va con el cliente del
 * servidor porque anon no lee bookings (RLS); no cambia nada en la base.
 * Los holds se guardan con su vencimiento y se filtran al usarlos (abajo):
 * un hold que vence mientras está guardado se libera a tiempo.
 */
const fetchBooked = liveCache(
  async (courtIds: string[], _venueIds: string[], from: string, to: string): Promise<BookedRow[]> => {
    const { data, error } = await createAdminClient()
      .from("bookings")
      .select("court_id, period, status, hold_expires_at")
      .in("court_id", courtIds)
      .overlaps("period", `[${from},${to})`)
      .in("status", ["confirmed", "hold"]);
    if (error) throw error;
    return (data ?? []) as BookedRow[];
  },
  "bookedPeriods",
  (_courtIds, venueIds) => venueIds.map(venueTag),
);

/** Ocupados por cancha (vacío si no tiene nada) entre from y to. */
export async function getBookedByCourt(
  courts: { id: string; venueId: string }[],
  from: string,
  to: string,
  now = new Date(),
): Promise<Map<string, BookedPeriod[]>> {
  const ids = [...new Set(courts.map((c) => c.id))].sort();
  const venueIds = [...new Set(courts.map((c) => c.venueId))].sort();
  const out = new Map<string, BookedPeriod[]>(ids.map((id) => [id, []]));
  if (ids.length === 0) return out;
  for (const r of await fetchBooked(ids, venueIds, from, to)) {
    const live = r.status === "confirmed"
      || (r.status === "hold" && r.hold_expires_at !== null && Date.parse(r.hold_expires_at) > now.getTime());
    if (live) out.get(r.court_id)?.push(parseTstzrange(r.period));
  }
  return out;
}

// ---------------------------------------------------------------------------
// Venue counts (para home page y página de deportes)
// ---------------------------------------------------------------------------

/**
 * Inicio: localidades con su cantidad de complejos aprobados y, para cada
 * localidad, los deportes con la cantidad de complejos que tienen canchas de
 * ese deporte. Tres consultas a la vez (antes eran dos pasos seguidos).
 */
const getCountRows = publicCache(async () => {
  const supabase = publicDb();
  const [{ data: localities }, { data: sports }, { data: venueRows }] = await Promise.all([
    supabase.from("localities").select("id, name, slug, lat, lng").order("name"),
    supabase.from("sports").select("id, name, slug, default_slot_minutes").order("name"),
    supabase.from("venues").select("id, locality_id, courts(sport_id)").eq("status", "approved").eq("billing_hidden", false),
  ]);
  // Los complejos de prueba (040) no cuentan en el inicio
  return { localities, sports, venueRows: await withoutTestVenues(venueRows ?? [], (v) => v.id) };
}, "getCountRows");

export async function getLocalitiesAndSportsWithCounts() {
  const { localities, sports, venueRows } = await getCountRows();

  const venuesByLocality = new Map<string, number>();
  // localidad → deporte → complejos
  const bySport = new Map<string, Map<string, Set<string>>>();
  for (const v of venueRows ?? []) {
    venuesByLocality.set(v.locality_id, (venuesByLocality.get(v.locality_id) ?? 0) + 1);
    const perSport = bySport.get(v.locality_id) ?? new Map<string, Set<string>>();
    bySport.set(v.locality_id, perSport);
    for (const c of (v.courts as { sport_id: string }[] | null) ?? []) {
      if (!perSport.has(c.sport_id)) perSport.set(c.sport_id, new Set());
      perSport.get(c.sport_id)!.add(v.id);
    }
  }

  return {
    localities: (localities ?? []).map((l) => ({ ...l, venueCount: venuesByLocality.get(l.id) ?? 0 })),
    sportsFor: (localityId: string) =>
      (sports ?? []).map((s) => ({ ...s, venueCount: bySport.get(localityId)?.get(s.id)?.size ?? 0 })),
  };
}

// ---------------------------------------------------------------------------
// Buscador del inicio: complejos publicados, uno por deporte
// ---------------------------------------------------------------------------

export type SearchEntry = {
  id: string;
  name: string;
  logoPath: string | null;
  localitySlug: string;
  localityName: string;
  sportSlug: string;
  sportName: string;
  /** Formatos de fútbol de sus canchas ("Fútbol 5"), para buscar "futbol 5" */
  formats: string[];
};

/** Aprobados, no ocultos por pago ni de prueba (040), con al menos una cancha activa de ese deporte. */
export const getSearchIndex = cache(publicCache(async (): Promise<SearchEntry[]> => {
  const supabase = publicDb();
  const { data, error } = await supabase
    .from("venues")
    .select("id, name, logo_path, localities(slug, name), courts(active, format, sports(slug, name))")
    .eq("status", "approved")
    .eq("billing_hidden", false)
    .order("name");
  if (error) throw error;

  const out: SearchEntry[] = [];
  for (const v of await withoutTestVenues(data ?? [], (r) => r.id)) {
    const loc = v.localities as unknown as { slug: string; name: string } | null;
    if (!loc) continue;
    const bySport = new Map<string, { name: string; formats: Set<string> }>();
    for (const c of (v.courts ?? []) as unknown as { active: boolean; format: string | null; sports: { slug: string; name: string } | null }[]) {
      if (!c.active || !c.sports) continue;
      const entry = bySport.get(c.sports.slug) ?? { name: c.sports.name, formats: new Set<string>() };
      const label = formatLabel(c.format);
      if (label) entry.formats.add(label);
      bySport.set(c.sports.slug, entry);
    }
    for (const [sportSlug, s] of bySport) {
      out.push({
        id: v.id, name: v.name, logoPath: v.logo_path,
        localitySlug: loc.slug, localityName: loc.name,
        sportSlug, sportName: s.name, formats: [...s.formats],
      });
    }
  }
  return out;
}, "getSearchIndex"));

