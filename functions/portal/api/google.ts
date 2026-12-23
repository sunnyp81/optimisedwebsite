import { syncSite } from '../../../portal/lib/google';
import { isObject, json, readJson, sameOrigin } from '../../../portal/lib/http';
import type { Ctx } from '../../../portal/lib/types';

// Reads one site from Google if it is due (at most hourly), and says how each source is doing.
export const onRequestPost = async ({ request, env }: Ctx) => {
  if (!sameOrigin(request)) return json({ error: 'forbidden' }, 403);
  let body: unknown;
  try {
    body = await readJson(request, 1024);
  } catch {
    return json({ error: 'bad_request' }, 400);
  }
  const p = isObject(body) && typeof body.p === 'string' ? body.p : '';
  const db = env.PORTAL_DB!;
  const known = p ? await db.prepare('SELECT p.id, s.ga4 FROM property p LEFT JOIN site_source s ON s.property_id = p.id WHERE p.id = ?').bind(p).first<{ id: string; ga4: string | null }>() : null;
  if (!known) return json({ error: 'not_found' }, 404);
  const changed = await syncSite(env, db, request.url, p);
  const rows = (await db.prepare('SELECT source, to_d, error FROM google_sync WHERE property_id = ?').bind(p).all<{ source: string; to_d: string | null; error: string | null }>()).results;
  const of = (s: string) => { const r = rows.find((x) => x.source === s); return { to: r?.to_d ?? null, error: r?.error ?? null }; };
  return json({ changed, gsc: of('gsc'), ga4: known.ga4 ? of('ga4') : null });
};
