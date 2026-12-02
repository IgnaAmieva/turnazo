import Link from "next/link";
import { SportIcon } from "@/components/sport-art";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getPublicTournament } from "@/lib/supabase/torneos-queries";
import { todayInMendoza } from "@/lib/slots";
import { ACTIVE_LABEL, STATE_LABEL, activeState, cat, categoryLabel, ramaLabel, tournamentDates, tournamentState, torneoLabel, torneoCats } from "@/lib/torneos";
import { Cup } from "@/components/torneos-public";

// Pre-armada: se regenera cada 20 s o al toque cuando cambia un torneo (TORNEOS_TAG)
export const revalidate = 20;
/** Ninguno al compilar: cada torneo se arma con la primera visita y queda guardado. */
export function generateStaticParams() {
  return [];
}

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const data = await getPublicTournament((await params).id);
  return { title: data ? data.tournament.name : "Torneo" };
}

/**
 * Página pública del torneo (solo lectura), a la que lleva "Ver →" de la
 * franja del inicio: nombre, complejo, fechas, categorías, parejas inscriptas
 * (solo los nombres) y el cuadro / resultados. Solo complejos visibles.
 */
export default async function TorneoPublicPage({ params }: Props) {
  const data = await getPublicTournament((await params).id);
  if (!data) notFound();
  const { tournament: t, venue, teams } = data;
  const today = todayInMendoza(new Date());
  const active = activeState(t, t.taken, today);
  const status = active ? ACTIVE_LABEL[active] : STATE_LABEL[tournamentState(t, t.taken, today)];
  const left = t.capacity - t.taken;
  const cats = torneoCats(t);

  return (
    <div className="mx-auto max-w-lg" data-testid="torneo-pagina">
      <Link href="/torneos" className="mb-2 inline-flex min-h-11 items-center text-sm font-extrabold text-ink underline underline-offset-4">
        ← Torneos
      </Link>

      <section className="cover rounded-3xl p-5">
        <div className="flex items-start gap-3">
          <Cup size="text-4xl" />
          <div className="min-w-0">
            <h1 className="text-2xl font-extrabold leading-tight" data-testid="torneo-nombre-publico">{t.name}</h1>
            <p className="mt-1 text-sm">{venue.name} · {venue.address}</p>
          </div>
        </div>
        <p className="mt-3 inline-flex rounded-full bg-accent px-3 py-1 text-sm font-extrabold text-on-accent" data-testid="torneo-estado-publico">
          {status}
        </p>
        <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
          <div><dt className="opacity-80">Fechas</dt><dd className="font-extrabold" data-testid="torneo-fechas">{tournamentDates(t.start_date, t.end_date)}</dd></div>
          <div><dt className="opacity-80">{t.sport === "futbol" ? "Modalidad" : "Categoría"}</dt><dd className="font-extrabold flex items-center gap-1.5" data-testid="torneo-categoria" data-deporte={t.sport}><SportIcon slug={t.sport} className="h-5 w-5 shrink-0" />{torneoLabel(t)}</dd></div>
          <div><dt className="opacity-80">{t.sport === "futbol" ? "Equipos" : "Parejas"}</dt><dd className="font-extrabold">{t.taken} de {t.capacity}{active === "abierta" ? ` · quedan ${left}` : ""}</dd></div>
          {t.price > 0 && <div><dt className="opacity-80">Inscripción</dt><dd className="font-extrabold">${t.price.toLocaleString("es-AR")} {t.sport === "futbol" ? "el equipo" : "la pareja"}</dd></div>}
        </dl>
        {active === "abierta" && (
          <Link href={`${venue.path}?fecha=${t.start_date}`} data-testid="torneo-anotarse"
            className="mt-4 flex min-h-11 items-center justify-center rounded-2xl bg-accent font-extrabold text-on-accent hover:opacity-90">
            Anotarme en el complejo →
          </Link>
        )}
      </section>

      <h2 className="mt-6 mb-2 text-lg font-extrabold text-ink">{t.sport === "futbol" ? "Equipos inscriptos" : "Parejas inscriptas"}</h2>
      {teams.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-line bg-surface px-4 py-6 text-center text-sm text-ink-muted">Todavía no se anotó nadie.</p>
      ) : (
        <div className="space-y-4">
          {(cats.length > 0 ? cats : [null]).map((c) => {
            // Sin categorías (fútbol, tenis sin nivel): una sola lista
            const list = c === null ? teams : teams.filter((x) => x.category === c);
            if (list.length === 0) return null;
            return (
              <div key={c ?? "todos"}>
                {c !== null && cats.length > 1 && <h3 className="mb-1 text-sm font-extrabold text-ink-muted">{cat(c)}</h3>}
                <ol className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface" data-testid="parejas-publicas">
                  {list.map((x, i) => (
                    <li key={`${c}-${i}`} className="flex min-h-11 items-center gap-3 px-4 py-2 text-ink" data-testid="pareja-publica">
                      <span className="w-6 text-sm text-ink-muted">{i + 1}</span>
                      <span className="font-extrabold">{t.sport === "futbol" ? x.player1 : `${x.player1} / ${x.player2}`}</span>
                    </li>
                  ))}
                </ol>
              </div>
            );
          })}
        </div>
      )}

      <h2 className="mt-6 mb-2 text-lg font-extrabold text-ink">Cuadro y resultados</h2>
      <p className="rounded-2xl border border-dashed border-line bg-surface px-4 py-6 text-center text-sm text-ink-muted" data-testid="cuadro">
        {active === "en-juego"
          ? `El complejo todavía no cargó el cuadro en Depoturnos. Consultá los resultados en ${venue.name}.`
          : "El cuadro se arma cuando cierra la inscripción."}
      </p>

      <Link href={venue.path} className="mt-6 flex min-h-11 items-center justify-center rounded-2xl border border-line bg-surface font-extrabold text-ink hover:border-primary">
        Ver el complejo
      </Link>
    </div>
  );
}
