/** Shared Kenyan mobile normalization for billing and registration checkout. */
export function normalizeKenyanPhone(value: string): string | null {
  if (/[^+\d ()-]/.test(value)) return null;
  const phone = value.replace(/[ ()-]/g, '');
  if (/^0[17]\d{8}$/.test(phone)) return '+254' + phone.slice(1);
  if (/^\+?254[17]\d{8}$/.test(phone)) return '+' + phone.replace(/^\+/, '');
  return null;
}
