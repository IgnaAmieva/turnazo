/**
 * Panel de superadmin (028). El rol se verifica en el servidor con
 * is_superadmin() (requireSuperadmin) y la base lo vuelve a verificar en cada
 * función superadmin_* y en las políticas *_superadmin_*: nunca solo en el cliente.
 */
import { cache } from 'react';
import { notFound, redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { getPanelUser } from '@/lib/supabase/panel-access';
import type { VenueStatus } from '@/lib/venue-status';

type Client = Awaited<ReturnType<typeof createClient>>;

export async function isSuperadmin(supabase: Client): Promise<boolean> {
  const { data, error } = await supabase.rpc('is_superadmin');
  if (error) {
    console.error('[admin] is_superadmin', error.code, error.message);
    return false;
  }
  return data === true;
}

/** ¿El usuario de este pedido es superadmin? (una vez por pedido) */
export const isCurrentUserSuperadmin = cache(async () => isSuperadmin(await createClient()));

/** Sin sesión → login. Con sesión pero sin rol → 404 (no se revela que existe). Una vez por pedido. */
export const requireSuperadmin = cache(async () => {
  const [supabase, user] = await Promise.all([createClient(), getPanelUser()]);
  if (!user) redirect('/login');
  if (!(await isCurrentUserSuperadmin())) notFound();
  return { supabase, user };
});

export type AdminVenueRow = {
  id: string;
  name: string;
  status: string;
  status_reason: string | null;
  status_changed_at: string | null;
  owner_id: string;
  owner_email: string | null;
  phone: string;
  locality_name: string | null;
  created_at: string;
  mp_connected: boolean;
  courts_count: number;
};

export async function getAdminVenues(supabase: Client, status: VenueStatus | null): Promise<AdminVenueRow[]> {
  const { data, error } = await supabase.rpc('superadmin_venues', { p_status: status });
  if (error) throw error;
  return (data ?? []) as AdminVenueRow[];
}

export type AdminSubscriptionRow = {
  venue_id: string;
  status: string;
  price_ars: number;
  trial_ends_at: string;
  paid_until: string;
  grace_ends_at: string | null;
  billing_hidden: boolean;
  mp_subscribed: boolean | null;
  last_payment_at: string | null;
};

/** Estado de pago por complejo (030), para la columna "Pago" de /admin. */
export async function getAdminSubscriptions(supabase: Client): Promise<Map<string, AdminSubscriptionRow>> {
  const { data, error } = await supabase.rpc('superadmin_subscriptions');
  // Sin la 030 aplicada (función inexistente) la lista se muestra igual, sin la columna llena.
  if (error) {
    console.error('[admin] superadmin_subscriptions', error.code, error.message);
    if (error.code === '42501') throw error;
    return new Map();
  }
  return new Map(((data ?? []) as AdminSubscriptionRow[]).map((s) => [s.venue_id, s]));
}

export type AdminVenueSubscription = {
  status: string;
  price_ars: number;
  trial_ends_at: string;
  paid_until: string;
  grace_ends_at: string | null;
  contracted_at: string | null;
  mp_preapproval_id: string | null;
  mp_preapproval_status: string | null;
  cancel_reason: string | null;
  payments: {
    id: string; kind: string; status: string; amount_ars: number; months: number;
    covered_until: string | null; note: string | null; created_at: string;
  }[];
};

/** Suscripción y pagos de un complejo (políticas *_superadmin_read de la 030). */
export async function getAdminVenueSubscription(supabase: Client, venueId: string): Promise<AdminVenueSubscription | null> {
  const [{ data: sub, error }, { data: pays }] = await Promise.all([
    supabase.from('venue_subscriptions')
      .select('status, price_ars, trial_ends_at, paid_until, grace_ends_at, contracted_at, mp_preapproval_id, mp_preapproval_status, cancel_reason')
      .eq('venue_id', venueId).maybeSingle(),
    supabase.from('subscription_payments')
      .select('id, kind, status, amount_ars, months, covered_until, note, created_at')
      .eq('venue_id', venueId).order('created_at', { ascending: false }).limit(30),
  ]);
  if (error) {
    console.error('[admin] venue_subscription', error.code, error.message);
    return null;
  }
  if (!sub) return null;
  return { ...sub, payments: pays ?? [] } as AdminVenueSubscription;
}

export type AdminSummary = {
  venues_by_status: Partial<Record<VenueStatus, number>>;
  bookings_7d: number;
  new_owners_7d: number;
};

export async function getAdminSummary(supabase: Client): Promise<AdminSummary> {
  const { data, error } = await supabase.rpc('superadmin_summary');
  if (error) throw error;
  const s = (data ?? {}) as Partial<AdminSummary>;
  return {
    venues_by_status: s.venues_by_status ?? {},
    bookings_7d: Number(s.bookings_7d ?? 0),
    new_owners_7d: Number(s.new_owners_7d ?? 0),
  };
}

export type AdminCourt = {
  id: string;
  name: string;
  slot_minutes: number;
  active: boolean;
  surface: string | null;
  covered: boolean;
  lit: boolean;
  format: string | null;
  notes: string | null;
  sport_name: string;
  hours: { weekday: number; open_time: string; close_time: string }[];
  prices: { weekday: number; from_time: string; to_time: string; price: number }[];
};

/** Detalle de cualquier complejo (también pendientes): políticas venues/courts_superadmin_all y *_superadmin_read. */
export async function getAdminVenueDetail(supabase: Client, venueId: string) {
  const [{ data: venue, error }, list] = await Promise.all([
    supabase
      .from('venues')
      .select('id, name, phone, address, lat, lng, status, status_reason, status_changed_at, created_at, logo_path, localities(name)')
      .eq('id', venueId)
      .maybeSingle(),
    getAdminVenues(supabase, null),
  ]);
  if (error) throw error;
  if (!venue) return null;

  const { data: courts, error: cErr } = await supabase
    .from('courts')
    .select(`id, name, slot_minutes, active, surface, covered, lit, format, notes, sports(name),
      court_hours(weekday, open_time, close_time),
      court_prices(weekday, from_time, to_time, price)`)
    .eq('venue_id', venueId)
    .order('name');
  if (cErr) throw cErr;

  const row = list.find((v) => v.id === venueId);
  return {
    ...venue,
    locality_name: (venue.localities as { name: string } | null)?.name ?? '',
    owner_email: row?.owner_email ?? null,
    mp_connected: row?.mp_connected ?? false,
    courts: (courts ?? []).map((c): AdminCourt => ({
      id: c.id, name: c.name, slot_minutes: c.slot_minutes, active: c.active,
      surface: c.surface, covered: c.covered, lit: c.lit, format: c.format, notes: c.notes,
      sport_name: (c.sports as { name: string } | null)?.name ?? '',
      hours: [...(c.court_hours ?? [])].sort((a, b) => a.weekday - b.weekday || a.open_time.localeCompare(b.open_time)),
      prices: [...(c.court_prices ?? [])]
        .map((p) => ({ ...p, price: Number(p.price) }))
        .sort((a, b) => a.weekday - b.weekday || a.from_time.localeCompare(b.from_time)),
    })),
  };
}

export type AdminVenueDetail = NonNullable<Awaited<ReturnType<typeof getAdminVenueDetail>>>;
