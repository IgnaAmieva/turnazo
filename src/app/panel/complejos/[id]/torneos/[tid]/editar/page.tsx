import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getPanelVenues } from "@/lib/supabase/panel-access";
import { getPanelTournament } from "@/lib/supabase/torneos-queries";
import { todayInMendoza } from "@/lib/slots";
import TournamentForm from "@/components/panel/torneos/tournament-form";

export const metadata: Metadata = { title: "Editar torneo" };

export default async function EditarTorneoPage({ params }: { params: Promise<{ id: string; tid: string }> }) {
  const { id, tid } = await params;
  const venue = (await getPanelVenues()).find((v) => v.id === id);
  if (!venue || !/^[0-9a-f-]{36}$/i.test(tid)) notFound();
  const data = await getPanelTournament(id, tid);
  if (!data) notFound();
  return <TournamentForm venueId={id} venueName={venue.name} tournament={data.tournament} today={todayInMendoza(new Date())} />;
}
