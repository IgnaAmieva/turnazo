import type { Metadata } from 'next';
import Link from 'next/link';
import LoginForm from './login-form';
import { BrandLogo } from '@/components/brand-logo';
import { APP_NAME } from '@/lib/constants';

export const metadata: Metadata = { title: 'Iniciar sesión' };

export default function LoginPage() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-bg px-4">
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          <Link href="/" aria-label={`${APP_NAME}, inicio`} className="inline-flex min-h-11 items-center"><BrandLogo size={40} /></Link>
          <p className="text-ink-muted text-sm mt-1">Entrá a tu cuenta</p>
        </div>
        <div className="bg-surface rounded-2xl border border-line shadow-sm p-5 sm:p-6">
          <h1 className="text-lg font-semibold text-ink mb-5">Iniciar sesión</h1>
          <LoginForm />
        </div>
        <p className="text-center text-sm text-ink-muted mt-4">
          ¿No tenés cuenta?{' '}
          <Link href="/registro" data-testid="crear-cuenta" className="inline-flex min-h-11 items-center font-extrabold text-ink underline underline-offset-4">Crear cuenta</Link>
        </p>
      </div>
    </div>
  );
}
