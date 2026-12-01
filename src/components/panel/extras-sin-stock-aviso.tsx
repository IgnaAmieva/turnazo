'use client';

/**
 * Aviso en la agenda (034): alguien pagó por Mercado Pago después de que venció
 * su reserva, el turno se confirmó, pero ya no había stock de los extras que
 * había sumado. El dueño le escribe y cierra el aviso con "Listo".
 */
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { dismissExtrasAvisoAction } from '@/app/actions/stock';
import { buildWhatsAppUrl } from '@/lib/phone';
import { fechaCorta, horaMendoza, pesos } from '@/lib/caja';
import type { ExtrasSinStock } from '@/lib/supabase/stock-queries';

export function extrasSinStockMessage(a: Pick<ExtrasSinStock, 'customer_name' | 'start' | 'total' | 'paid_online' | 'missing'>, venueName: string) {
  const dia = `${fechaCorta(new Date(new Date(a.start).getTime() - 3 * 3600_000).toISOString().slice(0, 10))} a las ${horaMendoza(a.start)}`;
  const faltan = a.missing.map((m) => `${m.qty} ${m.name}`).join(', ');
  return `¡Hola ${a.customer_name.split(' ')[0]}! Te escribimos de ${venueName}. Tu turno del ${dia} está confirmado, pero ya no nos quedan ${faltan}. `
    + (a.paid_online ? `Te devolvemos los ${pesos(a.total)} de los extras o, si querés, te damos otra cosa. ¿Qué preferís?` : '¿Querés que te guardemos otra cosa?');
}

export default function ExtrasSinStockAviso({ venueId, venueName, avisos }: { venueId: string; venueName: string; avisos: ExtrasSinStock[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  if (avisos.length === 0) return null;
  const close = (id: string) => start(async () => {
    setError(null);
    const r = await dismissExtrasAvisoAction(venueId, id);
    if (r.error) setError(r.error); else router.refresh();
  });
  return (
    <div className="mx-auto mb-3 max-w-3xl space-y-2" data-testid="extras-sin-stock">
      {avisos.map((a) => (
        <section key={a.id} role="alert" className="rounded-2xl bg-warning-soft p-4 text-warning">
          <p className="font-extrabold">⚠️ {a.customer_name} pagó tarde y no hay stock de sus extras</p>
          <p className="mt-1 text-sm text-ink">
            Pagó por Mercado Pago después de que venció la reserva. El turno del{' '}
            {fechaCorta(new Date(new Date(a.start).getTime() - 3 * 3600_000).toISOString().slice(0, 10))} a las {horaMendoza(a.start)} quedó confirmado,
            pero falta{a.missing.length !== 1 ? 'n' : ''}: <b>{a.missing.map((m) => `${m.qty} ${m.name} (hay ${m.stock})`).join(', ')}</b>.
            {a.paid_online ? <> Los extras ({pesos(a.total)}) los pagó con la seña: devolvéselos o dale otra cosa.</> : null}
          </p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            {a.customer_phone && (
              <a href={buildWhatsAppUrl(a.customer_phone, extrasSinStockMessage(a, venueName))} target="_blank" rel="noopener noreferrer"
                className="flex min-h-12 items-center justify-center rounded-2xl bg-surface font-extrabold text-ink" data-testid="extras-aviso-whatsapp">
                💬 Avisarle
              </a>
            )}
            <button type="button" disabled={pending} onClick={() => close(a.id)} data-testid="extras-aviso-listo"
              className={`min-h-12 rounded-2xl border border-warning/40 font-extrabold text-ink ${a.customer_phone ? '' : 'col-span-2'}`}>
              Listo
            </button>
          </div>
        </section>
      ))}
      {error && <p role="alert" className="text-sm font-bold text-danger">{error}</p>}
    </div>
  );
}
