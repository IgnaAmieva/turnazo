/**
 * Torneos, ranking y clases (033): lógica pura, sin base ni React.
 * Categorías: 1ª (la mejor) a 8ª. Un torneo es de UNA categoría o de DOS
 * seguidas (3ª+4ª); nunca salteadas ni tres.
 */

export type Rama = "masculino" | "femenino" | "mixto";
export const RAMAS: { value: Rama; label: string; short: string }[] = [
  { value: "masculino", label: "Masculino", short: "Masc." },
  { value: "femenino", label: "Femenino", short: "Fem." },
];
/** Torneos (038): también mixto. El ranking sigue siendo masculino / femenino. */
export const TORNEO_RAMAS: { value: Rama; label: string; short: string }[] = [
  ...RAMAS,
  { value: "mixto", label: "Mixto", short: "Mixto" },
];

/** Deportes de los torneos (038). Pádel: siempre con categoría; tenis: opcional; fútbol: equipos de 5, 7 u 11. */
export type TorneoSport = "padel" | "tenis" | "futbol";
export const TORNEO_SPORTS: { value: TorneoSport; label: string }[] = [
  { value: "padel", label: "Pádel" },
  { value: "tenis", label: "Tenis" },
  { value: "futbol", label: "Fútbol" },
];
export const TEAM_SIZES = [5, 7, 11] as const;

type TorneoShape = { sport?: string | null; rama: string; cat_min: number | null; cat_max: number | null; team_size?: number | null };

/** "Masculino 3ª + 4ª" · "Tenis Mixto" · "Fútbol 5 · Masculino" */
export function torneoLabel(t: TorneoShape): string {
  const sport = t.sport ?? "padel";
  if (sport === "futbol") return `Fútbol ${t.team_size ?? ""} · ${ramaLabel(t.rama)}`;
  const cats = t.cat_min !== null && t.cat_max !== null ? ` ${categoryLabel(t.cat_min, t.cat_max)}` : "";
  return sport === "tenis" ? `Tenis ${ramaLabel(t.rama)}${cats}` : `${ramaLabel(t.rama)}${cats}`;
}

/** Qué se anota: parejas (pádel y tenis) o equipos (fútbol). */
export function unitLabel(sport: string | null | undefined, n = 2): string {
  if (sport === "futbol") return n === 1 ? "equipo" : "equipos";
  return n === 1 ? "pareja" : "parejas";
}

/** Categorías del torneo ([] si no tiene: fútbol, o tenis sin nivel). */
export function torneoCats(t: { cat_min: number | null; cat_max: number | null }): number[] {
  if (t.cat_min === null || t.cat_max === null) return [];
  return t.cat_min === t.cat_max ? [t.cat_min] : [t.cat_min, t.cat_max];
}
export const CATEGORIES = [1, 2, 3, 4, 5, 6, 7, 8] as const;

export const cat = (n: number) => `${n}ª`;

/** "3ª" o "3ª + 4ª" */
export function categoryLabel(min: number, max: number): string {
  return min === max ? cat(min) : `${cat(min)} + ${cat(max)}`;
}

export function ramaLabel(r: string): string {
  return r === "femenino" ? "Femenino" : r === "mixto" ? "Mixto" : "Masculino";
}

/**
 * Elegir categorías tocando: una, o dos seguidas. Tocar una marcada la saca.
 * Con dos marcadas, el resto se apaga (no se puede tocar).
 */
export function toggleCategory(selected: number[], c: number): number[] {
  const s = [...selected].sort((a, b) => a - b);
  if (s.includes(c)) return s.filter((x) => x !== c);
  if (s.length === 0) return [c];
  if (s.length === 1 && Math.abs(s[0] - c) === 1) return [s[0], c].sort((a, b) => a - b);
  if (s.length === 1) return [c]; // no seguida: arranca de nuevo con esa
  return s; // ya hay dos: el resto está apagado
}

/** ¿Se puede tocar esta categoría? (para apagar las demás con dos marcadas) */
export function categoryEnabled(selected: number[], c: number): boolean {
  return selected.length < 2 || selected.includes(c);
}

export function categoryRange(selected: number[]): { min: number; max: number } | null {
  const s = [...selected].sort((a, b) => a - b);
  if (s.length === 1) return { min: s[0], max: s[0] };
  if (s.length === 2 && s[1] - s[0] === 1) return { min: s[0], max: s[1] };
  return null;
}

const DOW_SHORT = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const dowOf = (ymd: string) => new Date(`${ymd}T12:00:00Z`).getUTCDay();

/** "Sáb 14" · "Sáb 14 y Dom 15" · "Vie 13 al Dom 15" */
export function tournamentDates(start: string, end: string): string {
  const d = (ymd: string) => `${DOW_SHORT[dowOf(ymd)]} ${Number(ymd.slice(8, 10))}`;
  if (start === end) return d(start);
  const days = Math.round((Date.parse(end) - Date.parse(start)) / 86_400_000);
  return days === 1 ? `${d(start)} y ${d(end)}` : `${d(start)} al ${d(end)}`;
}

/** "30 nov" */
export function shortDate(ymd: string): string {
  return `${Number(ymd.slice(8, 10))} ${MONTHS[Number(ymd.slice(5, 7)) - 1]}`;
}

export type TournamentState = "abierta" | "completo" | "cerrada" | "terminado";

export function tournamentState(t: { start_date: string; end_date: string; capacity: number; closed: boolean }, taken: number, today: string): TournamentState {
  if (t.end_date < today) return "terminado";
  if (t.start_date < today || t.closed) return "cerrada";
  if (taken >= t.capacity) return "completo";
  return "abierta";
}

export const STATE_LABEL: Record<TournamentState, string> = {
  abierta: "Inscripción abierta",
  completo: "Completo",
  cerrada: "Inscripción cerrada",
  terminado: "Terminado",
};

/** Días que ocupa un torneo (para la fila de días) */
export function tournamentDays(start: string, end: string): string[] {
  const out: string[] = [];
  for (let t = Date.parse(`${start}T12:00:00Z`); t <= Date.parse(`${end}T12:00:00Z`); t += 86_400_000) {
    out.push(new Date(t).toISOString().slice(0, 10));
  }
  return out;
}

// ---------------------------------------------------------------------------
// Ranking
// ---------------------------------------------------------------------------

export type Wins = Record<string, number>;

export function totalWins(w: Wins | null | undefined): number {
  return Object.values(w ?? {}).reduce((s, n) => s + (Number(n) || 0), 0);
}

/** "🏆 3 ganados · 3ª ×2, 4ª ×1" · "Sin torneos ganados" */
export function winsLabel(w: Wins | null | undefined): string {
  const total = totalWins(w);
  if (!total) return "Sin torneos ganados";
  const parts = Object.entries(w ?? {})
    .filter(([, n]) => Number(n) > 0)
    .sort(([a], [b]) => Number(a) - Number(b))
    .map(([c, n]) => `${cat(Number(c))} ×${n}`);
  return `🏆 ${total} ganado${total !== 1 ? "s" : ""} · ${parts.join(", ")}`;
}

export function addWin(w: Wins | null | undefined, c: number, delta = 1): Wins {
  const next: Wins = { ...(w ?? {}) };
  const n = Math.max(0, (Number(next[String(c)]) || 0) + delta);
  if (n) next[String(c)] = n; else delete next[String(c)];
  return next;
}

/** Orden del ranking: puntos, después torneos ganados, después nombre */
export function sortRanking<T extends { points: number; wins: Wins; name: string }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => b.points - a.points || totalWins(b.wins) - totalWins(a.wins) || a.name.localeCompare(b.name, "es"));
}

/** "1.240" */
export function points(n: number): string {
  return n.toLocaleString("es-AR");
}

// ---------------------------------------------------------------------------
// Clases / entrenamientos
// ---------------------------------------------------------------------------

/** Días ISO: 1 = lunes … 7 = domingo */
export const DAY_LETTERS: { iso: number; letter: string; name: string; plural: string }[] = [
  { iso: 1, letter: "L", name: "lunes", plural: "lunes" },
  { iso: 2, letter: "M", name: "martes", plural: "martes" },
  { iso: 3, letter: "M", name: "miércoles", plural: "miércoles" },
  { iso: 4, letter: "J", name: "jueves", plural: "jueves" },
  { iso: 5, letter: "V", name: "viernes", plural: "viernes" },
  { iso: 6, letter: "S", name: "sábado", plural: "sábados" },
  { iso: 7, letter: "D", name: "domingo", plural: "domingos" },
];

export function isoDow(ymd: string): number {
  const d = dowOf(ymd);
  return d === 0 ? 7 : d;
}

/** "los martes y jueves" (para el mensaje al profe) */
export function daysPlural(days: number[]): string {
  const names = [...days].sort((a, b) => a - b).map((d) => DAY_LETTERS[d - 1]?.plural).filter(Boolean);
  if (names.length === 0) return "";
  if (names.length === 7) return "todos los días";
  return names.length === 1 ? names[0]! : `${names.slice(0, -1).join(", ")} y ${names[names.length - 1]}`;
}

/** "Martes y jueves" (en la tarjeta) */
export function daysLabel(days: number[]): string {
  const s = daysPlural(days);
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** "20:00" desde "20:00:00" */
export const hhmm = (t: string) => t.slice(0, 5);

export function classSpotsLeft(c: { capacity: number; taken: number }): number {
  return Math.max(0, c.capacity - c.taken);
}

/** El mensaje que se le manda al profe por WhatsApp (texto pedido por el dueño). */
export function profeMessage(o: { profe: string; days: number[]; start: string; venue: string }): string {
  const dias = daysPlural(o.days);
  return `Hola ${o.profe}! Vi en Depoturnos que hay entrenamiento ${dias === "todos los días" ? dias : `los ${dias}`} a las ${hhmm(o.start)} en ${o.venue} y me gustaría empezar. ¿Hay lugar?`;
}

/** Aviso por WhatsApp cuando se los cambia de categoría o de torneo */
export function moveMessage(o: {
  player1: string; venue: string; from: string; category: number;
  result: "category" | "moved" | "removed"; target?: { name: string; dates: string } | null;
}): string {
  const hola = `¡Hola ${o.player1.split(" ")[0]}! Te escribimos de ${o.venue}.`;
  if (o.result === "category") return `${hola} En el torneo ${o.from} los pasamos a ${cat(o.category)}.`;
  if (o.result === "moved" && o.target) {
    return `${hola} Como son de ${cat(o.category)}, los pasamos del torneo ${o.from} al ${o.target.name} (${o.target.dates}). ¡Los esperamos!`;
  }
  return `${hola} Como son de ${cat(o.category)}, esta vez no pueden jugar el torneo ${o.from}. Les avisamos cuando haya uno de su categoría.`;
}

// ---------------------------------------------------------------------------
// Franja de torneos en la tarjeta de cancha del inicio
// ---------------------------------------------------------------------------

export type ActiveState = "abierta" | "en-juego";

/**
 * ¿El torneo está "activo" para publicitarlo? En juego desde el primer día
 * hasta el último; antes, solo si la inscripción está abierta (sin cerrar y
 * con lugar). Si no, null (no se muestra).
 */
export function activeState(t: { start_date: string; end_date: string; capacity: number; closed: boolean }, taken: number, today: string): ActiveState | null {
  if (t.end_date < today) return null;
  if (t.start_date <= today) return "en-juego";
  return !t.closed && taken < t.capacity ? "abierta" : null;
}

export const ACTIVE_LABEL: Record<ActiveState, string> = {
  abierta: "Inscripción abierta",
  "en-juego": "En juego · ver torneo",   // (todavía no hay resultados en la base)
};
