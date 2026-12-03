import Link from "next/link";
import { can } from "@/lib/panel-perms";
import { NoPerm } from "@/components/panel/no-perm";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPanelVenues } from "@/lib/supabase/panel-access";
import { formatArgentinePhone } from "@/lib/phone";
import { WEEKDAYS, fmtDay } from "@/lib/fijos";
import EndRecurringButton from "@/components/panel/end-recurring-button";

export const metadata: Metadata = { title: "Turnos fijos" };

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ nuevo?: string; choques?: string }> };

/** Turnos fijos del complejo (037): los activos y los que terminaron. */
export default async function FijosPage({ params, searchParams }: Props) {
  const { id } = await params;
  const { nuevo, choques } = await searchParams;
  // authenticated no tiene SELECT sobre recurring_bookings (la 037 solo da las funciones):
  // se lee con el cliente del servidor, siempre filtrado por ESTE complejo y solo
  // después de verificar que el usuario es del equipo (getPanelVenues, y el layout).
  const venue = (await getPanelVenues()).find((v) => v.id === id);
  if (!venue) notFound();
  if (!can(venue, "fijos")) return <NoPerm venue={venue} perm="fijos" />;
  const { data, error } = await createAdminClient()
    .from("recurring_bookings")
    .select("id, weekday, start_time, duration_min, customer_name, customer_phone, starts_on, ends_on, active, courts(name)")
    .eq("venue_id", id)
    .order("active", { ascending: false })
    .order("weekday")
    .order("start_time");
  if (error) console.error("[fijos] list", error.code, error.message);
  const rows = data ?? [];
  const conflicts = (choques ?? "").split(",").filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d));

  return (
    <div className="mx-auto max-w-2xl" data-testid="fijos">
      <p className="truncate text-xs text-ink-muted">{venue.name}</p>
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold">Turnos fijos</h1>
          <p className="mt-0.5 text-sm text-ink-muted">El mismo día y hora todas las semanas. Nadie más puede reservar ese horario.</p>
        </div>
        <Link href={`/panel/complejos/${id}/fijos/nuevo`} data-testid="nuevo-fijo"
          className="inline-flex min-h-11 shrink-0 items-center rounded-full bg-primary px-4 text-sm font-extrabold text-on-primary">
          + Turno fijo
        </Link>
      </div>

      {nuevo && (
        <div role="status" data-testid="fijo-creado" className="mb-4 rounded-2xl border border-line bg-surface-2 p-3 text-sm text-ink">
          <strong>Turno fijo guardado.</strong> Ya aparece en la agenda de las próximas 12 semanas (y se sigue sumando solo).
          {conflicts.length > 0 && (
            <span className="mt-1 block text-warning" data-testid="fijo-choques">
              Estos días ya había otro turno a esa hora y no se cargó: {conflicts.map(fmtDay).join(", ")}.
            </span>
          )}
        </div>
      )}

      {rows.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-line p-6 text-center">
          <p className="font-extrabold">Todavía no hay turnos fijos</p>
          <p className="mt-1 text-sm text-ink-muted">Por ejemplo: “Los martes a las 20:00, Juan, cancha 1”.</p>
        </div>
      ) : (
        <ul className="overflow-hidden rounded-2xl border border-line bg-surface">
          {rows.map((r) => (
            <li key={r.id} data-testid="fijo" data-activo={r.active ? "si" : "no"}
              className={`flex items-center gap-3 border-b border-line px-4 py-3 last:border-b-0 ${r.active ? "" : "opacity-70"}`}>
              <div className="min-w-0 flex-1">
                <p className="truncate font-extrabold">{r.customer_name}</p>
                <p className="text-sm text-ink">
                  {WEEKDAYS[r.weekday]} {r.start_time.slice(0, 5)} · {r.duration_min} min · {(r.courts as { name: string } | null)?.name ?? ""}
                </p>
                <p className="text-xs text-ink-muted">
                  {formatArgentinePhone(r.customer_phone)} · desde {fmtDay(r.starts_on)}
                  {r.ends_on ? ` hasta ${fmtDay(r.ends_on)}` : ""}{r.active ? "" : " · terminado"}
                </p>
              </div>
              {r.active && <EndRecurringButton venueId={id} recurringId={r.id} name={r.customer_name} />}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
