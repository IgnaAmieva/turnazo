import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getLocalityBySlug, getVenueWithCourts } from "@/lib/supabase/queries";
import { getVenueByClubSlug } from "@/lib/supabase/club-queries";
import { VenueView, type VenueSearch } from "@/components/venue-view";
import { isTestVenue } from "@/lib/supabase/test-venues";

type Props = {
  params: Promise<{ locality: string }>;
  searchParams: Promise<VenueSearch & { deporte?: string }>;
};

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { locality: slug } = await params;
  if (await getLocalityBySlug(slug)) return {};
  const club = await getVenueByClubSlug(slug);
  if (!club) return { title: "No encontrado" };
  const { deporte } = await searchParams;
  const sport = club.sports.find((s) => s.slug === deporte) ?? club.sports[0];
  const [venue, isTest] = await Promise.all([sport ? getVenueWithCourts(club.id, sport.slug) : null, isTestVenue(club.id)]);
  const robots = isTest ? { robots: { index: false } } : {}; // complejo de prueba (040)
  return venue ? { title: `${venue.name} · Reservá online`, ...robots } : robots;
}

/**
 * /[nombre]:
 * - Si es una localidad: V2a, el deporte se elige en el inicio, junto con la
 *   localidad; /[localidad] abre el inicio con esa localidad elegida.
 * - Si es el link propio de un complejo (031, ej. /padelmates): "modo club",
 *   solo ese complejo (sin lista, sin otros complejos ni sugerencias).
 *   Los nombres no chocan: la base no deja que un link use el de una localidad.
 */
export default async function LocalityOrClubPage({ params, searchParams }: Props) {
  const { locality: slug } = await params;
  const locality = await getLocalityBySlug(slug);
  if (locality) redirect(`/?localidad=${locality.slug}#elegir`);

  const club = await getVenueByClubSlug(slug);
  if (!club || club.sports.length === 0) notFound();
  const search = await searchParams;
  const sport = club.sports.find((s) => s.slug === search.deporte) ?? club.sports[0];
  return (
    <VenueView
      localitySlug={club.localitySlug}
      sportSlug={sport.slug}
      venueId={club.id}
      search={search}
      club={{ slug: club.clubSlug, sports: club.sports }}
    />
  );
}
