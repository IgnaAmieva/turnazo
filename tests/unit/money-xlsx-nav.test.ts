import { describe, expect, it } from "vitest";
import { parsePrice } from "@/lib/money";
import { buildXlsx, crc32 } from "@/lib/xlsx";
import { currentVenueId, sectionOf, venueHref, MORE_ITEMS, SECTIONS, navVisible } from "@/lib/panel-nav";
import { ALL_PERMS, type Perm } from "@/lib/panel-perms";

describe("parsePrice", () => {
  it.each([
    ["1500", 1500], ["$ 2.800", 2800], ["2.800,50", 2800.5], ["1.250.000", 1250000], ["1500.5", 1500.5], ["  $3000 ", 3000],
  ])("%s → %s", (raw, n) => expect(parsePrice(raw)).toBe(n));
  it.each(["", "abc", "-5", "$"])("%s → null", (raw) => expect(parsePrice(raw)).toBeNull());
});

describe("xlsx", () => {
  it("crc32 estándar", () => {
    expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
  });
  it("arma un zip con la hoja, números como números y texto escapado", () => {
    const bytes = buildXlsx("Caja", [["Qué", "Monto"], ["Agua & <hielo>", 1500]], [20, 10]);
    expect(bytes[0]).toBe(0x50); // P
    expect(bytes[1]).toBe(0x4b); // K
    const text = new TextDecoder().decode(bytes);
    expect(text).toContain("xl/worksheets/sheet1.xml");
    expect(text).toContain("Agua &amp; &lt;hielo&gt;");
    expect(text).toMatch(/<c r="B2"[^>]*><v>1500<\/v><\/c>/);
    expect(text).toContain('name="Caja"');
  });
});

describe("panel-nav", () => {
  const V1 = "b2c3d4e5-0000-0000-0000-000000000001";
  const V2 = "b2c3d4e5-0000-0000-0000-000000000002";
  const venues = [{ id: V1, name: "A", role: "owner" as const, permissions: [] }, { id: V2, name: "B", role: "manager" as const, permissions: [] }];

  it("el complejo sale de la URL, si es del usuario", () => {
    expect(currentVenueId(`/panel/complejos/${V2}/stock`, venues)).toBe(V2);
    expect(currentVenueId("/panel/complejos/ffffffff-0000-0000-0000-000000000009/stock", venues)).toBe(V1);
    expect(currentVenueId("/panel/complejos", [])).toBeNull();
  });
  it("sección activa", () => {
    expect(sectionOf(`/panel/complejos/${V1}/caja`)).toBe("caja");
    expect(sectionOf(`/panel/complejos/${V1}`)).toBe("complejo");
    expect(sectionOf(`/panel/complejos/${V1}/suscripcion`)).toBe("cobros");
    expect(sectionOf(`/panel/complejos/${V1}/canchas/nuevo`)).toBe("canchas");
    expect(sectionOf("/panel/agenda")).toBe("agenda");
    expect(sectionOf("/panel/complejos")).toBeNull();
  });
  it("links", () => {
    expect(venueHref(V1, "stock")).toBe(`/panel/complejos/${V1}/stock`);
    expect(venueHref(V1, "complejo")).toBe(`/panel/complejos/${V1}`);
    expect(venueHref(null, "agenda")).toBe("/panel/agenda");
  });
  it("equipo, Mi complejo y cobros son solo del dueño; el resto de \"Más\" según permisos", () => {
    expect(MORE_ITEMS.filter((i) => i.ownerOnly).map((i) => i.key)).toEqual(["equipo", "complejo", "cobros"]);
    const emp = (permissions: Perm[]) => ({ role: "manager" as const, permissions });
    const ver = (permissions: Perm[]) => MORE_ITEMS.filter((i) => navVisible(emp(permissions), i)).map((i) => i.key);
    expect(ver(["agenda"])).toEqual(["bloqueados"]);
    expect(ver(["agenda", "fijos", "canchas", "historias"])).toEqual(["fijos", "canchas", "historia", "bloqueados"]);
    expect(ver([...ALL_PERMS])).not.toContain("cobros");
    expect(MORE_ITEMS.every((i) => navVisible({ role: "owner", permissions: [] }, i))).toBe(true);
  });
  it("la barra del empleado muestra solo lo habilitado (Torneos con torneos, clases o ranking)", () => {
    const bar = (permissions: Perm[]) => SECTIONS.filter((s) => navVisible({ role: "manager", permissions }, s)).map((s) => s.key);
    expect(bar(["agenda"])).toEqual(["agenda", "mas"]);
    expect(bar(["ranking", "caja"])).toEqual(["torneos", "caja", "mas"]);
    expect(SECTIONS.filter((s) => navVisible({ role: "owner", permissions: [] }, s))).toHaveLength(5);
  });
});
