// Sends the daily collector's diagnosis files to the portal, oldest first.
// Reads every committed version of memory/growth/<site>/diagnosis.json from the private Harness repo
// (read-only: git fetch and git show, never a merge). Re-sending is safe: the portal skips duplicates.
// Usage: node push-feed.mjs --harness <dir> --site <domain> --base <https://host> --token-file <file> [--latest]
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const harness = arg('harness'), site = arg('site'), base = arg('base'), tokenFile = arg('token-file');
const latestOnly = process.argv.includes('--latest');
if (!harness || !site || !base || !tokenFile) { console.error('missing arguments'); process.exit(1); }
if (!/^[a-z0-9.-]+$/.test(site)) { console.error('bad site'); process.exit(1); }
const token = readFileSync(tokenFile, 'utf8').trim();
const git = (...a) => execFileSync('git', ['-C', harness, ...a], { encoding: 'utf8', maxBuffer: 64 << 20 });

git('fetch', '-q', 'origin');
const upstream = git('rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}').trim();
const path = `memory/growth/${site}/diagnosis.json`;
let commits = git('log', '--format=%H', '--reverse', upstream, '--', path).trim().split('\n').filter(Boolean);
if (latestOnly) commits = commits.slice(-3);
let created = 0, dup = 0, failed = 0;
for (const c of commits) {
  let payload;
  try { payload = JSON.parse(git('show', `${c}:${path}`)); } catch { failed++; continue; }
  const r = await fetch(new URL('/portal/api/ingest', base), {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify({ property: site, kind: 'diagnosis', payload }),
  });
  const j = await r.json().catch(() => ({}));
  if (r.ok && j.status === 'created') created++;
  else if (r.ok && j.status === 'duplicate') dup++;
  else { failed++; console.error(c.slice(0, 9), r.status, JSON.stringify(j)); }
}
console.log(JSON.stringify({ site, versions: commits.length, created, duplicate: dup, failed, at: new Date().toISOString() }));
if (failed) process.exit(2);
