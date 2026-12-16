/**
 * Torneos, ranking y clases (033). Sin la 033 todo vuelve null / vacío y la
 * app sigue igual.
 */
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireVenuePerm, isMissing032 } from "@/lib/supabase/panel-access";
import { activeState, type ActiveState, type Rama, type TorneoSport, type Wins } from "@/lib/torneos";
import { liveCache, TORNEOS_TAG, venueTag } from "@/lib/supabase/public-live";
import { isTestVenue, showTestVenues, withoutTestVenues } from "@/lib/supabase/test-venues";

export type Tournament = {
  id: string; venue_id: string; name: string; rama: Rama; cat_min: number | null; cat_max: number | null;
  /** 038: deporte y jugadores por equipo (solo fútbol) */
  sport: TorneoSport; team_size: number | null;
  start_date: string; end_date: string; capacity: number; price: number; flyer_path: string | null; closed: boolean;
  taken: number;
};
export type Team = {
  id: string; tournament_id: string; player1: string; player2: string; phone: string; category: number | null;
  paid_at: string | null; paid_method: string | null; paid_amount: number | null; created_by: string | null; created_at: string;
};
export type RankingPlayer = { id: string; rama: Rama; name: string; category: number; points: number; wins: Wins };
export type ClassRow = {
  id: string; venue_id: string; court_id: string; court_name: string; name: string; days: number[];
  /** Deporte de la cancha de la clase (futbol | padel | tenis) */
  sport_slug: string;
  start_time: string; end_time: string; capacity: number; taken: number; price: number; coach_name: string; coach_phone: string;
};

const T_COLS = "id, venue_id, name, rama, cat_min, cat_max, sport, team_size, start_date, end_date, capacity, price, flyer_path, closed";

type Db = Awaited<ReturnType<typeof createClient>> | ReturnType<typeof createAdminClient>;

async function withSpots(db: Db, rows: Omit<Tournament, "taken">[]): Promise<Tournament[]> {
  if (rows.length === 0) return [];
  const { data } = await db.rpc("tournament_spots", { p_ids: rows.map((r) => r.id) });
  const taken = new Map(((data ?? []) as { tournament_id: string; taken: number }[]).map((s) => [s.tournament_id, Number(s.taken)]));
  return rows.map((r) => ({ ...r, price: Number(r.price), taken: taken.get(r.id) ?? 0 }));
}

// ---------------------------------------------------------------------------
// Panel
// ---------------------------------------------------------------------------

/** Torneos del complejo (próximos primero, después los terminados). null si falta la 033. */
export async function getPanelTournaments(venueId: string): Promise<Tournament[] | null> {
  if ("error" in await requireVenuePerm(venueId, "torneos")) return null;
  const supabase = await createClient();
  const { data, error } = await supabase.from("tournaments").select(T_COLS)
    .eq("venue_id", venueId).is("deleted_at", null).order("start_date", { ascending: true });
  if (isMissing032(error)) return null;
  if (error) throw error;
  return withSpots(supabase, (data ?? []) as Omit<Tournament, "taken">[]);
}

export async function getPanelTournament(venueId: string, id: string, today?: string): Promise<{ tournament: Tournament; teams: Team[]; others: Tournament[] } | null> {
  if ("error" in await requireVenuePerm(venueId, "torneos")) return null;
  const supabase = await createClient();
  const { data, error } = await supabase.from("tournaments").select(T_COLS)
    .eq("venue_id", venueId).eq("id", id).is("deleted_at", null).maybeSingle();
  if (error || !data) return null;
  const teamQuery = supabase.from("tournament_teams")
    .select("id, tournament_id, player1, player2, phone, category, paid_at, paid_method, paid_amount, created_by, created_at")
    .eq("tournament_id", id).is("removed_at", null).order("created_at");
  // Para mover de categoría solo sirven destinos abiertos del mismo deporte y rama.
  // La edición no necesita destinos. Resolver todos los cupos en una única RPC.
  const [teamResult, destinations] = await Promise.all([
    teamQuery,
    today ? supabase.from("tournaments").select(T_COLS)
      .eq("venue_id", venueId).neq("id", id).is("deleted_at", null)
      .eq("closed", false).gte("start_date", today)
      .eq("sport", data.sport).eq("rama", data.rama).order("start_date") : null,
  ]);
  if (teamResult.error) throw teamResult.error;
  if (destinations?.error) throw destinations.error;
  const [tournament, ...others] = await withSpots(supabase,
    [data, ...(destinations?.data ?? [])] as Omit<Tournament, "taken">[]);
  const teams = teamResult.data;
  return { tournament, others, teams: ((teams ?? []) as Team[]).map((t) => ({ ...t, paid_amount: t.paid_amount === null ? null : Number(t.paid_amount) })) };
}

export async function getRanking(venueId: string, admin = false): Promise<RankingPlayer[] | null> {
  if (!admin && "error" in await requireVenuePerm(venueId, "ranking")) return null;
  const db = admin ? createAdminClient() : await createClient();
  const { data, error } = await db.from("ranking_players").select("id, rama, name, category, points, wins").eq("venue_id", venueId);
  if (isMissing032(error)) return null;
  if (error) return [];
  return (data ?? []) as RankingPlayer[];
}

export async function getClasses(venueId: string, admin = false): Promise<ClassRow[] | null> {
  if (!admin && "error" in await requireVenuePerm(venueId, "clases")) return null;
  const db = admin ? createAdminClient() : await createClient();
  const { data, error } = await db.from("classes")
    .select("id, venue_id, court_id, name, days, start_time, end_time, capacity, taken, price, coach_name, coach_phone, courts(name, sports(slug))")
    .eq("venue_id", venueId).is("deleted_at", null).order("start_time");
  if (isMissing032(error)) return null;
  if (error) return [];
  return (data ?? []).map((c) => {
    const { courts, ...rest } = c as typeof c & { courts: { name: string; sports: { slug: string } | null } | null };
    return { ...rest, price: Number(rest.price), court_name: courts?.name ?? "", sport_slug: courts?.sports?.slug ?? "" } as ClassRow;
  });
}

/** Clases y ranking de la página pública del complejo: caché de 20 s que se borra al guardar. */
export const getPublicClasses = liveCache((venueId: string) => getClasses(venueId, true), "publicClasses", (venueId) => [venueTag(venueId)]);
export const getPublicRanking = liveCache((venueId: string) => getRanking(venueId, true), "publicRanking", (venueId) => [venueTag(venueId)]);

/** Mantiene los bloqueos de las clases 12 semanas adelante (al abrir "Clases"). */
export async function topUpClassBlocks(venueId: string): Promise<void> {
  if ("error" in await requireVenuePerm(venueId, "clases")) return;
  const supabase = await createClient();
  await supabase.rpc("panel_class_topup", { p_venue_id: venueId });
}

// ---------------------------------------------------------------------------
// Público (la página del complejo y el aviso al entrar)
// ---------------------------------------------------------------------------

/** Torneos del complejo que todavía no terminaron (caché de 20 s que se borra al guardar). */
export const getVenueTournaments = liveCache(async (venueId: string, today: string): Promise<Tournament[]> => {
  const admin = createAdminClient();
  const { data, error } = await admin.from("tournaments").select(T_COLS)
    .eq("venue_id", venueId).is("deleted_at", null).gte("end_date", today).order("start_date").limit(20);
  if (error) return [];
  return withSpots(admin, (data ?? []) as Omit<Tournament, "taken">[]);
}, "venueTournaments", (venueId) => [venueTag(venueId), TORNEOS_TAG]);

export type NextTournament = Tournament & { venue_name: string; venue_path: string };

/**
 * Torneos abiertos (con lugar y sin cerrar) de complejos publicados, del más
 * cercano al más lejano. En modo club, solo los del complejo. Sin la 033, [].
 * Sin complejo (inicio, /torneos): nunca los complejos de prueba (040).
 */
export const getOpenTournaments = liveCache(async (today: string, venueId: string | null, limit: number): Promise<NextTournament[]> => {
  const admin = createAdminClient();
  let q = admin.from("tournaments")
    .select(`${T_COLS}, venues!inner(id, name, status, billing_hidden, localities(slug), courts(active, sports(slug)))`)
    .is("deleted_at", null).eq("closed", false).gte("start_date", today)
    .eq("venues.status", "approved").eq("venues.billing_hidden", false)
    .order("start_date").limit(limit);
  if (venueId) q = q.eq("venue_id", venueId);
  const { data: all, error } = await q;
  if (error || !all?.length) return [];
  const data = venueId ? all : await withoutTestVenues(all, (d) => d.venue_id);
  if (!data.length) return [];
  const rows = await withSpots(admin, data.map(({ venues: _v, ...t }) => t as Omit<Tournament, "taken">));
  return rows.filter((t) => t.taken < t.capacity).map((t) => {
    const v = (data.find((d) => d.id === t.id) as unknown as { venues: { id: string; name: string; localities: { slug: string } | null; courts: { active: boolean; sports: { slug: string } | null }[] } }).venues;
    // El torneo es de un deporte (038): el complejo se abre en ese deporte
    return { ...t, venue_name: v.name, venue_path: `/${v.localities?.slug ?? ""}/${t.sport}/${v.id}` };
  });
}, "openTournaments", (_today, venueId) => [TORNEOS_TAG, ...(venueId ? [venueTag(venueId)] : [])]);

/** El aviso al entrar: el torneo abierto más cercano. */
export async function getNextOpenTournament(today: string, venueId?: string | null): Promise<NextTournament | null> {
  return (await getOpenTournaments(today, venueId ?? null, 10))[0] ?? null;
}

// ---------------------------------------------------------------------------
// Franja de torneos del inicio y página pública del torneo
// ---------------------------------------------------------------------------

/**
 * Los complejos de prueba (040) nunca se publicitan (franja del inicio ni
 * página del torneo). Solo para las capturas y los tests locales se pueden
 * prender con SHOW_TEST_VENUES=1 (no existe en Vercel). Ver test-venues.ts.
 */

export type ActiveTournament = Tournament & { venue_name: string; state: ActiveState };

/**
 * Torneos activos (inscripción abierta o en juego) de complejos visibles
 * (aprobados y sin ocultar) de esa localidad que tienen canchas activas de ese
 * deporte. Solo campos públicos del torneo. Sin la 033, [].
 */
export const getActiveTournaments = liveCache(async (localityId: string, sportSlug: string, today: string): Promise<ActiveTournament[]> => {
  const admin = createAdminClient();
  const { data: all, error } = await admin.from("tournaments")
    .select(`${T_COLS}, venues!inner(id, name, status, billing_hidden, locality_id, courts(active, sports(slug)))`)
    .is("deleted_at", null).gte("end_date", today)
    .eq("venues.status", "approved").eq("venues.billing_hidden", false).eq("venues.locality_id", localityId)
    .order("start_date").limit(20);
  if (error || !all?.length) return [];
  const data = await withoutTestVenues(all, (d) => d.venue_id);
  type V = { name: string; courts: { active: boolean; sports: { slug: string } | null }[] | null };
  // Solo los torneos de ese deporte (038), en complejos con canchas activas de ese deporte
  const ofSport = data.filter((d) => (d as unknown as { sport: string }).sport === sportSlug
    && ((d as unknown as { venues: V }).venues.courts ?? []).some((c) => c.active && c.sports?.slug === sportSlug));
  const rows = await withSpots(admin, ofSport.map(({ venues: _v, ...t }) => t as Omit<Tournament, "taken">));
  const out: ActiveTournament[] = [];
  for (const t of rows) {
    const state = activeState(t, t.taken, today);
    if (!state) continue;
    const v = (ofSport.find((d) => d.id === t.id) as unknown as { venues: V }).venues;
    out.push({ ...t, venue_name: v.name, state });
  }
  return out;
}, "activeTournaments", () => [TORNEOS_TAG]);

export type PublicTournament = {
  tournament: Tournament;
  venue: { id: string; name: string; address: string; path: string };
  /** Solo los nombres y la categoría: nunca teléfonos ni pagos. */
  teams: { player1: string; player2: string; category: number | null }[];
};

/** Página pública del torneo (solo lectura). null si no existe, se borró o el complejo no está visible. */
export const getPublicTournament = cache(liveCache(async (id: string): Promise<PublicTournament | null> => {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const admin = createAdminClient();
  const { data, error } = await admin.from("tournaments")
    .select(`${T_COLS}, venues!inner(id, name, address, status, billing_hidden, localities(slug), courts(active, sports(slug)))`)
    .eq("id", id).is("deleted_at", null)
    .eq("venues.status", "approved").eq("venues.billing_hidden", false)
    .maybeSingle();
  if (error || !data) return null;
  if (!showTestVenues() && await isTestVenue(data.venue_id)) return null;
  const { venues: rawVenue, ...t } = data as typeof data & { venues: { id: string; name: string; address: string; localities: { slug: string } | null; courts: { active: boolean; sports: { slug: string } | null }[] | null } };
  const [tournament] = await withSpots(admin, [t as Omit<Tournament, "taken">]);
  const { data: teams } = await admin.from("tournament_teams")
    .select("player1, player2, category")
    .eq("tournament_id", id).is("removed_at", null).order("category").order("created_at");
  const sport = tournament.sport;
  return {
    tournament,
    venue: { id: rawVenue.id, name: rawVenue.name, address: rawVenue.address, path: `/${rawVenue.localities?.slug ?? ""}/${sport}/${rawVenue.id}` },
    teams: (teams ?? []) as PublicTournament["teams"],
  };
}, "publicTournament", () => [TORNEOS_TAG]));
