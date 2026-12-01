/**
 * Secciones del panel (barra de abajo en el celular, a la izquierda en la compu).
 * Todo cuelga del complejo: /panel/complejos/<id>/<sección>.
 */
export type NavVenue = { id: string; name: string; role: 'owner' | 'manager' };

export const SECTIONS = [
  { key: 'agenda',  label: 'Agenda' },
  { key: 'stock',   label: 'Stock' },
  { key: 'torneos', label: 'Torneos' },
  { key: 'caja',    label: 'Caja' },
  { key: 'mas',     label: 'Más' },
] as const;

/** Lo que va en "Más". ownerOnly: el encargado no lo ve (ni puede entrar). */
export const MORE_ITEMS = [
  { key: 'fijos',    label: 'Turnos fijos',         ownerOnly: false },
  { key: 'canchas',  label: 'Canchas y precios',    ownerOnly: true },
  { key: 'equipo',   label: 'Equipo',               ownerOnly: true },
  { key: 'complejo', label: 'Mi complejo',          ownerOnly: true },
  { key: 'cobros',   label: 'Cobros y suscripción', ownerOnly: true },
  { key: 'bloqueados', label: 'Teléfonos bloqueados', ownerOnly: false },
] as const;

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';

/** El complejo de la URL, o el primero del usuario. */
export function currentVenueId(pathname: string, venues: NavVenue[]): string | null {
  const m = pathname.match(new RegExp(`^/panel/complejos/(${UUID})`, 'i'));
  if (m && venues.some((v) => v.id === m[1])) return m[1];
  return venues[0]?.id ?? null;
}

/** La sección activa según la URL. */
export function sectionOf(pathname: string): string | null {
  if (pathname.startsWith('/panel/agenda')) return 'agenda';
  const m = pathname.match(new RegExp(`^/panel/complejos/${UUID}(?:/([a-z-]+))?`, 'i'));
  if (!m) return null;
  const seg = m[1] ?? 'complejo';
  if (['agenda', 'stock', 'torneos', 'caja', 'mas', 'canchas', 'equipo', 'cobros', 'bloqueados', 'fijos'].includes(seg)) return seg;
  if (seg === 'suscripcion') return 'cobros';
  if (seg === 'historia') return 'complejo';
  return 'complejo';
}

/** Link a una sección del complejo. Sin complejo, a donde se crea uno. */
export function venueHref(venueId: string | null, key: string): string {
  if (!venueId) return key === 'mas' ? '/panel/complejos' : key === 'agenda' ? '/panel/agenda' : '/panel/complejos';
  return key === 'complejo' ? `/panel/complejos/${venueId}` : `/panel/complejos/${venueId}/${key}`;
}
