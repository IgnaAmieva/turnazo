'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { z } from 'zod';
import { checkAuthAbuse } from '@/lib/abuse';
import { createAdminClient } from '@/lib/supabase/admin';
import { LEGAL } from '@/lib/legal-config';
import { formatArgentinePhone } from '@/lib/phone';
import { isPlayerUser } from '@/lib/player-account';

const LoginSchema = z.object({
  email:    z.string().email('Email inválido'),
  password: z.string().min(6, 'Mínimo 6 caracteres'),
});

const RegisterSchema = z.object({
  email:    z.string().email('Email inválido'),
  password: z.string().min(8, 'Mínimo 8 caracteres'),
  confirm:  z.string(),
  // Casilla obligatoria: términos para dueños y política de privacidad
  terms:    z.literal('on', { message: 'Para crear la cuenta tenés que aceptar los términos y la política de privacidad.' }),
}).refine((d) => d.password === d.confirm, {
  message: 'Las contraseñas no coinciden',
  path: ['confirm'],
});

export type AuthActionState = {
  error?: string;
  fieldErrors?: Record<string, string[]>;
  message?: string;
};

export async function loginAction(
  _prevState: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  const parsed = LoginSchema.safeParse({
    email:    formData.get('email'),
    password: formData.get('password'),
  });
  if (!parsed.success) {
    return { fieldErrors: parsed.error.flatten().fieldErrors };
  }

  // Captcha (verificado acá, en el servidor) y límite por IP (S2)
  const abuse = await checkAuthAbuse(formData, 'login');
  if (abuse) return { error: abuse };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);

  if (error) return { error: 'Email o contraseña incorrectos.' };

  // El jugador va a sus turnos; el superadmin, a su panel (la base decide el rol)
  const { data: { user } } = await supabase.auth.getUser();
  if (isPlayerUser(user)) redirect('/mis-turnos');
  const { data: admin } = await supabase.rpc('is_superadmin');
  revalidatePath('/panel', 'layout');
  redirect(admin === true ? '/admin' : '/panel');
}

export async function registerAction(
  _prevState: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  const parsed = RegisterSchema.safeParse({
    email:    formData.get('email'),
    password: formData.get('password'),
    confirm:  formData.get('confirm'),
    terms:    formData.get('terms') ?? undefined,
  });
  if (!parsed.success) {
    return { fieldErrors: parsed.error.flatten().fieldErrors };
  }

  const abuse = await checkAuthAbuse(formData, 'signup');
  if (abuse) return { error: abuse };

  const supabase = await createClient();
  // Aceptación de los términos: fecha y versión, junto con el alta de la cuenta.
  const acceptance = { terms_accepted_at: new Date().toISOString(), terms_version: LEGAL.version };
  const { data, error } = await supabase.auth.signUp({
    email:    parsed.data.email,
    password: parsed.data.password,
    options:  { data: acceptance },
    // TODO (Fase 8): agregar emailRedirectTo cuando se active confirmación
  });

  if (error) {
    // Mismo mensaje exista o no la cuenta: no revela qué emails están registrados.
    console.error('[auth] signUp failed:', error.code ?? '', error.status ?? '');
    return { error: 'No se pudo completar el registro. Si ya tenés cuenta, ingresá con tu email.' };
  }

  // Copia en app_metadata (solo la escribe el servidor; el usuario no puede cambiarla).
  // Sin identities = el mail ya existía (Supabase no lo revela): no hay nada que guardar.
  if (data.user && (data.user.identities?.length ?? 0) > 0) {
    const { error: metaErr } = await createAdminClient().auth.admin.updateUserById(data.user.id, {
      app_metadata: acceptance,
    });
    if (metaErr) console.error('[auth] terms app_metadata failed:', metaErr.status ?? '', metaErr.code ?? '');
  }

  if (!data.session) {
    return { message: 'Revisá tu email para confirmar la cuenta.' };
  }

  revalidatePath('/panel', 'layout');
  redirect('/panel');
}

// ---------------------------------------------------------------------------
// Cuenta de jugador (036): nombre y teléfono en user_metadata; el rol 'player'
// lo pone el trigger handle_new_user por el tipo 'jugador'.
// ---------------------------------------------------------------------------

const PlayerDataSchema = z.object({
  nombre:   z.string().trim().min(2, 'Escribí tu nombre').max(80, 'Máximo 80 caracteres'),
  telefono: z.string().trim().min(8, 'Revisá el número').max(20, 'Revisá el número').regex(/^[0-9+\s\-(). ]+$/, 'Revisá el número'),
});

const PlayerRegisterSchema = PlayerDataSchema.extend({
  email:    z.string().email('Email inválido'),
  password: z.string().min(8, 'Mínimo 8 caracteres'),
  confirm:  z.string(),
  terms:    z.literal('on', { message: 'Para crear la cuenta tenés que aceptar los términos y la política de privacidad.' }),
}).refine((d) => d.password === d.confirm, { message: 'Las contraseñas no coinciden', path: ['confirm'] });

export async function registerPlayerAction(
  _prevState: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  const parsed = PlayerRegisterSchema.safeParse({
    nombre:   formData.get('nombre'),
    telefono: formData.get('telefono'),
    email:    formData.get('email'),
    password: formData.get('password'),
    confirm:  formData.get('confirm'),
    terms:    formData.get('terms') ?? undefined,
  });
  if (!parsed.success) return { fieldErrors: parsed.error.flatten().fieldErrors };

  const abuse = await checkAuthAbuse(formData, 'signup');
  if (abuse) return { error: abuse };

  const supabase = await createClient();
  const acceptance = { terms_accepted_at: new Date().toISOString(), terms_version: LEGAL.version };
  const { data, error } = await supabase.auth.signUp({
    email:    parsed.data.email,
    password: parsed.data.password,
    // tipo 'jugador' → rol 'player' (trigger de la 036). Nunca puede dar de alta complejos.
    options:  { data: { ...acceptance, tipo: 'jugador', nombre: parsed.data.nombre, telefono: formatArgentinePhone(parsed.data.telefono) } },
  });

  if (error) {
    console.error('[auth] signUp jugador failed:', error.code ?? '', error.status ?? '');
    return { error: 'No se pudo completar el registro. Si ya tenés cuenta, ingresá con tu email.' };
  }
  if (data.user && (data.user.identities?.length ?? 0) > 0) {
    const { error: metaErr } = await createAdminClient().auth.admin.updateUserById(data.user.id, { app_metadata: acceptance });
    if (metaErr) console.error('[auth] terms app_metadata failed:', metaErr.status ?? '', metaErr.code ?? '');
  }
  if (!data.session) return { message: 'Revisá tu email para confirmar la cuenta.' };
  redirect('/mis-turnos');
}

export type PlayerDataState = AuthActionState & { saved?: boolean };

/** "Tus datos" en Mis turnos: nombre y teléfono para no cargarlos en cada reserva. */
export async function updatePlayerDataAction(
  _prevState: PlayerDataState,
  formData: FormData,
): Promise<PlayerDataState> {
  const parsed = PlayerDataSchema.safeParse({ nombre: formData.get('nombre'), telefono: formData.get('telefono') });
  if (!parsed.success) return { fieldErrors: parsed.error.flatten().fieldErrors };
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || !(isPlayerUser(user))) return { error: 'Entrá con tu cuenta de jugador.' };
  const { error } = await supabase.auth.updateUser({
    data: { nombre: parsed.data.nombre, telefono: formatArgentinePhone(parsed.data.telefono) },
  });
  if (error) return { error: 'No se pudo guardar. Intentá de nuevo.' };
  revalidatePath('/mis-turnos');
  return { saved: true };
}

export async function logoutAction(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect('/login');
}
