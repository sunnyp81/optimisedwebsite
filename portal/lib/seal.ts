import { b64url, fromB64url } from './crypto';

// Secrets kept in the database (the Google app secret and sign-in tokens) are encrypted with AES-256-GCM.
// The key is a Cloudflare secret, so a copy of the database alone cannot be used to read Google data.
// "what" names the thing being sealed, so a value copied into another row or column will not open.
const enc = new TextEncoder();

async function keyFrom(secret: string | undefined): Promise<CryptoKey> {
  let raw: Uint8Array;
  try {
    raw = fromB64url((secret || '').trim());
  } catch {
    throw new Error('seal_key');
  }
  if (raw.length !== 32) throw new Error('seal_key');
  return crypto.subtle.importKey('raw', raw as BufferSource, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

export function sealReady(secret: string | undefined): boolean {
  return /^[A-Za-z0-9_-]{43}$/.test((secret || '').trim());
}

export async function seal(secret: string | undefined, what: string, text: string): Promise<string> {
  const iv = new Uint8Array(12);
  crypto.getRandomValues(iv);
  const out = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(what) }, await keyFrom(secret), enc.encode(text));
  return `v1.${b64url(iv)}.${b64url(new Uint8Array(out))}`;
}

export async function unseal(secret: string | undefined, what: string, sealed: string): Promise<string> {
  const [v, iv, body] = sealed.split('.');
  if (v !== 'v1' || !iv || !body) throw new Error('sealed_value');
  const out = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: fromB64url(iv) as BufferSource, additionalData: enc.encode(what) },
    await keyFrom(secret),
    fromB64url(body) as BufferSource,
  );
  return new TextDecoder().decode(out);
}
