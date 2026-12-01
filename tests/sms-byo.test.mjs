import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import {
  adminFetchFeaturesSettings,
  adminFetchLegalPolicies,
  fetchFaqs,
  fetchFeatures,
  fetchFeaturesSettings,
  fetchIntegrationBySlug,
  fetchIntegrations,
  fetchLegalPolicies,
  fetchLegalPolicyBySlug,
  fetchPricingMatrix,
} from '../src/lib/cms-api.ts';
import { productGuide } from '../src/lib/server/marketing-truth.ts';

const legacyOffer =
  /SMS Studio|(?:prepaid|free) (?:bulk )?SMS|SMS (?:credit|bundle|wallet)|top[ -]?up|direct telco SS7/i;

test('the Core pricing matrix contains workspace features without legacy SMS products', async () => {
  const matrix = await fetchPricingMatrix();
  assert.doesNotMatch(JSON.stringify(matrix), legacyOffer);
  assert.ok(matrix.tiers.some((tier) => tier.features.some((item) => /BYO SMS/.test(item))));
});

test('published CMS records cannot revive old SMS products or the Android bridge', async (t) => {
  const provider = {
    id: 'sms',
    slug: 'africas-talking-bulk-sms',
    name: 'Africa’s Talking Bulk SMS',
    category: 'SMS Gateway',
    iconKey: 'africas-talking',
    shortDescription: 'Buy prepaid SMS bundles.',
    overview: '',
    howItWorksSteps: [],
    businessBenefits: [],
    isPopular: true,
    isFeatured: true,
    status: 'published',
    sortOrder: 1,
  };
  const bridge = { ...provider, slug: 'pochi-la-biashara-sync' };
  const daraja = {
    ...provider,
    id: 'daraja',
    slug: 'safaricom-mpesa-daraja',
    name: 'Daraja CMS editor title',
    iconKey: 'mpesa',
    category: 'Payments',
    shortDescription: 'Merchant payment verification',
    businessBenefits: [
      'Custom merchant description',
      'Supports Paybill, Buy Goods Till & Pochi la Biashara with zero hardware POS machines required',
      'Pochi la Biashara payments can be checked directly in the merchant account.',
    ],
  };
  const whatsapp = {
    ...provider,
    slug: 'whatsapp-cloud-api',
    name: 'WhatsApp',
    iconKey: 'whatsapp',
    category: 'Messaging',
    shortDescription: 'Connect your own WhatsApp Business account.',
  };
  const obsolete = {
    id: 'old-offer',
    question: 'What do I get with my plan?',
    answer: 'Starter includes 50 free SMS credits.',
    category: 'pricing',
    status: 'published',
    order: 1,
  };
  const valid = {
    ...obsolete,
    id: 'byo',
    answer: 'Connect an SMS provider account you already own and pay your provider directly.',
  };
  const providerUnavailable = {
    ...obsolete,
    id: 'unsupported-provider',
    question: 'Can I use Africa’s Talking in V1?',
    answer: 'Africa’s Talking is unavailable as a native provider in V1.',
  };
  const neutralProviderMention = {
    ...obsolete,
    id: 'historical-provider-context',
    question: 'Which provider did our team use historically?',
    answer: 'Africa’s Talking appears in archived merchant records.',
  };
  const unsupportedProviderPromise = {
    ...obsolete,
    id: 'unsupported-provider-promise',
    question: 'Can I connect SMS?',
    answer: 'Connect your Africa’s Talking API credentials in Core.',
  };
  const supportedFeature = {
    id: 'provider-feature',
    slug: 'own-provider',
    title: 'Bring your own SMS provider',
    category: 'Channels',
    summary: 'Connect a provider account you own.',
    description: 'You pay the provider directly for messages.',
    mediaType: 'none',
    mediaPosition: 'left',
    highlights: ['Use your approved sender'],
    displayOrder: 1,
    status: 'published',
    createdAt: '2026-11-30T00:00:00.000Z',
    updatedAt: '2026-11-30T00:00:00.000Z',
  };
  const obsoleteFeature = {
    ...supportedFeature,
    id: 'old-managed-sms',
    slug: 'old-managed-sms',
    description: 'Buy MarkChat SMS bundles with M-Pesa.',
  };
  const obsoleteBadge = { ...supportedFeature, slug: 'prepaid-badge', badge: 'Buy SMS bundles' };
  const obsoleteTechnicalTitle = {
    ...supportedFeature,
    slug: 'prepaid-technical',
    technicalDetails: { title: 'Fund your SMS wallet', points: [] },
  };
  t.mock.method(globalThis, 'fetch', async (input) => {
    const pathname = new URL(input).pathname;
    if (pathname.endsWith('/integrations'))
      return Response.json([provider, bridge, whatsapp, daraja]);
    if (pathname.endsWith('/' + provider.slug)) return Response.json(provider);
    if (pathname.endsWith('/' + daraja.slug)) return Response.json(daraja);
    if (pathname.endsWith('/' + bridge.slug)) return Response.json(bridge);
    if (pathname.endsWith('/faqs'))
      return Response.json([
        obsolete,
        valid,
        providerUnavailable,
        neutralProviderMention,
        unsupportedProviderPromise,
      ]);
    if (pathname.endsWith('/features'))
      return Response.json([
        obsoleteFeature,
        obsoleteBadge,
        obsoleteTechnicalTitle,
        supportedFeature,
      ]);
    throw new Error('Unexpected CMS request: ' + pathname);
  });

  const integrations = await fetchIntegrations();
  assert.deepEqual(integrations.map((item) => item.slug).sort(), [
    provider.slug,
    daraja.slug,
    whatsapp.slug,
  ]);
  assert.deepEqual(
    integrations.find((item) => item.slug === whatsapp.slug),
    whatsapp
  );
  const sms = await fetchIntegrationBySlug(provider.slug);
  assert.match(sms.overview, /Core/);
  assert.match(JSON.stringify(sms), /provider|Africa’s Talking/i);
  assert.doesNotMatch(JSON.stringify(sms), legacyOffer);
  assert.equal(await fetchIntegrationBySlug(bridge.slug), null);
  const correctedDaraja = await fetchIntegrationBySlug(daraja.slug);
  assert.deepEqual(
    integrations.find((item) => item.slug === daraja.slug),
    correctedDaraja
  );
  assert.deepEqual(correctedDaraja, {
    ...daraja,
    businessBenefits: [
      daraja.businessBenefits[0],
      'Works with eligible Safaricom Daraja Paybill or Buy Goods Till accounts',
      daraja.businessBenefits[2],
    ],
  });
  assert.deepEqual(await fetchFaqs(), [valid, providerUnavailable, neutralProviderMention]);
  assert.deepEqual(await fetchFeatures(), [supportedFeature]);
});

test('legacy CMS feature actions use the BYO guide and preserve other editorial actions', async (t) => {
  const fixture = {
    hero: {
      heading: 'CMS feature heading',
      primaryCtaLabel: 'Buy SMS bundles',
      primaryCtaHref: '/contact',
      secondaryCtaLabel: 'Read docs',
      secondaryCtaHref: '/docs',
    },
    closingCta: {
      heading: 'CMS closing heading',
      primaryCtaLabel: 'Get started',
      primaryCtaHref: '/sms-studio',
      secondaryCtaLabel: 'Talk to us',
      secondaryCtaHref: '/contact',
    },
    faqs: [],
  };
  t.mock.method(globalThis, 'fetch', async () => Response.json(fixture));
  const settings = await fetchFeaturesSettings();
  const editing = await adminFetchFeaturesSettings();
  assert.equal(editing.hero.primaryCtaLabel, fixture.hero.primaryCtaLabel);
  assert.equal(editing.closingCta.primaryCtaHref, fixture.closingCta.primaryCtaHref);
  for (const section of ['hero', 'closingCta']) {
    assert.equal(settings[section].heading, fixture[section].heading);
    assert.equal(settings[section].primaryCtaHref, '/docs/sms-gateway');
    assert.match(settings[section].primaryCtaLabel, /set up sms in core/i);
    assert.equal(settings[section].secondaryCtaLabel, fixture[section].secondaryCtaLabel);
    assert.equal(settings[section].secondaryCtaHref, fixture[section].secondaryCtaHref);
  }
});

test('public legal reads update superseded SMS clauses and preserve saved edits and metadata', async (t) => {
  const base = {
    id: 'published-policy',
    title: 'Edited legal policy',
    description: 'Reviewed customer copy',
    category: 'Compliance',
    version: '3.5',
    status: 'published',
    publishedDate: '2026-11-18T00:00:00Z',
    lastUpdated: '2026-11-26T00:00:00Z',
    indexable: true,
    auditTrail: [],
  };
  const oldClause =
    '<li><strong>Africa&amp;rsquo;s Talking Ltd:</strong> Carrier-grade SMS gateway connectivity across Safaricom, Airtel Kenya, and Telkom Kenya.</li>';
  const savedDpa = {
    ...base,
    slug: 'data-processing-agreement',
    content: '<p>Edited retention clause.</p>' + oldClause + '<p>Edited processor clause.</p>',
  };
  const publishedEditedPolicy = {
    ...base,
    slug: 'privacy-policy',
    content:
      '<p>Account holders pay their own SMS provider. Africa’s Talking is unavailable in V1.</p>',
  };
  const draft = { ...savedDpa, slug: 'draft-policy', status: 'draft' };
  t.mock.method(globalThis, 'fetch', async (input) => {
    const { pathname } = new URL(input);
    return Response.json(
      pathname.endsWith('/legal')
        ? [savedDpa, publishedEditedPolicy, draft]
        : pathname.endsWith('/' + draft.slug)
          ? draft
          : pathname.endsWith('/' + publishedEditedPolicy.slug)
            ? publishedEditedPolicy
            : savedDpa
    );
  });
  const corrected = {
    ...savedDpa,
    content:
      '<p>Edited retention clause.</p><li><strong>SMS providers:</strong> Your organization’s chosen supported provider handles SMS delivery.</li><p>Edited processor clause.</p>',
  };
  assert.deepEqual(await fetchLegalPolicies(), [corrected, publishedEditedPolicy]);
  assert.deepEqual(await fetchLegalPolicyBySlug(savedDpa.slug), corrected);
  assert.deepEqual(await fetchLegalPolicyBySlug(publishedEditedPolicy.slug), publishedEditedPolicy);
  assert.deepEqual(await fetchLegalPolicies('draft'), [draft]);
  assert.deepEqual(await adminFetchLegalPolicies(), [savedDpa, publishedEditedPolicy]);
});

test('the site guide directs SMS pricing questions to the provider', () => {
  const answer = productGuide('How much do SMS plans cost?', {
    plans: [{ name: 'Starter', priceKes: 1500, features: [] }],
    features: [],
    authoritative: true,
  });
  assert.match(answer, /MarkChat Core/);
  assert.match(answer, /pay .+provider directly/i);
  assert.match(answer, /\/docs\/sms-gateway/);
  assert.doesNotMatch(answer, /KES 1,500/);
  const africa = productGuide('Can I connect Africa’s Talking?', {
    plans: [],
    features: [],
    authoritative: false,
  });
  assert.match(africa, /Africa’s Talking is unavailable/);
  assert.match(africa, /Twilio or Bandwidth/);
});

test('built public SMS material directs customers to their own provider in Core', () => {
  for (const route of [
    'pricing',
    'billing',
    'demo',
    'faq',
    'features',
    'integrations',
    'integrations/africas-talking-bulk-sms',
    'resources/downloads',
    'solutions/local-businesses',
    'docs/introduction',
    'docs/sms-gateway',
    'blog/bulk-sms-marketing-kenya',
  ]) {
    const html = readFileSync('dist/' + route + '/index.html', 'utf8');
    assert.doesNotMatch(html, legacyOffer, route);
  }
  for (const route of ['integrations/pochi-la-biashara-sync', 'features/android-sms-bridge']) {
    const redirect = readFileSync('dist/' + route + '/index.html', 'utf8');
    assert.match(redirect, /http-equiv="refresh"/i);
    assert.match(redirect, /\/docs\/pochi-android-bridge/);
  }
  assert.match(
    readFileSync('dist/docs/pochi-android-bridge/index.html', 'utf8'),
    /legacy Android forwarder is disconnected/
  );
  const guide = readFileSync('dist/docs/sms-gateway/index.html', 'utf8');
  assert.match(guide, /MarkChat Core/);
  assert.match(guide, /API key/i);
  assert.match(guide, /Sender ID/i);
  assert.match(guide, /Twilio/);
  assert.match(guide, /Bandwidth/);
  assert.match(guide, /pay .+provider directly/i);
});

test('replacement navigation points to pages published in the static build', () => {
  for (const [route, target, label] of [
    [
      'docs/pochi-android-bridge',
      '/integrations/safaricom-mpesa-daraja',
      'Safaricom Daraja integration',
    ],
    [
      'blog/mpesa-paybill-till-automation',
      '/integrations/safaricom-mpesa-daraja',
      'Safaricom Daraja integration',
    ],
    ['resources/downloads', '/docs/introduction', 'Workspace Setup'],
    ['product/self-hosted', '/docs/sms-gateway', 'Set up SMS in Core'],
  ]) {
    const html = readFileSync('dist/' + route + '/index.html', 'utf8');
    assert.match(
      html,
      new RegExp('href="' + target + '"[^>]*>\\s*' + label),
      route + ' links to ' + target
    );
    assert.ok(existsSync('dist' + target + '/index.html'), target + ' is published');
    if (route === 'product/self-hosted') {
      assert.doesNotMatch(html, /SMS provider credentials[^<]*\.env/i);
    }
  }
});
