/**
 * Rama torneos (033): torneos, inscriptos, ranking, clases y lo que ve el jugador.
 *  - Sin la 033: Torneos muestra "Próximamente", el complejo y el inicio andan
 *    igual y /torneos dice que no hay. Los flujos se saltean.
 *  - Con la 033: crear torneo (categorías seguidas), anotar pareja, Pagó → Caja
 *    "Torneo", el jugador se anota desde el día dorado, mover de categoría,
 *    ranking (panel y público), clase (bloquea la cancha, tarjeta azul y
 *    mensaje al profe) y el aviso al entrar (✕ y no vuelve).
 * Toca solo el complejo de prueba. Al final borra los torneos, duplas, jugadores
 * y clases "E2E*" y los bloqueos que crearon las clases.
 */
import path from "path";
import { test, expect, type APIRequestContext } from "@playwright/test";
import {
  VENUE_ID, VENUE_PATH, COURT_ID, SUPABASE_URL, serviceHeaders, nextWeekday, clearTestRateLimits, deleteTestOutboxRows,
} from "./helpers";

process.loadEnvFile(path.join(__dirname, "../../.env.local"));
test.describe.configure({ mode: "serial" });

const PANEL = `/panel/complejos/${VENUE_ID}`;
const T_DATE = nextWeekday(6, 23);    // sábado, 23+ días
const C_DATE = nextWeekday(0, 9);     // domingo, 9+ días (las clases van los domingos)
const T_NAME = "E2E Torneo Verano";
const C_NAME = "E2E Clase de 4ª";
const R_NAME = "E2E Jugador Ranking";
let has033 = false;

const rest = (q: string) => `${SUPABASE_URL}/rest/v1/${q}`;
const json = async <T,>(request: APIRequestContext, q: string) =>
  (await (await request.get(rest(q), { headers: serviceHeaders() })).json()) as T;

async function cleanup(request: APIRequestContext) {
  if (!has033) return;
  const ts = await json<{ id: string }[]>(request, `tournaments?venue_id=eq.${VENUE_ID}&name=like.E2E*&select=id`);
  if (ts.length) {
    const ids = ts.map((t) => t.id).join(",");
    await request.delete(rest(`tournament_teams?tournament_id=in.(${ids})`), { headers: serviceHeaders() });
    await request.delete(rest(`tournaments?id=in.(${ids})`), { headers: serviceHeaders() });
  }
  await request.delete(rest(`ranking_players?venue_id=eq.${VENUE_ID}&name=like.E2E*`), { headers: serviceHeaders() });
  const cs = await json<{ id: string }[]>(request, `classes?venue_id=eq.${VENUE_ID}&name=like.E2E*&select=id`);
  if (cs.length) {
    const ids = cs.map((c) => c.id).join(",");
    await request.delete(rest(`bookings?class_id=in.(${ids})`), { headers: serviceHeaders() });
    await request.delete(rest(`classes?id=in.(${ids})`), { headers: serviceHeaders() });
  }
  await deleteTestOutboxRows(request);
}

test.beforeAll(async ({ request }) => {
  const res = await request.get(rest("tournaments?select=id&limit=1"), { headers: serviceHeaders() });
  has033 = res.ok();
  await clearTestRateLimits();
  await cleanup(request);
});

test.afterAll(async ({ request }) => {
  await cleanup(request);
});

// ---------------------------------------------------------------------------
// Sin la 033 (o con ella): nada se rompe
// ---------------------------------------------------------------------------

test("Torneos en el panel: Próximamente sin la 033; con la 033, las pestañas Torneos · Clases · Ranking", async ({ page }) => {
  await page.goto(`${PANEL}/torneos`);
  const box = page.getByTestId("torneos");
  if (!has033) {
    await expect(box).toContainText("Próximamente");
    return;
  }
  for (const t of ["torneos", "clases", "ranking"]) await expect(page.getByTestId(`tab-${t}`)).toBeVisible();
  await expect(page.getByTestId("nuevo-torneo")).toHaveText("+ Torneo");
});

test("el complejo y /torneos cargan sin errores", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(`${VENUE_PATH}?fecha=${T_DATE}`);
  await expect(page.getByTestId("dia").first()).toBeVisible();
  await page.goto("/torneos");
  await expect(page.getByTestId("torneos-publicos")).toBeVisible();
  expect(errors).toEqual([]);
});

// ---------------------------------------------------------------------------
// Con la 033
// ---------------------------------------------------------------------------

test.describe("con la 033", () => {
  test.beforeEach(() => { test.skip(!has033, "Falta aplicar la 033"); });

  test("crear torneo: una o dos categorías seguidas (el resto se apaga), fecha, cupo y precio", async ({ page }) => {
    await page.goto(`${PANEL}/torneos/nuevo`);
    await page.getByTestId("torneo-nombre").fill(T_NAME);
    await page.getByTestId("rama-masculino").click();
    await page.getByTestId("cat-3").click();
    await page.getByTestId("cat-4").click();
    await expect(page.getByTestId("cat-5")).toBeDisabled();
    await expect(page.getByTestId("cat-2")).toBeDisabled();
    await expect(page.getByTestId("elegiste")).toContainText("Masculino 3ª + 4ª");
    await page.getByTestId("torneo-fecha").fill(T_DATE);
    await page.getByTestId("torneo-dos-dias").check();
    await page.getByTestId("torneo-cupo").fill("2");
    await page.getByTestId("torneo-precio").fill("30000");
    await page.getByTestId("publicar-torneo").click();
    await expect(page.getByTestId("inscriptos")).toBeVisible();
    await expect(page.getByTestId("ocupados")).toHaveText("0/2");

    await page.goto(`${PANEL}/torneos`);
    const card = page.getByTestId("torneo").filter({ hasText: T_NAME });
    await expect(card).toContainText("Inscripción abierta");
    await expect(card).toContainText("0 de 2 parejas");
    await expect(card).toContainText("quedan 2");
  });

  test("el aviso al entrar: el torneo más cercano, se cierra con ✕ y no vuelve a aparecer", async ({ page }) => {
    await page.goto("/");
    const aviso = page.getByTestId("aviso-torneo-app");
    await expect(aviso).toBeVisible();
    await page.getByTestId("cerrar-aviso-torneo").click();
    await expect(aviso).toBeHidden();
    await page.reload();
    await expect(page.getByTestId("portada")).toBeVisible();
    await expect(aviso).toBeHidden();
  });

  test("el jugador ve el día dorado con la copa y se anota desde la tarjeta", async ({ page }) => {
    await page.goto(`${VENUE_PATH}?fecha=${T_DATE}`);
    await expect(page.locator(`[data-testid="dia"][data-torneo="si"]`).first()).toBeVisible();
    const card = page.getByTestId("torneo-dia").filter({ hasText: T_NAME });
    await expect(card).toContainText("3ª + 4ª");
    await expect(card.getByTestId("torneo-lugares")).toHaveText("quedan 2 lugares");
    await card.getByTestId("anotarme").click();
    const sheet = page.getByTestId("hoja-anotarme");
    await sheet.getByTestId("jugador1").fill("E2E Juan Pérez");
    await sheet.getByTestId("jugador2").fill("E2E Pedro Gómez");
    await sheet.getByTestId("dupla-celular").fill("2622 000888");
    await sheet.getByText("4ª", { exact: true }).click();
    await sheet.getByTestId("anotarme-enviar").click();
    await expect(sheet.getByTestId("anotados")).toBeVisible({ timeout: 20_000 });
  });

  test("inscriptos: anotar pareja, Pagó entra a la Caja como Torneo; completo no acepta más", async ({ page }) => {
    await page.goto(`${PANEL}/torneos`);
    await page.getByTestId("torneo").filter({ hasText: T_NAME }).click();
    await expect(page.getByTestId("ocupados")).toHaveText("1/2");
    await page.getByTestId("anotar-pareja").click();
    const sheet = page.getByTestId("hoja-anotar");
    await sheet.getByTestId("jugador1").fill("E2E Ana Díaz");
    await sheet.getByTestId("jugador2").fill("E2E Sol Ruiz");
    await sheet.getByTestId("dupla-celular").fill("2622 000889");
    await sheet.getByTestId("anotar-guardar").click();
    await expect(page.getByTestId("ocupados")).toHaveText("2/2");
    await expect(page.getByTestId("anotar-pareja")).toBeDisabled();
    await expect(page.getByTestId("debe")).toHaveCount(2);

    await page.getByTestId("dupla").filter({ hasText: "Díaz" }).click();
    // Tres botones iguales: Pagó efectivo / Pagó transferencia (y "Marcar que debe" cuando ya pagó)
    await expect(page.getByTestId("marcar-pago")).toHaveText("Pagó efectivo");
    await expect(page.getByTestId("marcar-pago-transferencia")).toHaveText("Pagó transferencia");
    await expect(page.getByTestId("marcar-debe")).toHaveCount(0);
    await page.getByTestId("marcar-pago").click();
    await expect(page.getByTestId("pago")).toHaveCount(1);
    await page.getByTestId("dupla").filter({ hasText: "Díaz" }).click();
    await expect(page.getByTestId("marcar-pago")).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByTestId("marcar-debe")).toBeVisible();
    await page.keyboard.press("Escape");

    await page.goto(`${PANEL}/caja`);
    await expect(page.getByTestId("caja-torneos")).toContainText("$30.000");
    await expect(page.getByTestId("caja-fila").filter({ hasText: T_NAME })).toContainText("Efectivo");

    await page.goto(`${VENUE_PATH}?fecha=${T_DATE}`);
    const card = page.getByTestId("torneo-dia").filter({ hasText: T_NAME });
    await expect(card.getByTestId("torneo-lugares")).toHaveText("Completo");
    await expect(card.getByTestId("anotarme")).toHaveCount(0);
  });

  test("mover de categoría: si la nueva no juega, sacarlos y avisar por WhatsApp", async ({ page }) => {
    await page.goto(`${PANEL}/torneos`);
    await page.getByTestId("torneo").filter({ hasText: T_NAME }).click();
    await page.getByTestId("dupla").filter({ hasText: "Pérez" }).click();
    const sheet = page.getByTestId("hoja-dupla");
    await sheet.getByTestId("mover-5").click();
    await expect(sheet.getByTestId("no-juega")).toContainText("La 5ª no juega en este torneo");
    await expect(sheet.getByTestId("mover")).toBeDisabled();
    await expect(sheet.getByTestId("elegi-que-hacemos")).toHaveText("Elegí qué hacemos con la pareja");
    await sheet.getByTestId("sacarlos").check();
    await expect(sheet.getByTestId("elegi-que-hacemos")).toHaveCount(0);
    await sheet.getByTestId("mover").click();
    await expect(sheet.getByTestId("movida")).toBeVisible();
    await expect(sheet.getByTestId("avisar-cambio")).toHaveAttribute("href", /wa\.me\/5492622000888/);
    await sheet.getByRole("button", { name: "Cerrar", exact: true }).last().click();
    await expect(page.getByTestId("ocupados")).toHaveText("1/2");
  });

  test("ranking: + Jugador con torneos ganados por categoría; lo ve todo el mundo en el complejo", async ({ page }) => {
    await page.goto(`${PANEL}/torneos?tab=ranking`);
    await page.getByTestId("nuevo-jugador").click();
    const sheet = page.getByTestId("hoja-jugador");
    await sheet.getByTestId("jugador-nombre").fill(R_NAME);
    await sheet.getByTestId("jugador-categoria").selectOption("3");
    await sheet.getByTestId("jugador-puntos").fill("1240");
    await sheet.getByTestId("gano-categoria").selectOption("3");
    await sheet.getByTestId("sumar-ganado").click();
    await sheet.getByTestId("sumar-ganado").click();
    await sheet.getByTestId("gano-categoria").selectOption("4");
    await sheet.getByTestId("sumar-ganado").click();
    await expect(sheet.getByTestId("ganados-hoja")).toHaveText("🏆 3 ganados · 3ª ×2, 4ª ×1");
    await sheet.getByTestId("guardar-jugador").click();
    const row = page.getByTestId("jugador").filter({ hasText: R_NAME });
    await expect(row.getByTestId("puntos")).toHaveText("1.240");
    await page.getByTestId("filtro-cat-4").click();
    await expect(page.getByTestId("jugador").filter({ hasText: R_NAME })).toHaveCount(0);

    await page.goto(VENUE_PATH);
    await expect(page.getByTestId("ranking-fila").filter({ hasText: R_NAME })).toContainText("3ª ×2, 4ª ×1");
  });

  test("clase: bloquea la cancha, tarjeta azul entre los turnos y 'Hablar con el profe' con el mensaje exacto", async ({ page }) => {
    await page.goto(`${PANEL}/torneos/clases/nueva`);
    await page.getByTestId("clase-nombre").fill(C_NAME);
    await page.getByTestId("dia-7").click();
    await page.getByTestId("clase-desde").fill("20:00");
    await page.getByTestId("clase-hasta").fill("21:30");
    await page.getByTestId("clase-cancha").selectOption(COURT_ID);
    await page.getByTestId("clase-lugares").fill("6");
    await page.getByTestId("clase-ocupados-input").fill("4");
    await page.getByTestId("clase-precio").fill("20000");
    await page.getByTestId("clase-profe").fill("Martín");
    await page.getByTestId("clase-whatsapp").fill("2622 551234");
    await page.getByTestId("publicar-clase").click();
    await page.waitForURL(/\/torneos\?tab=clases$/); // no alcanza con "clases": la URL del formulario también lo tiene
    const clase = page.getByTestId("clase").filter({ hasText: C_NAME });
    await expect(clase).toContainText("quedan 2");
    await clase.getByTestId("clase-mas").click();
    await expect(clase.getByTestId("clase-ocupados")).toHaveText("5");

    await page.goto(`${VENUE_PATH}?fecha=${C_DATE}&c=${COURT_ID}`);
    await expect(page.locator(`[data-testid="dia"][data-entrenamiento="si"]`).first()).toBeVisible();
    const card = page.getByTestId("entrenamiento").filter({ hasText: C_NAME });
    await expect(card).toContainText("quedan 1 lugar");
    await card.click();
    const sheet = page.getByTestId("hoja-entrenamiento");
    const msg = "Hola Martín! Vi en Depoturnos que hay entrenamiento los domingos a las 20:00 en";
    await expect(sheet.getByTestId("mensaje-profe")).toContainText(msg);
    await expect(sheet.getByTestId("mensaje-profe")).toContainText("y me gustaría empezar. ¿Hay lugar?");
    await expect(sheet.getByTestId("hablar-profe")).toHaveAttribute("href", /^https:\/\/wa\.me\/5492622551234\?text=Hola%20Mart%C3%ADn!/);
  });
});
