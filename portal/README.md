# Growth portal

A private, owner-only growth dashboard served at `/portal/` by Cloudflare Pages Functions on this site.
The marketing site is unchanged. No client figures live in this repo: they are stored only in the
portal's D1 database and arrive through an authenticated upload.

## How it fits together

- `functions/portal/_middleware.ts` gates every `/portal/*` request. Without a session: pages redirect
  to `/portal/login`, API calls get 401. Every response is `no-store`, `noindex` and cannot be framed.
  If the database or either secret is missing, the portal answers 503 and shows nothing.
- `/portal/login` checks one owner password (PBKDF2-SHA256, hash in a Cloudflare secret), then sets a
  random session cookie (`__Secure-owp`, HttpOnly, Secure, SameSite=Strict, 7 days). Only a SHA-256 of
  the cookie is stored. Each try is booked before the password is checked, so parallel requests count
  each other. Five failed tries from one address in 15 minutes block that address; 100 failed tries in
  total block new addresses. A device that has signed in before keeps a second cookie (`__Secure-owd`,
  sent only to `/portal/login`, 400 days) that skips the shared limit but keeps its own limit of five,
  so strangers cannot lock the owner out. It never signs anyone in by itself. A booking is written
  only when both limits allow it, so refused requests leave nothing behind. The form body is read up
  to 4 KB at most.
- `/portal/logout` signs out this device; `?all=1` signs out every device (known devices stay known).
  Changing the password secret signs out every device and forgets every known device.
- `/portal/api/data` builds the screen from stored rows: daily collector runs (observations and the
  latest diagnosis) plus the latest owner records document. Missing figures stay missing, never zero.
- `/portal/api/decision` stores Approve, Not now and Undo as append-only events, tied to the diagnosis
  shown on screen: if a newer diagnosis has arrived, the request is refused (409). Nothing is published
  by an approval.
- `/portal/api/ingest` takes uploads from the operator's machine with a bearer token (hash in a
  Cloudflare secret). Diagnosis runs are de-duplicated by `generation_id`; a run and its observations
  are written in one transaction, and re-sending a run fills in anything missing (`repaired`).
  Different content under a stored `generation_id` is refused (409) and writes nothing. The
  upload scripts only send the key to an https address and never follow a redirect.
- `/portal/google` connects the owner's Google account, read-only (see below).
- `/portal/make-hash` is a public helper page that turns a password into the hash line in the
  browser. Nothing is sent.

## Cloudflare setup (once)

1. Create a D1 database and bind it to this Pages project as `PORTAL_DB` (production, and preview if
   wanted). Tables are created on first use.
2. Add two secrets: `PORTAL_PASSWORD_HASH` (the line from `/portal/make-hash`) and
   `PORTAL_INGEST_HASH` (printed by `node portal/scripts/make-ingest-token.mjs <private file>`).
3. For the Google connection, add `PORTAL_SEAL_KEY`: 32 random bytes as base64url (43 characters). It encrypts the
   Google app secret and sign-in tokens in the database. If it is lost or changed, connect Google again.
4. Redeploy so the bindings take effect.

## Data

- Daily runs: `node portal/scripts/push-feed.mjs --harness <dir> --all --base <url> --token-file <file> [--latest]`
  (or `--site <domain>` for one site). Reads every committed version of each collector site's
  `diagnosis.json` (one read-only git walk, never a merge or a gc), oldest first; `--latest` sends only
  the newest three per site. A site appears in the portal with its first upload.
- Late collector: the script prints `STALE <site>` when a site's newest run is older than
  `--max-age-hours` (default 36). The portal shows the same warning on every screen and on Data health.
- Sites: the badge at the top opens a list of every site. With no site named, the portal opens the last
  one viewed on that device, else the first with owner records. Sites without records show what the
  collector sends; busier sites get 7-day clicks (the collector gives them only a 28-day percentage).
  Decisions are offered for content gaps only; other collector routes are shown as the next step.
- Owner records: `node portal/scripts/push-records.mjs --file <records.json> --base <url> --token-file <file>`.
  Schema 1, kept outside this repo. Text may use `**bold**` and live tokens such as `{clk}`, `{ai}`, `{date}`.

## Editing the screens

The pages live in `portal/ui`. After editing, run `node portal/scripts/build-ui.mjs` to regenerate
`portal/lib/ui.generated.ts`, which the functions import.

## Checks

`node portal/test/access.mjs <base-url>` runs the signed-out access checks against a deployment.

## Rebuilt days

When the collector's daily runs are lost, Harness `bin/growth-backfill.py` can rebuild them from the sources' own history into
`memory/growth/<site>/backfill-<id>.json`. `push-feed.mjs` sends those files too (with `--latest`, only ones committed in the last
3 days). Each file also rebuilds a few control days that do have a real run. If those don't agree with what was saved on the day,
the site is reported as `HELD` and nothing is sent for it. The portal marks these days as "rebuilt later", and a run saved on the
day always wins over a rebuilt one.

A total saved on the day may be up to two days' worth lower than the rebuilt one, because the collector counts days Google
has not delivered yet as zero. It may never be higher, and at least one control day must agree in full.

## Google connection

`/portal/google` walks the owner through making their own Google OAuth client, saves it, and signs in with Google. It asks for
`webmasters.readonly`, `analytics.readonly` and `openid` only, so nothing in Google can be changed, and it never asks for the email.

- The sign-in uses PKCE and a one-time state tied to the portal session (10 minutes). Google returns to `/portal/google/back`,
  which is public because the session cookie is `SameSite=Strict`. That page reads and writes nothing: it posts Google's reply to
  `/portal/google/finish`, where the session and the state are checked.
- The client secret and refresh tokens are sealed with AES-256-GCM (`portal/lib/seal.ts`). Removing a login deletes it here and
  cancels it at Google. More than one login can be connected; each site uses the first one that can see it.
- `/portal/api/google` reads one site, at most hourly: daily clicks and impressions, and daily organic and AI-tool visits. The
  portal calls it in the background when a site is opened. An error or an empty reply never changes stored figures.
- Which Analytics property belongs to which site is kept in the `site_source` table, not in this repo.
- Days with no run are worked out from those daily figures with the collector's own windows and marked "read straight from Google".
  A source is used only if every figure from it agrees with at least 80% of the real runs (three or more). Otherwise Data health
  says it doesn't match. Days after the last run are added only when every headline total is available.
- Runs saved before Google had delivered the newest days read low. A run that equals Google's figure without its newest one to
  three days is shown in full, and
  Data health says how many. The stored runs are never changed.
- `PORTAL_GOOGLE_TEST` points local tests at a stand-in. It is ignored unless the portal itself is on localhost or 127.0.0.1.
