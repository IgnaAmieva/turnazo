/**
 * "¿A qué hora querés jugar?" (inicio y lista de complejos), en chips:
 *   - "Cualquiera" (sin ?hora=);
 *   - "Mañana" / "Tarde" / "Noche" (?hora=manana|tarde|noche): turnos que
 *     EMPIEZAN hasta las 12:59, de 13:00 a 18:59, o de las 19:00 en adelante
 *     (los de después de medianoche también son "noche");
 *   - "Otra…": un horario de inicio REAL de ese día (?hora=18:30), sacado de
 *     los turnos libres de esa localidad y deporte (08:00, 09:30, 11:00…).
 * Quedan solo los complejos con un turno libre en esa franja u horario.
 * La hora es la de Mendoza.
 */
import { formatTimeMendoza } from '@/lib/slots';

export type Band = 'manana' | 'tarde' | 'noche';
export type When = { kind: 'any' } | { kind: 'band'; band: Band } | { kind: 'time'; hhmm: string };

/** Los chips, en orden, con su texto. */
export const BANDS: { band: Band; label: string; phrase: string }[] = [
  { band: 'manana', label: 'Mañana', phrase: 'por la mañana' },
  { band: 'tarde', label: 'Tarde', phrase: 'por la tarde' },
  { band: 'noche', label: 'Noche', phrase: 'por la noche' },
];
const isBand = (v: string): v is Band => BANDS.some((b) => b.band === v);

/** Franja de un horario "HH:MM": mañana hasta 12:59, tarde 13–18:59, noche 19 en adelante (y la madrugada). */
export function bandOf(hhmm: string): Band {
  const h = Number(hhmm.slice(0, 2));
  if (h < 6 || h >= 19) return 'noche';
  return h < 13 ? 'manana' : 'tarde';
}

export const ANY: When = { kind: 'any' };

/** ?hora=manana|tarde|noche → esa franja; ?hora=HH:MM válida → ese horario; cualquier otra cosa → cualquier hora. */
export function parseWhen(hora: string | undefined): When {
  if (hora && isBand(hora)) return { kind: 'band', band: hora };
  if (hora && /^([01]\d|2[0-3]):[0-5]\d$/.test(hora)) return { kind: 'time', hhmm: hora };
  return ANY;
}

/** Parámetros de URL de esa elección ("Cualquier hora" no lleva ninguno). */
export function whenParams(w: When): Record<string, string> {
  if (w.kind === 'band') return { hora: w.band };
  return w.kind === 'time' ? { hora: w.hhmm } : {};
}

/** "hoy" / "mañana" / "el sábado 28" (day), "hoy por la tarde", o "a las 18:30" (+ el día si no es hoy). */
export function whenLabel(w: When, day = 'hoy'): string {
  if (w.kind === 'any') return day;
  if (w.kind === 'band') return `${day} ${BANDS.find((b) => b.band === w.band)!.phrase}`;
  return `a las ${w.hhmm}${day === 'hoy' ? '' : ` ${day}`}`;
}

/** ¿El turno empieza en esa franja, o exactamente a esa hora? (hora de Mendoza) */
export function inWhen(start: Date, w: When): boolean {
  if (w.kind === 'any') return true;
  const hhmm = formatTimeMendoza(start);
  return w.kind === 'band' ? bandOf(hhmm) === w.band : hhmm === w.hhmm;
}

/**
 * Horarios de inicio distintos de esos turnos libres, en orden (los que
 * empiezan pasada la medianoche quedan al final, como en la grilla del día).
 */
export function startTimes(slots: { start: Date }[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const s of [...slots].sort((a, b) => a.start.getTime() - b.start.getTime())) {
    const t = formatTimeMendoza(s.start);
    if (!seen.has(t)) { seen.add(t); out.push(t); }
  }
  return out;
}
