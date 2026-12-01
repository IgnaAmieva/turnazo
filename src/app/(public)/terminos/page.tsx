import type { Metadata } from 'next';
import Link from 'next/link';
import { LegalHolder, LegalMail, LegalPage, LegalSection } from '@/components/legal';

export const metadata: Metadata = {
  title: 'Términos y condiciones',
  description: 'Términos y condiciones de Depoturnos para jugadores y para dueños de complejos.',
};

/** Términos y condiciones: jugadores y dueños de complejos (textos revisados, TEXTOS-LEGALES.md). */
export default function TerminosPage() {
  return (
    <LegalPage
      title="Términos y condiciones"
      intro={<p>Depoturnos es un servicio de <LegalHolder />.</p>}
      toc={[
        { href: '#jugadores', label: 'Para jugadores' },
        { href: '#duenos', label: 'Para dueños de complejos' },
        { href: '/privacidad', label: 'Política de privacidad' },
      ]}
    >
      <LegalSection
        id="jugadores"
        title="Para jugadores"
        lead="Al reservar un turno en Depoturnos aceptás estas condiciones."
        items={[
          { title: 'Qué es Depoturnos', body: 'Es una plataforma que muestra los turnos libres de canchas de complejos deportivos y permite reservarlos. El turno lo presta el complejo: Depoturnos no es dueño de las canchas ni responde por su estado, sus instalaciones ni lo que pase durante el partido.' },
          { title: 'Reserva', body: 'Para reservar ingresás tu nombre y un celular válido. El turno queda confirmado cuando la app lo muestra como "Confirmado". Si el complejo pide seña, el turno queda apartado 10 minutos mientras pagás; si no pagás en ese plazo, se libera.' },
          { title: 'Pagos y señas', body: 'Los pagos se hacen con Mercado Pago y van directo a la cuenta del complejo. Depoturnos no recibe ni guarda tu dinero ni los datos de tu tarjeta. El precio, la seña y si se puede pagar en el lugar los define cada complejo.' },
          { title: 'Cancelaciones y devoluciones', body: 'Cada complejo fija hasta cuántas horas antes se puede cancelar y si devuelve la seña. Esas condiciones se muestran antes de confirmar. Podés cancelar desde el link de "Mi turno"; si corresponde devolución, se hace por Mercado Pago al mismo medio de pago.' },
          { title: 'Uso correcto', body: 'No se permite reservar con datos falsos, reservar turnos que no vas a usar ni usar programas automáticos. Para evitar abusos hay un límite de reservas por teléfono y un control anti-robots. El complejo puede bloquear un número que no se presenta a sus turnos.' },
          { title: 'Mi turno', body: 'El link de "Mi turno" permite ver y cancelar la reserva: no lo compartas con quien no quieras que pueda cancelarla.' },
          { title: 'Cambios y contacto', body: <>Podemos actualizar estas condiciones; la versión vigente está siempre publicada en la app. Consultas: <LegalMail />.</> },
          { title: 'Ley y jurisdicción', body: 'Se rigen por las leyes de la República Argentina, incluida la Ley 24.240 de Defensa del Consumidor.' },
        ]}
      />

      <LegalSection
        id="duenos"
        title="Para dueños de complejos"
        lead="Al registrar un complejo en Depoturnos aceptás estas condiciones."
        items={[
          { title: 'Alta y aprobación', body: 'Cargás los datos del complejo, sus canchas, horarios y precios. El complejo aparece en la app recién cuando Depoturnos lo aprueba. Podemos rechazar o suspender un complejo con datos falsos, incompletos o que no cumpla estas condiciones, indicando el motivo.' },
          { title: 'Suscripción', body: 'El servicio cuesta $40.000 por mes por complejo, con todas sus canchas y deportes incluidos. Los 2 primeros meses son gratis. El precio puede actualizarse avisando con al menos 30 días de anticipación.' },
          { title: 'Pago y falta de pago', body: 'La suscripción se paga por mes adelantado. Si un pago no se acredita, hay 7 días de gracia; pasado ese plazo el complejo deja de mostrarse en la app hasta regularizar. Las reservas ya hechas no se borran.' },
          { title: 'Cobro de turnos', body: 'Depoturnos no cobra comisión sobre los turnos. Si conectás tu cuenta de Mercado Pago, los pagos de los jugadores van directo a esa cuenta, con las comisiones propias de Mercado Pago. Vos definís precios, seña, cancelación y devoluciones, y sos responsable de cumplirlas.' },
          { title: 'Tus responsabilidades', body: 'Mantener actualizados horarios, precios y disponibilidad; prestar el turno reservado; cumplir las normas que correspondan a tu actividad, y facturar a los jugadores cuando corresponda. Los datos de jugadores que ves en el panel solo pueden usarse para gestionar sus reservas.' },
          { title: 'Contenido', body: 'Sos responsable del nombre, logo, fotos y textos que cargás, y nos autorizás a mostrarlos en la app y en las imágenes que generás para compartir.' },
          { title: 'Baja', body: <>Podés dar de baja la suscripción cuando quieras desde el panel o escribiendo a <LegalMail />; deja de cobrarse a partir del mes siguiente. Si contrataste en línea, tenés 10 días corridos para arrepentirte sin costo.</> },
          { title: 'Responsabilidad', body: 'Hacemos lo razonable para que la app funcione siempre, pero puede haber interrupciones. Depoturnos no responde por pérdidas derivadas de cortes ajenos (Internet, Mercado Pago, proveedores) ni por conflictos entre el complejo y sus jugadores.' },
          { title: 'Ley y jurisdicción', body: 'Se rigen por las leyes de la República Argentina. Ante un conflicto son competentes los tribunales ordinarios de la Provincia de Mendoza.' },
        ]}
      />

      <p className="text-sm text-ink-muted">
        Cómo usamos tus datos: <Link href="/privacidad" className="font-semibold text-ink underline underline-offset-2">Política de privacidad</Link>.
      </p>
    </LegalPage>
  );
}
