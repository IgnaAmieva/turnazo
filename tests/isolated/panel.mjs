// Solo contra el build aislado. No usa el setup ni teardown de los E2E con datos reales.
import { chromium } from '@playwright/test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { once } from 'node:events';

export async function checkPanel(real) {
  const origin = 'http://127.0.0.1:3194';
  const api = 'http://127.0.0.1:59998';
  assert.equal(process.env.NEXT_PUBLIC_SUPABASE_URL, api);
  assert.equal(process.env.SUPABASE_SERVICE_ROLE_KEY, 'local-test');
  const user = {
    id: '00000000-0000-4000-8000-000000000003',
    email: 'test@example.test',
    app_metadata: {},
    user_metadata: {},
    role: 'authenticated',
  };
  const venue = {
    id: '00000000-0000-4000-8000-000000000004',
    name: 'Club de prueba',
    status: 'approved',
    created_at: '2026-10-01',
    localities: { name: 'Mendoza' },
  };
  let permissions = ['stock'];
  let failMembership = false;
  const mock = createServer(async (req, res) => {
    const url = new URL(req.url, api);
    const path = url.pathname.split('/').at(-1);
    if (failMembership && path === 'venue_members') {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ code: '42703', message: 'permissions unavailable' }));
      return;
    }
    if (url.pathname.startsWith('/rest/v1/')) {
      const response = await real.request(url.pathname.slice(9) + url.search, req);
      res.writeHead(response.status, {
        'Content-Type': response.headers.get('content-type') ?? 'application/json',
      });
      res.end(await response.text());
      return;
    }
    const replies = { user };
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(replies[path] ?? []));
  });
  mock.listen(59998, '127.0.0.1');
  await once(mock, 'listening');
  // Compilar con PostgREST disponible también durante la generación estática.
  const build = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'build'], {
    windowsHide: true, stdio: 'inherit',
  });
  const [code] = await once(build, 'exit');
  if (code !== 0) {
    mock.close();
    throw Error('Build aislado fallido');
  }
  const app = spawn(
    process.execPath,
    ['node_modules/next/dist/bin/next', 'start', '-H', '127.0.0.1', '-p', '3194'],
    { windowsHide: true, stdio: 'inherit' },
  );
  let browser;
  try {
    for (let i = 0; i < 50; i++) {
      if (app.exitCode !== null) throw Error('No inició Next');
      if (await fetch(origin + '/panel', { redirect: 'manual' }).catch(() => null)) break;
      await new Promise((r) => setTimeout(r, 300));
    }
    browser = await chromium.launch();
    const page = await browser.newPage({
      viewport: { width: 320, height: 720 },
      serviceWorkers: 'block',
    });
    await page.route('**/*', (route) =>
      route
        .request()
        .url()
        .startsWith(origin + '/')
        ? route.continue()
        : route.abort(),
    );
    const session = {
      user,
      access_token: 'local-test',
      refresh_token: 'fake',
      expires_at: Math.floor(Date.now() / 1000) + 3600,
      token_type: 'bearer',
    };
    await page
      .context()
      .addCookies([
        {
          url: origin,
          name: 'sb-127-auth-token',
          value: 'base64-' + Buffer.from(JSON.stringify(session)).toString('base64url'),
        },
      ]);
    const base = origin + '/panel/complejos/' + venue.id + '/';
    const go = async (path) => {
      const response = await page.goto(path);
      assert.equal(response.status(), 200, path + ' HTTP ' + response.status());
      await page.getByTestId('barra-panel').waitFor({ timeout: 5000 });
      assert(
        !/Application error|Internal Server Error|Algo salió mal/i.test(
          await page.locator('body').innerText(),
        ),
        page.url(),
      );
      assert(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
        path + ' overflow',
      );
    };
    for (const key of [
      'stock',
      'agenda',
      'caja',
      'fijos',
      'canchas',
      'clases',
      'ranking',
      'torneos',
      'historias',
      '',
    ]) {
      await page.goto('about:blank');
      permissions = key ? [key] : [];
      await real.setPermissions(permissions);
      await go(origin + '/panel/agenda');
      const section =
        { clases: 'torneos', ranking: 'torneos', historias: 'historia' }[key] || key || 'mas';
      assert(page.url().startsWith(base + section), page.url() + ' ' + key);
      assert.equal(await page.getByTestId('sin-permiso').count(), 0);
      assert.equal(await page.getByTestId('barra-caja').count(), Number(key === 'caja'));
      if (!key) assert((await page.locator('main').innerText()).includes('secciones habilitadas'));
      console.log('OK', key || 'sin permisos');
    }
    await page.goto('about:blank');
    permissions = ['stock'];
    await real.setPermissions(permissions);
    await page.setViewportSize({ width: 375, height: 812 });
    await go(base + 'fijos');
    await page.getByTestId('sin-permiso').waitFor();
    assert.equal((await page.request.get(base + 'caja/excel')).status(), 403);
    console.log('OK URL y Excel');
    await real.setPermissions(['caja']);
    const excel = await page.request.get(base + 'caja/excel');
    assert.equal(excel.status(), 200);
    assert.equal((await excel.body()).subarray(0, 2).toString(), 'PK');
    await real.setPermissions(['stock']);
    assert.equal((await page.request.get(base + 'caja/excel')).status(), 403);
    console.log('OK XLSX autorizado y revocado');
    await go(base + 'stock');
    await page.waitForTimeout(800);
    permissions = ['caja'];
    await real.setPermissions(permissions);
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await page.getByTestId('sin-permiso').waitFor({ timeout: 8000 });
    console.log('OK revocación');
    failMembership = true;
    assert.equal((await page.request.get(base + 'caja/excel')).status(), 404);
    failMembership = false;
    console.log('OK error de permisos');
    await real.remove();
    assert.equal((await page.request.get(base + 'caja/excel')).status(), 404);
    console.log('OK baja');
  } finally {
    await browser?.close();
    app.kill();
    mock.closeAllConnections();
    mock.close();
  }
}
