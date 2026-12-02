/**
 * Desconectar Mercado Pago con un turno pagado que no terminó: mensaje claro
 * con el día y la hora (Mendoza) y cuándo se va a poder.
 */
import { describe, expect, it } from "vitest";
import { disconnectBlockedMessage, paidBookingBlockingDisconnect } from "@/lib/mp/disconnect";

const NOW = new Date("2026-12-02T15:00:00Z"); // 12:00 en Mendoza
const P = (a: string, b: string) => `["${a}","${b}")`;

describe("paidBookingBlockingDisconnect", () => {
  it("sin turnos o con turnos ya jugados: nada lo impide", () => {
    expect(paidBookingBlockingDisconnect([], NOW)).toBeNull();
    expect(paidBookingBlockingDisconnect([P("2026-12-01 23:00:00+00", "2026-12-02 00:30:00+00")], NOW)).toBeNull();
  });

  it("un turno en curso (empezó pero no terminó) bloquea", () => {
    const b = paidBookingBlockingDisconnect([P("2026-12-02 14:30:00+00", "2026-12-02 16:00:00+00")], NOW);
    expect(b).not.toBe("unknown");
    expect((b as { start: Date }).start.toISOString()).toBe("2026-12-02T14:30:00.000Z");
  });

  it("con varios, el que termina último (hasta ahí no se puede)", () => {
    const b = paidBookingBlockingDisconnect([
      P("2026-12-11 23:00:00+00", "2026-12-12 00:30:00+00"),
      P("2026-12-05 20:00:00+00", "2026-12-05 21:30:00+00"),
      P("2026-11-30 20:00:00+00", "2026-11-30 21:30:00+00"),
    ], NOW);
    expect((b as { start: Date }).start.toISOString()).toBe("2026-12-11T23:00:00.000Z");
  });

  it("una fecha que no se puede leer bloquea igual", () => {
    expect(paidBookingBlockingDisconnect(["basura"], NOW)).toBe("unknown");
  });
});

describe("disconnectBlockedMessage", () => {
  it("día y hora de Mendoza del turno, y cuándo se va a poder", () => {
    const msg = disconnectBlockedMessage({ start: new Date("2026-12-11T23:00:00Z"), end: new Date("2026-12-12T00:30:00Z") });
    expect(msg).toBe("Tenés un turno pagado el viernes 11 de diciembre a las 20:00. Vas a poder desconectar Mercado Pago cuando termine ese turno (o si lo cancelás).");
    expect(msg).not.toMatch(/pagos activos/);
  });

  it("sin fecha legible: el mismo aviso sin día ni hora", () => {
    expect(disconnectBlockedMessage("unknown")).toMatch(/^Tenés un turno pagado que todavía no se jugó\. Vas a poder desconectar Mercado Pago cuando termine ese turno \(o si lo cancelás\)\.$/);
  });
});
