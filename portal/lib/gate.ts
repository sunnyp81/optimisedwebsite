import { getSession } from './auth';
import { json, privateHeaders, redirect } from './http';
import { ensureSchema } from './schema';
import type { Ctx } from './types';

// Paths under /portal that work without a session. Everything else needs one.
// /portal/google/back only hands Google's reply on to /portal/google/finish, which does need the session:
// the browser does not send a SameSite=Strict cookie on the way back from another site.
const PUBLIC = new Set(['/portal/login', '/portal/make-hash', '/portal/api/ingest', '/portal/google/back']);
const NEEDS_NOTHING = new Set(['/portal/make-hash']);

export function portalPath(url: URL): string {
  const p = url.pathname.replace(/\/+$/, '');
  return p === '' ? '/' : p;
}

function notReady(path: string): Response {
  if (path.startsWith('/portal/api/')) return json({ error: 'not_set_up' }, 503);
  return new Response('The portal is not set up yet.', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}

export async function gate(ctx: Ctx): Promise<Response> {
  const url = new URL(ctx.request.url);
  const https = url.protocol === 'https:';
  const path = portalPath(url);
  const finish = (r: Response) => {
    const out = new Response(r.body, { status: r.status, statusText: r.statusText, headers: new Headers(r.headers) });
    privateHeaders(out.headers, https);
    return out;
  };
  try {
    if (NEEDS_NOTHING.has(path)) return finish(await ctx.next());
    const db = ctx.env.PORTAL_DB;
    if (!db || !ctx.env.PORTAL_PASSWORD_HASH || !ctx.env.PORTAL_INGEST_HASH) return finish(notReady(path));
    await ensureSchema(db);
    if (PUBLIC.has(path)) return finish(await ctx.next());
    const session = await getSession(ctx.request, ctx.env, db);
    if (!session) {
      if (path.startsWith('/portal/api/')) return finish(json({ error: 'signed_out' }, 401));
      return finish(redirect('/portal/login', 302));
    }
    ctx.data.session = session;
    return finish(await ctx.next());
  } catch (e) {
    console.error('portal gate', e instanceof Error ? e.message : e);
    return finish(path.startsWith('/portal/api/') ? json({ error: 'server_error' }, 500) : new Response('Something went wrong.', { status: 500 }));
  }
}
