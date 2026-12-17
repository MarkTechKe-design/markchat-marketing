import test from 'node:test';
import assert from 'node:assert/strict';
import { validatePromotionPreview, validateBillingCheckout } from '../src/lib/billing-state.ts';
import { beginBillingCheckoutIntent } from '../src/lib/billing-checkout-intent.ts';

const quote = { id: 'starter', billingCycle: 'monthly', commercialRevisionId: '12', amountKesCents: 150000 };
const preview = {
  planId: quote.id, commercialRevisionId: '12', billingCycle: 'monthly', tenantId: 'tenant-1',
  grossMinor: 150000, discountMinor: 15000, amountMinor: 135000, code: 'WELCOME-10',
};
const verify = value => validatePromotionPreview(value, quote, 'tenant-1', 'WELCOME-10');
const payload = {
  planId: 'starter', billingCycle: 'monthly', paymentMethod: 'card',
  commercialRevisionId: '12', promotionCode: preview.code, promotionAmountMinor: preview.amountMinor,
};

test('monthly promotion binds tenant, code, plan, revision, gross and exact discount', () => {
  assert.deepEqual(verify(preview), preview);
  for (const change of [
    {tenantId:'tenant-2'}, {planId:'growth'}, {commercialRevisionId:'13'}, {code:'OTHER'},
    {billingCycle:'annual'}, {grossMinor:150001, amountMinor:135001}, {discountMinor:0},
    {amountMinor:0, discountMinor:150000}, {amountMinor:135000.5, discountMinor:14999.5},
    {amountMinor:135001}, {discountMinor:'15000'},
  ]) assert.throws(() => verify({...preview,...change}));
});

test('checkout response must match the reviewed discounted total and revision', () => {
  const reviewed = {...quote, amountKesCents:verify(preview).amountMinor};
  const response = {reference:'test_123456', currency:'KES', status:'pending', retryAllowed:false,
    authorizationUrl:null, requiresReconciliation:true, commercialRevisionId:'12', amountKesCents:135000};
  assert.equal(validateBillingCheckout(response,reviewed).amountKesCents,135000);
  for(const change of [{amountKesCents:150000},{commercialRevisionId:'13'},{historicalCreditMinor:1}])
    assert.throws(()=>validateBillingCheckout({...response,...change},reviewed,true));
});

test('ambiguous checkout permits exact retry only and stores no plaintext code', async () => {
  let raw;
  const store = {getItem:()=>raw, setItem:(_,value)=>{raw=value;}};
  const begin = change => beginBillingCheckoutIntent('tenant-1',{...payload,...change},store);
  const first = await begin({});
  assert.equal((await begin({})).key, first.key);
  assert.ok(!raw.includes(preview.code));
  for(const change of [{promotionCode:'OTHER'}, {promotionAmountMinor:135001},
    {promotionCode:undefined,promotionAmountMinor:undefined}, {commercialRevisionId:'13'}])
    await assert.rejects(begin(change), /earlier checkout/);
});

test('malformed, annual and stacked promotion intents never reach storage', async () => {
  for(const change of [{promotionAmountMinor:undefined}, {promotionAmountMinor:'135000'},
      {promotionCode:undefined}, {billingCycle:'annual'}, {upgradeQuote:'invalid'}, {commercialRevisionId:''}])
    await assert.rejects(beginBillingCheckoutIntent('tenant-1',{...payload,...change},{}), /monthly promotion/);
});
