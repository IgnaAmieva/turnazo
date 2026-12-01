/**
 * Link propio del complejo (031): formato, sugerencia, palabras reservadas
 * (igual a la base y cubriendo todas las rutas de la app) y ?club=.
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  CLUB_RESERVED, clubParam, clubSlugProblem, fold, isClubSlugFormat, normalizeClubSlug, suggestClubSlug, withClub,
} from "@/lib/club-link";

const ROOT = path.join(__dirname, "../..");

describe("formato y sugerencia", () => {
  it("sugiere el nombre sin espacios, tildes ni mayúsculas", () => {
    expect(suggestClubSlug("Padel Mates")).toBe("padelmates");
    expect(suggestClubSlug("Complejo Padelero Tunuyán")).toBe("complejopadelerotunuyan");
    expect(suggestClubSlug("Ñandú Fútbol 5")).toBe("nandufutbol5");
    expect(suggestClubSlug("El 10 & Cía.")).toBe("el10cia");
    expect(suggestClubSlug("A")).toBe(""); // muy corto: sin sugerencia
    expect(suggestClubSlug("x".repeat(60))).toHaveLength(40);
  });

  it("normaliza lo que escribe el dueño", () => {
    expect(normalizeClubSlug("  Padel-Mates ")).toBe("padel-mates");
    expect(normalizeClubSlug("padel--mates")).toBe("padel-mates");
    expect(normalizeClubSlug("-padel-")).toBe("padel");
    expect(normalizeClubSlug("PÁDEL/mates?")).toBe("padelmates");
  });

  it("formato: 3 a 40, minúsculas, números y guiones en el medio", () => {
    for (const ok of ["abc", "padelmates", "futbol-5", "el10", "a".repeat(40)]) expect(isClubSlugFormat(ok)).toBe(true);
    for (const bad of ["ab", "-abc", "abc-", "a--b", "Padel", "pádel", "padel mates", "a".repeat(41), "a.b", ""]) {
      expect(isClubSlugFormat(bad)).toBe(false);
    }
  });

  it("fold: un carácter por carácter, sin tildes ni mayúsculas", () => {
    expect(fold("Pádel Ñandú TUNUYÁN")).toBe("padel nandu tunuyan");
    expect(fold("Pádel").length).toBe("Pádel".length);
  });
});

describe("palabras reservadas", () => {
  it("rutas de la app, localidades y deportes no se pueden usar", () => {
    expect(clubSlugProblem("panel")).toBe("reserved");
    expect(clubSlugProblem("terminos")).toBe("reserved");
    expect(clubSlugProblem("c")).toBe("format"); // una letra: ni siquiera es un link válido
    expect(clubSlugProblem("tunuyan", ["tunuyan"])).toBe("reserved");
    expect(clubSlugProblem("padelmates")).toBeNull();
    expect(clubSlugProblem("Padel Mates")).toBe("format");
  });

  it("la lista es IGUAL a la de club_slug_reserved() en la última migración que la define (031, 033…)", () => {
    const dir = path.join(ROOT, "supabase/migrations");
    const last = fs.readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()
      .filter((f) => fs.readFileSync(path.join(dir, f), "utf8").includes("FUNCTION public.club_slug_reserved")).pop()!;
    const sql = fs.readFileSync(path.join(dir, last), "utf8");
    const def = sql.slice(sql.lastIndexOf("FUNCTION public.club_slug_reserved"));
    const arr = def.match(/ARRAY\[([\s\S]*?)\]/)?.[1] ?? "";
    const fromSql = [...arr.matchAll(/'([^']+)'/g)].map((m) => m[1]).sort();
    expect(fromSql).toEqual([...CLUB_RESERVED].sort());
  });

  it("cubre todas las rutas fijas de la app y los archivos de /public", () => {
    const dirs = (rel: string) => fs.readdirSync(path.join(ROOT, rel), { withFileTypes: true })
      .filter((d) => d.isDirectory() && !d.name.startsWith("[") && !d.name.startsWith("("))
      .map((d) => d.name);
    const routes = [...dirs("src/app"), ...dirs("src/app/(public)")];
    const files = fs.readdirSync(path.join(ROOT, "src/app")).filter((f) => f.includes(".") && !/.(css|tsx?|jsx?)$/.test(f))
      .concat(fs.readdirSync(path.join(ROOT, "public")))
      .map((f) => f.replace(/\..*$/, "").replace(/-\d+$/, "").replace(/-maskable$/, ""));
    for (const name of [...routes, ...files].filter((n) => /^[a-z0-9-]+$/.test(n))) {
      expect(CLUB_RESERVED as readonly string[], `"${name}" tiene que estar reservado`).toContain(name);
    }
  });
});

describe("?club=", () => {
  it("solo pasa si tiene formato de link", () => {
    expect(clubParam("padelmates")).toBe("padelmates");
    expect(clubParam("../admin")).toBeNull();
    expect(clubParam(["padelmates"])).toBeNull();
    expect(clubParam(null)).toBeNull();
  });
  it("withClub agrega el parámetro con ? o &", () => {
    expect(withClub("/turnos/abc", "padelmates")).toBe("/turnos/abc?club=padelmates");
    expect(withClub("/x?fecha=1", "padelmates")).toBe("/x?fecha=1&club=padelmates");
    expect(withClub("/turnos/abc", null)).toBe("/turnos/abc");
  });
});
