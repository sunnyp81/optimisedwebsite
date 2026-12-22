// Sends the daily collector's diagnosis files to the portal, oldest first.
// Reads every committed version of memory/growth/<site>/diagnosis.json from the private Harness repo
// (read-only: git fetch and git show, never a merge). Re-sending is safe: the portal skips duplicates.
// Usage: node push-feed.mjs --harness <dir> --site <domain> --base <https://host> --token-file <file> [--latest]
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

// The upload key only goes to an https address (or this machine, for testing), and never follows a redirect.
function checkBase(base) {
  let u;
  try { u = new URL(base); } catch { return false; }
  const local = u.protocol === 'http:' && (u.hostname === '127.0.0.1' || u.hostname === 'localhost');
  return (u.protocol === 'https:' || local) && !u.username && !u.password;
}

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const harness = arg('harness'), site = arg('site'), base = arg('base'), tokenFile = arg('token-file');
const latestOnly = process.argv.includes('--latest');
if (!harness || !site || !base || !tokenFile) { console.error('missing arguments'); process.exit(1); }
if (!/^[a-z0-9.-]+$/.test(site)) { console.error('bad site'); process.exit(1); }
if (!checkBase(base)) { console.error('base must be an https address'); process.exit(1); }
const token = readFileSync(tokenFile, 'utf8').trim();
const git = (...a) => execFileSync('git', ['-C', harness, ...a], { encoding: 'utf8', maxBuffer: 64 << 20 });

git('fetch', '-q', 'origin');
const upstream = git('rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}').trim();
const path = `memory/growth/${site}/diagnosis.json`;
let commits = git('log', '--format=%H', '--reverse', upstream, '--', path).trim().split('\n').filter(Boolean);
if (latestOnly) commits = commits.slice(-3);
let created = 0, repaired = 0, dup = 0, failed = 0;
for (const c of commits) {
  let payload;
  try { payload = JSON.parse(git('show', `${c}:${path}`)); } catch { failed++; continue; }
  let r;
  try {
    r = await fetch(new URL('/portal/api/ingest', base), {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ property: site, kind: 'diagnosis', payload }),
      redirect: 'error',
    });
  } catch (e) { failed++; console.error(c.slice(0, 9), 'request failed', e.message); continue; }
  const j = await r.json().catch(() => ({}));
  if (r.ok && j.status === 'created') created++;
  else if (r.ok && j.status === 'repaired') repaired++;
  else if (r.ok && j.status === 'duplicate') dup++;
  else { failed++; console.error(c.slice(0, 9), r.status, JSON.stringify(j)); }
}
console.log(JSON.stringify({ site, versions: commits.length, created, repaired, duplicate: dup, failed, at: new Date().toISOString() }));
if (failed) process.exit(2);
