import { json } from '../../../portal/lib/http';
import type { Ctx } from '../../../portal/lib/types';
import { buildView, listProperties } from '../../../portal/lib/view';

export const onRequestGet = async ({ request, env }: Ctx) => {
  const db = env.PORTAL_DB!;
  const props = await listProperties(db);
  if (!props.length) return json({ v: 1, empty: true, properties: [] });
  const want = new URL(request.url).searchParams.get('p') || props[0].id;
  if (!props.some((p) => p.id === want)) return json({ error: 'not_found' }, 404);
  const view = await buildView(db, want);
  if (!view) return json({ error: 'not_found' }, 404);
  return json({ ...view, properties: props.map((p) => ({ id: p.id, name: p.name })) });
};
