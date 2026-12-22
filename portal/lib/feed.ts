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

export function isoDate(s: unknown): string | null {
  if (typeof s !== 'string') return null;
  const m = /^(\d{4}-\d{2}-\d{2})T\d{2}:\d{2}/.exec(s);
  return m ? m[1] : null;
}

export function validateDiagnosis(p: unknown, property: string): string | null {
  if (!p || typeof p !== 'object') return 'payload must be an object';
  const d = p as Record<string, unknown>;
  if (d.domain !== property) return 'domain does not match property';
  if (typeof d.generation_id !== 'string' || !/^[A-Za-z0-9_-]{6,80}$/.test(d.generation_id)) return 'missing generation_id';
  if (!isoDate(d.generated_at)) return 'missing generated_at';
  if (!d.signals || typeof d.signals !== 'object') return 'missing signals';
  return null;
}

export function observationsFrom(p: Record<string, unknown>): Observation[] {
  const s = (p.signals || {}) as Record<string, Sig>;
  const out: Observation[] = [];
  const add = (metric: string, sig: Sig | undefined, value: unknown, win: string, status?: string) => {
    const v = num(value);
    if (v === null || !sig) return;
    out.push({ metric, source: String(sig.source || ''), win, status: status || String(sig.status || 'known'), value: v });
  };
  const trend = s.trend as (Sig & { clicks?: { cur?: unknown; prior?: unknown }; low_volume?: boolean }) | undefined;
  const lowVol = trend?.low_volume ? 'low_volume' : undefined;
  add('clk28', trend, trend?.clicks?.cur, '28d', lowVol);
  add('clk28_prior', trend, trend?.clicks?.prior, 'prior 28d', lowVol);
  if (s.ai_referrals?.status !== 'unknown') add('ai28', s.ai_referrals, s.ai_referrals?.value, '28d');
  const cliff = (s.cliff?.value || {}) as { last7?: unknown; prior7?: unknown };
  add('imp7', s.cliff, cliff.last7, '7d');
  add('imp7_prior', s.cliff, cliff.prior7, 'prior 7d');
  if (s.avg_position?.status !== 'unknown') add('pos28', s.avg_position, s.avg_position?.value, String(s.avg_position?.window || '28d'));
  const halt = (s.halt?.value || {}) as { last7?: unknown; baseline?: unknown };
  add('clk7', s.halt, halt.last7, '7d');
  add('clk7_base', s.halt, halt.baseline, 'typical 7d');
  const org = (s.organic_sessions?.value || {}) as { sessions?: unknown; engaged?: unknown; prior_sessions?: unknown };
  add('org28', s.organic_sessions, org.sessions, '28d');
  add('org28_engaged', s.organic_sessions, org.engaged, '28d');
  add('org28_prior', s.organic_sessions, org.prior_sessions, 'prior 28d');
  return out;
}
