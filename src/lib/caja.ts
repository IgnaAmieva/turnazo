/**
 * Caja ("Cuánto entró"): se arma sola con cada turno y cada venta, sin cierre.
 *
 * Entra plata cuando:
 *  - se aprueba un pago online (seña o total) → Mercado Pago, "App"
 *  - el dueño o el encargado marca un turno "Cobrado" → efectivo o
 *    transferencia, por lo que faltaba del turno
 *  - se cobra una venta del kiosco (en el momento, o al cobrar el turno si
 *    estaba "a la cuenta")
 * Falta cobrar: turnos ya jugados sin cobrar del todo, y lo que quedó a la cuenta.
 */

export type CajaMethod = "efectivo" | "transferencia" | "mercadopago" | "sin_dato";

export const METHOD_LABEL: Record<CajaMethod, string> = {
  efectivo: "Efectivo",
  transferencia: "Transferencia",
  mercadopago: "Mercado Pago (señas y pagos)",
  sin_dato: "Sin dato",
};

export type CajaBooking = {
  id: string;
  customer_name: string | null;
  court_name: string;
  start: string;          // ISO
  end: string;            // ISO
  status: string;
  payment_status: string;
  price_total: number;
  amount_paid: number;
  extras_total: number;
  extras_in_deposit: boolean;
  paid_method: string | null;
  paid_by: string | null;
  paid_at: string | null;
  source: string | null;
  created_by: string | null;
};

export type CajaPayment = { id: string; booking_id: string; amount: number; created_at: string };

export type CajaSale = {
  id: string;
  source: string;            // panel | app
  method: string;            // efectivo | transferencia | cuenta | complejo | sena
  paid_method: string | null;
  paid_at: string | null;
  total: number;
  created_at: string;
  created_by: string | null;
  items: { name: string; qty: number }[];
  booking_id: string | null;
};

/** Inscripción de torneo cobrada (033): entra en la Caja como "Torneo". */
export type CajaTorneo = {
  id: string;
  label: string;             // "Torneo de Verano · Pérez / Gómez"
  paid_at: string;
  paid_method: string | null;
  paid_amount: number;
  paid_by: string | null;
};

export type CajaRow = {
  at: string;               // ISO
  kind: "cancha" | "kiosco" | "torneo";
  what: string;
  method: CajaMethod;
  methodLabel: string;
  who: string;
  amount: number;
};

export type Caja = {
  total: number;
  canchas: number;
  canchasTurnos: number;     // turnos con plata en el rango
  kiosco: number;
  kioscoVentas: number;
  torneos: number;
  torneosInscripciones: number;
  byMethod: { method: CajaMethod; label: string; amount: number }[];
  faltaCobrar: number;
  faltaTurnos: number;       // turnos ya jugados con algo sin cobrar
  faltaCuenta: number;       // ventas a la cuenta sin cobrar
  rows: CajaRow[];           // lo que entró, del más nuevo al más viejo
  pending: { what: string; amount: number; at: string }[];
};

const ONLINE_STATUSES_OK = new Set(["confirmed", "completed", "no_show", "cancelled"]);

function methodOf(m: string | null | undefined): CajaMethod {
  return m === "efectivo" || m === "transferencia" || m === "mercadopago" ? m : "sin_dato";
}

export function itemsLabel(items: { name: string; qty: number }[]): string {
  return items.map((i) => `${i.qty} ${i.name}`).join(" · ");
}

export function buildCaja(input: {
  from: Date;
  to: Date;
  now: Date;
  bookings: CajaBooking[];   // los del complejo con algo en el rango (cobrados, pagados online o jugados)
  payments: CajaPayment[];   // pagos online aprobados de esos turnos (todas las fechas)
  sales: CajaSale[];         // ventas del rango (cobradas o creadas) no anuladas
  names: Record<string, string>;
  me: string | null;
  torneos?: CajaTorneo[];    // inscripciones cobradas en el rango (sin la 033, vacío)
}): Caja {
  const { from, to, now, bookings, payments, sales, names, me } = input;
  const inRange = (iso: string | null) => !!iso && new Date(iso) >= from && new Date(iso) < to;
  const who = (id: string | null) => (!id ? "App" : id === me ? "Vos" : names[id] ?? "Alguien del equipo");
  const turnoLabel = (b: CajaBooking) => `Turno ${b.court_name}${b.customer_name ? ` · ${b.customer_name.split(" ")[0]}` : ""}`;

  const byBooking = new Map<string, CajaPayment[]>();
  for (const p of payments) byBooking.set(p.booking_id, [...(byBooking.get(p.booking_id) ?? []), p]);

  const rows: CajaRow[] = [];
  const pending: Caja["pending"] = [];
  const turnosConPlata = new Set<string>();
  let faltaCobrar = 0, faltaTurnos = 0, faltaCuenta = 0;

  for (const b of bookings) {
    const online = byBooking.get(b.id) ?? [];
    const extrasOnline = b.extras_in_deposit ? b.extras_total : 0;
    const onlineTotal = online.reduce((s, p) => s + p.amount, 0);
    // Lo online que es del turno (sin los extras que se pagaron con la seña)
    const onlineCanchas = Math.max(0, onlineTotal - (online.length > 0 ? extrasOnline : 0));

    // Pagos online: entran cuando se aprueban
    if (ONLINE_STATUSES_OK.has(b.status)) {
      for (const p of online) {
        if (!inRange(p.created_at)) continue;
        const canchaPart = Math.max(0, p.amount - extrasOnline);
        if (canchaPart > 0) {
          rows.push({ at: p.created_at, kind: "cancha", what: turnoLabel(b), method: "mercadopago",
            methodLabel: "Mercado Pago", who: "App", amount: canchaPart });
          turnosConPlata.add(b.id);
        }
      }
    }

    // Cobrado en el complejo: lo que faltaba del turno
    if (b.payment_status === "paid") {
      const atVenue = Math.max(0, b.price_total - onlineCanchas);
      const at = b.paid_at ?? (b.source === "manual" || online.length === 0 ? b.start : null);
      if (atVenue > 0 && at && inRange(at)) {
        const method = b.paid_at ? methodOf(b.paid_method) : "sin_dato";
        rows.push({ at, kind: "cancha", what: turnoLabel(b), method,
          methodLabel: online.length > 0 ? `Seña MP + ${METHOD_LABEL[method].toLowerCase()}` : METHOD_LABEL[method],
          who: b.paid_at ? who(b.paid_by) : "Sin dato", amount: atVenue });
        turnosConPlata.add(b.id);
      }
    }

    // Falta cobrar: ya se jugó y no se cobró todo
    const played = new Date(b.end) <= now && inRange(b.start);
    if (played && (b.status === "confirmed" || b.status === "completed") && b.payment_status !== "paid") {
      const owed = Math.max(0, b.price_total - onlineCanchas);
      if (owed > 0) {
        faltaCobrar += owed;
        faltaTurnos += 1;
        pending.push({ what: turnoLabel(b), amount: owed, at: b.start });
      }
    }
  }

  let kiosco = 0, kioscoVentas = 0;
  for (const s of sales) {
    if (s.paid_at && inRange(s.paid_at)) {
      const method = methodOf(s.paid_method);
      rows.push({ at: s.paid_at, kind: "kiosco", what: itemsLabel(s.items), method,
        methodLabel: s.method === "cuenta" ? `${METHOD_LABEL[method]} (a la cuenta)` : METHOD_LABEL[method],
        who: who(s.created_by), amount: s.total });
      kiosco += s.total;
      kioscoVentas += 1;
    } else if (!s.paid_at && (s.method === "cuenta" || s.method === "complejo") && inRange(s.created_at)) {
      faltaCobrar += s.total;
      faltaCuenta += 1;
      pending.push({ what: `${itemsLabel(s.items)} (a la cuenta)`, amount: s.total, at: s.created_at });
    }
  }

  let torneos = 0, torneosInscripciones = 0;
  for (const t of input.torneos ?? []) {
    if (!inRange(t.paid_at) || !(t.paid_amount > 0)) continue;
    const method = methodOf(t.paid_method);
    rows.push({ at: t.paid_at, kind: "torneo", what: t.label, method, methodLabel: METHOD_LABEL[method],
      who: who(t.paid_by), amount: t.paid_amount });
    torneos += t.paid_amount;
    torneosInscripciones += 1;
  }

  rows.sort((a, b) => b.at.localeCompare(a.at));
  pending.sort((a, b) => a.at.localeCompare(b.at));
  const canchas = rows.filter((r) => r.kind === "cancha").reduce((s, r) => s + r.amount, 0);
  const order: CajaMethod[] = ["efectivo", "transferencia", "mercadopago", "sin_dato"];
  const byMethod = order
    .map((m) => ({ method: m, label: METHOD_LABEL[m], amount: rows.filter((r) => r.method === m).reduce((s, r) => s + r.amount, 0) }))
    .filter((m) => m.amount > 0 || m.method !== "sin_dato");

  return {
    total: canchas + kiosco + torneos,
    canchas,
    canchasTurnos: turnosConPlata.size,
    kiosco,
    kioscoVentas,
    torneos,
    torneosInscripciones,
    byMethod,
    faltaCobrar,
    faltaTurnos,
    faltaCuenta,
    rows,
    pending,
  };
}

// ---------------------------------------------------------------------------
// Rangos: Hoy / Semana / Mes / fechas (hora de Mendoza, UTC-3 sin horario de verano)
// ---------------------------------------------------------------------------

export type CajaRange = { key: "hoy" | "semana" | "mes" | "fechas"; desde: string; hasta: string; from: Date; to: Date; label: string };

const DAY = 86_400_000;
const mendozaMidnight = (ymd: string) => new Date(`${ymd}T03:00:00.000Z`);
const ymdOf = (d: Date) => new Date(d.getTime() - 3 * 3600_000).toISOString().slice(0, 10);
const addDays = (ymd: string, n: number) => ymdOf(new Date(mendozaMidnight(ymd).getTime() + n * DAY));
const isYmd = (s: string | undefined): s is string => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));

/** Rango elegido. `hasta` es inclusive para el usuario; `to` es exclusivo. */
export function cajaRange(params: { rango?: string; desde?: string; hasta?: string }, now: Date): CajaRange {
  const today = ymdOf(now);
  const make = (key: CajaRange["key"], desde: string, hasta: string, label: string): CajaRange =>
    ({ key, desde, hasta, from: mendozaMidnight(desde), to: mendozaMidnight(addDays(hasta, 1)), label });

  if (params.rango === "semana") {
    // Semana de lunes a hoy
    const wd = (new Date(mendozaMidnight(today).getTime()).getUTCDay() + 6) % 7;
    return make("semana", addDays(today, -wd), today, "esta semana");
  }
  if (params.rango === "mes") return make("mes", `${today.slice(0, 8)}01`, today, "este mes");
  if (params.rango === "fechas" && isYmd(params.desde)) {
    let desde = params.desde, hasta = isYmd(params.hasta) ? params.hasta : params.desde;
    if (hasta < desde) [desde, hasta] = [hasta, desde];
    // Hasta un año, para no pedir de más
    if (mendozaMidnight(hasta).getTime() - mendozaMidnight(desde).getTime() > 366 * DAY) hasta = addDays(desde, 366);
    return make("fechas", desde, hasta, desde === hasta ? fechaCorta(desde) : `del ${fechaCorta(desde)} al ${fechaCorta(hasta)}`);
  }
  return make("hoy", today, today, "hoy");
}

export function fechaCorta(ymd: string): string {
  const [, m, d] = ymd.split("-");
  return `${Number(d)}/${Number(m)}`;
}

export function pesos(n: number): string {
  return `$${Math.round(n).toLocaleString("es-AR")}`;
}

export function horaMendoza(iso: string): string {
  return new Date(new Date(iso).getTime() - 3 * 3600_000).toISOString().slice(11, 16);
}
