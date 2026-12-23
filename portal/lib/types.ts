// Minimal Cloudflare types, so the portal needs no extra packages.
export interface D1Result<T = unknown> {
  results: T[];
  success: boolean;
  meta?: { changes?: number; last_row_id?: number };
}
export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = unknown>(column?: string): Promise<T | null>;
  all<T = unknown>(): Promise<D1Result<T>>;
  run(): Promise<D1Result>;
}
export interface D1Database {
  prepare(query: string): D1PreparedStatement;
  batch(statements: D1PreparedStatement[]): Promise<D1Result[]>;
}

export interface Env {
  PORTAL_DB?: D1Database;
  // pbkdf2-sha256$<iterations>$<salt b64url>$<hash b64url>, made at /portal/make-hash
  PORTAL_PASSWORD_HASH?: string;
  // sha256$<hex> of the upload token kept on the operator's machine
  PORTAL_INGEST_HASH?: string;
  // 32 random bytes, base64url: encrypts the saved Google sign-in
  PORTAL_SEAL_KEY?: string;
  // local tests only: a stand-in for Google, ignored on any other host
  PORTAL_GOOGLE_TEST?: string;
}

export interface Session {
  tokenHash: string;
  createdAt: number;
}

export interface Ctx {
  request: Request;
  env: Env;
  next: () => Promise<Response>;
  params: Record<string, string | string[]>;
  data: { session?: Session } & Record<string, unknown>;
  waitUntil?: (p: Promise<unknown>) => void;
}
