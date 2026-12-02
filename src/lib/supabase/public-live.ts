/**
 * Datos públicos "en vivo" con caché corta (20 s), compartida entre todas las
 * instancias (caché de datos de Next, en Vercel): turnos ocupados, torneos,
 * clases, ranking y productos de las páginas públicas.
 *
 * Por qué: en la prueba de estrés (diseno/estres) cada visita le pedía a la
 * base unas 5 consultas que nunca se guardaban, y con 100 personas a la vez la
 * base se trababa. Ahora, en 20 s, una sola visita va a la base y el resto lee
 * lo guardado.
 *
 * Para que nadie vea libre un turno que ya se ocupó: cada lectura lleva la
 * etiqueta de su complejo (complejo:<id>) y toda acción que cambia turnos,
 * torneos, clases o stock llama a invalidateVenue(): la próxima visita vuelve
 * a la base (expire: 0, nunca se sirve lo viejo). La reserva en sí SIEMPRE se
 * valida contra la base (create_booking), esto es solo lo que se muestra.
 *
 * También llevan PUBLIC_TAG: lo que ya invalida los datos del complejo (horarios,
 * precios, canchas, alta/baja desde /admin) invalida esto también.
 * En desarrollo y en los tests no hay caché (igual que publicCache).
 */
import { revalidateTag, unstable_cache } from "next/cache";
import { PUBLIC_TAG } from "@/lib/supabase/public-db";

export const LIVE_REVALIDATE = 20;
/** Torneos de varios complejos (inicio, /torneos, aviso al entrar) */
export const TORNEOS_TAG = "torneos";
export const venueTag = (venueId: string) => `complejo:${venueId}`;

/**
 * Envuelve una lectura pública en la caché corta. `tags` arma las etiquetas a
 * partir de los argumentos (los argumentos también son parte de la clave).
 */
export function liveCache<A extends unknown[], R>(
  fn: (...args: A) => Promise<R>,
  key: string,
  tags: (...args: A) => string[],
): (...args: A) => Promise<R> {
  return (...args: A) =>
    process.env.NODE_ENV !== "production"
      ? fn(...args)
      : unstable_cache(fn, [key], { revalidate: LIVE_REVALIDATE, tags: [PUBLIC_TAG, ...tags(...args)] })(...args);
}

/**
 * Después de reservar, cancelar, bloquear, cargar un turno fijo, guardar un
 * torneo/clase/ranking o cambiar stock. `torneos`: además los listados de
 * torneos de varios complejos. Sirve en acciones y en rutas (webhooks).
 */
export function invalidateVenue(venueId: string | null | undefined, opts: { torneos?: boolean } = {}): void {
  if (venueId) revalidateTag(venueTag(venueId), { expire: 0 });
  if (opts.torneos) revalidateTag(TORNEOS_TAG, { expire: 0 });
}
