// Sends the daily collector's diagnosis files to the portal, oldest first.
// Reads every committed version of memory/growth/<site>/diagnosis.json from the private Harness repo
// (read-only: git fetch, git log and git show, never a merge). Re-sending is safe: the portal skips duplicates.
// Also warns when a site's newest collector run is older than --max-age-hours (default 36), so a stopped
// collector or a stuck sync shows up in the log the same day.
// Usage: node push-feed.mjs --harness <dir> (--site <domain> | --all) --base <https://host> --token-file <file>
//        [--latest] [--max-age-hours 36]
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
const all = process.argv.includes('--all'), latestOnly = process.argv.includes('--latest');
const maxAgeH = Number(arg('max-age-hours', '36'));
if (!harness || !(site || all) || (site && all) || !base || !tokenFile) { console.error('missing arguments'); process.exit(1); }
const SITE = /^[a-z0-9][a-z0-9.-]{2,79}$/;
if (site && !SITE.test(site)) { console.error('bad site'); process.exit(1); }
if (!Number.isFinite(maxAgeH) || maxAgeH <= 0) { console.error('bad max-age-hours'); process.exit(1); }
if (!checkBase(base)) { console.error('base must be an https address'); process.exit(1); }
const token = readFileSync(tokenFile, 'utf8').trim();
// Read-only use of the repo: never start git's background tidy-up (gc) from here.
const git = (...a) => execFileSync('git', ['-C', harness, '-c', 'gc.auto=0', '-c', 'maintenance.auto=false', ...a], { encoding: 'utf8', maxBuffer: 256 << 20 });

git('fetch', '-q', 'origin');
const upstream = git('rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}').trim();

// One walk of the history for every site: each commit, then the diagnosis files it added or changed.
const FILE = /^memory\/growth\/([a-z0-9][a-z0-9.-]{2,79})\/diagnosis\.json$/;
const spec = site ? `memory/growth/${site}/diagnosis.json` : 'memory/growth/*/diagnosis.json';
const bySite = new Map();
let commit = '';
for (const line of git('log', '--format=@%H', '--name-only', '--no-renames', '--diff-filter=AM', '--reverse', upstream, '--', spec).split('\n')) {
  if (line.startsWith('@')) { commit = line.slice(1); continue; }
  const m = FILE.exec(line.trim());
  if (!m || !commit) continue;
  if (!bySite.has(m[1])) bySite.set(m[1], []);
  bySite.get(m[1]).push(commit);
}
if (site && !bySite.size) { console.error('no diagnosis history for', site); process.exit(1); }

const now = Date.now();
const total = { created: 0, repaired: 0, duplicate: 0, failed: 0, versions: 0 };
const stale = [];
for (const [s, list] of [...bySite.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
  const commits = latestOnly ? list.slice(-3) : list;
  const n = { created: 0, repaired: 0, duplicate: 0, failed: 0 };
  let newest = null;
  for (const c of commits) {
    const path = `memory/growth/${s}/diagnosis.json`;
    let payload;
    try { payload = JSON.parse(git('show', `${c}:${path}`)); } catch { n.failed++; console.error(s, c.slice(0, 9), 'could not read'); continue; }
    const g = typeof payload?.generated_at === 'string' ? Date.parse(payload.generated_at) : NaN;
    if (Number.isFinite(g) && (newest === null || g > newest)) newest = g;
    let r;
    try {
      r = await fetch(new URL('/portal/api/ingest', base), {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ property: s, kind: 'diagnosis', payload }),
        redirect: 'error',
      });
    } catch (e) { n.failed++; console.error(s, c.slice(0, 9), 'request failed', e.message); continue; }
    const j = await r.json().catch(() => ({}));
    if (r.ok && j.status === 'created') n.created++;
    else if (r.ok && j.status === 'repaired') n.repaired++;
    else if (r.ok && j.status === 'duplicate') n.duplicate++;
    else { n.failed++; console.error(s, c.slice(0, 9), r.status, JSON.stringify(j)); }
  }
  const ageH = newest === null ? null : Math.round((now - newest) / 36e5);
  if (ageH === null || ageH > maxAgeH) {
    stale.push(s);
    console.error(`STALE ${s}: newest collector run ${newest === null ? 'unknown' : new Date(newest).toISOString()}${ageH === null ? '' : ` (${ageH} h old)`}`);
  }
  for (const k of Object.keys(n)) total[k] += n[k];
  total.versions += commits.length;
  if (site) console.log(JSON.stringify({ site: s, versions: commits.length, ...n, newest_h: ageH, stale: stale.includes(s), at: new Date().toISOString() }));
}
if (!site) console.log(JSON.stringify({ sites: bySite.size, ...total, stale, at: new Date().toISOString() }));
if (total.failed) process.exit(2);
