(function () {
  'use strict';

  var root = document.documentElement;
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var finePointer = window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  var canAnimate = !reduce && 'IntersectionObserver' in window;
  root.classList.add('js');
  if (canAnimate) root.classList.add('anim');

  var LABELS = { sole: 'Sole trader', landlord: 'Landlord', ltd: 'Limited company' };

  function $(sel, ctx) { return (ctx || document).querySelector(sel); }
  function $$(sel, ctx) { return Array.prototype.slice.call((ctx || document).querySelectorAll(sel)); }
  function replay(el, cls) { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); }

  /* Reading progress: a brass rule under the header */
  (function progress() {
    var bar = $('#progress');
    if (!bar) return;
    var ticking = false;
    function draw() {
      ticking = false;
      var max = document.documentElement.scrollHeight - window.innerHeight;
      bar.style.transform = 'scaleX(' + (max > 0 ? Math.min(1, window.scrollY / max) : 0) + ')';
    }
    window.addEventListener('scroll', function () { if (!ticking) { ticking = true; requestAnimationFrame(draw); } }, { passive: true });
    draw();
  })();

  /* Hero ledger: write-in, double underline, stamp; replay on demand */
  var stamp = $('.stamp');
  function playLedger() {
    var ledger = $('.ledger:not([hidden])');
    if (!ledger || !canAnimate) return;
    replay(ledger, 'play');
    if (stamp) {
      stamp.classList.remove('go');
      stamp.classList.add('wait');
      clearTimeout(playLedger.t);
      playLedger.t = setTimeout(function () { stamp.classList.remove('wait'); replay(stamp, 'go'); }, 2100);
    }
  }
  var recheck = $('#recheck');
  if (recheck) recheck.addEventListener('click', playLedger);

  /* Ledger tilts gently towards the pointer */
  (function tilt() {
    var wrap = $('.ledger-wrap');
    var card = $('#tilt');
    if (!wrap || !card || reduce || !finePointer) return;
    wrap.addEventListener('pointermove', function (e) {
      var r = wrap.getBoundingClientRect();
      var x = (e.clientX - r.left) / r.width - 0.5;
      var y = (e.clientY - r.top) / r.height - 0.5;
      card.style.transform = 'perspective(1200px) rotateX(' + (-y * 6).toFixed(2) + 'deg) rotateY(' + (x * 8).toFixed(2) + 'deg)';
    });
    wrap.addEventListener('pointerleave', function () { card.style.transform = ''; });
  })();

  /* Persona picker: chips, ledger, plan highlight, button labels */
  function setPersona(key) {
    if (!LABELS[key]) return;
    $$('.chip').forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.persona === key ? 'true' : 'false'); });
    $$('.ledger').forEach(function (l) { l.hidden = l.dataset.ledger !== key; });
    $$('[data-persona-name]').forEach(function (el) { el.textContent = LABELS[key].toLowerCase(); });
    $$('.plan').forEach(function (card) {
      var on = card.dataset.plan === key;
      card.classList.toggle('on', on);
      var btn = $('button', card);
      if (btn) {
        btn.textContent = on ? 'Get my quote' : 'Choose this plan';
        btn.className = 'btn ' + (on ? 'btn-brass' : 'btn-outline');
      }
    });
    playLedger();
  }
  $$('.chip').forEach(function (b) { b.addEventListener('click', function () { setPersona(b.dataset.persona); }); });
  $$('.plan').forEach(function (card) {
    var btn = $('button', card);
    if (!btn) return;
    btn.addEventListener('click', function () {
      if (card.classList.contains('on')) {
        var c = document.getElementById('contact');
        if (c) c.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth' });
      } else {
        setPersona(card.dataset.plan);
      }
    });
  });
  playLedger();

  /* Countdown to the next 31 January Self Assessment deadline, in UK time */
  var daysLeft = null;
  (function countdown() {
    var y, m, d;
    try {
      new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', year: 'numeric', month: 'numeric', day: 'numeric' })
        .formatToParts(new Date())
        .forEach(function (p) { if (p.type === 'year') y = +p.value; if (p.type === 'month') m = +p.value; if (p.type === 'day') d = +p.value; });
    } catch (e) { var n = new Date(); y = n.getFullYear(); m = n.getMonth() + 1; d = n.getDate(); }
    var dueYear = m === 1 ? y : y + 1;
    daysLeft = Math.round((Date.UTC(dueYear, 0, 31) - Date.UTC(y, m - 1, d)) / 86400000);
    var line = $('#days-line');
    if (line) line.innerHTML = '<span id="days-left">' + daysLeft + '</span> ' + (daysLeft === 1 ? 'day' : 'days') + ' to go';
    var nd = $('#next-days'); if (nd) nd.textContent = daysLeft + (daysLeft === 1 ? ' day' : ' days');
    var sy = $('#sa-year'); if (sy) sy.textContent = (dueYear - 2) + '/' + String(dueYear - 1).slice(-2);
  })();

  /* Count the big day number up when the deadline section scrolls into view */
  function countUp(el, to) {
    if (!el || !canAnimate || to < 2) return;
    var start = null, dur = 1200;
    function step(t) {
      if (start === null) start = t;
      var k = Math.min(1, (t - start) / dur);
      el.textContent = String(Math.round(to * (1 - Math.pow(1 - k, 3))));
      if (k < 1) requestAnimationFrame(step);
    }
    el.textContent = '0';
    requestAnimationFrame(step);
  }

  /* Month bars: hover, focus or tap shows that month's deadline */
  (function months() {
    var tip = $('#month-tip');
    var bars = $$('.m');
    if (!tip || !bars.length) return;
    var base = tip.textContent;
    function show(b) {
      bars.forEach(function (x) { x.classList.toggle('sel', x === b); x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); });
      tip.textContent = b.dataset.tip;
    }
    bars.forEach(function (b) {
      b.setAttribute('aria-pressed', 'false');
      b.addEventListener('mouseenter', function () { show(b); });
      b.addEventListener('focus', function () { show(b); });
      b.addEventListener('click', function () { show(b); });
    });
    $('.months').addEventListener('mouseleave', function () {
      if (document.activeElement && document.activeElement.classList.contains('m')) return;
      bars.forEach(function (x) { x.classList.remove('sel'); x.setAttribute('aria-pressed', 'false'); });
      tip.textContent = base;
    });
  })();

  /* Making Tax Digital checker: one figure, tested against the threshold for the year it comes from */
  (function checker() {
    var range = $('#income');
    var exact = $('#income-exact');
    if (!range) return;
    var out = $('#income-out');
    var fill = $('#th-fill');
    var notches = $$('.th-bar b');
    var tiers = $$('.tier');
    var verdict = $('#verdict');
    var vt = $('#verdict-title');
    var vb = $('#verdict-body');
    var year = '2526';
    var YEARS = {
      '2425': { limit: 50000, notch: 2, start: 'April 2026',
        yes: ['This figure brings you in from April 2026.', 'Qualifying income over £50,000 on your 2024/25 return means quarterly updates from April 2026. If you have not started yet, talk to us this week.'],
        no: ['Not from April 2026 on this figure.', 'Your 2024/25 figure is £50,000 or less. Now check your 2025/26 return against £30,000 for April 2027.'] },
      '2526': { limit: 30000, notch: 1, start: 'April 2027',
        yes: ['This figure brings you in from April 2027.', 'Qualifying income over £30,000 on your 2025/26 return means quarterly updates from April 2027, unless your 2024/25 return already brought you in from April 2026.'],
        no: ['Not from April 2027 on this figure.', 'Your 2025/26 figure is £30,000 or less. Check your 2024/25 return against £50,000, and your 2026/27 return against £20,000 for April 2028.'] },
      '2627': { limit: 20000, notch: 0, start: 'April 2028',
        yes: ['This figure brings you in from April 2028.', 'Qualifying income over £20,000 on your 2026/27 return means quarterly updates from April 2028, unless an earlier return already brought you in.'],
        no: ['Not from April 2028 on this figure.', 'Your 2026/27 figure is £20,000 or less, so this return does not bring you in. An earlier return still might.'] }
    };
    var last = null;
    function update(value) {
      var income = Math.max(0, Math.round(Number(value) || 0));
      var label = '£' + income.toLocaleString('en-GB');
      out.textContent = label;
      range.setAttribute('aria-valuetext', label);
      if (fill) fill.style.width = Math.min(100, income / 1200) + '%';
      var Y = YEARS[year];
      var over = income > Y.limit;
      notches.forEach(function (n, i) { n.classList.toggle('sel', i === Y.notch); });
      tiers.forEach(function (t) { var cur = t.dataset.year === year; t.classList.toggle('cur', cur && !over); t.classList.toggle('on', cur && over); });
      var c = over ? Y.yes : Y.no;
      var key = year + over;
      vt.textContent = c[0];
      vb.textContent = c[1];
      if (key !== last && last !== null && canAnimate && verdict) replay(verdict, 'flash');
      last = key;
      return income;
    }
    range.addEventListener('input', function () {
      var v = update(range.value);
      if (exact) exact.value = v;
    });
    if (exact) exact.addEventListener('input', function () {
      if (exact.value === '') return;
      var v = update(exact.value);
      range.value = Math.min(120000, v);
      if (v > 120000) range.setAttribute('aria-valuetext', '£120,000 or more (you entered £' + v.toLocaleString('en-GB') + ')');
    });
    $$('.yr').forEach(function (b) {
      b.addEventListener('click', function () {
        year = b.dataset.year;
        $$('.yr').forEach(function (x) { x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); });
        update(exact && exact.value !== '' ? exact.value : range.value);
      });
    });
    update(range.value);
  })();

  /* Example dashboard: tap a quarter to see its period and due date */
  (function quarters() {
    var title = $('#toast-title');
    var body = $('#toast-body');
    var toast = $('#toast');
    var Q = {
      1: ['Quarterly update sent to HMRC', 'Tax year to 5 July. Due 7 August.'],
      2: ['Quarterly update sent to HMRC', 'Cumulative to 5 October. Due 7 November.'],
      3: ['Next quarterly update', 'Cumulative to 5 January. Due 7 February.'],
      4: ['Final quarterly update', 'Cumulative to 5 April. Due 7 May.']
    };
    $$('.q').forEach(function (b) {
      b.addEventListener('click', function () {
        $$('.q').forEach(function (x) { x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); });
        var q = Q[b.dataset.q];
        if (title) title.textContent = q[0];
        if (body) body.textContent = q[1];
        if (toast && canAnimate) replay(toast, 'pop');
      });
    });
  })();

  /* Example dashboard: layers drift with the pointer at different depths */
  (function parallax() {
    var board = $('.board');
    if (!board || reduce || !finePointer) return;
    var layers = $$('.layer', board);
    board.addEventListener('pointermove', function (e) {
      var r = board.getBoundingClientRect();
      var x = (e.clientX - r.left) / r.width - 0.5;
      var y = (e.clientY - r.top) / r.height - 0.5;
      layers.forEach(function (l) {
        var dpt = Number(l.dataset.depth) || 10;
        l.style.translate = (x * dpt).toFixed(1) + 'px ' + (y * dpt).toFixed(1) + 'px';
      });
    });
    board.addEventListener('pointerleave', function () { layers.forEach(function (l) { l.style.translate = ''; }); });
  })();

  /* Contact form (concept only: nothing is sent; fields carry no names) */
  (function form() {
    var f = $('#enquiry');
    var thanks = $('#thanks');
    var again = $('#again');
    if (!f || !thanks) return;
    var submit = $('button[type=submit]', f);
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      f.hidden = true;
      thanks.hidden = false;
      var h = $('h3', thanks); if (h) { h.setAttribute('tabindex', '-1'); h.focus(); }
    });
    if (again) again.addEventListener('click', function () {
      f.reset();
      thanks.hidden = true;
      f.hidden = false;
      var first = $('input', f); if (first) first.focus();
    });
    if (submit) submit.disabled = false;
  })();

  /* Reveal sections, draw the chart, grow the month bars and count up as they scroll into view */
  (function reveal() {
    if (!canAnimate) return;
    var targets = $$('.reveal, .months, .board, .step');
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (!en.isIntersecting) return;
        en.target.classList.add('shown');
        if (en.target.classList.contains('dl-main') && daysLeft !== null) countUp($('#days-left'), daysLeft);
        io.unobserve(en.target);
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
    targets.forEach(function (el) { io.observe(el); });
  })();
})();
