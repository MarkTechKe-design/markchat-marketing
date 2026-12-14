import {
  adminReplyMailto,
  enforceRate,
  httpJson,
  parseLead,
  readJson,
  sameOrigin,
  trustedHttpsBase,
  type EdgeContext,
} from '../../src/lib/server/edge-security.ts';

function leadEnvelope(input: NonNullable<ReturnType<typeof parseLead>>) {
  const id = '';
  const adminReply = adminReplyMailto(input);
  return {
    id,
    createdAt: new Date().toISOString(),
    status: 'new',
    // Existing CMS public-lead contract, retained for dashboard compatibility.
    fullName: input.name,
    email: input.email,
    phone: input.phone,
    company: input.businessName,
    monthlyVolume: input.monthlyVolume || 'Not specified',
    source: 'Markcopilot Widget ' + input.sourcePage,
    message: input.transcriptSummary,
    // Additive metadata. Existing CMS servers may ignore unknown fields.
    businessName: input.businessName,
    interest: input.interest,
    transcriptSummary: input.transcriptSummary,
    sourcePage: input.sourcePage,
    adminReplyMailto: adminReply,
  };
}
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
type Receipt = { id: string; duplicate: boolean };
async function persistLead(
  context: EdgeContext,
  input: NonNullable<ReturnType<typeof parseLead>>,
  submissionId: string
): Promise<Receipt | 'conflict' | null> {
  const staging = context.env.CMS_LEAD_TRANSPORT === 'private-staging';
  const diagnostic = (stage: string, status?: number): null => {
    if (staging) console.warn('LEAD_DIAGNOSTIC ' + stage + (status === undefined ? '' : ' ' + status));
    return null;
  };
  const configured = context.env.CMS_API_BASE_URL;
  const secret = context.env.CMS_SERVICE_TOKEN;
  if (!secret || !/^mc_lead_[a-f0-9]{64}$/.test(secret)) return diagnostic('credential_config');
  const origin = staging ? 'http://cms-runtime:4100' : 'https://api.markchat.co.ke';
  if (configured !== origin || (staging && new URL(context.request.url).origin !== 'http://127.0.0.1:14321')) return diagnostic('origin_config');
  if (!staging && (!trustedHttpsBase(configured) || context.env.CMS_LEAD_TRANSPORT)) return null;
  const transport = (context.env as EdgeContext['env'] & {
    CMS_LEAD_SERVICE?: { fetch(url: string, init: RequestInit): Promise<Response> };
  }).CMS_LEAD_SERVICE;
  if (staging && typeof transport?.fetch !== 'function') return diagnostic('binding_missing');
  if (!staging && transport !== undefined) return null;
  try {
    const url = origin + '/api/internal/cms/leads';
    const init: RequestInit = {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: 'Bearer ' + secret,
        'Idempotency-Key': submissionId,
        ...(staging ? { Origin: 'http://127.0.0.1:14321' } : {}),
      },
      body: JSON.stringify(input),
      redirect: 'manual',
    };
    // The local service binding is bounded by the adapter; no global HTTP fallback.
    const response = staging
      ? await transport!.fetch(url, init)
      : await fetch(url, { ...init, signal: AbortSignal.timeout(5000), redirect: 'error' });
    if (response.status === 409) return 'conflict';
    if (![200, 201].includes(response.status)) return diagnostic('upstream_status', response.status);
    const value: unknown = await response.json();
    if (!value || typeof value !== 'object') return diagnostic('receipt_shape');
    const receipt = value as { success?: unknown; persisted?: unknown; id?: unknown; duplicate?: unknown };
    if (receipt.success !== true || receipt.persisted !== true || typeof receipt.id !== 'string' || !UUID.test(receipt.id) || receipt.duplicate !== (response.status === 200)) return diagnostic('receipt_contract');
    return { id: receipt.id, duplicate: receipt.duplicate };
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    return diagnostic(/private|prohibit|not allowed|denied/i.test(message) ? 'network_policy' : /dns|resolve|enotfound/i.test(message) ? 'dns_failure' : /abort|timeout/i.test(message) ? 'timeout' : 'transport_failure');
  }
}
async function notifyAdmin(
  context: EdgeContext,
  lead: ReturnType<typeof leadEnvelope>
): Promise<boolean> {
  if (!context.env.RESEND_API_KEY || !context.env.RESEND_FROM_EMAIL) {
    // An authenticated HTTPS webhook may integrate with a server-side SMTP relay.
    const webhook = trustedHttpsBase(context.env.ADMIN_NOTIFICATION_WEBHOOK_URL);
    if (!webhook || !context.env.ADMIN_NOTIFICATION_WEBHOOK_TOKEN) return false;
    try {
      const result = await fetch(webhook.toString(), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer ' + context.env.ADMIN_NOTIFICATION_WEBHOOK_TOKEN,
        },
        body: JSON.stringify({
          to: 'hello@markchat.co.ke',
          replyTo: lead.email,
          name: lead.fullName,
          interest: lead.interest,
          businessName: lead.businessName,
          transcriptSummary: lead.transcriptSummary,
          adminReplyMailto: lead.adminReplyMailto,
        }),
        signal: AbortSignal.timeout(4500),
        redirect: 'error',
      });
      return result.status === 200 || result.status === 201 || result.status === 202;
    } catch {
      return false;
    }
  }
  // Require a domain-verified sender address set via Cloudflare server-only secrets.
  if (!/^[^\s@\r\n]+@[^\s@\r\n]+\.[a-z]{2,}$/i.test(context.env.RESEND_FROM_EMAIL)) return false;
  const lines = [
    'New MarkChat™ inquiry',
    'Name: ' + lead.fullName,
    'Email: ' + lead.email,
    'Phone: ' + lead.phone,
    'Business: ' + lead.businessName,
    'Interest: ' + lead.interest,
    'Source page: ' + lead.sourcePage,
    'Summary: ' + lead.transcriptSummary,
    'Reply link: ' + lead.adminReplyMailto,
  ];
  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + context.env.RESEND_API_KEY,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: context.env.RESEND_FROM_EMAIL,
        to: ['hello@markchat.co.ke'],
        reply_to: lead.email,
        subject: 'New MarkChat inquiry • ' + lead.interest,
        text: lines.join('\n'),
      }),
      signal: AbortSignal.timeout(4500),
      redirect: 'error',
    });
    return response.status === 200 || response.status === 201;
  } catch {
    return false;
  }
}
export async function onRequestPost(context: EdgeContext): Promise<Response> {
  if (!sameOrigin(context.request)) return httpJson({ success: false, error: 'Forbidden' }, 403);
  const blocked = await enforceRate(context, 'lead');
  if (blocked) return blocked;
  let parsed: unknown;
  try {
    parsed = await readJson(context.request, 9000);
  } catch {
    return httpJson({ success: false, error: 'Invalid submission' }, 400);
  }
  const input = parseLead(parsed);
  if (!input) return httpJson({ success: false, error: 'Please check the form fields.' }, 400);

  const submissionId = context.request.headers.get('Idempotency-Key');
  if (!submissionId || !UUID.test(submissionId)) return httpJson({ success: false, error: 'Invalid submission identity' }, 400);
  const persisted = await persistLead(context, input, submissionId);
  if (persisted === 'conflict') return httpJson({ success: false, error: 'Submission identity conflict' }, 409);
  if (!persisted) {
    return httpJson(
      {
        success: false,
        error: 'Unable to save your inquiry. Email hello@markchat.co.ke instead.',
      },
      502
    );
  }
  const lead = { ...leadEnvelope(input), id: persisted.id };
  const notified = !persisted.duplicate && context.env.CMS_LEAD_TRANSPORT !== 'private-staging'
    ? await notifyAdmin(context, lead).catch(() => false)
    : false;
  return httpJson(
    {
      success: true,
      persisted: true,
      duplicate: persisted.duplicate,
      message: 'Thank you. Your inquiry was saved and our team can follow up.',
      notificationSent: notified,
      id: lead.id,
    },
    persisted.duplicate ? 200 : 201
  );
}
