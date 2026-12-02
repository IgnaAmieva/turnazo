import type { Metadata } from "next";
import VenuesPage, { generateMetadata as listMetadata } from "../../../[locality]/[sport]/page";

/** La lista de complejos sin parámetros, pre-armada (ver src/lib/pre-rendered.ts). */
export const revalidate = 20;
/** Ninguna al compilar: cada una se arma con la primera visita y queda guardada. */
export function generateStaticParams() {
  return [];
}

type Props = { params: Promise<{ locality: string; sport: string }> };

export function generateMetadata({ params }: Props): Promise<Metadata> {
  return listMetadata({ params, searchParams: Promise.resolve({}) });
}

export default function PreVenuesPage({ params }: Props) {
  return <VenuesPage params={params} searchParams={Promise.resolve({})} />;
}
