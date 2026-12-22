/* The alternatives pages that keep the title, H1 and description they had
   before the paid picks were added (lib/alt-page.js keepsLegacyHead). A fixed
   list, not a rule: a page added later never joins it. Print it with
   `node scripts/print-legacy-head.mjs`. */
export const LEGACY_HEAD_SLUGS = new Set([
  'acuity-scheduling', 'adal', 'adobe-express', 'anyword', 'appsheet', 'befunky', 'bito',
  'bolt-new', 'book-like-a-boss', 'brevo', 'brilliant', 'capacities', 'capcut', 'chatgpt',
  'chatwoot-cloud', 'clockwise', 'cursor', 'dabble', 'dezgo', 'elevenlabs', 'fly-io',
  'foxit-pdf-editor', 'google-ai-pro', 'goto-meeting', 'grist', 'hibob', 'hootsuite', 'hubstaff',
  'intercom', 'jamie', 'jira', 'kaiber', 'loomly', 'lucidspark', 'lunch-money', 'macwhisper',
  'mage-space', 'mailerlite', 'memberful', 'metricool', 'midjourney', 'mindmeister', 'minuteslink',
  'miro', 'naturalreader', 'nsketch-ai', 'nuclino', 'pbmate', 'pipedrive', 'pitch', 'publer',
  'pumble', 'qr', 'quicken-simplifi', 'replit', 'skillshare', 'smartsuite', 'strava', 'superhuman',
  'supernormal', 'teachable', 'thunkable', 'tidal', 'tidio', 'tower', 'transifex', 'typedream',
  'whereby', 'wix', 'woorank', 'wrike', 'youform', 'zencoder', 'zoho-bookings', 'zoho-books',
]);
