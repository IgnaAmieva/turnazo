'use client';

/**
 * Crear / editar torneo: deporte (los de las canchas del complejo), rama
 * (masculino, femenino o mixto), y según el deporte: pádel con categoría (una,
 * o dos seguidas), tenis con nivel opcional, fútbol con equipos de 5, 7 u 11.
 * Fechas, cupo, precio por pareja/equipo y flyer.
 */
import { useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { saveTournamentAction, deleteTournamentAction } from '@/app/actions/torneos';
import { CATEGORIES, TEAM_SIZES, TORNEO_RAMAS, TORNEO_SPORTS, cat, categoryEnabled, categoryRange, toggleCategory, torneoCats, torneoLabel, unitLabel, type Rama, type TorneoSport } from '@/lib/torneos';
import { SportIcon } from '@/components/sport-art';
import { venueLogoUrl } from '@/lib/venue-logo';
import type { Tournament } from '@/lib/supabase/torneos-queries';

const field = 'min-h-12 w-full rounded-xl border border-line bg-surface px-4 text-base focus:border-primary focus:outline-none';

export default function TournamentForm({ venueId, venueName, tournament, today, sports }: {
  venueId: string; venueName: string; tournament: Tournament | null; today: string;
  /** Deportes con canchas activas en el complejo (el torneo se juega en una de ellas) */
  sports: TorneoSport[];
}) {
  const router = useRouter();
  const t = tournament;
  const options = TORNEO_SPORTS.filter((o) => sports.includes(o.value) || o.value === t?.sport);
  const [sport, setSport] = useState<TorneoSport>(t?.sport ?? options[0]?.value ?? 'padel');
  const [rama, setRama] = useState<Rama>(t?.rama ?? 'masculino');
  const [cats, setCats] = useState<number[]>(t ? torneoCats(t) : []);
  const [teamSize, setTeamSize] = useState<number>(t?.team_size ?? 5);
  const [twoDays, setTwoDays] = useState<boolean>(t ? t.end_date !== t.start_date : false);
  const [start, setStart] = useState(t?.start_date ?? '');
  const [preview, setPreview] = useState<string | null>(venueLogoUrl(t?.flyer_path));
  const [removeFlyer, setRemoveFlyer] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [pending, start_] = useTransition();
  const fileRef = useRef<HTMLInputElement>(null);
  const range = categoryRange(cats);

  const nextDay = (ymd: string) => ymd ? new Date(Date.parse(`${ymd}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10) : '';

  const submit = (fd: FormData) => start_(async () => {
    setErrors({}); setError(null);
    fd.set('sport', sport);
    fd.set('rama', rama);
    fd.delete('categoria');
    if (sport !== 'futbol') for (const c of cats) fd.append('categoria', String(c));
    if (sport === 'futbol') fd.set('team_size', String(teamSize));
    fd.set('end_date', twoDays ? nextDay(String(fd.get('start_date') ?? '')) : String(fd.get('start_date') ?? ''));
    if (removeFlyer) fd.set('remove_flyer', '1');
    const res = await saveTournamentAction(venueId, t?.id ?? null, fd);
    if (res.fieldErrors) { setErrors(res.fieldErrors); return; }
    if (res.error || !res.id) { setError(res.error ?? 'No se pudo guardar.'); return; }
    router.push(`/panel/complejos/${venueId}/torneos/${res.id}${t ? '' : '?nuevo=1'}`);
  });

  const remove = () => start_(async () => {
    if (!t) return;
    const res = await deleteTournamentAction(venueId, t.id);
    if (res.error) { setError(res.error); return; }
    router.push(`/panel/complejos/${venueId}/torneos`);
  });

  return (
    <form action={submit} className="mx-auto max-w-xl space-y-5 pb-8 [&_input]:scroll-mb-44 [&_label]:scroll-mb-44" data-testid="torneo-form">
      <div>
        <p className="truncate text-xs text-ink-muted">{venueName}</p>
        <h1 className="text-2xl font-extrabold">{t ? `Editar ${t.name}` : 'Nuevo torneo'}</h1>
      </div>

      <label className="block">
        <span className="mb-1 block text-sm font-bold">Nombre</span>
        <input name="name" defaultValue={t?.name ?? ''} required maxLength={80} placeholder="Torneo de Verano" className={field} data-testid="torneo-nombre" />
        {errors.name && <span role="alert" className="text-sm text-danger">{errors.name}</span>}
      </label>

      {options.length > 1 && (
        <fieldset>
          <legend className="mb-1 text-sm font-bold">Deporte</legend>
          <div className={`grid gap-1 rounded-2xl bg-surface-2 p-1 ${options.length === 3 ? 'grid-cols-3' : 'grid-cols-2'}`} role="radiogroup">
            {options.map((o) => (
              <button key={o.value} type="button" role="radio" aria-checked={sport === o.value} onClick={() => setSport(o.value)}
                data-testid={`deporte-${o.value}`}
                className={`flex min-h-12 items-center justify-center gap-1.5 rounded-xl font-extrabold ${sport === o.value ? 'bg-primary text-on-primary' : 'text-ink-muted'}`}>
                <SportIcon slug={o.value} className="h-5 w-5" /> {o.label}
              </button>
            ))}
          </div>
          {errors.sport && <p role="alert" className="text-sm text-danger">{errors.sport}</p>}
        </fieldset>
      )}

      <fieldset>
        <legend className="mb-1 text-sm font-bold">Rama</legend>
        <div className="grid grid-cols-3 gap-1 rounded-2xl bg-surface-2 p-1" role="radiogroup">
          {TORNEO_RAMAS.map((r) => (
            <button key={r.value} type="button" role="radio" aria-checked={rama === r.value} onClick={() => setRama(r.value)}
              data-testid={`rama-${r.value}`}
              className={`min-h-12 rounded-xl font-extrabold ${rama === r.value ? 'bg-primary text-on-primary' : 'text-ink-muted'}`}>
              {r.label}
            </button>
          ))}
        </div>
      </fieldset>

      {sport === 'futbol' ? (
        <fieldset>
          <legend className="mb-1 text-sm font-bold">Equipos de</legend>
          <div className="grid grid-cols-3 gap-2" role="radiogroup">
            {TEAM_SIZES.map((n) => (
              <button key={n} type="button" role="radio" aria-checked={teamSize === n} onClick={() => setTeamSize(n)} data-testid={`equipos-${n}`}
                className={`min-h-12 rounded-xl border text-lg font-extrabold ${teamSize === n ? 'border-primary bg-primary text-on-primary' : 'border-line bg-surface'}`}>
                Fútbol {n}
              </button>
            ))}
          </div>
          <p className="mt-2 rounded-xl bg-accent px-4 py-3 text-sm font-extrabold text-on-accent" data-testid="elegiste">
            Elegiste: {torneoLabel({ sport, rama, cat_min: null, cat_max: null, team_size: teamSize })}
          </p>
          {errors.team_size && <p role="alert" className="text-sm text-danger">{errors.team_size}</p>}
        </fieldset>
      ) : (
      <fieldset>
        <legend className="mb-1 text-sm font-bold">
          {sport === 'tenis' ? 'Nivel' : 'Categoría'}{' '}
          <span className="font-normal text-ink-muted">· {sport === 'tenis' ? 'opcional; ' : ''}tocá una, o dos seguidas</span>
        </legend>
        <div className="grid grid-cols-4 gap-2">
          {CATEGORIES.map((c) => {
            const on = cats.includes(c);
            const enabled = categoryEnabled(cats, c);
            return (
              <button key={c} type="button" aria-pressed={on} disabled={!enabled} onClick={() => setCats((s) => toggleCategory(s, c))}
                data-testid={`cat-${c}`}
                className={`min-h-12 rounded-xl border text-lg font-extrabold
                  ${on ? 'border-primary bg-primary text-on-primary' : 'border-line bg-surface'} disabled:opacity-35`}>
                {cat(c)}
              </button>
            );
          })}
        </div>
        {range ? (
          <p className="mt-2 rounded-xl bg-accent px-4 py-3 text-sm font-extrabold text-on-accent" data-testid="elegiste">
            Elegiste: {torneoLabel({ sport, rama, cat_min: range.min, cat_max: range.max })}
          </p>
        ) : sport === 'tenis' ? (
          <p className="mt-2 rounded-xl bg-accent px-4 py-3 text-sm font-extrabold text-on-accent" data-testid="elegiste">
            Elegiste: {torneoLabel({ sport, rama, cat_min: null, cat_max: null })} · sin nivel
          </p>
        ) : (
          <p className="mt-2 text-xs text-ink-muted">Una categoría, o dos seguidas (por ejemplo 3ª + 4ª).</p>
        )}
        {cats.length === 2 && <p className="mt-1 text-xs text-ink-muted">Con dos marcadas, el resto se apaga. Tocá una marcada para sacarla.</p>}
        {errors.categoria && <p role="alert" className="text-sm text-danger">{errors.categoria}</p>}
      </fieldset>
      )}

      <div className="grid grid-cols-2 gap-3">
        <label className="block">
          <span className="mb-1 block text-sm font-bold">Fecha</span>
          <input type="date" name="start_date" required min={t ? undefined : today} value={start} onChange={(e) => setStart(e.currentTarget.value)}
            className={field} data-testid="torneo-fecha" />
          {errors.start_date && <span role="alert" className="text-sm text-danger">{errors.start_date}</span>}
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-bold">Cupo</span>
          <span className="flex items-center gap-2">
            <input name="capacity" inputMode="numeric" required defaultValue={t?.capacity ?? 16} className={field} data-testid="torneo-cupo" />
            <span className="text-sm text-ink-muted">{unitLabel(sport)}</span>
          </span>
          {errors.capacity && <span role="alert" className="text-sm text-danger">{errors.capacity}</span>}
        </label>
      </div>
      <label className="flex min-h-11 items-center gap-3 text-sm">
        <input type="checkbox" checked={twoDays} onChange={(e) => setTwoDays(e.currentTarget.checked)} className="h-5 w-5 accent-[var(--color-primary)]" data-testid="torneo-dos-dias" />
        Sigue al día siguiente (por ejemplo sábado y domingo)
      </label>

      <div className="grid grid-cols-2 gap-3">
        <label className="block">
          <span className="mb-1 block text-sm font-bold">Precio por {unitLabel(sport, 1)}</span>
          <span className="flex items-center gap-2">
            <span className="font-bold">$</span>
            <input name="price" inputMode="decimal" required defaultValue={t ? String(t.price) : ''} placeholder="30000" className={field} data-testid="torneo-precio" />
          </span>
          {errors.price && <span role="alert" className="text-sm text-danger">{errors.price}</span>}
        </label>
        <div>
          <span className="mb-1 block text-sm font-bold">Foto / flyer</span>
          <button type="button" onClick={() => fileRef.current?.click()} className={`${field} flex items-center gap-2 text-left text-ink-muted`}>
            {preview && !removeFlyer
              // eslint-disable-next-line @next/next/no-img-element
              ? <><img src={preview} alt="" className="h-8 w-8 rounded object-cover" /> Cambiar</>
              : '+ Subir'}
          </button>
          {preview && !removeFlyer && (
            <button type="button" onClick={() => { setRemoveFlyer(true); if (fileRef.current) fileRef.current.value = ''; }}
              className="min-h-11 text-sm text-ink-muted underline underline-offset-4">Sacar</button>
          )}
          <input ref={fileRef} type="file" name="flyer" accept="image/png,image/jpeg,image/webp" className="sr-only" tabIndex={-1}
            onChange={(e) => { const f = e.currentTarget.files?.[0]; if (f) { setPreview(URL.createObjectURL(f)); setRemoveFlyer(false); } }} />
          {errors.flyer && <p role="alert" className="text-sm text-danger">{errors.flyer}</p>}
        </div>
      </div>

      {error && <p role="alert" className="rounded-xl bg-danger-soft px-4 py-3 text-sm font-bold text-danger">{error}</p>}

      {/* Botón fijo con fondo propio; los campos tienen margen abajo para que, al tocarlos, queden arriba del botón */}
      <div className="sticky bottom-[calc(4rem+env(safe-area-inset-bottom,0px))] z-10 -mx-4 border-t border-line bg-bg px-4 pb-3 pt-3 md:bottom-0" data-testid="publicar-barra">
        <button type="submit" disabled={pending || (sport === 'padel' && !range)} data-testid="publicar-torneo"
          className="min-h-14 w-full rounded-2xl bg-accent text-lg font-extrabold text-on-accent disabled:opacity-60">
          {pending ? 'Guardando…' : t ? 'Guardar cambios' : 'Publicar torneo'}
        </button>
        {!t && <p className="mt-1 text-center text-xs text-ink-muted">Al publicar, les aparece a los jugadores en la app.</p>}
      </div>
      {t && (
        <button type="button" onClick={remove} disabled={pending} data-testid="borrar-torneo"
          className="min-h-11 w-full text-sm font-bold text-danger underline underline-offset-4">
          Borrar torneo
        </button>
      )}
    </form>
  );
}
