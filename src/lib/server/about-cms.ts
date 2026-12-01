/** Mount only in the authoritative CMS service, after wiring its real auth and repository. */
import {
  isCompleteAboutContent,
  normalizeAboutContent,
  type AboutContent,
} from '../about-content.ts';
import { httpJson, readJson } from './edge-security.ts';

export interface AboutRevision {
  revision: string;
  content: AboutContent;
}

export interface AboutCmsStore {
  // Reads must distinguish a genuinely absent row from a failed database operation.
  readEditable(): Promise<AboutRevision | null>;
  readPublished(): Promise<AboutRevision | null>;
  // Each write must commit both the content/pointer and an attributed audit event atomically.
  saveDraft(content: AboutContent, actorId: string): Promise<AboutRevision>;
  // Publish only the exact expected current draft; return null on a revision conflict.
  publishDraft(revision: string, actorId: string): Promise<AboutRevision | null>;
}

interface AboutCmsDependencies {
  // This is the existing CMS token verifier, not a Control Plane or Core verifier.
  verifyCmsBearer(token: string): Promise<{ id: string; role: string } | null>;
  store: AboutCmsStore;
  // Use the existing CMS service's configured browser origin allowlist.
  allowedOrigins: readonly string[];
}

const PUBLIC = '/api/public/about/settings';
const ADMIN = '/api/admin/cms/about/settings';
const PUBLISH = ADMIN + '/publish';
const MAX_BODY = 512 * 1024;

function validRevision(value: unknown): value is string {
  return typeof value === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(value);
}

function checked(record: AboutRevision): AboutRevision {
  if (!validRevision(record.revision) || !isCompleteAboutContent(record.content)) {
    throw new Error('Invalid stored About revision');
  }
  return { revision: record.revision, content: normalizeAboutContent(record.content) };
}

function onlyField(value: unknown, field: string): unknown {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  if (Object.keys(value).length !== 1 || !Object.hasOwn(value, field)) return undefined;
  return (value as Record<string, unknown>)[field];
}

function unavailable() {
  return httpJson({ error: 'About CMS temporarily unavailable.' }, 503);
}

function unauthorized() {
  return httpJson({ error: 'CMS administrator authentication required.' }, 401, {
    'WWW-Authenticate': 'Bearer',
  });
}

/**
 * Transport-neutral route handler for the central CMS. Unrelated paths return null.
 * The host service remains responsible for its established CORS/preflight and rate limits.
 * No session issuance, storage fallback, deployment trigger, or production routing is implicit.
 */
export function createAboutCmsHandler(deps: AboutCmsDependencies) {
  return async (request: Request): Promise<Response | null> => {
    const path = new URL(request.url).pathname.replace(/\/$/, '');
    if (path !== PUBLIC && path !== ADMIN && path !== PUBLISH) return null;
    const allowed = path === PUBLIC ? ['GET'] : path === ADMIN ? ['GET', 'POST'] : ['POST'];
    if (!allowed.includes(request.method)) {
      return httpJson({ error: 'Method not allowed.' }, 405, { Allow: allowed.join(', ') });
    }

    if (path === PUBLIC) {
      try {
        const published = await deps.store.readPublished();
        if (!published) return httpJson({ error: 'No published About content.' }, 404);
        return httpJson({ status: 'published', ...checked(published) });
      } catch {
        return unavailable();
      }
    }

    const origin = request.headers.get('Origin');
    if (origin && !deps.allowedOrigins.includes(origin)) {
      return httpJson({ error: 'Origin not allowed.' }, 403);
    }
    const token = request.headers.get('Authorization')?.match(/^Bearer ([a-z0-9._~+/=-]+)$/i)?.[1];
    if (!token || token.length < 16 || token.length > 4096) return unauthorized();

    let actor: Awaited<ReturnType<AboutCmsDependencies['verifyCmsBearer']>>;
    try {
      actor = await deps.verifyCmsBearer(token);
    } catch {
      return unavailable();
    }
    if (!actor) return unauthorized();
    if (
      actor.role !== 'cms-admin' ||
      typeof actor.id !== 'string' ||
      !actor.id.trim() ||
      actor.id.length > 200
    ) {
      return httpJson({ error: 'CMS administrator authorization required.' }, 403);
    }

    if (request.method === 'GET') {
      try {
        const editable = await deps.store.readEditable();
        return httpJson(
          editable ? checked(editable) : { revision: null, content: normalizeAboutContent(null) }
        );
      } catch {
        return unavailable();
      }
    }

    let body: unknown;
    try {
      body = await readJson(request, MAX_BODY);
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      const status =
        message === 'Too large' ? 413 : message === 'Unsupported content type' ? 415 : 400;
      return httpJson({ error: 'Invalid About request body.' }, status);
    }

    if (path === ADMIN) {
      const content = onlyField(body, 'content');
      if (!isCompleteAboutContent(content)) {
        return httpJson({ error: 'Invalid About content.' }, 400);
      }
      const normalized = normalizeAboutContent(content);
      try {
        const saved = checked(await deps.store.saveDraft(normalized, actor.id));
        if (JSON.stringify(saved.content) !== JSON.stringify(normalized)) return unavailable();
        return httpJson({ saved: true, ...saved });
      } catch {
        return unavailable();
      }
    }

    const revision = onlyField(body, 'revision');
    if (!validRevision(revision)) return httpJson({ error: 'Invalid draft revision.' }, 400);
    try {
      const published = await deps.store.publishDraft(revision, actor.id);
      if (!published) {
        return httpJson({ error: 'Draft revision changed. Reload before publishing.' }, 409);
      }
      const result = checked(published);
      if (result.revision !== revision) return unavailable();
      return httpJson({ published: true, status: 'published', ...result });
    } catch {
      return unavailable();
    }
  };
}
