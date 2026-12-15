export type LeadDraft = {
  name: string; email: string; phone: string; businessName: string; interest: string;
  transcriptSummary: string; sourcePage: string; startedAt: number; consent: boolean; website: string;
};
type Pending = { id: string; expires: number; data: LeadDraft };
export const LEAD_RETRY_KEY = 'markchat.pending-lead.v1';
const TTL = 30 * 60 * 1000;
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const fields = ['name','email','phone','businessName','interest','transcriptSummary','sourcePage','website'] as const;
const limits = [100,254,24,100,100,1600,180,100];
function valid(data: unknown, now: number): data is LeadDraft {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return false;
  const v = data as LeadDraft;
  return Object.keys(v).length === 10 &&
    fields.every((k,i) => typeof v[k] === 'string' && v[k].length <= limits[i]) &&
    v.name.trim().length >= 2 && v.email.length > 0 && v.phone.length > 0 && v.interest.length > 0 &&
    v.consent === true && v.website === '' && Number.isSafeInteger(v.startedAt) &&
    v.startedAt <= now - 1200 && v.startedAt >= now - 86_400_000 &&
    /^\/(?!\/)[A-Za-z0-9/_-]*$/.test(v.sourcePage);
}
// Pending data is limited to this tab, not localStorage. No automatic submission.
export function createLeadRetry(storage: () => Storage, now = () => Date.now(), uuid = () => crypto.randomUUID()) {
  function read(): Pending | null {
    const s = storage();
    const raw = s.getItem(LEAD_RETRY_KEY);
    if (raw === null) return null;
    let item: Pending | null = null;
    if (raw.length <= 9000) {
      try { item = JSON.parse(raw) as Pending; } catch { /* fail closed */ }
    }
    const t = now();
    if (!item || !UUID.test(item.id) || !Number.isSafeInteger(item.expires) ||
        item.expires <= t || item.expires > t + TTL || !valid(item.data, t)) {
      s.removeItem(LEAD_RETRY_KEY);
      return null;
    }
    return item;
  }
  function prepare(data: LeadDraft): Pending {
    if (!valid(data,now())) throw Error('INVALID_LEAD');
    const existing = read();
    if (existing) {
      if (!(['name','email','phone','businessName','interest','website'] as const).every(k => existing.data[k] === data[k]))
        throw Error('PENDING_REQUEST_CHANGED');
      return existing;
    }
    const item = {id:uuid(),expires:Math.min(now()+TTL,data.startedAt+86_400_000),data};
    if (!UUID.test(item.id)) throw Error('INVALID_IDENTITY');
    const encoded=JSON.stringify(item);
    if (encoded.length > 9000) throw Error('INVALID_LEAD');
    const s=storage();
    s.setItem(LEAD_RETRY_KEY,encoded);
    if (s.getItem(LEAD_RETRY_KEY)!==encoded) throw Error('RETRY_STORAGE_UNAVAILABLE');
    return item;
  }
  function clear(expectedId?: string) {
    const existing = read();
    if (expectedId && existing && existing.id !== expectedId) throw Error('PENDING_REQUEST_CHANGED');
    storage().removeItem(LEAD_RETRY_KEY);
  }
  return {read,prepare,clear};
}
