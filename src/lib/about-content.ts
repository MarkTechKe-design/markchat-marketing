import { hasLegacySmsOffer, hasUnsupportedSmsProviderClaim } from './sms-product-policy.ts';

/**
 * Public About content contract. All copy is plain text, not HTML.
 * Layout, channel icons and destinations are intentionally controlled by code.
 */
export const DEFAULT_ABOUT_CONTENT = {
  seo: {
    title: 'About Us — MarkChat',
    description:
      'Built in Nairobi for East African commerce: shared customer conversations, AI assistance and local payment workflows.',
  },
  hero: {
    eyebrow: 'Nairobi roots · East African ambition',
    title: 'One inbox for every customer conversation',
    description:
      'Help your growing team reply faster across WhatsApp, Instagram, Messenger, TikTok, Telegram and live web chat, wherever your channels are eligible and connected. Keep customer context and follow-ups in one place.',
    primaryLabel: 'Start Free Trial',
    secondaryLabel: 'View Pricing',
    note: 'Channel availability depends on provider approval and workspace configuration.',
  },
  diagram: {
    title: 'MarkChat / Team inbox',
    status: 'Illustrative workspace',
    channels: [
      { title: 'WhatsApp', detail: 'Is delivery available?' },
      { title: 'Instagram', detail: 'What is the price?' },
      { title: 'Messenger', detail: 'Can I book today?' },
      { title: 'TikTok', detail: 'Eligibility required' },
      { title: 'Telegram', detail: 'Order update?' },
      { title: 'Web Chat', detail: 'How can I pay?' },
    ],
    inboxLabel: 'Unified team inbox',
    customer: 'Sample customer',
    message: 'Hi! Can I order for delivery today?',
    reply: 'Yes — let me confirm your location.',
    aiLabel: 'Markcopilot',
    aiTag: 'Delivery inquiry',
    assignment: 'Assigned · Sales',
    paymentLabel: 'M-Pesa · KES',
    paymentDetail: 'Example · KES 2,500',
    settlement: 'Illustrative provider-confirmed settlement',
    caption: 'Conceptual product preview. Not live messages, payment data or a status monitor.',
  },
  vision: {
    eyebrow: 'Our vision',
    title: 'Enterprise capability should not depend on enterprise size.',
    description:
      'We want every East African business — from neighbourhood clinics and retail shops to multi-branch logistics teams — to have access to messaging speed, AI-assisted triage and locally relevant payment infrastructure once reserved for large enterprises.',
  },
  pillars: {
    eyebrow: 'Our architecture',
    title: 'One workspace. Three foundations.',
    items: [
      {
        title: 'Multi-Channel Inbox',
        detail:
          'Bring supported WhatsApp conversations, social DMs and web chat into one shared workspace with clear ownership.',
      },
      {
        title: 'Native Kenyan Billing',
        detail:
          'Pay for eligible subscriptions in KES with M-Pesa or card. Configured Daraja STK Push supports merchant payment workflows.',
      },
      {
        title: 'Isolated Tenant Workspaces',
        detail:
          'Dedicated workspace accounts and role-based access, with bring-your-own SMS gateway options subject to setup and availability.',
      },
    ],
  },
  story: {
    eyebrow: 'Our story & purpose',
    title: 'Built for the way African businesses actually work.',
    description:
      'A customer asks for a quote on WhatsApp, another sends a DM, and a colleague is following up on delivery from a personal phone. Fragmented conversations mean missed opportunities. USD-only software and disconnected payment tools add friction.',
    secondParagraph:
      'MarkChat is built in Nairobi to give clinics, retailers, logistics firms and service businesses a shared workspace for customer communication, team handoffs and configured Kenyan payment workflows.',
    beforeTitle: 'Fragmented work',
    beforeDetail: 'Personal phones · Missed messages · Disconnected payment records',
    afterTitle: 'A connected team',
    afterDetail: 'Shared context · Assigned conversations · Provider-verified payment workflows',
  },
  journey: {
    eyebrow: 'The MarkChat platform journey',
    title: 'Start simply. Scale with your team.',
    items: [
      {
        title: 'Launch in Minutes',
        detail:
          'Start with the standard 30-day free trial, when enabled, or choose Starter, Growth or Scale in KES. Registration confirms current terms.',
      },
      {
        title: 'Connect Your Channels',
        detail:
          'Link your WhatsApp Business API, eligible social inboxes and live web widget. Bring your own supported SMS gateway where available.',
      },
      {
        title: 'Scale With AI & Automation',
        detail:
          'Route conversations to agents, accelerate replies with Markcopilot AI and renew eligible subscriptions via M-Pesa or card.',
      },
    ],
  },
  values: {
    eyebrow: 'What guides us',
    title: 'Our Values',
    items: [
      {
        title: 'Clarity',
        detail: 'Make ownership, pricing, permissions and the next action easy to understand.',
      },
      {
        title: 'Isolation & Trust',
        detail: 'Treat access boundaries, privacy and accountability as core engineering concerns.',
      },
      {
        title: 'Local-First Craft',
        detail: 'Design around everyday Kenyan workflows, languages and payment practices.',
      },
    ],
  },
  promise: {
    eyebrow: 'Accountability in practice',
    title: 'Customer Promise',
    description: 'Three commitments that guide how we design and communicate our services.',
    items: [
      {
        title: 'Transparent KES Pricing',
        detail:
          'See subscription pricing in KES before checkout. Provider fees are separate. Eligible M-Pesa renewals follow the applicable billing and grace-period terms.',
      },
      {
        title: 'Bring-Your-Own Channel Freedom',
        detail:
          'Connect your own eligible WhatsApp Business API and supported SMS gateway, subject to provider approval. Core subscriptions cover your workspace; pay your provider directly for SMS messaging.',
      },
      {
        title: 'Data Isolation & Uptime',
        detail:
          'We design for tenant-scoped access, explicit privacy and security controls, and dependable operations. No blanket uptime guarantee is implied.',
      },
    ],
  },
  presence: {
    eyebrow: 'Local presence',
    title: 'Nairobi, Kenya',
    badge: 'Nairobi operations',
    description:
      'Our Nairobi-rooted team supports merchant onboarding, integration discussions and customer communication across East Africa.',
    hours: 'Monday – Saturday, 8:00 AM – 6:00 PM EAT',
    governanceTitle: 'Governance & company',
    governanceDetail:
      'Explore our privacy and service terms, including our approach to Kenya’s Data Protection Act, 2019.',
    links: [
      { title: 'Pricing' },
      { title: 'Contact MarkChat' },
      { title: 'Careers' },
      { title: 'Privacy' },
      { title: 'Terms' },
      { title: 'Security & data protection' },
    ],
  },
  closing: {
    eyebrow: 'Make every conversation count',
    title: 'Bring your customer conversations together.',
    description: 'Build a clearer customer journey with a workspace designed for your team.',
    primaryLabel: 'Start Free Trial',
    secondaryLabel: 'View Pricing',
  },
};

export type AboutContent = typeof DEFAULT_ABOUT_CONTENT;

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** Fixed shapes and bounded plain text prevent arbitrary markup and layout changes. */
function validText(value: unknown): value is string {
  if (typeof value !== 'string' || !value.trim() || value.length > 1200 || /[<>]/.test(value)) {
    return false;
  }
  return !Array.from(value).some((character) => {
    const code = character.charCodeAt(0);
    return (code < 32 && ![9, 10, 13].includes(code)) || (code >= 127 && code <= 159);
  });
}

function normalizeShape(seed: unknown, value: unknown, forPublicDisplay = false): unknown {
  if (typeof seed === 'string') {
    if (!validText(value)) return seed;
    if (forPublicDisplay && (hasLegacySmsOffer(value) || hasUnsupportedSmsProviderClaim(value))) {
      return seed;
    }
    return value.trim();
  }
  if (Array.isArray(seed)) {
    const input = Array.isArray(value) ? value : [];
    return seed.map((item, index) => normalizeShape(item, input[index], forPublicDisplay));
  }
  if (isRecord(seed)) {
    const input = isRecord(value) ? value : {};
    return Object.fromEntries(
      Object.entries(seed).map(([key, item]) => [
        key,
        normalizeShape(item, input[key], forPublicDisplay),
      ])
    );
  }
  return seed;
}

export function normalizeAboutContent(value: unknown): AboutContent {
  return normalizeShape(DEFAULT_ABOUT_CONTENT, value) as AboutContent;
}

function matchesShape(seed: unknown, value: unknown): boolean {
  if (typeof seed === 'string') return validText(value);
  if (Array.isArray(seed)) {
    return (
      Array.isArray(value) &&
      value.length === seed.length &&
      seed.every((item, index) => matchesShape(item, value[index]))
    );
  }
  if (isRecord(seed)) {
    return (
      isRecord(value) &&
      Object.keys(value).length === Object.keys(seed).length &&
      Object.entries(seed).every(
        ([key, item]) => Object.hasOwn(value, key) && matchesShape(item, value[key])
      )
    );
  }
  return false;
}

export function isCompleteAboutContent(value: unknown): value is AboutContent {
  return matchesShape(DEFAULT_ABOUT_CONTENT, value);
}

export function readPublishedAboutContent(value: unknown, requireComplete = false): AboutContent {
  if (
    requireComplete &&
    (!isRecord(value) || value.status !== 'published' || !isCompleteAboutContent(value.content))
  ) {
    throw new Error('A complete published About CMS record is required.');
  }
  // Stored/admin records remain exact; only the public presentation applies V1 product policy.
  return isRecord(value) && value.status === 'published'
    ? (normalizeShape(DEFAULT_ABOUT_CONTENT, value.content, true) as AboutContent)
    : normalizeAboutContent(null);
}

export interface AboutField {
  path: string;
  value: string;
}

export function aboutFields(value: unknown, prefix = ''): AboutField[] {
  if (typeof value === 'string') return [{ path: prefix, value }];
  if (Array.isArray(value) || isRecord(value)) {
    return Object.entries(value).flatMap(([key, item]) =>
      aboutFields(item, prefix ? prefix + '.' + key : key)
    );
  }
  return [];
}

export function aboutFromFields(fields: ReadonlyMap<string, string>): AboutContent {
  const rebuild = (seed: unknown, path: string): unknown => {
    if (typeof seed === 'string') return fields.get(path) ?? '';
    if (Array.isArray(seed)) {
      return seed.map((item, index) => rebuild(item, path + '.' + index));
    }
    if (isRecord(seed)) {
      return Object.fromEntries(
        Object.entries(seed).map(([key, item]) => [
          key,
          rebuild(item, path ? path + '.' + key : key),
        ])
      );
    }
    return seed;
  };
  const candidate = rebuild(DEFAULT_ABOUT_CONTENT, '');
  if (!isCompleteAboutContent(candidate)) throw new Error('Complete every About content field.');
  return normalizeAboutContent(candidate);
}
