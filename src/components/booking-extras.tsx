'use client';

/**
 * "¿Sumás algo?" en la hoja de reserva (032): los productos que el dueño marcó
 * para la app y que tienen stock. Viaja en un campo oculto "extras"; el
 * servidor descuenta el stock al confirmar (el jugador nunca toca el stock).
 */
import { useState } from 'react';
import { venueLogoUrl } from '@/lib/venue-logo';

export type AppExtra = { id: string; name: string; price: number; stock: number | null; photo_path: string | null };
export type ExtrasConfig = { products: AppExtra[]; payment: 'complejo' | 'sena' };

const money = (n: number) => `$${Math.round(n).toLocaleString('es-AR')}`;

export function BookingExtras({ config, turnoPrice, paysOnline, disabled }: {
  config: ExtrasConfig; turnoPrice: number | null; paysOnline: boolean; disabled?: boolean;
}) {
  const [qty, setQty] = useState<Record<string, number>>({});
  const lines = config.products.filter((p) => (qty[p.id] ?? 0) > 0);
  const extras = lines.reduce((s, p) => s + p.price * qty[p.id], 0);
  const max = (p: AppExtra) => Math.min(p.stock ?? 20, 20);
  const set = (p: AppExtra, n: number) => setQty((q) => ({ ...q, [p.id]: Math.max(0, Math.min(n, max(p))) }));
  const withSena = config.payment === 'sena' && paysOnline;

  return (
    <section data-testid="extras">
      <input type="hidden" name="extras" value={JSON.stringify(lines.map((p) => ({ product_id: p.id, qty: qty[p.id] })))} />
      <h3 className="text-base font-extrabold text-ink">
        ¿Sumás algo? <span className="text-xs font-normal text-ink-muted">Te lo tienen listo</span>
      </h3>
      <ul className="mt-2 overflow-hidden rounded-2xl border border-line bg-surface">
        {config.products.map((p) => {
          const n = qty[p.id] ?? 0;
          const photo = venueLogoUrl(p.photo_path);
          return (
            <li key={p.id} className="flex items-center gap-3 border-b border-line px-3 py-2 last:border-b-0" data-testid="extra">
              {photo
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={photo} alt="" className="h-10 w-10 shrink-0 rounded-xl object-cover" />
                : <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-surface-2">🥤</span>}
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-extrabold text-ink">{p.name}</span>
                <span className="block text-xs text-ink-muted">{money(p.price)}{p.stock !== null && p.stock <= 5 ? ` · quedan ${p.stock}` : ''}</span>
              </span>
              <span className="flex shrink-0 items-center gap-1">
                {n > 0 && (
                  <>
                    <button type="button" onClick={() => set(p, n - 1)} disabled={disabled} aria-label={`Sacar un ${p.name}`}
                      className="flex h-11 w-11 items-center justify-center rounded-xl border border-line text-lg font-extrabold text-ink">−</button>
                    <span className="w-6 text-center font-extrabold text-ink" data-testid="extra-cantidad">{n}</span>
                  </>
                )}
                <button type="button" onClick={() => set(p, n + 1)} disabled={disabled || n >= max(p)} aria-label={`Sumar ${p.name}`}
                  data-testid="extra-sumar"
                  className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary text-lg font-extrabold text-on-primary disabled:opacity-40">+</button>
              </span>
            </li>
          );
        })}
      </ul>
      {extras > 0 && (
        <div className="mt-2 text-sm text-ink" data-testid="extras-total">
          <p className="flex justify-between gap-3">
            <span>{turnoPrice !== null ? `Turno ${money(turnoPrice)} + extras ${money(extras)}` : `Extras ${money(extras)}`}</span>
            {turnoPrice !== null && <strong>{money(turnoPrice + extras)}</strong>}
          </p>
          <p className="mt-1 text-xs text-ink-muted" data-testid="extras-como-se-paga">
            {withSena ? 'Los extras se pagan junto con el pago online.' : 'Los extras se pagan en el complejo.'}
          </p>
        </div>
      )}
    </section>
  );
}
