import { randomToken } from '../../../portal/lib/crypto';
import { esc, html } from '../../../portal/lib/http';
import type { Ctx } from '../../../portal/lib/types';

// Google sends the owner back here. The session cookie is SameSite=Strict, so the browser leaves it out of this
// one request. This page only passes Google's reply on, from our own address, to /portal/google/finish, where the
// session and the one-time state are checked. It reads and writes nothing.
export const onRequestGet = ({ request }: Ctx) => {
  const q = new URL(request.url).searchParams;
  const code = q.get('code') || '', state = q.get('state') || '';
  const good = /^[A-Za-z0-9_\-/.~+=%]{10,1024}$/.test(code) && /^[A-Za-z0-9_-]{40,60}$/.test(state);
  const nonce = randomToken(16);
  const fields = good ? `<input type="hidden" name="code" value="${esc(code)}"><input type="hidden" name="state" value="${esc(state)}">` : '<input type="hidden" name="cancelled" value="1">';
  return html(
    `<!DOCTYPE html><html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>Connecting Google</title></head>
<body style="background:#050506;color:#f4f4f6;font:16px system-ui,sans-serif;display:grid;place-items:center;min-height:90vh"><form id="f" method="post" action="/portal/google/finish">${fields}<button type="submit" style="font:inherit;padding:12px 18px;border-radius:12px;border:0">Finish connecting Google</button></form>
<script nonce="${nonce}">history.replaceState(null,'','/portal/google/back');document.getElementById('f').submit();</script></body></html>`,
    nonce,
  );
};
