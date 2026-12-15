import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ALL_PERMS, DEFAULT_PERMS, LEGACY_MANAGER_PERMS, PERMS, can, cleanPerms, isPerm, permLabel } from "@/lib/panel-perms";
import { inviteMessage } from "@/components/panel/team-screen";

const sql = readFileSync("supabase/migrations/041_permisos_empleados.sql", "utf8");

describe("permisos por sección (041)", () => {
  it("la lista es la misma que el CHECK de la base", () => {
    const check = sql.match(/permissions <@ ARRAY\[([^\]]+)\]/)![1];
    expect(check.split(",").map((s) => s.trim().replace(/'/g, ""))).toEqual(ALL_PERMS);
  });
  it("lo del dueño no es un permiso que se pueda habilitar", () => {
    for (const k of ["cobros", "suscripcion", "mercadopago", "complejo", "equipo"]) expect(isPerm(k)).toBe(false);
  });
  it("empleado nuevo: solo agenda; encargados viejos: lo de siempre (igual que la 041)", () => {
    expect(DEFAULT_PERMS).toEqual(["agenda"]);
    const legacy = sql.match(/v_legacy\s+text\[\]\s*:=\s*ARRAY\[([^\]]+)\]/)![1];
    expect(legacy.split(",").map((s) => s.trim().replace(/'/g, ""))).toEqual(LEGACY_MANAGER_PERMS);
  });
  it("cleanPerms descarta lo inválido, repetidos, y ordena", () => {
    expect(cleanPerms(["caja", "cobros", "agenda", "caja", 3, null])).toEqual(["agenda", "caja"]);
    expect(cleanPerms([])).toEqual([]);
  });
  it("can: el dueño todo; el empleado solo lo suyo (alcanza con uno)", () => {
    expect(can({ role: "owner", permissions: [] }, "caja")).toBe(true);
    const emp = { role: "manager" as const, permissions: ["agenda", "ranking"] as const };
    expect(can(emp, "caja")).toBe(false);
    expect(can(emp, "torneos", "clases", "ranking")).toBe(true);
    expect(can(null, "agenda")).toBe(false);
  });
  it("cada permiso tiene nombre y explicación", () => {
    for (const p of PERMS) { expect(p.label.length).toBeGreaterThan(2); expect(p.hint.length).toBeGreaterThan(10); }
    expect(permLabel("caja")).toBe("Caja");
  });
  it("el mensaje de invitación dice qué va a poder usar", () => {
    const m = inviteMessage("Club X", "a@b.com", "https://x/login", ["agenda", "caja", "stock"]);
    expect(m).toContain("Club X");
    expect(m).toContain("vas a poder usar: Agenda y turnos, Stock y ventas, Caja.");
    expect(inviteMessage("Club X", "a@b.com", "https://x/login")).toContain("usar: Agenda y turnos.");
  });
});
