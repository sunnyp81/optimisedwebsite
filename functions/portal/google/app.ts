import { CLIENT_ID, CLIENT_SECRET, saveApp } from '../../../portal/lib/google';
import { googlePage } from '../../../portal/lib/google-page';
import { readCapped, redirect, sameOrigin } from '../../../portal/lib/http';
import { sealReady } from '../../../portal/lib/seal';
import type { Ctx } from '../../../portal/lib/types';

// Saves the owner's Google app details. The secret is encrypted before it is stored and is never shown again.
export const onRequestPost = async ({ request, env }: Ctx) => {
  if (!sameOrigin(request)) return new Response('Forbidden', { status: 403 });
  const db = env.PORTAL_DB!;
  if (!sealReady(env.PORTAL_SEAL_KEY)) return googlePage(env, db, request.url, 'not_ready', 503);
  let f: URLSearchParams;
  try {
    f = new URLSearchParams(await readCapped(request, 4096));
  } catch {
    return googlePage(env, db, request.url, 'bad_details', 400);
  }
  const id = (f.get('client_id') || '').trim(), secret = (f.get('client_secret') || '').trim();
  if (!CLIENT_ID.test(id) || !CLIENT_SECRET.test(secret)) return googlePage(env, db, request.url, 'bad_details', 400);
  await saveApp(env, db, id, secret);
  return redirect('/portal/google?n=saved');
};
