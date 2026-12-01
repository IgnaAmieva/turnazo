import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getPanelVenues } from "@/lib/supabase/panel-access";
import { todayInMendoza } from "@/lib/slots";
import TournamentForm from "@/components/panel/torneos/tournament-form";

export const metadata: Metadata = { title: "Nuevo torneo" };

export default async function NuevoTorneoPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const venue = (await getPanelVenues()).find((v) => v.id === id);
  if (!venue) notFound();
  return <TournamentForm venueId={id} venueName={venue.name} tournament={null} today={todayInMendoza(new Date())} />;
}
