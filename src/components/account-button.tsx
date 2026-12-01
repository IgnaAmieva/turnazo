'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { logoutAction } from '@/app/actions/auth';
import { playerData } from '@/lib/player-account';
import { PLAYER_KEY, parsePlayerMemory, rememberPlayer } from '@/lib/player-memory';
import { formatArgentinePhone } from '@/lib/phone';

type Account = { email: string; kind: 'jugador' | 'dueno' | 'admin' };

/**
 * Barra superior pública: "Entrar" sin sesión; con sesión, el ícono de la cuenta
 * con un menú según el rol (jugador: Mis turnos · dueño: Mi panel · superadmin:
 * Superadmin) y "Salir". La sesión se lee en el navegador (sin pedirle nada al
 * servidor), así las páginas públicas siguen siendo iguales para todos (caché).
 */
export default function AccountButton() {
  const [account, setAccount] = useState<Account | null | undefined>(undefined);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let alive = true;
    const supabase = createClient();
    supabase.auth.getSession().then(async ({ data: { session } }) => {
      if (!alive) return;
      const user = session?.user;
      if (!user) { setAccount(null); return; }
      const tipo = (user.user_metadata as { tipo?: string } | null)?.tipo;
      if (tipo === 'jugador') {
        // Nombre y celular de la cuenta: quedan listos para el formulario de reserva (si no hay nada recordado)
        const me = playerData(user);
        if (me.nombre && me.telefono) {
          try {
            const mem = parsePlayerMemory(localStorage.getItem(PLAYER_KEY));
            if (!mem.nombre || !mem.celular) rememberPlayer({ nombre: me.nombre, celular: formatArgentinePhone(me.telefono) });
          } catch { /* sin almacenamiento: se cargan a mano */ }
        }
        setAccount({ email: user.email ?? '', kind: 'jugador' });
        return;
      }
      const { data: admin } = await supabase.rpc('is_superadmin');
      if (alive) setAccount({ email: user.email ?? '', kind: admin === true ? 'admin' : 'dueno' });
    }).catch(() => alive && setAccount(null));
    return () => { alive = false; };
  }, []);

  // Cerrar el menú al tocar afuera o con Escape
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('pointerdown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open]);

  // Mientras se lee la sesión: el lugar reservado (que la barra no salte)
  if (account === undefined) return <span aria-hidden="true" className="inline-block h-11 w-11" />;

  if (account === null) {
    return (
      <Link href="/login" data-testid="entrar" prefetch={false}
        className="inline-flex min-h-11 items-center rounded-full bg-primary px-4 text-sm font-extrabold text-on-primary hover:opacity-95
          focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
        Entrar
      </Link>
    );
  }

  const main = account.kind === 'jugador'
    ? { href: '/mis-turnos', label: 'Mis turnos' }
    : account.kind === 'admin' ? { href: '/admin', label: 'Superadmin' } : { href: '/panel', label: 'Mi panel' };

  return (
    <div ref={box} className="relative">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-haspopup="menu"
        aria-label={`Tu cuenta (${account.email})`} data-testid="cuenta"
        className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-line text-ink hover:bg-surface-2
          focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
        <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" />
        </svg>
      </button>
      {open && (
        <div role="menu" data-testid="cuenta-menu"
          className="absolute right-0 z-50 mt-2 w-56 rounded-2xl border border-line bg-surface p-1 text-ink shadow-lg">
          <p className="truncate px-3 py-2 text-xs text-ink-muted">{account.email}</p>
          <Link role="menuitem" href={main.href} data-testid="cuenta-principal" onClick={() => setOpen(false)}
            className="flex min-h-11 items-center rounded-xl px-3 text-sm font-extrabold hover:bg-surface-2">
            {main.label}
          </Link>
          <form action={logoutAction}>
            <button role="menuitem" type="submit" data-testid="cuenta-salir"
              className="flex min-h-11 w-full items-center rounded-xl px-3 text-left text-sm hover:bg-surface-2">
              Salir
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
