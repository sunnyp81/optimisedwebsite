// Sends an owner records file (schema 1) for one site to the portal.
// Usage: node push-records.mjs --file <records.json> --base <https://host> --token-file <file>
import { readFileSync } from 'node:fs';

// The upload key only goes to an https address (or this machine, for testing), and never follows a redirect.
function checkBase(base) {
  let u;
  try { u = new URL(base); } catch { return false; }
  const local = u.protocol === 'http:' && (u.hostname === '127.0.0.1' || u.hostname === 'localhost');
  return (u.protocol === 'https:' || local) && !u.username && !u.password;
}

const arg = (k) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : undefined; };
const file = arg('file'), base = arg('base'), tokenFile = arg('token-file');
if (!file || !base || !tokenFile) { console.error('missing arguments'); process.exit(1); }
if (!checkBase(base)) { console.error('base must be an https address'); process.exit(1); }
const payload = JSON.parse(readFileSync(file, 'utf8'));
if (payload.schema !== 1 || !payload.property) { console.error('records need schema 1 and a property'); process.exit(1); }
const r = await fetch(new URL('/portal/api/ingest', base), {
  method: 'POST',
  headers: { Authorization: 'Bearer ' + readFileSync(tokenFile, 'utf8').trim(), 'Content-Type': 'application/json' },
  body: JSON.stringify({ property: payload.property, kind: 'records', payload }),
  redirect: 'error',
});
console.log(r.status, await r.text());
if (!r.ok) process.exit(2);
