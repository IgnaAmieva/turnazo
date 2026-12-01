/**
 * 034: pago que llega después de que venció la reserva y no hay stock de los extras.
 * Mensaje de WhatsApp del aviso en la agenda, push y que la 034 está bien armada.
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { extrasSinStockMessage } from "@/components/panel/extras-sin-stock-aviso";
import { buildPushPayload } from "@/lib/push";

const aviso = {
  customer_name: "Fede Gil",
  start: "2026-12-12T23:00:00.000Z", // 20:00 en Mendoza
  total: 3000,
  paid_online: true,
  missing: [{ name: "Agua", qty: 3, stock: 1 }],
};

describe("aviso de extras sin stock", () => {
  it("pagado con la seña: ofrece devolver la plata", () => {
    const m = extrasSinStockMessage(aviso, "Futmates");
    expect(m).toContain("¡Hola Fede! Te escribimos de Futmates.");
    expect(m).toContain("20:00");
    expect(m).toContain("ya no nos quedan 3 Agua");
    expect(m).toMatch(/Te devolvemos los \$\s?3\.000 de los extras/);
  });
  it("a pagar en el complejo: no habla de devolver", () => {
    const m = extrasSinStockMessage({ ...aviso, paid_online: false }, "Futmates");
    expect(m).not.toContain("devolvemos");
    expect(m).toContain("¿Querés que te guardemos otra cosa?");
  });
  it("push al dueño", () => {
    const p = buildPushPayload("extras_sin_stock", { customer_name: "Fede Gil", booking_id: "b1", missing: aviso.missing });
    expect(p).toMatchObject({ title: "Pagó tarde: faltan extras", url: "/panel/agenda", tag: "extras-b1" });
    expect(p!.body).toContain("Fede Gil pagó después de que venció su reserva y no hay 3 Agua");
  });
});

describe("034", () => {
  const sql = fs.readFileSync(path.join(__dirname, "../../supabase/migrations/034_extras_pago_tarde.sql"), "utf8");
  it("confirm_order_payment devuelve los extras solo si el turno estaba vencido", () => {
    expect(sql).toMatch(/IF v_b\.status = 'expired' THEN\s+v_restore := public\._booking_extras_restore\(p_booking_id\);/);
  });
  it("solo el servidor puede llamar las funciones", () => {
    expect(sql).toContain("REVOKE ALL ON FUNCTION public._booking_extras_restore(uuid) FROM PUBLIC, anon, authenticated;");
    expect(sql).toMatch(/GRANT\s+EXECUTE ON FUNCTION public\.confirm_order_payment\(uuid, text, text, numeric, jsonb\) TO service_role;/);
  });
});
