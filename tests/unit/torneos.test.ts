import { describe, expect, it } from "vitest";
import {
  ACTIVE_LABEL, activeState, addWin, categoryEnabled, categoryLabel, categoryRange, classSpotsLeft, daysLabel, daysPlural, isoDow,
  moveMessage, profeMessage, sortRanking, toggleCategory, tournamentDates, tournamentDays, tournamentState, winsLabel,
} from "@/lib/torneos";
import { buildCaja } from "@/lib/caja";

describe("categorías: una, o dos seguidas", () => {
  it("tocar arma 3ª, después 3ª+4ª; con dos el resto se apaga", () => {
    let s = toggleCategory([], 3);
    expect(s).toEqual([3]);
    s = toggleCategory(s, 4);
    expect(s).toEqual([3, 4]);
    expect(categoryEnabled(s, 5)).toBe(false);
    expect(categoryEnabled(s, 2)).toBe(false);
    expect(categoryEnabled(s, 3)).toBe(true);
    expect(toggleCategory(s, 6)).toEqual([3, 4]); // apagada: no cambia
    expect(categoryRange(s)).toEqual({ min: 3, max: 4 });
    expect(categoryLabel(3, 4)).toBe("3ª + 4ª");
  });
  it("salteada arranca de nuevo; tocar la marcada la saca", () => {
    expect(toggleCategory([3], 5)).toEqual([5]);
    expect(toggleCategory([3, 4], 3)).toEqual([4]);
    expect(toggleCategory([5], 4)).toEqual([4, 5]);
  });
  it("categoryRange rechaza salteadas, tres o ninguna", () => {
    expect(categoryRange([3, 5])).toBeNull();
    expect(categoryRange([3, 4, 5])).toBeNull();
    expect(categoryRange([])).toBeNull();
    expect(categoryRange([7])).toEqual({ min: 7, max: 7 });
  });
});

describe("fechas y estado del torneo", () => {
  it("un día, dos días seguidos o más", () => {
    expect(tournamentDates("2026-11-14", "2026-11-14")).toBe("Sáb 14");
    expect(tournamentDates("2026-11-14", "2026-11-15")).toBe("Sáb 14 y Dom 15");
    expect(tournamentDates("2026-11-13", "2026-11-15")).toBe("Vie 13 al Dom 15");
    expect(tournamentDays("2026-11-30", "2026-12-01")).toEqual(["2026-11-30", "2026-12-01"]);
  });
  it("abierta / completo / cerrada / terminado", () => {
    const t = { start_date: "2026-12-10", end_date: "2026-12-11", capacity: 16, closed: false };
    expect(tournamentState(t, 12, "2026-12-01")).toBe("abierta");
    expect(tournamentState(t, 16, "2026-12-01")).toBe("completo");
    expect(tournamentState({ ...t, closed: true }, 2, "2026-12-01")).toBe("cerrada");
    expect(tournamentState(t, 2, "2026-12-11")).toBe("cerrada"); // ya empezó
    expect(tournamentState(t, 2, "2026-12-12")).toBe("terminado");
  });
});

describe("ranking", () => {
  it("ganados por categoría", () => {
    let w = addWin({}, 3);
    w = addWin(w, 3);
    w = addWin(w, 4);
    expect(winsLabel(w)).toBe("🏆 3 ganados · 3ª ×2, 4ª ×1");
    expect(winsLabel(addWin(w, 4, -1))).toBe("🏆 2 ganados · 3ª ×2");
    expect(winsLabel({})).toBe("Sin torneos ganados");
  });
  it("orden: puntos, después ganados, después nombre", () => {
    const rows = sortRanking([
      { name: "Bruno", points: 100, wins: {} },
      { name: "Ana", points: 100, wins: { "3": 1 } },
      { name: "Carla", points: 250, wins: {} },
    ]);
    expect(rows.map((r) => r.name)).toEqual(["Carla", "Ana", "Bruno"]);
  });
});

describe("clases", () => {
  it("días ISO y textos", () => {
    expect(isoDow("2026-11-30")).toBe(1); // lunes
    expect(isoDow("2026-12-06")).toBe(7); // domingo
    expect(daysPlural([4, 2])).toBe("martes y jueves");
    expect(daysPlural([1, 3, 6])).toBe("lunes, miércoles y sábados");
    expect(daysLabel([2, 4])).toBe("Martes y jueves");
    expect(classSpotsLeft({ capacity: 6, taken: 6 })).toBe(0);
  });
  it("el mensaje al profe es exactamente el pedido", () => {
    expect(profeMessage({ profe: "Martín", days: [2, 4], start: "20:00:00", venue: "Pádel Norte" }))
      .toBe("Hola Martín! Vi en Depoturnos que hay entrenamiento los martes y jueves a las 20:00 en Pádel Norte y me gustaría empezar. ¿Hay lugar?");
    expect(profeMessage({ profe: "Sol", days: [1, 2, 3, 4, 5, 6, 7], start: "09:30", venue: "X" }))
      .toContain("hay entrenamiento todos los días a las 09:30");
  });
});

describe("mover de categoría: aviso por WhatsApp", () => {
  const base = { player1: "Juan Pérez", venue: "Pádel Norte", from: "Torneo de Verano", category: 5 };
  it("pasados a otro torneo", () => {
    expect(moveMessage({ ...base, result: "moved", target: { name: "Relámpago", dates: "Sáb 14" } }))
      .toBe("¡Hola Juan! Te escribimos de Pádel Norte. Como son de 5ª, los pasamos del torneo Torneo de Verano al Relámpago (Sáb 14). ¡Los esperamos!");
  });
  it("sacados o cambiados dentro del torneo", () => {
    expect(moveMessage({ ...base, result: "removed" })).toContain("esta vez no pueden jugar");
    expect(moveMessage({ ...base, result: "category" })).toContain("los pasamos a 5ª");
  });
});

describe("caja: lo cobrado de torneos entra como 'Torneo'", () => {
  it("suma al total y aparece en el detalle", () => {
    const from = new Date("2026-12-01T03:00:00Z"), to = new Date("2026-12-02T03:00:00Z");
    const caja = buildCaja({
      from, to, now: new Date("2026-12-01T20:00:00Z"), bookings: [], payments: [], sales: [], names: {}, me: "u1",
      torneos: [
        { id: "t1", label: "🏆 Verano · Pérez / Gómez", paid_at: "2026-12-01T15:00:00Z", paid_method: "efectivo", paid_amount: 30000, paid_by: "u1" },
        { id: "t2", label: "fuera de rango", paid_at: "2026-11-30T15:00:00Z", paid_method: "efectivo", paid_amount: 30000, paid_by: "u1" },
      ],
    });
    expect(caja.torneos).toBe(30000);
    expect(caja.torneosInscripciones).toBe(1);
    expect(caja.total).toBe(30000);
    expect(caja.rows[0]).toMatchObject({ kind: "torneo", who: "Vos", method: "efectivo" });
  });
});

describe("activeState (franja de torneos del inicio)", () => {
  const t = { start_date: "2026-12-05", end_date: "2026-12-06", capacity: 16, closed: false };
  it("antes de empezar: 'abierta' solo con lugar y sin cerrar", () => {
    expect(activeState(t, 3, "2026-12-01")).toBe("abierta");
    expect(activeState(t, 16, "2026-12-01")).toBeNull();
    expect(activeState({ ...t, closed: true }, 3, "2026-12-01")).toBeNull();
  });
  it("del primer al último día: 'en-juego'; después, nada", () => {
    expect(activeState(t, 16, "2026-12-05")).toBe("en-juego");
    expect(activeState(t, 3, "2026-12-06")).toBe("en-juego");
    expect(activeState(t, 3, "2026-12-07")).toBeNull();
  });
  it("etiquetas", () => {
    expect(ACTIVE_LABEL.abierta).toBe("Inscripción abierta");
    expect(ACTIVE_LABEL["en-juego"]).toBe("En juego · ver resultados");
  });
});
