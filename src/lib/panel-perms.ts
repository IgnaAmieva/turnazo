/**
 * Permisos de los empleados, por sección del panel (041).
 * La base los hace cumplir (has_venue_perm en RLS y en cada RPC); acá se usan
 * para el menú, las pantallas y los mensajes. Misma lista que el CHECK de la 041.
 *
 * Solo del dueño, nunca de un empleado: suscripción, Mercado Pago y cobros
 * online, datos del complejo y el equipo (invitar, quitar, permisos).
 */
export const PERMS = [
  { key: "agenda",    label: "Agenda y turnos",          hint: "Ver la agenda, cargar y cancelar turnos, bloquear horarios, cobrar y bloquear teléfonos" },
  { key: "fijos",     label: "Turnos fijos",             hint: "Cargar y terminar turnos que se repiten todas las semanas" },
  { key: "canchas",   label: "Canchas, horarios y precios", hint: "Crear canchas y cambiar sus horarios y precios" },
  { key: "stock",     label: "Stock y ventas",           hint: "Productos del kiosco, vender y deshacer ventas" },
  { key: "caja",      label: "Caja",                     hint: "Ver cuánto entró (turnos, kiosco y torneos) y bajarlo en Excel" },
  { key: "torneos",   label: "Torneos",                  hint: "Armar torneos, anotar parejas y cobrar inscripciones" },
  { key: "clases",    label: "Clases",                   hint: "Cargar clases y sus lugares" },
  { key: "ranking",   label: "Ranking",                  hint: "Cargar jugadores y puntos" },
  { key: "historias", label: "Compartir turnos libres",  hint: "Armar la historia para WhatsApp o Instagram" },
] as const;

export type Perm = (typeof PERMS)[number]["key"];
export const ALL_PERMS: Perm[] = PERMS.map((p) => p.key);

/** Empleado nuevo: solo agenda; el dueño suma lo demás. */
export const DEFAULT_PERMS: Perm[] = ["agenda"];

/** Lo que tenía un encargado antes de la 041 (lo conserva). */
export const LEGACY_MANAGER_PERMS: Perm[] = ["agenda", "fijos", "stock", "caja", "torneos", "clases", "ranking"];

export function isPerm(v: unknown): v is Perm {
  return typeof v === "string" && (ALL_PERMS as string[]).includes(v);
}

/** Lista limpia: solo claves válidas, sin repetir, en el orden de PERMS. */
export function cleanPerms(values: unknown[]): Perm[] {
  const set = new Set(values.filter(isPerm));
  return ALL_PERMS.filter((p) => set.has(p));
}

export type PermHolder = { role: "owner" | "manager"; permissions: readonly Perm[] };

/** ¿Puede usar alguna de estas secciones? El dueño, todo. */
export function can(venue: PermHolder | null | undefined, ...perms: Perm[]): boolean {
  if (!venue) return false;
  return venue.role === "owner" || perms.some((p) => venue.permissions.includes(p));
}

export function permLabel(p: Perm): string {
  return PERMS.find((x) => x.key === p)?.label ?? p;
}
