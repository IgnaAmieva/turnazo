import { readFileSync, readdirSync } from 'node:fs';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createHash, createHmac, randomBytes } from 'node:crypto';
import { spawn, execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { mkdtempSync, writeFileSync } from 'node:fs';
// Dependencias temporales externas al proyecto. Nunca se toma DATABASE_URL.
// No permitir que Next herede parámetros de un entorno compartido.
for (const key of Object.keys(process.env)) {
  if (/^(NEXT_PUBLIC_|SUPABASE_|MP_|VAPID_|TURNSTILE_|PUSH_|RATE_LIMIT_)/.test(key)) process.env[key] = 'local-only';
}
Object.assign(process.env, {
  NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:59998',
  SUPABASE_SERVICE_ROLE_KEY: 'local-test',
  NEXT_PUBLIC_SUPABASE_ANON_KEY: 'local-test',
  NEXT_PUBLIC_APP_URL: 'http://127.0.0.1:3194',
  NEXT_TELEMETRY_DISABLED: '1',
});
const toolsDir = join(tmpdir(), 'depoturnos-042');
const restHash = createHash('sha256').update(readFileSync(join(toolsDir, 'postgrest.exe'))).digest('hex');
assert.equal(restHash, 'f98c15b8c726548179917a5e72d418cf35b0b413e0c3a4348243eff57c02bce2', 'Validar el ejecutable de PostgREST');
const { Client } = createRequire(join(toolsDir, 'package.json'))('pg');
const dir = mkdtempSync(join(tmpdir(), 'depoturnos-check-'));
const bin = join(toolsDir, 'node_modules', '@embedded-postgres', 'windows-x64', 'native', 'bin');
const password = randomBytes(32).toString('hex');
const data = join(dir, 'data');
const pass = join(dir, 'pw');
writeFileSync(pass, password + '\n');
const run = (name, args) =>
  execFileSync(join(bin, name + '.exe'), args, { windowsHide: true, stdio: 'inherit' });
run('initdb', [
  '-D',
  data,
  '-U',
  'postgres',
  '-E',
  'UTF8',
  '--locale=C',
  '-A',
  'scram-sha-256',
  '--pwfile=' + pass,
]);
const port = 54000 + Math.floor(Math.random() * 8000);
run('pg_ctl', ['-D', data, '-l', join(dir, 'log'), '-o', '-h 127.0.0.1 -p ' + port, '-w', 'start']);
const config = { host: '127.0.0.1', database: 'postgres', port, user: 'postgres', password, ssl: false };
const db = new Client(config);
db.exec = (sql) => db.query(sql);
let step = 'setup';
try {
  await db.connect();
  await db.exec(`
create role anon; create role authenticated; create role service_role bypassrls;
create role supabase_admin; create role authenticator;
create schema auth; create schema extensions; create schema storage; create schema cron; create schema vault;
create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb,raw_app_meta_data jsonb);
create function auth.uid() returns uuid language sql stable as $$select coalesce(nullif(current_setting('test.uid',true),''),current_setting('request.jwt.claims',true)::jsonb->>'sub')::uuid$$;
create function auth.jwt() returns jsonb language sql stable as $$select '{}'::jsonb$$;
create function auth.role() returns text language sql stable as $$select current_user::text$$;
grant usage on schema auth,public to authenticated,anon,service_role;
create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(id uuid,name text,bucket_id text,owner uuid);
create function storage.foldername(text) returns text[] language sql as $$select string_to_array($1,'/')$$;
create table cron.job(jobname text);
create function cron.schedule(text,text,text) returns int language sql as $$select 1$$;
create function cron.unschedule(text) returns boolean language sql as $$select true$$;
alter default privileges in schema public grant all on tables to anon,authenticated,service_role;
`);
  for (const file of readdirSync('supabase/migrations')
    .filter((f) => f.endsWith('.sql'))
    .sort()) {
    step = file;
    const sql = readFileSync('supabase/migrations/' + file, 'utf8').replace(
      /^CREATE EXTENSION IF NOT EXISTS pg_(cron|net).*;/gim,
      '',
    );
    await db.exec(sql);
  }
  console.log('migrations OK');
  const id = (n) => "'00000000-0000-4000-8000-" + String(n).padStart(12, '0') + "'";
  const [owner, other, employee, a, b] = [1, 2, 3, 4, 5].map(id);
  const one = async (sql) => (await db.query(sql)).rows[0];
  step = 'fixtures';
  await db.exec(`insert into auth.users(id,email,email_confirmed_at) values
 (${owner},'owner@example.test',now()),(${other},'other@example.test',now()),(${employee},'employee@example.test',now());`);
  for (const [v, u] of [
    [a, owner],
    [b, other],
  ]) {
    await db.exec(`
 insert into venues(id,name,owner_id,locality_id,address,phone,lat,lng,status)
 select ${v},'Club',${u},id,'Calle 1','2622123456',-33,-69,'approved' from localities limit 1;
 insert into courts(id,venue_id,sport_id,name,slot_minutes) select ${v},${v},id,'Cancha',60 from sports limit 1;
 insert into bookings(id,venue_id,court_id,customer_name,customer_phone,period,cancel_token,price_total)
 values(${v},${v},${v},'Cliente','2622123456',tstzrange(now(),now()+interval '1 hour'),${v},9000);
 insert into recurring_bookings(venue_id,court_id,weekday,start_time,duration_min,customer_name,customer_phone,starts_on)
 values(${v},${v},1,'18:00',60,'Cliente','2622123456',current_date);
 insert into notification_outbox(id,venue_id,type,payload) values(${v},${v},'extras_sin_stock','{"total":500}');
 insert into sales(venue_id,source,total,method) values(${v},'panel',500,'efectivo');
 `);
  }
  await db.exec(`insert into venue_members(venue_id,profile_id,role) values(${a},${employee},'manager');
set test.uid=${employee}`);
  let passed = 0;
  const perms = [
    'agenda',
    'stock',
    'caja',
    'fijos',
    'torneos',
    'clases',
    'ranking',
    'historias',
    'canchas',
  ];
  for (const key of [...perms, '']) {
    step = 'employee ' + key;
    await db.exec(
      `reset role; update venue_members set permissions='{${key}}' where profile_id=${employee};set role authenticated`,
    );
    const row = await one(`select
 (select count(id)::int from bookings) as agenda,
 (select count(id)::int from recurring_bookings) as fijos,
 (select count(id)::int from sales) as caja,
 (select count(*)::int from panel_stock_turnos(${a})) as stock,
 (select count(*)::int from panel_extras_avisos(${a})) as avisos,
 panel_caja_resumen(${a},now()-interval '1 day',now()+interval '1 day') as resumen,
 has_column_privilege('authenticated','bookings','cancel_token','select') as token,
 panel_extras_listo(${b},${b}) as cross_delete,
 (select count(*)::int from panel_stock_turnos(${b})) as cross_stock,
 panel_caja_resumen(${b},now(),now()+interval '1 day') as cross_caja`);
    for (const p of ['agenda', 'fijos', 'stock', 'caja']) assert.equal(row[p], Number(p === key), p);
    assert.equal(row.avisos, Number(key === 'agenda'));
    assert.equal(row.token, false);
    assert.equal(row.cross_delete, false);
    assert.equal(row.cross_stock, 0);
    assert.equal(row.cross_caja, null);
    if (key === 'caja') {
      assert.equal(row.resumen.bookings.length, 1);
      assert.equal(row.resumen.bookings[0].id, a.slice(1, -1));
      assert(!JSON.stringify(row.resumen).match(/phone|token/));
    } else assert.equal(row.resumen, null);
    for (const p of perms) {
      const r = await one(
        `select has_venue_perm(${a},'{${p}}') ok,has_venue_perm(${b},'{${p}}') foreign_perm`,
      );
      assert.equal(r.ok, p === key);
      assert.equal(r.foreign_perm, false);
    }
    passed++;
  }
  step = 'revoked';
  await db.exec(
    `reset role; update venue_members set permissions='{agenda}' where profile_id=${employee};set role authenticated`,
  );
  assert.equal((await one(`select panel_extras_listo(${a},${a}) as ok`)).ok, true);
  await db.exec(
    `reset role; delete from venue_members where profile_id=${employee};set role authenticated`,
  );
  assert.equal((await one('select count(id)::int n from bookings')).n, 0);
  passed++;
  step = 'owner';
  await db.exec(`set test.uid=${owner}`);
  assert.equal((await one('select count(id)::int n from bookings')).n, 1);
  assert.equal((await one(`select has_venue_perm(${b},'{caja}') ok`)).ok, false);
  passed++;
  step = 'invitations';
  const invitation = await one(
    `select panel_invite_member(${a},'employee@example.test','{stock}') result`,
  );
  assert.equal(invitation.result.ok, true);
  await db.exec('reset role');
  const invite = (await one('select id from venue_invites')).id;
  await db.exec('set role authenticated');
  assert.equal(
    (await one(`select panel_set_invite_permissions('${invite}','{caja}') result`)).result.ok,
    true,
  );
  await db.exec(`set test.uid=${employee}`);
  assert.equal((await one('select accept_my_invites() n')).n, 1);
  assert.equal((await one(`select has_venue_perm(${a},'{caja}') ok`)).ok, true);
  assert.equal(
    (await one(`select panel_set_member_permissions(${a},${employee},'{agenda}') result`)).result.error,
    'not_owner',
  );
  passed++;
  step = 'anon';
  await db.exec('set role anon');
  await assert.rejects(db.query(`select * from panel_stock_turnos(${a})`), { code: '42501' });
  passed++;
  console.log(passed, 'passed');
  step = 'concurrency';
  await db.exec('reset role');
  const db2 = new Client(config);
  await db2.connect();
  try {
    const insert = `insert into bookings(venue_id,court_id,period) values(${a},${a},tstzrange(current_date+interval '2 days',current_date+interval '2 days 1 hour'))`;
    await db.exec('begin');
    await db.exec(insert);
    const blocked = assert.rejects(db2.query(insert), { code: '23P01' });
    let waiting = false;
    for (let retry = 0; retry < 50 && !waiting; retry++) {
      const state = await one(
        'select pg_backend_pid()=any(pg_blocking_pids(' + Number(db2.processID) + ')) as waiting',
      );
      waiting = state.waiting;
      if (!waiting) await new Promise((r) => setTimeout(r, 20));
    }
    if (!waiting) {
      await db.exec('commit');
      await blocked;
      throw Error('No se observó el bloqueo concurrente');
    }
    await db.exec('commit');
    await blocked;
    console.log('concurrency passed');
  } finally {
    await db2.end();
  }

  step = 'PostgREST';
  const secret = randomBytes(32).toString('hex');
  const restPort = port + 1;
  const rest = spawn(join(toolsDir, 'postgrest.exe'), [], {
    windowsHide: true,
    env: {
      SystemRoot: process.env.SystemRoot,
      PATH: bin + ';' + process.env.PATH,
      PGRST_DB_URI: 'postgres://postgres:' + password + '@127.0.0.1:' + port + '/postgres',
      PGRST_DB_ANON_ROLE: 'anon',
      PGRST_SERVER_HOST: '127.0.0.1',
      PGRST_SERVER_PORT: String(restPort),
      PGRST_JWT_SECRET: secret,
      PGRST_DB_SCHEMAS: 'public',
    },
  });
  const base = 'http://127.0.0.1:' + restPort + '/';
  const b64 = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');
  const payload =
    b64({ alg: 'HS256', typ: 'JWT' }) +
    '.' +
    b64({ sub: employee.slice(1, -1), role: 'authenticated', exp: Math.floor(Date.now() / 1000) + 180 });
  const headers = {
    Authorization:
      'Bearer ' + payload + '.' + createHmac('sha256', secret).update(payload).digest('base64url'),
    'Content-Type': 'application/json',
  };
  async function req(path, body) {
    const res = await fetch(base + path, {
      headers,
      method: body ? 'POST' : 'GET',
      body: JSON.stringify(body),
    });
    if (!res.ok) throw Error(path + ' ' + res.status + ' ' + (await res.text()).slice(0, 150));
    return res.json();
  }
  try {
    for (let i = 0; i < 80; i++) {
      if (rest.exitCode !== null) throw Error('PostgREST failed ' + rest.exitCode);
      if ((await fetch(base).catch(() => null))?.ok) break;
      await new Promise((r) => setTimeout(r, 150));
    }
    for (const key of [...perms, '']) {
      step = 'REST ' + key;
      await db.query('update venue_members set permissions=$1 where profile_id=$2', [
        key ? [key] : [],
        employee.slice(1, -1),
      ]);
      const bookings = await req('bookings?select=id,customer_phone');
      assert.equal(bookings.length, key === 'agenda' ? 2 : 0);
      assert.equal(
        (await req('rpc/panel_member_names', { p_venue_id: a.slice(1, -1) })).length > 0,
        key === 'caja',
      );
      assert.equal((await req('rpc/panel_team', { p_venue_id: a.slice(1, -1) })).error, 'not_owner');
      assert.equal(
        await req('rpc/panel_extras_listo', { p_venue_id: b.slice(1, -1), p_id: b.slice(1, -1) }),
        false,
      );
      assert.equal((await req('sales?select=id')).length, Number(key === 'caja'));
      assert.equal(
        (await req('recurring_bookings?select=id,customer_phone')).length,
        Number(key === 'fijos'),
      );
      assert.equal(
        (await req('rpc/panel_stock_turnos', { p_venue_id: a.slice(1, -1) })).length,
        Number(key === 'stock'),
      );
      assert.equal((await req('rpc/panel_stock_turnos', { p_venue_id: b.slice(1, -1) })).length, 0);
      assert.equal((await fetch(base + 'bookings?select=cancel_token', { headers })).status, 403);
      assert.equal(
        (
          await req('rpc/panel_invite_member', {
            p_venue_id: a.slice(1, -1),
            p_email: 'person@example.test',
          })
        ).error,
        'not_owner',
      );
    }
    console.log('10 REST passed');
    step = 'browser';
    const fixture = {
      setPermissions: (permissions) =>
        db.query('update venue_members set permissions=$1 where profile_id=$2', [
          permissions,
          employee.slice(1, -1),
        ]),
      remove: () => db.query('delete from venue_members where profile_id=$1', [employee.slice(1, -1)]),
      async request(path, req) {
        const chunks = [];
        for await (const chunk of req) chunks.push(chunk);
        const response = await fetch(base + path, {
          method: req.method,
          headers: { ...headers, accept: req.headers.accept ?? '*/*' },
          body: chunks.length ? Buffer.concat(chunks) : undefined,
        });
        if (!response.ok)
          console.error(
            path.split('?')[0],
            response.status,
            (await response.clone().text()).slice(0, 120),
          );
        return response;
      },
    };
    const { checkPanel } = await import('./panel.mjs');
    await checkPanel(fixture);
  } finally {
    rest.kill();
  }
} catch (e) {
  console.error(
    step,
    e.message,
    e.detail,
    e.where,
    e.position,
    e.query?.slice(Math.max(0, Number(e.position) - 70), Number(e.position) + 90),
  );
  process.exitCode = 1;
} finally {
  await db.end();
  run('pg_ctl', ['-D', data, '-m', 'fast', '-w', 'stop']);
}
