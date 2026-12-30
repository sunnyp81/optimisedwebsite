// Service slideshow and small-screen menu. The page reads fully without this.
document.documentElement.classList.add('js');
const menu = document.querySelector('.menu');
if (menu) {
  menu.addEventListener('click', e => { if (e.target.closest('a')) menu.open = false; });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && menu.open) { menu.open = false; menu.querySelector('summary').focus(); } });
}
const stage = document.querySelector('.stage');
if (stage) {
  const slides = [...stage.querySelectorAll('.slide')], tabs = [...document.querySelectorAll('[data-slide]')], play = stage.querySelector('[data-play]');
  let at = 0, timer, held = false, playing = true;
  const show = n => {
    at = (n + slides.length) % slides.length;
    slides.forEach((s, i) => { s.classList.toggle('on', i === at); const img = s.querySelector('img'); if (i === at || i === (at + 1) % slides.length) img.loading = 'eager'; });
    tabs.forEach(t => t.setAttribute('aria-pressed', String(+t.dataset.slide === at)));
  };
  const run = () => { clearInterval(timer); play.textContent = playing ? 'Pause' : 'Play'; if (playing) timer = setInterval(() => { if (!held && !document.hidden) show(at + 1); }, 6500); };
  const stop = () => { playing = false; run(); };
  stage.addEventListener('focusin', e => { if (e.target !== play) held = true; }); stage.addEventListener('focusout', () => held = false);
  stage.querySelectorAll('[data-step]').forEach(b => b.addEventListener('click', () => { stop(); show(at + +b.dataset.step); }));
  tabs.forEach(t => t.addEventListener('click', () => { stop(); show(+t.dataset.slide); if (stage.getBoundingClientRect().top < 0) stage.scrollIntoView({block: 'nearest'}); }));
  play.addEventListener('click', () => { playing = !playing; run(); });
  run();
}

const palette = document.querySelector('.palette');
function setPalette(blue) {
  document.documentElement.classList.toggle('blue', blue);
  if (palette) {
    palette.setAttribute('aria-pressed', String(blue));
    palette.textContent = blue ? 'Return to gold palette' : 'Compare blue palette';
  }
}
const paletteKey = 'jegah-gold-preview-blue';
setPalette(sessionStorage.getItem(paletteKey) === 'true');
palette?.addEventListener('click', () => {
  const blue = !document.documentElement.classList.contains('blue');
  sessionStorage.setItem(paletteKey, String(blue));
  setPalette(blue);
});
