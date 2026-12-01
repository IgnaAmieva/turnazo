/**
 * mejoras-dic: etiquetas de torneos por deporte (038), turnos fijos (037) y
 * cuenta de jugador (036). Lógica pura.
 */
import { describe, expect, it } from "vitest";
import { TORNEO_RAMAS, ramaLabel, torneoCats, torneoLabel, unitLabel } from "@/lib/torneos";
import { fmtDay, weekdayOf, WEEKDAYS } from "@/lib/fijos";
import { isPlayerUser, playerData } from "@/lib/player-account";

describe("torneos por deporte", () => {
  it("pádel: rama y categoría como siempre", () => {
    expect(torneoLabel({ sport: "padel", rama: "masculino", cat_min: 3, cat_max: 4 })).toBe("Masculino 3ª + 4ª");
    expect(torneoLabel({ rama: "femenino", cat_min: 5, cat_max: 5 })).toBe("Femenino 5ª");
  });
  it("mixto en las tres ramas de torneo", () => {
    expect(TORNEO_RAMAS.map((r) => r.value)).toEqual(["masculino", "femenino", "mixto"]);
    expect(ramaLabel("mixto")).toBe("Mixto");
    expect(torneoLabel({ sport: "padel", rama: "mixto", cat_min: 3, cat_max: 3 })).toBe("Mixto 3ª");
  });
  it("tenis: con nivel o sin nivel", () => {
    expect(torneoLabel({ sport: "tenis", rama: "mixto", cat_min: null, cat_max: null })).toBe("Tenis Mixto");
    expect(torneoLabel({ sport: "tenis", rama: "femenino", cat_min: 2, cat_max: 3 })).toBe("Tenis Femenino 2ª + 3ª");
  });
  it("fútbol: equipos de 5, 7 u 11", () => {
    expect(torneoLabel({ sport: "futbol", rama: "masculino", cat_min: null, cat_max: null, team_size: 7 })).toBe("Fútbol 7 · Masculino");
    expect(unitLabel("futbol")).toBe("equipos");
    expect(unitLabel("futbol", 1)).toBe("equipo");
    expect(unitLabel("padel")).toBe("parejas");
    expect(unitLabel("tenis", 1)).toBe("pareja");
  });
  it("categorías del torneo", () => {
    expect(torneoCats({ cat_min: 3, cat_max: 4 })).toEqual([3, 4]);
    expect(torneoCats({ cat_min: 6, cat_max: 6 })).toEqual([6]);
    expect(torneoCats({ cat_min: null, cat_max: null })).toEqual([]);
  });
});

describe("turnos fijos", () => {
  it("día de la semana como court_hours (0 = domingo)", () => {
    expect(weekdayOf("2026-12-06")).toBe(0);
    expect(weekdayOf("2026-12-04")).toBe(5);
    expect(WEEKDAYS[5]).toBe("Viernes");
  });
  it("fecha corta", () => {
    expect(fmtDay("2026-12-09")).toBe("mié 9/12");
  });
});

describe("cuenta de jugador", () => {
  it("se reconoce por el tipo del alta", () => {
    expect(isPlayerUser({ user_metadata: { tipo: "jugador" } })).toBe(true);
    expect(isPlayerUser({ user_metadata: {} })).toBe(false);
    expect(isPlayerUser(null)).toBe(false);
  });
  it("nombre y teléfono guardados (vacíos si no hay)", () => {
    expect(playerData({ user_metadata: { nombre: "Ana", telefono: "2622 123456" } })).toEqual({ nombre: "Ana", telefono: "2622 123456" });
    expect(playerData({ user_metadata: { nombre: 3 } })).toEqual({ nombre: "", telefono: "" });
  });
});
