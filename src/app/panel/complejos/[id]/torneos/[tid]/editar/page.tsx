import { notFound } from "next/navigation";
import { can } from "@/lib/panel-perms";
import { NoPerm } from "@/components/panel/no-perm";
import type { Metadata } from "next";
import { getPanelVenues } from "@/lib/supabase/panel-access";
import { getPanelTournament } from "@/lib/supabase/torneos-queries";
import { todayInMendoza } from "@/lib/slots";
import TournamentForm from "@/components/panel/torneos/tournament-form";
import { getVenueCourts } from "@/lib/supabase/panel-queries";
import type { TorneoSport } from "@/lib/torneos";

export const metadata: Metadata = { title: "Editar torneo" };

export default async function EditarTorneoPage({ params }: { params: Promise<{ id: string; tid: string }> }) {
  const { id, tid } = await params;
  const [venues, courts] = await Promise.all([getPanelVenues(), getVenueCourts(id)]);
  const venue = venues.find((v) => v.id === id);
  const sports = [...new Set(courts.filter((c) => c.active).map((c) => c.sport_slug))].filter((x): x is TorneoSport => x === "padel" || x === "tenis" || x === "futbol");
  if (!venue || !/^[0-9a-f-]{36}$/i.test(tid)) notFound();
  if (!can(venue, "torneos")) return <NoPerm venue={venue} perm="torneos" />;
  const data = await getPanelTournament(id, tid);
  if (!data) notFound();
  return <TournamentForm venueId={id} venueName={venue.name} tournament={data.tournament} today={todayInMendoza(new Date())} sports={sports} />;
}
