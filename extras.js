/* ============================================================
   extras.js  (loaded after app.js; classic scripts share one global scope, so app.js's names are used as they are)

   1. The command sheet: the ☰ menu (views grouped, a live preview, search across views and models, version dots).
   2. Models: a browser of every model, one page per model, and head to head.
   3. Embed: a top-5 widget (?embed=overall|re|...) and the builder page that makes the snippet.
   4. Motion: the loading staircase, count-up with a pop, squash-and-stretch bars. Resting state is always the final state;
      reduced-motion users get the final state straight away.

   app.js calls these names: CS, csSet, csRender, pageHTML, pageControlsHTML, gfAfterRender, loaderHTML, EMBED, renderEmbed, embedError.
   ============================================================ */
(() => {
'use strict';

const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
const QS = new URLSearchParams(location.search);
const EMBED = QS.has('embed');
const REPO = 'https://github.com/kodasdream/gamefeel-benchmark';
const SITE_TITLE = 'The Gamefeel Benchmark';
const DUR = 480;   // count-up length in ms: a bit quicker than the 700 ms of the concept

/* ---------- embed mode: set the page up before app.js finishes loading the data ---------- */
if (EMBED) {
  const root = document.documentElement;
  root.classList.add('is-embed');
  const sys = () => (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  const want = QS.get('theme');
  root.dataset.theme = want === 'dark' || want === 'light' ? want : sys();
  if (want !== 'dark' && want !== 'light') {
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { root.dataset.theme = sys(); if (DATA.length) { deriveFields(); renderEmbed(); } });
  }
}

/* ---------- small helpers ---------- */
const slug = (s) => String(s == null ? '' : s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const famSlug = (d) => slug(d.model);
const effSlug = (d) => slug(d.effort || 'default');
const entSlug = (d) => slug(`${d.model} ${d.effort || 'default'}`);
const eord = (d) => (EFFORT_ORDER[d.effort] ?? -1);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const val = (d, k) => scoreOf(d, k);
const SC_NAME = { overall: 'Overall', create: 'Create', bugfix: 'Debugging', gamefeel: 'Gamefeel', ideas: 'Ideas', visuals: 'Visuals', audio: 'Audio', re: 'RE combined' };
const scName = (k) => SC_NAME[k] || SCOPE_LABEL[k] || k;
const fv = (k, v) => (v == null ? '—' : fmtScope(k, v));
const priceBig = (d) => (d.price == null ? 'n/a' : d.free ? 'Free' : `$${d.price.toFixed(2)}`);
const billing = (d) => (d.basis ? BASIS_WORD[d.basis] || d.basis : '');
const dateText = (s) => { const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? `${shortDate(s)}, ${m[1]}` : String(s || ''); };
const siteBase = () => new URL('./', location.href).href;   // the folder this page is served from, no query or hash
const icoSvg = (p) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
const tagHTML = (t, cls = '') => `<span class="gf-tag ${cls}">${t}</span>`;

/* ---------- pool and ranking ----------
   The pool is every entry the benchmark ranks: the default-off models (swarms, previews) are left out unless ticked on in the model list. */
const inPool = (d) => !(isDefaultOff(d) && (EMBED ? !exportIncluded(d) : state.hidden.has(d.id)));
let POOL = null, MX = {}, FB = {};
const resetMemo = () => { POOL = null; MX = {}; FB = {}; };
const pool = () => POOL || (POOL = DATA.filter(inPool));
const maxOf = (k) => {
  if (MX[k] == null) { let m = 0; pool().forEach((d) => { const v = val(d, k); if (v != null && v > m) m = v; }); MX[k] = m || 1; }
  return MX[k];
};
const famBest = (scope) => {   // each model once, at its best entry for that score, best first
  if (!FB[scope]) FB[scope] = bestPerModel(pool().filter((d) => val(d, scope) != null).sort((a, b) => val(b, scope) - val(a, scope)));
  return FB[scope];
};
const ranked = () => famBest('overall');
const rankIn = (d, scope) => {
  const v = val(d, scope); if (v == null) return null;
  const list = famBest(scope);
  return { rank: 1 + list.filter((x) => x.model !== d.model && val(x, scope) > v).length, of: list.length };
};
const partial = (d) => { const v = SCORE_KEYS.map((k) => d[k]).filter((x) => x != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : -1; };
const bestEntry = (es) => es.slice().sort((a, b) => ((b.avg ?? -1) - (a.avg ?? -1)) || (partial(b) - partial(a)) || (eord(b) - eord(a)))[0];
const famOf = (model) => DATA.filter((d) => d.model === model);
const findEntry = (s) => {   // an entry slug, or a model slug (its best entry)
  if (!s) return null;
  const e = DATA.find((d) => entSlug(d) === s);
  if (e) return e;
  const f = DATA.filter((d) => famSlug(d) === s);
  return f.length ? bestEntry(f) : null;
};
const marks = (d) => `${isNew(d) ? `<span class="newb" style="background:${d.tint}">NEW</span>` : ''}${isWarn(d) ? warnHTML : ''}`;

/* ============================================================
   MOTION
   ============================================================ */
const loaderHTML = () => '<div class="gf-load" role="status" aria-live="polite"><span class="gf-ld" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i></span><span class="gf-ld-t">Loading the data…</span></div>';

let CU = 0;
const ease = (t) => 1 - Math.pow(1 - t, 3);
function pop(n) {
  n.classList.remove('pop'); void n.offsetWidth; n.classList.add('pop');
  n.addEventListener('animationend', () => n.classList.remove('pop'), { once: true });
}
/* [data-count] numbers count up from 0 and give a small pop when they land; data-i staggers them */
function countUps(root) {
  const nodes = [...root.querySelectorAll('[data-count]')];
  if (!nodes.length || REDUCED) return;
  const my = ++CU, t0 = performance.now();
  const items = nodes.map((n) => ({ n, to: +n.dataset.count, dec: +n.dataset.dec || 0, delay: 40 + (+n.dataset.i || 0) * 65, done: false }));
  items.forEach((it) => { it.n.textContent = (0).toFixed(it.dec); });
  const step = (now) => {
    let live = false;
    items.forEach((it) => {
      if (it.done) return;
      if (my !== CU) { it.n.textContent = it.to.toFixed(it.dec); it.done = true; return; }   // a newer page took over: land where we were headed
      const p = (now - t0 - it.delay) / DUR;
      if (p < 0) { live = true; return; }
      if (p >= 1) { it.n.textContent = it.to.toFixed(it.dec); it.done = true; pop(it.n); return; }
      it.n.textContent = (it.to * ease(p)).toFixed(it.dec); live = true;
    });
    if (live) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
/* the bars of app.js's own pages get an index, so the squash can run left to right */
function decorate(st) {
  st.querySelectorAll('.ov-plot .ov-col').forEach((c, i) => c.style.setProperty('--i', i));
  st.querySelectorAll('svg g.col').forEach((g, i) => g.style.setProperty('--i', Math.min(i, 40)));   // the Explorer's columns
  st.querySelectorAll('.ov-podium .ov-pod').forEach((p, pi) => p.querySelectorAll('.ov-mini > span').forEach((s, i) => s.style.setProperty('--i', pi * 2 + i)));
  st.querySelectorAll('ol.rank > li').forEach((li, i) => li.style.setProperty('--i', Math.min(i, 14)));
  st.querySelectorAll('.gf-mc').forEach((c, i) => c.querySelectorAll('.gf-sp').forEach((s) => s.style.setProperty('--i', Math.min(i, 10))));
  st.querySelectorAll('.gf-box').forEach((box) => box.querySelectorAll('.gf-sr, .gf-hr').forEach((r, i) => r.style.setProperty('--i', i)));
}
function motion(st, run) {
  st.classList.toggle('gf-run', Boolean(run) && !REDUCED);   // new elements animate only while this class is on; filter clicks re-render without it
  decorate(st);
  if (run) countUps(st);
}

let lastKey = null, lastNav = null;
const navKey = () => {   // what counts as another page (a filter click or a theme switch is not)
  const t = state.tab;
  if (t === 'explorer') return `explorer|${state.scope}|${state.mode}|${state.scope === 're' ? state.reView + state.reLook : ''}`;
  if (t === 'model') return `model|${state.model}`;
  if (t === 'compare') return `compare|${state.cmpA}|${state.cmpB}`;
  if (t === 'embed') return `embed|${state.emb.scope}`;
  if (t === 'speed') return `speed|${state.metric}`;
  return t;
};
const PAGE_NAME = { overview: '', explorer: 'Explorer', profiles: 'Profiles', speed: 'Speed', ledger: 'Ledger', method: 'Method', custom: 'Custom', views: 'More views', models: 'Models', compare: 'Head to head', embed: 'Embed the top 5' };
function pageTitle() {
  let t = PAGE_NAME[state.tab];
  if (state.tab === 'model') { const d = DATA.find((x) => famSlug(x) === state.model); t = d ? d.model : 'Model'; }
  else if (t == null) t = (EXTRA.find((e) => e[0] === state.tab) || [])[1] || '';
  return t ? `${t} · ${SITE_TITLE}` : SITE_TITLE;
}
/* called by render() once the page is in #stage */
function gfAfterRender() {
  resetMemo();
  const nav = navKey(), key = `${nav}|${META.standard || ''}`;
  const changed = key !== lastKey;
  if (nav !== lastNav && CS.open) csSet(false);   // going somewhere closes the sheet; a version switch from its footer does not
  lastKey = key; lastNav = nav;
  motion($('#stage'), changed);
  document.title = pageTitle();
}
/* the same page again with new options (effort switch, a picked model): keeps the scroll position */
function refreshPage() {
  resetMemo();
  const st = $('#stage'), sc = $('.main'), y = sc.scrollTop;   // .main scrolls, toolbar and all (extras.css "only the header stays put")
  RE_VIEW = 'combined';
  st.innerHTML = `<div class="fig sections">${pageHTML(state.tab)}</div>`;
  sc.scrollTop = y;
  $('#controls .tb-main').innerHTML = controlsHTML();
  writeHash();
  motion(st, true);
  document.title = pageTitle();
}

/* ============================================================
   THE COMMAND SHEET (the ☰ menu, variant A)
   ============================================================ */
const CS = { open: false, dirty: true, q: '', prev: 'overview' };
/* One icon family for the sheet: simple outline glyphs on a 24px grid, one line weight, round joins, drawn after the open-source
   Lucide set (ISC licence, lucide.dev). They take the colour of their tile, so the dark theme and the hover accent need no second set.
   .nd marks a needle that swings when the row is hovered. */
const CS_ICON = {
  overview: icoSvg('<path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"/><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"/>'),
  explorer: icoSvg('<circle cx="12" cy="12" r="10"/><polygon class="nd" points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"/>'),
  profiles: icoSvg('<g opacity=".42"><path d="M12 2.8 21.2 9.5 17.7 20.3H6.3L2.8 9.5Z"/><path d="M12 12.5V2.8M12 12.5l9.2-3M12 12.5l5.7 7.8M12 12.5 6.3 20.3M12 12.5 2.8 9.5"/></g><path d="M12 4.25 17.06 10.83 16.55 18.73 9.44 15.99 5.56 10.38Z"/>'),
  custom: icoSvg('<path d="M21 4h-7M10 4H3M21 12h-9M8 12H3M21 20h-5M12 20H3M14 2v4M8 10v4M16 18v4"/>'),
  views: icoSvg('<rect width="7" height="7" x="3" y="3" rx="1"/><rect width="7" height="7" x="14" y="3" rx="1"/><rect width="7" height="7" x="14" y="14" rx="1"/><rect width="7" height="7" x="3" y="14" rx="1"/>'),
  models: icoSvg('<rect width="16" height="16" x="4" y="4" rx="2"/><rect width="6" height="6" x="9" y="9" rx="1"/><path d="M15 2v2M15 20v2M2 15h2M2 9h2M20 15h2M20 9h2M9 2v2M9 20v2"/>'),
  compare: icoSvg('<path d="M8 3 4 7l4 4"/><path d="M4 7h16"/><path d="m16 21 4-4-4-4"/><path d="M20 17H4"/>'),
  ledger: icoSvg('<path d="M12 3v18"/><rect width="18" height="18" x="3" y="3" rx="2"/><path d="M3 9h18M3 15h18"/>'),
  aeci: icoSvg('<path d="M3 18h18"/><path d="M6 18v-3M10 18v-3M14 18v-3M18 18v-3"/><path d="M5 8h13"/><path d="m15 5 3 3-3 3"/>'),
  speed: icoSvg('<path class="nd g" d="m12 14 4-4"/><path d="M3.34 19a10 10 0 1 1 17.32 0"/>'),
  method: icoSvg('<path d="M10 2v7.527a2 2 0 0 1-.211.896L4.72 20.55a1 1 0 0 0 .9 1.45h12.76a1 1 0 0 0 .9-1.45l-5.069-10.127A2 2 0 0 1 14 9.527V2"/><path d="M8.5 2h7"/><path d="M7 16h10"/>'),
  embed: icoSvg('<path d="m18 16 4-4-4-4"/><path d="m6 8-4 4 4 4"/><path d="m14.5 4-5 16"/>'),
};
const CS_VIEWS = [
  { id: 'overview', g: 'Explore', t: 'Overview', d: 'Top models, leaderboard, every view', k: '1', kw: 'home leaderboard top podium best' },
  { id: 'explorer', g: 'Explore', t: 'Explorer', d: 'Scores, price and size by category', k: '2', kw: 'chart price size category scores columns' },
  { id: 'profiles', g: 'Explore', t: 'Profiles', d: 'Seven scores as one shape per model', k: '3', kw: 'radar shape spider' },
  { id: 'custom', g: 'Explore', t: 'Custom', d: 'Your own weights for each score', k: '7', kw: 'weights budget your own' },
  { id: 'views', g: 'Explore', t: 'More views', d: 'Extra charts and the full ledger', k: '8', kw: 'gallery charts heatmap effort progress quadrant ledger table aeci difficulty' },
  { id: 'models', g: 'Models', t: 'Models', d: 'Every model, one page each', k: '9', kw: 'browse all list pages cards' },
  { id: 'compare', g: 'Models', t: 'Head to head', d: 'Two models, side by side', k: '0', kw: 'compare versus vs two matchup' },
  { id: 'ledger', g: 'More views', t: 'Ledger', d: 'Every column for every entry', k: '5', kw: 'table data csv sort' },   // lives in More views now: no row of its own, but a search finds it
  { id: 'extrahard', g: 'More views', t: 'How Blind Extra Hard is scored', d: 'Worst of 2 and the unfairly hard formula', k: '', kw: 'extra hard unfair worst of 2 two runs formula mae separation eauc human 120 iq' },
  { id: 'aeci', g: 'More views', t: 'Blind Hard on the AECI scale', d: 'Its estimated difficulty on Anthropic’s chart', k: '', kw: 'aeci eci epoch anthropic difficulty hardest estimate irt method infographic' },   // in More views too; a search finds it
  { id: 'speed', g: 'Reference', t: 'Speed', d: 'Tokens per second, minutes per task', k: '4', kw: 'tokens latency fast slow time' },
  { id: 'method', g: 'Reference', t: 'Method', d: 'How RE and Visuals are scored', k: '6', kw: 'how scored re visuals reverse eval' },
  { id: 'embed', g: 'Share', t: 'Embed top 5', d: 'A top-5 widget for your own page', k: '', kw: 'widget iframe share website snippet' },   // lives as the corner button of the sheet, but a search for it still finds it
];
const csActiveId = () => (state.tab === 'model' ? 'models' : EXTRA_KEYS.includes(state.tab) || state.tab === 'ledger' ? 'views' : state.tab);

function csPlace() {
  const h = document.querySelector('header.top').getBoundingClientRect();
  const cs = $('#cs');
  cs.style.setProperty('--cs-hdr', `${Math.round(h.bottom)}px`);
  cs.style.setProperty('--cs-top', `${Math.round(h.bottom + 8)}px`);
  $('#csScrim').style.top = `${Math.round(h.bottom)}px`;
}
function csSet(open) {
  if (open === CS.open) return;
  CS.open = open;
  $('#menuBtn').setAttribute('aria-expanded', String(open));
  document.body.classList.toggle('cs-open', open);
  if (open) {
    const vm = $('#verMenu'); if (vm && !vm.hidden) setVerMenu(false);
    CS.q = ''; $('#csQ').value = ''; CS.prev = csActiveId();
    csPlace();
    csBuild(false);
    $('#cs').hidden = false; $('#csScrim').hidden = false;
    if (!isPhone()) $('#csQ').focus({ preventScroll: true });
  } else {
    $('#cs').hidden = true; $('#csScrim').hidden = true;
  }
}
function csRender() { if (CS.open) csBuild(true); else CS.dirty = true; }
function csBuild(plain) {
  resetMemo();
  $('#csList').classList.toggle('plain', plain);
  $('#csList').innerHTML = csListHTML();
  $('#csSide').innerHTML = csSideHTML(CS.prev);
  $('#csFoot').innerHTML = csFootHTML();
  CS.dirty = false;
}
const csItem = (v, n) => `<button type="button" class="cs-i" data-cs-go="${v.id}" data-prev="${v.id}" data-g="${v.g}" style="--n:${n}"${csActiveId() === v.id ? ' data-active="1"' : ''}><span class="ic">${CS_ICON[v.id] || ''}</span><span class="tx"><b>${v.t}</b><small>${v.d}</small></span>${v.k ? `<kbd>${v.k}</kbd>` : '<span></span>'}</button>`;
function csModels(q) {
  const toks = q.toLowerCase().split(/\s+/).filter(Boolean);
  const by = new Map();
  pool().forEach((d) => {
    const hay = `${d.model} ${d.effort} ${d.lab}`.toLowerCase();
    if (!toks.every((t) => hay.includes(t))) return;
    if (!by.has(d.model)) by.set(d.model, []);
    by.get(d.model).push(d);
  });
  const rk = new Map(ranked().map((d, i) => [d.model, i + 1]));
  return [...by.values()].map((es) => { const b = bestEntry(es); return { b, rank: rk.get(b.model) }; })
    .sort((a, b) => (b.b.avg ?? -1) - (a.b.avg ?? -1)).slice(0, 6);
}
function csListHTML() {
  const q = CS.q.trim().toLowerCase();
  if (!q) {
    let n = 0;
    const grp = (g) => `<section class="cs-g" data-g="${g}"><div class="cs-h">${g}</div>${CS_VIEWS.filter((v) => v.g === g).map((v) => csItem(v, n++)).join('')}</section>`;
    return `<div class="cs-col">${grp('Explore')}</div><div class="cs-col">${grp('Models')}${grp('Reference')}</div>`;
  }
  const toks = q.split(/\s+/);
  const vs = CS_VIEWS.filter((v) => { const hay = `${v.t} ${v.d} ${v.kw}`.toLowerCase(); return toks.every((t) => hay.includes(t)); });
  const ms = csModels(q);
  const html = (vs.length ? `<div class="cs-h">Views</div>${vs.map((v, i) => csItem(v, i)).join('')}` : '') +
    (ms.length ? `<div class="cs-h">Models</div>${ms.map(({ b, rank }) => `<button type="button" class="cs-m" data-cs-model="${famSlug(b)}" data-prev="model" data-mp="${famSlug(b)}"><span class="lg">${iconHTML(b)}</span><span class="tx"><b>${esc(b.model)}</b><small>${esc(b.lab)}${b.effort ? ` · best at ${esc(b.effort)}` : ''}</small></span><span class="s">${b.avg != null ? fmt2(b.avg) : 'partial'}</span>${rank ? `<span class="rk">#${rank}</span>` : '<span></span>'}</button>`).join('')}` : '');
  return `<div class="cs-col">${html || `<div class="cs-empty">Nothing matches “${esc(CS.q)}”.</div>`}</div>`;
}
/* thumbnails drawn from the live data */
function csThumb(id) {
  const R = ranked().slice(0, 8), ks = activeScoreKeys();
  const svg = (x) => `<svg class="cs-thumb" viewBox="0 0 240 140" aria-hidden="true"><rect width="240" height="140" rx="10" fill="var(--zebra)"/>${x}</svg>`;
  if (!R.length) return svg('');
  const f = (r) => `style="fill:${r.tint}"`;
  const mx = R[0].avg || 50;
  const sh = (r, k) => (val(r, k) || 0) / maxOf(k);
  const rpt = (k, v) => { const a = (-90 + (k * 360) / ks.length) * Math.PI / 180; return [120 + Math.cos(a) * 52 * v, 72 + Math.sin(a) * 52 * v].map((n) => n.toFixed(1)).join(','); };
  const poly = (vals) => vals.map((v, k) => rpt(k, v)).join(' ');
  const T = (x, y, t, a = 'middle') => `<text x="${x}" y="${y}" text-anchor="${a}" font-size="10" font-weight="800" fill="var(--ink)" style="font-family:inherit">${t}</text>`;
  switch (id) {
    case 'overview': return svg(R.slice(0, 3).map((r, i) => { const x = 12 + i * 76; return `<rect x="${x}" y="12" width="68" height="116" rx="8" fill="var(--card)" stroke="var(--line)"/><circle cx="${x + 13}" cy="27" r="6" ${f(r)}/><rect x="${x + 24}" y="23" width="30" height="5" rx="2.5" fill="var(--track)"/><rect x="${x + 10}" y="44" width="40" height="11" rx="3" fill="var(--ink)"/>` + ks.map((k, j) => { const h = Math.max(4, sh(r, k) * 56); return `<rect x="${x + 10 + j * 7.6}" y="${120 - h}" width="5.4" height="${h}" rx="1.5" ${f(r)}/>`; }).join(''); }).join(''));
    case 'explorer': return svg('<path d="M12 124h216" stroke="var(--line)"/>' + R.map((r, i) => { const h = (r.avg / mx) * 96; return `<rect x="${16 + i * 27}" y="${124 - h}" width="20" height="${h}" rx="4" ${f(r)}/>`; }).join(''));
    case 'profiles': return svg([1, .66, .33].map((s) => `<polygon points="${poly(ks.map(() => s))}" fill="none" stroke="var(--line)"/>`).join('') + ks.map((k, i) => { const [x, y] = rpt(i, 1).split(','); return `<line x1="120" y1="72" x2="${x}" y2="${y}" stroke="var(--line)"/>`; }).join('') + R.slice(0, 2).reverse().map((r) => `<polygon points="${poly(ks.map((k) => sh(r, k)))}" style="fill:${r.tint};fill-opacity:.22;stroke:${r.tint}" stroke-width="2"/>`).join(''));
    case 'speed': { const t = bestPerModel(pool().filter((d) => d.tps).sort((a, b) => b.tps - a.tps)).slice(0, 6), m = t[0] ? t[0].tps : 1; return svg(t.map((r, i) => `<rect x="14" y="${14 + i * 20}" width="${(r.tps / m) * 200}" height="13" rx="4" ${f(r)}/>`).join('')); }
    case 'ledger': return svg('<rect x="12" y="12" width="216" height="16" rx="5" fill="var(--track)"/>' + Array.from({ length: 6 }, (_, i) => `<rect x="12" y="${34 + i * 16}" width="216" height="14" rx="4" fill="${i % 2 ? 'var(--card)' : 'transparent'}"/><rect x="18" y="${38 + i * 16}" width="${50 + (i * 17) % 30}" height="5" rx="2.5" fill="var(--ink-faint)" opacity=".5"/>` + [0, 1, 2, 3, 4].map((c) => `<rect x="${112 + c * 23}" y="${38 + i * 16}" width="14" height="5" rx="2.5" fill="var(--ink-soft)" opacity=".5"/>`).join('')).join(''));
    case 'method': return svg([['Tasks', 14], ['Judge', 90], ['Score', 166]].map(([t, x]) => `<rect x="${x}" y="46" width="60" height="48" rx="9" fill="var(--card)" stroke="var(--line)"/>${T(x + 30, 75, t)}`).join('') + '<path d="M76 70h12M152 70h12" stroke="var(--azure)" stroke-width="2" stroke-linecap="round"/>');
    case 'custom': return svg([.8, .45, .65, .3].map((p, i) => `<rect x="36" y="${26 + i * 26}" width="170" height="5" rx="2.5" fill="var(--track)"/><rect x="36" y="${26 + i * 26}" width="${170 * p}" height="5" rx="2.5" fill="var(--azure)"/><circle cx="${36 + 170 * p}" cy="${28.5 + i * 26}" r="7" fill="var(--card)" stroke="var(--azure)" stroke-width="2.5"/><rect x="12" y="${25 + i * 26}" width="16" height="7" rx="3" fill="var(--ink-faint)" opacity=".5"/>`).join(''));
    case 'views': return svg([[12, 12], [124, 12], [12, 74], [124, 74]].map(([x, y], i) => `<rect x="${x}" y="${y}" width="104" height="56" rx="8" fill="var(--card)" stroke="var(--line)"/>` + (i === 0 ? R.slice(0, 6).map((r, k) => `<rect x="${x + 10 + k * 14}" y="${y + 46 - (r.avg / mx) * 36}" width="9" height="${(r.avg / mx) * 36}" rx="2" ${f(r)}/>`).join('') : i === 1 ? R.map((r, k) => `<circle cx="${x + 12 + k * 11}" cy="${y + 44 - (r.avg / mx) * 30}" r="3.5" ${f(r)}/>`).join('') : i === 2 ? `<path d="M${x + 10} ${y + 40}L${x + 38} ${y + 30} ${x + 66} ${y + 20} ${x + 94} ${y + 10}" stroke="var(--azure)" stroke-width="2.5" fill="none" stroke-linecap="round"/>` : Array.from({ length: 12 }, (_, k) => `<rect x="${x + 10 + (k % 6) * 14}" y="${y + 10 + Math.floor(k / 6) * 20}" width="11" height="15" rx="3" fill="var(--azure)" opacity="${(.2 + ((k * 5) % 7) * .1).toFixed(2)}"/>`).join(''))).join(''));
    case 'models': return svg(R.slice(0, 8).map((r, i) => { const x = 12 + (i % 4) * 57, y = 12 + Math.floor(i / 4) * 64; return `<rect x="${x}" y="${y}" width="51" height="56" rx="8" fill="var(--card)" stroke="var(--line)"/><circle cx="${x + 12}" cy="${y + 13}" r="6" ${f(r)}/><rect x="${x + 22}" y="${y + 11}" width="21" height="4" rx="2" fill="var(--track)"/><rect x="${x + 8}" y="${y + 26}" width="${(r.avg / mx) * 34}" height="6" rx="3" ${f(r)}/>` + [0, 1, 2, 3, 4, 5, 6].map((j) => `<rect x="${x + 8 + j * 5.2}" y="${y + 50 - Math.max(3, sh(r, ks[j] || ks[0]) * 12)}" width="3.6" height="${Math.max(3, sh(r, ks[j] || ks[0]) * 12)}" rx="1" ${f(r)} opacity=".85"/>`).join(''); }).join(''));
    case 'compare': { const a = R[0], b = R[1] || R[0]; return svg(ks.concat('overall').map((k, i) => { const wa = clamp(sh(a, k), .04, 1) * 100, wb = clamp(sh(b, k), .04, 1) * 100; return `<rect x="${118 - wa}" y="${14 + i * 15}" width="${wa}" height="10" rx="3" ${f(a)}/><rect x="122" y="${14 + i * 15}" width="${wb}" height="10" rx="3" ${f(b)} opacity=".75"/>`; }).join('') + '<line x1="120" y1="8" x2="120" y2="134" stroke="var(--line)"/>'); }
    case 'embed': return svg('<rect x="40" y="10" width="160" height="120" rx="10" fill="var(--card)" stroke="var(--line)"/><rect x="50" y="20" width="70" height="6" rx="3" fill="var(--ink)"/>' + R.slice(0, 5).map((r, i) => `<circle cx="56" cy="${44 + i * 16}" r="4.5" ${f(r)}/><rect x="66" y="${41 + i * 16}" width="${(r.avg / mx) * 106}" height="6" rx="3" ${f(r)} opacity=".9"/><rect x="176" y="${41 + i * 16}" width="14" height="6" rx="3" fill="var(--ink-faint)" opacity=".5"/>`).join(''));
    case 'aeci': { const X = (v) => 20 + ((v - 175) / 50) * 200; return svg([['', 200.3], ['', 199], ['', 198], ['', 190], ['', 183]].map(([, v], i) => { const y = 22 + i * 24;
      return `<rect x="20" y="${y}" width="200" height="8" rx="4" fill="var(--track)"/>` + (i === 0 ? `<rect x="${X(193)}" y="${y}" width="${X(211) - X(193)}" height="8" rx="4" fill="var(--azure)" opacity=".3"/>` : '') +
        `<rect x="${X(v) - 2}" y="${y - 3}" width="4" height="14" rx="2" fill="${i === 0 ? 'var(--azure)' : 'var(--ink-faint)'}"/>`; }).join('')); }
    default: return svg('');
  }
}
function csModelThumb(b) {
  const ks = activeScoreKeys();
  return `<svg class="cs-thumb" viewBox="0 0 240 140" aria-hidden="true"><rect width="240" height="140" rx="10" fill="var(--zebra)"/>${ks.map((k, i) => { const h = Math.max(5, ((val(b, k) || 0) / maxOf(k)) * 96), w = 20, x = 18 + i * 30; return `<rect x="${x}" y="${124 - h}" width="${w}" height="${h}" rx="4" style="fill:${b.tint}"/>`; }).join('')}<path d="M12 124h216" stroke="var(--line)"/></svg>`;
}
function csSideHTML(id, mp) {
  resetMemo();
  let head;
  const mine = id === 'model' && mp ? pool().filter((d) => famSlug(d) === mp) : [];
  if (mine.length) {
    const b = bestEntry(mine), r = rankIn(b, 'overall');
    head = `<div class="cs-prev">${csModelThumb(b)}<h4>${esc(b.model)}</h4><p>${r ? `#${r.rank} of ${r.of} overall · ` : ''}${esc(b.effort || 'default effort')} · ${esc(priceText(b))}.</p></div>`;
  } else {
    const v = CS_VIEWS.find((x) => x.id === id) || CS_VIEWS[0];
    head = `<div class="cs-prev">${csThumb(v.id)}<h4>${v.t}</h4><p>${v.d}.</p></div>`;
  }
  // the preview, then the live top 3 (the line about the data lives in the footer, which has the room: user, 2026-12-09)
  const top = ranked().slice(0, 3);
  return head + `<div class="cs-live"><div class="lh"><span>Top 3 right now</span><span class="cs-chip">${esc(META.standard || '')}</span></div>` +
    top.map((d, i) => `<div class="lr"><span class="rk">#${i + 1}</span>${iconHTML(d)}<span class="n">${esc(d.model)} <small>${esc(d.effort || '')}</small></span><b>${fmt2(d.avg)}</b></div>`).join('') + '</div>';
}
// the footer's line about the data, after the version picker (which already names the version); it wraps between facts, never inside one
function csFactsHTML() {
  const done = DATA.filter((d) => d.complete).length;
  const facts = [`${DATA.length} entries`, `${done} fully scored`, META.updated && `updated ${shortDate(META.updated)}`].filter(Boolean);
  return `<span class="cs-facts">${facts.map((f) => `<span>${esc(f)}</span>`).join(' · ')}</span>`;
}
function csFootHTML() {
  const vs = VERSIONS && VERSIONS.versions ? VERSIONS.versions.slice().reverse() : [];
  const dots = vs.map((v) => { const on = v.id === META.standard; return `<button type="button" class="cs-vd${on ? ' on' : ''}" data-cs-ver="${esc(v.id)}" aria-pressed="${on}" aria-label="${esc(v.id)}, ${esc(v.date)}, ${v.entries} entries" title="${esc(v.id)} · ${esc(v.date)} · ${v.entries} entries${v.is_latest ? ' · latest' : ''}"></button>`; }).join('');
  const csv = (META.version_info && META.version_info.csv) || 'data/gamefeelbench.csv';
  return (dots ? `<span class="cs-cap">Version</span><span class="cs-vds" role="group" aria-label="Benchmark version">${dots}</span><span class="cs-vl">${esc(META.standard || '')}</span>` : '') +
    csFactsHTML() + `<span class="sp"></span><a href="${esc(csv)}" download><svg viewBox="0 0 14 14" aria-hidden="true"><path d="M7 2v7.2M4 6.6 7 9.6l3-3M2.5 11.8h9" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>CSV</a>` +
    `<a href="${REPO}" target="_blank" rel="noopener"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="m5.5 4.5-3.5 3.5 3.5 3.5M10.5 4.5 14 8l-3.5 3.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>GitHub</a>` +
    `<button type="button" class="cs-embed" data-cs-go="embed" data-prev="embed" title="Embed a top-5 widget on your own page">${CS_ICON.embed}<span>Embed</span></button>`;   // the bottom-right corner of the sheet
}
function csNav(id) {
  csSet(false);
  state.tab = id;
  render();
}
function csModelGo(s) {
  csSet(false);
  state.tab = 'model'; state.model = s; state.modelEffort = '';
  render();
}
function csInit() {
  $('#csScrim').addEventListener('click', () => csSet(false));
  // the logo and the name in the header go back to the main page (a modified click still opens #overview in a new tab)
  $('#brand').addEventListener('click', (e) => {
    if (e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    csSet(false);
    state.tab = 'overview';
    render();
  });
  $('#csQ').addEventListener('input', (e) => { CS.q = e.target.value; csBuild(true); });
  $('#cs').addEventListener('click', (e) => {
    const go = e.target.closest('[data-cs-go]'); if (go) { csNav(go.dataset.csGo); return; }
    const m = e.target.closest('[data-cs-model]'); if (m) { csModelGo(m.dataset.csModel); return; }
    const v = e.target.closest('[data-cs-ver]');
    if (v) { if (v.dataset.csVer !== META.standard) switchVersion(v.dataset.csVer); }
  });
  const preview = (e) => {
    const b = e.target.closest && e.target.closest('[data-prev]'); if (!b) return;
    const id = b.dataset.prev, mp = b.dataset.mp || '';
    if (id === CS.prev && !mp) return;
    CS.prev = id; $('#csSide').innerHTML = csSideHTML(id, mp);
  };
  $('#cs').addEventListener('mouseover', preview);
  $('#cs').addEventListener('focusin', preview);
  $('#cs').addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { $('#menuBtn').focus(); return; }   // app.js's own Escape handler closes the sheet
    const items = [...$('#cs').querySelectorAll('.cs-i, .cs-m')];
    if (e.key === 'Enter' && e.target.id === 'csQ') { if (items[0]) { e.preventDefault(); items[0].click(); } return; }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key) || !items.length) return;
    const at = items.indexOf(document.activeElement);
    let next;
    if (e.key === 'ArrowDown') next = at < 0 ? 0 : Math.min(items.length - 1, at + 1);
    else if (e.key === 'ArrowUp') next = at <= 0 ? -1 : at - 1;
    else if (e.target.id === 'csQ') return;
    else next = e.key === 'Home' ? 0 : items.length - 1;
    e.preventDefault();
    const to = next < 0 ? $('#csQ') : items[next];
    to.focus();
    preview({ target: to });   // focusin does this too; calling it here keeps the preview in step if the window is not focused
  });
  addEventListener('resize', () => { if (CS.open) csPlace(); });
}

/* ============================================================
   MODELS: browser, model page, head to head
   ============================================================ */
const MB = { sort: 'overall', pick: [] };
const SORTS = [['overall', 'Overall'], ['re', 'RE'], ['price', 'Price'], ['speed', 'Speed'], ['new', 'Newest'], ['az', 'A–Z']];

function families() {
  const q = state.q.trim().toLowerCase();
  const by = new Map();
  pool().forEach((d) => {
    if (state.openOnly && !d.openWeights) return;
    if (state.hideUnrel && d.unreleased) return;
    if (q && !`${d.model} ${d.effort} ${d.lab}`.toLowerCase().includes(q)) return;
    if (!by.has(d.model)) by.set(d.model, []);
    by.get(d.model).push(d);
  });
  const out = [...by.values()].map((es) => {
    es.sort((a, b) => eord(b) - eord(a));
    const prices = es.map((e) => e.price).filter((p) => p != null);
    return {
      model: es[0].model, es, best: bestEntry(es),
      re: Math.max(...es.map((e) => val(e, 're') ?? -1)), minP: prices.length ? Math.min(...prices) : null, maxP: prices.length ? Math.max(...prices) : null,
      tps: Math.max(...es.map((e) => e.tps ?? -1)), added: es.map((e) => e.addedAt || '').sort().pop(),
    };
  });
  const cmp = {
    overall: (a, b) => (b.best.avg ?? -1) - (a.best.avg ?? -1) || partial(b.best) - partial(a.best),
    re: (a, b) => b.re - a.re,
    price: (a, b) => (a.minP ?? 1e9) - (b.minP ?? 1e9),
    speed: (a, b) => b.tps - a.tps,
    new: (a, b) => (b.added || '').localeCompare(a.added || ''),
    az: (a, b) => a.model.localeCompare(b.model),
  }[MB.sort];
  return out.sort(cmp);
}
const priceRange = (f) => {
  if (f.minP == null) return 'no price';
  if (f.maxP === 0) return 'free';
  const p = (v) => (v === 0 ? 'free' : `$${v.toFixed(2)}`);
  return `${f.minP === f.maxP ? p(f.minP) : `${p(f.minP)} – ${p(f.maxP)}`} / task`;
};
// the card's seven bars, each labelled underneath with its score's short name (as on the Overview's top 3)
const spark = (d) => `<span class="gf-sp" aria-hidden="true">${activeScoreKeys().map((k) => { const v = val(d, k); return `<i style="--h:${v == null ? 0 : Math.max(8, (v / maxOf(k)) * 100).toFixed(0)}%" data-tip="${esc(scName(k))} · ${fv(k, v)}"></i>`; }).join('')}</span>` +
  `<span class="gf-spl" aria-hidden="true">${activeScoreKeys().map((k) => `<em>${OV_ABBR[k] || k.slice(0, 2).toUpperCase()}</em>`).join('')}</span>`;

function cardHTML(f, i, rk) {
  const b = f.best, fs = famSlug(b), r = rk.get(f.model);
  const open = f.es.some((e) => e.openWeights), unrel = f.es.every((e) => e.unreleased);
  const picked = MB.pick.includes(entSlug(b));
  return `<article class="gf-mc${picked ? ' picked' : ''}" style="--c:${b.tint}" data-fam="${fs}">` +
    `<button type="button" class="gf-mc-link" data-open="model/${fs}" aria-label="Open ${esc(f.model)}"></button>` +
    `<header>${iconHTML(b)}<div class="gf-mc-t"><b>${esc(f.model)}</b><small>${esc(b.lab)}</small></div>${r ? `<span class="gf-mc-rank">#${r}</span>` : ''}</header>` +
    `<div class="gf-mc-badges">${f.es.some(isNew) ? `<span class="newb" style="background:${b.tint}">NEW</span>` : ''}${isWarn(b) ? warnHTML : ''}${open ? tagHTML('open weights', 'good') : ''}${unrel ? tagHTML('unreleased') : ''}${b.complete ? '' : tagHTML('partial record')}</div>` +
    `<div class="gf-mc-score">${b.avg != null ? `<span class="n" data-count="${b.avg}" data-dec="2" data-i="${Math.min(i, 10)}">${fmt2(b.avg)}</span><small>overall${b.effort ? ` · ${esc(b.effort)}` : ''}</small>` : `<span class="n none">—</span><small>no overall score yet</small>`}</div>` +
    spark(b) +
    `<div class="gf-mc-eff">${f.es.map((e) => `<button type="button" class="gf-ec" data-open="model/${fs}/${effSlug(e)}" title="${esc(modelEffort(e))}${e.avg != null ? ` · ${fmt2(e.avg)}` : ' · partial run'}">${esc(e.effort || 'Default')}${e.avg != null ? `<i>${e.avg.toFixed(1)}</i>` : ''}</button>`).join('')}</div>` +
    `<footer><span>${esc(priceRange(f))}</span>${f.tps > 0 ? `<span>${Math.round(f.tps)} tok/s</span>` : ''}<button type="button" class="gf-pick${picked ? ' on' : ''}" data-gf="pick" data-v="${entSlug(b)}" aria-pressed="${picked}">${picked ? '✓ Picked' : '+ Compare'}</button></footer>` +
    `</article>`;
}
function trayHTML() {
  const es = MB.pick.map(findEntry).filter(Boolean);
  if (!es.length) return '';
  const chips = es.map((e) => `<span class="gf-tc" style="--c:${e.tint}">${iconHTML(e)}<b>${esc(e.model)}</b><small>${esc(e.effort || '')}</small><button type="button" data-gf="unpick" data-v="${entSlug(e)}" aria-label="Remove ${esc(e.model)}">×</button></span>`).join('');
  return `<span class="gf-tray-t">Head to head</span>${chips}${es.length < 2 ? '<span class="gf-tray-h">Pick one more model</span>' : ''}<span class="sp"></span><button type="button" class="gf-btn ghost" data-gf="clear">Clear</button><button type="button" class="gf-btn pri" data-gf="go"${es.length < 2 ? ' disabled' : ''}>Compare →</button>`;
}
function modelsHTML() {
  const rk = new Map(ranked().map((d, i) => [d.model, i + 1]));
  const fams = families();
  const nEntries = fams.reduce((a, f) => a + f.es.length, 0);
  MB.pick = MB.pick.filter((s) => findEntry(s));
  return `<div class="gf-pg gf-models"><section class="card gf-head"><div class="kick">THE GAMEFEEL BENCHMARK${standardTag()}</div><h2>Every model</h2>` +
    `<p class="sub">${fams.length} models, ${nEntries} entries. Open one for its scores, price and reasoning-effort ladder, or pick two for a head to head.</p>` +
    `<div class="gf-bar"><span class="seg-cap">Sort</span><div class="gf-seg" role="group" aria-label="Sort models">${SORTS.map(([k, l]) => `<button type="button" data-gf="sort" data-v="${k}" class="${MB.sort === k ? 'on' : ''}" aria-pressed="${MB.sort === k}">${l}</button>`).join('')}</div><span class="sp"></span><button type="button" class="gf-btn" data-open="compare">Head to head →</button></div></section>` +
    (fams.length ? `<div class="gf-grid">${fams.map((f, i) => cardHTML(f, i, rk)).join('')}</div>` : '<section class="card gf-nf"><h2>No model matches</h2><p class="sub">The open-weights switch, the unreleased switch or the search box in the header is hiding every model.</p></section>') +
    `<div class="gf-tray" id="gfTray"${MB.pick.length ? '' : ' hidden'}>${trayHTML()}</div></div>`;
}
function updatePick() {   // the tray and the cards' buttons, without re-drawing the page
  const tray = $('#gfTray'); if (!tray) return;
  tray.innerHTML = trayHTML(); tray.hidden = !MB.pick.length;
  document.querySelectorAll('.gf-mc').forEach((c) => {
    const b = c.querySelector('.gf-pick'); const on = MB.pick.includes(b.dataset.v);
    c.classList.toggle('picked', on); b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); b.textContent = on ? '✓ Picked' : '+ Compare';
  });
}

const notFound = (title, text) => `<div class="gf-pg"><section class="card gf-nf"><div class="kick">THE GAMEFEEL BENCHMARK${standardTag()}</div><h2>${esc(title)}</h2><p class="sub">${esc(text)}</p><button type="button" class="gf-btn pri" data-open="models">Browse every model</button></section></div>`;
const tile = (label, big, sub, extra = '') => `<div class="gf-st"><span class="l">${label}</span><span class="v">${big}</span><span class="s">${sub}</span>${extra}</div>`;

const modelEntries = () => DATA.filter((d) => famSlug(d) === state.model).sort((a, b) => eord(b) - eord(a));
const currentModelEntry = () => { const es = modelEntries(); return es.length ? (state.modelEffort && es.find((e) => effSlug(e) === state.modelEffort)) || bestEntry(es) : null; };
function modelHTML() {
  const es = modelEntries();
  if (!es.length) return notFound('Model not found', `There is no model called “${state.model}” in ${META.standard || 'this version'}.`);
  const d = currentModelEntry();
  const hiddenOff = !inPool(d);
  const ks = activeScoreKeys();
  const ov = rankIn(d, 'overall'), reR = rankIn(d, 're');
  const legacyRE = d.reLegacy;
  const tiles = [
    tile('Overall', d.avg != null ? `<span data-count="${d.avg}" data-dec="2" data-i="0">${fmt2(d.avg)}</span>` : '—', d.avg != null ? (ov && !hiddenOff ? `#${ov.rank} of ${ov.of} models` : 'left out of the default ranking') : 'partial record: not ranked'),
    tile('Gamefeel RE', d.re_combined != null ? `<span data-count="${d.re_combined}" data-dec="2" data-i="1">${fmt2(d.re_combined)}</span>${legacyRE ? '†' : ''}` : '—', d.re_combined != null ? `${reR && !hiddenOff ? `#${reR.rank} of ${reR.of} · ` : ''}${esc(reParts(d))}` : 'not run'),
    tile('Price per task', priceBig(d), d.price == null ? 'no price given' : d.free ? 'free to run' : esc(billing(d) ? `${billing(d)} billing` : 'billing not stated')),
    tile('Speed', d.tps != null ? `<span data-count="${d.tps}" data-dec="0" data-i="2">${Math.round(d.tps)}</span>` : '—', `tokens per second${d.timeMin != null ? ` · ${d.timeMin} min per task` : ''}`),
    tile('Context', esc(d.context || '—'), d.compress != null ? `${d.compress} context compressions per task` : 'window size'),
    tile(d.openWeights ? 'Open weights' : 'Weights', d.openWeights ? (d.size != null ? `${d.size} GB` : 'yes') : 'closed', d.openWeights ? esc(d.sizeBasis || 'published') : 'not published'),
  ].join('');
  const badges = [d.complete ? '' : tagHTML('partial record'), d.openWeights ? tagHTML('open weights', 'good') : '', d.unreleased ? tagHTML('unreleased build') : '', hiddenOff ? tagHTML('off by default') : '', d.firstSeen ? tagHTML(`released ${esc(dateText(d.firstSeen))}`) : '', d.addedAt ? tagHTML(`added ${esc(dateText(d.addedAt))}`) : ''].filter(Boolean).join('');
  const ladder = es.length > 1 ? `<div class="gf-eff" role="group" aria-label="Reasoning effort">${es.map((e) => `<button type="button" data-gf="effort" data-v="${effSlug(e)}" class="${e === d ? 'on' : ''}" aria-pressed="${e === d}">${esc(e.effort || 'Default')}${e.avg != null ? `<i>${e.avg.toFixed(1)}</i>` : ''}</button>`).join('')}</div>` : '';
  const withSel = ddHTML({ act: 'cmpwith', cls: 'gf-mh-cmp', label: 'Compare with another model', text: 'Compare with…', ph: true, search: 'Search models or labs',
    items: ranked().filter((x) => x.model !== d.model).map((x) => ddEntry(x)) });
  const hero = `<section class="card gf-mh" style="--c:${d.tint}"><div class="gf-mh-top"><span class="gf-mh-lg">${iconHTML(d)}</span><div class="gf-mh-t"><div class="kick">${esc(d.lab).toUpperCase()}</div><h2>${esc(d.model)}${marks(d)}</h2><div class="gf-tags">${badges}</div></div><div class="gf-mh-act">${withSel}<button type="button" class="gf-btn" data-gf="copylink">Copy link</button></div></div>${ladder}<div class="gf-sts">${tiles}</div></section>`;

  // the seven scores, each bar against the best score in that category
  const rows = ks.map((k) => {
    const v = val(d, k), top = famBest(k)[0], r = rankIn(d, k), mx = maxOf(k);
    const gap = v != null && top ? v - val(top, k) : null;
    return `<div class="gf-sr"><span class="l">${esc(scName(k))}</span><span class="b"><i style="--w:${v == null ? 0 : Math.max(1.5, (v / mx) * 100).toFixed(1)}%;--c:${d.tint}"></i></span><b class="v">${fv(k, v)}${k === 're' && legacyRE ? '†' : ''}</b><em>${r && !hiddenOff ? `#${r.rank}` : ''}</em><small>${gap == null ? '' : gap >= -0.005 ? 'leads' : `${fv(k, gap)} vs ${esc(top.model)}`}</small></div>`;
  }).join('');
  const scores = `<section class="card gf-box"><h3>Scores</h3><p class="sub">Each bar is drawn against the best model in that category, so a full bar means the leader. Ranks count each model once, at its best effort.</p>${rows}${legacyRE ? `<p class="foot">${esc(legacyFootnote([d], 're_combined'))}</p>` : ''}</section>`;

  // RE parts (v1.5.2 and later)
  let parts = '';
  if (activeReMode() === 'v152') {
    const pm = (key) => { let m = 0; pool().forEach((x) => { const v = valOfPart(x, key); if (v != null && v > m) m = v; }); return m || 1; };
    parts = `<section class="card gf-box"><h3>Reverse-evaluation parts</h3><p class="sub">${esc(reParts(d))}. ${esc(RE_RULE)}</p>${RE_PARTS.map(([key, label, w]) => {
      const v = valOfPart(d, key), old = isPartLegacy(d, key);
      return `<div class="gf-sr part"><span class="l">${esc(label)} <small>×${w}</small></span><span class="b"><i style="--w:${v == null ? 0 : Math.max(1.5, (v / pm(key)) * 100).toFixed(1)}%;--c:${RE_PART_COLOR[key]}"></i></span><b class="v">${v == null ? 'not run' : fmt2(v)}${old ? '†' : ''}</b><em></em><small></small></div>`;
    }).join('')}</section>`;
  }

  // effort ladder
  const hasLadder = es.length > 1;
  let ladderCard = '';
  if (hasLadder) {
    const full = es.filter((e) => e.avg != null && e.price > 0), hi = full[0], lo = full[full.length - 1];
    let verdict = '';
    if (full.length > 1 && hi !== lo) {
      const gain = hi.avg - lo.avg, x = hi.price / lo.price;
      verdict = `<p class="gf-vd">Going from <b>${esc(lo.effort || 'default')}</b> to <b>${esc(hi.effort || 'default')}</b> ${Math.abs(gain) < 0.05 ? 'changes the overall score by almost nothing' : `${gain > 0 ? 'adds' : 'costs'} <b>${Math.abs(gain).toFixed(2)}</b> points`} and ${x >= 1.05 ? `costs <b>${x.toFixed(1)}×</b> as much per task` : x <= 0.95 ? `is <b>${(1 / x).toFixed(1)}×</b> cheaper per task` : 'costs about the same per task'}.</p>`;
    }
    ladderCard = `<section class="card gf-box"><h3>Reasoning effort</h3>${verdict}<div class="tscroll"><table class="gf-tbl"><thead><tr><th>Effort</th><th>Overall</th><th>RE</th><th>Price / task</th><th>Min / task</th><th>Tok/s</th></tr></thead><tbody>${es.map((e) => `<tr class="${e === d ? 'on' : ''}"><th><button type="button" data-gf="effort" data-v="${effSlug(e)}">${esc(e.effort || 'Default')}</button></th><td>${e.avg != null ? fmt2(e.avg) : '—'}</td><td>${fv('re', e.re_combined)}</td><td>${e.price == null ? '—' : e.free ? 'free' : `$${e.price.toFixed(2)}`}</td><td>${e.timeMin ?? '—'}</td><td>${e.tps != null ? Math.round(e.tps) : '—'}</td></tr>`).join('')}</tbody></table></div></section>`;
  }

  // rivals
  const mine = entSlug(d);
  const rivalRow = (x) => `<div class="gf-rv"><span class="who">${iconHTML(x)}<span class="nm"><b>${esc(x.model)}</b>${x.effort ? `<small>${esc(x.effort)}</small>` : ''}</span></span><span class="sc">${fmt2(x.avg)}</span><span class="pr">${esc(priceLabel(x))}</span><button type="button" class="gf-btn ghost" data-open="compare/${mine}/${entSlug(x)}">Compare</button></div>`;
  let rivals = '';
  if (d.avg != null) {
    const near = ranked().filter((x) => x.model !== d.model).sort((a, b) => Math.abs(a.avg - d.avg) - Math.abs(b.avg - d.avg)).slice(0, 3).sort((a, b) => b.avg - a.avg);
    const cheap = d.price > 0 ? pool().filter((x) => x.model !== d.model && x.avg != null && x.avg >= d.avg - 2 && x.price != null && x.price < d.price).sort((a, b) => a.price - b.price).slice(0, 3) : [];
    rivals = `<section class="card gf-box"><h3>Rivals</h3><div class="gf-rvs"><div><h4>Closest in overall score</h4>${near.map(rivalRow).join('') || '<p class="sub">No other model has every score.</p>'}</div><div><h4>Cheaper, within 2 points</h4>${cheap.map(rivalRow).join('') || `<p class="sub">${d.price > 0 ? 'Nothing cheaper scores this close.' : 'Free already.'}</p>`}</div></div></section>`;
  }
  return `<div class="gf-pg gf-model">${hero}<div class="gf-two">${scores}${parts || ladderCard}</div>${parts && ladderCard ? ladderCard : ''}${rivals}</div>`;
}

/* ---------- head to head ---------- */
function compareDefaults() {
  const top = ranked();
  let a = findEntry(state.cmpA), b = findEntry(state.cmpB);
  if (!a) a = top.find((x) => x !== b) || null;
  if (!b || b === a) b = top.find((x) => x !== a && x.model !== (a && a.model)) || top.find((x) => x !== a) || null;
  return [a, b];
}
function matchups() {
  const top = ranked();
  const out = [];
  if (top.length > 1) out.push(['#1 vs #2', entSlug(top[0]), entSlug(top[1])]);
  const open = top.find((x) => x.openWeights);
  if (open) { const vs = top[0] === open ? top[1] : top[0]; if (vs) out.push(['Best open weights vs ' + (top[0] === open ? '#2' : '#1'), entSlug(open), entSlug(vs)]); }
  const cheap = top.slice(1, 10).filter((x) => x.price != null).sort((a, b) => a.price - b.price)[0];
  if (cheap && top[0]) out.push(['Cheapest top 10 vs #1', entSlug(cheap), entSlug(top[0])]);
  const es = top[0] ? famOf(top[0].model).filter((x) => x.avg != null).sort((a, b) => eord(a) - eord(b)) : [];
  if (es.length > 1) out.push([`${top[0].model}: ${es[0].effort || 'default'} vs ${es[es.length - 1].effort || 'default'}`, entSlug(es[0]), entSlug(es[es.length - 1])]);
  return out;
}
function entryPicker(sel, side) {   // head to head: the A or B model, as a dropdown with every entry
  const cur = findEntry(sel), list = pool().slice();
  if (cur && !list.includes(cur)) list.push(cur);
  return ddHTML({ act: 'cmp', v: side, label: side === 'a' ? 'First model' : 'Second model', search: 'Search models or labs',
    icon: cur ? iconHTML(cur) : '', text: cur ? `${esc(cur.model)} <small>${esc(cur.effort || 'Default')}</small>` : 'Pick a model', ph: !cur,
    items: famEntries(list).map((e) => ddEntry(e, e === cur ? { on: true } : {})) });
}
function compareHTML() {
  const [A, B] = compareDefaults();
  if (!A || !B) return notFound('Head to head', 'There are not two ranked models in this version to compare.');
  state.cmpA = entSlug(A); state.cmpB = entSlug(B);
  const ks = ['overall', ...activeScoreKeys()];
  const side = (d, i) => { const r = rankIn(d, 'overall'); return `<div class="gf-hc" style="--c:${d.tint}"><span class="lg">${iconHTML(d)}</span><div class="t"><b>${esc(d.model)}${marks(d)}</b><small>${esc(d.effort || 'default effort')} · ${esc(d.lab)}</small></div><div class="n">${d.avg != null ? `<span data-count="${d.avg}" data-dec="2" data-i="${i}">${fmt2(d.avg)}</span>` : '—'}<small>${r ? `#${r.rank} of ${r.of}` : 'not ranked'}</small></div><button type="button" class="gf-btn ghost" data-open="model/${famSlug(d)}/${effSlug(d)}">Open page</button></div>`; };
  const win = (a, b, lowWins) => (a == null && b == null ? '' : a == null ? 'b' : b == null ? 'a' : a === b ? '' : (lowWins ? a < b : a > b) ? 'a' : 'b');
  const bars = (k, a, b, mx) => {
    const w = win(a, b), wa = a == null ? 0 : Math.max(2, (a / mx) * 100), wb = b == null ? 0 : Math.max(2, (b / mx) * 100);
    return `<div class="gf-hr ${w ? `w-${w}` : ''}"><span class="va">${fv(k, a)}</span><span class="ba"><i style="--w:${wa.toFixed(1)}%;--c:${A.tint}"></i></span><span class="lb"><em>${esc(scName(k))}</em>${a != null && b != null && a !== b ? `<u>${a > b ? '◂' : ''} ${fv(k, Math.abs(a - b))} ${b > a ? '▸' : ''}</u>` : ''}</span><span class="bb"><i style="--w:${wb.toFixed(1)}%;--c:${B.tint}"></i></span><span class="vb">${fv(k, b)}</span></div>`;
  };
  let winsA = 0, winsB = 0, n = 0;
  ks.forEach((k) => { const a = val(A, k), b = val(B, k); if (a == null || b == null) return; n++; if (a > b) winsA++; else if (b > a) winsB++; });
  const lead = winsA === winsB ? ((A.avg ?? 0) >= (B.avg ?? 0) ? A : B) : winsA > winsB ? A : B, other = lead === A ? B : A;
  const leadWins = lead === A ? winsA : winsB;
  const ovGap = A.avg != null && B.avg != null ? Math.abs(A.avg - B.avg) : null;
  let cheaper = '';
  if (A.price != null && B.price != null && A.price !== B.price) {
    const lo = A.price < B.price ? A : B, hi = lo === A ? B : A;
    cheaper = lo.price === 0 ? ` ${esc(modelEffort(lo))} is free to run.` : ` ${esc(modelEffort(lo))} costs ${(hi.price / lo.price).toFixed(1)}× less per task.`;
  }
  const verdict = n ? `<p class="gf-vd"><b>${esc(modelEffort(lead))}</b> ${winsA === winsB ? 'ties on scores but leads' : `wins <b>${leadWins}</b> of ${n} scores and leads`} Overall${ovGap != null ? ` by <b>${ovGap.toFixed(2)}</b>` : ''} against ${esc(modelEffort(other))}.${cheaper}</p>` : '<p class="gf-vd">These two share no scored category.</p>';
  const prac = (label, a, b, fa, fb, lowWins) => { const w = win(a, b, lowWins); return `<div class="gf-pr ${w ? `w-${w}` : ''}"><span class="va">${fa}</span><span class="lb">${label}</span><span class="vb">${fb}</span></div>`; };
  const re5 = activeReMode() === 'v152' ? `<h4 class="gf-sub">Reverse-evaluation parts</h4>${RE_PARTS.map(([key, label, w]) => { let m = 0; pool().forEach((x) => { const v = valOfPart(x, key); if (v != null && v > m) m = v; }); const a = valOfPart(A, key), b = valOfPart(B, key); return bars(key, a, b, m || 1).replace(`<em>${esc(scName(key))}</em>`, `<em>${esc(label)} ×${w}</em>`); }).join('')}` : '';
  const sameFam = A.model === B.model;
  return `<div class="gf-pg gf-cmp"><section class="card gf-head"><div class="kick">THE GAMEFEEL BENCHMARK${standardTag()}</div><h2>Head to head</h2>` +
    `<div class="gf-pickers"><div class="gf-pk"><span class="seg-cap">A</span>${entryPicker(state.cmpA, 'a')}</div><button type="button" class="gf-swap" data-gf="swap" aria-label="Swap the two models" title="Swap">⇄</button><div class="gf-pk"><span class="seg-cap">B</span>${entryPicker(state.cmpB, 'b')}</div></div>` +
    `<div class="gf-quick"><span class="seg-cap">Try</span>${matchups().map(([l, a, b]) => `<button type="button" class="chip plain" data-gf="match" data-a="${a}" data-b="${b}">${esc(l)}</button>`).join('')}</div></section>` +
    `<div class="gf-hcs">${side(A, 0)}${side(B, 1)}</div>${verdict}` +
    `<section class="card gf-box gf-hrs"><h3>Scores</h3><p class="sub">Bars run toward the middle from each side, drawn against the best model in each category${sameFam ? '. Same model, two reasoning efforts' : ''}.</p>${ks.map((k) => bars(k, val(A, k), val(B, k), maxOf(k))).join('')}${re5}</section>` +
    `<section class="card gf-box gf-prs"><h3>Price and speed</h3>${prac('Price per task', A.price, B.price, esc(priceBig(A)), esc(priceBig(B)), true)}${prac('Minutes per task', A.timeMin, B.timeMin, A.timeMin ?? '—', B.timeMin ?? '—', true)}${prac('Tokens per second', A.tps, B.tps, A.tps != null ? Math.round(A.tps) : '—', B.tps != null ? Math.round(B.tps) : '—', false)}${prac('Context', null, null, esc(A.context || '—'), esc(B.context || '—'))}${prac('Weights', null, null, A.openWeights ? `open${A.size != null ? ` · ${A.size} GB` : ''}` : 'closed', B.openWeights ? `open${B.size != null ? ` · ${B.size} GB` : ''}` : 'closed')}<div class="gf-share"><button type="button" class="gf-btn" data-gf="copylink">Copy link to this matchup</button></div></section></div>`;
}

/* ============================================================
   DROPDOWN: one custom dropdown for every picker on the site (user, 2026-12-09: the browser's own select looked ugly).
   A button opens a panel with an optional search box and the options (a model shows its lab icon, effort and score).
   Mouse, arrow keys, Home/End, Enter, Escape and typing in the search all work. The choice goes to the same handlers the
   old selects used (onChange), so nothing else had to change.
   ============================================================ */
const DD_CHEV = '<svg class="gf-dd-c" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
let DD_N = 0, DD = null;
// o: { act, k, v, label, text, icon, ph, search, disabled, cls, items: [{ value, label, sub, right, icon, s, on, disabled }] }; label/sub/right are HTML
function ddHTML(o) {
  const id = `gfdd${++DD_N}`;
  const opts = o.items.map((it, i) => `<div class="gf-dd-o${it.on ? ' on' : ''}" role="option" id="${id}-${i}" data-val="${esc(it.value)}" data-s="${esc(String(it.s || `${it.label} ${it.sub || ''}`).toLowerCase())}" aria-selected="${!!it.on}"${it.disabled ? ' aria-disabled="true"' : ''}>` +
    `${it.icon || ''}<span class="tx"><b>${it.label}</b>${it.sub ? `<small>${it.sub}</small>` : ''}</span>${it.right ? `<span class="r">${it.right}</span>` : ''}${it.on ? '<span class="ck" aria-hidden="true">✓</span>' : ''}</div>`).join('');
  return `<div class="gf-dd${o.cls ? ` ${o.cls}` : ''}" data-dd="${o.act}"${o.k ? ` data-k="${o.k}"` : ''}${o.v ? ` data-v="${o.v}"` : ''}>` +
    `<button type="button" class="gf-dd-b${o.ph ? ' ph' : ''}" aria-haspopup="listbox" aria-expanded="false" aria-controls="${id}" aria-label="${esc(o.label)}"${o.disabled ? ' disabled' : ''}>` +
    `<span class="gf-dd-t">${o.icon || ''}<span class="gf-dd-v">${o.text}</span></span>${DD_CHEV}</button>` +
    `<div class="gf-dd-p" hidden>${o.search ? `<input class="gf-dd-q" type="text" placeholder="${esc(o.search)}" autocomplete="off" spellcheck="false" role="combobox" aria-expanded="true" aria-autocomplete="list" aria-label="${esc(o.search)}" aria-controls="${id}">` : ''}` +
    `<div class="gf-dd-l" role="listbox" id="${id}" aria-label="${esc(o.label)}" tabindex="-1">${opts}</div><p class="gf-dd-none" hidden>Nothing matches</p></div></div>`;
}
// a model entry as an option: lab icon, name, effort, overall score
const ddEntry = (e, extra = {}) => ({ value: entSlug(e), label: esc(e.model), sub: esc(e.effort || 'Default'), right: e.avg != null ? fmt2(e.avg) : 'partial', icon: iconHTML(e), s: `${e.model} ${e.effort || ''} ${e.lab}`, ...extra });
const ddVisible = (dd) => [...dd.querySelectorAll('.gf-dd-o')].filter((o) => !o.hidden && o.getAttribute('aria-disabled') !== 'true');
function ddMark(dd, o, scroll = true) {
  dd.querySelectorAll('.gf-dd-o.act').forEach((x) => x.classList.remove('act'));
  const host = dd.querySelector('.gf-dd-q') || dd.querySelector('.gf-dd-l');
  if (!o) { host.removeAttribute('aria-activedescendant'); return; }
  o.classList.add('act'); host.setAttribute('aria-activedescendant', o.id);
  if (scroll) o.scrollIntoView({ block: 'nearest' });
}
function ddFilter(dd, q) {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  let n = 0;
  dd.querySelectorAll('.gf-dd-o').forEach((o) => { const hit = words.every((w) => o.dataset.s.includes(w)); o.hidden = !hit; if (hit) n++; });
  dd.querySelector('.gf-dd-none').hidden = n > 0;
  ddMark(dd, ddVisible(dd)[0]);
}
function ddOpen(dd) {
  if (DD && DD !== dd) ddClose(DD);
  DD = dd;
  const b = dd.querySelector('.gf-dd-b'), p = dd.querySelector('.gf-dd-p'), q = dd.querySelector('.gf-dd-q');
  dd.classList.remove('up', 'end');
  p.hidden = false; b.setAttribute('aria-expanded', 'true'); dd.classList.add('open');
  // the list fits the room it has: below the button if at least about 6 rows fit there, else above. The room is what shows of
  // .main (on a wide screen it scrolls on its own and clips whatever reaches past its edges), under the header
  const l = dd.querySelector('.gf-dd-l'); l.style.maxHeight = '';
  const box = (dd.closest('.main') || document.documentElement).getBoundingClientRect();
  const bar = $('#tabs'), br = bar && bar.getBoundingClientRect();   // on a phone the tab bar sits fixed along the bottom
  const hd = $('header.top'), r = b.getBoundingClientRect(), hi = Math.max(0, box.top, hd ? hd.getBoundingClientRect().bottom : 0);
  const lo = Math.min(innerHeight, box.bottom, br && br.top > innerHeight / 2 ? br.top : innerHeight);
  const below = lo - r.bottom - 14, above = r.top - hi - 14, chrome = p.offsetHeight - l.offsetHeight;
  let room = below;
  if (below < Math.min(p.offsetHeight, 300) && above > below) { dd.classList.add('up'); room = above; }
  l.style.maxHeight = `${Math.max(120, Math.min(340, room - chrome))}px`;
  if (p.getBoundingClientRect().right > innerWidth - 8) dd.classList.add('end');   // no room to the right: line up with the button's right edge
  if (q) { q.value = ''; ddFilter(dd, ''); }
  ddMark(dd, dd.querySelector('.gf-dd-o.on:not([aria-disabled="true"])') || ddVisible(dd)[0]);
  (q || dd.querySelector('.gf-dd-l')).focus({ preventScroll: true });
}
function ddClose(dd, focusBtn) {
  if (!dd) return;
  dd.querySelector('.gf-dd-p').hidden = true; dd.classList.remove('open');
  const b = dd.querySelector('.gf-dd-b'); b.setAttribute('aria-expanded', 'false');
  if (focusBtn) b.focus({ preventScroll: true });
  if (DD === dd) DD = null;
}
function ddPick(dd, o) {
  if (!o || o.getAttribute('aria-disabled') === 'true') return;
  const value = o.dataset.val, act = dd.dataset.dd;
  dd.querySelectorAll('.gf-dd-o.on').forEach((x) => { x.classList.remove('on'); x.setAttribute('aria-selected', 'false'); });
  o.classList.add('on'); o.setAttribute('aria-selected', 'true');
  dd.querySelector('.gf-dd-v').innerHTML = o.querySelector('.tx b').innerHTML;   // shown at once, before any redraw
  dd.querySelector('.gf-dd-b').classList.remove('ph');
  ddClose(dd, true);
  if (act === 'cmax') { state.cmax = value; cbRefresh(); return; }   // the Custom page's price limit (app.js)
  onChange({ dataset: { gf: act, v: dd.dataset.v, k: dd.dataset.k }, value });
}
function ddInit() {
  document.addEventListener('click', (e) => {
    const b = e.target.closest('.gf-dd-b');
    if (b) { const dd = b.closest('.gf-dd'); if (dd.classList.contains('open')) ddClose(dd, true); else ddOpen(dd); return; }
    const o = e.target.closest('.gf-dd-o');
    if (o) { ddPick(o.closest('.gf-dd'), o); return; }
    if (DD && !e.target.closest('.gf-dd')) ddClose(DD);
  });
  document.addEventListener('input', (e) => { if (e.target.classList && e.target.classList.contains('gf-dd-q')) ddFilter(e.target.closest('.gf-dd'), e.target.value); });
  document.addEventListener('mouseover', (e) => { const o = e.target.closest && e.target.closest('.gf-dd-o'); if (o && o.getAttribute('aria-disabled') !== 'true') ddMark(o.closest('.gf-dd'), o, false); });
  // capture on window, so the site's own shortcuts (number keys switch pages, / jumps to the search) never see keys meant for an open dropdown
  addEventListener('keydown', (e) => {
    const dd = e.target.closest && e.target.closest('.gf-dd');
    if (!dd) return;
    if (!dd.classList.contains('open')) {
      if (e.target.classList.contains('gf-dd-b') && ['ArrowDown', 'ArrowUp'].includes(e.key)) { e.preventDefault(); e.stopPropagation(); ddOpen(dd); }
      return;
    }
    const vis = ddVisible(dd), cur = dd.querySelector('.gf-dd-o.act'), i = vis.indexOf(cur);
    if (e.key === 'Tab') { ddClose(dd); return; }
    e.stopPropagation();
    if (e.key === 'ArrowDown') { e.preventDefault(); ddMark(dd, vis[i < 0 ? 0 : Math.min(vis.length - 1, i + 1)]); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); ddMark(dd, vis[Math.max(0, i - 1)]); }
    else if (e.key === 'Home' && !e.target.classList.contains('gf-dd-q')) { e.preventDefault(); ddMark(dd, vis[0]); }
    else if (e.key === 'End' && !e.target.classList.contains('gf-dd-q')) { e.preventDefault(); ddMark(dd, vis[vis.length - 1]); }
    else if (e.key === 'Enter') { e.preventDefault(); ddPick(dd, cur); }
    else if (e.key === 'Escape') { e.preventDefault(); ddClose(dd, true); }
  }, true);
  let w = innerWidth;   // a phone's keyboard opening changes only the height: the panel stays open for typing
  addEventListener('resize', () => { if (innerWidth !== w) { w = innerWidth; if (DD) ddClose(DD); } });
}

/* ============================================================
   PROFILES: each picked model as one score shape, the picked models beside it, and score by score below
   (reworked 2026-12-09: the picker was a scrolling wall of 36 chips that hid what was picked, two models of one lab shared
   one colour, and the numbers were only in hover tips)
   ============================================================ */
const PF_MAX = 6;
// one colour per picked slot, not per lab, so two Anthropic models no longer draw in the same orange; a model keeps its
// colour while others are added or removed
const PF_C = ['#2b6cee', '#f07020', '#12a37a', '#a347d6', '#d49b00', '#e0446c'];
const PFC = new Map();
const PF_AX = { create: ['Coding', 'Create'], bugfix: ['Coding', 'Debugging'], gamefeel: ['', 'Gamefeel'], ideas: ['Creativity', 'Ideas'], visuals: ['Creativity', 'Visuals'], audio: ['Creativity', 'Audio'], re: ['Gamefeel', 'RE'] };
const PF_SETS = [['top3', 'Top 3'], ['top5', 'Top 5'], ['open', 'Best open weights'], ['clear', 'Clear']];
let PF_NEW = null;   // the model just added: its shape grows in once
let PF_RE = false;   // the scale was just switched: every shape grows in once
const pfOff = (d) => state.hidden.has(d.id) || (state.openOnly && !d.openWeights) || (state.hideUnrel && d.unreleased);
const pfSetIds = (v) => {
  const top = ranked().filter((d) => d.avg != null && !pfOff(d));
  return v === 'top3' ? top.slice(0, 3).map((d) => d.id) : v === 'top5' ? top.slice(0, 5).map((d) => d.id)
    : v === 'open' ? top.filter((d) => d.openWeights).slice(0, 3).map((d) => d.id) : [];
};
function pfPicked() {
  if (state.profQ != null) {   // a shared link: #profiles/<entry>,<entry>,… (or /none)
    const ids = state.profQ === 'none' ? [] : String(state.profQ).split(',').map(findEntry).filter((d) => d && d.avg != null).map((d) => d.id);
    if (ids.length || state.profQ === 'none') state.prof = new Set(ids.slice(0, PF_MAX));
    state.profQ = null;
  }
  const ids = [...state.prof].filter((id) => DATA.some((d) => d.id === id)).slice(0, PF_MAX);
  state.prof = new Set(ids);
  [...PFC.keys()].forEach((id) => { if (!state.prof.has(id)) PFC.delete(id); });
  ids.forEach((id) => { if (!PFC.has(id)) { const used = new Set(PFC.values()); let s = 0; while (used.has(s)) s++; PFC.set(id, s); } });
  return ids.map((id) => ({ d: DATA.find((x) => x.id === id), c: PF_C[PFC.get(id) % PF_C.length] }));
}
function profHash() {   // for app.js's writeHash: nothing when the pick is the default top 3
  const ids = [...state.prof], t3 = TOP3();
  if (ids.length === t3.length && ids.every((id) => t3.includes(id))) return '';
  if (!ids.length) return 'none';
  return ids.map((id) => DATA.find((x) => x.id === id)).filter(Boolean).map(entSlug).join(',');
}
// The radar's scale (user, 2026-12-09). 'rel', the default: each corner runs from the lowest score any ranked model got
// there (the inner ring) to the highest (the outer ring), so the shapes spread out instead of bunching in the middle third.
// 'abs': every corner runs 0 to 100.
if (state.pfScale !== 'abs') state.pfScale = 'rel';
const PF_FLOOR = 0.1;   // the inner ring, as a share of the radius: the lowest score sits on it, a missing score in the centre
const PF_SCALES = [['rel', 'Lowest to highest'], ['abs', '0 to 100']];
function pfRange(rows, k) {   // the lowest and highest score at k among every ranked entry and the picked ones
  let lo = Infinity, hi = -Infinity;
  const see = (d) => { const v = val(d, k); if (v != null) { if (v < lo) lo = v; if (v > hi) hi = v; } };
  pool().forEach((d) => { if (d.avg != null) see(d); });
  rows.forEach(({ d }) => see(d));
  return lo <= hi ? [lo, hi] : [0, 100];
}
function pfRadar(rows, ks) {
  const W = 640, H = 530, cx = 320, cy = 262, R = 182, n = ks.length, rel = state.pfScale === 'rel';   // cx, cy: also the grow-in origin in extras.css
  const ang = (i) => -Math.PI / 2 + (i * 2 * Math.PI) / n;
  const pt = (i, r) => [cx + Math.cos(ang(i)) * r, cy + Math.sin(ang(i)) * r];
  const P = (p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`;
  const rng = ks.map((k) => (rel ? pfRange(rows, k) : [0, 100]));
  const rad = (j, v) => {   // a score's distance from the centre on axis j
    if (v == null) return 0;
    const [lo, hi] = rng[j];
    if (!rel) return (R * clamp(v, 0, 100)) / 100;
    return R * (PF_FLOOR + (1 - PF_FLOOR) * (hi > lo ? clamp((v - lo) / (hi - lo), 0, 1) : 1));
  };
  const ringAt = (g) => (rel ? R * (PF_FLOOR + ((1 - PF_FLOOR) * (g - 1)) / 4) : (R * g) / 5);   // five rings either way
  let s = '';
  for (let g = 1; g <= 5; g++) s += `<polygon class="pf-ring${g === 5 ? ' out' : g === 1 && rel ? ' in' : ''}" points="${ks.map((_, i) => P(pt(i, ringAt(g)))).join(' ')}"/>`;
  ks.forEach((k, i) => { const [x, y] = pt(i, R); s += `<line class="pf-spoke" x1="${cx}" y1="${cy}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}"/>`; });
  // ring numbers only on the 0 to 100 scale; on the relative one each corner's range is printed under its name instead
  if (!rel) for (let g = 1; g <= 5; g++) { const [x, y] = pt(0, ringAt(g)); s += `<text class="pf-rl" x="${(x + 6).toFixed(1)}" y="${(y + 4).toFixed(1)}">${g * 20}</text>`; }
  ks.forEach((k, i) => {   // the axis name, its group (Coding, Creativity) in small capitals above it and, on the relative scale, its range below
    const [x, y] = pt(i, R + 24), c = Math.cos(ang(i)), sn = Math.sin(ang(i));
    const [cap, name] = PF_AX[k] || ['', scName(k)];
    const anchor = Math.abs(c) < 0.25 ? 'middle' : c > 0 ? 'start' : 'end';
    const X = x.toFixed(1), h = (cap ? 30 : 15) + (rel ? 15 : 0), by = sn < -0.3 ? y - h + 12 : sn > 0.3 ? y + 12 : y - h / 2 + 12;
    const [lo, hi] = rng[i];
    s += `<text class="pf-ax" x="${X}" y="${by.toFixed(1)}" text-anchor="${anchor}">` +
      (cap ? `<tspan class="c">${esc(cap.toUpperCase())}</tspan><tspan class="n" x="${X}" dy="1.2em">${esc(name)}</tspan>` : `<tspan class="n">${esc(name)}</tspan>`) +
      (rel ? `<tspan class="r" x="${X}" dy="1.3em">${fv(k, lo)} – ${fv(k, hi)}</tspan>` : '') + '</text>';
  });
  // the higher overall scores draw first, so a smaller shape is never hidden under a bigger one
  rows.slice().sort((a, b) => (b.d.avg ?? -1) - (a.d.avg ?? -1)).forEach(({ d, c }, i) => {
    const pts = ks.map((k, j) => pt(j, rad(j, val(d, k))));
    s += `<g class="pf-sh${PF_NEW === d.id ? ' pf-new' : ''}" data-pf="${esc(d.id)}" style="--c:${c};--i:${i}"><polygon points="${pts.map(P).join(' ')}"/>` +
      pts.map((p, j) => {
        const k = ks[j], v = val(d, k);
        if (v == null) return '';
        const tip = `${modelEffort(d)} · ${scName(k)}: ${fv(k, v)}${rel ? ` (lowest ${fv(k, rng[j][0])}, highest ${fv(k, rng[j][1])})` : ''}`;
        return `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="4.5" data-tip="${esc(tip)}"/>`;
      }).join('') + '</g>';
  });
  if (!rows.length) s += `<text class="pf-empty" x="${cx}" y="${cy + 5}" text-anchor="middle">Add a model to draw its shape</text>`;
  return `<svg class="pf-svg${PF_RE ? ' pf-re' : ''}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Score shapes of the picked models, ${rel ? 'each corner from the lowest to the highest score' : 'on a 0 to 100 scale'}">${s}</svg>`;
}
// a model list for the dropdowns: each model's entries together, the best model first, its efforts high to low
const famEntries = (list) => {
  const byFam = new Map();
  list.forEach((d) => { if (!byFam.has(d.model)) byFam.set(d.model, []); byFam.get(d.model).push(d); });
  return [...byFam.values()].sort((a, b) => (bestEntry(b).avg ?? -1) - (bestEntry(a).avg ?? -1)).flatMap((es) => es.sort((a, b) => eord(b) - eord(a)));
};
function pfAddHTML(ids) {
  const full = ids.length >= PF_MAX, hid = viewHidden();   // the header search narrows this list too
  const items = famEntries(pool().filter((d) => d.avg != null && !hid.has(d.id))).map((e) => ddEntry(e, ids.includes(e.id) ? { on: true, disabled: true } : {}));
  return ddHTML({ act: 'pfadd', cls: 'pf-add', label: 'Add a model', ph: true, search: 'Search models or labs', disabled: full, items,
    text: full ? `${PF_MAX} picked: remove one to add another` : '+ Add a model' });
}
function pfTableHTML(rows, ks) {
  if (!rows.length) return '';
  const all = ['overall', ...ks];
  const head = `<tr><th scope="col"><span class="seg-cap">Score</span></th>${rows.map(({ d, c }) => `<th scope="col" data-pf="${esc(d.id)}" style="--c:${c}"><b><span class="pf-dot" aria-hidden="true"></span>${esc(d.model)}</b><small>${esc(d.effort || 'default')}</small></th>`).join('')}</tr>`;
  const body = all.map((k, ri) => {
    const vs = rows.map(({ d }) => val(d, k)), have = vs.filter((v) => v != null), best = have.length ? Math.max(...have) : null, mx = maxOf(k);
    return `<tr${k === 'overall' ? ' class="ov"' : ''}><th scope="row">${esc(SCOPE_LABEL[k] || scName(k))}</th>${rows.map(({ c }, j) => {
      const v = vs[j], top = rows.length > 1 && v != null && v === best;
      return `<td class="${top ? 'best' : ''}" style="--c:${c}"><span class="v">${fv(k, v)}</span><span class="b"><i style="--w:${v == null ? 0 : Math.max(2, (v / mx) * 100).toFixed(1)}%;--i:${ri}"></i></span></td>`;
    }).join('')}</tr>`;
  }).join('');
  return `<section class="card gf-box pf-tb"><h3>Score by score</h3><p class="sub">Each bar is drawn against the best model in that category. The highest of the picked models in each row is in bold, with a dot.</p>` +
    `<div class="pf-scroll"><table class="pf-t"><thead>${head}</thead><tbody>${body}</tbody></table></div></section>`;
}
function profilesHTML() {
  resetMemo();
  const ks = activeScoreKeys();
  const picked = pfPicked(), ids = picked.map((p) => p.d.id);
  const shown = picked.filter(({ d }) => !pfOff(d)).sort((a, b) => (b.d.avg ?? -1) - (a.d.avg ?? -1));
  const off = picked.length - shown.length;
  const row = ({ d, c }, i) => {
    const r = rankIn(d, 'overall');
    const sc = ks.map((k) => [k, val(d, k)]).filter(([, v]) => v != null).sort((a, b) => b[1] - a[1]);
    const hi = sc[0], lo = sc[sc.length - 1], ax = (k) => (PF_AX[k] ? PF_AX[k][1] : scName(k));   // the radar's short names: "RE", not "RE combined"
    // the model's radar colour is a dot before its name (user, 2026-12-09: no accent strips on the edges of UI elements)
    return `<div class="pf-row" data-pf="${esc(d.id)}" style="--c:${c}"><span class="lg">${iconHTML(d)}</span>` +
      `<span class="t"><span class="nm"><span class="pf-dot" aria-hidden="true"></span><button type="button" class="pf-nm" data-open="model/${famSlug(d)}/${effSlug(d)}" title="Open the page of ${esc(d.model)}">${esc(d.model)}</button>${marks(d)}</span>` +
      `<small${hi && lo && hi !== lo ? ` title="Best at ${esc(scName(hi[0]))} (${fv(hi[0], hi[1])}), lowest at ${esc(scName(lo[0]))} (${fv(lo[0], lo[1])})"` : ''}>${esc(d.effort || 'default effort')}${hi && lo && hi !== lo ? ` · <span class="up">▲</span> ${esc(ax(hi[0]))} ${fv(hi[0], hi[1])} · <span class="dn">▼</span> ${esc(ax(lo[0]))} ${fv(lo[0], lo[1])}` : ''}</small></span>` +
      `<span class="n">${d.avg != null ? `<span data-count="${d.avg}" data-dec="2" data-i="${i}">${fmt2(d.avg)}</span>` : '—'}<small>${r ? `#${r.rank} of ${r.of}` : 'not ranked'}</small></span>` +
      `<button type="button" class="pf-x" data-gf="pfdel" data-v="${esc(d.id)}" aria-label="Remove ${esc(modelEffort(d))}" title="Remove">×</button></div>`;
  };
  const cur = new Set(ids);
  const sets = PF_SETS.map(([k, l]) => { const s = pfSetIds(k); const on = k !== 'clear' && s.length && s.length === cur.size && s.every((id) => cur.has(id)); return `<button type="button" class="chip plain${on ? ' on' : ''}" data-gf="pfset" data-v="${k}"${k === 'open' && !s.length ? ' disabled' : ''}>${l}</button>`; }).join('');
  const html = `<div class="gf-pg gf-prof"><section class="card gf-pf">` +
    `<div class="pf-h"><div class="kick">THE GAMEFEEL BENCHMARK${standardTag()}</div><h2>Score shapes</h2><p class="sub">${ks.length === 6 ? 'Six' : 'Seven'} scores as one shape per model: the further out a corner, the higher that score. ` +
    (state.pfScale === 'rel' ? 'Each corner runs from the lowest score any model got there (inner ring) to the highest (outer ring).' : 'Rings are 20 points apart, out to 100.') + '</p>' +
    `<div class="sortbar pf-scale"><span class="seg-cap">Scale</span><div class="seg">${PF_SCALES.map(([k, l]) => `<button type="button" data-gf="pfscale" data-v="${k}" class="${state.pfScale === k ? 'on' : ''}" aria-pressed="${state.pfScale === k}">${l}</button>`).join('')}</div></div></div>` +
    `<div class="pf-g">${pfRadar(shown, ks)}</div>` +
    `<div class="pf-side"><h4 class="gf-sub">Picked · ${picked.length} of ${PF_MAX}</h4>` +
    `<div class="pf-list">${shown.map(row).join('') || '<p class="pf-none">No models picked. Add one, or start from a set below.</p>'}</div>` +
    (off ? `<p class="pf-note">${off} picked ${off === 1 ? 'model is' : 'models are'} hidden by the switches above.</p>` : '') +
    `${pfAddHTML(ids)}<div class="pf-sets"><span class="seg-cap">Start from</span>${sets}</div></div></section>` +
    `${pfTableHTML(shown, ks)}</div>`;
  PF_NEW = null; PF_RE = false;
  return html;
}

/* ============================================================
   EMBED: the top-5 widget and its builder
   ============================================================ */
const EMB_VIEWS = ['combined', 'blind', 'assisted', 'released', 'blind-hard', 'assisted-hard'];
const EMB_SCOPES_MORE = SCOPES.filter(([k]) => k !== 'overall' && k !== 're');
Object.assign(state.emb, { view: 'combined', n: 5, ...state.emb });
function embedOpts() {
  const sc = QS.get('embed');
  const view = QS.get('view');
  return {
    scope: SCOPES.some(([k]) => k === sc) ? sc : 'overall', view: EMB_VIEWS.includes(view) ? view : 'combined',
    theme: QS.get('theme') || 'auto', open: QS.get('open') === '1', unrel: QS.get('unreleased') !== '0', title: QS.get('title') !== '0',
    n: clamp(parseInt(QS.get('n'), 10) || 5, 3, 10),
  };
}
const embedName = (o) => (o.scope === 'overall' ? 'Overall' : o.scope === 're' ? `Gamefeel · RE${o.view !== 'combined' ? ` (${RE_LABEL[o.view].replace(' (experimental)', '').toLowerCase()})` : ''}` : SCOPE_LABEL[o.scope]);
function embedWidget(o) {
  resetMemo();
  RE_VIEW = o.scope === 're' && activeReMode() === 'v152' ? o.view : 'combined';
  return withLegacy(scopeLegacyKey(o.scope), () => {
    let rows = DATA.filter((d) => inPool(d) && val(d, o.scope) != null);
    if (o.open) rows = rows.filter((d) => d.openWeights);
    if (!o.unrel) rows = rows.filter((d) => !d.unreleased);
    rows = bestPerModel(rows.sort((a, b) => val(b, o.scope) - val(a, o.scope))).slice(0, o.n);
    const base = siteBase();
    const vmax = rows.length ? val(rows[0], o.scope) : 1, vmin = rows.length ? val(rows[rows.length - 1], o.scope) : 0;
    const floor = Math.max(0, Math.floor((vmin - 5) / 5) * 5), span = vmax - floor || 1;
    const fn = [rows.some((d) => d.reNote) ? reFootnote(rows.filter((d) => d.reNote)) : '', legacyFootnote(rows) || ''].filter(Boolean).join(' ');
    const full = `${base}#explorer/${o.scope}/score${o.scope === 're' && o.view !== 'combined' ? `/${o.view}` : ''}`;
    const list = rows.map((d, i) => {
      const v = val(d, o.scope), whole = o.scope !== 'overall' && o.scope !== 're' && Number.isInteger(v);
      return `<a class="gf-w-r${d.unreleased ? ' u' : ''}" href="${esc(`${base}#model/${famSlug(d)}/${effSlug(d)}`)}" target="_blank" rel="noopener" style="--c:${d.tint};--i:${i}">` +
        `<span class="rk">${i + 1}</span>${iconHTML(d)}<span class="nm"><b>${esc(shortName(d))}</b><small>${esc(d.effort || '')}${d.unreleased ? ' · unreleased' : ''}</small></span>` +
        `<span class="pr">${esc(priceLabel(d))}</span><span class="bar"><i style="--w:${Math.max(6, ((v - floor) / span) * 100).toFixed(1)}%"></i></span>` +
        `<span class="sc"><span data-count="${v}" data-dec="${whole ? 0 : 2}" data-i="${i}">${fv(o.scope, v)}</span></span></a>`;
    }).join('');
    return `<div class="gf-w">${o.title ? `<header class="gf-w-h"><img src="favicon.svg" alt="" width="30" height="30"><div><b>The Gamefeel Benchmark</b><small>${esc(embedName(o))} · top ${rows.length}${META.standard ? ` · ${esc(META.standard)}` : ''}</small></div></header>` : ''}` +
      (rows.length ? `<div class="gf-w-l">${list}</div>` : '<p class="gf-w-e">No model matches these options.</p>') +
      `<footer class="gf-w-f"><span>${floor > 0 ? `Bars start at ${floor}. ` : ''}${META.updated ? `Updated ${esc(shortDate(META.updated))}` : ''}</span><a href="${esc(full)}" target="_blank" rel="noopener">Full results →</a></footer>${fn ? `<p class="gf-w-n">${esc(fn)}</p>` : ''}</div>`;
  });
}
let embRO = null;
function renderEmbed() {
  const o = embedOpts(), root = $('#embedRoot');
  root.hidden = false;
  root.innerHTML = embedWidget(o);
  document.title = `${embedName(o)} · top ${o.n} · ${SITE_TITLE}`;
  countUps(root);
  if (!embRO && 'ResizeObserver' in window) {
    embRO = new ResizeObserver(() => { try { parent.postMessage({ gf: 'embed-height', height: Math.ceil(root.getBoundingClientRect().height) + 2 }, '*'); } catch (e) { /* not framed */ } });
    embRO.observe(root);
  }
}
function embedError(err) {
  const root = $('#embedRoot'); if (!root) return;
  root.hidden = false;
  root.innerHTML = `<div class="gf-w"><p class="gf-w-e">The benchmark data could not be loaded (${esc(err && err.message ? err.message : 'unknown error')}).</p></div>`;
}

const embParams = (e) => {
  const p = new URLSearchParams();
  p.set('embed', e.scope);
  if (e.scope === 're' && e.view !== 'combined') p.set('view', e.view);
  if (e.theme !== 'auto') p.set('theme', e.theme);
  if (e.open) p.set('open', '1');
  if (!e.unrel) p.set('unreleased', '0');
  if (!e.title) p.set('title', '0');
  if (e.n !== 5) p.set('n', String(e.n));
  return p.toString();
};
function embedHTML() {
  const e = state.emb;
  const url = `${siteBase()}?${embParams(e)}`;
  const preview = `${location.pathname}?${embParams(e.theme === 'auto' ? { ...e, theme: isDark() ? 'dark' : 'light' } : e)}`;
  const h = 172 + e.n * 52 - (e.title ? 0 : 56);   // a guess for the plain iframe; the auto-height script measures the real one
  const label = `Gamefeel Benchmark: ${embedName({ scope: e.scope, view: e.view })} top ${e.n}`;
  const frame = `<iframe src="${url}" title="${label}" width="100%" height="${h}" style="border:0;max-width:560px" loading="lazy"></iframe>`;
  const auto = `<iframe id="gf-top5" src="${url}" title="${label}" width="100%" height="${h}" style="border:0;max-width:560px" loading="lazy"></iframe>\n<script>\naddEventListener('message', function (e) {\n  var f = document.getElementById('gf-top5');\n  if (f && e.source === f.contentWindow && e.data && e.data.gf === 'embed-height') f.style.height = e.data.height + 'px';\n});\n</script>`;
  const seg = (key, opts) => `<div class="gf-seg" role="group">${opts.map(([v, l]) => `<button type="button" data-gf="emb" data-k="${key}" data-v="${v}" class="${String(e[key]) === String(v) ? 'on' : ''}" aria-pressed="${String(e[key]) === String(v)}">${l}</button>`).join('')}</div>`;
  const sw = (key, label, on) => `<button type="button" class="oswitch" role="switch" aria-checked="${on}" data-gf="embsw" data-k="${key}"><span>${label}</span><span class="knob" aria-hidden="true"></span></button>`;
  const code = (id, title, text, note) => `<div class="gf-code"><div class="gf-code-h"><b>${title}</b><button type="button" class="gf-btn" data-gf="copy" data-v="${id}">Copy</button></div>${note ? `<p>${note}</p>` : ''}<pre id="${id}" tabindex="0"><code>${esc(text)}</code></pre></div>`;
  return `<div class="gf-pg gf-emb"><section class="card gf-head"><div class="kick">THE GAMEFEEL BENCHMARK${standardTag()}</div><h2>Embed the top ${e.n}</h2>` +
    `<p class="sub">A small live leaderboard for your own page. It reads this site's data, so it stays current; the numbers are the ones on the leaderboard. Pick what it shows, then copy the snippet.</p></section>` +
    `<div class="gf-emb-grid"><section class="card gf-box gf-opts"><h3>Options</h3>` +
    `<div class="gf-o"><span class="seg-cap">Score</span><div class="gf-seg" role="group">${[['overall', 'Overall'], ['re', 'Gamefeel · RE']].map(([v, l]) => `<button type="button" data-gf="emb" data-k="scope" data-v="${v}" class="${e.scope === v ? 'on' : ''}" aria-pressed="${e.scope === v}">${l}</button>`).join('')}</div>` +
    (() => { const more = EMB_SCOPES_MORE.find(([k]) => k === e.scope); return ddHTML({ act: 'embsel', k: 'scope', label: 'Another score', text: more ? esc(more[1]) : 'Another score…', ph: !more,
      items: EMB_SCOPES_MORE.map(([k, l]) => ({ value: k, label: esc(l), on: e.scope === k })) }); })() + '</div>' +
    (e.scope === 're' && activeReMode() === 'v152' ? `<div class="gf-o"><span class="seg-cap">RE score</span>${ddHTML({ act: 'embsel', k: 'view', label: 'RE score', text: esc(RE_LABEL[e.view] || RE_LABEL.combined),
      items: EMB_VIEWS.map((v) => ({ value: v, label: esc(RE_LABEL[v]), on: e.view === v })) })}</div>` : '') +
    `<div class="gf-o"><span class="seg-cap">Theme</span>${seg('theme', [['auto', 'Auto'], ['light', 'Light'], ['dark', 'Dark']])}</div>` +
    `<div class="gf-o"><span class="seg-cap">Rows</span>${seg('n', [[3, '3'], [5, '5'], [10, '10']])}</div>` +
    `<div class="gf-o col">${sw('open', 'Open-weights models only', e.open)}${sw('unrel', 'Include unreleased builds', e.unrel)}${sw('title', 'Show the title bar', e.title)}</div>` +
    `<p class="foot">Auto follows the visitor's light or dark setting. The preview uses this page's theme.</p></section>` +
    `<section class="card gf-box gf-prev"><h3>Preview</h3><iframe id="gfPrev" src="${esc(preview)}" title="Embed preview" style="height:${h}px"></iframe></section></div>` +
    `<section class="card gf-box gf-codes"><h3>Snippet</h3>${code('gfSnipA', 'Auto-height iframe', auto, 'Recommended: the frame grows to fit the list.')}${code('gfSnipB', 'Plain iframe', frame, 'Set the height yourself.')}${code('gfSnipC', 'Direct link', url, 'The widget on its own page.')}</section></div>`;
}

/* ============================================================
   PAGE ROUTER (called from app.js)
   ============================================================ */
function pageHTML(tab) {
  resetMemo();
  if (tab === 'models') return modelsHTML();
  if (tab === 'model') return modelHTML();
  if (tab === 'compare') return compareHTML();
  if (tab === 'embed') return embedHTML();
  return '';
}
function pageControlsHTML(tab) {
  const back = (to, k, label) => `<button type="button" class="crumb-btn" data-goto="${to}" title="Back"><span class="crumb-k">← ${k}</span><span class="crumb-sep">·</span><span>${label}</span></button>`;
  if (tab === 'models') return '<span class="slim-cap"><span class="desk-only">Models · open one for its own page</span><span class="mob-only">Models</span></span>';
  if (tab === 'model') { const d = DATA.find((x) => famSlug(x) === state.model); return back('models', 'Models', esc(d ? d.model : 'Not found')); }
  if (tab === 'compare') return back('models', 'Models', 'Head to head');
  if (tab === 'embed') return back('overview', 'Overview', 'Embed the top 5');
  return '';
}

/* ============================================================
   EVENTS for the new pages
   ============================================================ */
function flash(btn, text) {
  const was = btn.dataset.was || btn.textContent; btn.dataset.was = was;
  btn.textContent = text;
  clearTimeout(btn._t); btn._t = setTimeout(() => { btn.textContent = was; delete btn.dataset.was; }, 1400);
}
async function copyText(text, btn, sourceEl) {
  try { await navigator.clipboard.writeText(text); flash(btn, 'Copied'); return; } catch (err) { /* no clipboard permission: fall through */ }
  try {
    const ta = document.createElement('textarea'); ta.value = text; ta.style.cssText = 'position:fixed;opacity:0'; document.body.appendChild(ta); ta.select();
    const ok = document.execCommand('copy'); ta.remove();
    if (ok) { flash(btn, 'Copied'); return; }
  } catch (err) { /* ignore */ }
  if (sourceEl) { const r = document.createRange(); r.selectNodeContents(sourceEl); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }
  flash(btn, 'Press Ctrl+C');
}
function goCompare(a, b) { state.cmpA = a; state.cmpB = b; state.tab = 'compare'; render(); }
function onAction(t, e) {
  const ds = t.dataset, v = ds.v;
  switch (ds.gf) {
    case 'sort': MB.sort = v; refreshPage(); break;
    case 'pick': { const i = MB.pick.indexOf(v); if (i >= 0) MB.pick.splice(i, 1); else { MB.pick.push(v); if (MB.pick.length > 2) MB.pick.shift(); } updatePick(); break; }
    case 'unpick': MB.pick = MB.pick.filter((s) => s !== v); updatePick(); break;
    case 'clear': MB.pick = []; updatePick(); break;
    case 'go': if (MB.pick.length === 2) goCompare(MB.pick[0], MB.pick[1]); break;
    case 'effort': state.modelEffort = v; refreshPage(); break;
    case 'swap': { const a = state.cmpA; state.cmpA = state.cmpB; state.cmpB = a; refreshPage(); break; }
    case 'match': state.cmpA = ds.a; state.cmpB = ds.b; refreshPage(); break;
    case 'copylink': copyText(location.href, t); break;
    case 'copy': { const pre = document.getElementById(v); if (pre) copyText(pre.textContent, t, pre); break; }
    case 'emb': { const k = ds.k; state.emb[k] = k === 'n' ? Number(v) : v; refreshPage(); break; }
    case 'embsw': state.emb[ds.k] = !state.emb[ds.k]; refreshPage(); break;
    case 'pfdel': state.prof.delete(v); render(); break;
    case 'pfset': state.prof = new Set(pfSetIds(v)); render(); break;
    case 'pfscale': if (state.pfScale !== v) { state.pfScale = v === 'abs' ? 'abs' : 'rel'; PF_RE = true; render(); } break;
    default: return false;
  }
  return true;
}
function onChange(t) {
  const ds = t.dataset, v = t.value;
  if (ds.gf === 'cmp') { state[ds.v === 'a' ? 'cmpA' : 'cmpB'] = v; refreshPage(); }
  else if (ds.gf === 'cmpwith') { const cur = currentModelEntry(); if (v && cur) goCompare(entSlug(cur), v); }
  else if (ds.gf === 'embsel') { if (v) { state.emb[ds.k] = v; refreshPage(); } }
  else if (ds.gf === 'pfadd') {
    const e = findEntry(v);
    if (e && state.prof.size < PF_MAX) { state.prof.add(e.id); PF_NEW = e.id; render(); const nb = $('#stage .pf-add .gf-dd-b'); if (nb) nb.focus({ preventScroll: true }); }   // focus stays on the picker for the next one
  }
}
/* Profiles: pointing at a model (its row, its shape, its column heading) brings its shape forward and fades the others */
function pfHover(e) {
  const box = e.target.closest && e.target.closest('.gf-prof');
  const prev = $('#stage .gf-prof.has-hl');
  const r = box && e.target.closest('[data-pf]'), id = r ? r.dataset.pf : '';
  if (prev && (prev !== box || !id)) { prev.classList.remove('has-hl'); prev.querySelectorAll('.hl').forEach((n) => n.classList.remove('hl')); }
  if (!box || !id) return;
  box.classList.add('has-hl');
  box.querySelectorAll('[data-pf]').forEach((n) => n.classList.toggle('hl', n.dataset.pf === id));
}
function eventsInit() {
  $('#stage').addEventListener('click', (e) => {
    const t = e.target.closest('[data-gf]');
    if (t && onAction(t, e)) { e.preventDefault(); return; }
    const c = e.target.closest('.gf-mc');   // the whole model card opens its page; its own buttons keep their jobs
    if (c && !e.target.closest('button, a, select, input')) c.querySelector('.gf-mc-link').click();
  });
  $('#stage').addEventListener('change', (e) => { const t = e.target.closest('select[data-gf]'); if (t) onChange(t); });
  $('#stage').addEventListener('mouseover', pfHover);
  $('#stage').addEventListener('mouseleave', pfHover);
  const toEmbed = (e) => {   // the explorer's "Embed top 5": in the chart's header, or the toolbar chip where there is no chart header
    const b = e.target.closest('[data-gf-embed]'); if (!b) return;
    state.emb.scope = b.dataset.gfEmbed;
    if (state.emb.scope === 're') state.emb.view = EMB_VIEWS.includes(state.reView) ? state.reView : 'combined';
    state.tab = 'embed'; render();
  };
  $('#controls').addEventListener('click', toEmbed);
  $('#stage').addEventListener('click', toEmbed);
  addEventListener('message', (e) => {   // the builder's preview frame reports its height
    const f = document.getElementById('gfPrev');
    if (f && e.source === f.contentWindow && e.data && e.data.gf === 'embed-height') f.style.height = `${e.data.height}px`;
  });
}

Object.assign(window, { CS, csSet, csRender, pageHTML, pageControlsHTML, gfAfterRender, loaderHTML, EMBED, renderEmbed, embedError, profilesHTML, profHash, ddHTML });
csInit();
eventsInit();
ddInit();
})();
