import { createClient } from "@supabase/supabase-js";
const env = process.env;
if (env.NEXT_PUBLIC_SUPABASE_URL !== "http://127.0.0.1:54321")
  throw Error("Solo staging local");
const db = createClient(
  env.NEXT_PUBLIC_SUPABASE_URL,
  env.SUPABASE_SERVICE_ROLE_KEY,
);
async function check(req) {
  const { data, error } = await req;
  if (error) throw error;
  return data;
}
const add = (table, rows) => check(db.from(table).insert(rows).select());
const id = "b2c3d4e5-0000-0000-0000-000000000001";
const venue_id = id;
const court_id = "c3d4e5f6-0000-0000-0000-000000000001";
if (!process.argv.includes("--demo")) {
  for (const name of ["dueno", "superadmin", "segundo", "agenda", "caja"]) {
    const password =
      env[
        "E2E_" + (name === "dueno" ? "OWNER" : name.toUpperCase()) + "_PASSWORD"
      ];
    if (!password) throw Error("Falta clave local para " + name);
    const { user } = await check(
      db.auth.admin.createUser({
        email: name + "@turnazo.test",
        password,
        email_confirm: true,
      }),
    );
    if (name === "superadmin") {
      await check(db.from("profiles").update({ role: name }).eq("id", user.id));
    } else if (name === "segundo") {
      const { locality_id } = await check(
        db.from("venues").select("locality_id").eq("id", id).single(),
      );
      const [second] = await add("venues", {
        id: "ec296ff4-ef0c-4bed-a572-430a87ddce03",
        owner_id: user.id,
        name: "Complejo Test Concurrencia",
        locality_id,
        phone: "5492622000000",
        address: "Demo 456",
        lat: -33.58,
        lng: -69.02,
        status: "approved",
        is_test: true,
      });
      // La prueba de búsqueda recordada requiere un deporte inicial distinto.
      const sport = await check(
        db.from("sports").select("id").eq("slug", "futbol").single(),
      );
      const [pitch] = await add("courts", {
        venue_id: second.id,
        sport_id: sport.id,
        name: "Fútbol 5",
        slot_minutes: 60,
      });
      const week = Array.from({ length: 7 }, (_, weekday) => ({
        court_id: pitch.id,
        weekday,
      }));
      await add(
        "court_hours",
        week.map((d) => ({ ...d, open_time: "08:00", close_time: "23:00" })),
      );
      await add(
        "court_prices",
        week.map((d) => ({
          ...d,
          from_time: "08:00",
          to_time: "23:00",
          price: 20000,
        })),
      );
    } else if (name === "dueno") {
      const lookup = async (table, slug) =>
        (await check(db.from(table).select("id").eq("slug", slug).single())).id;
      await add("venues", {
        id,
        owner_id: user.id,
        name: "Complejo Padelero Tunuyán",
        locality_id: await lookup("localities", "tunuyan"),
        phone: "5492622000000",
        address: "Av. San Martín 1234",
        lat: -33.58,
        lng: -69.02,
        status: "pending",
        is_test: true,
      });
      await check(
        db.from("venues").update({ status: "approved" }).eq("id", id),
      );
      const sport_id = await lookup("sports", "padel");
      for (const n of [1, 2]) {
        const cid = court_id.slice(0, -1) + n;
        await add("courts", {
          id: cid,
          venue_id,
          sport_id,
          name: "Cancha " + n,
          slot_minutes: 90,
        });
        const week = (fields) =>
          Array.from({ length: 7 }, (_, weekday) => ({
            weekday,
            court_id: cid,
            ...fields,
          }));
        await add(
          "court_hours",
          week({ open_time: "08:00", close_time: "23:00" }),
        );
        await add(
          "court_prices",
          week({ from_time: "08:00", to_time: "23:00", price: 12000 }),
        );
      }
    } else
      await add("venue_members", {
        venue_id,
        profile_id: user.id,
        role: "manager",
        permissions: name === "agenda" ? ["agenda"] : ["caja", "stock"],
      });
  }
} else {
  const owner = createClient(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
  await check(
    owner.auth.signInWithPassword({
      email: "dueno@turnazo.test",
      password: env.E2E_OWNER_PASSWORD,
    }),
  );
  async function panel(fn, args) {
    const result = await check(
      owner.rpc(fn, { p_venue_id: venue_id, ...args }),
    );
    if (!result?.ok) throw Error(fn + " " + result?.error);
  }
  const day = (n) =>
    new Date(Date.now() + n * 86400000 - 10800000).toISOString().slice(0, 10);
  const [water] = await add(
    "products",
    ["Agua", "Pelotas"].map((name, i) => ({
      venue_id,
      name,
      price: i ? 9000 : 1500,
      stock: i ? 8 : 22,
    })),
  );
  for (const method of ["efectivo", "transferencia"]) {
    await panel("panel_sell", {
      p_items: [{ product_id: water.id, qty: 2 }],
      p_method: method,
      p_booking_id: null,
    });
  }
  const rama = "femenino";
  await add("tournaments", {
    venue_id,
    name: "Copa del Valle",
    rama,
    cat_min: 4,
    cat_max: 5,
    start_date: day(7),
    end_date: day(8),
    capacity: 16,
    price: 15000,
  });
  await panel("panel_save_class", {
    p_id: null,
    p_court_id: court_id,
    p_name: "Iniciación",
    p_days: [2, 4],
    p_start_time: "11:00",
    p_end_time: "12:30",
    p_capacity: 6,
    p_taken: 3,
    p_price: 8000,
    p_coach_name: "Sol Demo",
    p_coach_phone: "5492622000000",
  });
  await add(
    "ranking_players",
    ["Luz Demo", "Paz Demo"].map((name, i) => ({
      venue_id,
      rama,
      name,
      category: 5,
      points: 210 - i * 40,
    })),
  );
  const offset = new Date(Date.now() - 10800000).getUTCHours() >= 17 ? 1 : 0;
  for (const [i, name] of ["Ana Demo", "Leo Demo", "Flor Demo"].entries()) {
    await panel("panel_create_booking", {
      p_court_id: court_id,
      p_customer_name: name,
      p_customer_phone: "549262200000" + i,
      p_start: day(i + offset) + "T17:00:00-03:00",
      p_end: day(i + offset) + "T18:30:00-03:00",
    });
  }
}
