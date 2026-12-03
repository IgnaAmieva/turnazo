import { notFound } from "next/navigation";
import { can } from "@/lib/panel-perms";
import { NoPerm } from "@/components/panel/no-perm";
import type { Metadata } from "next";
import { getPanelVenues } from "@/lib/supabase/panel-access";
import { getProducts, getTodayBookings } from "@/lib/supabase/stock-queries";
import { todayInMendoza } from "@/lib/slots";
import StockScreen from "@/components/panel/stock-screen";
import { Pending032 } from "@/components/panel/pending-032";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Stock" };

export default async function StockPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const venue = (await getPanelVenues()).find((v) => v.id === id);
  if (!venue) notFound();
  if (!can(venue, "stock")) return <NoPerm venue={venue} perm="stock" />;

  const [products, bookings] = await Promise.all([getProducts(id), getTodayBookings(id, todayInMendoza(new Date()))]);
  if (products === null) return <Pending032 title="Stock" />;

  return <StockScreen venueId={id} venueName={venue.name} products={products} bookings={bookings} />;
}
