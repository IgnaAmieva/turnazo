/**
 * Páginas públicas pre-armadas (ISR, se regeneran cada 20 s o al toque cuando
 * algo cambia en el complejo): el inicio, la lista de complejos y la página del
 * complejo, cuando llegan SIN parámetros (/, /tunuyan/padel, /tunuyan/padel/<id>).
 * Son los links que se comparten y los que reciben los picos de gente.
 *
 * El proxy las desvía a /_isr/... (mismo contenido, mismas páginas por dentro).
 * Con parámetros (?fecha=, ?localidad=, ?hora=...) siguen armándose en cada
 * visita, con los datos de la caché corta. La navegación interna (pedidos rsc)
 * no se desvía.
 *
 * /_isr no puede chocar con el link de un club: un club nunca empieza con "_".
 */
export const PRE_PREFIX = "/_isr";

/** Primeros segmentos con rutas propias: nunca son una localidad. */
export const STATIC_TOP_SEGMENTS = [
  "_isr", "_next", "actions", "admin", "api", "c", "login", "mis-turnos", "pago", "panel",
  "privacidad", "registro", "terminos", "torneos", "turnos",
] as const;

const SEGMENT = /^[a-z0-9-]+$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * La ruta pre-armada para este pedido, o null si va como siempre.
 * Solo GET de una página entera (no rsc) y sin ningún parámetro.
 */
export function preRenderedPath(req: { method: string; pathname: string; search: string; rsc: boolean }): string | null {
  if (req.method !== "GET" || req.search !== "" || req.rsc) return null;
  if (req.pathname === "/") return `${PRE_PREFIX}/inicio`;
  const parts = req.pathname.split("/").filter(Boolean);
  if (req.pathname.endsWith("/") || parts.length < 2 || parts.length > 3) return null;
  if ((STATIC_TOP_SEGMENTS as readonly string[]).includes(parts[0])) return null;
  if (!SEGMENT.test(parts[0]) || !SEGMENT.test(parts[1])) return null;
  if (parts.length === 3 && !UUID.test(parts[2])) return null;
  return `${PRE_PREFIX}${req.pathname}`;
}
