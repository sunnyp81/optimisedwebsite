// Jegah airport pages: header, menu, headlight, light-up lists, reveals and the request builder
(() => {
const $ = (q, e = document) => e.querySelector(q), $$ = (q, e = document) => [...e.querySelectorAll(q)], still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const head = $('.head'), solid = () => head.classList.toggle('solid', scrollY > 40);
addEventListener('scroll', solid, {passive: true}); solid();
const menu = $('.menu'); $$('a', menu).forEach(a => a.addEventListener('click', () => { menu.open = false; }));
addEventListener('keydown', e => { if (e.key === 'Escape' && menu.open) { menu.open = false; $('summary', menu).focus(); } });
addEventListener('pointerdown', e => { if (menu.open && !menu.contains(e.target)) menu.open = false; });

// Your pointer is the headlight. Without a mouse the light drifts slowly over the photo.
const L = $$('.hero,.beam').map(e => { const o = {e, box: $('.show', e) || e, n: $('.night', e), x: 60, y: 70, m: null, y0: +(e.dataset.y || 62)};
  e.addEventListener('pointermove', v => { if (v.pointerType !== 'mouse') return; const r = o.box.getBoundingClientRect(); o.m = v.clientX < r.left ? null : [(v.clientX - r.left) / r.width * 100, (v.clientY - r.top) / r.height * 100]; });
  e.addEventListener('pointerleave', () => { o.m = null; }); return o; }).filter(o => o.n);
let last = 0; (function tick(t) { const dt = Math.min(60, t - last || 16); last = t;
  for (const o of L) { const r = o.e.getBoundingClientRect(); if (r.bottom < 0 || r.top > innerHeight) continue;
    const go = o.m || [58 + (still ? 0 : 14 * Math.sin(t / 1600)), o.y0 + (still ? 0 : 9 * Math.sin(t / 2000))], k = still ? 1 : 1 - Math.exp(-dt / (o.m ? 90 : 420));
    o.x += (go[0] - o.x) * k; o.y += (go[1] - o.y) * k; o.n.style.transform = `translate3d(${((o.x - 50) / 4).toFixed(3)}%,${((o.y - 50) / 4).toFixed(3)}%,0)`; }
  requestAnimationFrame(tick); })(0);

// Things rise into place, or light up, as you reach them
const seen = (q, c, o, once) => { if (still || !('IntersectionObserver' in window)) return $$(q).forEach(x => x.classList.add(c)); const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add(c); if (once) io.unobserve(e.target); } else if (!once) e.target.classList.remove(c); }), o); $$(q).forEach(x => io.observe(x)); };
seen('.up', 'in', {rootMargin: '0px 0px -12% 0px'}, true); seen('.lightlist>*', 'lit', {rootMargin: '-30% 0px -30% 0px'}, false); seen('.steps li', 'lit', {rootMargin: '0px 0px -25% 0px'}, true);

// Request builder: turns the answers into an email or WhatsApp message. Nothing is sent from the page.
const form = $('.req form'); if (!form) return;
const cfg = JSON.parse($('#cfg').textContent), fmt = n => Math.round(n).toLocaleString('en-GB'); let say = 0;
function work() {
  const v = id => form.elements[id].value, lines = [], nums = cfg.nums || [];
  let area = nums.length ? 1 : 0;
  for (const n of nums) { const el = form.elements[n.id], x = +el.value; $(`output[for=${n.id}]`).textContent = fmt(x) + (n.unit ? ' ' + n.unit : ''); el.style.setProperty('--p', (x - n.min) / (n.max - n.min) * 100 + '%'); el.setAttribute('aria-valuetext', fmt(x) + ' ' + (n.spoken || n.unit || '')); area *= x; lines.push(`${n.label}: ${fmt(x)}${n.unit ? ' ' + n.unit : ''}`); }
  if (cfg.mult) area *= +v(cfg.mult);
  for (const s of cfg.selects || []) lines.push(`${s.label}: ${v(s.id)}`);
  if (cfg.ticks) { const on = $$(`input[name=${cfg.ticks.id}]:checked`, form).map(i => i.value); lines.push(`${cfg.ticks.legend}: ${on.length ? on.join(', ') : 'not sure yet'}`); }
  const T = $('#total'); if (cfg.total) { if (T) T.textContent = fmt(area) + ' m²'; lines.push(`${cfg.total}: about ${fmt(area)} m² (rough figure from the numbers above)`); }
  const where = v('airport').trim() || 'not given yet', country = v('country');
  const msg = `Hello Jegah, I would like a quote or specification for ${cfg.service.toLowerCase()}.\n\nAirport or site: ${where}\nCountry: ${country}\n${lines.join('\n')}\n\nMy name, role and organisation: \nBest phone or email: \nDrawings, surveys or tender documents I can send: `;
  $('#msg').textContent = msg.trim();
  $('#em').href = 'mailto:info@jegah.com?subject=' + encodeURIComponent(`Airport enquiry: ${cfg.service}, ${v('airport').trim() || country}`) + '&body=' + encodeURIComponent(msg);
  $('#wa').href = 'https://wa.me/447934884844?text=' + encodeURIComponent(msg);
  if (T) { clearTimeout(say); say = setTimeout(() => { $('#say').textContent = `${cfg.total}: about ${fmt(area)} square metres`; }, 700); }
}
form.addEventListener('input', work); form.addEventListener('change', work); form.addEventListener('submit', e => e.preventDefault()); work();
})();

// Concept C: the service photo under your pointer, or in focus, opens up; the preview colour switch
document.querySelectorAll('.row').forEach(r => { const open = e => { const l = e.target.closest('li'); if (l) [...r.children].forEach(x => x.classList.toggle('open', x === l)); }; r.addEventListener('pointerover', e => { if (e.pointerType === 'mouse') open(e); }); r.addEventListener('focusin', open); });
(() => { const h = document.documentElement, b = [...document.querySelectorAll('.swap button')], mark = () => b.forEach(x => x.setAttribute('aria-pressed', x.dataset.c === (h.dataset.c || 'new')));
b.forEach(x => x.addEventListener('click', () => { if (x.dataset.c === 'new') delete h.dataset.c; else h.dataset.c = 'current'; try { sessionStorage.jegahColours = x.dataset.c; } catch {} history.replaceState(null, '', location.pathname + location.hash); mark(); })); mark(); })();
