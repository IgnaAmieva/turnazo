import { cache } from 'react';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { clubParam } from '@/lib/club-link';

/**
 * Consultas del link propio del complejo (031). Todas toleran que la columna
 * club_slug todavía no exista (031 sin aplicar): devuelven null y la app
 * sigue como antes, sin modo club.
 */

export type ClubVenue = {
  id: string;
  clubSlug: string;
  localitySlug: string;
  /** Deportes con canchas activas, ordenados por nombre */
  sports: { slug: string; name: string }[];
};

/** Complejo publicado (aprobado y no oculto por pago) con ese link, o null. */
export const getVenueByClubSlug = cache(async (slug: string): Promise<ClubVenue | null> => {
  if (!clubParam(slug)) return null;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('venues')
    .select('id, club_slug, localities(slug), courts(active, sports(slug, name))')
    .eq('club_slug', slug)
    .eq('status', 'approved')
    .eq('billing_hidden', false)
    .maybeSingle();
  if (error || !data) return null;

  const row = data as unknown as {
    id: string; club_slug: string; localities: { slug: string } | null;
    courts: { active: boolean; sports: { slug: string; name: string } | null }[] | null;
  };
  if (!row.localities) return null;
  const sports = new Map<string, string>();
  for (const c of row.courts ?? []) if (c.active && c.sports) sports.set(c.sports.slug, c.sports.name);
  return {
    id: row.id,
    clubSlug: row.club_slug,
    localitySlug: row.localities.slug,
    sports: [...sports].map(([slug, name]) => ({ slug, name })).sort((a, b) => a.name.localeCompare(b.name, 'es')),
  };
});

/** club_slug de un complejo (cualquiera sea su estado), o null. */
export const getClubSlugOfVenue = cache(async (venueId: string): Promise<string | null> => {
  const admin = createAdminClient();
  const { data, error } = await admin.from('venues').select('club_slug').eq('id', venueId).maybeSingle();
  if (error || !data) return null;
  return data.club_slug ?? null;
});

/** El ?club= vale solo si es el link de ESE complejo. */
export async function resolveClubForVenue(venueId: string, param: unknown): Promise<string | null> {
  const club = clubParam(param);
  if (!club) return null;
  return (await getClubSlugOfVenue(venueId)) === club ? club : null;
}

/** Ídem, a partir del token de la reserva (Mi turno, pago). */
export async function resolveClubForToken(token: string, param: unknown): Promise<string | null> {
  const club = clubParam(param);
  if (!club || !token || token.length > 128) return null;
  const admin = createAdminClient();
  const { data } = await admin.from('bookings').select('venue_id').eq('cancel_token', token).maybeSingle();
  if (!data) return null;
  return resolveClubForVenue(data.venue_id, club);
}
