import { notFound } from "next/navigation";
import { can } from "@/lib/panel-perms";
import { NoPerm } from "@/components/panel/no-perm";
import type { Metadata } from "next";
import { getPanelVenues } from "@/lib/supabase/panel-access";
import { getPanelTournament, getPanelTournaments } from "@/lib/supabase/torneos-queries";
import { todayInMendoza } from "@/lib/slots";
import TeamsScreen from "@/components/panel/torneos/teams-screen";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Inscriptos" };

type Props = { params: Promise<{ id: string; tid: string }>; searchParams: Promise<{ nuevo?: string }> };

export default async function InscriptosPage({ params, searchParams }: Props) {
  const { id, tid } = await params;
  const venue = (await getPanelVenues()).find((v) => v.id === id);
  if (!venue || !/^[0-9a-f-]{36}$/i.test(tid)) notFound();
  if (!can(venue, "torneos")) return <NoPerm venue={venue} perm="torneos" />;
  const [data, all] = await Promise.all([getPanelTournament(id, tid), getPanelTournaments(id)]);
  if (!data) notFound();
  return (
    <TeamsScreen venueId={id} venueName={venue.name} tournament={data.tournament} teams={data.teams}
      others={all ?? []} today={todayInMendoza(new Date())} justCreated={(await searchParams).nuevo === "1"} />
  );
}
