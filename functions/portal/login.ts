import { createSession, finishAttempt, getSession, reserveAttempt, trustDevice } from '../../portal/lib/auth';
import { randomToken, verifyPassword } from '../../portal/lib/crypto';
import { esc, html, readCapped, redirect, sameOrigin } from '../../portal/lib/http';
import type { Ctx } from '../../portal/lib/types';
import { LOGIN_HTML } from '../../portal/lib/ui.generated';

function page(msg: string, status: number): Response {
  const nonce = randomToken(16);
  const body = LOGIN_HTML.split('__NONCE__').join(nonce).replace('__MSG__', msg ? `<p class="err" role="alert">${esc(msg)}</p>` : '');
  return html(body, nonce, status);
}

export const onRequestGet = async ({ request, env }: Ctx) => {
  if (await getSession(request, env, env.PORTAL_DB!)) return redirect('/portal/', 302);
  return page('', 200);
};

export const onRequestPost = async ({ request, env }: Ctx) => {
  const db = env.PORTAL_DB!;
  if (!sameOrigin(request)) return page('Please sign in from this page.', 403);
  // The sign-in form is a small urlencoded body; read at most 4 KB of it, whatever the headers claim.
  if (!(request.headers.get('Content-Type') || '').toLowerCase().startsWith('application/x-www-form-urlencoded')) {
    return page('Please enter your password.', 400);
  }
  let password = '';
  try {
    password = new URLSearchParams(await readCapped(request, 4096)).get('password') || '';
  } catch (e) {
    return page('Please enter your password.', e instanceof Error && e.message === 'too_large' ? 413 : 400);
  }
  const attempt = await reserveAttempt(request, env, db);
  if (!attempt) return page('Too many tries. Wait 15 minutes, then try again.', 429);
  const ok = await verifyPassword(password, env.PORTAL_PASSWORD_HASH);
  await finishAttempt(env, db, attempt, ok);
  if (!ok) return page('That password did not work.', 401);
  const h = new Headers({ Location: '/portal/' });
  h.append('Set-Cookie', await createSession(env, db));
  if (!attempt.knownDevice) h.append('Set-Cookie', await trustDevice(env, db));
  return new Response(null, { status: 303, headers: h });
};
