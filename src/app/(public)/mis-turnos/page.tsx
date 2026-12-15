import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { isPlayerUser, playerData } from '@/lib/player-account';
import { formatDateMendoza, formatTimeMendoza } from '@/lib/slots';
import { SportIcon } from '@/components/sport-art';
import PlayerDataForm from './player-data-form';

export const metadata: Metadata = { title: 'Mis turnos' };

type MyBooking = {
  id: string; starts_at: string; ends_at: string; status: string;
  venue_name: string; venue_address: string; court_name: string;
  sport_slug: string; price_total: number; cancel_token: string;
};

const STATUS: Record<string, string> = {
  confirmed: 'Confirmado', completed: 'Jugado', cancelled: 'Cancelado', no_show: 'No se presentó',
};

/**
 * "Mis turnos" de la cuenta de jugador (036): próximos y pasados (solo los que
 * reservó con la cuenta iniciada; nunca se buscan por teléfono) y sus datos
 * guardados (nombre y celular) para no cargarlos en cada reserva.
 */
export default async function MisTurnosPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login');
  if (!isPlayerUser(user)) redirect('/panel');

  const { data, error } = await supabase.rpc('my_bookings');
  if (error) console.error('[mis-turnos] my_bookings', error.code);
  const rows = (data ?? []) as MyBooking[];
  const now = new Date().getTime();
  const upcoming = rows.filter((b) => b.status === 'confirmed' && Date.parse(b.ends_at) > now)
    .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at));
  const past = rows.filter((b) => !upcoming.includes(b));
  const me = playerData(user);

  return (
    <div className="mx-auto w-full max-w-xl px-4 py-6">
      <h1 className="text-2xl font-extrabold text-ink">Mis turnos</h1>
      <p className="mt-1 text-sm text-ink-muted">Los turnos que reservás con tu cuenta iniciada.</p>

      <Section title="Próximos" testId="proximos">
        {upcoming.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-line p-5 text-center" data-testid="sin-turnos">
            <p className="text-sm text-ink">No tenés turnos próximos.</p>
            <Link href="/" className="mt-3 inline-flex min-h-11 items-center rounded-full bg-primary px-5 text-sm font-extrabold text-on-primary">
              Buscar un turno
            </Link>
          </div>
        ) : upcoming.map((b) => <BookingCard key={b.id} b={b} />)}
      </Section>

      {past.length > 0 && (
        <Section title="Pasados y cancelados" testId="pasados">
          {past.map((b) => <BookingCard key={b.id} b={b} past />)}
        </Section>
      )}

      <Section title="Tus datos" testId="tus-datos">
        <div className="rounded-2xl border border-line bg-surface p-4">
          <p className="mb-3 text-sm text-ink-muted">Se completan solos cuando reservás. {user.email}</p>
          <PlayerDataForm nombre={me.nombre} telefono={me.telefono} />
        </div>
      </Section>
    </div>
  );
}

function Section({ title, testId, children }: { title: string; testId: string; children: React.ReactNode }) {
  return (
    <section className="mt-6" data-testid={testId}>
      <h2 className="mb-2 text-base font-extrabold text-ink">{title}</h2>
      <div className="grid gap-2">{children}</div>
    </section>
  );
}

function BookingCard({ b, past = false }: { b: MyBooking; past?: boolean }) {
  const start = new Date(b.starts_at);
  return (
    <Link href={`/turnos/${b.cancel_token}`} data-testid="mi-turno"
      className={`flex min-h-16 items-center gap-3 rounded-2xl border border-line bg-surface p-3 shadow-sm hover:border-primary ${past ? 'opacity-80' : ''}`}>
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-surface-2 text-ink"><SportIcon slug={b.sport_slug} className="h-6 w-6" /></span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-extrabold text-ink">{b.venue_name}</span>
        <span className="block text-sm text-ink first-letter:uppercase">{formatDateMendoza(start)} · {formatTimeMendoza(start)}</span>
        <span className="block truncate text-xs text-ink-muted">{b.court_name} · {STATUS[b.status] ?? b.status}</span>
      </span>
      <span aria-hidden="true" className="text-lg font-extrabold text-ink">→</span>
    </Link>
  );
}
