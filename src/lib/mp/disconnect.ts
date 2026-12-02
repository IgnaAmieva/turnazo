/**
 * Desconectar Mercado Pago: un turno pagado online que todavía no terminó lo
 * impide (si se desconecta, no se podría devolver la plata). El mensaje dice
 * cuál es y cuándo se va a poder.
 */
import { formatDateMendoza, formatTimeMendoza } from "@/lib/slots";

/** El turno que bloquea (el que termina último), o "unknown" si una fecha no se pudo leer. */
export type DisconnectBlock = { start: Date; end: Date } | "unknown";

/**
 * Entre los períodos de los turnos pagados (tstzrange de PostgREST:
 * ["2026-11-12 11:00:00+00","2026-11-12 12:30:00+00")), el que todavía no
 * terminó y termina último: hasta entonces no se puede desconectar.
 * Si alguno no se puede leer, se bloquea igual (nunca desconectar con dudas).
 * null = nada lo impide.
 */
export function paidBookingBlockingDisconnect(periods: string[], now: Date): DisconnectBlock | null {
  let last: { start: Date; end: Date } | null = null;
  for (const raw of periods) {
    const [lower, upper] = raw.replace(/^[[(]|[\])]$/g, "").split(",").map((s) => s.replace(/"/g, "").trim());
    const start = new Date(lower), end = new Date(upper);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return "unknown";
    if (end.getTime() <= now.getTime()) continue;
    if (!last || end.getTime() > last.end.getTime()) last = { start, end };
  }
  return last;
}

/** "Tenés un turno pagado el viernes 11 de diciembre a las 20:00. Vas a poder…" */
export function disconnectBlockedMessage(block: DisconnectBlock): string {
  if (block === "unknown") {
    return "Tenés un turno pagado que todavía no se jugó. Vas a poder desconectar Mercado Pago cuando termine ese turno (o si lo cancelás).";
  }
  const day = formatDateMendoza(block.start).replace(",", "");
  return `Tenés un turno pagado el ${day} a las ${formatTimeMendoza(block.start)}. Vas a poder desconectar Mercado Pago cuando termine ese turno (o si lo cancelás).`;
}
