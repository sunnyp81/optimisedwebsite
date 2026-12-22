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
  const [obs, diag, rec, evs, nDiag, reb] = await db.batch([
    db.prepare('SELECT run_id, metric, as_of, value, status FROM observation WHERE property_id = ? ORDER BY as_of, run_id').bind(propertyId),
    db.prepare(LATEST_DIAGNOSIS).bind(propertyId),
    db.prepare("SELECT generated_at, received_at, payload FROM import_run WHERE property_id = ? AND kind = 'records' ORDER BY received_at DESC, id DESC LIMIT 1").bind(propertyId),
    db.prepare('SELECT decision_key, action, at FROM decision_event WHERE property_id = ? ORDER BY id').bind(propertyId),
    db.prepare("SELECT COUNT(*) AS n FROM import_run WHERE property_id = ? AND kind = 'diagnosis'").bind(propertyId),
    db.prepare("SELECT id FROM import_run WHERE property_id = ? AND kind = 'diagnosis' AND external_id LIKE 'rebuilt-%'").bind(propertyId),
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
  const rebuilt: [string, string][] = [];
  for (const day of rebuiltDays) {
    const r = rebuilt[rebuilt.length - 1];
    if (r && t(day) - t(r[1]) === DAY) r[1] = day;
    else rebuilt.push([day, day]);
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
      basedOn: last?.d || null, state, stateAt: lastEv && state !== 'open' ? lastEv.at : null,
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
      sources: isObj(d.sources) ? d.sources : {},
      state: typeof d.state === 'string' ? d.state : null,
    },
    kpi: {
      clk: { v: val('clk28'), prior: val('clk28_prior'), low: status.clk28 === 'low_volume', pct: val('clk28_pct') },
      ai: { v: val('ai28'), cmp: back('ai28') },
      imp: { v: val('imp7'), prior: val('imp7_prior'), firstV: first && typeof first.imp7 === 'number' ? first.imp7 : null, firstD: first?.d || null },
      pos: { v: val('pos28') },
      wk: { last7: val('clk7'), base: val('clk7_base') },
      org: { v: val('org28'), engaged: val('org28_engaged'), prior: val('org28_prior') },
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
