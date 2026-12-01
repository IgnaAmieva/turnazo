import { fold } from '@/lib/club-link';
import type { SearchEntry } from '@/lib/supabase/queries';

export type SearchHit = {
  entry: SearchEntry;
  /** Tramos del nombre que coinciden con lo escrito, [desde, hasta) */
  marks: [number, number][];
};

/** Palabras de la búsqueda, sin tildes ni mayúsculas. */
export function queryTokens(query: string): string[] {
  return fold(query).split(/[^a-z0-9ñ]+/).filter(Boolean);
}

/**
 * Buscador del inicio: por nombre del complejo y también por localidad o
 * deporte ("padel ma", "futbol 5 tunuyan"), sin importar tildes ni
 * mayúsculas. Cada palabra tiene que aparecer en el nombre, la localidad, el
 * deporte o el formato. Primero los que coinciden por el nombre.
 */
export function searchVenues(entries: SearchEntry[], query: string, limit = 8): SearchHit[] {
  const tokens = queryTokens(query);
  if (tokens.length === 0) return [];

  const scored: { hit: SearchHit; score: number }[] = [];
  for (const entry of entries) {
    const name = fold(entry.name);
    const hay = `${name} ${fold(entry.localityName)} ${fold(entry.sportName)} ${entry.formats.map(fold).join(' ')}`;
    if (!tokens.every((t) => hay.includes(t))) continue;

    const inName = tokens.filter((t) => name.includes(t)).length;
    // Palabra del nombre que EMPIEZA con lo escrito ("ma" → "Mates") pesa más que una coincidencia en el medio
    const atWordStart = tokens.filter((t) => new RegExp(`(^|[^a-z0-9])${t.replace(/[^a-z0-9ñ]/g, '')}`).test(name)).length;
    scored.push({ hit: { entry, marks: nameMarks(entry.name, tokens) }, score: inName * 10 + atWordStart });
  }
  return scored
    .sort((a, b) => b.score - a.score || a.hit.entry.name.localeCompare(b.hit.entry.name, 'es'))
    .slice(0, limit)
    .map((s) => s.hit);
}

/** Dónde aparece cada palabra en el nombre (fold es de un carácter por carácter). */
function nameMarks(name: string, tokens: string[]): [number, number][] {
  const folded = fold(name);
  if (folded.length !== name.length) return [];
  const marks: [number, number][] = [];
  for (const t of tokens) {
    const i = folded.indexOf(t);
    if (i >= 0) marks.push([i, i + t.length]);
  }
  // Ordenados y sin superponerse
  marks.sort((a, b) => a[0] - b[0]);
  const merged: [number, number][] = [];
  for (const m of marks) {
    const last = merged[merged.length - 1];
    if (last && m[0] <= last[1]) last[1] = Math.max(last[1], m[1]);
    else merged.push([m[0], m[1]]);
  }
  return merged;
}
