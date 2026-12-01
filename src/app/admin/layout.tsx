import type { Metadata } from 'next';
import PanelNav from '@/app/panel/_nav';
import SavedToast from '@/components/panel/saved-toast';
import { requireSuperadmin } from '@/lib/supabase/admin-queries';
import { getPanelVenues } from '@/lib/supabase/panel-access';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Superadmin', robots: { index: false } };

/** Solo superadmin: sin sesión → login; con sesión de dueño → 404. La base lo vuelve a verificar en cada consulta. */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const { user } = await requireSuperadmin();
  const venues = await getPanelVenues();
  return (
    <div className="flex min-h-screen flex-col md:flex-row bg-bg text-ink">
      <PanelNav email={user.email ?? ''} isSuperadmin venues={venues.map(({ id, name, role }) => ({ id, name, role }))} />
      <main className="flex-1 min-w-0 overflow-auto p-4 pb-28 md:p-6 md:pb-6">{children}</main>
      <SavedToast />
    </div>
  );
}
