import { removeLogin } from '../../../portal/lib/google';
import { readCapped, redirect, sameOrigin } from '../../../portal/lib/http';
import type { Ctx } from '../../../portal/lib/types';

// Forgets one Google login and tells Google to cancel its access.
export const onRequestPost = async ({ request, env }: Ctx) => {
  if (!sameOrigin(request)) return new Response('Forbidden', { status: 403 });
  let id = '';
  try {
    id = new URLSearchParams(await readCapped(request, 1024)).get('id') || '';
  } catch { /* handled below */ }
  if (/^[0-9a-f]{24}$/.test(id)) await removeLogin(env, env.PORTAL_DB!, request.url, id);
  return redirect('/portal/google?n=removed');
};
