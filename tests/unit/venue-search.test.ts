/** Buscador del inicio: nombre, localidad, deporte y formato, sin tildes ni mayúsculas. */
import { describe, expect, it } from "vitest";
import { searchVenues } from "@/lib/venue-search";
import type { SearchEntry } from "@/lib/supabase/queries";

const e = (name: string, localityName: string, sportName: string, formats: string[] = []): SearchEntry => ({
  id: name, name, logoPath: null, localitySlug: localityName.toLowerCase(), localityName,
  sportSlug: sportName.toLowerCase(), sportName, formats,
});

const ALL = [
  e("Padel Mates", "Tunuyán", "Pádel"),
  e("Mundo Pádel", "San Carlos", "Pádel"),
  e("La Canchita", "Tunuyán", "Fútbol", ["Fútbol 5"]),
  e("El Potrero", "Tupungato", "Fútbol", ["Fútbol 7"]),
];
const names = (q: string) => searchVenues(ALL, q).map((h) => h.entry.name);

describe("searchVenues", () => {
  it("por nombre, sin tildes ni mayúsculas", () => {
    expect(names("padel ma")).toEqual(["Padel Mates"]);
    expect(names("MUNDO PADEL")).toEqual(["Mundo Pádel"]);
    expect(names("pádel")).toEqual(["Mundo Pádel", "Padel Mates"]);
  });

  it("por localidad o deporte", () => {
    expect(names("tunuyan")).toEqual(["La Canchita", "Padel Mates"]);
    expect(names("san carlos")).toEqual(["Mundo Pádel"]);
    expect(names("futbol")).toEqual(["El Potrero", "La Canchita"]);
  });

  it("por formato y localidad juntos: \"futbol 5 tunuyan\"", () => {
    expect(names("futbol 5 tunuyan")).toEqual(["La Canchita"]);
    expect(names("futbol 7 tunuyan")).toEqual([]);
  });

  it("primero los que coinciden por el nombre", () => {
    // "canchita" está en el nombre; los demás no
    expect(names("canchita")).toEqual(["La Canchita"]);
    // "padel": los dos tienen el deporte, pero Mundo Pádel y Padel Mates lo tienen también en el nombre
    expect(names("padel tunuyan")).toEqual(["Padel Mates"]);
  });

  it("marca en el nombre lo que coincide (para resaltar)", () => {
    const [hit] = searchVenues(ALL, "padel ma");
    expect(hit.marks).toEqual([[0, 5], [6, 8]]);
    const [mundo] = searchVenues(ALL, "PADEL mundo");
    expect(mundo.marks).toEqual([[0, 5], [6, 11]]); // "Mundo" y "Pádel" (con tilde en el original)
  });

  it("vacío o sin coincidencias: nada", () => {
    expect(searchVenues(ALL, "   ")).toEqual([]);
    expect(searchVenues(ALL, "zzz")).toEqual([]);
  });
});
