import { json, readJson, sameOrigin } from '../../../portal/lib/http';
import type { Ctx } from '../../../portal/lib/types';
import { buildView } from '../../../portal/lib/view';

const ACTIONS = new Set(['approve', 'hold', 'undo']);

export const onRequestPost = async ({ request, env, data }: Ctx) => {
  if (!sameOrigin(request)) return json({ error: 'forbidden' }, 403);
  let body: { p?: unknown; key?: unknown; action?: unknown };
  try {
    body = (await readJson(request, 4096)) as typeof body;
  } catch {
    return json({ error: 'bad_request' }, 400);
  }
  const p = String(body.p || ''), key = String(body.key || ''), action = String(body.action || '');
  if (!ACTIONS.has(action)) return json({ error: 'bad_action' }, 400);
  const db = env.PORTAL_DB!;
  const view = await buildView(db, p);
  if (!view) return json({ error: 'not_found' }, 404);
  const dec = view.decision as { key: string } | null;
  if (!dec || dec.key !== key) return json({ error: 'stale_decision' }, 409);
  const at = new Date().toISOString();
  await db
    .prepare('INSERT INTO decision_event (property_id, decision_key, action, at, session_ref) VALUES (?, ?, ?, ?, ?)')
    .bind(p, key, action, at, (data.session?.tokenHash || '').slice(0, 12))
    .run();
  const state = action === 'approve' ? 'approved' : action === 'hold' ? 'held' : 'open';
  return json({ ok: true, key, state, at });
};
