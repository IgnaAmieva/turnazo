import Link from '@/components/panel/panel-link';
import { can } from "@/lib/panel-perms";
import { NoPerm } from "@/components/panel/no-perm";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getPanelVenues } from "@/lib/supabase/panel-access";
import { getCajaData } from "@/lib/supabase/stock-queries";
import { buildCaja, cajaRange, horaMendoza, fechaCorta, pesos } from "@/lib/caja";
import { Pending032 } from "@/components/panel/pending-032";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Caja" };

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ rango?: string; desde?: string; hasta?: string; _now?: string }> };

/** Caja: "Cuánto entró". Sin cierre: se suma sola con cada turno y cada venta. */
export default async function CajaPage({ params, searchParams }: Props) {
  const { id } = await params;
  const sp = await searchParams;
  const venue = (await getPanelVenues()).find((v) => v.id === id);
  if (!venue) notFound();
  if (!can(venue, "caja")) return <NoPerm venue={venue} perm="caja" />;

  const now = process.env.NODE_ENV !== "production" && sp._now && !Number.isNaN(Date.parse(sp._now)) ? new Date(sp._now) : new Date();
  const range = cajaRange(sp, now);
  const data = await getCajaData(id, range.from, range.to);
  if (!data) return <Pending032 title="Caja" />;
  const caja = buildCaja({ ...data, from: range.from, to: range.to, now });

  const base = `/panel/complejos/${id}/caja`;
  const qs = (o: Record<string, string>) => `?${new URLSearchParams(o).toString()}`;
  const tabs = [
    { key: "hoy", label: "Hoy", href: base },
    { key: "semana", label: "Semana", href: `${base}?rango=semana` },
    { key: "mes", label: "Mes", href: `${base}?rango=mes` },
  ];
  const excel = `${base}/excel${qs(range.key === "fechas" ? { rango: "fechas", desde: range.desde, hasta: range.hasta } : range.key === "hoy" ? {} : { rango: range.key })}`;
  // Barra: Canchas (fuerte), Kiosco (medio), Torneos (suave), del color del texto de la tarjeta: se ve en claro y en oscuro
  const pct = (n: number) => (caja.total > 0 ? (n / caja.total) * 100 : 0);
  const parts = [
    { key: "canchas", label: "Canchas", amount: caja.canchas, tone: "bg-on-primary" },
    { key: "kiosco", label: "Kiosco", amount: caja.kiosco, tone: "bg-on-primary/55" },
    ...(caja.torneos > 0 ? [{ key: "torneos", label: "Torneos", amount: caja.torneos, tone: "bg-on-primary/25" }] : []),
  ];
  const multiDay = range.desde !== range.hasta;

  return (
    <div className="mx-auto max-w-3xl" data-testid="caja">
      <p className="truncate text-xs text-ink-muted">{venue.name}</p>
      <h1 className="mb-3 text-2xl font-extrabold">Caja</h1>

      <nav aria-label="Período" className="mb-4 flex flex-wrap items-center gap-2">
        {tabs.map((t) => (
          <Link key={t.key} href={t.href} aria-current={range.key === t.key ? "page" : undefined} data-testid={`rango-${t.key}`}
            className="flex min-h-11 items-center rounded-full border border-line bg-surface px-4 text-sm font-bold
              aria-[current=page]:border-primary aria-[current=page]:bg-primary aria-[current=page]:text-on-primary">
            {t.label}
          </Link>
        ))}
        <details className="group min-w-0 max-w-full open:w-full" open={range.key === "fechas"}>
          <summary className={`flex min-h-11 cursor-pointer list-none items-center rounded-full border px-4 text-sm font-bold
            ${range.key === "fechas" ? "border-primary bg-primary text-on-primary" : "border-line bg-surface"}`} data-testid="rango-fechas">
            Elegir fechas
          </summary>
          <form method="get" action={base} className="mt-2 flex flex-wrap items-end gap-2 rounded-2xl border border-line bg-surface p-3">
            <input type="hidden" name="rango" value="fechas" />
            <label className="min-w-0 max-w-full text-sm">
              <span className="block font-bold">Desde</span>
              <input type="date" name="desde" defaultValue={range.desde} required className="min-h-11 rounded-xl border border-line bg-surface px-3" />
            </label>
            <label className="min-w-0 max-w-full text-sm">
              <span className="block font-bold">Hasta</span>
              <input type="date" name="hasta" defaultValue={range.hasta} required className="min-h-11 rounded-xl border border-line bg-surface px-3" />
            </label>
            <button type="submit" className="min-h-11 rounded-xl bg-primary px-4 text-sm font-extrabold text-on-primary">Ver</button>
          </form>
        </details>
      </nav>

      {/* Entró */}
      <section className="rounded-3xl bg-primary p-5 text-on-primary" data-testid="entro">
        <p className="text-sm opacity-90">Entró {range.label}</p>
        <p className="text-4xl font-extrabold" data-testid="caja-total">{pesos(caja.total)}</p>
        <div className="mt-3 flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-on-primary/10" aria-hidden="true">
          {parts.map((pt) => pt.amount > 0 && <div key={pt.key} className={`h-full ${pt.tone}`} style={{ width: `${pct(pt.amount)}%` }} />)}
        </div>
        <p className="mt-2 flex flex-wrap justify-between gap-x-3 gap-y-1 text-sm">
          {parts.map((pt) => (
            <span key={pt.key} className="inline-flex items-center gap-1.5">
              <span aria-hidden="true" className={`inline-block h-2.5 w-2.5 rounded-full ${pt.tone}`} />
              {pt.label} {pesos(pt.amount)}
            </span>
          ))}
        </p>
      </section>

      <div className="mt-3 grid grid-cols-2 gap-3">
        <div className="rounded-2xl border border-line bg-surface p-4" data-testid="caja-canchas">
          <p className="text-xs text-ink-muted">Canchas</p>
          <p className="text-2xl font-extrabold">{pesos(caja.canchas)}</p>
          <p className="text-xs text-ink-muted">
            {caja.canchasTurnos} turno{caja.canchasTurnos !== 1 ? "s" : ""}
            {caja.faltaTurnos > 0 ? ` · ${caja.faltaTurnos} sin cobrar` : ""}
          </p>
        </div>
        <div className="rounded-2xl border border-line bg-surface p-4" data-testid="caja-kiosco">
          <p className="text-xs text-ink-muted">Kiosco</p>
          <p className="text-2xl font-extrabold">{pesos(caja.kiosco)}</p>
          <p className="text-xs text-ink-muted">{caja.kioscoVentas} venta{caja.kioscoVentas !== 1 ? "s" : ""}</p>
        </div>
        {caja.torneos > 0 && (
          <div className="col-span-2 rounded-2xl border border-line bg-surface p-4" data-testid="caja-torneos">
            <p className="text-xs text-ink-muted">Torneos</p>
            <p className="text-2xl font-extrabold">{pesos(caja.torneos)}</p>
            <p className="text-xs text-ink-muted">{caja.torneosInscripciones} inscripci{caja.torneosInscripciones !== 1 ? "ones" : "ón"}</p>
          </div>
        )}
      </div>

      <ul className="mt-3 overflow-hidden rounded-2xl border border-line bg-surface" data-testid="por-forma">
        {caja.byMethod.map((m) => (
          <li key={m.method} className="flex min-h-12 items-center justify-between gap-3 border-b border-line px-4 last:border-b-0">
            <span>{m.label}</span>
            <span className="font-extrabold">{pesos(m.amount)}</span>
          </li>
        ))}
      </ul>

      {caja.faltaCobrar > 0 && (
        <details className="mt-3 rounded-2xl bg-warning-soft text-warning" data-testid="falta-cobrar">
          <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 font-extrabold">
            <span>
              Falta cobrar: {pesos(caja.faltaCobrar)}
              {caja.faltaTurnos > 0 && ` de ${caja.faltaTurnos} turno${caja.faltaTurnos !== 1 ? "s" : ""} ya jugado${caja.faltaTurnos !== 1 ? "s" : ""}`}
              {caja.faltaCuenta > 0 && `${caja.faltaTurnos > 0 ? " y" : " de"} ${caja.faltaCuenta} cuenta${caja.faltaCuenta !== 1 ? "s" : ""}`}
            </span>
            <span className="underline underline-offset-4">Ver</span>
          </summary>
          <ul className="border-t border-warning/30 px-4 pb-3 text-sm">
            {caja.pending.map((p, i) => (
              <li key={i} className="flex justify-between gap-3 py-1.5">
                <span>{multiDay ? `${fechaCorta(new Date(new Date(p.at).getTime() - 3 * 3600_000).toISOString().slice(0, 10))} ` : ""}{horaMendoza(p.at)} · {p.what}</span>
                <span className="font-bold">{pesos(p.amount)}</span>
              </li>
            ))}
          </ul>
        </details>
      )}

      <div className="mt-3 flex gap-3">
        <a href={excel} download className="flex min-h-12 flex-1 items-center justify-center rounded-2xl border border-line bg-surface font-extrabold hover:border-primary" data-testid="descargar-excel">
          Descargar Excel
        </a>
      </div>
      <p className="mt-2 text-xs text-ink-muted">No hay que “cerrar la caja”: se suma sola con cada turno y cada venta.</p>

      {/* Detalle */}
      <h2 className="mb-2 mt-6 text-lg font-extrabold">Detalle</h2>
      {caja.rows.length === 0 ? (
        <p className="rounded-2xl border border-line bg-surface px-4 py-6 text-center text-sm text-ink-muted" data-testid="caja-vacia">
          Todavía no entró plata {range.label}.
        </p>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-line bg-surface">
          <table className="w-full text-left text-sm" data-testid="caja-detalle">
            <thead className="hidden text-xs text-ink-muted md:table-header-group">
              <tr className="border-b border-line">
                <th className="px-4 py-2 font-normal">Hora</th>
                <th className="px-4 py-2 font-normal">Qué</th>
                <th className="px-4 py-2 font-normal">Cómo pagó</th>
                <th className="px-4 py-2 font-normal">Quién cargó</th>
                <th className="px-4 py-2 text-right font-normal">Monto</th>
              </tr>
            </thead>
            <tbody>
              {caja.rows.map((r, i) => (
                <tr key={i} className="grid grid-cols-[auto_1fr_auto] gap-x-3 border-b border-line px-4 py-2.5 last:border-b-0 md:table-row md:p-0" data-testid="caja-fila">
                  <td className="text-ink-muted md:px-4 md:py-2.5 md:text-ink">
                    {multiDay && `${fechaCorta(new Date(new Date(r.at).getTime() - 3 * 3600_000).toISOString().slice(0, 10))} `}{horaMendoza(r.at)}
                  </td>
                  <td className="font-bold md:px-4 md:py-2.5 md:font-normal">{r.what}</td>
                  <td className="col-start-2 text-xs text-ink-muted md:px-4 md:py-2.5 md:text-sm md:text-ink">
                    {r.methodLabel}<span className="md:hidden"> · {r.who}</span>
                  </td>
                  <td className="hidden md:table-cell md:px-4 md:py-2.5">{r.who}</td>
                  <td className="col-start-3 row-start-1 text-right font-extrabold md:px-4 md:py-2.5">{pesos(r.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
