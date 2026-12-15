"use server";

/**
 * Torneos, ranking y clases (033). Las RPC verifican el complejo (dueño o
 * encargado); acá se valida la entrada, se sube el flyer y se escribe audit_log.
 * La inscripción desde la app (registerTeamAction) pasa por el control de
 * abuso (captcha + límites) y la RPC solo la ejecuta el servidor.
 */
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireVenuePerm } from "@/lib/supabase/panel-access";
import { detectLogoType, LOGO_BUCKET, LOGO_UPLOAD_MAX_BYTES } from "@/lib/venue-logo";
import { shrinkImage } from "@/lib/venue-logo-shrink";
import { parsePrice } from "@/lib/money";
import { normalizeArgentinePhone } from "@/lib/phone";
import { checkBookingAbuse } from "@/lib/abuse";
import { categoryRange } from "@/lib/torneos";
import { invalidateVenue } from "@/lib/supabase/public-live";

export type TorneoResult = {
  ok?: true; error?: string; fieldErrors?: Record<string, string>; id?: string;
  result?: "category" | "moved" | "removed"; target?: { name: string; date: string } | null;
  created?: number; conflicts?: string[]; taken?: number; spotsLeft?: number;
};

const ERRORS: Record<string, string> = {
  not_member: "No tenés permiso en este complejo.",
  not_found: "Ya no está.",
  invalid_name: "Revisá el nombre.",
  invalid_rama: "Elegí Masculino, Femenino o Mixto.",
  invalid_sport: "Elegí el deporte.",
  no_courts_for_sport: "El complejo no tiene canchas de ese deporte.",
  invalid_team_size: "Elegí fútbol 5, 7 u 11.",
  sport_locked: "Ya hay inscriptos: no se puede cambiar el deporte.",
  invalid_category: "Elegí una categoría, o dos seguidas.",
  invalid_dates: "Revisá las fechas (hasta 2 semanas).",
  past_date: "La fecha ya pasó.",
  invalid_capacity: "Revisá el cupo.",
  capacity_below_teams: "Ya hay más parejas anotadas que ese cupo.",
  invalid_price: "Revisá el precio.",
  invalid_flyer: "No se pudo guardar el flyer.",
  closed: "La inscripción está cerrada.",
  full: "El torneo está completo.",
  already_registered: "Esa pareja ya está anotada (mismo celular).",
  invalid_phone: "Revisá el celular.",
  phone_blocked: "No se pudo completar la inscripción. Comunicate con el complejo.",
  invalid_method: "Elegí cómo pagó.",
  invalid_target: "Ese torneo no tiene esa categoría o ya cerró.",
  choose_target: "Elegí a qué torneo pasarlos, o sacalos de este.",
  invalid_wins: "Revisá los torneos ganados.",
  invalid_points: "Los puntos van de 0 a 1.000.000.",
  invalid_court: "Elegí una cancha.",
  invalid_days: "Elegí al menos un día.",
  invalid_times: "Revisá el horario.",
  invalid_coach: "Poné el nombre del profe.",
};
const msg = (code: string | undefined, fallback = "No se pudo guardar. Intentá de nuevo.") => ERRORS[code ?? ""] ?? fallback;

async function audit(venueId: string, userId: string, entity: string, entityId: string | null, action: string, data: { [key: string]: import("@/lib/supabase/types").Json | undefined }) {
  const supabase = await createClient();
  const { error } = await supabase.from("audit_log").insert({
    profile_id: userId, venue_id: venueId, entity, entity_id: entityId, action, new_data: data,
  });
  return error ? "No se pudo registrar el cambio. Intentá de nuevo." : null;
}

const done = (venueId: string) => {
  // La web pública (torneos, clases, ranking y turnos que bloquean las clases) lo ve al toque
  invalidateVenue(venueId, { torneos: true });
  revalidatePath(`/panel/complejos/${venueId}/torneos`, "layout");
  revalidatePath(`/panel/complejos/${venueId}/caja`);
};

const uuid = z.string().guid();
const phone = (raw: unknown) => {
  const s = String(raw ?? "").trim();
  if (s.replace(/\D/g, "").length < 8) return null;
  const n = normalizeArgentinePhone(s);
  return /^549\d{8,11}$/.test(n) ? n : null;
};
const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

// ---------------------------------------------------------------------------
// Torneos
// ---------------------------------------------------------------------------

export async function saveTournamentAction(venueId: string, id: string | null, formData: FormData): Promise<TorneoResult> {
  const access = await requireVenuePerm(venueId, "torneos");
  if ("error" in access) return { error: access.error };
  if (id && !uuid.safeParse(id).success) return { error: msg("not_found") };

  const fieldErrors: Record<string, string> = {};
  const name = String(formData.get("name") ?? "").trim();
  if (name.length < 2 || name.length > 80) fieldErrors.name = "Poné el nombre (de 2 a 80 letras).";
  const sport = String(formData.get("sport") ?? "padel");
  if (sport !== "padel" && sport !== "tenis" && sport !== "futbol") fieldErrors.sport = ERRORS.invalid_sport;
  const rama = String(formData.get("rama") ?? "");
  if (rama !== "masculino" && rama !== "femenino" && rama !== "mixto") fieldErrors.rama = ERRORS.invalid_rama;
  // Pádel: una categoría o dos seguidas (obligatorio). Tenis: opcional. Fútbol: sin categorías, equipos de 5, 7 u 11.
  const cats = sport === "futbol" ? [] : formData.getAll("categoria").map(Number).filter((n) => Number.isInteger(n) && n >= 1 && n <= 8);
  const range = categoryRange(cats);
  if (sport === "padel" && !range) fieldErrors.categoria = ERRORS.invalid_category;
  if (sport === "tenis" && cats.length > 0 && !range) fieldErrors.categoria = ERRORS.invalid_category;
  const teamSize = sport === "futbol" ? Number(formData.get("team_size")) : null;
  if (sport === "futbol" && ![5, 7, 11].includes(teamSize ?? 0)) fieldErrors.team_size = ERRORS.invalid_team_size;
  const start = String(formData.get("start_date") ?? "");
  const end = String(formData.get("end_date") || start);
  if (!ymd.safeParse(start).success) fieldErrors.start_date = "Elegí la fecha.";
  else if (!ymd.safeParse(end).success || end < start) fieldErrors.end_date = "El último día va después del primero.";
  const capacity = Number(String(formData.get("capacity") ?? "").replace(/\D/g, ""));
  if (!Number.isInteger(capacity) || capacity < 2 || capacity > 256) fieldErrors.capacity = `De 2 a 256 ${sport === "futbol" ? "equipos" : "parejas"}.`;
  const price = parsePrice(String(formData.get("price") ?? ""));
  if (price === null || price < 0 || price > 10_000_000) fieldErrors.price = ERRORS.invalid_price;
  if (Object.keys(fieldErrors).length) return { fieldErrors };

  // Flyer (opcional)
  let flyerPath: string | null = null;
  const file = formData.get("flyer");
  const admin = createAdminClient();
  if (file instanceof File && file.size > 0) {
    if (file.size > LOGO_UPLOAD_MAX_BYTES) return { fieldErrors: { flyer: "El flyer puede pesar hasta 10 MB." } };
    const original = new Uint8Array(await file.arrayBuffer());
    const type = detectLogoType(original);
    if (!type) return { fieldErrors: { flyer: "El flyer tiene que ser PNG, JPG o WebP." } };
    const bytes = await shrinkImage(original, type, 1080, 400 * 1024);
    if (!bytes) return { fieldErrors: { flyer: "No pudimos achicar esta imagen. Probá con otra." } };
    flyerPath = `${venueId}/torneos/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${type.ext}`;
    const { error } = await admin.storage.from(LOGO_BUCKET).upload(flyerPath, bytes, { contentType: type.mime, cacheControl: "31536000" });
    if (error) return { fieldErrors: { flyer: "No se pudo subir el flyer. Intentá de nuevo." } };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("panel_save_tournament_v2", {
    p_venue_id: venueId, p_id: id, p_sport: sport, p_name: name, p_rama: rama,
    p_cat_min: range?.min ?? null, p_cat_max: range?.max ?? null, p_team_size: teamSize, p_start_date: start, p_end_date: end,
    p_capacity: capacity, p_price: price!, p_flyer_path: flyerPath, p_keep_flyer: formData.get("remove_flyer") !== "1",
  });
  const res = (data ?? {}) as { ok?: boolean; error?: string; id?: string; old_flyer?: string | null };
  if (error || !res.ok) {
    if (flyerPath) await admin.storage.from(LOGO_BUCKET).remove([flyerPath]);
    return { error: msg(res.error) };
  }
  if (res.old_flyer) await admin.storage.from(LOGO_BUCKET).remove([res.old_flyer]);
  const auditErr = await audit(venueId, access.user.id, "tournament", res.id ?? null, id ? "update" : "create",
    { name, sport, rama, cat_min: range?.min ?? null, cat_max: range?.max ?? null, team_size: teamSize, start, end, capacity, price });
  if (auditErr) return { error: auditErr };
  done(venueId);
  return { ok: true, id: res.id };
}

export async function deleteTournamentAction(venueId: string, id: string): Promise<TorneoResult> {
  const access = await requireVenuePerm(venueId, "torneos");
  if ("error" in access) return { error: access.error };
  if (!uuid.safeParse(id).success) return { error: msg("not_found") };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("panel_delete_tournament", { p_id: id });
  const res = (data ?? {}) as { ok?: boolean; error?: string };
  if (error || !res.ok) return { error: msg(res.error, "No se pudo borrar.") };
  const auditErr = await audit(venueId, access.user.id, "tournament", id, "delete", {});
  if (auditErr) return { error: auditErr };
  done(venueId);
  return { ok: true };
}

export async function closeTournamentAction(venueId: string, id: string, closed: boolean): Promise<TorneoResult> {
  const access = await requireVenuePerm(venueId, "torneos");
  if ("error" in access) return { error: access.error };
  if (!uuid.safeParse(id).success) return { error: msg("not_found") };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("panel_close_tournament", { p_id: id, p_closed: closed });
  const res = (data ?? {}) as { ok?: boolean; error?: string };
  if (error || !res.ok) return { error: msg(res.error) };
  const auditErr = await audit(venueId, access.user.id, "tournament", id, closed ? "close" : "reopen", {});
  if (auditErr) return { error: auditErr };
  done(venueId);
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Inscriptos
// ---------------------------------------------------------------------------

function teamFields(formData: FormData): { error?: TorneoResult; p1: string; p2: string; phone: string; category: number | null } {
  const p1 = String(formData.get("player1") ?? "").trim();
  const p2 = String(formData.get("player2") ?? "").trim();
  const ph = phone(formData.get("phone"));
  // Sin categoría (fútbol, tenis sin nivel): la base la ignora; si el torneo tiene, la pide
  const rawCat = formData.get("category");
  const category = rawCat === null || rawCat === "" ? null : Number(rawCat);
  const fieldErrors: Record<string, string> = {};
  if (p1.length < 2 || p1.length > 60) fieldErrors.player1 = "Poné el nombre.";
  if (p2.length < 2 || p2.length > 60) fieldErrors.player2 = "Poné el nombre.";
  if (!ph) fieldErrors.phone = "Revisá el celular.";
  if (category !== null && (!Number.isInteger(category) || category < 1 || category > 8)) fieldErrors.category = "Elegí la categoría.";
  return { error: Object.keys(fieldErrors).length ? { fieldErrors } : undefined, p1, p2, phone: ph ?? "", category };
}

export async function addTeamAction(venueId: string, tournamentId: string, formData: FormData): Promise<TorneoResult> {
  const access = await requireVenuePerm(venueId, "torneos");
  if ("error" in access) return { error: access.error };
  if (!uuid.safeParse(tournamentId).success) return { error: msg("not_found") };
  const f = teamFields(formData);
  if (f.error) return f.error;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("panel_add_team", {
    p_tournament_id: tournamentId, p_player1: f.p1, p_player2: f.p2, p_phone: f.phone, p_category: f.category,
  });
  const res = (data ?? {}) as { ok?: boolean; error?: string; id?: string; spots_left?: number };
  if (error || !res.ok) return { error: msg(res.error, "No se pudo anotar.") };
  const auditErr = await audit(venueId, access.user.id, "tournament_team", res.id ?? null, "create",
    { tournament_id: tournamentId, player1: f.p1, player2: f.p2, category: f.category });
  if (auditErr) return { error: auditErr };
  done(venueId);
  return { ok: true, id: res.id, spotsLeft: res.spots_left };
}

export async function teamPaidAction(venueId: string, teamId: string, paid: boolean, method: "efectivo" | "transferencia" = "efectivo"): Promise<TorneoResult> {
  const access = await requireVenuePerm(venueId, "torneos");
  if ("error" in access) return { error: access.error };
  if (!uuid.safeParse(teamId).success) return { error: msg("not_found") };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("panel_team_paid", { p_team_id: teamId, p_paid: paid, p_method: method });
  const res = (data ?? {}) as { ok?: boolean; error?: string; amount?: number };
  if (error || !res.ok) return { error: msg(res.error) };
  const auditErr = await audit(venueId, access.user.id, "tournament_team", teamId, paid ? "mark_paid" : "mark_unpaid", { method: paid ? method : null, amount: res.amount ?? null });
  if (auditErr) return { error: auditErr };
  done(venueId);
  return { ok: true };
}

export async function moveTeamAction(venueId: string, teamId: string, category: number, target: string | null, remove: boolean): Promise<TorneoResult> {
  const access = await requireVenuePerm(venueId, "torneos");
  if ("error" in access) return { error: access.error };
  if (!uuid.safeParse(teamId).success || (target && !uuid.safeParse(target).success)) return { error: msg("not_found") };
  if (!Number.isInteger(category) || category < 1 || category > 8) return { error: ERRORS.invalid_category };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("panel_move_team", { p_team_id: teamId, p_category: category, p_target: target, p_remove: remove });
  const res = (data ?? {}) as { ok?: boolean; error?: string; result?: "category" | "moved" | "removed"; target_name?: string; target_date?: string };
  if (error || !res.ok) return { error: msg(res.error, "No se pudo mover.") };
  const auditErr = await audit(venueId, access.user.id, "tournament_team", teamId, "move", { category, target, result: res.result });
  if (auditErr) return { error: auditErr };
  done(venueId);
  return { ok: true, result: res.result, target: res.target_name ? { name: res.target_name, date: res.target_date ?? "" } : null };
}

export async function removeTeamAction(venueId: string, teamId: string): Promise<TorneoResult> {
  const access = await requireVenuePerm(venueId, "torneos");
  if ("error" in access) return { error: access.error };
  if (!uuid.safeParse(teamId).success) return { error: msg("not_found") };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("panel_remove_team", { p_team_id: teamId });
  const res = (data ?? {}) as { ok?: boolean; error?: string };
  if (error || !res.ok) return { error: msg(res.error, "No se pudo sacar.") };
  const auditErr = await audit(venueId, access.user.id, "tournament_team", teamId, "remove", {});
  if (auditErr) return { error: auditErr };
  done(venueId);
  return { ok: true };
}

/**
 * "Anotarme" desde la app: sin cuenta, como una reserva (captcha + límites
 * por IP y por celular). Devuelve los lugares que quedan.
 */
export async function registerTeamAction(tournamentId: string, _s: TorneoResult | null, formData: FormData): Promise<TorneoResult> {
  if (!uuid.safeParse(tournamentId).success) return { error: msg("not_found") };
  const f = teamFields(formData);
  if (f.error) return f.error;
  const abuse = await checkBookingAbuse(formData, f.phone);
  if (abuse) return { error: abuse };
  const admin = createAdminClient();
  const { data, error } = await admin.rpc("tournament_register", {
    p_tournament_id: tournamentId, p_player1: f.p1, p_player2: f.p2, p_phone: f.phone, p_category: f.category,
  });
  const res = (data ?? {}) as { ok?: boolean; error?: string; id?: string; venue_id?: string; spots_left?: number };
  if (error || !res.ok) {
    if (error) console.error("[torneo] tournament_register:", error.message);
    return { error: msg(res.error, "No se pudo completar la inscripción. Intentá de nuevo.") };
  }
  // Un lugar menos en el torneo, en la web pública también
  invalidateVenue(res.venue_id ?? null, { torneos: true });
  if (res.venue_id) revalidatePath(`/panel/complejos/${res.venue_id}/torneos`, "layout");
  return { ok: true, id: res.id, spotsLeft: res.spots_left };
}

// ---------------------------------------------------------------------------
// Ranking
// ---------------------------------------------------------------------------

export async function saveRankingPlayerAction(venueId: string, id: string | null, input: {
  rama: string; name: string; category: number; points: number; wins: Record<string, number>;
}): Promise<TorneoResult> {
  const access = await requireVenuePerm(venueId, "ranking");
  if ("error" in access) return { error: access.error };
  if (id && !uuid.safeParse(id).success) return { error: msg("not_found") };
  const name = String(input.name ?? "").trim();
  const fieldErrors: Record<string, string> = {};
  if (name.length < 2 || name.length > 60) fieldErrors.name = "Poné el nombre.";
  if (input.rama !== "masculino" && input.rama !== "femenino") fieldErrors.rama = ERRORS.invalid_rama;
  if (!Number.isInteger(input.category) || input.category < 1 || input.category > 8) fieldErrors.category = "Elegí la categoría.";
  if (!Number.isInteger(input.points) || input.points < 0 || input.points > 1_000_000) fieldErrors.points = ERRORS.invalid_points;
  if (Object.keys(fieldErrors).length) return { fieldErrors };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("panel_save_ranking_player", {
    p_venue_id: venueId, p_id: id, p_rama: input.rama, p_name: name, p_category: input.category, p_points: input.points, p_wins: input.wins,
  });
  const res = (data ?? {}) as { ok?: boolean; error?: string; id?: string };
  if (error || !res.ok) return { error: msg(res.error) };
  const auditErr = await audit(venueId, access.user.id, "ranking_player", res.id ?? null, id ? "update" : "create",
    { name, rama: input.rama, category: input.category, points: input.points, wins: input.wins });
  if (auditErr) return { error: auditErr };
  done(venueId);
  return { ok: true, id: res.id };
}

export async function deleteRankingPlayerAction(venueId: string, id: string): Promise<TorneoResult> {
  const access = await requireVenuePerm(venueId, "ranking");
  if ("error" in access) return { error: access.error };
  if (!uuid.safeParse(id).success) return { error: msg("not_found") };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("panel_delete_ranking_player", { p_id: id });
  const res = (data ?? {}) as { ok?: boolean; error?: string };
  if (error || !res.ok) return { error: msg(res.error, "No se pudo borrar.") };
  const auditErr = await audit(venueId, access.user.id, "ranking_player", id, "delete", {});
  if (auditErr) return { error: auditErr };
  done(venueId);
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Clases
// ---------------------------------------------------------------------------

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

export async function saveClassAction(venueId: string, id: string | null, formData: FormData): Promise<TorneoResult> {
  const access = await requireVenuePerm(venueId, "clases");
  if ("error" in access) return { error: access.error };
  if (id && !uuid.safeParse(id).success) return { error: msg("not_found") };
  const fieldErrors: Record<string, string> = {};
  const name = String(formData.get("name") ?? "").trim();
  if (name.length < 2 || name.length > 60) fieldErrors.name = "Poné el nombre.";
  const days = [...new Set(formData.getAll("days").map(Number).filter((d) => Number.isInteger(d) && d >= 1 && d <= 7))];
  if (days.length === 0) fieldErrors.days = ERRORS.invalid_days;
  const start = String(formData.get("start_time") ?? "");
  const end = String(formData.get("end_time") ?? "");
  if (!time.safeParse(start).success || !time.safeParse(end).success || start === end) fieldErrors.start_time = ERRORS.invalid_times;
  const courtId = String(formData.get("court_id") ?? "");
  if (!uuid.safeParse(courtId).success) fieldErrors.court_id = ERRORS.invalid_court;
  const capacity = Number(formData.get("capacity"));
  const taken = Number(formData.get("taken") ?? 0);
  if (!Number.isInteger(capacity) || capacity < 1 || capacity > 100) fieldErrors.capacity = "De 1 a 100 lugares.";
  else if (!Number.isInteger(taken) || taken < 0 || taken > capacity) fieldErrors.taken = "Ocupados no puede pasar los lugares.";
  const price = parsePrice(String(formData.get("price") ?? "0") || "0");
  if (price === null || price < 0 || price > 10_000_000) fieldErrors.price = ERRORS.invalid_price;
  const coach = String(formData.get("coach_name") ?? "").trim();
  if (coach.length < 2 || coach.length > 60) fieldErrors.coach_name = ERRORS.invalid_coach;
  const coachPhone = phone(formData.get("coach_phone"));
  if (!coachPhone) fieldErrors.coach_phone = "Revisá el WhatsApp del profe.";
  if (Object.keys(fieldErrors).length) return { fieldErrors };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("panel_save_class", {
    p_venue_id: venueId, p_id: id, p_court_id: courtId, p_name: name, p_days: days.sort(),
    p_start_time: start, p_end_time: end, p_capacity: capacity, p_taken: taken, p_price: price!,
    p_coach_name: coach, p_coach_phone: coachPhone!,
  });
  const res = (data ?? {}) as { ok?: boolean; error?: string; id?: string; created?: number; conflicts?: string[] };
  if (error || !res.ok) return { error: msg(res.error) };
  const auditErr = await audit(venueId, access.user.id, "class", res.id ?? null, id ? "update" : "create",
    { name, days, start, end, court_id: courtId, capacity, taken, price, coach });
  if (auditErr) return { error: auditErr };
  done(venueId);
  revalidatePath(`/panel/complejos/${venueId}/agenda`);
  return { ok: true, id: res.id, created: res.created ?? 0, conflicts: res.conflicts ?? [] };
}

export async function classTakenAction(venueId: string, id: string, delta: number): Promise<TorneoResult> {
  const access = await requireVenuePerm(venueId, "clases");
  if ("error" in access) return { error: access.error };
  if (!uuid.safeParse(id).success || ![1, -1].includes(delta)) return { error: msg("not_found") };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("panel_class_taken", { p_id: id, p_delta: delta });
  const res = (data ?? {}) as { ok?: boolean; error?: string; taken?: number };
  if (error || !res.ok) return { error: msg(res.error) };
  const auditErr = await audit(venueId, access.user.id, "class", id, "taken", { delta, taken: res.taken });
  if (auditErr) return { error: auditErr };
  done(venueId);
  return { ok: true, taken: res.taken };
}

export async function deleteClassAction(venueId: string, id: string): Promise<TorneoResult> {
  const access = await requireVenuePerm(venueId, "clases");
  if ("error" in access) return { error: access.error };
  if (!uuid.safeParse(id).success) return { error: msg("not_found") };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("panel_delete_class", { p_id: id });
  const res = (data ?? {}) as { ok?: boolean; error?: string };
  if (error || !res.ok) return { error: msg(res.error, "No se pudo borrar.") };
  const auditErr = await audit(venueId, access.user.id, "class", id, "delete", {});
  if (auditErr) return { error: auditErr };
  done(venueId);
  revalidatePath(`/panel/complejos/${venueId}/agenda`);
  return { ok: true };
}
