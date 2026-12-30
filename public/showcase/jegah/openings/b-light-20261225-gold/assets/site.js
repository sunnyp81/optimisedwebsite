// Service slideshow and small-screen menu. The page reads fully without this.
document.documentElement.classList.add('js');
const menu = document.querySelector('.menu');
if (menu) {
  menu.addEventListener('click', e => { if (e.target.closest('a')) menu.open = false; });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && menu.open) { menu.open = false; menu.querySelector('summary').focus(); } });
}
const stage = document.querySelector('.stage');
if (stage) {
  const slides = [...stage.querySelectorAll('.slide')];
  const captions = [...stage.querySelectorAll('.hero-caption')];
  const captionGroup = stage.querySelector('.hero-captions');
  const play = stage.querySelector('[data-play]');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let index = 0;
  let timer;
  let playing = !motion.matches;
  let pointerAction;

  function show(next) {
    index = (next + slides.length) % slides.length;
    slides.forEach((slide, i) => {
      slide.classList.toggle('on', i === index);
      slide.setAttribute('aria-hidden', String(i !== index));
      captions[i].hidden = i !== index;
    });
    slides[(index + 1) % slides.length].querySelector('img').loading = 'eager';
  }

  function setPlaying(enabled) {
    clearInterval(timer);
    playing = enabled;
    play.textContent = enabled ? 'Pause' : 'Play';
    play.setAttribute('aria-label', enabled ? 'Pause slideshow' : 'Play slideshow');
    captionGroup.setAttribute('aria-live', enabled ? 'off' : 'polite');
    if (enabled && !document.hidden) timer = setInterval(() => show(index + 1), 4000);
  }

  function step(delta) {
    setPlaying(false);
    show(index + delta);
  }

  // Capture intent before pointer focus pauses rotation.
  play.addEventListener('pointerdown', () => { pointerAction = !playing; });
  play.addEventListener('pointercancel', () => { pointerAction = undefined; });
  play.addEventListener('click', event => {
    setPlaying(event.detail && pointerAction !== undefined ? pointerAction : !playing);
    pointerAction = undefined;
  });
  stage.addEventListener('focusin', () => setPlaying(false));
  stage.querySelectorAll('[data-step]').forEach(button => {
    button.addEventListener('click', () => step(Number(button.dataset.step)));
  });
  stage.querySelector('.ctrl').addEventListener('keydown', event => {
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      step(event.key === 'ArrowLeft' ? -1 : 1);
    }
  });
  motion.addEventListener('change', () => { if (motion.matches) setPlaying(false); });
  document.addEventListener('visibilitychange', () => setPlaying(playing));
  show(0);
  setPlaying(playing);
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
// A shared link can open either palette: ?palette=blue or ?palette=gold.
const asked = new URLSearchParams(location.search).get('palette');
if (asked === 'blue' || asked === 'gold') sessionStorage.setItem(paletteKey, String(asked === 'blue'));
setPalette(sessionStorage.getItem(paletteKey) === 'true');
palette?.addEventListener('click', () => {
  const blue = !document.documentElement.classList.contains('blue');
  sessionStorage.setItem(paletteKey, String(blue));
  setPalette(blue);
});
