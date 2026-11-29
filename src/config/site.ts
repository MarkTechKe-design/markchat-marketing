/**
 * Site Configuration for MarkChat
 *
 * Core site metadata and branding settings for MarkChat Kenya.
 */

import type { SocialLinks, LegalConfig } from '../lib/types';
import brandManifest from '../shared/brand-manifest.json';
import { getSiteOrigin } from './site-origin';

export const brand = brandManifest;
export const name = brand.name;

export const description =
  'One workspace for customer conversations, Markcopilot AI assistance, and configured M-Pesa payment workflows. Built for Kenyan businesses.';

export const url = getSiteOrigin(import.meta.env?.SITE);

export const author = brand.organization;

export const logo = brand.assets.logoLight.path;

export const ogImage = brand.assets.icon512.path;

export const social: SocialLinks = {
  twitter: 'https://twitter.com/markchatke',
  github: 'https://github.com/MarkTechKe-design',
  discord: '', // No verified Discord account; do not mislabel a WhatsApp URL,
};

export const legal: LegalConfig = {
  privacyEmail: 'privacy@markchat.co.ke',
  legalEmail: 'legal@markchat.co.ke',
  lastUpdated: 'November 12, 2026',
};
