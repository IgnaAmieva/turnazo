'use client';

/**
 * "¿A qué hora querés jugar?" en una sola fila de chips (36 px, mismo estilo
 * que los días): Cualquiera · Mañana · Tarde · Noche · Otra…
 * Los cuatro primeros son links (?hora=manana|tarde|noche; "Cualquiera" sin
 * ?hora=). "Otra…" abre el desplegable de siempre con los horarios de inicio
 * reales de ese día (?hora=18:30); con un horario elegido, el chip lo muestra.
 */
import Link from 'next/link';
import { useState } from 'react';
import { BANDS, type When } from '@/lib/franjas';
import { FilterSelect } from '@/components/filter-select';

// El chip se ve de 36 px (como pidió el diseño) pero se toca en 44 px: el link/botón mide 44
// y el dibujo (CHIP) va adentro. La fila tiene -my-1 para no sumar alto.
const HIT = 'group/chip flex h-11 min-w-0 flex-auto items-center';
const CHIP = 'inline-flex h-9 w-full items-center justify-center gap-1 whitespace-nowrap rounded-xl border px-1.5 text-[13px] font-extrabold';
const on = 'border-primary bg-primary text-on-primary';
const off = 'border-line bg-surface text-ink group-hover/chip:border-primary';

export function HourChips({ when, times, basePath, baseParams }: {
  when: When;
  /** Horarios de inicio libres de ese día, para "Otra…" */
  times: string[];
  basePath: string;
  /** Lo que se conserva (localidad, deporte, día, formato); sin ?hora= */
  baseParams: Record<string, string>;
}) {
  const [other, setOther] = useState(when.kind === 'time');
  const keep = Object.fromEntries(Object.entries(baseParams).filter(([k]) => k !== 'hora'));
  const href = (hora?: string) => {
    const qs = new URLSearchParams({ ...keep, ...(hora ? { hora } : {}) }).toString();
    return qs ? `${basePath}?${qs}` : basePath;
  };
  const chips = [
    { key: 'any', label: 'Cualquiera', hora: undefined, selected: when.kind === 'any' },
    ...BANDS.map((b) => ({ key: b.band, label: b.label, hora: b.band, selected: when.kind === 'band' && when.band === b.band })),
  ];
  const timeChosen = when.kind === 'time';

  return (
    <div className="mt-3" data-testid="hora-chips">
      {/* El título queda para lectores de pantalla: los chips se explican solos (y así entra la primera tarjeta sin scrollear) */}
      <p id="hora-titulo" className="sr-only">¿A qué hora querés jugar?</p>
      <div role="group" aria-labelledby="hora-titulo" className="-my-1 flex gap-1">
        {chips.map((c) => (
          <Link key={c.key} href={href(c.hora)} scroll={false} data-testid="hora-chip" data-hora={c.hora ?? ''}
            aria-current={c.selected ? 'true' : undefined} className={HIT}>
            <span className={`${CHIP} ${c.selected ? on : off}`}>{c.label}</span>
          </Link>
        ))}
        <button type="button" onClick={() => setOther((v) => !v)} aria-expanded={other} data-testid="hora-otra"
          aria-current={timeChosen ? 'true' : undefined} aria-label={timeChosen ? `Otra hora: ${when.hhmm}` : 'Otra hora'}
          className={HIT}>
          <span className={`${CHIP} ${timeChosen ? on : off}`}>
            <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
            {timeChosen ? when.hhmm : 'Otra'}
          </span>
        </button>
      </div>
      {other && (
        <FilterSelect
          id="hora"
          name="hora"
          label="Horario exacto"
          allLabel="Cualquier hora"
          options={times.map((t) => ({ value: t, label: t }))}
          value={timeChosen ? when.hhmm : null}
          basePath={basePath}
          baseParams={keep}
          testId="hora"
        />
      )}
    </div>
  );
}
