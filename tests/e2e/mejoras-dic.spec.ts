/**
 * Rama mejoras-dic (lo que no necesita migraciones):
 *  1. Superadmin sin complejos: su propia barra (Complejos · Suscripciones ·
 *     Ver la web · Salir), nunca la del dueño vacía ni "Crear complejo".
 *  2. "Entrar" en la barra pública; /login ↔ /registro; /registro elige
 *     "Quiero reservar" o "Tengo un complejo".
 *  3. Esqueletos de carga en el panel (en la web pública no: tiene que andar sin JS).
 *  6. Clases: el ícono del deporte de la cancha.
 * No crea datos (el superadmin y el dueño de prueba ya existen).
 */
import path from "path";
import { test, expect, type Browser } from "@playwright/test";
import { VENUE_ID, superadminCookies } from "./helpers";

process.loadEnvFile(path.join(__dirname, "../../.env.local"));

async function adminPage(browser: Browser, mobile = true) {
  const { cookies } = await superadminCookies();
  const ctx = await browser.newContext({
    storageState: { cookies: [], origins: [] },
    ...(mobile ? { viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true } : {}),
  });
  await ctx.addCookies(cookies);
  return { ctx, page: await ctx.newPage() };
}

test("superadmin en el celular: su barra (Complejos · Suscripciones · Ver la web · Salir), sin la del dueño ni 'Crear complejo'", async ({ browser }) => {
  const { ctx, page } = await adminPage(browser);
  await page.goto("/admin");
  await expect(page.getByTestId("barra-admin")).toBeVisible();
  await expect(page.getByTestId("barra-panel")).toHaveCount(0);
  await expect(page.getByText(/crear (el primero|complejo|uno)/i)).toHaveCount(0);
  const labels = await page.getByTestId("barra-admin").locator("a, button").allInnerTexts();
  expect(labels.map((l) => l.trim())).toEqual(["Complejos", "Suscripciones", "Ver la web", "Salir"]);
  // Cada botón lleva a su lugar (y es de 44 px o más)
  for (const b of await page.getByTestId("barra-admin").locator("a, button").all()) {
    expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }
  // (dispatchEvent: en desarrollo el botón de Next tapa la esquina de la barra)
  await page.getByTestId("admin-barra-suscripciones").dispatchEvent("click");
  await expect(page).toHaveURL(/\/admin\/suscripciones$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Suscripciones");
  await expect(page.getByTestId("admin-barra-suscripciones")).toHaveAttribute("aria-current", "page");
  await page.getByTestId("admin-barra-complejos").dispatchEvent("click");
  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.getByTestId("resumen")).toBeVisible();
  // El panel del dueño lo manda a su sección (no tiene complejos)
  await page.goto("/panel/agenda");
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto("/panel/complejos");
  await expect(page).toHaveURL(/\/admin$/);
  await ctx.close();
});

test("superadmin en la compu: barra a la izquierda con lo mismo y su mail", async ({ browser }) => {
  const { ctx, page } = await adminPage(browser, false);
  await page.goto("/admin");
  const side = page.getByTestId("lateral-admin");
  await expect(side).toBeVisible();
  await expect(side.getByRole("link", { name: "Suscripciones" })).toBeVisible();
  await expect(side).toContainText("superadmin@turnazo.test");
  await expect(page.getByTestId("lateral-panel")).toHaveCount(0);
  await ctx.close();
});

test("barra pública: 'Entrar' al lado de Claro/Oscuro sin sesión, a 375 px sin cortarse", async ({ browser }) => {
  const ctx = await browser.newContext({ storageState: { cookies: [], origins: [] }, viewport: { width: 375, height: 812 } });
  const page = await ctx.newPage();
  await page.goto("/?localidad=tunuyan&deporte=padel");
  const entrar = page.getByTestId("entrar");
  await expect(entrar).toHaveText("Entrar");
  await page.evaluate(() => document.fonts.ready); // con la letra de la página (la de respaldo es más ancha)
  const t = (await page.getByTestId("theme-toggle").boundingBox())!;
  const e = (await entrar.boundingBox())!;
  expect(e.x).toBeGreaterThan(t.x);
  expect(Math.abs(e.y - t.y)).toBeLessThan(2);
  expect(e.x + e.width).toBeLessThanOrEqual(375);
  expect(e.height).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  await entrar.click();
  await expect(page).toHaveURL(/\/login$/);
  await page.getByTestId("crear-cuenta").click();
  await expect(page).toHaveURL(/\/registro$/);
  await expect(page.getByTestId("registro-elegir")).toBeVisible();
  await page.getByTestId("ya-tengo-cuenta").click();
  await expect(page).toHaveURL(/\/login$/);
  await ctx.close();
});

test("con sesión de dueño: el ícono de la cuenta con 'Mi panel' y 'Salir'", async ({ page }) => {
  await page.goto("/?localidad=tunuyan&deporte=padel");
  await expect(page.getByTestId("entrar")).toHaveCount(0);
  await page.getByTestId("cuenta").click();
  await expect(page.getByTestId("cuenta-principal")).toHaveText("Mi panel");
  await expect(page.getByTestId("cuenta-salir")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("cuenta-menu")).toHaveCount(0);
  await page.getByTestId("cuenta").click();
  await page.getByTestId("cuenta-principal").click();
  await expect(page).toHaveURL(/\/panel\//);
});

test("/registro: primero 'Quiero reservar' o 'Tengo un complejo'; el de dueño es el alta de siempre", async ({ browser }) => {
  const ctx = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  const page = await ctx.newPage();
  await page.goto("/registro");
  await expect(page.getByTestId("quiero-reservar")).toContainText("Quiero reservar");
  await expect(page.getByTestId("tengo-complejo")).toContainText("Tengo un complejo");
  await page.getByTestId("tengo-complejo").click();
  await expect(page).toHaveURL(/tipo=complejo/);
  await expect(page.locator('input[name="email"]')).toBeVisible();
  await expect(page.locator('input[name="terms"]')).toHaveCount(1);
  await page.goto("/registro?tipo=jugador");
  // Cuenta de jugador (036): nombre, celular, email, contraseña y aceptación
  const form = page.getByTestId("registro-jugador");
  await expect(form).toBeVisible();
  for (const n of ["nombre", "telefono", "email", "password", "confirm", "terms"]) await expect(form.locator(`[name="${n}"]`)).toHaveCount(1);
  await expect(form.locator('a[href="/terminos#jugadores"]')).toHaveCount(1);
  await ctx.close();
});

test("esqueletos de carga: cada sección del panel tiene el suyo; la web pública no (tiene que andar sin JavaScript)", async () => {
  const fs = await import("fs");
  const root = path.join(__dirname, "../../src/app");
  expect(fs.existsSync(path.join(root, "admin/loading.tsx"))).toBe(true);
  // Los esqueletos del panel se comprueban navegando con latencia en la prueba siguiente.
  // Con un esqueleto, sin JavaScript la página se queda en el esqueleto (y un 404 sale con 200)
  for (const dir of ["(public)", "(public)/[locality]/[sport]", "(public)/[locality]/[sport]/[venue]", "(public)/[locality]/[sport]/[venue]/reservar"]) {
    expect(fs.existsSync(path.join(root, dir, "loading.tsx")), dir).toBe(false);
  }
});

test("sección del panel de un complejo ajeno: 404 de verdad (antes del esqueleto)", async ({ page }) => {
  const res = await page.goto("/panel/complejos/00000000-0000-0000-0000-0000000000aa/agenda");
  expect(res!.status()).toBe(404);
});

test("Stock: la aclaración de para qué sirve, debajo del título", async ({ page }) => {
  await page.goto(`/panel/complejos/${VENUE_ID}/stock`);
  const p = page.getByTestId("stock-aclaracion");
  test.skip((await p.count()) === 0 && (await page.getByText(/032/).count()) > 0, "032 sin aplicar");
  await expect(p).toHaveText("Para registrar lo que vendés en el mostrador (bebidas, alquiler de paletas, etc.) y que quede en la caja.");
  const h1 = (await page.getByRole("heading", { level: 1, name: "Stock" }).boundingBox())!;
  expect((await p.boundingBox())!.y).toBeGreaterThan(h1.y);
});

test("con red lenta la barra permanece y el esqueleto da paso a los datos", async ({page}) => {
  await page.setViewportSize({width:390, height:844});
  await page.goto("/panel/complejos/" + VENUE_ID + "/agenda");
  await page.getByTestId("resumen").waitFor();
  await page.route("**/stock?*", async route => {
    await new Promise(resolve => setTimeout(resolve, 850));
    await route.continue();
  });
  const bar = page.getByTestId("barra-panel");
  const before = await bar.elementHandle();
  await page.getByTestId("barra-stock").click();
  await expect(page.getByTestId("cargando")).toBeVisible();
  await expect(bar).toBeVisible();
  await expect(page.getByTestId("stock")).toBeVisible();
  await expect(page.getByTestId("cargando")).toHaveCount(0);
  expect(await before!.evaluate(el => el.isConnected)).toBe(true);
});
