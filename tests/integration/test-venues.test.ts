/**
 * Migración 040 (venues.is_test) contra la base real, solo lectura.
 * - Los dos complejos de prueba quedan marcados y anon puede leer la columna.
 * - El buscador y la lista no los traen; la página directa sí.
 * - Anon no puede cambiar is_test.
 * Si la 040 todavía no está aplicada, todo el archivo se saltea.
 */
import { createClient } from "@supabase/supabase-js";
import { beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), updateTag: vi.fn(), revalidateTag: vi.fn(), unstable_cache: (fn: unknown) => fn }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));

import { getTestVenueIds, isTestVenue } from "@/lib/supabase/test-venues";
import { getSearchIndex, getVenueWithCourts } from "@/lib/supabase/queries";
import { getVenuesForList } from "@/lib/free-slots";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const opts = { auth: { autoRefreshToken: false, persistSession: false } };
const anon = createClient(url, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, opts);

const E2E_VENUE = "b2c3d4e5-0000-0000-0000-000000000001";
const CONCURRENCY_VENUE = "ec296ff4-ef0c-4bed-a572-430a87ddce03";

let applied = false;
beforeAll(async () => {
  const { error } = await anon.from("venues").select("is_test").limit(1);
  applied = !error;
});

describe("040: complejos de prueba", () => {
  it("los dos complejos de prueba están marcados y anon lee la columna", async (ctx) => {
    if (!applied) ctx.skip();
    const ids = await getTestVenueIds();
    expect(ids).toContain(E2E_VENUE);
    expect(ids).toContain(CONCURRENCY_VENUE);
    expect(await isTestVenue(E2E_VENUE)).toBe(true);
  });

  it("el buscador y la lista no los traen; la página directa sí", async (ctx) => {
    if (!applied) ctx.skip();
    delete process.env.SHOW_TEST_VENUES;
    const search = await getSearchIndex();
    expect(search.some((e) => e.id === E2E_VENUE || e.id === CONCURRENCY_VENUE)).toBe(false);

    const { data: v } = await anon.from("venues").select("locality_id, courts(sport_id, active)").eq("id", E2E_VENUE).single();
    const sportId = (v!.courts as { sport_id: string; active: boolean }[]).find((c) => c.active)!.sport_id;
    expect((await getVenuesForList(v!.locality_id, sportId)).some((x) => x.id === E2E_VENUE)).toBe(false);

    process.env.SHOW_TEST_VENUES = "1";
    try {
      expect((await getVenuesForList(v!.locality_id, sportId)).some((x) => x.id === E2E_VENUE)).toBe(true);
    } finally {
      delete process.env.SHOW_TEST_VENUES;
    }

    expect(await getVenueWithCourts(E2E_VENUE, "padel")).not.toBeNull();
  });

  it("anon no puede cambiar is_test", async (ctx) => {
    if (!applied) ctx.skip();
    const { error } = await anon.from("venues").update({ is_test: false }).eq("id", E2E_VENUE);
    expect(error).not.toBeNull();
    expect(await getTestVenueIds()).toContain(E2E_VENUE);
  });
});
