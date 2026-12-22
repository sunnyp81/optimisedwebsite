import { clearCookie, revokeAll, revokeSession } from '../../portal/lib/auth';
import { redirect, sameOrigin } from '../../portal/lib/http';
import type { Ctx } from '../../portal/lib/types';

export const onRequestPost = async ({ request, env, data }: Ctx) => {
  if (!sameOrigin(request)) return new Response('Forbidden', { status: 403 });
  const db = env.PORTAL_DB!;
  const all = new URL(request.url).searchParams.get('all') === '1';
  if (all) await revokeAll(db);
  else if (data.session) await revokeSession(db, data.session.tokenHash);
  return redirect('/portal/login', 303, { 'Set-Cookie': clearCookie() });
};
