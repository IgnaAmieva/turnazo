/**
 * Complejos de prueba (040: venues.is_test): fuera del inicio, el buscador,
 * la lista/mapa y los torneos; la página directa sigue (con noindex).
 * Base simulada: cada tabla devuelve las filas que pone el test.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({
  unstable_cache: (fn: unknown) => fn,
  revalidateTag: vi.fn(),
  updateTag: vi.fn(),
  revalidatePath: vi.fn(),
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: vi.fn() }));

const TEST = "b2c3d4e5-0000-0000-0000-000000000001";
const REAL = "aaaaaaaa-0000-0000-0000-000000000001";

/** Respuesta por tabla; para venues, la consulta de ids de prueba (eq is_test) va aparte. */
let testIdsResponse: { data: unknown; error: unknown };
let venueRows: unknown[];
let calls: string[];

vi.mock("@/lib/supabase/public-db", () => ({
  PUBLIC_TAG: "datos-publicos",
  publicCache: (fn: unknown) => fn,
  publicDb: () => ({
    from: (table: string) => {
      let isTestQuery = false;
      const chain: Record<string, unknown> = {};
      for (const m of ["select", "eq", "order", "in"]) {
        chain[m] = (...a: unknown[]) => {
          if (m === "eq" && a[0] === "is_test") isTestQuery = true;
          return chain;
        };
      }
      chain.then = (res: (v: unknown) => unknown) => {
        calls.push(isTestQuery ? "testIds" : table);
        const out = table === "venues"
          ? (isTestQuery ? testIdsResponse : { data: venueRows, error: null })
          : { data: table === "localities" ? [{ id: "loc", name: "Tunuyán", slug: "tunuyan", lat: 0, lng: 0 }] : [], error: null };
        return Promise.resolve(out).then(res);
      };
      return chain;
    },
  }),
}));

import { getTestVenueIds, isTestVenue, withoutTestVenues } from "@/lib/supabase/test-venues";
import { getSearchIndex, getLocalitiesAndSportsWithCounts } from "@/lib/supabase/queries";
import { getVenuesForList } from "@/lib/free-slots";

const venue = (id: string, name: string) => ({
  id, name, logo_path: null, address: "x", lat: 0, lng: 0, cover_path: null, locality_id: "loc",
  localities: { slug: "tunuyan", name: "Tunuyán" },
  courts: [{ id: `c-${id}`, name: "Cancha 1", active: true, format: null, sport_id: "s", slot_minutes: 90,
    surface: null, covered: false, lit: false, has_locker_room: false, court_hours: [], court_prices: [],
    sports: { slug: "padel", name: "Pádel" } }],
});

beforeEach(() => {
  delete process.env.SHOW_TEST_VENUES;
  testIdsResponse = { data: [{ id: TEST }], error: null };
  venueRows = [venue(REAL, "Club Real"), venue(TEST, "Complejo Padelero Tunuyán")];
  calls = [];
});
afterEach(() => { delete process.env.SHOW_TEST_VENUES; });

describe("lista de complejos de prueba", () => {
  it("lee los marcados con is_test", async () => {
    expect(await getTestVenueIds()).toEqual([TEST]);
    expect(await isTestVenue(TEST)).toBe(true);
    expect(await isTestVenue(REAL)).toBe(false);
  });

  it("sin la 040 (columna inexistente) no hay ninguno y nada se rompe", async () => {
    testIdsResponse = { data: null, error: { code: "42703", message: "column venues.is_test does not exist" } };
    expect(await getTestVenueIds()).toEqual([]);
    expect(await isTestVenue(TEST)).toBe(false);
    expect((await getSearchIndex()).map((e) => e.id)).toEqual([REAL, TEST]);
  });

  it("otro error de la base no se traga", async () => {
    testIdsResponse = { data: null, error: { code: "57014", message: "timeout" } };
    await expect(getTestVenueIds()).rejects.toMatchObject({ code: "57014" });
  });

  it("withoutTestVenues saca los de prueba; con SHOW_TEST_VENUES=1 no filtra ni consulta", async () => {
    const rows = [{ v: REAL }, { v: TEST }];
    expect(await withoutTestVenues(rows, (r) => r.v)).toEqual([{ v: REAL }]);
    process.env.SHOW_TEST_VENUES = "1";
    calls = [];
    expect(await withoutTestVenues(rows, (r) => r.v)).toEqual(rows);
    expect(calls).not.toContain("testIds");
  });

  it("noindex vale aunque SHOW_TEST_VENUES=1", async () => {
    process.env.SHOW_TEST_VENUES = "1";
    expect(await isTestVenue(TEST)).toBe(true);
  });
});

describe("listados públicos", () => {
  it("buscador del inicio", async () => {
    expect((await getSearchIndex()).map((e) => e.name)).toEqual(["Club Real"]);
  });

  it("lista, mapa y 'lo antes posible' (getVenuesForList)", async () => {
    expect((await getVenuesForList("loc", "s")).map((v) => v.id)).toEqual([REAL]);
  });

  it("conteos del inicio por localidad", async () => {
    const { localities } = await getLocalitiesAndSportsWithCounts();
    expect(localities.map((l) => [l.slug, l.venueCount])).toEqual([["tunuyan", 1]]);
  });

  it("con SHOW_TEST_VENUES=1 (servidor de Playwright) aparecen igual", async () => {
    process.env.SHOW_TEST_VENUES = "1";
    expect((await getSearchIndex()).map((e) => e.id)).toEqual([REAL, TEST]);
    expect((await getVenuesForList("loc", "s")).map((v) => v.id)).toEqual([REAL, TEST]);
  });
});
