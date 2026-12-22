// Makes the upload token for /portal/api/ingest.
// The token is written to a private file on this machine; only its hash goes to Cloudflare.
// Usage: node make-ingest-token.mjs <private-token-file>
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, writeFileSync } from 'node:fs';

const file = process.argv[2];
if (!file) { console.error('usage: node make-ingest-token.mjs <private-token-file>'); process.exit(1); }
if (existsSync(file)) { console.error('refusing to overwrite', file); process.exit(1); }
const token = randomBytes(32).toString('base64url');
writeFileSync(file, token + '\n', { mode: 0o600 });
console.log('Token saved to', file, '(mode 600). Cloudflare secret PORTAL_INGEST_HASH:');
console.log('sha256$' + createHash('sha256').update(token).digest('hex'));
