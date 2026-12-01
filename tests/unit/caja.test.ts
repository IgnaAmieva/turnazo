import { describe, expect, it } from "vitest";
import { buildCaja, cajaRange, itemsLabel, pesos, horaMendoza, type CajaBooking, type CajaSale } from "@/lib/caja";

// 2026-12-01 en Mendoza (UTC-3): 03:00Z a 03:00Z del día siguiente
const now = new Date("2026-12-01T23:00:00.000Z"); // 20:00 Mendoza
const hoy = cajaRange({}, now);

const booking = (o: Partial<CajaBooking>): CajaBooking => ({
  id: "b1", customer_name: "Juan Pérez", court_name: "Cancha 1",
  start: "2026-12-01T12:00:00.000Z", end: "2026-12-01T13:30:00.000Z",
  status: "confirmed", payment_status: "unpaid", price_total: 30000, amount_paid: 0,
  extras_total: 0, extras_in_deposit: false, paid_method: null, paid_by: null, paid_at: null,
  source: "web", created_by: null, ...o,
});
const sale = (o: Partial<CajaSale>): CajaSale => ({
  id: "s1", source: "panel", method: "efectivo", paid_method: "efectivo", paid_at: "2026-12-01T20:00:00.000Z",
  total: 3000, created_at: "2026-12-01T20:00:00.000Z", created_by: "me", items: [{ name: "Agua", qty: 2 }], booking_id: null, ...o,
});
const base = { from: hoy.from, to: hoy.to, now, payments: [], sales: [], bookings: [], names: { u2: "Lucas" }, me: "me" };

describe("cajaRange", () => {
  it("hoy va de medianoche a medianoche de Mendoza", () => {
    expect(hoy.key).toBe("hoy");
    expect(hoy.desde).toBe("2026-12-01");
    expect(hoy.from.toISOString()).toBe("2026-12-01T03:00:00.000Z");
    expect(hoy.to.toISOString()).toBe("2026-12-02T03:00:00.000Z");
  });
  it("a las 23:30 de Mendoza sigue siendo el mismo día", () => {
    expect(cajaRange({}, new Date("2026-12-02T02:30:00.000Z")).desde).toBe("2026-12-01");
  });
  it("semana arranca el lunes (1/12/2026 es martes)", () => {
    const r = cajaRange({ rango: "semana" }, now);
    expect(r.desde).toBe("2026-11-30");
    expect(r.hasta).toBe("2026-12-01");
  });
  it("mes arranca el 1", () => {
    expect(cajaRange({ rango: "mes" }, new Date("2026-12-15T15:00:00Z")).desde).toBe("2026-12-01");
  });
  it("fechas: ordena, incluye el último día y limita a un año", () => {
    const r = cajaRange({ rango: "fechas", desde: "2026-11-20", hasta: "2026-11-10" }, now);
    expect([r.desde, r.hasta]).toEqual(["2026-11-10", "2026-11-20"]);
    expect(r.to.toISOString()).toBe("2026-11-21T03:00:00.000Z");
    expect(r.label).toBe("del 10/11 al 20/11");
    const largo = cajaRange({ rango: "fechas", desde: "2020-01-01", hasta: "2026-01-01" }, now);
    expect(largo.hasta).toBe("2021-01-01");
  });
  it("fechas inválidas: hoy", () => {
    expect(cajaRange({ rango: "fechas", desde: "nada" }, now).key).toBe("hoy");
  });
});

describe("buildCaja", () => {
  it("turno cobrado en efectivo: entra a canchas con quién lo cargó", () => {
    const c = buildCaja({ ...base, bookings: [booking({ payment_status: "paid", paid_method: "efectivo", paid_by: "u2", paid_at: "2026-12-01T14:00:00.000Z" })] });
    expect(c.total).toBe(30000);
    expect(c.canchas).toBe(30000);
    expect(c.rows[0]).toMatchObject({ kind: "cancha", what: "Turno Cancha 1 · Juan", method: "efectivo", who: "Lucas" });
    expect(c.byMethod.find((m) => m.method === "efectivo")?.amount).toBe(30000);
    expect(c.faltaCobrar).toBe(0);
  });

  it("seña por Mercado Pago + resto en transferencia: dos filas, sin contar doble", () => {
    const b = booking({ payment_status: "paid", amount_paid: 10000, paid_method: "transferencia", paid_by: "me", paid_at: "2026-12-01T14:00:00.000Z" });
    const c = buildCaja({ ...base, bookings: [b], payments: [{ id: "p1", booking_id: "b1", amount: 10000, created_at: "2026-12-01T10:00:00.000Z" }] });
    expect(c.canchas).toBe(30000);
    expect(c.canchasTurnos).toBe(1);
    expect(c.byMethod.find((m) => m.method === "mercadopago")?.amount).toBe(10000);
    expect(c.byMethod.find((m) => m.method === "transferencia")?.amount).toBe(20000);
    expect(c.rows.find((r) => r.method === "transferencia")?.who).toBe("Vos");
  });

  it("extras pagados con la seña van al kiosco, no a canchas", () => {
    const b = booking({ status: "confirmed", payment_status: "partial", amount_paid: 13000, extras_total: 3000, extras_in_deposit: true });
    const c = buildCaja({
      ...base, bookings: [b],
      payments: [{ id: "p1", booking_id: "b1", amount: 13000, created_at: "2026-12-01T10:00:00.000Z" }],
      sales: [sale({ source: "app", method: "sena", paid_method: "mercadopago", paid_at: "2026-12-01T10:00:00.000Z", created_by: null })],
    });
    expect(c.canchas).toBe(10000);
    expect(c.kiosco).toBe(3000);
    expect(c.rows.find((r) => r.kind === "kiosco")?.who).toBe("App");
    // ya se jugó: falta el resto del turno (sin los extras)
    expect(c.faltaCobrar).toBe(20000);
  });

  it("turno jugado sin cobrar y venta a la cuenta: falta cobrar", () => {
    const c = buildCaja({
      ...base, bookings: [booking({})],
      sales: [sale({ method: "cuenta", paid_method: null, paid_at: null, booking_id: "b1" })],
    });
    expect(c.total).toBe(0);
    expect(c.faltaCobrar).toBe(33000);
    expect(c.faltaTurnos).toBe(1);
    expect(c.faltaCuenta).toBe(1);
    expect(c.pending.map((p) => p.what)).toEqual(["Turno Cancha 1 · Juan", "2 Agua (a la cuenta)"]);
  });

  it("un turno que todavía no se jugó no figura en falta cobrar", () => {
    const c = buildCaja({ ...base, bookings: [booking({ start: "2026-12-01T23:30:00.000Z", end: "2026-12-02T01:00:00.000Z" })] });
    expect(c.faltaCobrar).toBe(0);
  });

  it("cobro viejo sin paid_at (antes de la 032): por la hora del turno, 'Sin dato'", () => {
    const c = buildCaja({ ...base, bookings: [booking({ payment_status: "paid", source: "manual" })] });
    expect(c.rows[0]).toMatchObject({ method: "sin_dato", who: "Sin dato", amount: 30000 });
  });

  it("ventas de otro día no entran", () => {
    const c = buildCaja({ ...base, sales: [sale({ paid_at: "2026-11-30T20:00:00.000Z", created_at: "2026-11-30T20:00:00.000Z" })] });
    expect(c.kiosco).toBe(0);
    expect(c.rows).toHaveLength(0);
  });

  it("filas de la más nueva a la más vieja", () => {
    const c = buildCaja({ ...base, sales: [sale({ id: "a", paid_at: "2026-12-01T15:00:00.000Z" }), sale({ id: "b", paid_at: "2026-12-01T21:00:00.000Z" })] });
    expect(c.rows.map((r) => horaMendoza(r.at))).toEqual(["18:00", "12:00"]);
  });
});

describe("formatos", () => {
  it("itemsLabel y pesos", () => {
    expect(itemsLabel([{ name: "Agua", qty: 2 }, { name: "Gatorade", qty: 1 }])).toBe("2 Agua · 1 Gatorade");
    expect(pesos(1234567.4)).toBe("$1.234.567");
  });
});
