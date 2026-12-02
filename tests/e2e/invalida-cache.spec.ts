/**
 * Rama rendimiento: el dueño bloquea un horario y la página pública deja de
 * mostrarlo libre AL TOQUE (sin esperar los 20 s de la caché), tanto la
 * pre-armada (ISR) como la de ?fecha=. Solo tiene sentido con la caché
 * prendida, o sea contra un build de producción (en dev no hay caché):
 *   pnpm build && pnpm start -p 3001
 *   PROD_CHECK=1 pnpm test:e2e --workers=1 tests/e2e/invalida-cache.spec.ts
 * Sin PROD_CHECK se saltea. Borra el bloqueo que crea.
 */
import path from "path";
import { test, expect } from "@playwright/test";
import { SUPABASE_URL, VENUE_ID, VENUE_PATH, serviceHeaders, userCookies, OWNER_EMAIL } from "./helpers";

process.loadEnvFile(path.join(__dirname, "../../.env.local"));

const NOTE = "E2E invalida cache";

test.skip(!process.env.PROD_CHECK, "solo contra un build de producción (PROD_CHECK=1)");

test("bloquear un horario lo saca de la página pública al toque (ISR y ?fecha=)", async ({ browser, request }) => {
  const D = new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10); // hoy en Mendoza
  const START_UTC = `${D}T23:00:00.000Z`; // 20:00 Mendoza
  const slot = `inicio=${START_UTC}`;
  const pages = [VENUE_PATH, `${VENUE_PATH}?fecha=${D}`];
  const has = async (url: string) => (await (await request.get(url)).text()).includes(slot);

  // Antes: libre en las dos (y la pre-armada queda guardada)
  for (const u of pages) { expect(await has(u), `antes ${u}`).toBe(true); expect(await has(u)).toBe(true); }

  const { cookies } = await userCookies(OWNER_EMAIL);
  const ctx = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  await ctx.addCookies(cookies);
  const page = await ctx.newPage();
  try {
    await page.goto(`/panel/complejos/${VENUE_ID}/agenda?fecha=${D}`);
    await page.getByRole("button", { name: /nuevo turno/i }).click();
    await page.getByRole("dialog", { name: "Nuevo turno" }).getByRole("radio", { name: "Bloquear horario" }).click();
    await page.locator('input[name="start"]').fill(`${D}T20:00`);
    await page.locator('input[name="end"]').fill(`${D}T21:30`);
    await page.locator('input[name="note"]').fill(NOTE);
    await page.getByRole("button", { name: /guardar bloqueo/i }).click();
    await expect(page.getByText(NOTE)).toBeVisible({ timeout: 12_000 });
    const t0 = Date.now();

    // Después: ocupado en las dos, enseguida (sin esperar los 20 s)
    for (const u of pages) expect(await has(u), `después ${u}`).toBe(false);
    console.log(`desapareció en ${Date.now() - t0} ms (la caché dura 20 s)`);
  } finally {
    await request.delete(`${SUPABASE_URL}/rest/v1/bookings?venue_id=eq.${VENUE_ID}&customer_name=eq.${encodeURIComponent(NOTE)}`, { headers: serviceHeaders() });
    await ctx.close();
  }
});
