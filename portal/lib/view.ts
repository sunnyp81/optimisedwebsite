import { directPoints, METRIC_SOURCE } from './google';
import type { D1Database } from './types';

// Builds everything the portal screen needs for one property, from stored rows only.

type Point = { d: string } & Record<string, number | string>;
type GapRow = {
  page: string; name: string; missed: number; nq: number; q: string; qi: number | null; qp: number | null;
  headMissing: boolean; head: string; headImpr: number | null; headPos: number | null;
};

const DAY = 864e5;
const t = (d: string) => Date.parse(d + 'T00:00:00Z');
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export function nameFromUrl(url: string): string {
  try {
    const seg = new URL(url).pathname.split('/').filter(Boolean).pop();
    if (!seg) return 'Home';
    const s = decodeURIComponent(seg).replace(/[-_]+/g, ' ').trim();
    return s.charAt(0).toUpperCase() + s.slice(1);
  } catch {
    return url;
  }
}

function parse<T>(s: string | undefined | null): T | null {
  if (!s) return null;
  try {
    return JSON.parse(s) as T;
  } catch {
    return null;
  }
}

// Sites in address order. rec = 1 when the owner has uploaded records for it (the fuller view).
export async function listProperties(db: D1Database) {
  const r = await db
    .prepare("SELECT p.id, p.name, p.initials, EXISTS(SELECT 1 FROM import_run r WHERE r.property_id = p.id AND r.kind = 'records') AS rec FROM property p ORDER BY p.id")
    .all<{ id: string; name: string; initials: string; rec: number }>();
  return r.results;
}

// The newest diagnosis for a property. decision.ts uses the same query so a decision is tied to it.
export const LATEST_DIAGNOSIS =
  "SELECT external_id, generated_at, payload FROM import_run WHERE property_id = ? AND kind = 'diagnosis' ORDER BY generated_at DESC, id DESC LIMIT 1";

const isObj = (v: unknown): v is Record<string, any> => !!v && typeof v === 'object' && !Array.isArray(v);
// Stored JSON is read defensively: only real numbers and strings are used, never coerced.
const fnum = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const str = (v: unknown): string => (typeof v === 'string' ? v : '');

export async function buildView(db: D1Database, propertyId: string) {
  const prop = await db.prepare('SELECT id, name, initials FROM property WHERE id = ?').bind(propertyId).first<{ id: string; name: string; initials: string }>();
  if (!prop) return null;
  const [obs, diag, rec, evs, nDiag, reb, gDay, gSync, gLogin, gSite] = await db.batch([
    db.prepare('SELECT run_id, metric, as_of, value, status FROM observation WHERE property_id = ? ORDER BY as_of, run_id').bind(propertyId),
    db.prepare(LATEST_DIAGNOSIS).bind(propertyId),
    db.prepare("SELECT generated_at, received_at, payload FROM import_run WHERE property_id = ? AND kind = 'records' ORDER BY received_at DESC, id DESC LIMIT 1").bind(propertyId),
    db.prepare('SELECT decision_key, action, at FROM decision_event WHERE property_id = ? ORDER BY id').bind(propertyId),
    db.prepare("SELECT COUNT(*) AS n FROM import_run WHERE property_id = ? AND kind = 'diagnosis'").bind(propertyId),
    db.prepare("SELECT id FROM import_run WHERE property_id = ? AND kind = 'diagnosis' AND external_id LIKE 'rebuilt-%'").bind(propertyId),
    db.prepare('SELECT metric, d, value FROM google_day WHERE property_id = ?').bind(propertyId),
    db.prepare('SELECT source, from_d, to_d, tried_at, ok_at, error FROM google_sync WHERE property_id = ?').bind(propertyId),
    db.prepare("SELECT COUNT(*) AS n, SUM(CASE WHEN status = 'ok' THEN 1 ELSE 0 END) AS good FROM google_login"),
    db.prepare('SELECT ga4 FROM site_source WHERE property_id = ?').bind(propertyId),
  ]);

  // One point per collection date; a later run on the same date replaces an earlier one.
  // Days rebuilt after a missed run are marked, and never replace a run saved on the day.
  const rebuiltRuns = new Set((reb.results as { id: number }[]).map((r) => r.id));
  const byDate = new Map<string, Point>();
  const rebuiltPts = new Map<string, Point>();
  const status: Record<string, string> = {};
  for (const o of obs.results as { run_id: number; metric: string; as_of: string; value: number; status: string }[]) {
    if (rebuiltRuns.has(o.run_id)) {
      const r = rebuiltPts.get(o.as_of) || ({ d: o.as_of } as Point);
      r[o.metric] = o.value;
      rebuiltPts.set(o.as_of, r);
      continue;
    }
    const p = byDate.get(o.as_of) || ({ d: o.as_of } as Point);
    p[o.metric] = o.value;
    byDate.set(o.as_of, p);
    status[o.metric] = o.status;
  }
  const rebuiltDays: string[] = [];
  for (const [day, p] of rebuiltPts) if (!byDate.has(day)) { byDate.set(day, p); rebuiltDays.push(day); }
  rebuiltDays.sort();
  const ranges = (list: string[]): [string, string][] => {
    const out: [string, string][] = [];
    for (const day of list) {
      const r = out[out.length - 1];
      if (r && t(day) - t(r[1]) === DAY) r[1] = day;
      else out.push([day, day]);
    }
    return out;
  };
  const rebuilt = ranges(rebuiltDays);

  // Days still missing are worked out from the owner's own Google connection, where it covers them.
  // Saved and rebuilt runs always win. After the last run, days are only added once the collector is late.
  const runDays = [...byDate.keys()].sort();
  const firstRun = runDays[0], lastRun = runDays[runDays.length - 1];
  const lastRunPt = lastRun ? byDate.get(lastRun)! : null;
  let direct: [string, string][] = [];
  const cover = new Map<string, { from: string; to: string }>();
  const differs = new Set<string>();
  const completed: string[] = [];
  const fixes: [Point, string, number][] = [];
  const gs = gSync.results as { source: string; from_d: string | null; to_d: string | null; tried_at: number; ok_at: number | null; error: string | null }[];
  for (const c of gs) if (c.from_d && c.to_d) cover.set(c.source, { from: c.from_d, to: c.to_d });
  if (firstRun && lastRun && cover.size) {
    const today = iso(Date.now());
    const end = t(today) - t(lastRun) >= 2 * DAY ? today : lastRun;
    const want: string[] = [];
    for (let x = t(firstRun); x <= t(end); x += DAY) if (!byDate.has(iso(x))) want.push(iso(x));
    const daily = new Map<string, Map<string, number>>();
    for (const g of gDay.results as { metric: string; d: string; value: number }[]) {
      if (!daily.has(g.metric)) daily.set(g.metric, new Map());
      daily.get(g.metric)!.set(g.d, g.value);
    }
    const clk28 = typeof lastRunPt?.clk28 === 'number';
    // Google's figures are used only where they agree with the runs saved on the day. If they do not, the site is
    // probably set up under a different property in Google, and mixing the two would draw a false step in the chart.
    // The collector often runs before Google has delivered the newest day (sometimes two or three) and counts it as
    // zero, so a run also agrees when it equals Google's figure without those days.
    const real = runDays.filter((x) => !rebuiltDays.includes(x));
    const checks = [0, 1, 2, 3].map((late) => new Map(directPoints(real, daily, cover, clk28, late).map((p) => [p.d, p])));
    // For one run and figure: how many of the newest days were missing (0 to 3), or -1 when nothing fits.
    const missing = (day: string, metric: string): number | null => {
      const b = byDate.get(day)![metric];
      if (typeof b !== 'number' || typeof checks[0].get(day)?.[metric] !== 'number') return null;
      let best = -1, off = Infinity;
      checks.forEach((c, late) => {
        const a = c.get(day)![metric] as number, gap = Math.abs(a - b);
        if (gap <= Math.max(2, 0.05 * Math.max(a, b)) && gap < off) { best = late; off = gap; }
      });
      return best;
    };
    const filled = directPoints(want, daily, cover, clk28);
    const seen = new Set<string>();
    for (const metric of Object.keys(METRIC_SOURCE)) {
      let n = 0, same = 0, some = false;
      for (const day of real) {
        const m = missing(day, metric);
        if (m === null) continue;
        n++;
        if (m >= 0) same++;
        if ((byDate.get(day)![metric] as number) > 0) some = true;
      }
      if (!n) continue;
      seen.add(metric);
      // Runs of nothing but zeros prove little, so they only count while Google has next to nothing as well.
      const blank = !some && filled.some((p) => ((p[metric] as number) || 0) > 2);
      if (n < 3 || same < 0.8 * n || blank) differs.add(METRIC_SOURCE[metric]);
    }
    // One figure that disagrees rules out its whole source, which is what Data health says. A figure that could not be
    // compared at all is not used either.
    const agreed = (metric: string) => seen.has(metric) && !differs.has(METRIC_SOURCE[metric]);
    // A total saved before Google had every day is shown in full, only on days where that is what the numbers show.
    // The stored runs are not changed.
    for (const day of real) {
      const p = byDate.get(day)!;
      let short = false;
      for (const metric of ['clk28', 'clk7', 'imp7']) {
        if (!agreed(metric) || (missing(day, metric) ?? 0) < 1) continue;
        const a = checks[0].get(day)![metric] as number;
        if (a > (p[metric] as number)) { fixes.push([p, metric, a]); short = true; }
      }
      if (short) completed.push(day);
    }
    for (const [p, metric, a] of fixes) {
      p[metric] = a;
      if (metric === 'clk28' && typeof p.clk28_pct === 'number' && typeof p.clk28_prior === 'number' && p.clk28_prior > 0) p.clk28_pct = Math.round((a / p.clk28_prior - 1) * 1000) / 10;
    }
    const NOW = ['clk28', 'clk7', 'imp7', 'org28', 'ai28'];
    const pts: Point[] = [];
    for (const p of filled) {
      const kept = { d: p.d } as Point;
      for (const metric of Object.keys(METRIC_SOURCE)) if (agreed(metric) && typeof p[metric] === 'number') kept[metric] = p[metric] as number;
      // A day counts only with a current total on it, not just a comparison. After the last run it needs every total
      // that run had, so the headline figures never go blank or change window.
      const need = p.d > lastRun ? NOW.filter((k) => typeof lastRunPt![k] === 'number') : [];
      if (NOW.some((k) => typeof kept[k] === 'number') && need.every((k) => typeof kept[k] === 'number')) pts.push(kept);
    }
    for (const p of pts) byDate.set(p.d, p);
    direct = ranges(pts.map((p) => p.d));
  }
  const series = [...byDate.values()].sort((a, b) => (a.d < b.d ? -1 : 1));
  const gaps: [string, string][] = [];
  for (let i = 1; i < series.length; i++) {
    const a = t(series[i - 1].d), b = t(series[i].d);
    if (b - a > DAY) gaps.push([iso(a + DAY), iso(b - DAY)]);
  }
  const last = series[series.length - 1] || null;
  const first = series[0] || null;
  // The comparison for a 28-day total is the latest point at least 28 days earlier (windows do not overlap).
  const back = (metric: string) => {
    if (!last) return null;
    const lim = t(last.d) - 28 * DAY;
    for (let i = series.length - 1; i >= 0; i--) {
      if (t(series[i].d) <= lim && typeof series[i][metric] === 'number') return { v: series[i][metric] as number, d: series[i].d };
    }
    return null;
  };
  const val = (metric: string) => (last && typeof last[metric] === 'number' ? (last[metric] as number) : null);
  // Low-volume sites get 28-day click totals; busier ones only 7-day clicks, so the chart follows the latest run.
  const clkWin = last && typeof last.clk28 === 'number' ? 28 : 7;

  const dRow = diag.results[0] as { external_id: string; generated_at: string; payload: string } | undefined;
  const dParsed = parse<unknown>(dRow?.payload);
  const d: Record<string, any> = isObj(dParsed) ? dParsed : {};
  const rRow = rec.results[0] as { generated_at: string; received_at: string; payload: string } | undefined;
  const rParsed = parse<unknown>(rRow?.payload);
  const records: Record<string, any> | null = isObj(rParsed) ? rParsed : null;
  const names: Record<string, string> = records && isObj(records.pageNames) ? records.pageNames : {};

  // Rows that are not objects are skipped, so one bad row never breaks the screen.
  const gapRows: GapRow[] = (Array.isArray(d.signals?.content_gap?.value) ? d.signals.content_gap.value : [])
    .filter(isObj)
    .map((g: any): GapRow => {
      const unc = (Array.isArray(g.uncovered) ? g.uncovered : []).filter(isObj);
      const top = unc.slice().sort((a: any, b: any) => (fnum(b.impressions) ?? 0) - (fnum(a.impressions) ?? 0))[0] || {};
      const head = str(g.head_query);
      const headQ = head ? unc.find((u: any) => u.query === head) || null : null;
      const page = str(g.page);
      return {
        page,
        name: typeof names[page] === 'string' ? names[page] : nameFromUrl(page),
        missed: fnum(g.uncovered_impressions) ?? 0,
        nq: unc.length,
        q: str(top.query),
        qi: fnum(top.impressions),
        qp: fnum(top.position),
        headMissing: g.head_query_status === 'absent',
        head,
        headImpr: headQ ? fnum(headQ.impressions) : null,
        headPos: headQ ? fnum(headQ.position) : null,
      };
    })
    .filter((g: GapRow) => g.page)
    .sort((a: GapRow, b: GapRow) => b.missed - a.missed);

  const update = { active: d.update_calendar?.state === 'active', detail: str(d.update_calendar?.detail) };
  // The collector's chosen route, shown when the portal has no decision of its own to offer.
  const route = isObj(d.route) && str(d.route.route_id)
    ? { id: str(d.route.route_id).slice(0, 40), notes: str(d.route.notes).slice(0, 200) }
    : null;
  const lowVolume = d.signals?.trend?.low_volume === true;
  const events = (evs.results as { decision_key: string; action: string; at: string }[]).map((e) => ({ key: e.decision_key, action: e.action, at: e.at }));

  let decision: Record<string, unknown> | null = null;
  if (d.route?.route_id === 'content-gap' && gapRows.length) {
    const pick = gapRows.find((g) => g.headMissing && g.headImpr != null) || gapRows[0];
    let path = pick.page;
    try { path = new URL(pick.page).pathname; } catch { /* keep */ }
    const key = 'content-gap:' + path;
    const mine = events.filter((e) => e.key === key);
    const lastEv = mine[mine.length - 1];
    const state = !lastEv || lastEv.action === 'undo' ? 'open' : lastEv.action === 'approve' ? 'approved' : 'held';
    decision = {
      key, rev: dRow?.external_id || null, kind: 'content-gap', page: pick.page, name: pick.name, missed: pick.missed,
      head: pick.head, headImpr: pick.headImpr ?? pick.qi, headPos: pick.headPos ?? pick.qp, headMissing: pick.headMissing,
      biggest: pick.q, conf: lowVolume ? 2 : 3, lowVolume, proposalOnly: d.safety?.mutation_allowed === false,
      basedOn: lastRun || null, state, stateAt: lastEv && state !== 'open' ? lastEv.at : null,
    };
  }

  return {
    v: 1,
    today: new Date().toISOString().slice(0, 10),
    property: prop,
    feed: {
      runs: Number((nDiag.results[0] as { n: number } | undefined)?.n ?? 0),
      generatedAt: dRow?.generated_at || null,
      first: first?.d || null,
      last: last?.d || null,
      clkWin,
      series: series.map((p) => ({ d: p.d, clk: (clkWin === 28 ? p.clk28 : p.clk7) ?? null, ai: p.ai28 ?? null, imp: p.imp7 ?? null, org: p.org28 ?? null })),
      gaps,
      rebuilt,
      direct,
      completed: completed.length,
      lastRun: lastRun || null,
      sources: isObj(d.sources) ? d.sources : {},
      state: typeof d.state === 'string' ? d.state : null,
    },
    kpi: {
      clk: { v: val('clk28'), prior: val('clk28_prior'), low: status.clk28 === 'low_volume', pct: val('clk28_pct') },
      ai: { v: val('ai28'), cmp: back('ai28') },
      imp: { v: val('imp7'), prior: val('imp7_prior'), firstV: first && typeof first.imp7 === 'number' ? first.imp7 : null, firstD: first?.d || null },
      // Only a daily run can work out the average position, so it keeps the last run's figure and date.
      pos: { v: val('pos28') ?? (typeof lastRunPt?.pos28 === 'number' ? lastRunPt.pos28 : null), d: lastRun || null },
      wk: { last7: val('clk7'), base: val('clk7_base') },
      org: { v: val('org28'), engaged: val('org28_engaged'), prior: val('org28_prior') },
    },
    google: {
      logins: Number((gLogin.results[0] as { n: number } | undefined)?.n ?? 0),
      good: Number((gLogin.results[0] as { good: number | null } | undefined)?.good ?? 0),
      sources: gs.map((c) => ({ source: c.source, to: c.to_d, at: c.ok_at, error: c.error, differs: differs.has(c.source) })),
      // The page asks for a fresh read when a source has not been read in the last hour, or failed over five minutes ago.
      due: Number((gLogin.results[0] as { good: number | null } | undefined)?.good ?? 0) > 0
        && ['gsc', ...((gSite.results[0] as { ga4: string | null } | undefined)?.ga4 ? ['ga4'] : [])].some((x) => {
          const c = gs.find((y) => y.source === x);
          return !c || c.tried_at < Date.now() / 1000 - (c.error ? 300 : 3600);
        }),
    },
    update,
    route,
    gapsRows: gapRows,
    decision,
    events,
    records,
    recordsAt: rRow ? { asOf: rRow.generated_at.slice(0, 10), received: rRow.received_at } : null,
  };
}
