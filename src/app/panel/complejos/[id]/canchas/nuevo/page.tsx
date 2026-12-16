import { createClient } from "@/lib/supabase/server";
import { notFound } from "next/navigation";
import Link from "next/link";
import { getPanelVenue } from "@/lib/supabase/panel-access";
import { can } from "@/lib/panel-perms";
import { NoPerm } from "@/components/panel/no-perm";
import { getSports } from "@/lib/supabase/queries";
import { createCourtAction } from "@/app/actions/panel";
import { CourtForm } from "@/components/panel/court-form";
import { CourtSteps } from "@/components/panel/court-steps";

/** Paso 1 de 3: datos de la cancha. Al guardar, sigue a los precios. */
export default async function NuevaCanchaPage({
  params, searchParams,
}: {
  searchParams: Promise<{ duplicar?: string }>;
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const [venue, sports] = await Promise.all([
    getPanelVenue(id),
    getSports(),
  ]);

  if (!venue) notFound();
  if (!can(venue, "canchas")) return <NoPerm venue={venue} perm="canchas" />;

  const { duplicar } = await searchParams;
  if (duplicar) {
    const db = await createClient();
    const [source, list] = await Promise.all([
      db.from("courts").select("id,name,sport_id,slot_minutes,active,surface,covered,lit,has_locker_room,format,notes,court_hours(weekday,open_time,close_time),court_prices(weekday,from_time,to_time,price)")
        .eq("venue_id", id).eq("id", duplicar).maybeSingle(),
      db.from("courts").select("name").eq("venue_id", id),
    ]);
    if (!source.data || !list.data) notFound();
    const { court_hours, court_prices, ...court } = source.data;
    const names = new Set(list.data.map(c => c.name.trim().toLowerCase()));
    const root = ("Copia de " + court.name).slice(0, 54).trim();
    let name = root;
    for (let i = 2; names.has(name.toLowerCase()); i++) name = root + " " + i;
    return <div className="max-w-lg">
      <Link href={`/panel/complejos/${id}/canchas`} className="mb-3 inline-flex min-h-11 items-center text-sm text-ink-muted">← Canchas</Link>
      <h1 className="mb-4 text-xl font-semibold text-ink">Duplicar cancha</h1>
      <div className="bg-surface rounded-2xl border border-line p-5">
        <CourtForm action={createCourtAction.bind(null, id)} sports={sports} court={{ ...court, name }}
          copy={{ source: court.id, hours: court_hours, prices: court_prices }} submitLabel="Guardar cancha" />
      </div>
    </div>;
  }
  const boundAction = createCourtAction.bind(null, id);

  return (
    <div className="max-w-lg">
      <Link href={`/panel/complejos/${id}/canchas`} className="mb-3 inline-flex min-h-11 items-center text-sm text-ink-muted hover:text-ink">
        ← {venue.name}
      </Link>
      <CourtSteps step={1} title="Nueva cancha" />
      <div className="bg-surface rounded-2xl border border-line p-5">
        <CourtForm action={boundAction} sports={sports} submitLabel="Siguiente: precios →" />
      </div>
    </div>
  );
}
