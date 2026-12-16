import { redirect } from 'next/navigation';
import PanelNav from './_nav';
import { isCurrentUserSuperadmin } from '@/lib/supabase/admin-queries';
import { acceptMyInvites, getPanelUser, getPanelVenues } from '@/lib/supabase/panel-access';
import PwaInstallGuide from '@/components/panel/pwa-install-guide';
import ServiceWorkerRegistrar from '@/components/panel/service-worker-registrar';
import SavedToast from '@/components/panel/saved-toast';
import { isPlayerUser } from '@/lib/player-account';

export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  const user = await getPanelUser();
  if (!user) redirect('/login');
  // Cuenta de jugador (036): no tiene panel; va a sus turnos
  if (isPlayerUser(user)) redirect('/mis-turnos');

  // Invitaciones del equipo (032): si alguien me invitó con este mail, entro directo.
  // Todo a la vez; si justo aceptó una invitación, se vuelve a cargar (para que aparezca ese complejo).
  const [accepted, superadmin, venues] = await Promise.all([acceptMyInvites(), isCurrentUserSuperadmin(), getPanelVenues()]);
  if (accepted > 0) redirect('/panel/agenda');
  // El superadmin sin complejos propios no tiene nada que hacer en el panel del dueño: va a su sección
  if (superadmin && venues.length === 0) redirect('/admin');

  return (
    <div className="flex min-h-screen flex-col md:flex-row bg-bg text-ink">
      <PanelNav
        email={user.email ?? ''}
        isSuperadmin={superadmin}
        venues={venues.map(({ id, name, role, permissions }) => ({ id, name, role, permissions }))}
      />
      {/* En el celular la barra va abajo: lugar para que no tape lo último */}
      <main className="panel-content flex-1 min-w-0 overflow-auto p-4 pb-[calc(7rem+env(safe-area-inset-bottom))] md:p-6 md:pb-6">
        <div id="panel-loading" />
        {children}
      </main>
      <PwaInstallGuide />
      <ServiceWorkerRegistrar />
      <SavedToast />
    </div>
  );
}
