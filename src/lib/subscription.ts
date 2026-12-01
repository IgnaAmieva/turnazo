/**
 * Suscripción mensual del complejo (030): etiquetas, colores y qué puede hacer
 * el dueño según el estado. Lógica pura (sin red ni base) para testearla.
 */
export type SubscriptionStatus = 'trial' | 'active' | 'grace' | 'expired' | 'cancelled';

export const SUBSCRIPTION_STATUSES: SubscriptionStatus[] = ['trial', 'active', 'grace', 'expired', 'cancelled'];

export const SUBSCRIPTION_STATUS: Record<SubscriptionStatus, { label: string; className: string }> = {
  trial:     { label: 'Prueba gratis',   className: 'bg-surface-2 text-ink ring-line' },
  active:    { label: 'Activa',          className: 'bg-accent text-on-accent ring-transparent' },
  grace:     { label: 'Pago pendiente',  className: 'bg-warning-soft text-warning ring-warning/40' },
  expired:   { label: 'Vencida',         className: 'bg-danger-soft text-danger ring-danger/40' },
  cancelled: { label: 'Dada de baja',    className: 'bg-surface-2 text-ink ring-line' },
};

export function isSubscriptionStatus(v: unknown): v is SubscriptionStatus {
  return typeof v === 'string' && (SUBSCRIPTION_STATUSES as string[]).includes(v);
}

export function subscriptionStatus(v: string) {
  return SUBSCRIPTION_STATUS[isSubscriptionStatus(v) ? v : 'trial'];
}

/** Días corridos del arrepentimiento, contados desde la contratación online. */
export const WITHDRAWAL_DAYS = 10;
const DAY_MS = 24 * 60 * 60 * 1000;

export type SubscriptionRow = {
  status: string;
  price_ars: number;
  trial_ends_at: string;
  paid_until: string;
  grace_ends_at: string | null;
  contracted_at: string | null;
  mp_preapproval_id: string | null;
  mp_preapproval_status: string | null;
};

export type SubscriptionView = {
  status: SubscriptionStatus;
  /** Días de prueba que quedan (redondeado hacia arriba); null fuera de la prueba */
  trialDaysLeft: number | null;
  /** Próximo cobro de MP (si hay suscripción autorizada y no está de baja) */
  nextChargeAt: string | null;
  /** Hasta cuándo se muestra el complejo (baja, gracia) */
  visibleUntil: string | null;
  /** El complejo no se muestra al público por el pago */
  hidden: boolean;
  canActivate: boolean;
  canCancel: boolean;
  canWithdraw: boolean;
  /** Último momento para el arrepentimiento */
  withdrawUntil: string | null;
};

export function subscriptionView(row: SubscriptionRow, now: Date = new Date()): SubscriptionView {
  const status: SubscriptionStatus = isSubscriptionStatus(row.status) ? row.status : 'trial';
  const t = now.getTime();
  const paidUntil = new Date(row.paid_until).getTime();
  const subscribed = row.mp_preapproval_status === 'authorized';

  const trialDaysLeft = status === 'trial' ? Math.max(0, Math.ceil((paidUntil - t) / DAY_MS)) : null;

  const withdrawUntilMs = row.contracted_at ? new Date(row.contracted_at).getTime() + WITHDRAWAL_DAYS * DAY_MS : null;
  const canWithdraw = withdrawUntilMs !== null && t <= withdrawUntilMs && status !== 'cancelled';

  return {
    status,
    trialDaysLeft,
    nextChargeAt: subscribed && status !== 'cancelled' && status !== 'expired' ? row.paid_until : null,
    visibleUntil: status === 'cancelled' ? row.paid_until : status === 'grace' ? row.grace_ends_at : null,
    hidden: status === 'expired' || (status === 'cancelled' && paidUntil <= t),
    // Se puede (re)activar si no hay una suscripción de MP autorizada
    canActivate: !subscribed,
    // Baja: mientras no esté dada de baja ni vencida
    canCancel: status === 'trial' || status === 'active' || status === 'grace',
    canWithdraw,
    withdrawUntil: canWithdraw && withdrawUntilMs !== null ? new Date(withdrawUntilMs).toISOString() : null,
  };
}

/**
 * Fecha del primer cobro de la preaprobación: el fin de lo ya cubierto (la
 * prueba o lo pagado). Si ya pasó (o falta menos de una hora), sin fecha: MP
 * cobra al autorizar.
 */
export function preapprovalStartDate(paidUntil: string, now: Date = new Date()): string | null {
  const ms = new Date(paidUntil).getTime();
  return ms - now.getTime() > 60 * 60 * 1000 ? new Date(ms).toISOString() : null;
}

/** $40.000 */
export function formatArs(n: number): string {
  return `$${Math.round(n).toLocaleString('es-AR')}`;
}

const shortDate = (iso: string) =>
  new Intl.DateTimeFormat('es-AR', { timeZone: 'America/Argentina/Mendoza', day: 'numeric', month: 'numeric' }).format(new Date(iso));

/** Columna "Pago" de /admin: etiqueta, color y detalle ("hasta dd/mm", "MP"). */
export function paymentColumn(row: {
  status: string; paid_until: string; grace_ends_at: string | null;
  billing_hidden: boolean; mp_subscribed: boolean | null; price_ars: number;
} | null): { status: SubscriptionStatus | null; label: string; className: string; detail: string | null } {
  if (!row) return { status: null, label: 'Sin suscripción', className: 'bg-surface-2 text-ink-muted ring-line', detail: null };
  const status: SubscriptionStatus = isSubscriptionStatus(row.status) ? row.status : 'trial';
  const st = SUBSCRIPTION_STATUS[status];
  const parts: string[] = [];
  if (status === 'grace' && row.grace_ends_at) parts.push(`se oculta el ${shortDate(row.grace_ends_at)}`);
  else if (status === 'expired' || row.billing_hidden) parts.push('oculto');
  else parts.push(`hasta el ${shortDate(row.paid_until)}`);
  if (row.mp_subscribed) parts.push('débito en MP');
  if (Number(row.price_ars) !== 40000) parts.push(formatArs(Number(row.price_ars)));
  return { status, label: st.label, className: st.className, detail: parts.join(' · ') };
}
