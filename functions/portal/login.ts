import { createSession, getSession, loginBlocked, recordAttempt } from '../../portal/lib/auth';
import { verifyPassword } from '../../portal/lib/crypto';
import { esc, html, redirect, sameOrigin } from '../../portal/lib/http';
import type { Ctx } from '../../portal/lib/types';
import { LOGIN_HTML } from '../../portal/lib/ui.generated';
import { randomToken } from '../../portal/lib/crypto';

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
  if (await loginBlocked(request, env, db)) return page('Too many tries. Wait 15 minutes, then try again.', 429);
  let password = '';
  try {
    const form = await request.formData();
    password = String(form.get('password') || '');
  } catch {
    return page('Please enter your password.', 400);
  }
  const ok = await verifyPassword(password, env.PORTAL_PASSWORD_HASH);
  await recordAttempt(request, env, db, ok);
  if (!ok) return page('That password did not work.', 401);
  return redirect('/portal/', 303, { 'Set-Cookie': await createSession(env, db) });
};
