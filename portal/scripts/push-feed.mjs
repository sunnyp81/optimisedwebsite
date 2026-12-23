// Sends the daily collector's diagnosis files to the portal, oldest first.
// Reads every committed version of memory/growth/<site>/diagnosis.json from the private Harness repo
// (read-only: git fetch, git log and git show, never a merge). Re-sending is safe: the portal skips duplicates.
// Also warns when a site's newest collector run is older than --max-age-hours (default 36), so a stopped
// collector or a stuck sync shows up in the log the same day.
// Usage: node push-feed.mjs --harness <dir> (--site <domain> | --all) --base <https://host> --token-file <file>
//        [--latest] [--max-age-hours 36]
// Missed days rebuilt later (memory/growth/<site>/backfill-<id>.json, from Harness bin/growth-backfill.py) are sent too,
// but only when the rebuild of its control days agrees with the runs saved on those days. Otherwise the site is HELD.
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
let commit = null;
for (const line of git('log', '--format=@%H %cs', '--name-only', '--no-renames', '--diff-filter=AM', '--reverse', upstream, '--', spec).split('\n')) {
  if (line.startsWith('@')) { const [h, day] = line.slice(1).split(' '); commit = { h, day }; continue; }
  const m = FILE.exec(line.trim());
  if (!m || !commit) continue;
  if (!bySite.has(m[1])) bySite.set(m[1], []);
  bySite.get(m[1]).push(commit);
}
if (site && !bySite.size) { console.error('no diagnosis history for', site); process.exit(1); }

// Rebuilt files on the branch now. With --latest only those committed in the last 3 days, so old ones are not re-sent forever.
const BF = /^memory\/growth\/([a-z0-9][a-z0-9.-]{2,79})\/backfill-[A-Za-z0-9-]{4,40}\.json$/;
const rebuiltFiles = new Map();
for (const f of git('ls-tree', '-r', '--name-only', upstream, '--', 'memory/growth').split('\n')) {
  const m = BF.exec(f);
  if (!m || (site && m[1] !== site)) continue;
  if (latestOnly && Date.now() / 1000 - Number(git('log', '-1', '--format=%ct', upstream, '--', f)) > 3 * 86400) continue;
  if (!rebuiltFiles.has(m[1])) rebuiltFiles.set(m[1], []);
  rebuiltFiles.get(m[1]).push(f);
}

// The figures the portal stores, for comparing a rebuilt day with the run saved that day. Google and Analytics still
// adjust recent days, so small differences are expected: 10%, or a handful of clicks, visits or impressions.
// Search Console totals saved on the day are often a day or two short, because the collector runs before Google has
// delivered the newest days and counts them as zero. The last number is the days in the window: with allowShort, such a
// total may be lower than the rebuilt one by up to two days' worth, but never higher.
function figures(p) {
  const s = p?.signals || {};
  const trend = s.trend || {};
  return {
    clk28: [trend.clicks?.cur, 5, false, 28], pct: [trend.change_pct, 10, true, 28], clk7: [s.halt?.value?.last7, 5, false, 7], imp7: [s.cliff?.value?.last7, 60, false, 7],
    org28: [s.organic_sessions?.value?.sessions, 6], ai28: [s.ai_referrals?.status === 'unknown' ? null : s.ai_referrals?.value, 6],
  };
}
function differences(real, made, allowShort) {
  const a = figures(real), b = figures(made), bad = [];
  for (const k of Object.keys(a)) {
    const x = a[k][0], y = b[k][0], hasX = typeof x === 'number', hasY = typeof y === 'number';
    if (!hasX && !hasY) continue;
    if (hasX !== hasY) { bad.push(`${k} ${hasX ? x : 'none'} then, ${hasY ? y : 'none'} rebuilt`); continue; }
    const slack = a[k][2] ? a[k][1] : Math.max(a[k][1], Math.abs(x) * 0.1), short = allowShort && a[k][3] ? ((a[k][2] ? 100 + y : y) * 2) / a[k][3] : 0;
    if (x - y > slack || y - x > Math.max(slack, short)) bad.push(`${k} ${x} then, ${y} rebuilt`);
  }
  return bad;
}
// Null when the file may be sent, otherwise why it is held.
function heldReason(s, file, commits) {
  if (file?.schema !== 1 || file.domain !== s || !Array.isArray(file.runs) || !Array.isArray(file.controls)) return 'unexpected file shape';
  if (!file.runs.every((r) => r?.backfill === true && /^rebuilt-\d{4}-\d{2}-\d{2}$/.test(r.generation_id))) return 'a run is not marked as rebuilt';
  let compared = 0, exact = 0;
  for (const c of file.controls) {
    const day = String(c?.generated_at).slice(0, 10);
    for (const v of commits.filter((x) => x.day === day)) {
      const real = JSON.parse(git('show', `${v.h}:memory/growth/${s}/diagnosis.json`));
      if (String(real.generated_at).slice(0, 10) !== day) continue;
      const bad = differences(real, c, true);
      if (bad.length) return `${day} differs: ${bad.join('; ')}`;
      compared++;
      if (!differences(real, c, false).length) exact++;
      break;
    }
  }
  if (compared < 2) return `only ${compared} control days could be compared`;
  // Short totals are only believed when another control day agrees in full, which shows it is the same property.
  return exact ? null : 'no control day agrees in full';
}

const now = Date.now();
const total = { created: 0, repaired: 0, duplicate: 0, failed: 0, versions: 0, rebuilt: 0 };
const stale = [], held = [];
for (const [s, list] of [...bySite.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
  const commits = latestOnly ? list.slice(-3) : list;
  const n = { created: 0, repaired: 0, duplicate: 0, failed: 0 };
  let newest = null;
  const send = async (payload, label) => {
    let r;
    try {
      r = await fetch(new URL('/portal/api/ingest', base), {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ property: s, kind: 'diagnosis', payload }),
        redirect: 'error',
      });
    } catch (e) { n.failed++; console.error(s, label, 'request failed', e.message); return ''; }
    const j = await r.json().catch(() => ({}));
    if (r.ok && ['created', 'repaired', 'duplicate'].includes(j.status)) { n[j.status]++; return j.status; }
    n.failed++;
    console.error(s, label, r.status, JSON.stringify(j));
    return '';
  };
  for (const { h: c } of commits) {
    const path = `memory/growth/${s}/diagnosis.json`;
    let payload;
    try { payload = JSON.parse(git('show', `${c}:${path}`)); } catch { n.failed++; console.error(s, c.slice(0, 9), 'could not read'); continue; }
    const g = typeof payload?.generated_at === 'string' ? Date.parse(payload.generated_at) : NaN;
    if (Number.isFinite(g) && (newest === null || g > newest)) newest = g;
    await send(payload, c.slice(0, 9));
  }
  for (const f of rebuiltFiles.get(s) || []) {
    let file = null, why;
    try { file = JSON.parse(git('show', `${upstream}:${f}`)); why = heldReason(s, file, list); } catch (e) { why = 'could not read: ' + e.message.slice(0, 80); }
    if (why) { held.push(s); console.error(`HELD ${s}: rebuilt days not sent, ${why}`); continue; }
    for (const p of file.runs) if ((await send(p, p.generation_id)) === 'created') total.rebuilt++;
  }
  const ageH = newest === null ? null : Math.round((now - newest) / 36e5);
  if (ageH === null || ageH > maxAgeH) {
    stale.push(s);
    console.error(`STALE ${s}: newest collector run ${newest === null ? 'unknown' : new Date(newest).toISOString()}${ageH === null ? '' : ` (${ageH} h old)`}`);
  }
  for (const k of Object.keys(n)) total[k] += n[k];
  total.versions += commits.length;
  if (site) console.log(JSON.stringify({ site: s, versions: commits.length, ...n, newest_h: ageH, stale: stale.includes(s), rebuilt: total.rebuilt, held: held.includes(s), at: new Date().toISOString() }));
}
if (!site) console.log(JSON.stringify({ sites: bySite.size, ...total, stale, held, at: new Date().toISOString() }));
if (total.failed) process.exit(2);
