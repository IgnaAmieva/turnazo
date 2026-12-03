import { notFound } from "next/navigation";
import { headers } from "next/headers";
import type { Metadata } from "next";
import { getPanelUser, getPanelVenues } from "@/lib/supabase/panel-access";
import { getTeam } from "@/lib/supabase/stock-queries";
import { originFrom } from "@/lib/mi-turno";
import { OwnerOnly, Pending032 } from "@/components/panel/pending-032";
import TeamScreen from "@/components/panel/team-screen";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Equipo" };

export default async function EquipoPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [venues, user] = await Promise.all([getPanelVenues(), getPanelUser()]);
  const venue = venues.find((v) => v.id === id);
  if (!venue) notFound();
  if (venue.role !== "owner") return <OwnerOnly title="Equipo" />;

  const team = await getTeam(id);
  if (!team) return <Pending032 title="Equipo" />;

  return (
    <TeamScreen
      venueId={id}
      venueName={venue.name}
      me={user?.id ?? ""}
      members={team.members}
      invites={team.invites}
      loginUrl={`${originFrom(await headers())}/login`}
      now={team.fetchedAt}
      hasPerms={team.hasPerms}
    />
  );
}
