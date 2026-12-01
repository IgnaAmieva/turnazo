/** Íconos de línea de la barra del panel (heredan el color del texto). */
export function NavIcon({ name, className = 'h-5 w-5' }: { name: string; className?: string }) {
  const p = { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  const paths: Record<string, React.ReactNode> = {
    agenda: <><rect x="3" y="5" width="18" height="16" rx="2" {...p} /><path d="M3 10h18M8 3v4M16 3v4" {...p} /></>,
    stock: <><path d="M3 8l9-5 9 5v8l-9 5-9-5z" {...p} /><path d="M3 8l9 5 9-5M12 13v8" {...p} /></>,
    torneos: <><path d="M8 4h8v5a4 4 0 0 1-8 0z" {...p} /><path d="M8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8 21h8M10 17h4" {...p} /></>,
    caja: <><rect x="3" y="6" width="18" height="12" rx="2" {...p} /><circle cx="12" cy="12" r="2.5" {...p} /><path d="M6 9v.01M18 15v.01" {...p} /></>,
    mas: <path d="M4 7h16M4 12h16M4 17h16" {...p} />,
    canchas: <><rect x="3" y="5" width="18" height="14" rx="1" {...p} /><path d="M12 5v14" {...p} /><circle cx="12" cy="12" r="2.5" {...p} /></>,
    equipo: <><circle cx="9" cy="8" r="3" {...p} /><path d="M3 20a6 6 0 0 1 12 0M16 4a3 3 0 0 1 0 6M21 20a6 6 0 0 0-4-5.6" {...p} /></>,
    complejo: <><path d="M3 21h18M5 21V9l7-5 7 5v12" {...p} /><path d="M10 21v-6h4v6" {...p} /></>,
    cobros: <><rect x="2" y="5" width="20" height="14" rx="2" {...p} /><path d="M2 10h20M6 15h4" {...p} /></>,
    fijos: <><rect x="3" y="5" width="18" height="16" rx="2" {...p} /><path d="M3 10h18M8 3v4M16 3v4" {...p} /><path d="M9 15.5a3 3 0 1 0 1-2.2M9 12.5v1.3h1.3" {...p} /></>,
    bloqueados: <><circle cx="12" cy="12" r="9" {...p} /><path d="M5.6 5.6l12.8 12.8" {...p} /></>,
    complejos: <><path d="M4 21V8l5-4 5 4v13M14 21V11l3-2 3 2v10M2 21h20" {...p} /></>,
    admin: <><path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z" {...p} /></>,
  };
  return <svg aria-hidden="true" viewBox="0 0 24 24" className={className}>{paths[name] ?? paths.mas}</svg>;
}
