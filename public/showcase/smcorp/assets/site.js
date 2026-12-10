(function () {
  'use strict';

  var PERSONAS = {
    sole: {
      label: 'Sole trader',
      plan: ['Bookkeeping kept up to date in cloud software', 'Quarterly Making Tax Digital updates filed for you', 'Your Self Assessment done well before 31 January']
    },
    landlord: {
      label: 'Landlord',
      plan: ['Rent and expenses tracked property by property', 'Quarterly Making Tax Digital updates filed for you', 'Your Self Assessment done well before 31 January']
    },
    ltd: {
      label: 'Limited company',
      plan: ["Year-end accounts and Corporation Tax filed on time", "Payroll and your director's tax return handled", "Quarterly VAT returns, if you're registered"]
    }
  };

  var TICK = '<svg class="tick" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#0E7C66" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"></path></svg>';

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  /* Persona picker: hero list, plan highlight, form button label */
  function setPersona(key) {
    var p = PERSONAS[key];
    if (!p) return;
    $$('.chip').forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.persona === key ? 'true' : 'false'); });
    var list = $('#persona-plan');
    if (list) {
      list.innerHTML = '';
      p.plan.forEach(function (line) {
        var li = document.createElement('li');
        li.innerHTML = TICK;
        li.appendChild(document.createTextNode(line));
        list.appendChild(li);
      });
    }
    $$('[data-persona-name]').forEach(function (el) { el.textContent = p.label.toLowerCase(); });
    $$('.plan').forEach(function (card) {
      var on = card.dataset.plan === key;
      card.classList.toggle('on', on);
      var btn = $('button', card);
      if (btn) {
        btn.textContent = on ? 'Get my quote' : 'Choose this plan';
        btn.className = 'btn ' + (on ? 'btn-navy' : 'btn-outline');
      }
    });
  }

  $$('.chip').forEach(function (b) {
    b.addEventListener('click', function () { setPersona(b.dataset.persona); });
  });
  $$('.plan').forEach(function (card) {
    var btn = $('button', card);
    if (!btn) return;
    btn.addEventListener('click', function () {
      if (card.classList.contains('on')) {
        var c = document.getElementById('contact');
        if (c) c.scrollIntoView({ behavior: 'smooth' });
      } else {
        setPersona(card.dataset.plan);
      }
    });
  });

  /* Countdown to the next 31 January Self Assessment deadline, in UK time */
  (function countdown() {
    var y, m, d;
    try {
      var parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', year: 'numeric', month: 'numeric', day: 'numeric' }).formatToParts(new Date());
      parts.forEach(function (p) { if (p.type === 'year') y = +p.value; if (p.type === 'month') m = +p.value; if (p.type === 'day') d = +p.value; });
    } catch (e) { var n = new Date(); y = n.getFullYear(); m = n.getMonth() + 1; d = n.getDate(); }
    var today = Date.UTC(y, m - 1, d);
    var dueYear = (m === 1 && d <= 31) ? y : y + 1;
    var due = Date.UTC(dueYear, 0, 31);
    var prev = Date.UTC(dueYear - 1, 0, 31);
    var days = Math.round((due - today) / 86400000);
    var pct = Math.min(100, Math.max(0, Math.round(((today - prev) / (due - prev)) * 100)));
    var label = 'Self Assessment ' + (dueYear - 2) + '/' + String(dueYear - 1).slice(-2);
    var t = $('#sa-title'); if (t) t.textContent = label;
    var el = $('#days-left'); if (el) el.textContent = String(days);
    var dl = $('#days-label'); if (dl) dl.textContent = days === 1 ? 'day until' : 'days until';
    var pl = $('#year-pct'); if (pl) pl.textContent = pct + '%';
    var bar = $('#year-bar');
    if (bar) {
      bar.parentNode.setAttribute('aria-valuenow', String(pct));
      requestAnimationFrame(function () { requestAnimationFrame(function () { bar.style.width = pct + '%'; }); });
    }
  })();

  /* Making Tax Digital checker: a simplified guide, each threshold tested on a different year's return */
  (function checker() {
    var range = $('#income');
    var exact = $('#income-exact');
    if (!range) return;
    var out = $('#income-out');
    var tiers = $$('.tier');
    var verdict = $('#verdict');
    var vt = $('#verdict-title');
    var vb = $('#verdict-body');

    function update(income) {
      income = Math.max(0, Math.round(Number(income) || 0));
      var label = '£' + income.toLocaleString('en-GB');
      out.textContent = label;
      range.setAttribute('aria-valuetext', label);
      var hit = null;
      if (income > 50000) hit = 50000; else if (income > 30000) hit = 30000; else if (income > 20000) hit = 20000;
      tiers.forEach(function (t) { t.classList.toggle('on', Number(t.dataset.min) === hit); });
      verdict.classList.toggle('on', hit !== null);
      var title, body;
      if (hit === 50000) { title = 'Likely already in, from April 2026.'; body = 'If your 2024/25 return showed qualifying income over £50,000, quarterly updates started in April 2026. If that figure is on a later return, you start a year or two later.'; }
      else if (hit === 30000) { title = 'Likely from April 2027.'; body = 'If your 2025/26 return shows qualifying income over £30,000 (and you were not already in), quarterly updates start in April 2027.'; }
      else if (hit === 20000) { title = 'Likely from April 2028.'; body = 'If your 2026/27 return shows qualifying income over £20,000, quarterly updates start in April 2028.'; }
      else { title = 'Not on the current timetable.'; body = 'At £20,000 or less you are outside the announced thresholds for now. We keep an eye on changes for you.'; }
      vt.textContent = title;
      vb.textContent = body;
      return income;
    }
    range.addEventListener('input', function () { var v = update(range.value); if (exact) exact.value = v; });
    if (exact) exact.addEventListener('input', function () {
      if (exact.value === '') return;
      var v = update(exact.value);
      range.value = Math.min(120000, v);
    });
    update(range.value);
  })();

  /* Contact form (concept only: nothing is sent) */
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

  /* Reveal sections as they scroll into view */
  (function reveal() {
    var els = $$('.reveal');
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce || !('IntersectionObserver' in window) || !els.length) return;
    document.documentElement.classList.add('anim');
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) { en.target.classList.add('shown'); io.unobserve(en.target); }
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
    els.forEach(function (el) { io.observe(el); });
  })();
})();
