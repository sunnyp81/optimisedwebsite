import { randomToken } from './crypto';
import { appInfo, redirectUri, status } from './google';
import { esc, html } from './http';
import { sealReady } from './seal';
import type { D1Database, Env } from './types';
import { GOOGLE_HTML } from './ui.generated';

// Plain words for every reason a read or a sign-in can fail.
export const MESSAGES: Record<string, string> = {
  no_access: 'No access with these logins',
  api_off: 'Switch the API on (step 1)',
  expired: 'Sign in again',
  bad_client: 'Google refused the client ID or secret',
  busy: 'Google is busy, trying later',
  no_answer: 'Google did not answer',
  no_app: 'Add the client ID and secret first',
};
const NOTES: Record<string, [string, boolean]> = {
  connected: ['Connected. Checking each site below.', true],
  saved: ['Saved. Now connect Google.', true],
  removed: ['That login was removed. Figures already read are kept.', true],
  cancelled: ['The Google sign-in was cancelled. Nothing was saved.', false],
  bad_state: ['That sign-in took too long or came from another window. Please try again.', false],
  missing_permission: ['Google needs both boxes ticked: Search Console and Analytics. Nothing was saved. Please try again and tick both.', false],
  bad_client: ['Google refused the client ID or secret. Copy both again from Google and save them.', false],
  api_off: ['The Search Console API is not switched on yet. Do step 1, wait a minute, then connect again.', false],
  refused: ['Google did not accept the sign-in. Please try again.', false],
  no_answer: ['Google did not answer. Please try again in a minute.', false],
  bad_details: ['That does not look right. The client ID ends in .apps.googleusercontent.com, and the secret is a single line.', false],
  not_ready: ['The portal is missing its encryption key, so nothing can be saved yet.', false],
};

export async function googlePage(env: Env, db: D1Database, requestUrl: string, note = '', code = 200): Promise<Response> {
  const nonce = randomToken(16);
  const s = await status(db), app = await appInfo(db), uri = redirectUri(requestUrl), ready = sealReady(env.PORTAL_SEAL_KEY);
  const n = Object.hasOwn(NOTES, note) ? NOTES[note] : null;
  const day = (sec: number) => new Date(sec * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  const setup = `
    <ol>
      <li><b>Switch on two APIs.</b> Pick your project at the top of the page, then press Enable on each: <a href="https://console.cloud.google.com/apis/library/searchconsole.googleapis.com" target="_blank" rel="noopener noreferrer">Search Console API</a> and <a href="https://console.cloud.google.com/apis/library/analyticsdata.googleapis.com" target="_blank" rel="noopener noreferrer">Analytics Data API</a>.</li>
      <li><b>Publish the app.</b> Open <a href="https://console.cloud.google.com/auth/audience" target="_blank" rel="noopener noreferrer">Audience</a>. If Google asks, choose External. Press Publish app so it says “In production”. Left in testing, the sign-in stops after 7 days.</li>
      <li><b>Create the client.</b> Open <a href="https://console.cloud.google.com/auth/clients/create" target="_blank" rel="noopener noreferrer">Create client</a>, choose “Web application”, and add this under “Authorised redirect URIs”:
        <div class="copy"><code>${esc(uri)}</code><button class="quiet" type="button" data-copy="${esc(uri)}">Copy</button></div></li>
      <li><b>Copy the client ID and secret</b> from Google into the boxes here. Don’t send them in a chat.</li>
    </ol>
    <form method="post" action="/portal/google/app" autocomplete="off">
      <label for="cid">Client ID</label><input id="cid" name="client_id" required maxlength="200" spellcheck="false" autocapitalize="off" placeholder="…apps.googleusercontent.com">
      <label for="cs">Client secret</label><input id="cs" name="client_secret" type="password" required maxlength="120" autocomplete="off">
      <button class="go" type="submit">Save</button>
    </form>`;
  const connect = `<a class="btn go" href="/portal/google/start">${s.logins.length ? 'Add another Google login' : 'Connect Google'}</a>`;
  const body = `
  <div class="top"><b>OptimisedWebsite</b><a href="/portal/">Back to the portal</a></div>
  <h1>Google connection</h1>
  <p class="lead">Lets the portal read Search Console and Analytics itself, so a missed daily run no longer leaves a hole in the charts. Read-only: it can’t change anything in Google.</p>
  ${n ? `<p class="msg${n[1] ? '' : ' bad'}" role="status">${esc(n[0])}</p>` : ''}
  ${!ready ? `<p class="msg bad">${esc(NOTES.not_ready[0])}</p>` : ''}
  ${!app ? `<section><h2>1. Set it up in Google, once</h2><p>Easiest on a laptop.</p>${setup}</section>` : ''}
  ${app ? `<section><h2>${s.logins.length ? 'Google logins' : '2. Connect Google'}</h2>
    <p>${s.logins.length ? 'If a site below says “No access”, add the login that owns it.' : 'Sign in with the Google login that owns your sites and tick both boxes. Google will warn that it hasn’t verified the app. That is expected, because the app is yours: choose Advanced, then continue.'}</p>
    ${s.logins.length ? `<ul class="rows">${s.logins.map((l) => `<li><span>Login ${l.n}${l.status === 'ok' ? '' : ' <span class="no">needs signing in again</span>'}<small>Connected ${day(l.at)}, sees ${l.sites} Search Console propert${l.sites === 1 ? 'y' : 'ies'}</small></span><form method="post" action="/portal/google/remove"><input type="hidden" name="id" value="${esc(l.id)}"><button class="quiet" type="submit">Remove</button></form></li>`).join('')}</ul>` : ''}
    ${ready ? connect : ''}
    <details class="go"><summary>Change the client ID or secret</summary>${setup}</details></section>` : ''}
  ${s.logins.length ? `<section><h2>Your sites</h2><p id="check">Checking each site with Google…</p><div class="scw"><table><thead><tr><th>Site</th><th>Search Console</th><th>Analytics</th></tr></thead><tbody id="sites">
    ${s.sites.map((x) => `<tr data-p="${esc(x.id)}"><td>${esc(x.id)}</td><td class="off">Waiting</td><td class="off">${x.ga4 ? 'Waiting' : 'No Analytics property on file'}</td></tr>`).join('')}
    </tbody></table></div></section>` : ''}`;
  const page = GOOGLE_HTML.split('__NONCE__').join(nonce).replace('__MESSAGES__', () => JSON.stringify(MESSAGES).replace(/</g, '\\u003c')).replace('__BODY__', () => body);
  return html(page, nonce, code);
}
