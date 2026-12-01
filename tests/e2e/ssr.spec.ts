/**
 * La página del complejo con un turno elegido (?cancha=&inicio=, desde el inicio
 * o la lista) arranca con la hoja de reserva abierta. El servidor no puede usar
 * `document` (antes: "ReferenceError: document is not defined" en producción).
 * Solo mira: no reserva nada.
 */
import { test, expect } from "@playwright/test";
import { VENUE_PATH, nextWeekday } from "./helpers";

test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

const FECHA = nextWeekday(2, 33); // martes, 33+ días: sin reservas de otros tests

async function chosenSlotUrl(page: import("@playwright/test").Page) {
  await page.goto(`${VENUE_PATH}?fecha=${FECHA}`);
  const href = await page.locator('a[href*="/reservar?"]').first().getAttribute("href");
  expect(href, "hay un turno libre ese día").toBeTruthy();
  const q = new URL(href!, "http://x").searchParams;
  return `${VENUE_PATH}?fecha=${FECHA}&cancha=${q.get("cancha")}&inicio=${encodeURIComponent(q.get("inicio")!)}`;
}

test("con un turno elegido, el servidor arma la página sin errores y la hoja abre", async ({ page, request }) => {
  const url = await chosenSlotUrl(page);

  // HTML del servidor: sin el error y sin caer a "render en el cliente"
  const res = await request.get(url);
  expect(res.status()).toBe(200);
  const html = await res.text();
  expect(html).not.toContain("document is not defined");
  expect(html).not.toMatch(/data-dgst=|BAILOUT_TO_CLIENT_SIDE_RENDERING/);

  // En el navegador: la hoja abierta con ese turno, sin errores
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error" && /document is not defined|server rendering errored|Switched to client rendering/i.test(m.text())) errors.push(m.text()); });
  await page.goto(url);
  await expect(page.getByTestId("hoja-reserva")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(1);
  expect(errors).toEqual([]);
});
