import { b64url, randomToken, sha256Hex } from './crypto';
import { seal, sealReady, unseal } from './seal';
import type { D1Database, Env } from './types';

// The owner's read-only Google connection: sign-in, and daily figures from Search Console and Analytics.
// Only the two read-only permissions below are ever asked for, so nothing in Google can be changed from here.
export const SCOPE_GSC = 'https://www.googleapis.com/auth/webmasters.readonly';
export const SCOPE_GA4 = 'https://www.googleapis.com/auth/analytics.readonly';
const SCOPES = ['openid', SCOPE_GSC, SCOPE_GA4];

const DAY = 864e5;
const LAG = 2; // days; the daily collector uses the same settled window
const FRESH = 3600; // seconds before a site is read again
const RETRY = 300; // seconds before a failed read is tried again
const RECENT = 10; // days re-read each time, because Google still adjusts recent days
const TIMEOUT = 9000;
const MAX_DAYS = 540; // furthest back a site is read, well inside the 1,000 rows asked for

const nowS = () => Math.floor(Date.now() / 1000);
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const ms = (d: string) => Date.parse(d + 'T00:00:00Z');
const addD = (d: string, n: number) => iso(ms(d) + n * DAY);

// Same list the daily collector uses for visits from AI tools.
const AI_SOURCES = ['chatgpt.com', 'chat.openai.com', 'perplexity.ai', 'copilot.microsoft.com', 'claude.ai', 'gemini.google.com', 'bing.com/chat', 'openai.com', 'you.com', 'phind.com'];

export class GoogleError extends Error {
  constructor(public code: string) {
    super(code);
  }
}

interface Hosts { auth: string; token: string; revoke: string; gsc: string; ga4: string }

// Tests on this machine can point at a stand-in for Google. It must itself be on localhost, which a live Worker cannot reach,
// so this setting can never send a secret to another address. On any other host it is ignored.
export function hosts(env: Env, requestUrl: string): Hosts {
  const h = new URL(requestUrl).hostname;
  const t = env.PORTAL_GOOGLE_TEST;
  if (t && /^http:\/\/localhost:\d{2,5}$/.test(t) && (h === '127.0.0.1' || h === 'localhost')) return { auth: t + '/auth', token: t + '/token', revoke: t + '/revoke', gsc: t + '/gsc', ga4: t + '/ga4' };
  return {
    auth: 'https://accounts.google.com/o/oauth2/v2/auth',
    token: 'https://oauth2.googleapis.com/token',
    revoke: 'https://oauth2.googleapis.com/revoke',
    gsc: 'https://searchconsole.googleapis.com/webmasters/v3',
    ga4: 'https://analyticsdata.googleapis.com/v1beta',
  };
}

export const redirectUri = (requestUrl: string) => new URL('/portal/google/back', requestUrl).href;

/* ---------- app details ---------- */
export const CLIENT_ID = /^[0-9]{6,20}-[a-z0-9]{10,64}\.apps\.googleusercontent\.com$/;
export const CLIENT_SECRET = /^[A-Za-z0-9_-]{20,80}$/;

export async function appInfo(db: D1Database): Promise<{ clientId: string } | null> {
  const r = await db.prepare('SELECT client_id FROM google_app WHERE id = 1').first<{ client_id: string }>();
  return r ? { clientId: r.client_id } : null;
}

export async function saveApp(env: Env, db: D1Database, clientId: string, secret: string): Promise<void> {
  const sealed = await seal(env.PORTAL_SEAL_KEY, 'google_app:' + clientId, secret);
  const old = await appInfo(db);
  const steps = [
    db.prepare('INSERT INTO google_app (id, client_id, secret, updated_at) VALUES (1, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET client_id = excluded.client_id, secret = excluded.secret, updated_at = excluded.updated_at').bind(clientId, sealed, nowS()),
    db.prepare('DELETE FROM google_state'),
  ];
  // Sign-ins belong to the app that made them, so a different app starts clean.
  if (old && old.clientId !== clientId) steps.push(db.prepare('DELETE FROM google_login'), db.prepare('UPDATE google_sync SET login_id = NULL'));
  await db.batch(steps);
}

async function app(env: Env, db: D1Database): Promise<{ id: string; secret: string }> {
  const r = await db.prepare('SELECT client_id, secret FROM google_app WHERE id = 1').first<{ client_id: string; secret: string }>();
  if (!r) throw new GoogleError('no_app');
  // It only fails to open if the encryption key has changed, and saving the details again puts that right.
  const secret = await unseal(env.PORTAL_SEAL_KEY, 'google_app:' + r.client_id, r.secret).catch(() => { throw new GoogleError('bad_client'); });
  return { id: r.client_id, secret };
}

/* ---------- sign-in ---------- */
export async function startUrl(env: Env, db: D1Database, requestUrl: string, sessionHash: string): Promise<string> {
  const a = await appInfo(db);
  if (!a || !sealReady(env.PORTAL_SEAL_KEY)) throw new GoogleError('no_app');
  const state = randomToken(32), verifier = randomToken(48);
  const challenge = b64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
  const t = nowS();
  await db.batch([
    db.prepare('DELETE FROM google_state WHERE expires_at < ?').bind(t),
    db.prepare('INSERT INTO google_state (state_hash, session_hash, verifier, expires_at) VALUES (?, ?, ?, ?)').bind(await sha256Hex('owp-gs:' + state), sessionHash, verifier, t + 600),
  ]);
  const u = new URL(hosts(env, requestUrl).auth);
  u.search = new URLSearchParams({
    client_id: a.clientId, redirect_uri: redirectUri(requestUrl), response_type: 'code', scope: SCOPES.join(' '), state,
    code_challenge: challenge, code_challenge_method: 'S256', access_type: 'offline', prompt: 'select_account consent',
  }).toString();
  return u.href;
}

async function post(url: string, form: Record<string, string>): Promise<{ status: number; body: Record<string, unknown> }> {
  let r: Response;
  try {
    r = await fetch(url, { method: 'POST', body: new URLSearchParams(form), redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT) });
  } catch {
    throw new GoogleError('no_answer');
  }
  const body = (await r.json().catch(() => ({}))) as Record<string, unknown>;
  return { status: r.status, body: body && typeof body === 'object' ? body : {} };
}

export async function revoke(env: Env, requestUrl: string, token: string): Promise<void> {
  await post(hosts(env, requestUrl).revoke, { token }).catch(() => undefined);
}

// Finishes the sign-in. The state must have been made by this same portal session, and works once.
export async function finishSignIn(env: Env, db: D1Database, requestUrl: string, sessionHash: string, code: string, state: string): Promise<void> {
  const st = await db
    .prepare('DELETE FROM google_state WHERE state_hash = ? AND session_hash = ? AND expires_at > ? RETURNING verifier')
    .bind(await sha256Hex('owp-gs:' + state), sessionHash, nowS())
    .first<{ verifier: string }>();
  if (!st) throw new GoogleError('bad_state');
  const a = await app(env, db);
  const { status, body } = await post(hosts(env, requestUrl).token, {
    grant_type: 'authorization_code', code, client_id: a.id, client_secret: a.secret, redirect_uri: redirectUri(requestUrl), code_verifier: st.verifier,
  });
  if (status !== 200) throw new GoogleError(body.error === 'invalid_client' ? 'bad_client' : 'refused');
  const refresh = typeof body.refresh_token === 'string' ? body.refresh_token : '';
  const access = typeof body.access_token === 'string' ? body.access_token : '';
  const granted = new Set(String(typeof body.scope === 'string' ? body.scope : '').split(' '));
  // The ID token comes straight from Google over TLS, so its account number can be used as it is. The email is never asked for.
  let sub = '';
  try {
    const p = String(body.id_token).split('.')[1];
    const c = JSON.parse(atob(p.replace(/-/g, '+').replace(/_/g, '/')));
    if (typeof c.sub === 'string' && c.aud === a.id && /^(https:\/\/)?accounts\.google\.com$/.test(c.iss)) sub = c.sub;
  } catch { /* handled below */ }
  if (!sub || !refresh || !access) throw new GoogleError('refused');
  const id = (await sha256Hex('owp-g:' + sub)).slice(0, 24);
  if (!granted.has(SCOPE_GSC) || !granted.has(SCOPE_GA4)) {
    // Cancelling at Google ends every sign-in of that account, so it is only done when none is saved here.
    const have = await db.prepare('SELECT 1 AS x FROM google_login WHERE id = ?').bind(id).first();
    if (!have) await revoke(env, requestUrl, refresh);
    throw new GoogleError('missing_permission');
  }
  const sites = await listSites(env, requestUrl, access);
  const sealed = await seal(env.PORTAL_SEAL_KEY, 'google_login:' + id, refresh);
  const [saved] = await db.batch([
    // Nothing is saved if the app details were changed while this sign-in was on its way.
    db
      .prepare(`INSERT INTO google_login (id, n, refresh, sites, connected_at, status)
        SELECT ?, (SELECT COALESCE(MAX(n), 0) + 1 FROM google_login), ?, ?, ?, 'ok' WHERE EXISTS (SELECT 1 FROM google_app WHERE id = 1 AND client_id = ?)
        ON CONFLICT(id) DO UPDATE SET refresh = excluded.refresh, sites = excluded.sites, connected_at = excluded.connected_at, status = 'ok'`)
      .bind(id, sealed, JSON.stringify(sites), nowS(), a.id),
    // Every site may be readable now, so let each be tried again at once.
    db.prepare('UPDATE google_sync SET tried_at = 0 WHERE error IS NOT NULL'),
  ]);
  if (!Number(saved.meta?.changes || 0)) {
    await revoke(env, requestUrl, refresh);
    throw new GoogleError('bad_state');
  }
}

export async function removeLogin(env: Env, db: D1Database, requestUrl: string, id: string): Promise<void> {
  const r = await db.prepare('SELECT refresh FROM google_login WHERE id = ?').bind(id).first<{ refresh: string }>();
  if (!r) return;
  await db.batch([db.prepare('DELETE FROM google_login WHERE id = ?').bind(id), db.prepare('UPDATE google_sync SET login_id = NULL WHERE login_id = ?').bind(id)]);
  const token = await unseal(env.PORTAL_SEAL_KEY, 'google_login:' + id, r.refresh).catch(() => '');
  if (token) await revoke(env, requestUrl, token);
}

/* ---------- reading ---------- */
interface Login { id: string; n: number; refresh: string; sites: string; status: string }

const held = new Map<string, { token: string; until: number }>();

async function accessToken(env: Env, db: D1Database, requestUrl: string, l: Login): Promise<string> {
  const key = l.id + ':' + (await sha256Hex(l.refresh)).slice(0, 12);
  const h = held.get(key);
  if (h && h.until > nowS()) return h.token;
  const a = await app(env, db);
  const refresh = await unseal(env.PORTAL_SEAL_KEY, 'google_login:' + l.id, l.refresh).catch(() => { throw new GoogleError('expired'); });
  const { status, body } = await post(hosts(env, requestUrl).token, { grant_type: 'refresh_token', refresh_token: refresh, client_id: a.id, client_secret: a.secret });
  if (status !== 200 || typeof body.access_token !== 'string') {
    if (body.error === 'invalid_grant') {
      await db.prepare("UPDATE google_login SET status = 'expired' WHERE id = ? AND refresh = ?").bind(l.id, l.refresh).run();
      throw new GoogleError('expired');
    }
    throw new GoogleError(body.error === 'invalid_client' ? 'bad_client' : 'no_answer');
  }
  const life = typeof body.expires_in === 'number' ? body.expires_in : 0;
  for (const [k, v] of held) if (v.until <= nowS()) held.delete(k);
  if (life > 120) held.set(key, { token: body.access_token, until: nowS() + life - 60 });
  return body.access_token;
}

async function call(url: string, token: string, body?: unknown): Promise<Record<string, any>> {
  let r: Response;
  try {
    r = await fetch(url, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { Authorization: 'Bearer ' + token, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body), redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT),
    });
  } catch {
    throw new GoogleError('no_answer');
  }
  const j = (await r.json().catch(() => null)) as Record<string, any> | null;
  if (r.status === 200 && j && typeof j === 'object') return j;
  const why = JSON.stringify(j?.error ?? '').slice(0, 2000);
  if (/SERVICE_DISABLED|accessNotConfigured|has not been used in project/.test(why)) throw new GoogleError('api_off');
  if (r.status === 403 || r.status === 404) throw new GoogleError('no_access');
  throw new GoogleError(r.status === 401 ? 'expired' : r.status === 429 ? 'busy' : 'no_answer');
}

async function listSites(env: Env, requestUrl: string, token: string): Promise<string[]> {
  const j = await call(hosts(env, requestUrl).gsc + '/sites', token);
  return (Array.isArray(j.siteEntry) ? j.siteEntry : [])
    .filter((s: any) => typeof s?.siteUrl === 'string' && s.permissionLevel !== 'siteUnverifiedUser')
    .map((s: any) => s.siteUrl as string)
    .slice(0, 1000);
}

// The whole-domain property first, then the plain and www addresses.
export function pickSite(domain: string, sites: string[]): string | null {
  for (const c of [`sc-domain:${domain}`, `https://${domain}/`, `https://www.${domain}/`, `http://${domain}/`, `http://www.${domain}/`]) if (sites.includes(c)) return c;
  return null;
}

type Daily = Map<string, number>;
// A reply that is not shaped as expected is refused whole, so a missing number never becomes a zero.
const num = (v: unknown): number => {
  const n = typeof v === 'number' || (typeof v === 'string' && v !== '') ? Number(v) : NaN;
  if (!Number.isFinite(n) || n < 0) throw new GoogleError('no_answer');
  return n;
};
const list = (v: unknown): any[] => {
  if (v === undefined) return [];
  if (!Array.isArray(v)) throw new GoogleError('no_answer');
  return v;
};
const dayIn = (d: unknown, from: string, to: string): string => {
  if (typeof d !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(d) || d < from || d > to) throw new GoogleError('no_answer');
  return d;
};

async function gscDaily(h: Hosts, token: string, site: string, from: string, to: string): Promise<{ clk: Daily; imp: Daily }> {
  const j = await call(`${h.gsc}/sites/${encodeURIComponent(site)}/searchAnalytics/query`, token, { startDate: from, endDate: to, dimensions: ['date'], rowLimit: 1000 });
  const clk: Daily = new Map(), imp: Daily = new Map();
  for (const r of list(j.rows)) {
    const d = dayIn(r?.keys?.[0], from, to);
    clk.set(d, num(r.clicks));
    imp.set(d, num(r.impressions));
  }
  return { clk, imp };
}

async function ga4Daily(h: Hosts, token: string, prop: string, from: string, to: string): Promise<{ org: Daily; ai: Daily; all: Daily }> {
  const base = { dateRanges: [{ startDate: from, endDate: to }], dimensions: [{ name: 'date' }], metrics: [{ name: 'sessions' }], limit: '1000' };
  const j = await call(`${h.ga4}/properties/${prop}:batchRunReports`, token, {
    requests: [
      base,
      { ...base, dimensionFilter: { filter: { fieldName: 'sessionDefaultChannelGroup', stringFilter: { matchType: 'EXACT', value: 'Organic Search' } } } },
      { ...base, dimensionFilter: { orGroup: { expressions: AI_SOURCES.map((v) => ({ filter: { fieldName: 'sessionSource', stringFilter: { matchType: 'CONTAINS', value: v, caseSensitive: false } } })) } } },
    ],
  });
  if (!Array.isArray(j.reports) || j.reports.length !== 3) throw new GoogleError('no_answer');
  const read = (rep: any): Daily => {
    // Google names the columns even when a report has no rows, so a report without them is not a real "nothing".
    const named = rep?.dimensionHeaders?.[0]?.name === 'date' && rep?.metricHeaders?.[0]?.name === 'sessions';
    const m: Daily = new Map(), rows = named ? list(rep.rows) : null;
    if (!rows || (Number(rep.rowCount) || 0) > rows.length) throw new GoogleError('no_answer');
    for (const r of rows) {
      const d = String(r?.dimensionValues?.[0]?.value);
      m.set(dayIn(`${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6)}`, from, to), num(r?.metricValues?.[0]?.value));
    }
    return m;
  };
  return { all: read(j.reports[0]), org: read(j.reports[1]), ai: read(j.reports[2]) };
}

export interface SourceState { ok: boolean; error: string | null; to: string | null }

// Reads one site from Google if it is due. Returns true when anything was stored.
export async function syncSite(env: Env, db: D1Database, requestUrl: string, property: string): Promise<boolean> {
  const [lr, sr, fr, yr] = await db.batch([
    db.prepare("SELECT id, n, refresh, sites, status FROM google_login WHERE status = 'ok' ORDER BY n"),
    db.prepare('SELECT ga4 FROM site_source WHERE property_id = ?').bind(property),
    db.prepare('SELECT MIN(as_of) AS first FROM observation WHERE property_id = ?').bind(property),
    db.prepare('SELECT source, login_id, prop, from_d, to_d FROM google_sync WHERE property_id = ?').bind(property),
  ]);
  const logins = lr.results as Login[];
  if (!logins.length) return false;
  const mapped = (sr.results[0] as { ga4: string | null } | undefined)?.ga4 || '';
  const ga4 = /^\d{3,15}$/.test(mapped) ? mapped : null;
  const first = (fr.results[0] as { first: string | null } | undefined)?.first || iso(Date.now());
  const prev = new Map((yr.results as { source: string; login_id: string | null; prop: string | null; from_d: string | null; to_d: string | null }[]).map((r) => [r.source, r]));
  const settled = addD(iso(Date.now()), -LAG);
  // 28 days before the first run, and the 28 before those, plus the two settling days.
  const wanted = addD(first, -(56 + LAG)), oldest = addD(settled, -MAX_DAYS);
  const start = wanted > oldest ? wanted : oldest;
  const h = hosts(env, requestUrl);
  let stored = false;

  for (const source of ['gsc', 'ga4'] as const) {
    if (source === 'ga4' && !ga4) continue;
    const t = nowS();
    // Booked in one statement, so two open tabs do not read the same site twice.
    const due = await db
      .prepare(`INSERT INTO google_sync (property_id, source, tried_at) VALUES (?, ?, ?)
        ON CONFLICT(property_id, source) DO UPDATE SET tried_at = excluded.tried_at
        WHERE (google_sync.error IS NULL AND google_sync.tried_at < ?) OR (google_sync.error IS NOT NULL AND google_sync.tried_at < ?)`)
      .bind(property, source, t, t - FRESH, t - RETRY)
      .run();
    if (!Number(due.meta?.changes || 0)) continue;
    const p = prev.get(source);
    const order = [...logins].sort((a, b) => Number(b.id === p?.login_id) - Number(a.id === p?.login_id) || a.n - b.n);
    let error = 'no_access', empty = false;
    for (const l of order) {
      const gprop = source === 'gsc' ? pickSite(property, safeList(l.sites)) : ga4;
      if (!gprop) continue;
      try {
        const token = await accessToken(env, db, requestUrl, l);
        // Only recent days are read again, unless the figures would come from a different property in Google.
        const covered = p && p.prop === gprop && p.from_d && p.to_d && p.from_d <= start;
        const from = covered ? (addD(p!.to_d!, -RECENT) > start ? addD(p!.to_d!, -RECENT) : start) : start;
        let sets: [string, Daily][], seen: Daily;
        if (source === 'gsc') {
          const g = await gscDaily(h, token, gprop, from, settled);
          sets = [['clk', g.clk], ['imp', g.imp]];
          seen = g.imp;
        } else {
          const g = await ga4Daily(h, token, gprop, from, settled);
          sets = [['org', g.org], ['ai', g.ai]];
          seen = g.all;
        }
        // Google leaves out days with nothing on them. Days after its newest day are not in yet, so they stay unknown, never zero.
        const newest = [...seen.keys()].sort().pop() || null;
        const read = newest;
        if (!read) {
          // An empty reply changes nothing that is stored, so it can neither clear figures nor turn them into zeros.
          // Another login may see more, so the rest are still tried.
          empty = true;
          continue;
        }
        // Coverage never shrinks.
        const to = covered && read < p!.to_d! ? p!.to_d! : read;
        const rows: unknown[][] = [];
        for (const [metric, m] of sets) for (let d = from; d <= read; d = addD(d, 1)) rows.push([metric, d, m.get(d) ?? 0]);
        // One JSON list per statement keeps this inside D1's limits. All or nothing, and nothing if the login was removed meanwhile.
        const still = 'EXISTS (SELECT 1 FROM google_login WHERE id = ? AND refresh = ?)';
        const done = await db.batch([
          ...(covered ? [] : [db.prepare(`DELETE FROM google_day WHERE property_id = ? AND metric IN (${sets.map(() => '?').join(',')}) AND ${still}`).bind(property, ...sets.map((s) => s[0]), l.id, l.refresh)]),
          db.prepare(`INSERT OR REPLACE INTO google_day (property_id, metric, d, value) SELECT ?, json_extract(value, '$[0]'), json_extract(value, '$[1]'), json_extract(value, '$[2]') FROM json_each(?) WHERE ${still}`).bind(property, JSON.stringify(rows), l.id, l.refresh),
          db.prepare(`UPDATE google_sync SET login_id = ?, prop = ?, from_d = ?, to_d = ?, ok_at = ?, error = NULL WHERE property_id = ? AND source = ? AND ${still}`).bind(l.id, gprop, start, to, nowS(), property, source, l.id, l.refresh),
        ]);
        if (Number(done[done.length - 1].meta?.changes || 0)) stored = true;
        error = '';
        break;
      } catch (e) {
        if (!(e instanceof GoogleError)) throw e;
        // A login that simply cannot see this site says less than a real problem with one that can.
        if (e.code !== 'no_access' || error === 'no_access') error = e.code;
      }
    }
    if (error === 'no_access' && empty) await db.prepare('UPDATE google_sync SET error = NULL WHERE property_id = ? AND source = ?').bind(property, source).run();
    else if (error) await db.prepare('UPDATE google_sync SET error = ? WHERE property_id = ? AND source = ?').bind(error, property, source).run();
  }
  return stored;
}

function safeList(s: string): string[] {
  try {
    const v = JSON.parse(s);
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

/* ---------- what the screens need ---------- */
export async function status(db: D1Database) {
  const [a, l, s] = await db.batch([
    db.prepare('SELECT client_id FROM google_app WHERE id = 1'),
    db.prepare('SELECT id, n, sites, connected_at, status FROM google_login ORDER BY n'),
    db.prepare('SELECT p.id, p.name, x.ga4, g.error AS gsc_error, g.ok_at AS gsc_ok, g.to_d AS gsc_to, a.error AS ga4_error, a.ok_at AS ga4_ok, a.to_d AS ga4_to FROM property p LEFT JOIN site_source x ON x.property_id = p.id LEFT JOIN google_sync g ON g.property_id = p.id AND g.source = \'gsc\' LEFT JOIN google_sync a ON a.property_id = p.id AND a.source = \'ga4\' ORDER BY p.id'),
  ]);
  return {
    clientId: (a.results[0] as { client_id: string } | undefined)?.client_id || null,
    logins: (l.results as { id: string; n: number; sites: string; connected_at: number; status: string }[]).map((x) => ({ id: x.id, n: x.n, sites: safeList(x.sites).length, at: x.connected_at, status: x.status })),
    sites: s.results as { id: string; name: string; ga4: string | null; gsc_error: string | null; gsc_ok: number | null; gsc_to: string | null; ga4_error: string | null; ga4_ok: number | null; ga4_to: string | null }[],
  };
}

// Every figure that can be worked out from Google's daily numbers, and where it comes from.
export const METRIC_SOURCE: Record<string, 'gsc' | 'ga4'> = {
  clk28: 'gsc', clk28_prior: 'gsc', clk7: 'gsc', clk7_base: 'gsc', imp7: 'gsc', imp7_prior: 'gsc', org28: 'ga4', org28_prior: 'ga4', ai28: 'ga4',
};

export type DirectPoint = { d: string } & Record<string, number | string>;

// Rolling totals for the asked days from Google's own daily figures, with the collector's windows:
// a run on day D covers the days up to D minus 2. A day whose window is not fully read is left out.
// late: leave the newest N days of each current Search Console window at zero, which is what the collector
// stores when it runs before Google has delivered them.
export function directPoints(days: string[], daily: Map<string, Daily>, cover: Map<string, { from: string; to: string }>, clk28: boolean, late = 0): DirectPoint[] {
  const out: DirectPoint[] = [];
  // Running totals per figure, so any window is one subtraction however long the history gets.
  const no = (d: string) => Math.round(ms(d) / DAY);
  const run = new Map<string, { from: number; to: number; total: number[] }>();
  for (const [metric, src] of [['clk', 'gsc'], ['imp', 'gsc'], ['org', 'ga4'], ['ai', 'ga4']]) {
    const c = cover.get(src), m = daily.get(metric);
    if (!c || !m) continue;
    const from = no(c.from), to = no(c.to), each = new Array<number>(Math.max(0, to - from + 1)).fill(0), total = [0];
    for (const [d, v] of m) { const i = no(d) - from; if (i >= 0 && i < each.length) each[i] = v; }
    for (const v of each) total.push(total[total.length - 1] + v);
    run.set(metric, { from, to, total });
  }
  const sum = (metric: string, end: number, n: number, skip = 0): number | null => {
    const r = run.get(metric), start = end - n + 1;
    if (!r || start < r.from || end > r.to) return null;
    return r.total[end - skip - r.from + 1] - r.total[start - r.from];
  };
  for (const d of days) {
    const end = no(d) - LAG, p: DirectPoint = { d };
    const put = (k: string, v: number | null) => { if (v !== null) p[k] = v; };
    if (clk28) {
      put('clk28', sum('clk', end, 28, late));
      put('clk28_prior', sum('clk', end - 28, 28));
    }
    put('clk7', sum('clk', end, 7, late));
    put('clk7_base', sum('clk', end - 15, 7));
    put('imp7', sum('imp', end, 7, late));
    put('imp7_prior', sum('imp', end - 7, 7));
    put('org28', sum('org', end, 28));
    put('org28_prior', sum('org', end - 28, 28));
    put('ai28', sum('ai', end, 28));
    if (Object.keys(p).length > 1) out.push(p);
  }
  return out;
}
