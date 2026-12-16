/**
 * Rama club-link:
 *  - Buscador del inicio (por nombre, localidad o deporte, sin tildes ni mayúsculas).
 *  - Foto de portada en la tarjeta de la lista; aviso en el panel si no hay foto.
 *  - Link propio del complejo (031): el dueño lo elige y lo copia; entrando por
 *    /<link> solo se ve ese complejo y el recorrido (reservar, Mi turno,
 *    cancelar, pago, /reservar) queda adentro. Estos tests se saltean si la
 *    031 todavía no está aplicada.
 * Toca solo el complejo de prueba: al final deja club_slug y cover_path en null,
 * borra los archivos de portada y las reservas "E2E Club*".
 */
import path from "path";
import sharp from "sharp";
import { test, expect, type APIRequestContext, type Browser, type Page } from "@playwright/test";
import {
  VENUE_ID, VENUE_PATH, SUPABASE_URL, serviceHeaders, nextWeekday,
  createTestBooking, deleteTestBookings, deleteTestOutboxRows, clearTestRateLimits,
} from "./helpers";

process.loadEnvFile(path.join(__dirname, "../../.env.local"));
test.describe.configure({ mode: "serial" });

const PANEL = `/panel/complejos/${VENUE_ID}`;
const CLUB = "e2e-padelero";
const FECHA = nextWeekday(6, 23); // sábado, 23+ días
const NAME = "E2E Club Juana";
const PHONE = "2622000888";
const BUCKET = "venue-logos";
let has031 = false;

async function cleanup(request: APIRequestContext) {
  const data: Record<string, null> = { cover_path: null, ...(has031 ? { club_slug: null } : {}) };
  await request.patch(`${SUPABASE_URL}/rest/v1/venues?id=eq.${VENUE_ID}`, { headers: serviceHeaders(), data });
  const list = await request.post(`${SUPABASE_URL}/storage/v1/object/list/${BUCKET}`, { headers: serviceHeaders(), data: { prefix: VENUE_ID, limit: 100 } });
  const names = ((await list.json()) as { name: string }[]).filter((f) => f.name.startsWith("cover-")).map((f) => `${VENUE_ID}/${f.name}`);
  if (names.length) await request.delete(`${SUPABASE_URL}/storage/v1/object/${BUCKET}`, { headers: serviceHeaders(), data: { prefixes: names } });
  await deleteTestBookings(request, ["E2E Club*"]);
  await deleteTestOutboxRows(request);
}

test.beforeAll(async ({ request }) => {
  const res = await request.get(`${SUPABASE_URL}/rest/v1/venues?id=eq.${VENUE_ID}&select=club_slug`, { headers: serviceHeaders() });
  has031 = res.ok();
  await cleanup(request);
  await clearTestRateLimits();
});
test.afterAll(async ({ request }) => cleanup(request));

/** Jugador sin sesión (el proyecto usa la sesión del dueño por defecto). */
async function player(browser: Browser, mobile = false): Promise<Page> {
  const ctx = await browser.newContext({
    storageState: { cookies: [], origins: [] },
    ...(mobile ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } : {}),
  });
  return ctx.newPage();
}

/** Ningún link de la página saca del complejo: solo /<club>…, los legales, Mi turno/pago del club o afuera (mapas, WhatsApp). */
async function expectOnlyClubLinks(page: Page) {
  // Fuera del encabezado y el pie de la app (están en el HTML pero ocultos en modo club)
  const hrefs = await page.locator("a[href]").evaluateAll((as) =>
    as.filter((a) => !a.closest("[data-site-chrome]"))
        // Acceso opcional a la cuenta en otra pestaña, sin abandonar la reserva del club.
        .filter(a => !a.matches('form a[target="_blank"][rel~="noopener"]:is([href="/login"], [href="/registro?tipo=jugador"])'))
        .map((a) => a.getAttribute("href") ?? ""));
  const outside = hrefs.filter((h) =>
    !(h.startsWith(`/${CLUB}`) || h.startsWith("/terminos") || h.startsWith("/privacidad") ||
      // /reservar sin JavaScript: lleva el club y la página lo verifica contra el complejo
      /\/reservar\?.*[?&]club=e2e-padelero(&|$)/.test(h) ||
      /^\/(turnos|pago)\/[^/?]+(\/calendario)?(\?club=e2e-padelero)?$/.test(h) || /^https?:\/\//.test(h) || h.startsWith("mailto:")));
  expect(outside, "links que salen del complejo").toEqual([]);
  await expect(page.locator("[data-site-chrome]").first()).toBeHidden();
  await expect(page.getByTestId("club-pie")).toContainText("Reservas con depoturnos");
}

// ---------------------------------------------------------------------------
// Buscador, foto en la tarjeta y aviso del panel (no necesitan la 031)
// ---------------------------------------------------------------------------

test("buscador: arriba de todo, sin tildes ni mayúsculas, por nombre, localidad o deporte; tocar entra al complejo", async ({ browser }) => {
  const page = await player(browser, true);
  await page.goto("/");
  const search = page.getByTestId("buscador");
  const cover = page.getByTestId("portada");
  expect((await search.boundingBox())!.y).toBeLessThan((await cover.boundingBox())!.y);

  const input = page.getByTestId("buscador-input");
  for (const q of ["PADELERO", "padelero tunuyan", "pádel TUNUYÁN", "padel"]) {
    await input.fill(q);
    await expect(page.getByTestId("buscador-resultado").filter({ hasText: "Complejo Padelero Tunuyán" })).toHaveCount(1);
  }
  await input.fill("padelero");
  await expect(page.getByTestId("buscador-resultado").first().locator("mark")).toHaveText("Padelero");

  await input.fill("zzzz no existe");
  await expect(page.getByTestId("buscador-vacio")).toContainText("No encontramos complejos");
  await page.getByTestId("buscador-borrar").click();
  await expect(input).toHaveValue("");

  await input.fill("complejo padelero");
  await page.getByTestId("buscador-resultado").first().click();
  await expect(page).toHaveURL(new RegExp(`${VENUE_PATH}$`));
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Complejo Padelero Tunuyán");
});

test("panel sin foto: aviso para que suba una", async ({ page }) => {
  await page.goto(PANEL);
  await expect(page.getByTestId("seccion-portada").getByTestId("portada-vacia"))
    .toHaveText("Subí una foto de tu complejo: los jugadores eligen más los que tienen foto.");
});

test("foto de portada también en la tarjeta del complejo en la lista", async ({ page, browser }) => {
  const png = await sharp({ create: { width: 1200, height: 600, channels: 3, background: { r: 30, g: 120, b: 200 } } }).png().toBuffer();
  await page.goto(PANEL);
  const section = page.getByTestId("seccion-portada");
  await section.getByLabel("Archivo de la foto de portada").setInputFiles({ name: "cancha.png", mimeType: "image/png", buffer: png });
  await expect(section.getByTestId("portada-actual")).toBeVisible({ timeout: 30_000 });

  const p = await player(browser, true);
  await p.goto(`/tunuyan/padel?fecha=${FECHA}`);
  const card = p.getByTestId("complejo").filter({ hasText: "Complejo Padelero Tunuyán" });
  const img = card.getByTestId("tarjeta-foto");
  await expect(img).toBeVisible();
  await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth)).toBeGreaterThan(0);
  // La foto ocupa el ancho de la tarjeta, arriba de todo
  const [cb, ib] = [(await card.boundingBox())!, (await img.boundingBox())!];
  expect(Math.abs(ib.width - cb.width)).toBeLessThanOrEqual(2);
  expect(Math.abs(ib.y - cb.y)).toBeLessThanOrEqual(2);

  await section.getByRole("button", { name: "Quitar foto" }).click();
  await expect(section.getByTestId("portada-vacia")).toBeVisible();
});

test("un nombre que no es localidad ni link de un complejo: 404", async ({ request }) => {
  expect((await request.get("/no-existe-este-club")).status()).toBe(404);
});

// ---------------------------------------------------------------------------
// Link propio del complejo (031)
// ---------------------------------------------------------------------------

test("panel: sugerencia del nombre, validación y 'Copiar link'", async ({ page, context, baseURL }) => {
  test.skip(!has031, "031 sin aplicar");
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto(PANEL);
  const section = page.getByTestId("seccion-link");
  const input = section.getByLabel("Elegí tu link");
  await expect(input).toHaveValue("complejopadelerotunuyan");

  for (const [value, msg] of [["panel", /lo usa la app/], ["tunuyan", /localidad o un deporte/], ["ab", /entre 3 y 40/]] as const) {
    await input.fill(value);
    await section.getByRole("button", { name: "Guardar link" }).click();
    await expect(section.getByTestId("link-error")).toHaveText(msg);
  }

  await input.fill("E2E Padelero"); // se normaliza al escribir: sin espacios ni mayúsculas
  await expect(input).toHaveValue("e2epadelero");
  await input.fill(CLUB);
  await section.getByRole("button", { name: "Guardar link" }).click();
  await expect(section.getByTestId("link-actual")).toHaveText(new RegExp(`/${CLUB}$`));
  await section.getByTestId("copiar-link").click();
  await expect(section.getByTestId("copiado")).toHaveText(/Copiado/);
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(`${baseURL}/${CLUB}`);
});

test("modo club: solo ese complejo, sin flecha a la lista ni otros complejos; 'Reservas con depoturnos'", async ({ browser }) => {
  test.skip(!has031, "031 sin aplicar");
  const page = await player(browser, true);
  await page.goto(`/${CLUB}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Complejo Padelero Tunuyán");
  await expect(page.locator('[data-modo="club"]')).toHaveCount(1);
  await expect(page.getByTestId("volver")).toHaveCount(0);
  // El encabezado de la app está en el HTML pero oculto: un solo botón de tema a la vista
  await expect(page.locator("header[data-site-chrome]")).toBeHidden();
  await expect(page.locator('[data-testid="theme-toggle"]:visible')).toHaveCount(1);
  await expectOnlyClubLinks(page);

  // Cambiar de día y de cancha sigue en /<club>
  await page.getByTestId("dia").nth(2).click();
  await expect(page).toHaveURL(new RegExp(`/${CLUB}\\?`));
  await expectOnlyClubLinks(page);
});

test("modo club: reservar → Mi turno → cancelar, todo dentro del complejo", async ({ browser }) => {
  test.skip(!has031, "031 sin aplicar");
  const page = await player(browser, true);
  await page.addInitScript((m) => localStorage.setItem("turnazo-jugador", JSON.stringify(m)), { nombre: NAME, celular: PHONE });
  await page.goto(`/${CLUB}?fecha=${FECHA}`);
  await page.locator("section").first().getByTestId("slot-free").first().click();
  await page.getByTestId("barra-reservar").getByRole("button", { name: "Reservar" }).click();
  const sheet = page.getByRole("dialog");
  await expect(sheet.locator('input[name="club"]')).toHaveValue(CLUB);
  const nav = page.waitForURL(new RegExp(`/turnos/[^?]+\\?club=${CLUB}$`), { timeout: 25_000 });
  await sheet.getByRole("button", { name: "Confirmar reserva" }).click();
  await nav;

  await expect(page.getByText(/confirmado/i)).toBeVisible();
  await expect(page.getByTestId("volver")).toHaveAttribute("href", `/${CLUB}`);
  await expectOnlyClubLinks(page);

  await page.getByRole("button", { name: "Cancelar turno" }).click();
  await expect(page.getByText("Este turno fue cancelado.")).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`\\?club=${CLUB}$`));
  await expectOnlyClubLinks(page);
});

test("modo club: el pago y /reservar también; un ?club= de otro complejo no cambia nada", async ({ browser, request }) => {
  test.skip(!has031, "031 sin aplicar");
  const id = await createTestBooking(request, FECHA, 20, 0, "E2E Club Pago", PHONE);
  expect(id).toBeTruthy();
  const res = await request.get(`${SUPABASE_URL}/rest/v1/bookings?id=eq.${id}&select=cancel_token,court_id`, { headers: serviceHeaders() });
  const [{ cancel_token: token, court_id: court }] = (await res.json()) as { cancel_token: string; court_id: string }[];

  const page = await player(browser, true);
  // Vuelta de Mercado Pago (turno ya confirmado): "Ver mi turno" sigue en el club
  await page.goto(`/pago/${token}?club=${CLUB}`);
  await expect(page.getByRole("link", { name: "Ver mi turno" })).toHaveAttribute("href", `/turnos/${token}?club=${CLUB}`);
  await expectOnlyClubLinks(page);

  // /reservar sin JavaScript (link del turno): vuelve al club
  const start = new Date(`${FECHA}T11:00:00.000Z`); // 08:00 en Mendoza (grilla de 90 min desde las 08:00)
  const end = new Date(start.getTime() + 90 * 60_000);
  await page.goto(`${VENUE_PATH}/reservar?cancha=${court}&inicio=${start.toISOString()}&fin=${end.toISOString()}&fecha=${FECHA}&club=${CLUB}`);
  await expect(page.getByTestId("volver")).toHaveAttribute("href", `/${CLUB}?deporte=padel&fecha=${FECHA}`);
  await expect(page.locator('input[name="club"]')).toHaveValue(CLUB);
  await expectOnlyClubLinks(page);

  // ?club= inventado: Mi turno se ve normal (con el inicio)
  await page.goto(`/turnos/${token}?club=otro-club`);
  await expect(page.locator("[data-site-chrome]").first()).toBeVisible();
  await expect(page.getByTestId("club-pie")).toHaveCount(0);
});
