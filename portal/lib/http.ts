// Every /portal response is private: never cached, never indexed, never framed.
export function privateHeaders(h: Headers, https: boolean): Headers {
  h.set('Cache-Control', 'no-store, private, max-age=0');
  h.set('Pragma', 'no-cache');
  h.set('X-Robots-Tag', 'noindex, nofollow, noarchive, nosnippet');
  h.set('X-Content-Type-Options', 'nosniff');
  h.set('Referrer-Policy', 'same-origin');
  h.set('X-Frame-Options', 'DENY');
  h.set('Cross-Origin-Opener-Policy', 'same-origin');
  h.set('Cross-Origin-Resource-Policy', 'same-origin');
  h.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  h.append('Vary', 'Cookie');
  if (https) h.set('Strict-Transport-Security', 'max-age=31536000');
  if (!h.has('Content-Security-Policy')) h.set('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'; base-uri 'none'");
  return h;
}

export function pageCsp(nonce: string): string {
  return [
    "default-src 'none'",
    `script-src 'nonce-${nonce}'`,
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self'",
    "img-src 'self' data:",
    "connect-src 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "base-uri 'none'",
  ].join('; ');
}

export function json(data: unknown, status = 200, extra?: HeadersInit): Response {
  const h = new Headers(extra);
  h.set('Content-Type', 'application/json; charset=utf-8');
  return new Response(JSON.stringify(data), { status, headers: h });
}

export function html(body: string, nonce: string, status = 200, extra?: HeadersInit): Response {
  const h = new Headers(extra);
  h.set('Content-Type', 'text/html; charset=utf-8');
  h.set('Content-Security-Policy', pageCsp(nonce));
  return new Response(body, { status, headers: h });
}

export function redirect(location: string, status = 303, extra?: HeadersInit): Response {
  const h = new Headers(extra);
  h.set('Location', location);
  return new Response(null, { status, headers: h });
}

// Same-origin check for state-changing requests (on top of SameSite=Strict cookies).
export function sameOrigin(request: Request): boolean {
  const origin = request.headers.get('Origin');
  const self = new URL(request.url).origin;
  if (origin && origin !== 'null') return origin === self;
  // Browsers send Origin: null in some privacy modes; Sec-Fetch-Site is set by the browser and cannot be forged by a page.
  return request.headers.get('Sec-Fetch-Site') === 'same-origin';
}

export function esc(s: unknown): string {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

// Reads the body counting real bytes as they arrive, and stops at the cap whatever Content-Length says.
export async function readCapped(request: Request, maxBytes: number): Promise<string> {
  const len = Number(request.headers.get('Content-Length') || '0');
  if (len > maxBytes) throw new Error('too_large');
  if (!request.body) return '';
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => undefined);
      throw new Error('too_large');
    }
    chunks.push(value);
  }
  const buf = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) {
    buf.set(c, at);
    at += c.byteLength;
  }
  return new TextDecoder().decode(buf);
}

export async function readJson(request: Request, maxBytes: number): Promise<unknown> {
  return JSON.parse(await readCapped(request, maxBytes));
}

// A JSON body that is a plain object (not null, not an array).
export function isObject(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}
