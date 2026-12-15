import { describe, expect, it } from 'vitest';
import { panelHome, navVisible, SECTIONS, MORE_ITEMS, type NavVenue } from '@/lib/panel-nav';
import { ALL_PERMS, type Perm } from '@/lib/panel-perms';

const routes: Record<Perm, string> = {
  agenda: 'agenda',
  stock: 'stock',
  torneos: 'torneos',
  ranking: 'torneos',
  clases: 'torneos',
  canchas: 'canchas',
  historias: 'historia',
  caja: 'caja',
  fijos: 'fijos',
};

const venue = (permissions: Perm[]): NavVenue => ({
  id: 'club',
  name: 'Club',
  role: 'manager',
  permissions,
});

describe('Entrada al panel', () => {
  it.each(ALL_PERMS)('elige una sección accesible para %s', (perm) => {
    expect(panelHome(venue([perm]))).toBe('/panel/complejos/club/' + routes[perm]);
  });

  it('sin permisos dirige al aviso de Más', () => {
    expect(panelHome(venue([]))).toBe('/panel/complejos/club/mas');
  });

  it('ninguna de las 512 combinaciones concede funciones del dueño', () => {
    for (let mask = 0; mask < 2 ** ALL_PERMS.length; mask++) {
      const v = venue(ALL_PERMS.filter((_, index) => mask & (1 << index)));
      const visible = [...SECTIONS, ...MORE_ITEMS].filter((item) => navVisible(v, item));
      expect(visible.some((item) => 'ownerOnly' in item && item.ownerOnly)).toBe(false);
      expect(visible.some((item) => panelHome(v).endsWith('/' + item.key))).toBe(true);
    }
  });
});
