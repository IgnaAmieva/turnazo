import type { Metadata } from "next";
import { VenueView } from "@/components/venue-view";
import { generateMetadata as venueMetadata } from "../../../../[locality]/[sport]/[venue]/page";

/** La página del complejo sin parámetros (hoy), pre-armada (ver src/lib/pre-rendered.ts). */
export const revalidate = 20;
/** Ninguna al compilar: cada una se arma con la primera visita y queda guardada. */
export function generateStaticParams() {
  return [];
}

type Props = { params: Promise<{ locality: string; sport: string; venue: string }> };

export function generateMetadata({ params }: Props): Promise<Metadata> {
  return venueMetadata({ params, searchParams: Promise.resolve({}) });
}

export default async function PreVenuePage({ params }: Props) {
  const { locality, sport, venue } = await params;
  return <VenueView localitySlug={locality} sportSlug={sport} venueId={venue} search={{}} />;
}
