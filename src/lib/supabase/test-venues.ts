/**
 * Complejos de prueba (040: venues.is_test). No se publicitan: fuera del
 * inicio, el buscador, el mapa, las listas y las franjas de torneos. Su página
 * directa, las reservas y el panel andan igual, con noindex.
 *
 * Solo en local y en el servidor de Playwright se pueden ver en los listados
 * con SHOW_TEST_VENUES=1 (no existe en Vercel): los E2E usan el complejo de
 * prueba en el inicio y en la lista.
 *
 * La lista de ids va en la caché de datos públicos (60 s, PUBLIC_TAG) y las
 * consultas que la usan filtran adentro de su propia caché, así que lo que
 * queda guardado ya sale sin los de prueba.
 * Sin la 040 (columna inexistente) devuelve [] y todo sigue como antes.
 */
import { cache } from "react";
import { publicCache, publicDb } from "@/lib/supabase/public-db";

export const showTestVenues = () => process.env.SHOW_TEST_VENUES === "1";

const isMissingColumn = (e: { code?: string } | null) => e?.code === "42703" || e?.code === "PGRST204";

/** Ids de los complejos marcados como de prueba (sin importar SHOW_TEST_VENUES). */
export const getTestVenueIds = cache(publicCache(async (): Promise<string[]> => {
  const { data, error } = await publicDb().from("venues").select("id").eq("is_test", true);
  if (error) {
    if (isMissingColumn(error)) return [];
    throw error;
  }
  return (data ?? []).map((v) => v.id).sort();
}, "testVenueIds"));

/** Saca los complejos de prueba de un listado público (salvo SHOW_TEST_VENUES=1). */
export async function withoutTestVenues<T>(rows: T[], venueId: (row: T) => string): Promise<T[]> {
  if (showTestVenues() || rows.length === 0) return rows;
  const hidden = new Set(await getTestVenueIds());
  return hidden.size === 0 ? rows : rows.filter((r) => !hidden.has(venueId(r)));
}

/** Para el noindex de sus páginas (vale también con SHOW_TEST_VENUES=1). */
export async function isTestVenue(venueId: string): Promise<boolean> {
  return (await getTestVenueIds()).includes(venueId);
}
