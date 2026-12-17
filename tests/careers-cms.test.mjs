import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  fetchCareers,
  fetchCareerBySlug,
  fetchCareersContent,
  submitCareerApplication,
  updateCareerApplicationStatus,
  upsertCareer,
} from '../src/lib/cms-api.ts';

test('Careers CMS — fetchCareers returns valid published job listings', async () => {
  const careers = await fetchCareers();
  assert.ok(Array.isArray(careers), 'Careers should be an array');
  assert.ok(careers.length >= 4, 'Should contain at least 4 default roles');

  for (const job of careers) {
    assert.ok(job.id, `Job must have an ID: ${job.id}`);
    assert.ok(job.slug, `Job must have a slug: ${job.slug}`);
    assert.match(job.slug, /^[a-z0-9-]+$/, `Job slug should be kebab-cased: ${job.slug}`);
    assert.ok(job.title, `Job must have a title: ${job.title}`);
    assert.ok(job.department, `Job must have a department: ${job.department}`);
    assert.ok(
      ['Remote', 'Hybrid', 'On-site'].includes(job.workArrangement),
      `Invalid work arrangement: ${job.workArrangement}`
    );
    assert.ok(
      ['Full-time', 'Part-time', 'Contract', 'Internship'].includes(job.type),
      `Invalid job type: ${job.type}`
    );
    assert.equal(job.status, 'published', 'All returned roles should be published');
    assert.ok(Array.isArray(job.responsibilities), 'Responsibilities must be an array');
    assert.ok(
      job.responsibilities.length >= 3,
      `Responsibilities should have at least 3 items for ${job.title}`
    );
    assert.ok(Array.isArray(job.requirements), 'Requirements must be an array');
    assert.ok(
      job.requirements.length >= 3,
      `Requirements should have at least 3 items for ${job.title}`
    );
    assert.ok(
      job.salaryRange && job.salaryRange.includes('KES'),
      `Salary range should be in KES for Kenya role: ${job.salaryRange}`
    );
  }
});

test('Careers CMS — fetchCareerBySlug resolves exact slugs and rejects unknown', async () => {
  const fintechRole = await fetchCareerBySlug('senior-full-stack-engineer-fintech');
  assert.ok(fintechRole, 'Should resolve fintech role slug');
  assert.equal(fintechRole.slug, 'senior-full-stack-engineer-fintech');
  assert.ok(fintechRole.title.includes('Senior Full-Stack Engineer'));

  const onboardingRole = await fetchCareerBySlug('customer-success-mpesa-onboarding-lead');
  assert.ok(onboardingRole, 'Should resolve customer success role slug');
  assert.equal(onboardingRole.slug, 'customer-success-mpesa-onboarding-lead');

  const advocateRole = await fetchCareerBySlug('developer-advocate-technical-writer');
  assert.ok(advocateRole, 'Should resolve developer advocate role slug');

  const sdrRole = await fetchCareerBySlug('sdr-commercial-partnerships-manager');
  assert.ok(sdrRole, 'Should resolve SDR role slug');

  const invalidRole = await fetchCareerBySlug('non-existent-career-slug-xyz');
  assert.equal(invalidRole, null, 'Unknown slug should resolve to null');
});

test('Careers CMS — fetchCareersContent returns hero, benefits, and operating principles', async () => {
  const content = await fetchCareersContent();
  assert.ok(content, 'Careers content must exist');
  assert.ok(content.heroHeadline, 'Hero must have a headline');
  assert.ok(content.heroSubtitle, 'Hero must have a subheadline');

  assert.ok(Array.isArray(content.benefits), 'Benefits must be an array');
  assert.ok(content.benefits.length >= 4, 'Should have at least 4 employee benefits');
  for (const b of content.benefits) {
    assert.ok(b.title, 'Benefit must have a title');
    assert.ok(b.description, 'Benefit must have a description');
    assert.ok(b.icon, 'Benefit must have an icon identifier');
  }

  assert.ok(Array.isArray(content.values), 'Values must be an array');
  assert.ok(content.values.length >= 4, 'Should have at least 4 company values');
  for (const v of content.values) {
    assert.ok(v.title, 'Value must have a title');
    assert.ok(v.description, 'Value must have a description');
    assert.ok(v.tag, 'Value must have an uppercase tag');
  }
});

test('Careers CMS — unavailable application backend must fail closed', async () => {
  const submission = await submitCareerApplication('senior-full-stack-engineer-fintech', {
    fullName: 'Test Candidate',
    email: 'test@example.com',
    phone: '+254700000000',
    consentAgreed: true,
  });

  // No live, verified application service exists in the static build.
  // Never tell applicants that a browser-only fallback received their CV.
  assert.equal(submission.success, false);
  assert.equal(submission.id, '');
  assert.match(submission.message, /could not confirm receipt/i);

  const updated = await updateCareerApplicationStatus('nonexistent-application', 'reviewed');
  assert.equal(updated, false, 'Unconfirmed admin status updates must fail');
});

test('Independent CMS cannot publish roles outside the recruitment service', async (t) => {
  const outbound = t.mock.method(globalThis, 'fetch', async () => Response.json({ success: true }));
  const title = 'Unapproved synthetic vacancy';
  await assert.rejects(
    upsertCareer({ title, department: 'Testing', location: 'Nairobi', status: 'published' }),
    /unavailable in the independent CMS integration/
  );
  assert.equal(outbound.mock.callCount(), 0);
  assert.equal(await fetchCareerBySlug('unapproved-synthetic-vacancy'), null);
});

test('Careers CMS — Public build defaults to closed recruitment with no demo job pages', async () => {
  const distDir = path.resolve(process.cwd(), 'dist');
  const indexPath = path.join(distDir, 'careers', 'index.html');
  assert.ok(fs.existsSync(indexPath), 'careers page must exist');
  const html = fs.readFileSync(indexPath, 'utf-8');
  assert.match(html, /Careers at MarkChat/i);
  assert.match(html, /No Open Positions at the Moment/i);
  assert.match(html, /General applications are currently closed/i);
  assert.doesNotMatch(html, /data-job-card=/);
  // The secure form may be prerendered but must remain hidden until a live
  // backend health check explicitly enables Talent Pool admissions.
  assert.match(html, /id="talent-application-open"/);
  assert.match(html, /data-career-application-form/);
  assert.doesNotMatch(html, /id="general-talent-form"/);
  assert.doesNotMatch(html, /Secure application portal in preparation/i);
  assert.doesNotMatch(html, /Talent Pool applications will reopen soon/i);

  const seededRole = path.join(
    distDir,
    'careers',
    'senior-full-stack-engineer-fintech',
    'index.html'
  );
  assert.equal(fs.existsSync(seededRole), false, 'seeded role pages must not publish as vacancies');
});

test('Careers CMS — Local preview returns HTTP 200 for careers routes', async () => {
  const routes = ['http://localhost:4321/careers', 'http://localhost:4321/dashboard/careers'];

  for (const url of routes) {
    const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
    assert.equal(res.status, 200, `Expected 200 OK for ${url}`);
    assert.equal(new URL(res.url).origin, new URL(url).origin);
    const html = await res.text();
    assert.ok(html.length > 500, `Response should contain HTML for ${url}`);
  }
});
