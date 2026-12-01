/**
 * Cuenta de jugador (036). El rol 'player' lo pone la base (trigger handle_new_user
 * por el tipo 'jugador' del alta); acá solo se mira el tipo para elegir pantallas.
 * Los permisos los decide siempre la base (link_my_booking y my_bookings piden rol 'player').
 */
export type PlayerData = { nombre: string; telefono: string };

type MaybeUser = { user_metadata?: Record<string, unknown> | null } | null | undefined;

export function isPlayerUser(user: MaybeUser): boolean {
  return (user?.user_metadata as { tipo?: string } | null | undefined)?.tipo === 'jugador';
}

export function playerData(user: MaybeUser): PlayerData {
  const m = (user?.user_metadata ?? {}) as { nombre?: unknown; telefono?: unknown };
  return {
    nombre: typeof m.nombre === 'string' ? m.nombre : '',
    telefono: typeof m.telefono === 'string' ? m.telefono : '',
  };
}
