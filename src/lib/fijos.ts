/** Turnos fijos (037): día de la semana como court_hours (0 = domingo … 6 = sábado). */
export const WEEKDAYS = ["Domingos", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábados"] as const;

/** "YYYY-MM-DD" → "mar 9/12" */
export function fmtDay(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return `${["dom", "lun", "mar", "mié", "jue", "vie", "sáb"][wd]} ${d}/${m}`;
}

/** Día de la semana (0 = domingo) de una fecha "YYYY-MM-DD". */
export function weekdayOf(date: string): number {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}
