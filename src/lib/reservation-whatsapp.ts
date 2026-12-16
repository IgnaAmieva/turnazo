import { parsePhoneNumberFromString } from 'libphonenumber-js';
import { DEFAULT_WA_TEMPLATE, parseTemplate, type WaVar } from './wa-template';

export function venueWhatsAppPhone(raw: string) {
  if (!/^\+?[0-9(). -]+$/.test(raw.trim())) return null;
  const n = raw.trim().replace(/^00/, '+');
  const parsed = parsePhoneNumberFromString(n, 'AR');
  if (!parsed?.isValid()) return null;
  if (parsed.country === 'AR') {
    const local = parsed.nationalNumber;
    return local.length === 10 ? '549' + local : /^9\d{10}$/.test(local) ? '54' + local : null;
  }
  return n.startsWith('+') ? parsed.number.slice(1) : null;
}

export function reservationWhatsApp(raw: string, template: string | null, vars: Record<WaVar, string>, details: string) {
  const phone = venueWhatsAppPhone(raw);
  if (!phone) return null;
  const message = parseTemplate(template?.trim() || DEFAULT_WA_TEMPLATE)
    .map(part => part.type === 'var' ? vars[part.key] : part.text).join('');
  return 'https://wa.me/' + phone + '?text=' + encodeURIComponent(message + '\n' + details);
}
