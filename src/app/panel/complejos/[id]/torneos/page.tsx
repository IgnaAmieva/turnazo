import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getPanelVenues } from "@/lib/supabase/panel-access";

export const metadata: Metadata = { title: "Torneos" };

export default async function TorneosPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const venue = (await getPanelVenues()).find((v) => v.id === id);
  if (!venue) notFound();

  return (
    <div className="mx-auto max-w-2xl" data-testid="torneos">
      <p className="truncate text-xs text-ink-muted">{venue.name}</p>
      <h1 className="mb-4 text-2xl font-extrabold">Torneos</h1>
      <div className="rounded-3xl border border-line bg-surface px-6 py-12 text-center">
        <p aria-hidden="true" className="text-5xl">🏆</p>
        <p className="mt-3 text-xl font-extrabold">Próximamente</p>
        <p className="mt-1 text-ink-muted">Vas a poder armar torneos, anotar parejas y llevar el ranking desde acá.</p>
      </div>
    </div>
  );
}
