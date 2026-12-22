// Turns one daily collector diagnosis into stored observations.
// Missing values are skipped, never stored as zero.

export interface Observation {
  metric: string;
  source: string;
  win: string;
  status: string;
  value: number;
}

type Sig = { source?: string; status?: string; value?: unknown; window?: string; [k: string]: unknown };

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
// Text only from strings: JSON objects can carry a non-callable toString that makes String() throw.
const str = (v: unknown, d = ''): string => (typeof v === 'string' ? v : d);

// Strict ISO 8601 time with a zone, checked against the calendar, returned as canonical UTC
// (YYYY-MM-DDTHH:MM:SS.sssZ) so stored times sort correctly as text.
export function normaliseTime(s: unknown): string | null {
  if (typeof s !== 'string' || s.length > 40) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,9}))?)?(Z|([+-])(\d{2}):?(\d{2}))$/.exec(s);
  if (!m) return null;
  const [y, mo, d, h, mi, se] = [m[1], m[2], m[3], m[4], m[5], m[6] || '0'].map(Number);
  const ms = m[7] ? Number(m[7].slice(0, 3).padEnd(3, '0')) : 0;
  // Four-digit years only, kept well inside 2000-9998 so an offset cannot cross into a five-digit year
  // and Date.UTC never applies its two-digit-year rule.
  if (y < 2000 || y > 9998) return null;
  if (mo < 1 || mo > 12 || d < 1 || h > 23 || mi > 59 || se > 59) return null;
  const local = Date.UTC(y, mo - 1, d, h, mi, se, ms);
  if (new Date(local).getUTCDate() !== d) return null; // e.g. 30 February
  let off = 0;
  if (m[8] !== 'Z') {
    const oh = Number(m[10]), om = Number(m[11]);
    if (oh > 23 || om > 59) return null;
    off = (m[9] === '-' ? -1 : 1) * (oh * 60 + om);
  }
  const t = local - off * 60000;
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

export function validateDiagnosis(p: unknown, property: string): string | null {
  if (!isObj(p)) return 'payload must be an object';
  if (p.domain !== property) return 'domain does not match property';
  if (typeof p.generation_id !== 'string' || !/^[A-Za-z0-9_-]{6,80}$/.test(p.generation_id)) return 'missing generation_id';
  if (!normaliseTime(p.generated_at)) return 'missing or invalid generated_at';
  if (!isObj(p.signals)) return 'missing signals';
  // Shapes the portal view reads.
  const gap = (p.signals as Record<string, unknown>).content_gap;
  if (gap !== undefined && gap !== null) {
    if (!isObj(gap)) return 'content_gap must be an object';
    const rows = gap.value;
    if (rows !== undefined && rows !== null) {
      if (!Array.isArray(rows)) return 'content_gap.value must be a list';
      for (const r of rows) {
        if (!isObj(r) || typeof r.page !== 'string') return 'content_gap rows must be objects with a page';
        if (r.uncovered !== undefined && r.uncovered !== null && (!Array.isArray(r.uncovered) || !r.uncovered.every(isObj))) return 'content_gap uncovered must be a list of objects';
      }
    }
  }
  for (const k of ['route', 'update_calendar', 'sources', 'safety']) {
    if (p[k] !== undefined && p[k] !== null && !isObj(p[k])) return k + ' must be an object';
  }
  return null;
}

export function observationsFrom(p: Record<string, unknown>): Observation[] {
  const s = (p.signals || {}) as Record<string, Sig>;
  const out: Observation[] = [];
  const add = (metric: string, sig: Sig | undefined, value: unknown, win: string, status?: string) => {
    const v = num(value);
    if (v === null || !sig) return;
    if (typeof sig !== 'object') return;
    out.push({ metric, source: str(sig.source), win, status: status || str(sig.status, 'known') || 'known', value: v });
  };
  const trend = s.trend as (Sig & { clicks?: { cur?: unknown; prior?: unknown }; low_volume?: boolean }) | undefined;
  const lowVol = trend?.low_volume ? 'low_volume' : undefined;
  add('clk28', trend, trend?.clicks?.cur, '28d', lowVol);
  add('clk28_prior', trend, trend?.clicks?.prior, 'prior 28d', lowVol);
  // Busier sites get a percentage change instead of 28-day totals.
  if (trend?.status === 'known') add('clk28_pct', trend, trend.change_pct, '28d vs prior 28d');
  if (s.ai_referrals?.status !== 'unknown') add('ai28', s.ai_referrals, s.ai_referrals?.value, '28d');
  const cliff = (s.cliff?.value || {}) as { last7?: unknown; prior7?: unknown };
  add('imp7', s.cliff, cliff.last7, '7d');
  add('imp7_prior', s.cliff, cliff.prior7, 'prior 7d');
  if (s.avg_position?.status !== 'unknown') add('pos28', s.avg_position, s.avg_position?.value, str(s.avg_position?.window, '28d') || '28d');
  const halt = (s.halt?.value || {}) as { last7?: unknown; baseline?: unknown };
  add('clk7', s.halt, halt.last7, '7d');
  add('clk7_base', s.halt, halt.baseline, 'typical 7d');
  const org = (s.organic_sessions?.value || {}) as { sessions?: unknown; engaged?: unknown; prior_sessions?: unknown };
  add('org28', s.organic_sessions, org.sessions, '28d');
  add('org28_engaged', s.organic_sessions, org.engaged, '28d');
  add('org28_prior', s.organic_sessions, org.prior_sessions, 'prior 28d');
  return out;
}
