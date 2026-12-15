import { getPanelVenues } from "@/lib/supabase/panel-access";

export async function GET() {
  const venues = await getPanelVenues();
  return Response.json(venues.map(({ id, role, permissions }) => [id, role, permissions]), {
    headers: { "Cache-Control": "private, no-store" },
  });
}
