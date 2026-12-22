import { randomToken, sha256Hex } from './crypto';
import type { D1Database, Env, Session } from './types';

export const COOKIE = '__Secure-owp';
const PATH = '/portal';
const MAX_AGE = 7 * 24 * 3600; // seconds
const TOUCH_EVERY = 3600; // seconds between last_seen updates

// A device that has signed in before keeps a second cookie, sent only to the sign-in page.
// It lets the owner sign in even while strangers have used up the shared failure budget.
// It is not a sign-in by itself: the password is still checked every time. Signing out everywhere
// keeps it; changing the password secret forgets every known device.
export const DEVICE_COOKIE = '__Secure-owd';
const DEVICE_PATH = '/portal/login';
const DEVICE_AGE = 400 * 24 * 3600; // browsers cap cookie lifetime at 400 days

const WINDOW = 15 * 60; // login attempt window, seconds
const PER_CLIENT = 5; // failed attempts per IP, or per known device, per window
const GLOBAL = 100; // failed attempts in total per window (known devices are exempt)

const now = () => Math.floor(Date.now() / 1000);

// Changing the password secret signs every device out.
export async function passwordFingerprint(env: Env): Promise<string> {
  return (await sha256Hex('owp-fp:' + (env.PORTAL_PASSWORD_HASH || ''))).slice(0, 24);
}

function readNamedCookie(request: Request, name: string): string | null {
  const raw = request.headers.get('Cookie') || '';
  for (const part of raw.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    if (part.slice(0, i).trim() === name) {
      const v = part.slice(i + 1).trim();
      return /^[A-Za-z0-9_-]{30,100}$/.test(v) ? v : null;
    }
  }
  return null;
}

export function readCookie(request: Request): string | null {
  return readNamedCookie(request, COOKIE);
}

export async function getSession(request: Request, env: Env, db: D1Database): Promise<Session | null> {
  const token = readCookie(request);
  if (!token) return null;
  const tokenHash = await sha256Hex('owp-s:' + token);
  const fp = await passwordFingerprint(env);
  const row = await db
    .prepare('SELECT created_at, last_seen FROM session WHERE token_hash = ? AND pw_fp = ? AND revoked_at IS NULL AND expires_at > ?')
    .bind(tokenHash, fp, now())
    .first<{ created_at: number; last_seen: number }>();
  if (!row) return null;
  if (now() - row.last_seen > TOUCH_EVERY) {
    await db.prepare('UPDATE session SET last_seen = ? WHERE token_hash = ?').bind(now(), tokenHash).run();
  }
  return { tokenHash, createdAt: row.created_at };
}

export async function createSession(env: Env, db: D1Database): Promise<string> {
  const token = randomToken(32);
  const tokenHash = await sha256Hex('owp-s:' + token);
  const t = now();
  await db
    .prepare('INSERT INTO session (token_hash, pw_fp, created_at, expires_at, last_seen) VALUES (?, ?, ?, ?, ?)')
    .bind(tokenHash, await passwordFingerprint(env), t, t + MAX_AGE, t)
    .run();
  return `${COOKIE}=${token}; Path=${PATH}; Max-Age=${MAX_AGE}; HttpOnly; Secure; SameSite=Strict`;
}

export function clearCookie(): string {
  return `${COOKIE}=; Path=${PATH}; Max-Age=0; HttpOnly; Secure; SameSite=Strict`;
}

export async function revokeSession(db: D1Database, tokenHash: string): Promise<void> {
  await db.prepare('UPDATE session SET revoked_at = ? WHERE token_hash = ?').bind(now(), tokenHash).run();
}

// Signs out every device. Known devices stay known (they only skip the shared limit).
export async function revokeAll(db: D1Database): Promise<void> {
  await db.prepare('UPDATE session SET revoked_at = ? WHERE revoked_at IS NULL').bind(now()).run();
}

async function ipKey(request: Request, env: Env): Promise<string> {
  const ip = request.headers.get('CF-Connecting-IP') || 'local';
  return 'i:' + (await sha256Hex('owp-ip:' + ip + ':' + (await passwordFingerprint(env)))).slice(0, 32);
}

async function deviceKey(request: Request, env: Env, db: D1Database): Promise<string | null> {
  const token = readNamedCookie(request, DEVICE_COOKIE);
  if (!token) return null;
  const h = await sha256Hex('owp-d:' + token);
  const row = await db
    .prepare('SELECT 1 AS ok FROM trusted_device WHERE token_hash = ? AND pw_fp = ? AND expires_at > ?')
    .bind(h, await passwordFingerprint(env), now())
    .first();
  return row ? 'd:' + h.slice(0, 32) : null;
}

export interface Attempt {
  id: number;
  knownDevice: boolean;
}

// Books the attempt before the password is checked, in one statement that writes the booking only
// if both limits still allow it, so requests sent at the same moment count each other and a refused
// request leaves nothing behind. Returns null when this client, or everyone together, has failed too often.
export async function reserveAttempt(request: Request, env: Env, db: D1Database): Promise<Attempt | null> {
  const dev = await deviceKey(request, env, db);
  const who = dev || (await ipKey(request, env));
  const t = now();
  const since = t - WINDOW;
  const res = await db
    .prepare(
      `INSERT INTO login_attempt (who, at, ok)
       SELECT ?, ?, 0
       WHERE (SELECT COUNT(*) FROM login_attempt WHERE who = ? AND at > ? AND ok = 0) < ?
         AND (? = 1 OR (SELECT COUNT(*) FROM login_attempt WHERE at > ? AND ok = 0) < ?)`,
    )
    .bind(who, t, who, since, PER_CLIENT, dev ? 1 : 0, since, GLOBAL)
    .run();
  if (!Number(res.meta?.changes || 0)) return null;
  return { id: Number(res.meta?.last_row_id), knownDevice: !!dev };
}

// A booking left unfinished (for example a crash) stays counted as a failure until the window passes.
export async function finishAttempt(env: Env, db: D1Database, attempt: Attempt, ok: boolean): Promise<void> {
  const t = now();
  await db.batch([
    db.prepare('UPDATE login_attempt SET ok = ? WHERE id = ?').bind(ok ? 1 : 0, attempt.id),
    db.prepare('DELETE FROM login_attempt WHERE at < ?').bind(t - 86400),
    db.prepare('DELETE FROM session WHERE expires_at < ? OR revoked_at < ?').bind(t - 86400, t - 30 * 86400),
    db.prepare('DELETE FROM trusted_device WHERE expires_at < ? OR pw_fp != ?').bind(t, await passwordFingerprint(env)),
  ]);
}

export async function trustDevice(env: Env, db: D1Database): Promise<string> {
  const token = randomToken(32);
  const t = now();
  await db
    .prepare('INSERT INTO trusted_device (token_hash, pw_fp, created_at, expires_at) VALUES (?, ?, ?, ?)')
    .bind(await sha256Hex('owp-d:' + token), await passwordFingerprint(env), t, t + DEVICE_AGE)
    .run();
  return `${DEVICE_COOKIE}=${token}; Path=${DEVICE_PATH}; Max-Age=${DEVICE_AGE}; HttpOnly; Secure; SameSite=Strict`;
}
