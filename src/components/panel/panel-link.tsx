'use client';

import Link, { useLinkStatus } from 'next/link';
import { useEffect, useState, type ComponentProps } from 'react';
import { createPortal } from 'react-dom';
import { PanelSkeleton } from '@/components/skeleton';

const shapes = {
  agenda: { chips: 7, cards: 6, h: 'h-16' },
  stock: { cards: 6, h: 'h-16' },
  caja: { chips: 3, cards: 5, h: 'h-14' },
  torneos: { chips: 3, cards: 3, h: 'h-24' },
  mas: { cards: 7, h: 'h-16' },
  canchas: { cards: 3, h: 'h-24' },
  equipo: { cards: 3, h: 'h-16' },
  fijos: { cards: 6, h: 'h-16' },
};

// Mantener la sección montada hasta que llegue la siguiente. En conexiones
// lentas, mostrar el mismo esqueleto sin retrasar la entrega de datos rápidos.
function Pending({ href }: { href: string }) {
  const { pending } = useLinkStatus();
  const [target, setTarget] = useState<HTMLElement | null>(null);
  useEffect(() => {
    if (!pending) return;
    const timer = setTimeout(() => setTarget(document.getElementById('panel-loading')), 200);
    return () => {
      clearTimeout(timer);
      setTarget(null);
    };
  }, [pending]);
  if (!pending || !target) return null;
  const key = new URL(href, location.href).pathname.split('/')[4];
  const shape = shapes[key as keyof typeof shapes];
  return createPortal(<PanelSkeleton {...shape} />, target);
}

// La precarga especulativa de cada enlace dinámico ejecuta Auth en el proxy.
export default function PanelLink({ children, href, ...props }: ComponentProps<typeof Link> & { href: string }) {
  return (
    <Link {...props} href={href} prefetch={false}>
      {children}
      <Pending href={href} />
    </Link>
  );
}
