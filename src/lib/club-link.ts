/**
 * Link propio del complejo (031): depoturnos.com/<club_slug>.
 *
 * Entrando por ese link la app queda en "modo club": solo ese complejo, y el
 * recorrido (reservar, pagar, Mi turno, cancelar) lleva ?club=<slug> para no
 * salir nunca de él. El ?club= de la URL solo cambia lo que se muestra
 * alrededor: cada página lo compara con el club_slug real del complejo de la
 * reserva antes de usarlo (resolveClub).
 */

/**
 * Rutas de la app y palabras reservadas. IGUAL a la lista de
 * club_slug_reserved() en supabase/migrations/031_club_link.sql
 * (tests/unit/club-link.test.ts compara las dos y las rutas de src/app).
 */
export const CLUB_RESERVED = [
  'actions', 'admin', 'api', 'apple-icon', 'app', 'assets', 'auth', 'ayuda', 'buscar', 'c', 'calendario',
  'club', 'clubes', 'complejo', 'complejos', 'contacto', 'cuenta', 'depoturnos', 'favicon', 'file',
  'globe', 'home', 'icon', 'icons', 'inicio', 'login', 'logout', 'manifest', 'mi-turno', 'mis-turnos', 'next',
  'nuevo', 'offline', 'pago', 'pagos', 'panel', 'perfil', 'privacidad', 'registro', 'reservar',
  'reservas', 'robots', 'salir', 'sitemap', 'soporte', 'static', 'sw', 'terminos', 'torneo', 'torneos', 'turnazo', 'turnos',
  'vercel', 'window', 'www',
] as const;

const FORMAT = /^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/;

/** Sin tildes ni mayúsculas: "Pádel Ñandú" → "padel nandu". Un carácter por carácter (sirve para resaltar). */
export function fold(text: string): string {
  let out = '';
  for (const ch of text) {
    const base = ch.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
    out += base.length === 1 ? base : ch.toLowerCase();
  }
  return out;
}

/** Lo que escribe el dueño, como queda guardado: minúsculas, sin tildes, espacios → nada. */
export function normalizeClubSlug(input: string): string {
  return fold(input.trim())
    .replace(/\s+/g, '')
    .replace(/[^a-z0-9-]/g, '')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** Sugerencia a partir del nombre: "Padel Mates" → "padelmates" (hasta 40). */
export function suggestClubSlug(name: string): string {
  const s = normalizeClubSlug(name).slice(0, 40).replace(/-+$/g, '');
  return s.length >= 3 ? s : '';
}

export function isClubSlugFormat(slug: string): boolean {
  return FORMAT.test(slug) && !slug.includes('--');
}

export type ClubSlugProblem = 'format' | 'reserved' | 'taken';

export const CLUB_SLUG_MESSAGES: Record<ClubSlugProblem, string> = {
  format: 'Usá entre 3 y 40 letras o números (sin espacios ni tildes; podés usar guiones).',
  reserved: 'Ese nombre lo usa la app (o es una localidad o un deporte). Probá con otro.',
  taken: 'Ese link ya lo usa otro complejo. Probá con otro.',
};

/** Problema de formato o de palabra reservada (lo que se puede saber sin la base). */
export function clubSlugProblem(slug: string, takenSlugs: string[] = []): ClubSlugProblem | null {
  if (!isClubSlugFormat(slug)) return 'format';
  if ((CLUB_RESERVED as readonly string[]).includes(slug) || takenSlugs.includes(slug)) return 'reserved';
  return null;
}

/** ?club= de la URL o del formulario: solo si tiene el formato (la página lo compara con el complejo). */
export function clubParam(value: unknown): string | null {
  return typeof value === 'string' && isClubSlugFormat(value) ? value : null;
}

/** Agrega ?club= (o &club=) a una ruta si hay club. */
export function withClub(path: string, club: string | null | undefined): string {
  if (!club) return path;
  return `${path}${path.includes('?') ? '&' : '?'}club=${encodeURIComponent(club)}`;
}
