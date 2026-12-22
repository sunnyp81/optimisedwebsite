import { randomToken, sha256Hex } from './crypto';
import type { D1Database, Env, Session } from './types';

export const COOKIE = '__Secure-owp';
const PATH = '/portal';
const MAX_AGE = 7 * 24 * 3600; // seconds
const TOUCH_EVERY = 3600; // seconds between last_seen updates
const WINDOW = 15 * 60; // login attempt window, seconds
const PER_IP = 5; // failed attempts per IP per window
const GLOBAL = 100; // failed attempts in total per window

const now = () => Math.floor(Date.now() / 1000);

// Changing the password secret signs every device out.
export async function passwordFingerprint(env: Env): Promise<string> {
  return (await sha256Hex('owp-fp:' + (env.PORTAL_PASSWORD_HASH || ''))).slice(0, 24);
}

export function readCookie(request: Request): string | null {
  const raw = request.headers.get('Cookie') || '';
  for (const part of raw.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    if (part.slice(0, i).trim() === COOKIE) {
      const v = part.slice(i + 1).trim();
      return /^[A-Za-z0-9_-]{30,100}$/.test(v) ? v : null;
    }
  }
  return null;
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

export async function revokeAll(db: D1Database): Promise<void> {
  await db.prepare('UPDATE session SET revoked_at = ? WHERE revoked_at IS NULL').bind(now()).run();
}

async function ipHash(request: Request, env: Env): Promise<string> {
  const ip = request.headers.get('CF-Connecting-IP') || 'local';
  return (await sha256Hex('owp-ip:' + ip + ':' + (await passwordFingerprint(env)))).slice(0, 32);
}

// True when this IP (or everyone together) has failed too often recently.
export async function loginBlocked(request: Request, env: Env, db: D1Database): Promise<boolean> {
  const since = now() - WINDOW;
  const ip = await ipHash(request, env);
  const [mine, all] = await db.batch([
    db.prepare('SELECT COUNT(*) AS n FROM login_attempt WHERE ip_hash = ? AND at > ? AND ok = 0').bind(ip, since),
    db.prepare('SELECT COUNT(*) AS n FROM login_attempt WHERE at > ? AND ok = 0').bind(since),
  ]);
  const n = (r: { results: unknown[] }) => Number((r.results[0] as { n: number } | undefined)?.n ?? 0);
  return n(mine) >= PER_IP || n(all) >= GLOBAL;
}

export async function recordAttempt(request: Request, env: Env, db: D1Database, ok: boolean): Promise<void> {
  const t = now();
  await db.batch([
    db.prepare('INSERT INTO login_attempt (ip_hash, at, ok) VALUES (?, ?, ?)').bind(await ipHash(request, env), t, ok ? 1 : 0),
    db.prepare('DELETE FROM login_attempt WHERE at < ?').bind(t - 86400),
    db.prepare('DELETE FROM session WHERE expires_at < ? OR revoked_at < ?').bind(t - 86400, t - 30 * 86400),
  ]);
}
