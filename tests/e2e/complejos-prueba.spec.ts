/**
 * Complejos de prueba (040: venues.is_test).
 * El servidor de Playwright prende SHOW_TEST_VENUES=1, así que en el inicio y
 * la lista se siguen viendo (lo que se oculta en producción lo cubren
 * tests/unit/test-venues.test.ts y tests/integration/test-venues.test.ts).
 * Acá: la página directa y /reservar del complejo de prueba andan igual y
 * llevan noindex; el panel del dueño lo sigue mostrando.
 * Sin la 040 aplicada, los chequeos de noindex se saltean.
 */
import { test, expect } from "@playwright/test";
import { collectPageErrors, nextWeekday, serviceHeaders, slotParams, SUPABASE_URL, VENUE_ID, VENUE_PATH, COURT_ID } from "./helpers";

async function has040(request: import("@playwright/test").APIRequestContext): Promise<boolean> {
  const res = await request.get(`${SUPABASE_URL}/rest/v1/venues?select=is_test&id=eq.${VENUE_ID}`, { headers: serviceHeaders() });
  return res.ok();
}

test("la página directa del complejo de prueba anda y lleva noindex", async ({ page, request }) => {
  const errors = collectPageErrors(page);
  const res = await page.goto(VENUE_PATH);
  expect(res?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  expect(errors).toEqual([]);

  test.skip(!(await has040(request)), "sin la 040");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
});

test("/reservar del complejo de prueba anda y lleva noindex", async ({ page, request }) => {
  const day = nextWeekday(3, 7);
  const p = slotParams(day, 8, 90);
  const res = await page.goto(`${VENUE_PATH}/reservar?cancha=${COURT_ID}&inicio=${encodeURIComponent(p.inicio)}&fin=${encodeURIComponent(p.fin)}&fecha=${day}`);
  expect(res?.status()).toBe(200);

  test.skip(!(await has040(request)), "sin la 040");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
});

test("el panel del dueño sigue mostrando el complejo de prueba", async ({ page }) => {
  const res = await page.goto(`/panel/complejos/${VENUE_ID}/agenda`);
  expect(res?.status()).toBe(200);
  await expect(page).toHaveURL(new RegExp(`/panel/complejos/${VENUE_ID}/agenda`));
  await expect(page.getByText("Complejo Padelero Tunuyán").filter({ visible: true }).first()).toBeVisible();
});
