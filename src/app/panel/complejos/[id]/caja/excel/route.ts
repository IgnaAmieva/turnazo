import { NextResponse, type NextRequest } from "next/server";
import { can } from "@/lib/panel-perms";
import { getPanelVenues } from "@/lib/supabase/panel-access";
import { getCajaData } from "@/lib/supabase/stock-queries";
import { buildCaja, cajaRange } from "@/lib/caja";
import { buildXlsx, type Cell } from "@/lib/xlsx";

export const dynamic = "force-dynamic";

/** "Descargar Excel" de la caja: el detalle del período y lo que falta cobrar. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const venue = (await getPanelVenues()).find((v) => v.id === id);
  if (!venue) return new NextResponse("No encontrado", { status: 404 });
  if (!can(venue, "caja")) return new NextResponse("No tenés habilitada la Caja.", { status: 403 });

  const sp = Object.fromEntries(req.nextUrl.searchParams);
  const now = new Date();
  const range = cajaRange(sp, now);
  const data = await getCajaData(id, range.from, range.to);
  if (!data) return new NextResponse("No disponible", { status: 404 });
  const caja = buildCaja({ ...data, from: range.from, to: range.to, now });

  const local = (iso: string) => new Date(new Date(iso).getTime() - 3 * 3600_000).toISOString();
  const rows: Cell[][] = [
    ["Fecha", "Hora", "Tipo", "Qué", "Cómo pagó", "Quién cargó", "Monto"],
    ...caja.rows.slice().reverse().map((r): Cell[] => [
      local(r.at).slice(0, 10), local(r.at).slice(11, 16), r.kind === "cancha" ? "Cancha" : r.kind === "torneo" ? "Torneo" : "Kiosco", r.what, r.methodLabel, r.who, r.amount,
    ]),
    [],
    ["", "", "", "Total", "", "", caja.total],
    ["", "", "", "Canchas", "", "", caja.canchas],
    ["", "", "", "Kiosco", "", "", caja.kiosco],
    ...(caja.torneos > 0 ? [["", "", "", "Torneos", "", "", caja.torneos] as Cell[]] : []),
    ...caja.byMethod.map((m): Cell[] => ["", "", "", m.label, "", "", m.amount]),
    ...(caja.faltaCobrar > 0
      ? [[], ["", "", "", "Falta cobrar", "", "", caja.faltaCobrar] as Cell[],
         ...caja.pending.map((p): Cell[] => [local(p.at).slice(0, 10), local(p.at).slice(11, 16), "Falta cobrar", p.what, "", "", p.amount])]
      : []),
  ];

  const bytes = buildXlsx("Caja", rows, [11, 7, 9, 34, 26, 16, 12]);
  const slug = venue.name.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "").toLowerCase() || "complejo";
  const name = `caja-${slug}-${range.desde}${range.hasta !== range.desde ? `-al-${range.hasta}` : ""}.xlsx`;
  return new NextResponse(Buffer.from(bytes), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "no-store",
    },
  });
}
