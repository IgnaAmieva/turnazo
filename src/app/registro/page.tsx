import type { Metadata } from 'next';
import Link from 'next/link';
import RegisterForm from './register-form';
import { BrandLogo } from '@/components/brand-logo';
import { APP_NAME } from '@/lib/constants';

export const metadata: Metadata = { title: 'Crear cuenta' };

type Props = { searchParams: Promise<{ tipo?: string }> };

/**
 * Crear cuenta: primero se elige "Quiero reservar" (cuenta de jugador) o
 * "Tengo un complejo" (el alta de dueño de siempre, ?tipo=complejo).
 * Reservar sin cuenta sigue funcionando igual.
 */
export default async function RegistroPage({ searchParams }: Props) {
  const { tipo } = await searchParams;
  const step = tipo === 'complejo' || tipo === 'jugador' ? tipo : null;

  return (
    <div className="min-h-screen flex items-center justify-center bg-bg px-4">
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          <Link href="/" aria-label={`${APP_NAME}, inicio`} className="inline-flex min-h-11 items-center"><BrandLogo size={40} /></Link>
          <p className="text-ink-muted text-sm mt-1">
            {step === 'complejo' ? 'Panel del dueño' : step === 'jugador' ? 'Cuenta de jugador' : 'Crear cuenta'}
          </p>
        </div>

        {step === null && (
          <div className="grid gap-3" data-testid="registro-elegir">
            <h1 className="text-lg font-extrabold text-ink">¿Para qué querés la cuenta?</h1>
            <Choice href="/registro?tipo=jugador" testId="quiero-reservar" title="Quiero reservar"
              text="Guardá tu nombre y teléfono para no cargarlos cada vez, y mirá tus turnos." />
            <Choice href="/registro?tipo=complejo" testId="tengo-complejo" title="Tengo un complejo"
              text="Publicá tus canchas, recibí reservas y manejá la agenda, la caja y el stock." />
            <p className="text-sm text-ink-muted">Para reservar no hace falta cuenta.</p>
          </div>
        )}

        {step === 'complejo' && (
          <div className="bg-surface rounded-2xl border border-line shadow-sm p-6">
            <h1 className="text-lg font-semibold text-ink mb-5">Crear cuenta de dueño</h1>
            <RegisterForm />
          </div>
        )}

        {step === 'jugador' && (
          // La cuenta de jugador necesita la migración 036 (rol 'player'): hasta que esté aplicada, no se crea
          <div className="bg-surface rounded-2xl border border-line shadow-sm p-6" data-testid="jugador-pronto">
            <h1 className="text-lg font-extrabold text-ink">Muy pronto</h1>
            <p className="mt-2 text-sm text-ink">
              Las cuentas de jugador llegan en unos días. Mientras tanto reservá como siempre: sin cuenta, con tu nombre y tu teléfono.
            </p>
            <Link href="/" className="mt-4 inline-flex min-h-11 items-center rounded-full bg-primary px-4 text-sm font-extrabold text-on-primary">
              Buscar un turno
            </Link>
          </div>
        )}

        <p className="text-center text-sm text-ink-muted mt-4">
          {step !== null && <><Link href="/registro" className="inline-flex min-h-11 items-center font-semibold text-ink hover:underline">← Volver</Link>{' · '}</>}
          <Link href="/login" data-testid="ya-tengo-cuenta" className="inline-flex min-h-11 items-center font-extrabold text-ink underline underline-offset-4">Ya tengo cuenta</Link>
        </p>
      </div>
    </div>
  );
}

function Choice({ href, testId, title, text }: { href: string; testId: string; title: string; text: string }) {
  return (
    <Link href={href} data-testid={testId}
      className="flex min-h-20 items-center justify-between gap-3 rounded-2xl border border-line bg-surface p-4 shadow-sm hover:border-primary">
      <span className="min-w-0">
        <span className="block text-base font-extrabold text-ink">{title}</span>
        <span className="mt-0.5 block text-sm text-ink-muted">{text}</span>
      </span>
      <span aria-hidden="true" className="text-xl font-extrabold text-ink">→</span>
    </Link>
  );
}
