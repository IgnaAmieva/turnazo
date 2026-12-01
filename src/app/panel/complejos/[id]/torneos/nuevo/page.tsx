import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getPanelVenues } from "@/lib/supabase/panel-access";
import { todayInMendoza } from "@/lib/slots";
import TournamentForm from "@/components/panel/torneos/tournament-form";
import { getVenueCourts } from "@/lib/supabase/panel-queries";
import type { TorneoSport } from "@/lib/torneos";

export const metadata: Metadata = { title: "Nuevo torneo" };

export default async function NuevoTorneoPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [venues, courts] = await Promise.all([getPanelVenues(), getVenueCourts(id)]);
  const venue = venues.find((v) => v.id === id);
  const sports = [...new Set(courts.filter((c) => c.active).map((c) => c.sport_slug))].filter((x): x is TorneoSport => x === "padel" || x === "tenis" || x === "futbol");
  if (!venue) notFound();
  return <TournamentForm venueId={id} venueName={venue.name} tournament={null} today={todayInMendoza(new Date())} sports={sports} />;
}
