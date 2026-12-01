/**
 * Legales: /terminos (jugadores y dueños) y /privacidad con fecha de última
 * actualización, datos del titular desde lib/legal-config.ts y sin la lista de
 * "datos a completar" del borrador; links en el pie; casilla obligatoria en el
 * registro de dueños (sin crear cuentas) y aviso en la hoja de reserva del
 * complejo de prueba (sin reservar). Claro y oscuro, y celular sin scroll horizontal.
 */
import { test, expect } from "@playwright/test";
import { VENUE_PATH, nextWeekday, contrastOf, waitIdle, collectPageErrors } from "./helpers";
import { LEGAL } from "../../src/lib/legal-config";

test.use({ storageState: { cookies: [], origins: [] } });

test("/terminos: dos secciones, fecha, titular y mail del archivo de configuración", async ({ page }) => {
  const errors = collectPageErrors(page);
  await page.goto("/terminos");
  await expect(page.getByRole("heading", { level: 1, name: "Términos y condiciones" })).toBeVisible();
  await expect(page.getByTestId("legal-actualizado")).toHaveText("Última actualización: 1 de diciembre de 2026");
  await expect(page.getByRole("heading", { level: 2, name: "Para jugadores" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: "Para dueños de complejos" })).toBeVisible();
  await expect(page.locator("#jugadores li")).toHaveCount(8);
  await expect(page.locator("#duenos li")).toHaveCount(9);
  await expect(page.getByTestId("legal-titular")).toContainText(`${LEGAL.titular}, CUIT ${LEGAL.cuit}, ${LEGAL.domicilio}, Tunuyán, Mendoza`);
  await expect(page.locator("#duenos")).toContainText("$40.000 por mes");
  await expect(page.locator("#duenos")).toContainText(LEGAL.mail);
  // Nada del borrador interno
  await expect(page.getByText(/Datos a completar|No es asesoramiento legal|AAIP/)).toHaveCount(0);
  // Índice: salta a la sección de dueños
  await page.getByRole("link", { name: "Para dueños de complejos" }).click();
  await expect(page).toHaveURL(/#duenos$/);
  expect(errors).toEqual([]);
});

test("/privacidad: datos, derechos y responsable", async ({ page }) => {
  await page.goto("/privacidad");
  await expect(page.getByRole("heading", { level: 1, name: "Política de privacidad" })).toBeVisible();
  await expect(page.getByTestId("legal-actualizado")).toContainText("1 de diciembre de 2026");
  await expect(page.getByTestId("privacidad-datos").locator("li")).toHaveCount(3);
  await expect(page.getByText("Ley 25.326")).toBeVisible();
  await expect(page.getByTestId("legal-titular")).toContainText(LEGAL.titular);
  await expect(page.getByText(/Datos a completar|\[ \]/)).toHaveCount(0);
});

test("pie de página: links a las dos páginas desde el inicio", async ({ page }) => {
  await page.goto("/");
  const pie = page.getByTestId("pie");
  await pie.getByRole("link", { name: "Términos y condiciones" }).click();
  await expect(page).toHaveURL(/\/terminos$/);
  await page.getByTestId("pie").getByRole("link", { name: "Política de privacidad" }).click();
  await expect(page).toHaveURL(/\/privacidad$/);
});

for (const scheme of ["light", "dark"] as const) {
  test(`legales en ${scheme === "light" ? "claro" : "oscuro"} y en el celular: se leen y no hay scroll horizontal`, async ({ browser }) => {
    const ctx = await browser.newContext({ colorScheme: scheme, viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true });
    const page = await ctx.newPage();
    for (const path of ["/terminos", "/privacidad"]) {
      await page.goto(path);
      await waitIdle(page);
      expect(await contrastOf(page.getByRole("heading", { level: 1 }))).toBeGreaterThanOrEqual(4.5);
      expect(await contrastOf(page.getByTestId("legal-actualizado"))).toBeGreaterThanOrEqual(4.5);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow).toBeLessThanOrEqual(0);
    }
    expect(await contrastOf(page.getByTestId("pie").getByRole("link").first())).toBeGreaterThanOrEqual(4.5);
    await ctx.close();
  });
}

test("registro de dueños: casilla obligatoria con links; el servidor también la exige", async ({ page }) => {
  await page.goto("/registro?tipo=complejo");
  const box = page.getByTestId("acepto-terminos");
  await expect(box).not.toBeChecked();
  await expect(box).toHaveAttribute("required", "");
  await expect(page.getByRole("link", { name: "términos para dueños" })).toHaveAttribute("href", "/terminos#duenos");
  await expect(page.getByRole("link", { name: "política de privacidad" })).toHaveAttribute("href", "/privacidad");

  // Sin la casilla, el navegador no deja enviar
  await page.getByLabel("Email").fill("e2e-legales@turnazo.test");
  await page.getByLabel("Contraseña", { exact: true }).fill("ClaveSegura123");
  await page.getByLabel("Repetir contraseña").fill("ClaveSegura123");
  await page.getByRole("button", { name: "Crear cuenta" }).click();
  await expect(page).toHaveURL(/\/registro\?tipo=complejo$/);
  expect(await box.evaluate((el: HTMLInputElement) => el.validity.valueMissing)).toBe(true);

  // Aunque se saque el "required", el servidor responde con el error en el campo (no crea la cuenta)
  await box.evaluate((el) => el.removeAttribute("required"));
  await page.getByRole("button", { name: "Crear cuenta" }).click();
  await expect(page.getByTestId("terms-error")).toHaveText("Para crear la cuenta tenés que aceptar los términos y la política de privacidad.");
});

test("hoja de reserva: aviso de términos y privacidad con links, sin casilla", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${VENUE_PATH}?fecha=${nextWeekday(5, 22)}`);
  await page.locator("section").first().getByTestId("slot-free").first().click();
  await page.getByTestId("barra-reservar").getByRole("button", { name: "Reservar" }).click();
  const sheet = page.getByRole("dialog");
  const legal = sheet.getByTestId("reserva-legales");
  await expect(legal).toHaveText("Al reservar aceptás los términos y la política de privacidad.");
  await expect(legal.getByRole("link", { name: "términos" })).toHaveAttribute("href", "/terminos#jugadores");
  await expect(legal.getByRole("link", { name: "política de privacidad" })).toHaveAttribute("href", "/privacidad");
  await expect(legal.getByRole("link", { name: "términos" })).toHaveAttribute("target", "_blank");
  await expect(sheet.getByRole("checkbox")).toHaveCount(0);
});

test("datos completos: sin corchetes, sin localidad repetida y el mail es link", async ({ page }) => {
  for (const path of ["/terminos", "/privacidad"]) {
    await page.goto(path);
    const text = await page.getByTestId("legal").innerText();
    expect(text).not.toMatch(/\[[^\]]*\]/);
    expect(text.match(/Tunuyán, Mendoza/g)?.length).toBe(1);
    const mails = page.getByTestId("legal-mail");
    expect(await mails.count()).toBeGreaterThan(0);
    for (const m of await mails.all()) await expect(m).toHaveAttribute("href", `mailto:${LEGAL.mail}`);
  }
});
