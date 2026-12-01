import { getVenueWithCourts } from "@/lib/supabase/queries";
import { VenueView, type VenueSearch } from "@/components/venue-view";
import type { Metadata } from "next";

type Props = {
  params: Promise<{ locality: string; sport: string; venue: string }>;
  searchParams: Promise<VenueSearch>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { venue: venueId, sport: sSlug } = await params;
  const venue = await getVenueWithCourts(venueId, sSlug);
  if (!venue) return { title: "Complejo no encontrado" };
  return { title: venue.name };
}

/** Página del complejo (la vista está en components/venue-view, compartida con el link del club). */
export default async function VenuePage({ params, searchParams }: Props) {
  const { locality, sport, venue } = await params;
  return <VenueView localitySlug={locality} sportSlug={sport} venueId={venue} search={await searchParams} />;
}
