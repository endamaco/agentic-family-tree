/* Reads the settings once, at start, and stops with the name of whatever is missing. */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const NEEDED = ['BASE_URL', 'ADMIN_EMAIL', 'GOOGLE_ID', 'GOOGLE_SECRET'];

export function loadConfig(env) {
  const missing = NEEDED.filter((k) => !env[k]?.trim());
  if (missing.length) throw new Error(`Missing in .env: ${missing.join(', ')}`);
  const baseUrl = env.BASE_URL.trim().replace(/\/+$/, '');
  const url = URL.canParse(baseUrl) ? new URL(baseUrl) : null;
  // The sign-in cookie travels only over https; a browser makes an exception for localhost.
  if (!url || !(url.protocol === 'https:' || (url.protocol === 'http:' && url.hostname === 'localhost')) || url.search || url.hash || !/^[\w\-./]*$/.test(url.pathname)) {
    throw new Error('BASE_URL must be the full address of the site, for example https://family.example.com');
  }
  return {
    baseUrl,
    adminEmail: env.ADMIN_EMAIL.trim().toLowerCase(),
    googleId: env.GOOGLE_ID.trim(),
    googleSecret: env.GOOGLE_SECRET.trim(),
    googleReturn: env.GOOGLE_RETURN?.trim() || 'google/return',
    anthropicKey: env.ANTHROPIC_API_KEY?.trim() || null,
    dataDir: env.DATA_DIR || '/data',
    siteDir: env.SITE_DIR || path.join(here, '../../site'),
    statusFile: env.STATUS_FILE || '/state/update.json',
    version: env.VERSION || 'local',
    port: Number(env.PORT || 3100),
  };
}
