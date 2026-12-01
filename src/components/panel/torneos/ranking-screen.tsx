'use client';

/**
 * Ranking del complejo: filtros por rama y categoría; tocar un jugador abre la
 * hoja para cambiar nombre, categoría y puntos, y sumarle un torneo ganado
 * eligiendo la categoría ("Ganó · 4ª"). Lo ve todo el mundo en la página del complejo.
 */
import { useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Sheet, UndoToast } from '@/components/panel/sheet';
import { saveRankingPlayerAction, deleteRankingPlayerAction } from '@/app/actions/torneos';
import { CATEGORIES, RAMAS, addWin, cat, points, sortRanking, winsLabel, type Rama, type Wins } from '@/lib/torneos';
import type { RankingPlayer } from '@/lib/supabase/torneos-queries';

export default function RankingScreen({ venueId, players, startNew }: { venueId: string; players: RankingPlayer[]; startNew?: boolean }) {
  const router = useRouter();
  const [rama, setRama] = useState<Rama>('masculino');
  const [category, setCategory] = useState<number | null>(null);
  const [editing, setEditing] = useState<RankingPlayer | 'new' | null>(startNew ? 'new' : null);
  const [toast, setToast] = useState<string | null>(null);
  // "+ Jugador" es un link a ?nuevo=1 en esta misma página: la pantalla no se vuelve a montar,
  // así que la hoja se abre cuando cambia la prop (ajuste de estado durante el render)
  const [seenStartNew, setSeenStartNew] = useState(startNew);
  if (startNew !== seenStartNew) {
    setSeenStartNew(startNew);
    if (startNew) setEditing('new');
  }
  const base = `/panel/complejos/${venueId}/torneos?tab=ranking`;

  const rows = useMemo(() => sortRanking(players.filter((p) => p.rama === rama && (category === null || p.category === category))), [players, rama, category]);
  const chip = 'flex min-h-11 shrink-0 items-center rounded-full border px-4 text-sm font-extrabold';

  return (
    <div data-testid="ranking">
      {/* Rama: selector de dos opciones; Categoría: chips aparte, con su título */}
      <div className="mb-4 grid grid-cols-2 gap-1 rounded-2xl bg-surface-2 p-1" role="group" aria-label="Rama">
        {RAMAS.map((r) => (
          <button key={r.value} type="button" aria-pressed={rama === r.value} onClick={() => setRama(r.value)} data-testid={`filtro-${r.value}`}
            className={`min-h-11 rounded-xl font-extrabold ${rama === r.value ? 'bg-primary text-on-primary' : 'text-ink-muted'}`}>{r.label}</button>
        ))}
      </div>
      <p className="mb-1.5 text-sm font-extrabold" id="ranking-cat">Categoría</p>
      <div className="-mx-4 mb-3 flex gap-2 overflow-x-auto px-4 pb-1" role="group" aria-labelledby="ranking-cat">
        <button type="button" aria-pressed={category === null} onClick={() => setCategory(null)}
          className={`${chip} ${category === null ? 'border-primary bg-accent text-on-accent' : 'border-line bg-surface'}`}>Todas</button>
        {CATEGORIES.map((c) => (
          <button key={c} type="button" aria-pressed={category === c} onClick={() => setCategory(c)} data-testid={`filtro-cat-${c}`}
            className={`${chip} ${category === c ? 'border-primary bg-accent text-on-accent' : 'border-line bg-surface'}`}>{cat(c)}</button>
        ))}
      </div>

      {rows.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-line bg-surface px-5 py-8 text-center text-ink-muted">
          {players.length === 0 ? 'Todavía no hay jugadores en el ranking. Tocá “+ Jugador”.' : 'No hay jugadores con ese filtro.'}
        </p>
      ) : (
        <ol className="overflow-hidden rounded-2xl border border-line bg-surface">
          {rows.map((p, i) => (
            <li key={p.id} className="border-b border-line last:border-b-0">
              <button type="button" onClick={() => setEditing(p)} data-testid="jugador"
                className="flex min-h-16 w-full items-center gap-3 px-4 py-2 text-left hover:bg-surface-2">
                <span className={`w-6 text-center text-lg font-extrabold ${i < 3 ? 'text-warning' : 'text-ink-muted'}`}>{i + 1}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-extrabold">{p.name} <span className="text-xs font-normal text-ink-muted">· {cat(p.category)}</span></span>
                  <span className="block truncate text-xs text-ink-muted" data-testid="ganados">{winsLabel(p.wins)}</span>
                </span>
                <span className="text-lg font-extrabold" data-testid="puntos">{points(p.points)}</span>
              </button>
            </li>
          ))}
        </ol>
      )}
      <p className="mt-2 text-xs text-ink-muted">Tocás un jugador para cambiar nombre, categoría o puntos, y sumarle un torneo ganado eligiendo la categoría.</p>

      {editing && (
        <PlayerSheet key={editing === 'new' ? 'nuevo' : editing.id} venueId={venueId} player={editing === 'new' ? null : editing} defaultRama={rama}
          onClose={() => { setEditing(null); if (startNew) router.replace(base); }}
          onDone={(m) => { setEditing(null); router.replace(base); router.refresh(); setToast(m); setTimeout(() => setToast(null), 4000); }} />
      )}
      {toast && <UndoToast message={toast} testId="aviso-ranking" />}
    </div>
  );
}

function PlayerSheet({ venueId, player: p, defaultRama, onClose, onDone }: {
  venueId: string; player: RankingPlayer | null; defaultRama: Rama; onClose: () => void; onDone: (m: string) => void;
}) {
  const [name, setName] = useState(p?.name ?? '');
  const [rama, setRama] = useState<Rama>(p?.rama ?? defaultRama);
  const [category, setCategory] = useState(p?.category ?? 4);
  const [pts, setPts] = useState(String(p?.points ?? 0));
  const [wins, setWins] = useState<Wins>(p?.wins ?? {});
  const [winCat, setWinCat] = useState(p?.category ?? 4);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const field = 'min-h-12 w-full rounded-xl border border-line bg-surface px-4 text-base focus:border-primary focus:outline-none';

  const save = () => start(async () => {
    setErrors({}); setError(null);
    const r = await saveRankingPlayerAction(venueId, p?.id ?? null, { rama, name, category, points: Number(pts.replace(/\D/g, '') || 0), wins });
    if (r.fieldErrors) { setErrors(r.fieldErrors); return; }
    if (r.error) { setError(r.error); return; }
    onDone(p ? 'Guardado' : 'Jugador agregado');
  });
  const remove = () => start(async () => {
    if (!p) return;
    const r = await deleteRankingPlayerAction(venueId, p.id);
    if (r.error) setError(r.error); else onDone(`Sacaste a ${p.name} del ranking`);
  });

  return (
    <Sheet open onClose={onClose} title={p ? p.name : 'Nuevo jugador'} testId="hoja-jugador">
      <div className="space-y-4">
        <h2 className="pr-10 text-lg font-extrabold">{p ? 'Editar jugador' : 'Nuevo jugador'}</h2>
        <label className="block">
          <span className="mb-1 block text-sm font-bold">Nombre</span>
          <input value={name} onChange={(e) => setName(e.currentTarget.value)} maxLength={60} className={field} data-testid="jugador-nombre" />
          {errors.name && <span role="alert" className="text-sm text-danger">{errors.name}</span>}
        </label>
        <div className="grid grid-cols-2 gap-1 rounded-2xl bg-surface-2 p-1">
          {RAMAS.map((r) => (
            <button key={r.value} type="button" aria-pressed={rama === r.value} onClick={() => setRama(r.value)}
              className={`min-h-11 rounded-xl font-extrabold ${rama === r.value ? 'bg-primary text-on-primary' : 'text-ink-muted'}`}>{r.label}</button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="mb-1 block text-sm font-bold">Categoría</span>
            <select value={category} onChange={(e) => setCategory(Number(e.currentTarget.value))} className={field} data-testid="jugador-categoria">
              {CATEGORIES.map((c) => <option key={c} value={c}>{cat(c)}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-sm font-bold">Puntos</span>
            <input inputMode="numeric" value={pts} onChange={(e) => setPts(e.currentTarget.value.replace(/\D/g, ''))} className={field} data-testid="jugador-puntos" />
            {errors.points && <span role="alert" className="text-sm text-danger">{errors.points}</span>}
          </label>
        </div>

        <fieldset className="rounded-2xl border border-line p-3">
          <legend className="px-1 text-sm font-bold">Torneos ganados</legend>
          <p className="text-sm" data-testid="ganados-hoja">{winsLabel(wins)}</p>
          <div className="mt-2 flex items-center gap-2">
            <span className="text-sm">Ganó ·</span>
            <select value={winCat} onChange={(e) => setWinCat(Number(e.currentTarget.value))} aria-label="Categoría del torneo ganado"
              className="min-h-11 rounded-xl border border-line bg-surface px-3" data-testid="gano-categoria">
              {CATEGORIES.map((c) => <option key={c} value={c}>{cat(c)}</option>)}
            </select>
            <button type="button" onClick={() => setWins((w) => addWin(w, winCat))} data-testid="sumar-ganado"
              className="min-h-11 rounded-xl bg-primary px-4 font-extrabold text-on-primary">+ Sumar</button>
            {Number(wins[String(winCat)] ?? 0) > 0 && (
              <button type="button" onClick={() => setWins((w) => addWin(w, winCat, -1))} aria-label="Restar uno"
                className="min-h-11 rounded-xl border border-line px-3 font-extrabold">−</button>
            )}
          </div>
        </fieldset>

        {error && <p role="alert" className="text-sm font-bold text-danger">{error}</p>}
        <button type="button" onClick={save} disabled={pending} data-testid="guardar-jugador"
          className="min-h-12 w-full rounded-2xl bg-accent text-lg font-extrabold text-on-accent disabled:opacity-60">
          {pending ? 'Guardando…' : 'Guardar'}
        </button>
        {p && (
          <button type="button" onClick={remove} disabled={pending} className="min-h-11 w-full text-sm font-bold text-danger underline underline-offset-4">
            Sacar del ranking
          </button>
        )}
      </div>
    </Sheet>
  );
}
