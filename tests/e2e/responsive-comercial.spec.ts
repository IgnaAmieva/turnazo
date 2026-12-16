import { test, expect, webkit, chromium, devices } from "@playwright/test";
import { COURT_ID, VENUE_ID, VENUE_PATH, nextWeekday, slotParams } from "./helpers";

const widths = [320,360,375,390,393,414,430,768,1024,1440];
const root = "/panel/complejos/" + VENUE_ID;
const when = slotParams(nextWeekday(2, 9), 11, 90);
const reserve = VENUE_PATH + "/reservar?" + new URLSearchParams({ cancha: COURT_ID, ...when });
const views = [
  "/panel/complejos/nuevo", root, root + "/canchas", root + "/canchas/nuevo",
  root + "/canchas/nuevo?duplicar=" + COURT_ID, root + "/canchas/" + COURT_ID,
  root + "/fijos/nuevo", root + "/torneos/clases/nueva", root + "/torneos/nuevo",
  root + "/torneos?tab=ranking", root + "/stock", root + "/caja", root + "/equipo",
  root + "/agenda", "/login", "/registro?tipo=jugador", reserve,
];

for (const engine of [webkit, chromium]) {
  test("formularios comerciales " + engine.name(), async ({ baseURL, storageState }) => {
    test.setTimeout(240000);
    const browser = await engine.launch();
    const errors: string[] = [];
    try {
      for (const mobile of [true, false]) {
        const device = mobile ? devices[engine === webkit ? "iPhone 13" : "Pixel 5"] : {};
        const context = await browser.newContext({ ...device, baseURL, storageState, serviceWorkers: 'block' });
        const page = await context.newPage();
        page.setDefaultTimeout(10000);
        await context.route("**/*", r => r.request().url().startsWith("http") &&
          !["localhost", "127.0.0.1"].includes(new URL(r.request().url()).hostname) ? r.abort() : r.continue());
        for (const path of views) {
          if (path === "/login") await context.clearCookies();
          console.log(engine.name(), mobile, path.split("?")[0]);
          const response = await page.goto(path, { waitUntil: "domcontentloaded", timeout: 15000 });
          expect(response?.status(), path).toBe(200);
          expect(new URL(page.url()).pathname).toBe(path.split("?")[0]);
          if (path.endsWith("/fijos/nuevo")) await expect(page.getByTestId("form-fijo")).toBeVisible();
          if (path.endsWith("/clases/nueva")) await expect(page.getByTestId("clase-form")).toBeVisible();
          if (path.endsWith("/caja")) await page.getByTestId("rango-fechas").click();
          if (path === reserve) await expect(page.getByRole("button", { name: "Reservar sin cuenta" })).toBeVisible();
          for (const width of widths.filter(w => (w < 768) === mobile)) {
            await page.setViewportSize({ width, height: mobile ? (width === 393 ? 390 : 650) : 900 });
            await page.waitForTimeout(140);
            await page.evaluate(() => document.querySelector<HTMLElement>('[data-testid=publicar-clase],[data-testid=guardar-fijo]')?.scrollIntoView({block:"center", behavior:"instant"}));
            await page.waitForTimeout(80);
            const problems = await page.evaluate(() => {
              const issues: string[] = [];
              const main = document.querySelector("main");
              for (const el of [document.documentElement, main]) {
                if (el && el.scrollWidth > el.clientWidth + 2) issues.push(el.tagName + "+" + (el.scrollWidth - el.clientWidth));
              }
              for (const el of document.querySelectorAll<HTMLElement>("form input:not([type=hidden]), form select, form textarea, form button[type=submit]")) {
                const rect = el.getBoundingClientRect();
                if (rect.width < 3 || rect.height < 3 || el.closest('[aria-hidden=true]')) continue;
                if (rect.left < -2 || rect.right > innerWidth + 2) issues.push(el.getAttribute("name") || el.tagName);
                if (el.matches('[type=date],[type=time]') && el.closest('[data-testid=clase-form],[data-testid=form-fijo]')) {
                  const box = el.parentElement!.getBoundingClientRect();
                  if (rect.right > box.right + 1 || rect.height < 44) issues.push("native " + el.getAttribute("name"));
                }
              }
              const save = document.querySelector<HTMLElement>('[data-testid=publicar-clase],[data-testid=guardar-fijo]');
              if (save) {

                const rect = save.getBoundingClientRect();
                const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
                if (!hit || !save.contains(hit)) issues.push("guardar oculto " + rect.y + " " + hit?.outerHTML.slice(0,80));
              }
              return issues;
            });
            if (problems.length) console.log(width, problems);
            if (problems.length) errors.push([path.replace(root,""), width, ...problems].join(" "));
          }
        }
        await context.close();
      }
      console.log(engine.name(), "desbordamientos", errors);
      expect(errors).toEqual([]);
    } finally { await browser.close(); }
  });
}
