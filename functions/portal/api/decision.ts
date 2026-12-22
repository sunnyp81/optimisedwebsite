import { isObject, json, readJson, sameOrigin } from '../../../portal/lib/http';
import type { Ctx } from '../../../portal/lib/types';
import { buildView } from '../../../portal/lib/view';

const ACTIONS = new Set(['approve', 'hold', 'undo']);

export const onRequestPost = async ({ request, env, data }: Ctx) => {
  if (!sameOrigin(request)) return json({ error: 'forbidden' }, 403);
  let body: unknown;
  try {
    body = await readJson(request, 4096);
  } catch {
    return json({ error: 'bad_request' }, 400);
  }
  if (!isObject(body)) return json({ error: 'bad_request' }, 400);
  const str = (v: unknown) => (typeof v === 'string' ? v : '');
  const p = str(body.p), key = str(body.key), rev = str(body.rev), action = str(body.action);
  if (!ACTIONS.has(action)) return json({ error: 'bad_action' }, 400);
  if (!p || !key || !rev) return json({ error: 'bad_request' }, 400);
  const db = env.PORTAL_DB!;
  const view = await buildView(db, p);
  if (!view) return json({ error: 'not_found' }, 404);
  const dec = view.decision as { key: string; rev: string | null } | null;
  // The proposal must be the one on screen, from the same diagnosis.
  if (!dec || dec.key !== key || dec.rev !== rev) return json({ error: 'stale_decision' }, 409);
  const at = new Date().toISOString();
  // Written only if that diagnosis is still the newest, so an import arriving meanwhile cannot slip in between.
  const res = await db
    .prepare(
      `INSERT INTO decision_event (property_id, decision_key, action, at, session_ref, rev)
       SELECT ?, ?, ?, ?, ?, ?
       WHERE (SELECT external_id FROM import_run WHERE property_id = ? AND kind = 'diagnosis' ORDER BY generated_at DESC, id DESC LIMIT 1) = ?`,
    )
    .bind(p, key, action, at, (data.session?.tokenHash || '').slice(0, 12), rev, p, rev)
    .run();
  if (!Number(res.meta?.changes || 0)) return json({ error: 'stale_decision' }, 409);
  const state = action === 'approve' ? 'approved' : action === 'hold' ? 'held' : 'open';
  return json({ ok: true, key, state, at });
};
