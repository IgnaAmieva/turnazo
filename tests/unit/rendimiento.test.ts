/**
 * Rendimiento (después de la prueba de estrés, diseno/estres):
 *  1) caché corta compartida (liveCache) con etiqueta por complejo e invalidación;
 *  2) los ocupados de todas las canchas en UNA consulta;
 *  3) páginas públicas pre-armadas: qué desvía el proxy a /_isr.
 */
import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const revalidateTag = vi.fn();
const unstableCache = vi.fn((fn: (...a: unknown[]) => unknown, _key: string[], _opts: unknown) => fn);
vi.mock("next/cache", () => ({
  revalidateTag: (...a: unknown[]) => revalidateTag(...a),
  unstable_cache: (fn: (...a: unknown[]) => unknown, key: string[], opts: unknown) => unstableCache(fn, key, opts),
  updateTag: vi.fn(),
  revalidatePath: vi.fn(),
}));

// Cliente del servidor: registra cada consulta a bookings
const queries: { table: string; calls: [string, unknown[]][] }[] = [];
let rows: unknown[] = [];
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: (table: string) => {
      const q = { table, calls: [] as [string, unknown[]][] };
      queries.push(q);
      const chain: Record<string, unknown> = {};
      for (const m of ["select", "in", "overlaps", "eq"]) chain[m] = (...a: unknown[]) => { q.calls.push([m, a]); return chain; };
      chain.then = (res: (v: unknown) => unknown) => Promise.resolve({ data: rows, error: null }).then(res);
      return chain;
    },
  }),
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));

import { invalidateVenue, liveCache, LIVE_REVALIDATE, TORNEOS_TAG, venueTag } from "@/lib/supabase/public-live";
import { PUBLIC_TAG } from "@/lib/supabase/public-db";
import { getBookedByCourt } from "@/lib/supabase/queries";
import { freeSlots, type VenueForList } from "@/lib/free-slots";
import { preRenderedPath, STATIC_TOP_SEGMENTS } from "@/lib/pre-rendered";
import { mendozaToUtc } from "@/lib/slots";

beforeEach(() => { revalidateTag.mockClear(); unstableCache.mockClear(); queries.length = 0; rows = []; });
afterEach(() => vi.unstubAllEnvs());

const V1 = "11111111-1111-4111-8111-111111111111";
const V2 = "22222222-2222-4222-8222-222222222222";

describe("1) caché corta compartida", () => {
  it("invalidar un complejo: su etiqueta, sin servir lo viejo (expire 0); con torneos, también la de torneos", () => {
    invalidateVenue(V1);
    expect(revalidateTag).toHaveBeenCalledWith(`complejo:${V1}`, { expire: 0 });
    expect(revalidateTag).toHaveBeenCalledTimes(1);
    invalidateVenue(V2, { torneos: true });
    expect(revalidateTag).toHaveBeenCalledWith(`complejo:${V2}`, { expire: 0 });
    expect(revalidateTag).toHaveBeenCalledWith(TORNEOS_TAG, { expire: 0 });
    invalidateVenue(null);
    expect(revalidateTag).toHaveBeenCalledTimes(3);
  });

  it("en producción: 20 s, la etiqueta del complejo y la de los datos públicos (lo que ya invalida /admin y el panel)", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const read = liveCache(async (venueId: string, day: string) => `${venueId}@${day}`, "prueba", (venueId) => [venueTag(venueId)]);
    expect(await read(V1, "2026-12-02")).toBe(`${V1}@2026-12-02`);
    const [, key, opts] = unstableCache.mock.calls[0];
    expect(key).toEqual(["prueba"]);
    expect(opts).toEqual({ revalidate: LIVE_REVALIDATE, tags: [PUBLIC_TAG, `complejo:${V1}`] });
    expect(LIVE_REVALIDATE).toBeGreaterThanOrEqual(15);
    expect(LIVE_REVALIDATE).toBeLessThanOrEqual(30);
  });

  it("en desarrollo y en los tests no guarda nada (los tests crean y ven al instante)", async () => {
    const read = liveCache(async () => 1, "prueba", () => []);
    expect(await read()).toBe(1);
    expect(unstableCache).not.toHaveBeenCalled();
  });

  it("toda acción que cambia turnos, torneos, clases o stock invalida el complejo", () => {
    const src = (f: string) => fs.readFileSync(path.join("src", f), "utf8").replace(/\r/g, "");
    const count = (f: string) => (src(f).match(/invalidateVenue\(/g) ?? []).length;
    expect(count("app/actions/booking.ts")).toBe(2);       // reservar y cancelar con el link
    expect(count("app/actions/payment.ts")).toBe(3);       // hold del pago online, falla de MP y arrepentido
    // El hold ("en proceso de pago") borra la caché apenas se crea, antes de ir a Mercado Pago
    const pay = src("app/actions/payment.ts");
    expect(pay.indexOf("invalidateVenue(data.venue_id)")).toBeGreaterThan(pay.indexOf("rpc('create_booking_hold'"));
    expect(pay.indexOf("invalidateVenue(data.venue_id)")).toBeLessThan(pay.indexOf("getMpToken(data.venue_id)"));
    expect(count("lib/mp/process-order.ts")).toBe(1);      // pago confirmado (también uno tardío)
    expect(count("app/actions/panel.ts")).toBe(3);         // cancelar, bloquear, cargar turno
    expect(count("app/actions/fijos.ts")).toBe(2);         // alta y baja del turno fijo
    expect(src("app/actions/torneos.ts")).toMatch(/const done = \(venueId: string\) => \{\n[^\n]*\n\s*invalidateVenue\(venueId, \{ torneos: true \}\)/);
    expect(src("app/actions/torneos.ts")).toMatch(/invalidateVenue\(res\.venue_id \?\? null, \{ torneos: true \}\)/); // inscripción pública
    expect(src("app/actions/stock.ts")).toMatch(/const done = \(venueId: string\) => \{\n\s*invalidateVenue\(venueId\)/);
  });
});

describe("2) los ocupados en una sola consulta", () => {
  const FROM = "2026-12-02T03:00:00.000Z", TO = "2026-12-03T09:00:00.000Z";

  it("varias canchas de varios complejos → una consulta, con la etiqueta de cada complejo", async () => {
    vi.stubEnv("NODE_ENV", "production");
    await getBookedByCourt([{ id: "c2", venueId: V2 }, { id: "c1", venueId: V1 }, { id: "c3", venueId: V1 }], FROM, TO);
    expect(queries).toHaveLength(1);
    expect(queries[0].table).toBe("bookings");
    const call = (m: string) => queries[0].calls.find(([n, a]) => n === m && (m !== "in" || a[0] === "court_id"))?.[1];
    expect(call("select")).toEqual(["court_id, period, status, hold_expires_at"]); // nunca nombres ni teléfonos
    expect(call("in")).toEqual(["court_id", ["c1", "c2", "c3"]]);
    expect(call("overlaps")).toEqual(["period", `[${FROM},${TO})`]);
    expect(queries[0].calls).toContainEqual(["in", ["status", ["confirmed", "hold"]]]);
    const [, , opts] = unstableCache.mock.calls[0];
    expect((opts as { tags: string[] }).tags).toEqual([PUBLIC_TAG, `complejo:${V1}`, `complejo:${V2}`]);
  });

  it("como get_court_availability: confirmados y holds vigentes; un hold vencido (aunque esté guardado) queda libre", async () => {
    const now = new Date("2026-12-02T15:00:00Z");
    rows = [
      { court_id: "c1", period: '["2026-12-02 11:00:00+00","2026-12-02 12:30:00+00")', status: "confirmed", hold_expires_at: null },
      { court_id: "c1", period: '["2026-12-02 14:00:00+00","2026-12-02 15:30:00+00")', status: "hold", hold_expires_at: "2026-12-02T15:05:00Z" },
      { court_id: "c2", period: '["2026-12-02 17:00:00+00","2026-12-02 18:30:00+00")', status: "hold", hold_expires_at: "2026-12-02T14:59:00Z" },
    ];
    const map = await getBookedByCourt([{ id: "c1", venueId: V1 }, { id: "c2", venueId: V1 }], FROM, TO, now);
    expect(map.get("c1")!.map((p) => p.start.toISOString())).toEqual(["2026-12-02T11:00:00.000Z", "2026-12-02T14:00:00.000Z"]);
    expect(map.get("c2")).toEqual([]);
  });

  it("sin canchas no consulta", async () => {
    expect((await getBookedByCourt([], FROM, TO)).size).toBe(0);
    expect(queries).toHaveLength(0);
  });

  it("el inicio y la lista: una consulta por fecha para TODAS las canchas (antes una por cancha)", async () => {
    const date = "2026-12-09"; // miércoles
    const court = (id: string) => ({
      id, name: id, slot_minutes: 90, sport_id: "s", surface: null, covered: false, lit: true, has_locker_room: false, format: null,
      hours: [{ weekday: 3, open_time: "08:00:00", close_time: "23:00:00" }],
      prices: [{ weekday: 3, from_time: "08:00:00", to_time: "23:00:00", price: 10000 }],
    });
    const venues = [V1, V2].map((id, i) => ({ id, name: `C${i}`, address: "", lat: 0, lng: 0, logo_path: null,
      courts: [court(`${id}-a`), court(`${id}-b`), court(`${id}-c`)] })) as unknown as VenueForList[];
    rows = [{ court_id: `${V1}-a`, period: `["${mendozaToUtc(date, "08:00:00").toISOString()}","${mendozaToUtc(date, "09:30:00").toISOString()}")`, status: "confirmed", hold_expires_at: null }];
    const slots = await freeSlots(venues, date, mendozaToUtc("2026-12-08", "12:00:00"));
    expect(queries.filter((q) => q.table === "bookings")).toHaveLength(1);
    expect(slots).toHaveLength(6 * 10 - 1); // 6 canchas × 10 turnos de 90 min, menos el ocupado
    expect(slots.find((s) => s.courtId === `${V1}-a` && s.start.getTime() === mendozaToUtc(date, "08:00:00").getTime())).toBeUndefined();
  });
});

describe("3) páginas pre-armadas: qué desvía el proxy", () => {
  const go = (pathname: string, search = "", over: Partial<{ method: string; rsc: boolean }> = {}) =>
    preRenderedPath({ method: "GET", pathname, search, rsc: false, ...over });
  const UUID = "2d2bbf26-5d46-4f54-97de-3cdd8595ff3e";

  it("sin parámetros: inicio, lista y complejo van a la versión pre-armada", () => {
    expect(go("/")).toBe("/_isr/inicio");
    expect(go("/tunuyan/padel")).toBe("/_isr/tunuyan/padel");
    expect(go(`/tunuyan/futbol/${UUID}`)).toBe(`/_isr/tunuyan/futbol/${UUID}`);
  });

  it("con parámetros, navegación interna (rsc), POST o HEAD: como siempre", () => {
    expect(go("/", "?localidad=tunuyan&deporte=padel")).toBeNull();
    expect(go(`/tunuyan/padel/${UUID}`, "?fecha=2026-12-03")).toBeNull();
    expect(go("/tunuyan/padel", "", { rsc: true })).toBeNull();
    expect(go("/", "", { method: "POST" })).toBeNull();
    expect(go("/", "", { method: "HEAD" })).toBeNull();
  });

  it("nunca el panel, la reserva, los turnos, el link del club ni otras rutas", () => {
    for (const p of ["/panel", "/panel/complejos", "/admin/suscripciones", "/turnos/abc", "/pago/abc", "/c/abc/padel",
      "/torneos", `/torneos/${UUID}`, "/mis-turnos", "/padelmates", `/tunuyan/padel/${UUID}/reservar`,
      "/tunuyan/padel/no-es-un-id", "/_isr/inicio", "/api/mp/webhook", "/tunuyan/padel/", "/Tunuyan/Padel"]) {
      expect(go(p), p).toBeNull();
    }
  });

  it("toda ruta fija de primer nivel está en la lista (si se agrega una, el test lo marca)", () => {
    const dirs = (d: string) => fs.readdirSync(d, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name);
    const top = [...dirs("src/app"), ...dirs("src/app/(public)")]
      .filter((n) => !n.startsWith("(") && !n.startsWith("[") && n !== "%5Fisr")
      // carpetas vacías que quedaron de antes (sin page/route adentro) no son rutas
      .filter((n) => fs.readdirSync(path.join(fs.existsSync(path.join("src/app", n)) ? "src/app" : "src/app/(public)", n), { recursive: true }).length > 0);
    for (const n of top) expect(STATIC_TOP_SEGMENTS as readonly string[], n).toContain(n);
  });

  it("el proxy no deja entrar directo a /_isr (solo desviado)", () => {
    const proxy = fs.readFileSync("src/proxy.ts", "utf8").replace(/\r/g, "");
    expect(proxy).toMatch(/pathname\.startsWith\(`\$\{PRE_PREFIX\}\/`\)\) \{\n\s*return new NextResponse\(null, \{ status: 404 \}\)/);
  });
});
