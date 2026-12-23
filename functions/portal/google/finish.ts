import { finishSignIn, GoogleError } from '../../../portal/lib/google';
import { readCapped, redirect, sameOrigin } from '../../../portal/lib/http';
import type { Ctx } from '../../../portal/lib/types';

export const onRequestPost = async ({ request, env, data }: Ctx) => {
  if (!sameOrigin(request)) return new Response('Forbidden', { status: 403 });
  let f: URLSearchParams;
  try {
    f = new URLSearchParams(await readCapped(request, 8192));
  } catch {
    return redirect('/portal/google?n=refused');
  }
  const code = f.get('code') || '', state = f.get('state') || '';
  if (f.get('cancelled') || !code || !state) return redirect('/portal/google?n=cancelled');
  try {
    await finishSignIn(env, env.PORTAL_DB!, request.url, data.session!.tokenHash, code, state);
  } catch (e) {
    if (e instanceof GoogleError) return redirect('/portal/google?n=' + (['bad_state', 'missing_permission', 'bad_client', 'api_off', 'no_answer'].includes(e.code) ? e.code : 'refused'));
    throw e;
  }
  return redirect('/portal/google?n=connected');
};
