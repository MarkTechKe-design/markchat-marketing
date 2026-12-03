export type BillingCycle = 'monthly' | 'annual';
export type PublicPlanId = 'starter' | 'growth' | 'scale' | 'enterprise';

export interface PricingPlan {
  id: PublicPlanId;
  name: string;
  monthlyPriceKes: number | null;
  annualTotalKes: number | null;
  maxAgents: number | null;
  maxInboxes: number | null;
  description: string;
  fit: string;
  features: readonly string[];
  checkoutAvailable: boolean;
}
export interface PricingCatalog {
  currency: 'KES';
  annualDiscountPercent: 20;
  plans: readonly PricingPlan[];
  source: 'control-plane' | 'verified-fallback';
}
interface ApiPlan {
  id?: unknown; name?: unknown; priceKesCents?: unknown; priceKes?: unknown;
  annualPriceKesCents?: unknown; maxAgents?: unknown; maxInboxes?: unknown;
}
export const FALLBACK_PLANS: readonly PricingPlan[] = [
  { id: 'starter', name: 'Starter', monthlyPriceKes: 1500, annualTotalKes: 14400, maxAgents: 3, maxInboxes: 2, description: 'A practical shared workspace for small teams getting organized.', fit: 'Best for small teams getting started', features: ['Shared customer conversation workspace', '3 agent seats', '2 connected inboxes'], checkoutAvailable: true },
  { id: 'growth', name: 'Growth', monthlyPriceKes: 3500, annualTotalKes: 33600, maxAgents: 10, maxInboxes: 5, description: 'More room for growing teams managing customer conversations across channels.', fit: 'Best for growing customer support teams', features: ['Shared customer conversation workspace', '10 agent seats', '5 connected inboxes'], checkoutAvailable: true },
  { id: 'scale', name: 'Scale', monthlyPriceKes: 5000, annualTotalKes: 48000, maxAgents: 25, maxInboxes: null, description: 'A larger workspace for established teams with multiple queues and inboxes.', fit: 'Best for larger and multi-team operations', features: ['Shared customer conversation workspace', '25 agent seats', 'Unlimited connected inboxes'], checkoutAvailable: true },
  { id: 'enterprise', name: 'Enterprise', monthlyPriceKes: null, annualTotalKes: null, maxAgents: null, maxInboxes: null, description: 'Discuss custom deployment and commercial requirements with the MarkChat team.', fit: 'Best for organizations with custom requirements', features: ['Custom commercial agreement', 'Deployment and integration scope reviewed with sales'], checkoutAvailable: false },
] as const;

const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
function validPlan(value: unknown): value is ApiPlan {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const p = value as ApiPlan;
  return (p.id === 'starter' || p.id === 'growth' || p.id === 'scale') &&
    typeof p.name === 'string' && p.name.length > 0 &&
    isInt(p.priceKesCents) && p.priceKesCents > 0 &&
    isInt(p.priceKes) && isInt(p.annualPriceKesCents) &&
    isInt(p.maxAgents) && p.maxAgents > 0 &&
    (p.maxInboxes === null || (isInt(p.maxInboxes) && p.maxInboxes > 0));
}
export async function loadPricingCatalog(urlValue: string | undefined, production: boolean): Promise<PricingCatalog> {
  const fallback: PricingCatalog = { currency: 'KES', annualDiscountPercent: 20, plans: FALLBACK_PLANS, source: 'verified-fallback' };
  if (!urlValue) return fallback;
  try {
    const base = new URL(urlValue);
    const local = !production && base.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(base.hostname);
    if (base.protocol !== 'https:' && !local) return fallback;
    const response = await fetch(new URL('/api/v1/billing/plans', base), {
      headers: { Accept: 'application/json' }, redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(2500),
    });
    if (!response.ok) return fallback;
    const body: unknown = await response.json();
    if (!body || typeof body !== 'object' || Array.isArray(body)) return fallback;
    const envelope = body as Record<string, unknown>;
    if (envelope.success !== true || !Array.isArray(envelope.plans) || envelope.annualDiscountPercent !== 20) return fallback;
    if (!Array.isArray(envelope.billingCycles) || !envelope.billingCycles.includes('monthly') || !envelope.billingCycles.includes('annual')) return fallback;
    if (envelope.plans.length !== 3 || !envelope.plans.every(validPlan)) return fallback;
    const entries = envelope.plans as ApiPlan[];
    if (!['starter', 'growth', 'scale'].every((id) => entries.some((p) => p.id === id))) return fallback;
    const plans = FALLBACK_PLANS.map((seed) => {
      if (seed.id === 'enterprise') return seed;
      const p = entries.find((entry) => entry.id === seed.id)!;
      const monthly = (p.priceKesCents as number) / 100;
      const annualTotal = (p.annualPriceKesCents as number) / 100;
      if (p.priceKes !== monthly || annualTotal !== Math.round(monthly * 12 * 0.8 * 100) / 100) throw new Error('Inconsistent billing quote');
      return { ...seed, name: p.name as string, monthlyPriceKes: monthly, annualTotalKes: annualTotal, maxAgents: p.maxAgents as number, maxInboxes: p.maxInboxes as number | null };
    });
    return { currency: 'KES', annualDiscountPercent: 20, plans, source: 'control-plane' };
  } catch {
    return fallback;
  }
}
export function registrationHref(plan: PublicPlanId, cycle: BillingCycle): string {
  if (cycle === 'annual') return '/contact?topic=annual-billing&plan=' + plan;
  return '/register?plan=' + plan + '&interval=monthly';
}
