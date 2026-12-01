/**
 * Rama inicio-compacto: buscador del inicio más compacto.
 *  - "¿Dónde?": localidad y "Mi ubicación" en la misma fila, mitad y mitad, 44 px.
 *  - Deportes: tarjetas de 64 px con el ícono a la izquierda y "N complejos" abajo.
 *  - Tarjeta de cancha en polvo de ladrillo (--court-bg) con texto AA.
 *  - Franja de torneos dentro de la tarjeta (rota cada 4 s, puntitos) y la
 *    página pública del torneo (solo nombres, nunca teléfonos).
 *  - Apertura: solo la primera carga de la sesión, se saltea tocando, nunca en E2E.
 * Toca solo el complejo de prueba (torneos "E2E Franja*", borrados al final).
 * El servidor de Playwright prende SHOW_TEST_VENUE_TOURNAMENTS=1 (en Vercel no existe).
 */
import path from "path";
import { test, expect, type APIRequestContext, type Page } from "@playwright/test";
import { VENUE_ID, SUPABASE_URL, serviceHeaders, nextWeekday, contrastOf, deleteTestOutboxRows } from "./helpers";

process.loadEnvFile(path.join(__dirname, "../../.env.local"));
test.describe.configure({ mode: "serial" });

const HOME = "/?localidad=tunuyan&deporte=padel";
const rest = (q: string) => `${SUPABASE_URL}/rest/v1/${q}`;
const todayMza = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
const FUTURE = nextWeekday(6, 23);
const PHONE = "5492622999001";
let has033 = false;
const ids: string[] = [];
/** Todos los torneos abiertos (para marcar el aviso al entrar como visto) */
let allIds: string[] = [];

async function cleanup(request: APIRequestContext) {
  const ts = (await (await request.get(rest(`tournaments?venue_id=eq.${VENUE_ID}&name=like.E2E%20Franja*&select=id`), { headers: serviceHeaders() })).json()) as { id: string }[];
  if (ts.length) {
    const list = ts.map((t) => t.id).join(",");
    await request.delete(rest(`tournament_teams?tournament_id=in.(${list})`), { headers: serviceHeaders() });
    await request.delete(rest(`tournaments?id=in.(${list})`), { headers: serviceHeaders() });
  }
  await deleteTestOutboxRows(request);
}

/** Que el aviso de torneo al entrar no tape la pantalla */
async function noNotice(page: Page) {
  await page.addInitScript((list) => {
    for (const id of list) try { localStorage.setItem(`depoturnos-torneo-visto-${id}`, "1"); } catch { /* sin almacenamiento */ }
  }, [...ids, ...allIds]);
}

test.beforeAll(async ({ request }) => {
  has033 = (await request.get(rest("tournaments?select=id&limit=1"), { headers: serviceHeaders() })).ok();
  if (!has033) return;
  await cleanup(request);
  const h = { ...serviceHeaders(), Prefer: "return=representation", "Content-Type": "application/json" };
  const rows = [
    { venue_id: VENUE_ID, name: "E2E Franja En Juego", rama: "masculino", cat_min: 4, cat_max: 4, start_date: todayMza(), end_date: todayMza(), capacity: 8, price: 0 },
    { venue_id: VENUE_ID, name: "E2E Franja Abierto", rama: "femenino", cat_min: 5, cat_max: 6, start_date: FUTURE, end_date: FUTURE, capacity: 16, price: 20000 },
  ];
  const res = await request.post(rest("tournaments"), { headers: h, data: rows });
  expect(res.ok(), await res.text()).toBe(true);
  const created = (await res.json()) as { id: string; name: string }[];
  ids.push(created.find((t) => t.name.endsWith("En Juego"))!.id, created.find((t) => t.name.endsWith("Abierto"))!.id);
  const teams = await request.post(rest("tournament_teams"), { headers: h, data: [
    { tournament_id: ids[1], venue_id: VENUE_ID, player1: "E2E Ana", player2: "E2E Bea", phone: PHONE, category: 5 },
    { tournament_id: ids[1], venue_id: VENUE_ID, player1: "E2E Caro", player2: "E2E Dani", phone: "5492622999002", category: 6 },
  ] });
  expect(teams.ok(), await teams.text()).toBe(true);
  allIds = ((await (await request.get(rest("tournaments?select=id&deleted_at=is.null"), { headers: serviceHeaders() })).json()) as { id: string }[]).map((t) => t.id);
});

test.afterAll(async ({ request }) => {
  if (has033) await cleanup(request);
});

test("'¿Dónde?': localidad y 'Mi ubicación' en la misma fila, mitad y mitad, 44 px", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await noNotice(page);
  await page.goto(HOME);
  const btn = page.getByTestId("usar-ubicacion");
  await expect(btn).toContainText("Mi ubicación");
  // Las dos cajas medidas juntas (la página puede moverse mientras carga)
  const [a, b] = await page.getByTestId("donde-fila").evaluate((row) =>
    [row.querySelector("label")!, row.querySelector("button")!].map((e) => { const r = e.getBoundingClientRect(); return { y: r.y, width: r.width, height: r.height }; }));
  expect(Math.round(a.height)).toBe(44);
  expect(Math.round(b.height)).toBe(44);
  expect(Math.abs(a.y - b.y)).toBeLessThan(1);
  expect(Math.abs(a.width - b.width)).toBeLessThanOrEqual(2);
});

test("deportes: tarjetas de 64 px, ícono a la izquierda del nombre y 'N complejos' abajo", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await noNotice(page);
  await page.goto(HOME);
  for (const card of await page.getByTestId("deporte").all()) {
    expect(Math.round((await card.boundingBox())!.height)).toBe(64);
    const icon = (await card.locator("svg").first().boundingBox())!;
    const [name, count] = await card.locator("span span").all();
    const n = (await name.boundingBox())!;
    const c = (await count.boundingBox())!;
    expect(icon.x + icon.width).toBeLessThanOrEqual(n.x);
    expect(c.y).toBeGreaterThan(n.y);
    await expect(count).toHaveText(/^\d+ complejos?$/);
    expect(await count.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true);   // no se corta
  }
});

for (const [scheme, bg] of [["light", "rgb(46, 109, 180)"], ["dark", "rgb(42, 95, 158)"]] as const) {
  test(`tarjeta de cancha azul pádel con título blanco AA (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await noNotice(page);
    await page.goto(HOME);
    const cover = page.getByTestId("portada");
    await expect(cover).toHaveCSS("background-color", bg);
    await expect(cover.getByRole("heading", { level: 1 })).toHaveCSS("color", "rgb(255, 255, 255)");
    expect(await contrastOf(cover.getByRole("heading", { level: 1 }))).toBeGreaterThanOrEqual(4.5);
    // "No soy yo" (con datos recordados): blanco, AA
    await page.evaluate(() => localStorage.setItem("turnazo-jugador", JSON.stringify({ nombre: "Ana Prueba" })));
    await page.reload();
    await expect(cover.getByTestId("no-soy-yo")).toHaveCSS("color", "rgb(255, 255, 255)");
    expect(await contrastOf(cover.getByTestId("no-soy-yo"))).toBeGreaterThanOrEqual(4.5);
    // La franja de torneos sigue verde (--court-ink)
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--court-ink").trim().toUpperCase())).toBe("#0B3D2E");
  });
}

test("franja de torneos: los activos del complejo, rota cada 4 s con puntitos, máx. 56 px; 'Ver →' abre la página pública", async ({ page }) => {
  test.skip(!has033, "sin la 033 no hay torneos");
  await page.setViewportSize({ width: 375, height: 812 });
  await noNotice(page);
  await page.goto(HOME);
  const strip = page.getByTestId("portada").getByTestId("franja-torneos");
  await expect(strip).toBeVisible();
  expect((await strip.boundingBox())!.height).toBeLessThanOrEqual(56);
  const items = strip.getByTestId("torneo-franja");
  await expect(items.filter({ hasText: "E2E Franja" })).toHaveCount(2);
  await expect(items.filter({ hasText: "E2E Franja En Juego" }).getByTestId("torneo-franja-estado")).toHaveText("En juego · ver torneo");
  await expect(items.filter({ hasText: "E2E Franja Abierto" }).getByTestId("torneo-franja-estado")).toHaveText("Inscripción abierta");
  await expect(strip.getByTestId("franja-puntos").locator("span")).toHaveCount(await items.count());

  // Rota sola
  const track = strip.locator("div").first();
  expect(await track.evaluate((e) => e.scrollLeft)).toBe(0);
  await expect.poll(() => track.evaluate((e) => e.scrollLeft), { timeout: 7000 }).toBeGreaterThan(0);

  // "Ver →" del abierto (llevándolo a la vista, como al deslizar)
  const open = items.filter({ hasText: "E2E Franja Abierto" });
  await track.dispatchEvent("pointerdown");
  await open.evaluate((e: HTMLElement) => { const t = e.parentElement!; t.scrollTo({ left: e.offsetLeft, behavior: "instant" }); });
  await open.getByTestId("torneo-franja-ver").click();
  await expect(page).toHaveURL(new RegExp(`/torneos/${ids[1]}$`));
});

test("página pública del torneo: nombre, estado, parejas (solo nombres, nunca teléfonos) y 404 si no existe", async ({ page }) => {
  test.skip(!has033, "sin la 033 no hay torneos");
  await page.goto(`/torneos/${ids[1]}`);
  await expect(page.getByTestId("torneo-nombre-publico")).toHaveText("E2E Franja Abierto");
  await expect(page.getByTestId("torneo-estado-publico")).toHaveText("Inscripción abierta");
  await expect(page.getByTestId("pareja-publica")).toHaveText([/E2E Ana \/ E2E Bea/, /E2E Caro \/ E2E Dani/]);
  await expect(page.getByTestId("cuadro")).toBeVisible();
  const html = await page.content();
  expect(html).not.toContain("2622999001");
  expect(html).not.toContain("2622999002");
  const res = await page.goto("/torneos/00000000-0000-0000-0000-000000000000");
  expect(res!.status()).toBe(404);
});

test("apertura: nunca en navegadores automatizados", async ({ page }) => {
  await page.goto(HOME);
  expect(await page.evaluate(() => document.documentElement.classList.contains("splash"))).toBe(false);
  await expect(page.getByTestId("apertura")).toBeHidden();
});

test("apertura: solo la primera carga de la sesión, se va sola en 1,5 s y tocar la saltea", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 375, height: 812 } });
  await ctx.addInitScript(() => Object.defineProperty(navigator, "webdriver", { get: () => false }));
  const page = await ctx.newPage();
  await page.goto(HOME, { waitUntil: "commit" });
  await expect(page.getByTestId("apertura")).toBeVisible();
  await expect(page.getByTestId("apertura")).toBeHidden({ timeout: 2500 });
  // Segunda carga en la misma pestaña (misma sesión): no vuelve
  await page.reload({ waitUntil: "domcontentloaded" });
  expect(await page.evaluate(() => document.documentElement.classList.contains("splash"))).toBe(false);
  // Sesión nueva: vuelve, y tocar la saltea enseguida
  await page.evaluate(() => sessionStorage.clear());
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(page.getByTestId("apertura")).toBeVisible();
  await page.mouse.click(180, 400);
  await expect(page.getByTestId("apertura")).toBeHidden({ timeout: 500 });
  // Otras páginas: nunca
  await page.evaluate(() => sessionStorage.clear());
  await page.goto("/torneos", { waitUntil: "domcontentloaded" });
  expect(await page.evaluate(() => document.documentElement.classList.contains("splash"))).toBe(false);
  await ctx.close();
});

test("apertura con 'reducir movimiento': solo el logo, se va a los 0,4 s", async ({ browser }) => {
  const ctx = await browser.newContext({ reducedMotion: "reduce" });
  await ctx.addInitScript(() => Object.defineProperty(navigator, "webdriver", { get: () => false }));
  const page = await ctx.newPage();
  await page.goto(HOME, { waitUntil: "domcontentloaded" });
  await expect(page.locator(".splash-ball").first()).toBeHidden();
  await expect(page.getByTestId("apertura")).toBeHidden({ timeout: 1000 });
  await ctx.close();
});
