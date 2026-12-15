/**
 * Secciones del panel (barra de abajo en el celular, a la izquierda en la compu).
 * Todo cuelga del complejo: /panel/complejos/<id>/<sección>.
 */
import { can, type Perm, type PermHolder } from './panel-perms';

export type NavVenue = { id: string; name: string } & PermHolder;

/**
 * Barra. perms: alcanza con una (Torneos agrupa torneos, clases y ranking).
 * Sin perms ("Más"): todos.
 */
export const SECTIONS: readonly { key: string; label: string; perms: readonly Perm[] }[] = [
  { key: 'agenda',  label: 'Agenda',  perms: ['agenda'] },
  { key: 'stock',   label: 'Stock',   perms: ['stock'] },
  { key: 'torneos', label: 'Torneos', perms: ['torneos', 'clases', 'ranking'] },
  { key: 'caja',    label: 'Caja',    perms: ['caja'] },
  { key: 'mas',     label: 'Más',     perms: [] },
];

/**
 * Lo que va en "Más". ownerOnly: solo el dueño (nunca se le habilita a un
 * empleado). Si no, hace falta alguno de perms.
 */
export const MORE_ITEMS: readonly { key: string; label: string; ownerOnly: boolean; perms: readonly Perm[] }[] = [
  { key: 'fijos',      label: 'Turnos fijos',            ownerOnly: false, perms: ['fijos'] },
  { key: 'canchas',    label: 'Canchas y precios',       ownerOnly: false, perms: ['canchas'] },
  { key: 'historia',   label: 'Compartir turnos libres', ownerOnly: false, perms: ['historias'] },
  { key: 'equipo',     label: 'Equipo',                  ownerOnly: true,  perms: [] },
  { key: 'complejo',   label: 'Mi complejo',             ownerOnly: true,  perms: [] },
  { key: 'cobros',     label: 'Cobros y suscripción',    ownerOnly: true,  perms: [] },
  { key: 'bloqueados', label: 'Teléfonos bloqueados',    ownerOnly: false, perms: ['agenda'] },
];

/** ¿Esa persona ve esta sección o ítem en el menú? */
export function navVisible(venue: PermHolder | null, item: { perms: readonly Perm[]; ownerOnly?: boolean }): boolean {
  if (!venue) return !item.ownerOnly;
  if (venue.role === 'owner') return true;
  if (item.ownerOnly) return false;
  return item.perms.length === 0 || can(venue, ...item.perms);
}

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
  if (['agenda', 'stock', 'torneos', 'caja', 'mas', 'canchas', 'equipo', 'cobros', 'bloqueados', 'fijos', 'historia'].includes(seg)) return seg;
  if (seg === 'suscripcion') return 'cobros';
  return 'complejo';
}

/** La pantalla de Torneos elige la primera pestaña permitida. */
export function panelHome(venue: NavVenue): string {
  const first = [...SECTIONS, ...MORE_ITEMS].find(
    (item) => item.perms.length > 0 && navVisible(venue, item),
  );
  return venueHref(venue.id, first?.key ?? 'mas');
}

/** Link a una sección del complejo. Sin complejo, a donde se crea uno. */
export function venueHref(venueId: string | null, key: string): string {
  if (!venueId) return key === 'mas' ? '/panel/complejos' : key === 'agenda' ? '/panel/agenda' : '/panel/complejos';
  return key === 'complejo' ? `/panel/complejos/${venueId}` : `/panel/complejos/${venueId}/${key}`;
}
