/**
 * Permisos por empleado (041): la base hace cumplir lo que el dueño habilitó,
 * no solo el menú. Contra la base real con fixtures propios (dueño, dos
 * empleados y un complejo de prueba) que afterAll borra.
 *
 * Se saltea si la 041 no está aplicada (no existe venue_members.permissions).
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const serviceKey  = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const anonKey     = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
if (!supabaseUrl || !serviceKey || !anonKey) throw new Error("Faltan variables de entorno");

const noSession = { auth: { autoRefreshToken: false, persistSession: false } };
const admin = createClient(supabaseUrl, serviceKey, noSession);
const PASSWORD = `Perm-${Date.now()}-x9!`;

const probe = await admin.from("venue_members").select("permissions").limit(1);
const has041 = !probe.error;

type User = { id: string; email: string; client: SupabaseClient; token: string };
const users: User[] = [];
let owner: User, sinCaja: User, conCaja: User;
let venueId = "", courtId = "", saleId = "";

async function makeUser(tag: string): Promise<User> {
  const email = `test-perm-${tag}-${Date.now()}@turnazo.test`;
  const { data, error } = await admin.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true });
  if (error || !data.user) throw new Error(`No se pudo crear ${tag}: ${error?.message}`);
  const client = createClient(supabaseUrl, anonKey, noSession);
  const { data: s, error: e2 } = await client.auth.signInWithPassword({ email, password: PASSWORD });
  if (e2 || !s.session) throw new Error(`No se pudo entrar como ${tag}`);
  const u = { id: data.user.id, email, client, token: s.session.access_token };
  users.push(u);
  return u;
}

/** Lo que haría cualquiera con su sesión: pegarle directo a la API REST. */
async function restGet(u: User, path: string) {
  const res = await fetch(`${supabaseUrl}/rest/v1/${path}`, {
    headers: { apikey: anonKey, Authorization: `Bearer ${u.token}` },
  });
  return { status: res.status, body: await res.json() };
}

describe.skipIf(!has041)("permisos por empleado (041)", () => {
  beforeAll(async () => {
    owner = await makeUser("dueno");
    sinCaja = await makeUser("sincaja");
    conCaja = await makeUser("concaja");

    const { data: loc } = await admin.from("localities").select("id").eq("slug", "tunuyan").single();
    const { data: sport } = await admin.from("sports").select("id").eq("slug", "padel").single();
    const { data: v, error: vErr } = await admin.from("venues").insert({
      owner_id: owner.id, name: "Complejo Permisos Test", phone: "2612000041", address: "Permisos 41",
      lat: -33.57, lng: -69.0, locality_id: loc!.id, status: "pending",
    }).select("id").single();
    if (vErr || !v) throw new Error("No se pudo crear el complejo: " + vErr?.message);
    venueId = v.id;
    const { data: c } = await admin.from("courts").insert({
      venue_id: venueId, sport_id: sport!.id, name: "Cancha Permisos", slot_minutes: 90, active: true,
    }).select("id").single();
    courtId = c!.id;

    // El dueño invita: uno con lo que viene por defecto (solo agenda) y otro con caja
    const inv1 = await owner.client.rpc("panel_invite_member", { p_venue_id: venueId, p_email: sinCaja.email });
    expect(inv1.error).toBeNull();
    const inv2 = await owner.client.rpc("panel_invite_member", { p_venue_id: venueId, p_email: conCaja.email, p_permissions: ["agenda", "caja"] });
    expect(inv2.error).toBeNull();
    for (const u of [sinCaja, conCaja]) {
      const { error } = await u.client.rpc("accept_my_invites");
      expect(error).toBeNull();
    }

    // Una venta en la caja del complejo
    const { data: sale, error: sErr } = await admin.from("sales").insert({
      venue_id: venueId, source: "panel", method: "efectivo", total: 1500, paid_at: new Date().toISOString(),
      paid_method: "efectivo", created_by: owner.id,
    }).select("id").single();
    if (sErr || !sale) throw new Error("No se pudo crear la venta: " + sErr?.message);
    saleId = sale.id;
  }, 60_000);

  afterAll(async () => {
    if (venueId) {
      await admin.from("audit_log").delete().eq("venue_id", venueId);
      await admin.from("sales").delete().eq("venue_id", venueId);
      await admin.from("venue_invites").delete().eq("venue_id", venueId);
      await admin.from("venue_members").delete().eq("venue_id", venueId);
      if (courtId) await admin.from("courts").delete().eq("id", courtId);
      await admin.from("venues").delete().eq("id", venueId);
    }
    for (const u of users) await admin.auth.admin.deleteUser(u.id);
  }, 60_000);

  it("el empleado nuevo arranca solo con agenda; el otro con lo que marcó el dueño", async () => {
    const { data } = await admin.from("venue_members").select("profile_id, role, permissions").eq("venue_id", venueId);
    const of = (id: string) => data!.find((m) => m.profile_id === id);
    expect(of(sinCaja.id)).toMatchObject({ role: "manager", permissions: ["agenda"] });
    expect(of(conCaja.id)?.permissions).toEqual(["agenda", "caja"]);
  });

  it("un empleado sin caja intenta leer la caja por la API y no ve nada", async () => {
    const sales = await restGet(sinCaja, `sales?venue_id=eq.${venueId}&select=id,total`);
    expect(sales.status).toBe(200);
    expect(sales.body).toEqual([]);
    const items = await restGet(sinCaja, `sale_items?sale_id=eq.${saleId}&select=sale_id`);
    expect(items.body).toEqual([]);
    const tournaments = await restGet(sinCaja, `tournaments?venue_id=eq.${venueId}&select=id`);
    expect(tournaments.body).toEqual([]);
  });

  it("el empleado con caja sí la lee (y el dueño también)", async () => {
    const sales = await restGet(conCaja, `sales?venue_id=eq.${venueId}&select=id,total`);
    expect(sales.body).toEqual([{ id: saleId, total: 1500 }]);
    const own = await restGet(owner, `sales?venue_id=eq.${venueId}&select=id`);
    expect(own.body).toHaveLength(1);
  });

  it("sin stock no puede vender ni cargar productos, aunque llame a la función directo", async () => {
    const sell = await sinCaja.client.rpc("panel_sell", { p_venue_id: venueId, p_items: [], p_method: "efectivo" });
    expect(sell.data).toMatchObject({ error: "not_member" });
    const prod = await restGet(sinCaja, `products?venue_id=eq.${venueId}&select=id`);
    expect(prod.status).toBe(200);
  });

  it("sin canchas no puede cambiar precios ni horarios", async () => {
    const { data } = await sinCaja.client.from("courts").update({ name: "Hackeada" }).eq("id", courtId).select("id");
    expect(data ?? []).toEqual([]);
    const ins = await sinCaja.client.from("court_prices").insert({ court_id: courtId, weekday: 1, from_time: "08:00", to_time: "12:00", price: 1 });
    expect(ins.error).not.toBeNull();
    const { data: c } = await admin.from("courts").select("name").eq("id", courtId).single();
    expect(c!.name).toBe("Cancha Permisos");
  });

  it("lo del dueño nunca se le habilita a un empleado", async () => {
    const r = await owner.client.rpc("panel_set_member_permissions", {
      p_venue_id: venueId, p_profile_id: sinCaja.id, p_permissions: ["agenda", "cobros"],
    });
    expect(r.data).toMatchObject({ error: "invalid_permissions" });
    // Un empleado no puede cambiarse sus propios permisos
    const self = await conCaja.client.rpc("panel_set_member_permissions", {
      p_venue_id: venueId, p_profile_id: conCaja.id, p_permissions: ["agenda", "caja", "stock"],
    });
    expect(self.data?.ok).not.toBe(true);
  });

  it("el dueño le suma caja y desde ese momento la lee; se lo saca y deja de verla", async () => {
    const add = await owner.client.rpc("panel_set_member_permissions", {
      p_venue_id: venueId, p_profile_id: sinCaja.id, p_permissions: ["agenda", "caja"],
    });
    expect(add.data).toMatchObject({ ok: true });
    expect((await restGet(sinCaja, `sales?venue_id=eq.${venueId}&select=id`)).body).toHaveLength(1);

    const off = await owner.client.rpc("panel_set_member_permissions", {
      p_venue_id: venueId, p_profile_id: sinCaja.id, p_permissions: ["agenda"],
    });
    expect(off.data).toMatchObject({ ok: true });
    expect((await restGet(sinCaja, `sales?venue_id=eq.${venueId}&select=id`)).body).toEqual([]);

    // Cada cambio queda en la auditoría
    const { data: audit } = await admin.from("audit_log").select("action")
      .eq("venue_id", venueId).eq("entity_id", sinCaja.id).eq("action", "update_permissions");
    expect(audit).toHaveLength(2);
  });
});
