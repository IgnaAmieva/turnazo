import { getVenueWithCourts } from "@/lib/supabase/queries";
import { VenueView, type VenueSearch } from "@/components/venue-view";
import type { Metadata } from "next";
import { isTestVenue } from "@/lib/supabase/test-venues";

type Props = {
  params: Promise<{ locality: string; sport: string; venue: string }>;
  searchParams: Promise<VenueSearch>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { venue: venueId, sport: sSlug } = await params;
  const [venue, isTest] = await Promise.all([getVenueWithCourts(venueId, sSlug), isTestVenue(venueId)]);
  if (!venue) return { title: "Complejo no encontrado" };
  // Complejo de prueba (040): anda igual, pero no se indexa
  return isTest ? { title: venue.name, robots: { index: false } } : { title: venue.name };
}

/** Página del complejo (la vista está en components/venue-view, compartida con el link del club). */
export default async function VenuePage({ params, searchParams }: Props) {
  const { locality, sport, venue } = await params;
  return <VenueView localitySlug={locality} sportSlug={sport} venueId={venue} search={await searchParams} />;
}
