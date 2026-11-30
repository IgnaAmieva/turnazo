import type { Metadata } from 'next';
import Link from 'next/link';
import { LegalHolder, LegalMail, LegalPage } from '@/components/legal';

export const metadata: Metadata = {
  title: 'Política de privacidad',
  description: 'Qué datos usa Depoturnos, para qué y cómo ejercer tus derechos.',
};

const DATA = [
  { who: 'Jugadores', what: 'Nombre, celular, mail (opcional), turnos reservados', why: 'Hacer y confirmar la reserva, que el complejo pueda contactarte, evitar abusos' },
  { who: 'Dueños', what: 'Nombre, mail, teléfono, datos del complejo, logo y fotos', why: 'Crear la cuenta, mostrar el complejo, cobrar la suscripción' },
  { who: 'Todos', what: 'Dirección IP y datos técnicos del navegador', why: 'Seguridad: control anti-robots y límite de intentos' },
];

/** Política de privacidad (Ley 25.326). Textos revisados: TEXTOS-LEGALES.md. */
export default function PrivacidadPage() {
  return (
    <LegalPage
      title="Política de privacidad"
      intro={
        <>
          <p>Depoturnos usa tus datos solo para gestionar reservas y nunca los vende.</p>
          <p className="mt-2">Responsable: <LegalHolder />. Contacto: <LegalMail />.</p>
        </>
      }
    >
      <section aria-labelledby="datos-titulo" className="rounded-2xl border border-line bg-surface p-4 shadow-sm sm:p-6">
        <h2 id="datos-titulo" className="text-xl font-extrabold">Qué datos usamos y para qué</h2>
        <ul className="mt-4 grid gap-3" data-testid="privacidad-datos">
          {DATA.map((d) => (
            <li key={d.who} className="rounded-xl border border-line bg-bg p-3 text-sm">
              <p className="font-extrabold">{d.who}</p>
              <dl className="mt-1 grid gap-1 sm:grid-cols-[7rem_1fr]">
                <dt className="text-ink-muted">Qué datos</dt><dd>{d.what}</dd>
                <dt className="text-ink-muted">Para qué</dt><dd>{d.why}</dd>
              </dl>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="detalle-titulo" className="rounded-2xl border border-line bg-surface p-4 shadow-sm sm:p-6">
        <h2 id="detalle-titulo" className="text-xl font-extrabold">Cómo los cuidamos</h2>
        <ul className="mt-3 space-y-3 text-sm leading-relaxed">
          <li><strong className="font-extrabold">Pagos:</strong> los procesa Mercado Pago. Depoturnos no ve ni guarda datos de tarjetas.</li>
          <li><strong className="font-extrabold">Ubicación:</strong> solo se usa si la permitís, para ordenar los complejos por cercanía, y no se guarda.</li>
          <li><strong className="font-extrabold">En tu celular:</strong> la app puede recordar tu nombre, celular, localidad y deporte para la próxima reserva. Se borra con &quot;No soy yo&quot;.</li>
          <li><strong className="font-extrabold">Con quién se comparten:</strong> con el complejo donde reservás, y con los proveedores que hacen funcionar la app: Supabase (base de datos), Vercel (servidores), Cloudflare (anti-robots) y Mercado Pago (pagos). Algunos guardan datos fuera de Argentina, con medidas de seguridad adecuadas.</li>
          <li><strong className="font-extrabold">Cuánto tiempo:</strong> mientras tengas reservas o cuenta activa, y lo que exijan las leyes. Los datos técnicos de seguridad se borran a los pocos días.</li>
          <li><strong className="font-extrabold">Tus derechos (Ley 25.326):</strong> podés pedir acceso a tus datos (gratis, cada 6 meses), corregirlos o borrarlos escribiendo a <LegalMail />. Respondemos en 10 días corridos para acceso y 5 días hábiles para corrección o borrado. La Agencia de Acceso a la Información Pública es el órgano de control y recibe denuncias por incumplimiento.</li>
          <li><strong className="font-extrabold">Cambios:</strong> si cambia esta política, publicamos la versión nueva con su fecha.</li>
        </ul>
      </section>

      <p className="text-sm text-ink-muted">
        Condiciones de uso: <Link href="/terminos" className="font-semibold text-ink underline underline-offset-2">Términos y condiciones</Link>.
      </p>
    </LegalPage>
  );
}
