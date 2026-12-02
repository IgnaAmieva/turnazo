import Link from "next/link";
import type { Metadata } from "next";
import { getOpenTournaments } from "@/lib/supabase/torneos-queries";
import { todayInMendoza } from "@/lib/slots";
import { categoryLabel, ramaLabel, tournamentDates, torneoLabel } from "@/lib/torneos";
import { Cup } from "@/components/torneos-public";

// Pre-armada: se regenera cada 20 s o al toque cuando cambia un torneo (TORNEOS_TAG)
export const revalidate = 20;
export const metadata: Metadata = { title: "Torneos" };

/** Todos los torneos abiertos (033). Tocar uno abre el complejo en el día del torneo, con "Anotarme". */
export default async function TorneosPublicPage() {
  const today = todayInMendoza(new Date());
  const list = await getOpenTournaments(today, null, 30);
  return (
    <div className="mx-auto max-w-lg" data-testid="torneos-publicos">
      <h1 className="mb-1 text-2xl font-extrabold text-ink">Torneos</h1>
      <p className="mb-4 text-sm text-ink-muted">Los que tienen la inscripción abierta, del más cercano al más lejano.</p>
      {list.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-line bg-surface px-5 py-10 text-center text-ink-muted">
          Ahora no hay torneos con lugar. Volvé pronto.
        </p>
      ) : (
        <ul className="space-y-3">
          {list.map((t) => {
            const left = t.capacity - t.taken;
            return (
              <li key={t.id}>
                <Link href={`${t.venue_path}?fecha=${t.start_date}`} data-testid="torneo-publico"
                  className="flex items-center gap-3 rounded-2xl border border-line bg-surface p-4 hover:border-primary">
                  <Cup size="text-3xl" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-xs text-ink-muted">{t.venue_name} · {tournamentDates(t.start_date, t.end_date)}</span>
                    <span className="block truncate text-lg font-extrabold text-ink">{t.name}</span>
                    <span className="block text-sm text-ink">{torneoLabel(t)} · <strong>quedan {left}</strong></span>
                  </span>
                  <span aria-hidden="true" className="text-xl text-ink">→</span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
