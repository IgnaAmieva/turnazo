/**
 * Datos públicos que cambian poco (localidades, deportes, complejos, canchas,
 * horarios y precios): cliente anon SIN cookies (lo mismo que ve cualquiera) y
 * caché de Next de 60 s, compartida entre visitas.
 * La disponibilidad (get_court_availability) NUNCA pasa por acá: siempre fresca.
 * Al guardar algo del complejo en el panel se invalida al toque (revalidateTag).
 * En desarrollo y en los tests no hay caché (los tests crean y ven al instante).
 */
import { createClient } from "@supabase/supabase-js";
import { unstable_cache } from "next/cache";
import type { Database } from "@/lib/supabase/types";

export const PUBLIC_TAG = "datos-publicos";
export const PUBLIC_REVALIDATE = 60;

let anon: ReturnType<typeof createClient<Database>> | null = null;

export function publicDb() {
  anon ??= createClient<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  return anon;
}

/** Envuelve una lectura pública en la caché de 60 s (los argumentos son parte de la clave). */
export function publicCache<A extends unknown[], R>(fn: (...args: A) => Promise<R>, key: string): (...args: A) => Promise<R> {
  if (process.env.NODE_ENV !== "production") return fn;
  return unstable_cache(fn, [key], { revalidate: PUBLIC_REVALIDATE, tags: [PUBLIC_TAG] });
}
