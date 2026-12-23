// Signed-out access checks for a deployed portal. Holds no secrets and needs none.
// Usage: node portal/test/access.mjs https://optimisedwebsite.com
const base = process.argv[2];
if (!base) { console.error('usage: node access.mjs <base-url>'); process.exit(1); }
const res = [];
const check = (ok, msg) => res.push((ok ? 'PASS ' : 'FAIL ') + msg);
const get = (p, init) => fetch(new URL(p, base), { redirect: 'manual', ...init });
const priv = (r) => /no-store/.test(r.headers.get('cache-control') || '') && /noindex/.test(r.headers.get('x-robots-tag') || '');

let r = await get('/portal/');
check([302, 303, 503].includes(r.status) && !(await r.text()).includes('"kpi"'), `/portal/ signed out gives no page (${r.status})`);
check(priv(r), '/portal/ is no-store and noindex');
r = await get('/portal/api/data');
const body = await r.text();
check([401, 503].includes(r.status) && !body.includes('"feed"'), `/portal/api/data signed out gives no data (${r.status})`);
check(priv(r), '/portal/api/data is no-store and noindex');
r = await get('/portal/api/data?p=example.com', { headers: { Cookie: '__Secure-owp=' + 'x'.repeat(43) } });
check([401, 503].includes(r.status), `a made-up session cookie is refused (${r.status})`);
r = await get('/portal/api/ingest', { method: 'POST', body: '{}' });
check([401, 503].includes(r.status), `upload without a token is refused (${r.status})`);
r = await get('/portal/api/ingest', { headers: { Authorization: 'Bearer ' + 'A'.repeat(43) } });
check([401, 503].includes(r.status), `upload with a wrong token is refused (${r.status})`);
r = await get('/portal/api/decision', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"p":"x","key":"y","action":"approve"}' });
check([401, 403, 503].includes(r.status), `decision without a session is refused (${r.status})`);
for (const p of ['/portal/google', '/portal/google/start']) {
  r = await get(p);
  check([302, 303, 503].includes(r.status) && priv(r) && !/accounts\.google\.com/.test(r.headers.get('location') || ''), `${p} signed out goes nowhere useful (${r.status})`);
}
for (const p of ['/portal/google/app', '/portal/google/finish', '/portal/google/remove', '/portal/api/google']) {
  r = await get(p, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'client_id=x&client_secret=y&code=x&state=y&id=z' });
  check([302, 303, 401, 403, 503].includes(r.status) && !/[?]n=/.test(r.headers.get('location') || ''), `${p} without a session is refused (${r.status})`);
}
r = await get('/portal/google/back?code=%22%3E%3Cscript%3Ealert(1)%3C/script%3E&state=x');
check([200, 503].includes(r.status) && priv(r) && !(await r.text()).includes('alert(1)'), `the Google return page does not echo input (${r.status})`);
r = await get('/portal/some/unknown/file.json');
check([302, 303, 404, 503].includes(r.status) && priv(r), `unknown portal paths are private (${r.status})`);
r = await get('/portal/login');
check([200, 503].includes(r.status) && priv(r), `login page is private (${r.status})`);
r = await get('/');
check(r.status === 200, `marketing home still loads (${r.status})`);
console.log(res.join('\n'));
const failed = res.filter((x) => x.startsWith('FAIL')).length;
console.log(failed, 'failed of', res.length);
process.exit(failed ? 1 : 0);
