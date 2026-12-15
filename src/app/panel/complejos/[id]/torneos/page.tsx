import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getPanelVenues } from "@/lib/supabase/panel-access";
import { getClasses, getPanelTournaments, getRanking, topUpClassBlocks } from "@/lib/supabase/torneos-queries";
import { todayInMendoza } from "@/lib/slots";
import { TorneosHeader, type TorneosTab } from "@/components/panel/torneos/torneos-tabs";
import { can } from "@/lib/panel-perms";
import { NoPerm } from "@/components/panel/no-perm";
import TournamentList from "@/components/panel/torneos/tournament-list";
import RankingScreen from "@/components/panel/torneos/ranking-screen";
import ClassesList from "@/components/panel/torneos/classes-screen";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Torneos" };

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string; nuevo?: string }> };

/** Torneos · Clases · Ranking (033). Sin la 033: "Próximamente". */
export default async function TorneosPage({ params, searchParams }: Props) {
  const { id } = await params;
  const sp = await searchParams;
  const venue = (await getPanelVenues()).find((v) => v.id === id);
  if (!venue) notFound();
  // Torneos · Clases · Ranking: cada pestaña con su permiso (041)
  const tabs = (["torneos", "clases", "ranking"] as const).filter((t) => can(venue, t));
  if (tabs.length === 0) return <NoPerm venue={venue} perm="torneos" />;
  const asked: TorneosTab = sp.tab === "clases" || sp.tab === "ranking" ? sp.tab : "torneos";
  if (!tabs.includes(asked) && sp.tab) return <NoPerm venue={venue} perm={asked} />;
  const tab: TorneosTab = tabs.includes(asked) ? asked : tabs[0];
  const today = todayInMendoza(new Date());

  const tournaments = tab === "torneos" ? await getPanelTournaments(id) : [];
  if (tournaments === null) {
    return (
      <div className="mx-auto max-w-2xl" data-testid="torneos">
        <p className="truncate text-xs text-ink-muted">{venue.name}</p>
        <h1 className="mb-4 text-2xl font-extrabold">Torneos</h1>
        <div className="rounded-3xl border border-line bg-surface px-6 py-12 text-center">
          <p aria-hidden="true" className="text-5xl">🏆</p>
          <p className="mt-3 text-xl font-extrabold">Próximamente</p>
          <p className="mt-1 text-ink-muted">Vas a poder armar torneos, anotar parejas, cargar clases y llevar el ranking desde acá.</p>
        </div>
      </div>
    );
  }

  let body: React.ReactNode;
  if (tab === "clases") {
    await topUpClassBlocks(id);
    body = <ClassesList venueId={id} classes={(await getClasses(id)) ?? []} />;
  } else if (tab === "ranking") {
    body = <RankingScreen venueId={id} players={(await getRanking(id)) ?? []} startNew={sp.nuevo === "1"} />;
  } else {
    body = <TournamentList venueId={id} tournaments={tournaments} today={today} />;
  }
  return (
    <div className="mx-auto max-w-2xl pb-8" data-testid="torneos">
      <TorneosHeader venueId={id} venueName={venue.name} tab={tab} tabs={tabs} />
      {body}
    </div>
  );
}
