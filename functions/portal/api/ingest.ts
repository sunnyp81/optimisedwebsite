import { sha256Hex, verifyIngestToken } from '../../../portal/lib/crypto';
import { normaliseTime, observationsFrom, validateDiagnosis } from '../../../portal/lib/feed';
import { isObject, json, readJson } from '../../../portal/lib/http';
import type { Ctx, D1Database } from '../../../portal/lib/types';

// Upload endpoint for the operator's machine. Bearer token only; no browser session is accepted.
const MAX = 1_000_000;
const PROP = /^[a-z0-9][a-z0-9.-]{2,79}$/;

async function authorised(request: Request, stored: string | undefined): Promise<boolean> {
  const h = request.headers.get('Authorization') || '';
  const m = /^Bearer ([A-Za-z0-9_-]{32,256})$/.exec(h);
  return !!m && (await verifyIngestToken(m[1], stored));
}

async function ensureProperty(db: D1Database, id: string, name?: string, initials?: string) {
  const nm = (name || id).slice(0, 80);
  const ini = (initials || id.replace(/[^a-z]/g, '').slice(0, 2)).toUpperCase().slice(0, 3);
  if (name) {
    await db
      .prepare('INSERT INTO property (id, name, initials, created_at) VALUES (?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET name = excluded.name, initials = excluded.initials')
      .bind(id, nm, ini, new Date().toISOString())
      .run();
  } else {
    await db.prepare('INSERT OR IGNORE INTO property (id, name, initials, created_at) VALUES (?, ?, ?, ?)').bind(id, nm, ini, new Date().toISOString()).run();
  }
}

export const onRequestGet = async ({ request, env }: Ctx) => {
  if (!(await authorised(request, env.PORTAL_INGEST_HASH))) return json({ error: 'unauthorised' }, 401);
  const db = env.PORTAL_DB!;
  const [runs, dec] = await db.batch([
    db.prepare('SELECT property_id, kind, COUNT(*) AS n, MAX(generated_at) AS last FROM import_run GROUP BY property_id, kind'),
    db.prepare('SELECT property_id, decision_key, action, at FROM decision_event ORDER BY id'),
  ]);
  return json({ runs: runs.results, decisions: dec.results });
};

export const onRequestPost = async ({ request, env }: Ctx) => {
  if (!(await authorised(request, env.PORTAL_INGEST_HASH))) return json({ error: 'unauthorised' }, 401);
  const db = env.PORTAL_DB!;
  let body: unknown;
  try {
    body = await readJson(request, MAX);
  } catch (e) {
    return json({ error: e instanceof Error && e.message === 'too_large' ? 'too_large' : 'bad_json' }, 400);
  }
  if (!isObject(body)) return json({ error: 'bad_json' }, 400);
  const property = typeof body.property === 'string' ? body.property : '';
  if (!PROP.test(property)) return json({ error: 'bad_property' }, 400);
  const payload = body.payload as Record<string, unknown>;
  const raw = JSON.stringify(payload ?? null);
  const digest = await sha256Hex(raw);
  const received = new Date().toISOString();

  if (body.kind === 'diagnosis') {
    const bad = validateDiagnosis(payload, property);
    if (bad) return json({ error: 'bad_payload', detail: bad }, 400);
    const generatedAt = normaliseTime(payload.generated_at)!;
    const asOf = generatedAt.slice(0, 10);
    const obs = observationsFrom(payload);
    await ensureProperty(db, property);
    // One transaction: the run and its observations land together. A re-send of the same content fills
    // in anything missing; different content under a known generation_id is refused and writes nothing.
    const runOf = 'SELECT id, sha256 FROM import_run WHERE property_id = ? AND kind = ? AND external_id = ?';
    const key = [property, 'diagnosis', payload.generation_id];
    const res = await db.batch([
      db
        .prepare('INSERT OR IGNORE INTO import_run (property_id, kind, external_id, generated_at, received_at, sha256, payload) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .bind(property, 'diagnosis', payload.generation_id, generatedAt, received, digest, raw),
      ...obs.map((o) =>
        db
          .prepare(`INSERT OR IGNORE INTO observation (run_id, property_id, metric, as_of, source, win, status, value) SELECT id, ?, ?, ?, ?, ?, ?, ? FROM import_run WHERE property_id = ? AND kind = ? AND external_id = ? AND sha256 = ?`)
          .bind(property, o.metric, asOf, o.source, o.win, o.status, o.value, ...key, digest),
      ),
      db.prepare(runOf).bind(...key),
    ]);
    const createdRun = Number(res[0].meta?.changes || 0) > 0;
    const added = res.slice(1, 1 + obs.length).reduce((a, r) => a + Number(r.meta?.changes || 0), 0);
    const run = res[res.length - 1].results[0] as { id: number; sha256: string } | undefined;
    const runId = run?.id ?? null;
    if (createdRun) return json({ status: 'created', run: runId, observations: added });
    if (run && run.sha256 !== digest) return json({ error: 'conflict', detail: 'this generation_id was stored with different content' }, 409);
    return json(added ? { status: 'repaired', run: runId, observations: added } : { status: 'duplicate' });
  }

  if (body.kind === 'records') {
    if (!isObject(payload)) return json({ error: 'bad_payload' }, 400);
    if (payload.schema !== 1 || payload.property !== property) return json({ error: 'bad_payload', detail: 'schema 1 and matching property required' }, 400);
    if (new TextEncoder().encode(raw).byteLength > 512_000) return json({ error: 'too_large' }, 400);
    const asOf = typeof payload.as_of === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(payload.as_of) && normaliseTime(payload.as_of + 'T00:00:00Z') ? payload.as_of : received.slice(0, 10);
    await ensureProperty(db, property, typeof payload.name === 'string' ? payload.name : undefined, typeof payload.initials === 'string' ? payload.initials : undefined);
    // Re-sending an earlier version makes it the current one again.
    const before = await db.prepare("SELECT id FROM import_run WHERE property_id = ? AND kind = 'records' AND external_id = ?").bind(property, digest).first();
    await db
      .prepare('INSERT INTO import_run (property_id, kind, external_id, generated_at, received_at, sha256, payload) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(property_id, kind, external_id) DO UPDATE SET received_at = excluded.received_at')
      .bind(property, 'records', digest, asOf + 'T00:00:00.000Z', received, digest, raw)
      .run();
    return json({ status: before ? 'current_again' : 'created' });
  }

  return json({ error: 'bad_kind' }, 400);
};
