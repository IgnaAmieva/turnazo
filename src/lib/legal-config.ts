/**
 * Datos del titular de Depoturnos para los textos legales (/terminos y /privacidad).
 *
 * ÚNICO lugar donde se completan: las dos páginas, el pie de página y los
 * mails de contacto salen de acá. Mientras un valor siga entre corchetes, la
 * página lo muestra tal cual (no se publica así: no se mergea hasta completarlo).
 */
export const LEGAL = {
  /** Nombre y apellido o razón social del titular */
  titular: 'Juan Ignacio Amieva',
  cuit: '20-46326713-9',
  /** Calle y número (la localidad va aparte) */
  domicilio: 'Alem 548',
  localidad: 'Tunuyán, Mendoza',
  /** Mail de contacto para consultas, bajas y pedidos sobre datos personales */
  mail: 'ignaamieva999@gmail.com',
  /** Última actualización de los textos (AAAA-MM-DD) */
  actualizado: '2026-11-30',
  /** Versión de los términos que acepta un dueño al registrarse (se guarda con la fecha) */
  version: '2026-11-30',
} as const;

/** true si todavía falta completar algún dato (queda algo entre corchetes). */
export function legalPending(): boolean {
  return [LEGAL.titular, LEGAL.cuit, LEGAL.domicilio, LEGAL.mail].some((v) => /^\[.*\]$/.test(v));
}

/** "30 de noviembre de 2026" */
export function legalUpdatedLabel(): string {
  const [y, m, d] = LEGAL.actualizado.split('-').map(Number);
  return new Intl.DateTimeFormat('es-AR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
    .format(new Date(Date.UTC(y, m - 1, d)));
}
