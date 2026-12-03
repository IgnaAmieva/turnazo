import Link from "next/link";
import { can } from "@/lib/panel-perms";
import { NoPerm } from "@/components/panel/no-perm";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getPanelVenues } from "@/lib/supabase/panel-access";
import { getVenueCourts } from "@/lib/supabase/panel-queries";
import { todayInMendoza } from "@/lib/slots";
import RecurringForm from "@/components/panel/recurring-form";

export const metadata: Metadata = { title: "Nuevo turno fijo" };

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ fecha?: string; cancha?: string; hora?: string }> };

export default async function NuevoFijoPage({ params, searchParams }: Props) {
  const { id } = await params;
  const q = await searchParams;
  const [venues, courts] = await Promise.all([getPanelVenues(), getVenueCourts(id)]);
  const venue = venues.find((v) => v.id === id);
  if (!venue) notFound();
  if (!can(venue, "fijos")) return <NoPerm venue={venue} perm="fijos" />;
  const active = courts.filter((c) => c.active);
  const today = todayInMendoza();
  const fecha = q.fecha && /^\d{4}-\d{2}-\d{2}$/.test(q.fecha) && q.fecha >= today ? q.fecha : today;

  return (
    <div className="mx-auto max-w-xl">
      <Link href={`/panel/complejos/${id}/fijos`} className="inline-flex min-h-11 items-center text-sm font-semibold text-ink-muted hover:text-ink">← Turnos fijos</Link>
      <h1 className="text-2xl font-extrabold">Nuevo turno fijo</h1>
      <p className="mb-4 mt-0.5 text-sm text-ink-muted">Se repite todas las semanas. Se cobra en la caja como cualquier turno.</p>
      {active.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-line p-6 text-center text-sm">Primero cargá una cancha.</p>
      ) : (
        <RecurringForm
          venueId={id}
          courts={active.map((c) => ({ id: c.id, name: c.name, sport_name: c.sport_name, slot_minutes: c.slot_minutes }))}
          initial={{ fecha, cancha: active.some((c) => c.id === q.cancha) ? q.cancha! : active[0].id, hora: q.hora && /^\d{2}:\d{2}$/.test(q.hora) ? q.hora : "" }}
        />
      )}
    </div>
  );
}
