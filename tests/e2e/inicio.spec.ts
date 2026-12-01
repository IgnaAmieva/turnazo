/**
 * Rediseño V2a: inicio con deporte y lugar en una sola pantalla y "Lo antes
 * posible". Solo se mira el complejo de prueba (Pádel en Tunuyán): "Lo antes
 * posible" abre su hoja, pero no se reserva nada.
 */
import { test, expect } from "@playwright/test";
import { VENUE_PATH, nextWeekday, contrastOf, collectPageErrors } from "./helpers";

test.use({
  storageState: { cookies: [], origins: [] },
  viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true,
});

const HOME = "/?localidad=tunuyan&deporte=padel";
// "Hoy" fijo en un lunes futuro a las 09:00 (solo fuera de producción), para no depender de la hora
const NOW = `${nextWeekday(1, 12)}T12:00:00.000Z`;

test("'Lo antes posible' lleva al complejo con la hoja de ese turno abierta", async ({ page }) => {
  const errors = collectPageErrors(page);
  await page.goto(`${HOME}&_now=${NOW}`);
  const cover = page.getByTestId("portada");
  await expect(cover.getByRole("heading", { level: 1 })).toHaveText("¿Jugamos hoy?");
  // (sin la línea "Tunuyán · Pádel · cambiar": se ve en el deporte elegido y en "¿Dónde?")
  await expect(page.getByTestId("deporte").and(page.locator("[aria-current=true]"))).toContainText("Pádel");
  await expect(page.getByTestId("donde")).toHaveValue("tunuyan");

  const soon = cover.getByTestId("lo-antes-posible");
  await expect(soon).toContainText("Lo antes posible");
  await expect(soon).toContainText("Complejo Padelero Tunuyán");
  const time = (await soon.innerText()).match(/(\d{2}:\d{2})/)![1];
  expect((await soon.boundingBox())!.height).toBeGreaterThanOrEqual(44);

  await soon.click();
  await expect(page).toHaveURL(new RegExp(VENUE_PATH));
  const sheet = page.getByRole("dialog");
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole("paragraph").first()).toContainText(time);
  // El turno elegido no queda en la URL (al recargar no se reabre la hoja)
  expect(new URL(page.url()).searchParams.get("inicio")).toBeNull();
  expect(errors).toEqual([]);
});

test("un turno inválido en el link no abre la hoja", async ({ page }) => {
  await page.goto(`${VENUE_PATH}?cancha=no-existe&inicio=cualquiera`);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("deportes con íconos de línea (sin emojis); el elegido en primary; sin complejos dice 'Pronto' y no se toca", async ({ page }) => {
  await page.goto(HOME);
  const cards = page.getByTestId("deporte");
  const padel = cards.filter({ hasText: "Pádel" });
  await expect(padel).toHaveAttribute("aria-current", "true");
  // Sin número exacto: futmates (real) cargó una cancha de pádel el 2026-11-25
  await expect(padel).toContainText(/\d+ complejos?/);
  expect(await padel.locator("svg").count()).toBe(1);

  const all = await page.locator("main").innerText();
  // Sin emojis: nada que se dibuje como emoji (las flechas de texto como "↗︎" sí van)
  expect(all).not.toMatch(/\p{Emoji_Presentation}|️/u);

  for (const soon of await page.getByTestId("deporte-pronto").all()) {
    await expect(soon).toContainText("Pronto");
    await expect(soon).toHaveAttribute("aria-disabled", "true");
    expect(await soon.evaluate((el) => el.closest("a"))).toBeNull();
  }

  // Elegir otro deporte cambia la URL y la portada, sin salir del inicio
  const other = cards.filter({ hasNotText: "Pádel" }).first();
  if (await other.count()) {
    await other.click();
    await expect(page).toHaveURL(/deporte=(?!padel)/);
    await expect(page.getByTestId("portada")).not.toContainText("Tunuyán · Pádel");
  }
});

test("'¿Dónde?': una sola barra desplegable, solo localidades con complejos; los complejos aparecen abajo, en la misma pantalla", async ({ page }) => {
  await page.goto(`${HOME}&_now=${NOW}`);
  const where = page.getByTestId("donde");
  await expect(where).toHaveValue("tunuyan");
  expect((await where.locator("xpath=..").boundingBox())!.height).toBeGreaterThanOrEqual(44);   // la caja de la localidad
  await expect(page.getByTestId("localidad")).toHaveCount(0); // ya no hay chips
  const options = await where.locator("option").allInnerTexts();
  expect(options.length).toBeGreaterThan(0);
  for (const o of options) expect(o).not.toMatch(/·|pronto/i); // solo el nombre; sin "pronto": las vacías no aparecen
  expect(options.join()).not.toMatch(/San Carlos|Tupungato|La Consulta/);

  // Complejos de Pádel abajo, sin ir a otra página
  const list = page.getByTestId("complejos-inicio");
  await expect(list.getByTestId("con-lugar")).toContainText(/complejos? con lugar hoy/);
  const card = list.getByTestId("complejo").filter({ hasText: "Complejo Padelero Tunuyán" });
  await expect(card.getByTestId("turno-chip").first()).toBeVisible();
  await expect(page).toHaveURL(/\/\?localidad=tunuyan&deporte=padel/);
});

test("complejos ordenados por más turnos libres; solo los que tienen lugar", async ({ page }) => {
  await page.goto(`${HOME}&_now=${NOW}`);
  const cards = page.getByTestId("complejos-inicio").getByTestId("complejo");
  const free = (await cards.evaluateAll((els) => els.map((e) => Number(e.getAttribute("data-libres")))));
  expect(free.length).toBeGreaterThan(0);
  expect(free.every((n) => n > 0)).toBe(true);
  expect(free).toEqual([...free].sort((a, b) => b - a));
  for (const c of await cards.all()) await expect(c.getByTestId("libres")).toContainText(/\d+ turnos? libres? hoy/);
});

test("'¿A qué hora querés jugar?': chips Cualquiera · Mañana · Tarde · Noche en una fila de 36 px; 'Otra' abre los horarios reales", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(`${HOME}&_now=${NOW}`);
  const section = page.getByTestId("complejos-inicio");
  const chips = section.getByTestId("hora-chip");
  await expect(chips).toHaveText(["Cualquiera", "Mañana", "Tarde", "Noche"]);
  await expect(chips.first()).toHaveAttribute("aria-current", "true");
  await expect(section.getByTestId("hora-otra")).toHaveText(/Otra/);
  // Se ven de 36 px (el dibujo de adentro) y se tocan en 44 px (el link)
  const all = [...(await chips.all()), section.getByTestId("hora-otra")];
  const boxes = await Promise.all(all.map((c) => c.locator("span").first().boundingBox()));
  for (const b of boxes) { expect(Math.round(b!.height)).toBe(36); expect(b!.y).toBe(boxes[0]!.y); }   // una sola línea
  for (const c of all) expect(Math.round((await c.boundingBox())!.height)).toBe(44);
  expect(boxes[4]!.x + boxes[4]!.width).toBeLessThanOrEqual(375);
  // Tarde: solo turnos que empiezan de 13:00 a 18:59
  await chips.filter({ hasText: "Tarde" }).click();
  await expect(page).toHaveURL(/hora=tarde/);
  await expect(chips.filter({ hasText: "Tarde" })).toHaveAttribute("aria-current", "true");
  await expect(section.getByTestId("con-lugar")).toContainText("hoy por la tarde");
  for (const t of await section.getByTestId("turno-chip").allInnerTexts()) {
    const h = Number(t.slice(0, 2)); expect(h >= 13 && h < 19, t).toBe(true);
  }
  // Noche: de las 19 en adelante
  await chips.filter({ hasText: "Noche" }).click();
  await expect(page).toHaveURL(/hora=noche/);
  for (const t of await section.getByTestId("turno-chip").allInnerTexts()) {
    const h = Number(t.slice(0, 2)); expect(h >= 19 || h < 6, t).toBe(true);
  }
  await chips.first().click();
  await expect(page).not.toHaveURL(/hora=/);

  // "Otra": el desplegable de siempre con la hora exacta
  await expect(section.getByTestId("hora")).toHaveCount(0);
  await section.getByTestId("hora-otra").click();
  const hour = section.getByTestId("hora");
  await expect(hour).toHaveValue("");
  const options = await hour.locator("option").allInnerTexts();
  expect(options[0]).toBe("Cualquier hora");
  // Turnos de 90 min desde las 08:00: 18:30, 20:00, 21:30 (no hay 18:00 ni 20:30); ya pasó el de 08:00 (son las 09:00)
  expect(options).toEqual(expect.arrayContaining(["09:30", "18:30", "20:00", "21:30"]));
  expect(options).not.toContain("18:00");
  expect(options).not.toContain("08:00");
  expect(options.slice(1)).toEqual([...options.slice(1)].sort((a, b) => (a < "06:00" ? "3" + a : a).localeCompare(b < "06:00" ? "3" + b : b)));

  await hour.selectOption("18:30");
  await expect(page).toHaveURL(/hora=18%3A30/);
  await expect(page).toHaveURL(/localidad=tunuyan&deporte=padel/);
  const cards = section.getByTestId("complejo");
  expect(await cards.count()).toBeGreaterThan(0);
  for (const c of await cards.all()) {
    await expect(c.getByTestId("turno-chip").first()).toContainText(/^18:30/);
    await expect(c.getByTestId("libres")).toContainText("a las 18:30");
  }
  const card = cards.filter({ hasText: "Complejo Padelero Tunuyán" });
  await expect(card.getByTestId("turno-chip")).toHaveText([/^18:30/, /^20:00/, /^21:30/]);
  await expect(section.getByTestId("con-lugar")).toContainText("con lugar a las 18:30");
  await expect(section.getByTestId("hora-otra")).toHaveText(/18:30/);

  // Volver a "Cualquiera"
  await chips.first().click();
  await expect(page).not.toHaveURL(/hora=/);
});
test("con permiso de ubicación: sin elegir nada, la localidad más cercana en la barra (solo el nombre)", async ({ browser }) => {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true,
    permissions: ["geolocation"], geolocation: { latitude: -33.58, longitude: -69.02 },
  });
  const page = await ctx.newPage();
  await page.goto("/");
  // Hoy solo Tunuyán tiene complejos: la más cercana coincide con la que muestra el servidor
  await expect(page.getByTestId("donde")).toHaveValue("tunuyan");
  await expect(page.getByTestId("donde").locator("option:checked")).toHaveText("Tunuyán");   // solo el nombre: sin cantidad ni distancia, para que no se corte
  await expect(page.getByTestId("usar-ubicacion")).toHaveCount(0);
  // La posición no se guarda: localStorage solo tiene localidad (y deporte)
  const saved = await page.evaluate(() => localStorage.getItem("turnazo-jugador"));
  expect(saved ?? "").not.toMatch(/lat|lng|-33/);
  await ctx.close();
});

test("sin permiso: 'Usar mi ubicación' (44 px) y no se pide la ubicación sola", async ({ page }) => {
  let asked = false;
  await page.exposeFunction("__asked", () => { asked = true; });
  await page.addInitScript(() => {
    const orig = navigator.geolocation.getCurrentPosition.bind(navigator.geolocation);
    navigator.geolocation.getCurrentPosition = (...a: Parameters<typeof orig>) => {
      (window as unknown as { __asked: () => void }).__asked();
      return orig(...a);
    };
  });
  await page.goto(HOME);
  const btn = page.getByTestId("usar-ubicacion");
  await expect(btn).toBeVisible();
  expect((await btn.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await page.waitForTimeout(500);
  expect(asked).toBe(false);
});

test("las URLs de antes siguen funcionando", async ({ page }) => {
  await page.goto("/tunuyan");
  await expect(page).toHaveURL(/\/\?localidad=tunuyan/);
  // Sin ?_now= (la redirección no lo lleva): de noche el inicio pasa solo a mañana
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/^¿Jugamos (hoy|mañana)\?$/);
  await page.goto(`/tunuyan/padel?_now=${NOW}`);
  await expect(page.getByText("Complejo Padelero Tunuyán").first()).toBeVisible();
});

for (const scheme of ["light", "dark"] as const) {
  test(`contraste AA en la portada, "Lo antes posible" y las tarjetas (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto(HOME);
    const cover = page.getByTestId("portada");
    expect(await contrastOf(cover.getByRole("heading", { level: 1 }))).toBeGreaterThanOrEqual(4.5);
    const soon = cover.getByTestId("lo-antes-posible");
    for (const span of await soon.locator("span span").all()) {
      expect(await contrastOf(span)).toBeGreaterThanOrEqual(4.5);
    }
    for (const card of await page.getByTestId("deporte").all()) {
      for (const span of await card.locator("span").all()) {
        expect(await contrastOf(span)).toBeGreaterThanOrEqual(4.5);
      }
    }
    expect(await contrastOf(page.getByTestId("donde"))).toBeGreaterThanOrEqual(4.5);
    for (const c of await page.getByTestId("hora-chip").all()) expect(await contrastOf(c.locator("span").first())).toBeGreaterThanOrEqual(4.5);
    expect(await contrastOf(page.getByTestId("hora-otra").locator("span").first())).toBeGreaterThanOrEqual(4.5);
    for (const t of await page.getByTestId("libres").all()) {
      expect(await contrastOf(t)).toBeGreaterThanOrEqual(4.5);
    }
  });
}

test("portadas sin foto: la del inicio es la tarjeta de cancha (azul pádel, líneas blancas al 60%); la del complejo, en oscuro cancha crema con líneas verdes", async ({ page }) => {
  const lines = async (url: string, testId: string) => page.goto(url).then(() =>
    page.getByTestId(testId).locator("svg.court-lines").evaluate((s) => [getComputedStyle(s).color, getComputedStyle(s).opacity]));
  const bg = (testId: string) => page.getByTestId(testId).evaluate((el) => getComputedStyle(el).backgroundColor);
  await page.emulateMedia({ colorScheme: "dark" });
  expect(await lines(`${HOME}&_now=${NOW}`, "portada")).toEqual(["rgba(255, 255, 255, 0.6)", "1"]);
  expect(await bg("portada")).toBe("rgb(42, 95, 158)");
  expect(await lines(`${VENUE_PATH}?_now=${NOW}`, "portada-complejo")).toEqual(["rgb(20, 82, 63)", "0.3"]);
  expect(await bg("portada-complejo")).toBe("rgb(246, 243, 234)");
  await page.emulateMedia({ colorScheme: "light" });
  expect(await lines(`${HOME}&_now=${NOW}`, "portada")).toEqual(["rgba(255, 255, 255, 0.6)", "1"]);
  expect(await bg("portada")).toBe("rgb(46, 109, 180)");
  expect(await lines(`${VENUE_PATH}?_now=${NOW}`, "portada-complejo")).toEqual(["rgb(246, 243, 234)", "0.16"]);
});