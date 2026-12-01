/** Precio como lo escribe la gente: "$ 2.800", "2800", "2.800,50", "1500.5". */
export function parsePrice(raw: string): number | null {
  const s = raw.replace(/[$\s]/g, "");
  if (!s || !/^[\d.,]+$/.test(s)) return null;
  // Con coma: la coma es decimal y los puntos son de miles
  if (s.includes(",")) {
    const n = Number(s.replace(/\./g, "").replace(",", "."));
    return Number.isFinite(n) ? n : null;
  }
  // Sin coma: los puntos seguidos de 3 cifras son de miles ("2.800", "1.250.000")
  const n = Number(/^\d{1,3}(\.\d{3})+$/.test(s) ? s.replace(/\./g, "") : s);
  return Number.isFinite(n) ? n : null;
}
