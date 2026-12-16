// Shared by both designs: header, menu, quote tool, gallery, scroll reveals
(() => {
const $ = (q, e = document) => e.querySelector(q), $$ = (q, e = document) => [...e.querySelectorAll(q)], still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const head = $('.head'), first = $('main > section'), solid = () => head.classList.toggle('solid', scrollY > first.offsetTop + first.offsetHeight - innerHeight + 12);
addEventListener('scroll', solid, {passive: true}); addEventListener('resize', solid); solid();
const menu = $('.menu'); $$('a', menu).forEach(a => a.addEventListener('click', () => { menu.open = false; })); addEventListener('keydown', e => { if (e.key === 'Escape' && menu.open) { menu.open = false; $('summary', menu).focus(); } }); addEventListener('pointerdown', e => { if (menu.open && !menu.contains(e.target)) menu.open = false; });
// Quote tool
const form = $('#build form'), fmt = n => n.toLocaleString('en-GB'), NAMES = {mark: 'Road markings', stud: 'Road studs', rail: 'Guardrails', lamp: 'Solar street lights'}; let say = 0;
function work() { const km = +form.km.value, w = +form.width.value, m = km * 1000, bags = Math.ceil((2 * m + m / 3) * w / 1000 * 3 * 2 / 25 - 1e-6), stud = Math.ceil(3 * m / 12), lamp = Math.ceil(m / 36); // 3 mm thick, 2 kg per litre (assumed)
  const q = {mark: fmt(bags) + ' bags', stud: fmt(stud), rail: fmt(2 * m) + ' m', lamp: fmt(lamp)}, full = {mark: `about ${fmt(bags)} bags of 25 kg, ${w} mm lines`, stud: 'about ' + q.stud, rail: `about ${q.rail}, both sides`, lamp: 'about ' + q.lamp}, lines = [];
  $('#kmv').textContent = km + ' km'; form.km.style.setProperty('--p', (km - .5) / 49.5 * 100 + '%'); form.km.setAttribute('aria-valuetext', km + ' kilometres');
  for (const k in q) { const on = form.elements[k].checked; $(`[data-n=${k}]`).textContent = on ? q[k] : 'Not needed'; if (on) lines.push(`- ${NAMES[k]}: ${full[k]}`); }
  const place = form.where.value, msg = `Hello Jegah, I'd like a quote.\n\nProject: ${km} km of road, ${place}\n${lines.length ? lines.join('\n') : '- I would like advice on what we need'}\n\nMy name and company: \nDelivery place and date: \nTender clause or standard, if any: `;
  $('#msg').textContent = msg.trim(); $('#wa').href = 'https://wa.me/447934884844?text=' + encodeURIComponent(msg); $('#em').href = 'mailto:info@jegah.com?subject=' + encodeURIComponent(`Quote request: ${km} km road, ${place}`) + '&body=' + encodeURIComponent(msg);
  clearTimeout(say); say = setTimeout(() => { $('#say').textContent = Object.keys(q).filter(k => form.elements[k].checked).map(k => `${NAMES[k]}: ${q[k]}`).join(', '); }, 700); }
form.addEventListener('input', work); form.addEventListener('submit', e => e.preventDefault()); work();
$$('[data-where]').forEach(a => a.addEventListener('click', () => { form.where.value = a.dataset.where; work(); }));
window.setKm = k => { form.km.value = k; work(); };
// Things rise into place, or light up, as you reach them
const seen = (q, c, o, once) => { if (still || !('IntersectionObserver' in window)) return $$(q).forEach(x => x.classList.add(c)); const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add(c); if (once) io.unobserve(e.target); } else if (!once) e.target.classList.remove(c); }), o); $$(q).forEach(x => io.observe(x)); };
seen('.up', 'in', {rootMargin: '0px 0px -12% 0px'}, true); seen('.glow', 'lit', {rootMargin: '-22% 0px -22% 0px'}, false);
// Gallery strip: swipe, drag or arrows
const strip = $('.strip'); if (strip) { const [a, z] = $$('.arrows button'); $('.arrows').hidden = false; [a, z].forEach((b, i) => b.addEventListener('click', () => strip.scrollBy({left: (i ? 1 : -1) * strip.clientWidth * .6, behavior: still ? 'auto' : 'smooth'})));
  const ends = () => { a.disabled = strip.scrollLeft < 4; z.disabled = strip.scrollLeft + strip.clientWidth > strip.scrollWidth - 4; }; strip.addEventListener('scroll', ends, {passive: true}); addEventListener('resize', ends); addEventListener('load', ends); ends();
  let g = null; strip.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse' && !e.button) g = {x: e.clientX, l: strip.scrollLeft}; }); addEventListener('pointermove', e => { if (g) { strip.classList.add('drag'); strip.scrollLeft = g.l - e.clientX + g.x; } }); ['pointerup', 'pointercancel', 'blur'].forEach(n => addEventListener(n, () => { g = null; strip.classList.remove('drag'); })); strip.addEventListener('dragstart', e => e.preventDefault()); }
})();
