/**
 * Rama panel-stock:
 *  - Barra del panel (Agenda · Stock · Torneos · Caja · Más): abajo en el
 *    celular (panel-movil.spec) y a la izquierda en la compu (acá).
 *  - Torneos "Próximamente"; "Cobros y suscripción" separado de "Mi complejo".
 *  - Stock y venta en la misma pantalla, Caja, Equipo y extras al reservar:
 *    necesitan la 032. Mientras no esté aplicada, se verifica el aviso y los
 *    flujos se saltean.
 * Toca solo el complejo de prueba. Al final borra los productos "E2E*", sus
 * ventas y movimientos, las invitaciones de prueba y las reservas "E2E Stock*".
 */
import path from "path";
import { test, expect, type APIRequestContext, type Browser, type Page } from "@playwright/test";
import {
  VENUE_ID, VENUE_PATH, SUPABASE_URL, serviceHeaders, nextWeekday,
  deleteTestBookings, deleteTestOutboxRows, clearTestRateLimits,
} from "./helpers";

process.loadEnvFile(path.join(__dirname, "../../.env.local"));
test.describe.configure({ mode: "serial" });

const PANEL = `/panel/complejos/${VENUE_ID}`;
const INVITE = "e2e-encargado@turnazo.test";
const FECHA = nextWeekday(5, 16); // viernes, 16+ días: no choca con otros archivos
const NAME = "E2E Stock Extra";
const PHONE = "2622000777";
let has032 = false;

const rest = (q: string) => `${SUPABASE_URL}/rest/v1/${q}`;

async function cleanup(request: APIRequestContext) {
  if (has032) {
    const prods = (await (await request.get(rest(`products?venue_id=eq.${VENUE_ID}&name=like.E2E*&select=id`), { headers: serviceHeaders() })).json()) as { id: string }[];
    const ids = prods.map((p) => p.id);
    if (ids.length) {
      const items = (await (await request.get(rest(`sale_items?product_id=in.(${ids.join(",")})&select=sale_id`), { headers: serviceHeaders() })).json()) as { sale_id: string }[];
      const sales = [...new Set(items.map((i) => i.sale_id))];
      await request.delete(rest(`stock_movements?product_id=in.(${ids.join(",")})`), { headers: serviceHeaders() });
      if (sales.length) {
        await request.delete(rest(`sale_items?sale_id=in.(${sales.join(",")})`), { headers: serviceHeaders() });
        await request.delete(rest(`sales?id=in.(${sales.join(",")})`), { headers: serviceHeaders() });
      }
      await request.delete(rest(`products?id=in.(${ids.join(",")})`), { headers: serviceHeaders() });
    }
    await request.delete(rest(`venue_invites?venue_id=eq.${VENUE_ID}&email=eq.${INVITE}`), { headers: serviceHeaders() });
    await request.patch(rest(`venues?id=eq.${VENUE_ID}`), { headers: serviceHeaders(), data: { extras_payment: "complejo" } });
  }
  await deleteTestBookings(request, ["E2E Stock*"]);
  await deleteTestOutboxRows(request);
}

test.beforeAll(async ({ request }) => {
  const res = await request.get(rest("venue_members?select=venue_id&limit=1"), { headers: serviceHeaders() });
  has032 = res.ok();
  await clearTestRateLimits();
  await cleanup(request);
});

test.afterAll(async ({ request }) => {
  await cleanup(request);
});

// ---------------------------------------------------------------------------
// Barra y secciones (no necesitan la 032)
// ---------------------------------------------------------------------------

test("en la compu la barra va a la izquierda: Agenda, Stock, Torneos, Caja y lo de 'Más'", async ({ page }) => {
  await page.goto(`${PANEL}/agenda`);
  const side = page.getByTestId("lateral-panel");
  await expect(side).toBeVisible();
  await expect(page.getByTestId("barra-panel")).toBeHidden();
  const box = (await side.boundingBox())!;
  expect(box.x).toBeLessThan(10);
  for (const name of ["Agenda", "Stock", "Torneos", "Caja", "Canchas y precios", "Equipo", "Mi complejo", "Cobros y suscripción", "Teléfonos bloqueados"]) {
    await expect(side.getByRole("link", { name, exact: true })).toBeVisible();
  }
  await expect(side.getByRole("link", { name: "Agenda", exact: true })).toHaveAttribute("aria-current", "page");
  await side.getByRole("link", { name: "Caja", exact: true }).click();
  await page.waitForURL(/\/caja$/);
  await expect(side.getByRole("link", { name: "Caja", exact: true })).toHaveAttribute("aria-current", "page");
});

test("Torneos abre su sección (sin la 033: Próximamente; ver torneos.spec)", async ({ page }) => {
  await page.goto(`${PANEL}/torneos`);
  await expect(page.getByTestId("torneos")).toBeVisible();
});

test("Cobros y suscripción tiene Mercado Pago, señas y cancelaciones; Mi complejo ya no", async ({ page }) => {
  await page.goto(`${PANEL}/cobros`);
  await expect(page.getByRole("heading", { name: "Cobros y suscripción" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Cobro de reservas" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Cancelaciones" })).toBeVisible();
  await expect(page.getByTestId("link-suscripcion")).toBeVisible();
  await expect(page.getByTestId("extras-pago")).toHaveCount(has032 ? 1 : 0);

  await page.goto(PANEL);
  await expect(page.getByRole("heading", { name: "Mi complejo" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Cobro de reservas" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Cancelaciones" })).toHaveCount(0);
  await page.getByTestId("link-cobros").click();
  await page.waitForURL(/\/cobros$/);
});

test("sin la 032: Stock, Caja y Equipo avisan y no rompen", async ({ page }) => {
  test.skip(has032, "032 aplicada");
  for (const s of ["stock", "caja", "equipo"]) {
    await page.goto(`${PANEL}/${s}`);
    await expect(page.getByTestId("falta-032")).toBeVisible();
  }
});

// ---------------------------------------------------------------------------
// Con la 032
// ---------------------------------------------------------------------------

async function newProduct(page: Page, name: string, price: string, opts: { plus?: number; always?: boolean; app?: boolean } = {}) {
  await page.getByTestId("nuevo-producto").click();
  const sheet = page.getByTestId("hoja-producto");
  await expect(sheet).toBeVisible();
  await sheet.getByTestId("producto-nombre").fill(name);
  await sheet.getByTestId("producto-precio").fill(price);
  if (opts.always) await sheet.getByTestId("siempre-hay").check();
  else if (opts.plus) await sheet.getByTestId(`mas-${opts.plus}`).click();
  if (opts.app) await sheet.getByTestId("mostrar-en-app").check();
  await sheet.getByTestId("guardar-producto").click();
  await expect(sheet).toBeHidden();
  await expect(page.getByTestId("producto").filter({ hasText: name })).toBeVisible();
}

test("stock: cargar con +12, vender dos, cobrar y deshacer", async ({ page }) => {
  test.skip(!has032, "032 sin aplicar");
  await page.goto(`${PANEL}/stock`);
  // Debajo del título, para qué sirve
  await expect(page.getByTestId("stock-aclaracion")).toHaveText("Para registrar lo que vendés en el mostrador (bebidas, alquiler de paletas, etc.) y que quede en la caja.");
  await newProduct(page, "E2E Agua", "$ 1.500", { plus: 12, app: true });
  await newProduct(page, "E2E Paleta", "3000", { always: true });

  const agua = page.getByTestId("producto").filter({ hasText: "E2E Agua" });
  await expect(agua).toContainText("quedan 12");
  await expect(page.getByTestId("producto").filter({ hasText: "E2E Paleta" })).toContainText("siempre hay");

  // Buscador
  await page.getByTestId("buscar-producto").fill("paleta");
  await expect(page.getByTestId("producto")).toHaveCount(1);
  await page.getByTestId("buscar-producto").fill("");

  await agua.getByTestId("vender").click();
  await agua.getByTestId("vender").click();
  const cuenta = page.getByTestId("cuenta");
  await expect(cuenta.getByTestId("total")).toHaveText("$3.000");
  await cuenta.getByTestId("cobrar").click();
  const aviso = page.getByTestId("aviso-deshacer");
  await expect(aviso).toContainText("Cobrado $3.000");
  await expect(agua).toContainText("quedan 10");

  await aviso.getByRole("button", { name: "Deshacer" }).click();
  await expect(page.getByTestId("aviso-deshacer")).toContainText("Venta deshecha");
  await expect(agua).toContainText("quedan 12");
});

test("stock: 'Quedan pocas' y editar con − / +", async ({ page }) => {
  test.skip(!has032, "032 sin aplicar");
  await page.goto(`${PANEL}/stock`);
  await page.getByTestId("producto").filter({ hasText: "E2E Agua" }).getByTestId("editar-producto").click();
  const sheet = page.getByTestId("hoja-producto");
  await sheet.getByTestId("producto-cantidad").fill("3");
  await sheet.getByRole("button", { name: "Uno menos" }).click();
  await expect(sheet.getByTestId("producto-cantidad")).toHaveValue("2");
  await sheet.getByTestId("guardar-producto").click();
  await expect(page.getByTestId("quedan-pocas")).toContainText("E2E Agua (2)");
  // vuelve a 12 para lo que sigue
  await page.getByTestId("producto").filter({ hasText: "E2E Agua" }).getByTestId("editar-producto").click();
  await sheet.getByTestId("mas-6").click();
  await sheet.getByRole("button", { name: "Uno más" }).click();
  await sheet.getByRole("button", { name: "Uno más" }).click();
  await sheet.getByRole("button", { name: "Uno más" }).click();
  await sheet.getByRole("button", { name: "Uno más" }).click();
  await expect(sheet.getByTestId("producto-cantidad")).toHaveValue("12");
  await sheet.getByTestId("guardar-producto").click();
  await expect(page.getByTestId("quedan-pocas")).toHaveCount(0);
});

test("stock: borrar con Deshacer, sin '¿Está seguro?'", async ({ page }) => {
  test.skip(!has032, "032 sin aplicar");
  await page.goto(`${PANEL}/stock`);
  await page.getByTestId("producto").filter({ hasText: "E2E Paleta" }).getByTestId("editar-producto").click();
  await page.getByTestId("borrar-producto").click();
  await expect(page.getByTestId("producto").filter({ hasText: "E2E Paleta" })).toHaveCount(0);
  await page.getByTestId("aviso-deshacer").getByRole("button", { name: "Deshacer" }).click();
  await expect(page.getByTestId("producto").filter({ hasText: "E2E Paleta" })).toBeVisible();
});

test("caja: la venta entra a Kiosco con quién la cargó, y se descarga el Excel", async ({ page }) => {
  test.skip(!has032, "032 sin aplicar");
  await page.goto(`${PANEL}/stock`);
  const paleta = page.getByTestId("producto").filter({ hasText: "E2E Paleta" });
  await paleta.getByTestId("vender").click();
  // Forma de pago: tres botones a la vista
  await expect(page.getByTestId("forma-de-pago").getByRole("radio")).toHaveText(["Efectivo", "Transferencia", "A la cuenta"]);
  await expect(page.getByTestId("pago-efectivo")).toHaveAttribute("aria-checked", "true");
  await page.getByTestId("pago-transferencia").click();
  await expect(page.getByTestId("pago-transferencia")).toHaveAttribute("aria-checked", "true");
  await page.getByTestId("cobrar").click();
  await expect(page.getByTestId("aviso-deshacer")).toContainText("Cobrado $3.000");

  await page.goto(`${PANEL}/caja`);
  const fila = page.getByTestId("caja-fila").filter({ hasText: "1 E2E Paleta" });
  await expect(fila).toContainText("Transferencia");
  await expect(fila).toContainText("Vos");
  await expect(fila).toContainText("$3.000");
  for (const k of ["semana", "mes"]) {
    await page.getByTestId(`rango-${k}`).click();
    await expect(page.getByTestId("caja-fila").filter({ hasText: "1 E2E Paleta" })).toBeVisible();
  }

  const download = page.waitForEvent("download");
  await page.getByTestId("descargar-excel").click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^caja-.*\.xlsx$/);
});

test("equipo: invitar por mail, avisar y cancelar la invitación", async ({ page }) => {
  test.skip(!has032, "032 sin aplicar");
  await page.goto(`${PANEL}/equipo`);
  await expect(page.getByTestId("miembro").filter({ hasText: "Dueño" })).toBeVisible();
  await expect(page.getByTestId("que-puede")).toContainText("Encargado");
  await page.getByTestId("invitar").click();
  await page.getByTestId("invitar-mail").fill(INVITE);
  await page.getByTestId("invitar-enviar").click();
  const ok = page.getByTestId("invitado");
  await expect(ok).toContainText(INVITE);
  await expect(ok.getByTestId("avisar-mail")).toHaveAttribute("href", new RegExp(`^mailto:${INVITE}`));
  await expect(ok.getByTestId("avisar-whatsapp")).toHaveAttribute("href", /^https:\/\/wa\.me\/\?text=/);

  await page.goto(`${PANEL}/equipo`);
  const inv = page.getByTestId("invitacion").filter({ hasText: INVITE });
  await expect(inv).toContainText("Pendiente");
  // El mail completo, en su propio renglón (sin "…")
  await expect(inv.getByTestId("invitacion-mail")).toHaveText(INVITE);
  expect(await inv.getByTestId("invitacion-mail").evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true);
  await inv.getByTestId("cancelar-invitacion").click();
  await expect(page.getByTestId("invitacion").filter({ hasText: INVITE })).toHaveCount(0);
});

async function player(browser: Browser): Promise<Page> {
  const ctx = await browser.newContext({ storageState: { cookies: [], origins: [] }, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  return ctx.newPage();
}

test("el jugador suma extras al reservar: se descuentan del stock y se ven en Mi turno", async ({ browser, request }) => {
  test.skip(!has032, "032 sin aplicar");
  const stockOf = async () => ((await (await request.get(rest(`products?venue_id=eq.${VENUE_ID}&name=eq.E2E Agua&select=stock`), { headers: serviceHeaders() })).json()) as { stock: number }[])[0]?.stock;
  const before = await stockOf();

  const page = await player(browser);
  await page.addInitScript((m) => localStorage.setItem("turnazo-jugador", JSON.stringify(m)), { nombre: NAME, celular: PHONE });
  await page.goto(`${VENUE_PATH}?fecha=${FECHA}`);
  await page.locator("section").first().getByTestId("slot-free").first().click();
  await page.getByTestId("barra-reservar").getByRole("button", { name: "Reservar" }).click();
  const sheet = page.getByRole("dialog");
  const extras = sheet.getByTestId("extras");
  await expect(extras).toContainText("¿Sumás algo?");
  // Solo lo marcado para la app: la paleta no
  await expect(extras.getByTestId("extra").filter({ hasText: "E2E Agua" })).toBeVisible();
  await expect(extras.getByTestId("extra").filter({ hasText: "E2E Paleta" })).toHaveCount(0);
  await extras.getByTestId("extra").filter({ hasText: "E2E Agua" }).getByTestId("extra-sumar").click();
  await extras.getByTestId("extra").filter({ hasText: "E2E Agua" }).getByTestId("extra-sumar").click();
  await expect(extras.getByTestId("extras-total")).toContainText("extras $3.000");
  await expect(extras.getByTestId("extras-como-se-paga")).toContainText("en el complejo");

  await sheet.getByRole("radio", { name: /pagar en el lugar|en el complejo/i }).check().catch(() => {});
  const nav = page.waitForURL(/\/turnos\//, { timeout: 25_000 });
  await sheet.getByRole("button", { name: "Confirmar reserva" }).click();
  await nav;
  await expect(page.getByTestId("mi-turno-extras")).toContainText("2 × E2E Agua");
  expect(await stockOf()).toBe(before - 2);
  await page.context().close();
});
