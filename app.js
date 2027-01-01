/* ============================================================
   DATA: read at start-up from data/ and lab-icons/. build-benchmark.py writes these files from
   gamefeelbench.xlsx on Google Drive. Edit the spreadsheet, not the files.
   ============================================================ */
let DATA = [];
let ICONS = {};
let META = {};
let LABS_MAP = {};
let EXTERNAL = [];   // data/external.csv: published outside-benchmark scores for the two quadrant views
let VERSIONS = null;
// the current standard's name (v1.5.3 on 2026-11-27), for footnotes that say a model is waiting for a re-run on it
const CUR_STD = () => (VERSIONS && VERSIONS.latest) || META.standard || 'v1.5.4';
let LATEST_BUNDLE = null;
const VERSION_CACHE = new Map();

async function fetchText(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} returned ${res.status}`);
  return res.text();
}
/* Minimal CSV reader: commas, quoted fields, doubled quotes, and line breaks inside quotes. */
function parseCSV(text) {
  const rows = [];
  let row = [], field = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') field += c;
      else if (text[i + 1] === '"') { field += '"'; i++; }
      else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); rows.push(row); row = []; field = '';
    } else field += c;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  const [head, ...body] = rows.filter((r) => r.some((v) => v !== ''));
  return body.map((r) => Object.fromEntries(head.map((h, i) => [h, (r[i] ?? '').trim()])));
}
/* A lab icon as the charts need it: its viewBox and inner markup, recoloured to currentColor. */
function parseIcon(svgText) {
  const svg = new DOMParser().parseFromString(svgText, 'image/svg+xml').documentElement;
  const inner = svg.innerHTML
    .replace(/<title>[\s\S]*?<\/title>/g, '')
    .replace(/fill="(?!none)[^"]*"/g, 'fill="currentColor"');
  return { vb: svg.getAttribute('viewBox') || '0 0 24 24', inner: inner.trim() };
}
/* display names (user, 2026-12-09): a long working name shows as its short one on every page. The CSVs keep the full name;
   the rename is applied when the data and the outside scores are read, so every page and every join sees the same name. */
const MODEL_RENAME = { 'Qwen-4-Flash-Early? (qoHawk)': 'qoHawk' };
const renameModel = (m) => MODEL_RENAME[m] || m;
function parseRows(csv, labs) {
  const num = (v) => (v === '' || v == null ? null : Number(v));
  return parseCSV(csv).map((r) => {
    const lab = labs[r.lab_key] || labs.unknown;
    const reComb = num(r.re_combined ?? r.re ?? '');
    const model = renameModel(r.model);
    return {
      id: [model, r.effort].filter(Boolean).join(' · '), model, effort: r.effort,
      lab: lab.lab, tint: lab.colour, icon: lab.icon,
      price: num(r.price_per_task_usd), basis: r.billing, context: r.context,
      timeMin: num(r.minutes_per_task), compress: num(r.context_compression_per_task),
      tps: num(r.tokens_per_second),
      openWeights: r.open_weights === 'yes', size: num(r.size_gb), sizeBasis: r.size_basis || '',
      reNote: r.re_test || '', aaIndex: num(r.aa_index || ''), gci: num(r.gci || ''), firstSeen: r.release_date || '',   // set only on a result from the semi-private subset of the RE test
      ...Object.fromEntries(SCORE_KEYS.map((k) => [k, k === 're' ? reComb : num(r[k])])),
      re_blind: num(r.re_blind), re_assisted: num(r.re_assisted), re_released: num(r.re_released), re_combined: reComb,
      re_blind_hard: num(r.re_blind_hard ?? ''), re_assisted_hard: num(r.re_assisted_hard ?? ''), reLegacy: r.re_legacy || '', reBlindOld: num(r.re_blind_legacy ?? ''), reAssistedOld: num(r.re_assisted_legacy ?? ''),
      reBlindHardOld: num(r.re_blind_hard_legacy ?? ''), reAssistedHardOld: num(r.re_assisted_hard_legacy ?? ''),
      addedAt: r.added_at || '', unreleased: r.unreleased === 'yes',
      re_extra_hard: num(r.re_extra_hard ?? ''), xhRun1: num(r.re_extra_hard_run1 ?? ''), xhRun2: num(r.re_extra_hard_run2 ?? ''), xhEst: r.re_extra_hard_est === 'yes', xhAt: r.re_extra_hard_at || '', reReleasedOld: num(r.re_released_legacy ?? ''),
    };
  });
}
async function loadData() {
  const [csv, labsCsv, meta, versionsText] = await Promise.all([
    fetchText('data/gamefeelbench.csv'), fetchText('data/labs.csv'), fetchText('data/meta.json'),
    fetchText('data/versions.json').catch(() => null),
  ]);
  const extText = await fetchText('data/external.csv').catch(() => '');
  const labs = Object.fromEntries(parseCSV(labsCsv).map((l) => [l.lab_key, l]));
  const slugs = [...new Set([...Object.values(labs).map((l) => l.icon), 'unknown'])];
  const icons = Object.fromEntries(await Promise.all(
    slugs.map(async (s) => [s, parseIcon(await fetchText(`lab-icons/${s}.svg`))]),
  ));
  const rows = parseRows(csv, labs);
  return { rows, icons, labs, meta: JSON.parse(meta), versions: versionsText ? JSON.parse(versionsText) : null, external: extText ? parseCSV(extText).map((r) => ({ ...r, model: renameModel(r.model) })) : [] };
}

/* ---------- constants ---------- */
const RE_WEIGHT = 1.5;   // v1.5.1+: RE combined counts 1.5x in the overall
const SCORE_KEYS = ['create', 'bugfix', 'gamefeel', 'ideas', 'visuals', 'audio', 're'];
const SCOPES = [
  ['overall', 'Overall'], ['create', 'Coding · create'], ['bugfix', 'Coding · debugging'], ['gamefeel', 'Gamefeel'],
  ['ideas', 'Creativity · ideas'], ['visuals', 'Creativity · visuals'], ['audio', 'Creativity · audio'],
  ['re', 'Gamefeel · RE'],
];
const SCOPE_LABEL = Object.fromEntries(SCOPES);
// Overall averages RE combined only — the explorer's RE view toggle (blind/assisted) never changes that.
const SUBCATEGORY_LIST = SCOPES.slice(1).map(([k, l]) => (k === 're' ? `${l} (combined, 1.5x weight)` : l)).join(', ');   // the seven subcategories the overall averages
const TABS = [['overview', 'Overview'], ['explorer', 'Explorer'], ['profiles', 'Profiles'], ['speed', 'Speed'], ['ledger', 'Ledger'], ['method', 'Method'], ['custom', 'Custom'], ['views', 'More views'], ['models', 'Models']];
const PAGE_KEYS = ['model', 'compare', 'embed'];   // pages opened by a link, not a header tab: one model, head to head, the embed builder (extras.js)
const BASIS_WORD = { sub: 'subscription', api: 'API', free: 'free' };
const PRICE_FLOOR = 0.02;          // free models are drawn at this price on the log axis
// NEW! marks a result that was added to the benchmark less than NEW_DAYS days ago (data/gamefeelbench.csv `added_at`);
// older results drop it automatically, so no list needs maintaining (user rule, 2026-12-05).
const NEW_DAYS = 3;
const DAY_MS = 86400000;
// Unticked in the model list when the page opens, and left out of every export (user, 2026-12-02: a model swarm, not a single model)
const DEFAULT_OFF = ['gpt-6-astra-pro', 'Qwen-4-27B-Early? (qoDuck)'];
const DEFAULT_OFF_RE = /^qwen-4-max[- ]preview/i;   // user, 2026-12-05: every Qwen-4-Max-Preview variant is unticked by default and left out of the exports
const DEFAULT_OFF_SPACE_BUNNY = /^space[- ]?bunny/i;   // user, 2026-12-06: Space Bunny (every effort) is unticked by default and left out of the exports, but can be ticked on
const DEFAULT_OFF_SONNET_NEXT = /^sonnet[- ]?next/i;   // user, 2026-12-10: every Sonnet-next build is unticked by default, same rules; Opus-5.6-Preview stays on
// An export run can turn default-off models back on: window.EXPORT_INCLUDE = ['Space Bunny', ...] (set from GF_INCLUDE by the export scripts)
const isDefaultOff = (d) => DEFAULT_OFF.includes(d.model) || DEFAULT_OFF_RE.test(d.model) || DEFAULT_OFF_SPACE_BUNNY.test(d.model) || DEFAULT_OFF_SONNET_NEXT.test(d.model);
const exportIncluded = (d) => (window.EXPORT_INCLUDE || []).some((n) => d.model.toLowerCase().startsWith(String(n).toLowerCase()));
// blind extra hard is an experiment with its own run dates, so its NEW! marks never spill into the other charts
const isNew = (d) => { const at = LEGACY_MARK === 're_extra_hard' ? d.xhAt : d.addedAt; if (META.is_historical || !at) return false; const t = Date.parse(at + 'T00:00:00'); return Number.isFinite(t) && (Date.now() - t) < NEW_DAYS * DAY_MS; };
const isWarn = (d) => /qoduck|qohawk/i.test(d.model);   // kept permanently: an orange ! in a triangle over their results
const WARN_C = '#f08c00';
const warnSvg = (cx, base, h = 34) => { const w = h * 1.12, r = (v) => v.toFixed(1); return `<path d="M${r(cx)} ${r(base - h)}L${r(cx + w / 2)} ${r(base)}H${r(cx - w / 2)}Z" fill="#fff" stroke="${WARN_C}" stroke-width="3.5" stroke-linejoin="round"/><text x="${r(cx)}" y="${r(base - 6)}" font-size="${r(h * 0.62)}" font-weight="900" text-anchor="middle" fill="${WARN_C}">!</text>`; };
const warnHTML = '<span class="warnb" aria-label="warning">!</span>';
const W = 1600;                    // figure width (ledger uses WL)
const WC = 2600;                   // bar charts: 24 columns side by side, wide enough for chunky bars
const WL = 2480;
const WP = 3400;                 // price-to-performance canvas: 2:1 (18:9), wider than the rest for room
const TOP = 280;                   // first content line, below the title block
// RE board (opt-in look in the RE section): the five parts in the validated reference categorical slots 1-5, fixed order
const RE_PART_COLOR = { re_blind: '#2a78d6', re_blind_hard: '#eb6834', re_assisted: '#1baf7a', re_assisted_hard: '#eda100', re_released: '#e87ba4' };
const LEGACY_FILL = '#c3cad8';     // an older v1.5.1 RE score: its parts are unknown, so one neutral block
const C = { ink: '#1b2434', soft: '#5a6478', faint: '#98a1b5', track: '#e6ebf5', azure: '#2b6cee', gold: '#c89600', zebra: '#f5f7fb' };
const NONE = new Set();
/* Dark theme (header switch): page colours live in style.css; here only what the JS writes inline. */
const isDark = () => document.documentElement.dataset.theme === 'dark';
const lum = (hex) => { const m = /^#?([0-9a-f]{6})$/i.exec(hex || ''); if (!m) return 1; const n = parseInt(m[1], 16); const c = [n >> 16, (n >> 8) & 255, n & 255].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
// dark theme: lab colours are mixed 18% toward white so bars and logos stay bright on the gray; a near-black one becomes light gray
const lighten = (hex, f) => { const m = /^#?([0-9a-f]{6})$/i.exec(hex || ''); if (!m) return hex; const n = parseInt(m[1], 16); return '#' + [n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.round(v + (255 - v) * f).toString(16).padStart(2, '0')).join(''); };
const themedTint = (t) => (!isDark() ? t : lum(t) < 0.05 ? '#d2d2d2' : lighten(t, 0.18));
const heatBg = (t) => (isDark() ? `hsl(220 50% ${(24 + t * 34).toFixed(0)}%)` : `hsl(220 78% ${(96 - t * 52).toFixed(0)}%)`);
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const standardTag = () => (META.standard ? ` · ${esc(META.standard).toUpperCase()}` : '');

/* ---------- version-aware scoring metadata & derived fields ---------- */
const activeScoreKeys = () => (META.score_keys && META.score_keys.length ? META.score_keys : SCORE_KEYS);
const activeReWeight = () => (META.re_weight != null ? META.re_weight : RE_WEIGHT);
const activeReMode = () => META.re_mode || 'v152';
const activeReViews = () => ({
  none: [],
  single: ['combined'],
  split3: ['combined', 'blind', 'assisted'],
  split4: ['combined', 'blind', 'assisted', 'released'],
  v152: RE_VIEWS,
}[activeReMode()] || RE_VIEWS);
const subcategoryList = () => {
  const ks = activeScoreKeys(), rw = activeReWeight(), rm = activeReMode();
  return ks.map((k) => {
    const l = SCOPE_LABEL[k] || k;
    if (k !== 're') return l;
    if (rm === 'single') return l;
    return rw === 1.5 ? `${l} (combined, 1.5x weight)` : `${l} (combined)`;
  }).join(', ');
};
function deriveFields() {
  const ks = activeScoreKeys(), rw = activeReWeight();
  const wt = (k) => (k === 're' ? rw : 1);
  const wsum = ks.reduce((a, k) => a + wt(k), 0);
  DATA.forEach((d) => {
    if (d.tint0 == null) d.tint0 = d.tint;
    d.tint = themedTint(d.tint0);
    d.complete = ks.every((k) => d[k] != null);
    d.avg = d.complete ? Math.round((ks.reduce((a, k) => a + wt(k) * d[k], 0) / wsum) * 100) / 100 : null;
    d.free = d.price === 0;
    d.px = d.price == null ? null : Math.max(d.price, PRICE_FLOOR);   // no price: not drawn on a price chart
    d.value = d.avg != null && d.price > 0 ? Math.round((d.avg / d.price) * 100) / 100 : null;
  });
}
// Overall only ranks models with all seven scores (six scores plus Gamefeel RE combined). Subcategories rank any model with that score.
// The explorer's RE section can toggle between combined / blind / assisted / released / blind hard / assisted hard. RE_VIEW is set by render() for that
// view only; renderExport() resets it to 'combined', so exports and every other tab always use the combined score.
const RE_VIEWS = ['combined', 'blind', 'assisted', 'released', 'blind-hard', 'blind-hard-human', 'blind-extra-hard', 'assisted-hard', 'combined-hard'];
const RE_FIELD = { combined: 're_combined', blind: 're_blind', assisted: 're_assisted', released: 're_released', 'blind-hard': 're_blind_hard', 'blind-hard-human': 're_blind_hard', 'blind-extra-hard': 're_extra_hard', 'assisted-hard': 're_assisted_hard', 'combined-hard': 're_combined_hard' };
const RE_LABEL = { combined: 'Combined', blind: 'Blind', assisted: 'Assisted', released: 'Released', 'blind-hard': 'Blind hard', 'blind-hard-human': 'Blind hard · vs Human', 'blind-extra-hard': 'Blind extra hard (experimental)', 'assisted-hard': 'Assisted hard', 'combined-hard': 'Combined hard' };
// Human reference baselines on Blind Hard (unreleased game, hand-rated cards, 1x):
// regular Blind Hard shows only the ~2% inexperienced gamer line so the AI scale stays unstretched;
// the dedicated Blind Hard · vs Human section scales to 60% to show both baselines together.
const HUMAN_AVG_BLIND_HARD = { v: 2, label: '~2% · Avg 120 IQ human gamer (no experience)', color: '#64748b' };
// RE Blind Extra Hard (user, 2026-12-12): two different 120 IQ gamers counted as one entry, worst of the two per card
const HUMAN_PAIR_EXTRA_HARD = { v: 0.28, label: '~0.28% · 2x 120 IQ human gamers (worst of 2)', color: '#64748b' };
const HUMAN_EXPERT_BLIND_HARD = { v: 60, label: '~60% · Human expert (100+ hrs experience)', color: '#0f766e' };
// v1.5.2 RE combined (computed by the build): weighted mean of five parts; a missing part is estimated from the parts the model has
const RE_PARTS = [['re_blind', 'blind', 5], ['re_blind_hard', 'blind hard', 2], ['re_assisted', 'assisted', 3], ['re_assisted_hard', 'assisted hard', 1], ['re_released', 'released', 2]];
const RE_RULE = 'Combined = (5 × blind + 2 × blind hard + 3 × assisted + 1 × assisted hard + 2 × released) ÷ 13. A part a model has not run is estimated from the parts it has.';
const RE_HARD = 'Hard: the same run, scored only on hand-rated cards, at 1x.';
// "3 of 5 parts (no assisted, assisted hard)" for a tooltip
// a combined column split into what each part adds (RE board); a part the model has not run is estimated as the build does
function reSegs(d) {
  if (d.reLegacy) return [{ v: d.re_combined, color: LEGACY_FILL, legacy: true }];
  const sc = META.re_combined && META.re_combined.scale;
  const have = RE_PARTS.filter(([k]) => d[k] != null);
  if (!sc || !have.length) return null;
  const level = have.reduce((a, [k, , w]) => a + (w * d[k]) / sc[k], 0) / have.reduce((a, [, , w]) => a + w, 0);
  return RE_PARTS.map(([k, l, w]) => ({ k, l, v: (w * (d[k] != null ? d[k] : sc[k] * level)) / 13, color: RE_PART_COLOR[k], est: d[k] == null || (k === 're_released' && d.reReleasedOld != null) }));
}
const segTip = (segs) => (segs && !segs[0].legacy ? ` · adds: ${segs.map((g) => `${g.l} ${g.v.toFixed(2)}${g.est ? ' (est.)' : ''}`).join(', ')}` : '');
let HATCH_N = 0;
const hatchDefs = (id, color) => `<pattern id="${id}" width="14" height="14" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="14" height="14" fill="${color}" fill-opacity=".18"/><rect width="5" height="14" fill="${color}" fill-opacity=".9"/></pattern>`;
// Unreleased model results (test builds, stealth models): white diagonal stripes over the column, against the hatch of estimated parts
const UNREL_ID = 'unrelStripes';
const unrelDefs = () => `<defs><pattern id="${UNREL_ID}" width="16" height="16" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)"><rect width="6" height="16" fill="#ffffff" fill-opacity=".55"/></pattern></defs>`;
const unrelOver = (d, path) => (d.unreleased ? `<path d="${path}" fill="url(#${UNREL_ID})" pointer-events="none"/>` : '');
const reParts = (d) => {
  const rm = activeReMode();
  if (rm === 'none') return 'no RE in this version';
  if (rm === 'single') return `single RE score (${META.standard || 'historical'})`;
  if (rm === 'split3' || rm === 'split4') {
    const ks = rm === 'split4' ? [['re_blind', 'blind'], ['re_assisted', 'assisted'], ['re_released', 'released']] : [['re_blind', 'blind'], ['re_assisted', 'assisted']];
    const have = ks.filter(([k]) => d[k] != null).map(([, l]) => l);
    return have.length ? `from ${have.join(' + ')}` : '';
  }
  if (d.reLegacy) return `estimated on ${CUR_STD()} from older v1.5.1 RE run, until re-run`;
  const miss = RE_PARTS.filter(([k]) => d[k] == null || (k === 're_released' && d.reReleasedOld != null)).map(([, l]) => l);
  return miss.length ? `${5 - miss.length} of 5 RE parts, ${miss.join(' and ')} estimated` : 'all 5 RE parts';
};
// For Blind Hard, Assisted Hard and Combined Hard charts, models without a v1.5.2 run show their recalculated v1.5.1 1x human-only score, marked †.
const combinedHardOf = (d) => {
  const bh = d.re_blind_hard ?? d.reBlindHardOld, ah = d.re_assisted_hard ?? d.reAssistedHardOld;
  if (bh == null && ah == null) return null;
  if (ah == null) return bh;
  if (bh == null) return ah;
  return 0.66 * bh + 0.34 * ah;
};
// blind and assisted: a model not re-run on v1.5.2 shows its v1.5.1 run, marked † outdated (user: don't exclude old RE scores anywhere)
const valOfPart = (d, key) => (key === 're_blind' ? (d.re_blind ?? d.reBlindOld)
  : key === 're_assisted' ? (d.re_assisted ?? d.reAssistedOld)
  : key === 're_blind_hard' ? (d.re_blind_hard ?? d.reBlindHardOld)
  : key === 're_assisted_hard' ? (d.re_assisted_hard ?? d.reAssistedHardOld)
  : key === 're_combined_hard' ? combinedHardOf(d)
  : key === 're_released' ? (d.reReleasedOld ?? d.re_released)   // the older score is shown; re_released then holds the estimate RE combined uses
  : d[key]);
const isPartLegacy = (d, key) => (key === 're_combined' ? Boolean(d.reLegacy)
  : key === 're_blind' ? (d.re_blind == null && d.reBlindOld != null)
  : key === 're_assisted' ? (d.re_assisted == null && d.reAssistedOld != null)
  : key === 're_blind_hard' ? (d.re_blind_hard == null && d.reBlindHardOld != null)
  : key === 're_assisted_hard' ? (d.re_assisted_hard == null && d.reAssistedHardOld != null)
  : key === 're_combined_hard' ? ((d.re_blind_hard == null && d.reBlindHardOld != null) || (d.re_assisted_hard == null && d.reAssistedHardOld != null))
  : key === 're_released' ? d.reReleasedOld != null
  : false);
let RE_VIEW = 'combined';
const scoreOf = (d, scope) => (scope === 'overall' ? (d.complete ? d.avg : null)
  : scope === 're' ? (valOfPart(d, RE_FIELD[RE_VIEW]) ?? null) : (d[scope] ?? null));
const scopeLegacyKey = (scope) => (scope === 'overall' ? 're_combined'
  : scope === 're' ? RE_FIELD[RE_VIEW]
  : null);
// One column per model: keep the best-scoring reasoning effort. Callers pass rows sorted best-first.
const TOP_N = 35;   // score charts show the top 35 models, each once at its best reasoning effort
const topNote = (shown, total) => (shown < total ? `Top ${shown} of ${total} models, each at its best reasoning effort.` : `All ${total} models, each at its best reasoning effort.`);
const bestPerModel = (rows) => { const seen = new Set(); return rows.filter((d) => (seen.has(d.model) ? false : (seen.add(d.model), true))); };
const priceText = (d) => (d.price == null ? 'no price given' : d.free ? 'free' : `$${d.price.toFixed(2)}/task${d.basis ? ` · ${BASIS_WORD[d.basis] || d.basis}` : ''}`);
const priceLabel = (d) => (d.price == null ? 'no price' : d.free ? 'free' : `$${d.price.toFixed(2)}`);   // under a column
// A result from the semi-private subset of the RE test has a note (workbook column V) and an asterisk.
// A model with no v1.5.2 RE run keeps its v1.5.1 RE combined (re_legacy) or recalculated v1.5.1 hard score, marked with a dagger.
let LEGACY_MARK = null;
const REL_OLD_NOTE = () => `† Outdated: the model's older v1.5.3 run, until it is re-run on ${CUR_STD()}.`;
const shortName = (d) => d.model + (d.reNote ? '*' : '') + (LEGACY_MARK && isPartLegacy(d, LEGACY_MARK) ? '†' : '') + (LEGACY_MARK === 're_extra_hard' && d.xhEst ? '‡' : '');
const withLegacy = (on, fn) => { const k = LEGACY_MARK; LEGACY_MARK = on === true ? 're_combined' : (on || null); try { return fn(); } finally { LEGACY_MARK = k; } };
const legacyFootnote = (rows, key = LEGACY_MARK || 're_combined') => {
  if (!rows.some((d) => isPartLegacy(d, key))) return null;
  if (key === 're_blind_hard' || key === 're_assisted_hard' || key === 're_combined_hard') return `† Outdated: recalculated from the model's v1.5.1 run (human-rated cards only, 1x), until it is re-run on ${CUR_STD()}.`;
  if (key === 're_released') return REL_OLD_NOTE();
  if (key === 're_blind' || key === 're_assisted') return `† Outdated: the model's v1.5.1 run (same games, older handoff wording), until it is re-run on ${CUR_STD()}.`;
  return `† Outdated: estimated on ${CUR_STD()} from the model's older v1.5.1 RE run (calibrated per part, never extrapolated from released games alone), until re-run.`;
};
const modelEffort = (d) => [d.model, d.effort].filter(Boolean).join(' · ');
const namesOf = (rows) => [...new Set(rows.map((d) => d.model))].join(', ');
const RE_FULL = 'Every other result is the full RE test, over 8,000 tasks.';
// one asterisk line per distinct note (e.g. GPT-6.1 on 748 tasks, GPT-6.2 on 765), then the full-test sentence
const reFootnote = (rows) => {
  const byNote = new Map();
  rows.forEach((d) => { if (!byNote.has(d.reNote)) byNote.set(d.reNote, []); byNote.get(d.reNote).push(d); });
  return [...byNote].map(([note, rs]) => `* ${namesOf(rs)}: ${note}.`).join(' ') + ` ${RE_FULL}`;
};
const fmt2 = (v) => (v == null ? '—' : v.toFixed(2));
const fmtScore = (v) => (v == null ? '—' : Number.isInteger(v) ? String(v) : v.toFixed(2));
const fmt3 = (v) => (v == null ? '—' : v.toFixed(3));   // extra hard scores are too small for two decimals
const xhOnly = (d) => d.re_extra_hard != null && SCORE_KEYS.every((k) => d[k] == null);   // an effort with nothing but an extra hard run: no row of dashes in the Ledger
const fmtXh = (d) => (d.xhEst ? '~' : '') + fmt3(d.re_extra_hard);
const XH_NOTE = '‡ Partial, missing sections estimated: the runs stopped early, so this score is an estimate until they are finished.';
const xhSegs = (d) => (d.xhEst && d.re_extra_hard > 0 ? [{ v: d.re_extra_hard, color: d.tint, est: true }] : undefined);   // hatched, like other estimated parts
const fmtScope = (scope, v) => (scope === 're' && RE_VIEW === 'blind-extra-hard' ? fmt3(v) : scope === 'overall' || scope === 're' ? fmt2(v) : fmtScore(v));
const scopeTitle = (s) => (s === 'overall' ? 'OVERALL' : SCOPE_LABEL[s].toUpperCase());
const XH_TITLE = 'BLIND EXTRA HARD (EXPERIMENTAL)';
const figTitle = (s) => (s === 're' && RE_VIEW === 'blind-extra-hard' ? XH_TITLE : s === 're' ? (activeReMode() === 'single' || activeReMode() === 'none' ? 'GAMEFEEL · RE' : `GAMEFEEL · RE (${RE_LABEL[RE_VIEW].toUpperCase()})`) : scopeTitle(s));
const RE_TIP = {
  combined: 'Blind, assisted, released and the two hard scores combined — the score Overall uses (at 1.5x weight)',
  blind: 'No worked examples shown — the model rates the proposals cold',
  assisted: 'The model studies 39 rated worked examples before rating the rest',
  released: 'Blind, on proposals for released commercial games',
  'blind-hard': 'Blind, scored only on hand-rated cards (includes ~2% average human gamer baseline)',
  'blind-hard-human': 'Blind hard scaled to 60% to compare AI models against ~2% average 120 IQ human gamer (no experience) and ~60% human expert (100+ hrs)',
  'blind-extra-hard': 'Experimental and unfairly hard on purpose: two blind runs, and for every card the run that missed by more counts',
  'assisted-hard': 'Assisted, scored only on hand-rated cards',
  'combined-hard': '0.66 × blind hard + 0.34 × assisted hard (hand-rated cards only, 1x)',
};
const RE_LINES = {
  combined: [
    'Gamefeel RE combined: how well the model gives feedback on game proposals, especially on balance. Overall uses this score.',
    RE_RULE,
  ],
  blind: [
    'Gamefeel RE blind: how well the model gives feedback on game proposals, especially on balance.',
    'Blind: no worked examples, the model rates the proposals cold. Overall uses RE combined, not this view.',
  ],
  assisted: [
    'Gamefeel RE assisted: how well the model gives feedback on game proposals, especially on balance.',
    'Assisted: the model studies 39 rated examples first, then rates the rest. Overall uses RE combined, not this view.',
  ],
  released: [
    'Gamefeel RE released-blind: feedback on game proposals for released commercial games, such as Balatro, Slay the Spire and World of Warcraft.',
    'Blind: no worked examples. Overall uses RE combined, not this view.',
  ],
  'blind-hard': [
    'Gamefeel RE blind hard: the blind run, scored only on hand-rated cards, at 1x.',
    'Dashed reference line: ~2% average 120 IQ human gamer (no gameplay experience in the unreleased game). See Blind hard · vs Human for the ~60% human expert baseline.',
  ],
  'blind-hard-human': [
    'Gamefeel RE blind hard vs human baselines: hand-rated cards (1x), scaled to 60% so the gap to a human expert is visible.',
    'Average 120 IQ human gamer (no gameplay experience in the unreleased game): ~2%. Human expert (100+ hours of gameplay experience): ~60%.',
  ],
  'blind-extra-hard': [
    'Experimental, and unfairly hard on purpose. Worst of 2: the model rates every card in two separate runs, and for each card the run that missed by more counts.',
    'Score = (separation × eAUC) ÷ max(1, 2 × MAE) × L2.5, on hand-rated cards. Not part of RE combined or Overall.',
    'Dashed reference line: ~0.28%, two different 120 IQ human gamers counted as one score.',
  ],
  'assisted-hard': [
    'Gamefeel RE assisted hard: the assisted run, scored only on hand-rated cards, at 1x.',
    '39 rated worked examples studied first. Overall uses RE combined, not this view.',
  ],
  'combined-hard': [
    'Gamefeel RE combined hard: 0.66 × blind hard + 0.34 × assisted hard (or whichever is available), scored only on hand-rated cards at 1x.',
    'Overall uses full RE combined, not this view.',
  ],
};
/* Where a figure's content starts: the title block has room for two subtitle lines; each extra line pushes the content down. */
const topFor = (lines) => TOP + 36 * Math.max(0, lines.length - 2);
const reContextLine = () => {
  const rm = activeReMode();
  if (rm === 'none') return 'Gamefeel · RE was introduced in v1.3.';
  if (rm === 'single') return 'Score = Gamefeel RE (single score, equal weight in Overall).';
  if (RE_VIEW === 'combined' && rm === 'split3') return 'Score = RE combined (0.66 × blind + 0.34 × assisted). Overall uses this score at 1x weight.';
  if (RE_VIEW === 'combined' && rm === 'split4') return 'Score = RE combined (blind, assisted and released-games RE). Overall uses this score at 1.5x weight.';
  return RE_VIEW === 'combined'
    ? `Score = RE combined. ${RE_RULE} Overall uses this score at 1.5x weight.`
    : RE_VIEW === 'blind-hard-human'
      ? `Score = RE blind hard vs human baselines (~2% avg 120 IQ gamer, ~60% expert with 100+ hrs). ${RE_HARD} Overall uses RE combined, not this view.`
    : RE_VIEW === 'blind-extra-hard'
      ? 'Score = RE blind extra hard, unfairly hard on purpose: worst of 2 runs per card, hand-rated cards only. Not part of RE combined or Overall.'
    : RE_VIEW.endsWith('-hard')
      ? `Score = RE ${RE_LABEL[RE_VIEW].toLowerCase()}. ${RE_HARD} Overall uses RE combined, not this view.`
    : RE_VIEW === 'blind'
      ? 'Score = RE blind (no worked examples shown). Overall uses RE combined, not this view.'
      : RE_VIEW === 'released'
        ? 'Score = RE released-blind (released commercial games, no worked examples). Overall uses RE combined, not this view.'
        : 'Score = RE assisted (39 rated worked examples studied first). Overall uses RE combined, not this view.';
};

/* ---------- drawing helpers ---------- */
function iconSvg(d, x, y, size) {
  const ic = ICONS[d.icon] || ICONS.unknown;
  return `<svg x="${x}" y="${y}" width="${size}" height="${size}" viewBox="${ic.vb}" color="${d.tint}" fill="currentColor">${ic.inner}</svg>`;
}
function iconHTML(d) {
  const ic = ICONS[d.icon] || ICONS.unknown;
  return `<span class="mico" style="color:${d.tint}"><svg viewBox="${ic.vb}" fill="currentColor" aria-hidden="true">${ic.inner}</svg></span>`;
}
let FRAME_INFO = null;   // PROPOSAL: the last figure's title block, so the app can show it as an HTML header
const EXPORT_LOGO = `<defs><clipPath id="gf-xlogo-clip"><rect x="2" y="2" width="60" height="60" rx="14"/></clipPath></defs><rect x="2" y="2" width="60" height="60" rx="14" fill="#3976ef"/><g clip-path="url(#gf-xlogo-clip)"><rect x="38" y="49" width="6" height="6" rx="1" fill="#1b2434" fill-opacity=".45"/><rect x="38" y="42" width="6" height="6" rx="1" fill="#1b2434" fill-opacity=".45"/><rect x="45" y="49" width="6" height="6" rx="1" fill="#1b2434" fill-opacity=".45"/><rect x="45" y="42" width="6" height="6" rx="1" fill="#1b2434" fill-opacity=".45"/><rect x="45" y="35" width="6" height="6" rx="1" fill="#1b2434" fill-opacity=".45"/><rect x="45" y="28" width="6" height="6" rx="1" fill="#1b2434" fill-opacity=".45"/><rect x="52" y="49" width="6" height="6" rx="1" fill="#1b2434" fill-opacity=".45"/><rect x="52" y="42" width="6" height="6" rx="1" fill="#1b2434" fill-opacity=".45"/><rect x="52" y="35" width="6" height="6" rx="1" fill="#1b2434" fill-opacity=".45"/><rect x="52" y="28" width="6" height="6" rx="1" fill="#1b2434" fill-opacity=".45"/><rect x="52" y="21" width="6" height="6" rx="1" fill="#1b2434" fill-opacity=".45"/><rect x="52" y="14" width="6" height="6" rx="1" fill="#ffffff"/></g><path d="M35 21.6A13.6 13.6 0 1 0 38.6 34.6H27" fill="none" stroke="#ffffff" stroke-width="7.2" stroke-linecap="round" stroke-linejoin="round"/><path d="M43 25V15.5Q43 11 47.5 11H49.5M39.5 17H47" fill="none" stroke="#ffffff" stroke-width="3.3" stroke-linecap="round" stroke-linejoin="round"/>`;   // site/favicon.svg, drawn in the top right of every exported figure (user, 2026-12-12)
function frame(w, h, title, lines) {
  FRAME_INFO = { title, lines, y: 188 + 36 * lines.length - 6 };
  let s = `<rect width="${w}" height="${h}" rx="36" fill="#ffffff"/>`;
  const LG = Math.round(0.85 * Math.max(120, 188 + 36 * (lines.length - 1) - 50 + 6));   // top of the kicker to about the last subtitle line
  s += `<svg class="gf-xlogo" x="${w - 62 - LG}" y="50" width="${LG}" height="${LG}" viewBox="2 2 60 60">${EXPORT_LOGO}</svg>`;
  s += `<text x="64" y="74" font-size="22" font-weight="700" letter-spacing="5" fill="${C.faint}">THE GAMEFEEL BENCHMARK${standardTag()}</text>`;
  s += `<text x="64" y="140" font-size="60" font-weight="800" fill="${C.ink}">${esc(title)}</text>`;
  lines.forEach((t, i) => { s += `<text x="64" y="${188 + i * 36}" font-size="25" font-weight="500" fill="${C.soft}">${esc(t)}</text>`; });
  return s;
}
function emptyNote(w, y, text) {
  return `<text x="${w / 2}" y="${y}" font-size="26" font-weight="700" text-anchor="middle" fill="${C.faint}">${esc(text)}</text>`;
}
/* ---------- vertical columns: overview, scores and speed ---------- */
const COL = { axis: 120, label: 330, plot: 620 };   // left gutter for the scale, room under the axis for names, plot height
/* A column: square at the baseline, rounded at the data end (its top). */
function capPath(xl, xr, yTop, yBot, r) {
  const f = (n) => n.toFixed(1);
  return `M${f(xl)} ${f(yBot)}V${f(yTop + r)}Q${f(xl)} ${f(yTop)} ${f(xl + r)} ${f(yTop)}H${f(xr - r)}Q${f(xr)} ${f(yTop)} ${f(xr)} ${f(yTop + r)}V${f(yBot)}Z`;
}
/* The scale of one chart: minVal (0 by default) up to its largest value, so the tallest column reaches the top. Round
   gridlines sit well below that top, and the top itself is labelled with the value. */
function fitAxis(maxVal, minVal = 0) {
  const lo = minVal > 0 && maxVal > minVal ? minVal : 0;
  const span = maxVal - lo;
  if (!(span > 0)) return { min: lo, max: lo + 1, ticks: [lo, lo + 1] };   // every column is at baseline: no loop
  const raw = span / (lo > 0 ? 7 : 6), mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((s) => s >= raw);
  const ticks = [lo];
  const first = lo > 0 ? Math.floor(lo / step + 1 + 1e-9) * step : step;
  for (let t = first; t <= lo + span * 0.93 + 1e-9; t += step) ticks.push(Number(t.toFixed(6)));
  return { min: lo, max: maxVal, ticks: [...ticks, maxVal] };
}
/* One column per item, left to right in the order given. Items are { d, v, value, tip }.
   The value sits on each cap. Under the axis come the lab icon, effort and price, and the model
   name hangs diagonally below. Fewer models give wider columns. Returns the figure height and the
   body; the caller adds the frame. */
function columnChart(items, o) {
  if (!items.length) return { H: o.top + 700, body: emptyNote(WC, o.top + 200, o.empty) };
  const X0 = 64 + COL.axis, X1 = (o.width || WC) - 64, PW = X1 - X0;
  const yT = o.top + 70, yB = yT + COL.plot;
  const yMin = o.min || 0, ySpan = Math.max(1e-9, o.max - yMin);
  // room under the axis for the longest diagonal name, plus a footnote line below it
  const drop = Math.max(...items.map((it) => textW(shortName(it.d), 23, 800))) * Math.SQRT1_2;
  const H = Math.max(yB + COL.label + 150, yB + 150 + drop + 90);
  const Y = (v) => yB - ((v - yMin) / ySpan) * COL.plot;
  const pitch = Math.min(PW / items.length, 220), bw = Math.min(pitch * 0.74, 160);
  // dense charts (every model at its best effort) shrink the cap labels so neighbours never collide
  const maxValW = Math.max(1, ...items.map((it) => textW(String(it.value || ''), 30, 800)));
  const vFont = Math.min(30, Math.max(13, ((pitch * 0.9) / maxValW) * 30));
  const sFont = Math.min(20, Math.max(11, pitch * 0.26));
  const iSize = Math.min(40, pitch * 0.8);
  const x0 = X0 + (PW - pitch * items.length) / 2;
  let s = '';
  const hid = {};   // hatch patterns for estimated parts, one per colour, unique to this chart
  items.forEach((it) => (it.segs || []).forEach((g) => { if (g.est && !hid[g.color]) { hid[g.color] = `hatch${++HATCH_N}`; } }));
  if (Object.keys(hid).length) s += `<defs>${Object.entries(hid).map(([c, id]) => hatchDefs(id, c)).join('')}</defs>`;
  const anyUnrel = items.some((it) => it.d.unreleased);
  if (anyUnrel) s += unrelDefs();
  o.ticks.forEach((t) => {
    const y = Y(t).toFixed(1);
    s += `<line x1="${X0}" y1="${y}" x2="${X1}" y2="${y}" stroke="${t === yMin ? C.ink : C.track}" stroke-opacity="${t === yMin ? 0.25 : 1}" stroke-width="2"/>`;
    s += `<text x="${X0 - 18}" y="${(Y(t) + 8).toFixed(1)}" font-size="22" font-weight="700" text-anchor="end" fill="${C.soft}">${+t.toFixed(1)}</text>`;
  });
  s += `<text x="${X0 - 18}" y="${yT - 30}" font-size="20" font-weight="700" text-anchor="end" fill="${C.faint}">${esc(o.unit)}</text>`;
  const refLines = (o.refLines || []).filter((rl) => rl.v >= yMin && rl.v <= o.max);
  // Draw horizontal reference lines behind all bars and text
  refLines.forEach((rl) => {
    const ry = Y(rl.v);
    s += `<line x1="${X0}" y1="${ry.toFixed(1)}" x2="${X1}" y2="${ry.toFixed(1)}" stroke="${rl.color}" stroke-width="3" stroke-dasharray="12 9" stroke-opacity="0.72"/>`;
  });
  const colTops = [];
  const valHalo = refLines.length ? ' paint-order="stroke" stroke="#ffffff" stroke-width="6" stroke-linejoin="round"' : '';
  items.forEach((it, i) => {
    const d = it.d, cx = x0 + pitch * (i + 0.5);
    const h = Math.max(6, ((it.v - yMin) / ySpan) * COL.plot), top = yB - h;
    const labelTop = top - 14 - vFont - (isNew(d) ? 42 : 0) - (isWarn(d) ? 34 : 0);
    colTops.push({ x0: cx - pitch / 2, x1: cx + pitch / 2, top: labelTop });
    const nx = Math.max(cx + 12, 24 + textW(shortName(d), 23, 800) * Math.SQRT1_2);   // a long diagonal name stays inside the figure
    s += `<g class="col" data-m="${esc(d.id)}" data-tip="${esc([shortName(d), d.effort, d.lab, it.tip].filter(Boolean).join(' · '))}">`;
    s += `<rect x="${(cx - pitch / 2).toFixed(1)}" y="${yT - 60}" width="${pitch.toFixed(1)}" height="${COL.plot + COL.label + 60}" fill="transparent"/>`;
    if (it.segs) {   // stacked parts, bottom up, with a 2-unit surface gap between them; the top one carries the rounded cap
      const segs = it.segs.filter((g) => g.v > 0), tot = segs.reduce((a, g) => a + g.v, 0);
      let yy = yB;
      segs.forEach((g, j) => {
        const hh = (g.v / tot) * h, yTop = yy - hh, yBot = j ? yy - 2 : yy;
        if (yBot - yTop > 0.5) {
          const fill = g.est ? `url(#${hid[g.color]})` : g.color;
          s += j === segs.length - 1 ? `<path d="${capPath(cx - bw / 2, cx + bw / 2, yTop, yBot, Math.min(8, bw / 2, yBot - yTop))}" fill="${fill}"/>`
            : `<rect x="${(cx - bw / 2).toFixed(1)}" y="${yTop.toFixed(1)}" width="${bw.toFixed(1)}" height="${(yBot - yTop).toFixed(1)}" fill="${fill}"/>`;
        }
        yy = yTop;
      });
      s += unrelOver(d, capPath(cx - bw / 2, cx + bw / 2, top, yB, Math.min(8, bw / 2, h)));
    } else { const cp = capPath(cx - bw / 2, cx + bw / 2, top, yB, Math.min(8, bw / 2, h)); s += `<path d="${cp}" fill="${d.tint}"/>` + unrelOver(d, cp); }
    s += `<text x="${cx.toFixed(1)}" y="${(top - 14).toFixed(1)}" font-size="${vFont.toFixed(1)}" font-weight="800" text-anchor="middle" fill="${C.ink}"${valHalo}>${esc(it.value)}</text>`;
    // NEW! and the warning sit in their own group, so when the bars animate they land on the column after it has risen (extras.css)
    if (isNew(d) || isWarn(d)) s += '<g class="col-mk">' +
      (isNew(d) ? `<text x="${cx.toFixed(1)}" y="${(top - 52).toFixed(1)}" font-size="20" font-weight="800" letter-spacing="1" text-anchor="middle" fill="${d.tint}">NEW!</text>` : '') +
      (isWarn(d) ? warnSvg(cx, top - (isNew(d) ? 82 : 54)) : '') + '</g>';
    s += iconSvg(d, (cx - iSize / 2).toFixed(1), yB + 20, iSize);
    s += `<text x="${cx.toFixed(1)}" y="${yB + 92}" font-size="${Math.min(sFont, sFont * (pitch - 8) / Math.max(1, textW(d.effort || '', sFont, 700))).toFixed(1)}" font-weight="700" text-anchor="middle" fill="${C.soft}">${esc(d.effort)}</text>`;
    s += `<text x="${cx.toFixed(1)}" y="${yB + 120}" font-size="${sFont.toFixed(1)}" font-weight="600" text-anchor="middle" fill="${C.soft}">${priceLabel(d)}</text>`;
    s += `<text transform="translate(${nx.toFixed(1)} ${yB + 150}) rotate(-45)" font-size="23" font-weight="800" text-anchor="end" fill="${C.ink}">${esc(shortName(d))}</text>`;
    s += `</g>`;
  });
  // Collision-free pill labels for reference lines
  const placedPills = [];
  refLines.forEach((rl) => {
    const ry = Y(rl.v);
    const pw = textW(rl.label, 20, 800) + 28, ph = 36;
    const px = X0 + 8;
    const under = colTops.filter((c) => c.x1 >= px - 8 && c.x0 <= px + pw + 8);
    const obsTop = under.length ? Math.min(...under.map((c) => c.top)) : yB;
    let py = (ry - ph - 10 >= yT) ? (ry - ph - 10) : (ry + 12);
    if (ry - ph - 10 >= yT && py + ph + 8 > obsTop) py = Math.max(yT + 8, obsTop - ph - 18);
    for (const p of placedPills) {
      if (py < p.y1 + 8 && py + ph > p.y0 - 8) py = Math.min(obsTop - ph - 14, p.y1 + 10);
    }
    placedPills.push({ y0: py, y1: py + ph });
    if (py + ph + 12 < ry) {
      const lx = px + 8;
      s += `<line x1="${lx.toFixed(1)}" y1="${(py + ph).toFixed(1)}" x2="${lx.toFixed(1)}" y2="${ry.toFixed(1)}" stroke="${rl.color}" stroke-width="2.5" stroke-dasharray="5 4" stroke-opacity="0.7"/>`;
      s += `<circle cx="${lx.toFixed(1)}" cy="${ry.toFixed(1)}" r="4.5" fill="${rl.color}"/>`;
    }
    s += `<rect x="${px.toFixed(1)}" y="${py.toFixed(1)}" width="${pw.toFixed(1)}" height="${ph}" rx="10" fill="#ffffff" fill-opacity="0.96" stroke="${rl.color}" stroke-width="2.5"/>`;
    s += `<text x="${(px + 14).toFixed(1)}" y="${(py + 25).toFixed(1)}" font-size="20" font-weight="800" fill="${rl.color}">${esc(rl.label)}</text>`;
  });
  if (anyUnrel) {
    // bottom right, inside the figure's existing height: below the lowest point of any diagonal name
    // (H >= yB + 150 + drop + 90) and above the first footnote line (H - 40), so it adds no space
    const lw = 40 + textW('Striped: unreleased model', 20, 700), lx = X1 - lw, ly = H - 88;
    s += `<rect x="${lx.toFixed(1)}" y="${ly}" width="30" height="30" rx="6" fill="${C.soft}"/><rect x="${lx.toFixed(1)}" y="${ly}" width="30" height="30" rx="6" fill="url(#${UNREL_ID})"/>`;
    s += `<text x="${(lx + 40).toFixed(1)}" y="${ly + 22}" font-size="20" font-weight="700" fill="${C.soft}">Striped: unreleased model</text>`;
  }
  return { H, body: s };
}

/* Footnotes under a column figure, wrapped to its width; the figure grows by one line per extra line. */
function footNotes(texts, baseH) {
  const lines = texts.flatMap((t) => wrapText(t, 20, 600, WC - 128));
  return { H: baseH + 30 * Math.max(0, lines.length - 1),
    body: lines.map((t, i) => `<text x="64" y="${baseH - 40 + 30 * i}" font-size="20" font-weight="600" fill="${C.soft}">${esc(t)}</text>`).join('') };
}
/* ---------- figure: overview ---------- */
function overviewFig(hidden) { return withLegacy(true, () => overviewFigInner(hidden)); }
function overviewFigInner(hidden) {
  const vis = DATA.filter((d) => !hidden.has(d.id));
  const rows = vis.filter((d) => d.complete).sort((a, b) => b.avg - a.avg);
  const partial = vis.filter((d) => !d.complete);
  const best = rows[0];
  const paid = rows.filter((d) => d.price > 0).sort((a, b) => a.price - b.price)[0];
  const fast = vis.filter((d) => d.tps != null).sort((a, b) => b.tps - a.tps)[0];
  const tiles = [
    ['BEST OVERALL', best ? best.avg.toFixed(2) : '—', best ? `${best.model} · ${best.effort}` : 'no model shown'],
    ['CHEAPEST PAID TASK', paid ? `$${paid.price.toFixed(2)}` : '—', paid ? `${paid.model} · ${paid.effort}` : 'no paid model shown'],
    ['FASTEST OUTPUT', fast ? `${fast.tps} tok/s` : '—', fast ? `${fast.model} · ${fast.effort}` : 'no model shown'],
  ];
  const TH = 150, tw = (WC - 128 - 48) / 3, y0 = TOP + TH + 40;
  // best on the right: the columns run from the lowest average on the left to the best on the right
  const ovMin = rows.length ? Math.min(15, Math.floor(rows[rows.length - 1].avg)) : 0;
  const chart = columnChart(rows.slice().reverse().map((d) => ({ d, v: d.avg, value: d.avg.toFixed(2), tip: `avg ${d.avg.toFixed(2)} · ${priceText(d)}` })),
    { top: y0, ...fitAxis(rows.length ? rows[0].avg : 1, ovMin), unit: 'score', empty: 'No model is shown. Tick one on the left.' });
  const foot = footNotes([...(partial.length ? ['Partial runs without scores in all sections are excluded from Overall (they appear in the subcategories they have scores in).'] : []), legacyFootnote(rows)].filter(Boolean), chart.H);
  const H = foot.H;
  let body = frame(WC, H, 'OVERALL · SCORES', [`${activeReWeight() === 1.5 ? 'Weighted average' : 'Average'} of: ${subcategoryList()}${ovMin > 0 ? ` · Y scale starts at ${ovMin}.` : ''}`]);
  tiles.forEach(([label, value, sub], i) => {
    const x = 64 + i * (tw + 24), y = TOP;
    body += `<rect x="${x.toFixed(1)}" y="${y}" width="${tw.toFixed(1)}" height="${TH}" rx="26" fill="${C.zebra}"/>`;
    body += `<text x="${(x + 30).toFixed(1)}" y="${y + 42}" font-size="18" font-weight="700" letter-spacing="3" fill="${C.faint}">${label}</text>`;
    body += `<text x="${(x + 30).toFixed(1)}" y="${y + 102}" font-size="58" font-weight="800" fill="${C.ink}">${esc(value)}</text>`;
    body += `<text x="${(x + 30).toFixed(1)}" y="${y + 134}" font-size="20" font-weight="600" fill="${C.soft}">${esc(sub)}</text>`;
  });
  body += chart.body + foot.body;
  return { W: WC, H, body, wide: true };
}

/* ---------- figure: scores columns (overall or one subcategory) ---------- */
function scoresFig(scope, hidden) { return withLegacy(scopeLegacyKey(scope), () => scoresFigInner(scope, hidden)); }
function scoresFigInner(scope, hidden) {
  let rows = DATA.filter((d) => !hidden.has(d.id) && scoreOf(d, scope) != null)
    .sort((a, b) => scoreOf(b, scope) - scoreOf(a, scope));
  rows = bestPerModel(rows);   // every model once, at its best reasoning effort
  const total = rows.length;
  rows = rows.slice(0, TOP_N);   // the top 35 only
  const partial = scope === 'overall' ? DATA.filter((d) => !d.complete && !hidden.has(d.id)) : [];
  const ovMin = scope === 'overall' && rows.length ? Math.min(15, Math.floor(scoreOf(rows[rows.length - 1], scope))) : 0;
  const rm = activeReMode();
  const reLinesForVer = () => {
    if (rm === 'none') return ['Gamefeel · RE was introduced in v1.3 and is not part of this historical version.'];
    if (rm === 'single') return ['Gamefeel RE: how well the model gives feedback on game proposals, especially on balance.'];
    if (RE_VIEW === 'combined' && rm === 'split3') return ['Gamefeel RE combined: 0.66 × blind + 0.34 × assisted (v1.5 formula). Overall uses this score.'];
    if (RE_VIEW === 'combined' && rm === 'split4') return ['Gamefeel RE combined: blind, assisted and released-games RE (v1.5.1 formula). Overall uses this score at 1.5x weight.'];
    return RE_LINES[RE_VIEW];
  };
  const lines = scope === 'overall'
    ? [`${activeReWeight() === 1.5 ? 'Weighted average' : 'Average'} of: ${subcategoryList()}`, `${topNote(rows.length, total)}${ovMin > 0 ? ` Y scale starts at ${ovMin}.` : ''}`]
    : scope === 're'
      ? [...reLinesForVer(), `${topNote(rows.length, total)} ${RE_VIEW === 'blind-extra-hard' ? 'The scale fits the human line' : 'Scale 0 to the best score'}; price per task under each column.`]
      : [`${SCOPE_LABEL[scope]} score alone. The scale runs from 0 to the best score on this chart. Price per task is under each column.`, `Only models with a score in this subcategory. ${topNote(rows.length, total)}`];
  // best on the right: the columns run from the lowest score on the left to the best on the right
  const xh = scope === 're' && RE_VIEW === 'blind-extra-hard';
  const refLines = scope === 're' && RE_VIEW === 'blind-hard' ? [HUMAN_AVG_BLIND_HARD] : xh ? [HUMAN_PAIR_EXTRA_HARD] : [];
  const chart = columnChart(rows.slice().reverse().map((d) => { const v = scoreOf(d, scope); return { d, v, segs: xh ? xhSegs(d) : undefined, value: xh ? fmtXh(d) : fmtScope(scope, v), tip: `score ${xh ? fmtXh(d) : fmtScope(scope, v)} · ${priceText(d)}${scope === 're' && RE_VIEW === 'combined' && reParts(d) ? ` · ${reParts(d)}` : ''}` }; }),
    { top: topFor(lines), ...fitAxis(rows.length ? Math.max(scoreOf(rows[0], scope), xh ? HUMAN_PAIR_EXTRA_HARD.v * 1.15 : 0) : 1, ovMin), unit: 'score', refLines, empty: scope === 're' && rm === 'none' ? 'Gamefeel · RE was introduced in v1.3.' : 'No model is shown for this view.' });
  const subset = rows.filter((d) => d.reNote);
  const foot = footNotes([
    ...(xh && rows.some((d) => d.xhEst) ? [XH_NOTE] : []),
    ...(partial.length ? ['Partial runs without scores in all sections are excluded from Overall (they appear in the subcategories they have scores in).'] : []),
    ...(subset.length ? [reFootnote(subset)] : []),
    ...(LEGACY_MARK && legacyFootnote(rows) ? [legacyFootnote(rows)] : []),
  ], chart.H);
  const H = foot.H;
  let body = frame(WC, H, xh ? XH_TITLE : `${figTitle(scope)} · SCORES`, lines) + chart.body + foot.body;
  return { W: WC, H, body, wide: true };
}

/* The rows one RE chart shows: every model once, at its best reasoning effort; lowest left, best right. */
const reRows = (key) => bestPerModel(DATA.filter((d) => valOfPart(d, key) != null).sort((a, b) => valOfPart(b, key) - valOfPart(a, key))).slice(0, TOP_N).reverse();

/* ---------- figure: the RE export — blind / assisted / combined as three bar charts stacked vertically ---------- */
function reStackedFig() {
  // 3 x 2: blind | assisted, blind hard | assisted hard, released | combined. Each cell is a full-width column chart (WC units),
  // and the export is captured twice as wide (exportScale 2), so every cell is as sharp as a single-section image.
  const sections = [
    ['re_blind', 'BLIND', 'No worked examples shown — the model rates the game proposals cold.'],
    ['re_assisted', 'ASSISTED', 'The model studies 39 rated worked examples as help for how to calibrate its feedback, then rates the rest.'],
    ['re_blind_hard', 'BLIND · HARD', 'The blind run, scored only on hand-rated cards, at 1x (dashed line: ~2% avg 120 IQ human gamer).'],
    ['re_assisted_hard', 'ASSISTED · HARD', 'The assisted run, scored only on hand-rated cards, at 1x.'],
    ['re_released', 'RELEASED · BLIND', 'Blind, on proposals for released commercial games such as Balatro, Slay the Spire and World of Warcraft.'],
    ['re_combined', 'COMBINED', '5 × blind + 2 × blind hard + 3 × assisted + 1 × assisted hard + 2 × released, ÷ 13. Missing parts estimated from the rest.'],
  ];
  const hasCombLeg = reRows('re_combined').some((d) => isPartLegacy(d, 're_combined'));
  const hasHardLeg = reRows('re_blind_hard').some((d) => isPartLegacy(d, 're_blind_hard')) || reRows('re_assisted_hard').some((d) => isPartLegacy(d, 're_assisted_hard'));
  const lines = [
    'Gamefeel Reverse-Evaluation (RE): the model\'s ability to give feedback on game proposals, especially balancing feedback.',
    'Assisted results get 39 rated examples as help for how they should calibrate their feedback. Hard: scored only on hand-rated cards.',
    'Overall uses RE combined only, at 1.5x weight.',
    'Every model is shown once per chart, at its best reasoning effort.',
    ...(hasCombLeg || hasHardLeg ? [`† Estimated from the model's older v1.5.1 run (calibrated per part for Combined; recalculated 1x human-only for Hard) until re-run on ${CUR_STD()}.`] : []),
    ...(reRows('re_released').some((d) => d.reReleasedOld != null) ? [REL_OLD_NOTE().replace('† Outdated:', '† In Released, outdated:')] : []),
  ];
  const GAP = 90, W = 2 * WC;
  const cells = sections.map(([key, label, desc]) => {
    const rows = reRows(key);
    const note = `  ${topNote(rows.length, bestPerModel(DATA.filter((d) => valOfPart(d, key) != null)).length)}`;
    let body = `<text x="64" y="26" font-size="36" font-weight="800" fill="${C.ink}">${label}</text>`;
    body += `<text x="64" y="60" font-size="21" font-weight="500" fill="${C.soft}">${esc(desc + note)}</text>`;
    const items = rows.map((d) => { const v = valOfPart(d, key); return { d, v, value: fmt2(v), tip: `${label} ${fmt2(v)} · ${priceText(d)}${key === 're_combined' ? ` · ${reParts(d)}` : ''}` }; });
    const legKey = key;   // every RE part can carry an outdated v1.5.1 score
    const refLines = key === 're_blind_hard' ? [HUMAN_AVG_BLIND_HARD] : [];
    const chart = withLegacy(legKey, () => columnChart(items, { top: 80, ...fitAxis(rows.length ? valOfPart(rows[rows.length - 1], key) : 1), unit: 'score', refLines, empty: `No model has a ${label.toLowerCase()} score yet.` }));
    return { body: body + chart.body, H: chart.H };
  });
  let body = '', top = topFor(lines);
  for (let r = 0; r < 3; r++) {
    const pair = cells.slice(r * 2, r * 2 + 2);
    pair.forEach((c, k) => { body += `<g transform="translate(${k * WC} ${top})">${c.body}</g>`; });
    body += `<line x1="${WC}" x2="${WC}" y1="${top}" y2="${top + Math.max(...pair.map((c) => c.H))}" stroke="${C.track}" stroke-width="3"/>`;
    top += Math.max(...pair.map((c) => c.H)) + GAP;
  }
  const H = top - GAP + 60;
  return { W, H, body: frame(W, H, 'GAMEFEEL · RE', lines) + body, wide: true, exportScale: 2 };
}

/* ---------- figure: the RE board, an opt-in look of the RE section (Look: Board) and the export scores-re-board ----------
   The five parts' weights as a ribbon, RE combined with each column split into what each part adds, then each part ranked on
   its own. On the site it is one chart wide with the parts three across; the export is twice as wide, five across, exportScale 2. */
const PART_DESC = {
  re_blind: 'Rates the game proposals cold', re_blind_hard: 'Blind run, hand-rated cards only',
  re_assisted: 'Studies 39 rated examples first', re_assisted_hard: 'Assisted run, hand-rated cards only',
  re_released: 'Blind, on released commercial games',
};
function reRibbonSvg(w, y) {   // the five parts at 5 / 2 / 3 / 1 / 2 of 13, in their colours
  const x0 = 64, x1 = w - 64, gap = 10, span = x1 - x0 - gap * (RE_PARTS.length - 1);
  let s = '', x = x0;
  RE_PARTS.forEach(([k, l, wt]) => {
    const sw = (span * wt) / 13, name = l[0].toUpperCase() + l.slice(1);
    s += `<text x="${(x + 2).toFixed(1)}" y="${y}" font-size="22" font-weight="800" fill="${C.ink}">${esc(name)}</text>`;
    s += `<rect x="${x.toFixed(1)}" y="${y + 15}" width="${sw.toFixed(1)}" height="12" rx="6" fill="${RE_PART_COLOR[k]}"/>`;
    s += `<text x="${(x + 2).toFixed(1)}" y="${y + 56}" font-size="19" font-weight="700" fill="${C.soft}" style="font-variant-numeric:tabular-nums">${wt} of 13 · ${Math.round((wt / 13) * 100)}%</text>`;
    x += sw + gap;
  });
  return s;
}
function partPanel(k, label, w, x, y, pw, hidden) {
  const color = RE_PART_COLOR[k];
  const all = bestPerModel(DATA.filter((d) => !hidden.has(d.id) && valOfPart(d, k) != null).sort((a, b) => valOfPart(b, k) - valOfPart(a, k)));
  const rows = all.slice(0, 8), max = rows.length ? Math.max(valOfPart(rows[0], k), 0.01) : 1;
  const nameX = x + 88, track = pw - 88, rowH = 76, y0 = y + 142;
  let s = `<rect x="${x.toFixed(1)}" y="${y}" width="${pw.toFixed(1)}" height="10" rx="5" fill="${color}"/>`;
  s += `<text x="${x.toFixed(1)}" y="${y + 62}" font-size="34" font-weight="800" fill="${C.ink}">${esc(label.toUpperCase())}</text>`;
  s += `<text x="${(x + pw).toFixed(1)}" y="${y + 62}" font-size="23" font-weight="800" text-anchor="end" fill="${C.soft}">${w} of 13</text>`;
  s += `<text x="${x.toFixed(1)}" y="${y + 98}" font-size="21" font-weight="600" fill="${C.faint}">${esc(PART_DESC[k])}</text>`;
  const legKey = k;
  withLegacy(legKey, () => {
    rows.forEach((d, i) => {
      const ry = y0 + i * rowH, v = valOfPart(d, k);
      s += `<g data-m="${esc(d.id)}" data-tip="${esc(`${modelEffort(d)} · ${label} ${fmt2(v)}${legKey && isPartLegacy(d, legKey) ? (k === 're_released' ? ' (older v1.5.3 run)' : ' (recalculated v1.5.1 run)') : ''}`)}">`;
      s += `<rect x="${x.toFixed(1)}" y="${ry - 34}" width="${pw.toFixed(1)}" height="${rowH}" fill="transparent"/>`;
      s += `<text x="${(x + 18).toFixed(1)}" y="${ry + 8}" font-size="22" font-weight="800" text-anchor="middle" fill="${i === 0 ? C.ink : C.faint}" style="font-variant-numeric:tabular-nums">${i + 1}</text>`;
      s += iconSvg(d, (x + 40).toFixed(1), ry - 20, 34);
      s += `<text x="${nameX.toFixed(1)}" y="${ry + 6}" font-size="24" font-weight="800" fill="${C.ink}">${esc(shortName(d))}<tspan dx="10" font-size="20" font-weight="600" fill="${C.soft}">${esc(d.effort)}</tspan></text>`;
      s += `<text x="${(x + pw).toFixed(1)}" y="${ry + 6}" font-size="26" font-weight="800" text-anchor="end" fill="${C.ink}" style="font-variant-numeric:tabular-nums">${fmt2(v)}</text>`;
      s += `<rect x="${nameX.toFixed(1)}" y="${ry + 20}" width="${track.toFixed(1)}" height="10" rx="5" fill="${C.track}"/>`;
      s += `<rect x="${nameX.toFixed(1)}" y="${ry + 20}" width="${Math.max(10, (track * v) / max).toFixed(1)}" height="10" rx="5" fill="${color}"/>`;
      s += `</g>`;
    });
  });
  const more = all.length > rows.length ? `Top ${rows.length} of ${all.length} models` : `All ${all.length} models`;
  s += `<text x="${x.toFixed(1)}" y="${(y0 + rows.length * rowH - 4).toFixed(1)}" font-size="20" font-weight="600" fill="${C.faint}">${more}</text>`;
  return { body: s, H: 142 + rows.length * rowH + 10, hasLegacy: Boolean(legKey && rows.some((d) => isPartLegacy(d, legKey))) };
}
function reBoardFig(hidden = NONE, wide = false) {
  const W = wide ? 2 * WC : WC, cols = wide ? 5 : 3, RIB = 112;
  const lines = [
    'Gamefeel RE board: RE combined split into what each part adds, then every part ranked on its own. Overall uses RE combined at 1.5x weight.',
    'Assisted runs study 39 rated examples first. Hard: the same run, scored only on hand-rated cards.',
  ];
  let top = topFor(lines), body = reRibbonSvg(W, top + 6);   // below the site's header crop, so the part names show
  top += RIB + 10;
  const all = bestPerModel(DATA.filter((d) => !hidden.has(d.id) && d.re_combined != null).sort((a, b) => b.re_combined - a.re_combined));
  const rows = all.slice(0, TOP_N).reverse();
  const items = rows.map((d) => { const segs = reSegs(d); return { d, v: d.re_combined, value: fmt2(d.re_combined), segs, tip: `combined ${fmt2(d.re_combined)} · ${reParts(d)}${segTip(segs)}` }; });
  let head = `<text x="64" y="30" font-size="40" font-weight="800" fill="${C.ink}">COMBINED</text>`;
  head += `<text x="64" y="70" font-size="23" font-weight="500" fill="${C.soft}">${esc(`What Overall uses, each column split into what each part adds. ${topNote(rows.length, all.length)}`)}</text>`;
  const legend = [['hatch', 'Hatched: part not run, estimated from the others'], ['legacy', '† Grey: estimated from v1.5.1 RE']];
  head += `<defs>${hatchDefs('hatchLegend', C.soft)}</defs>`;
  let lx = W - 64;
  for (let i = legend.length - 1; i >= 0; i--) {
    const [kind, t] = legend[i];
    lx -= textW(t, 21, 600);
    head += `<text x="${lx.toFixed(1)}" y="${wide ? 32 : 112}" font-size="21" font-weight="600" fill="${C.soft}">${esc(t)}</text>`;
    lx -= 40;
    head += `<rect x="${lx.toFixed(1)}" y="${wide ? 8 : 88}" width="30" height="30" rx="6" fill="${kind === 'hatch' ? 'url(#hatchLegend)' : LEGACY_FILL}"/>`;
    lx -= 44;
  }
  const htop = wide ? 96 : 140;
  const chart = withLegacy(true, () => columnChart(items, { top: htop, width: W, ...fitAxis(rows.length ? rows[rows.length - 1].re_combined : 1), unit: 'score', empty: 'No model has a combined RE score yet.' }));
  body += `<g transform="translate(0 ${top})">${head}${chart.body}</g>`;
  top += chart.H - 120;
  body += `<line x1="64" x2="${W - 64}" y1="${top}" y2="${top}" stroke="${C.track}" stroke-width="3"/>`;
  top += 64;
  const gap = 64, pw = (W - 128 - gap * (cols - 1)) / cols;
  let hardPanelLeg = false, relPanelLeg = false;
  for (let r = 0; r * cols < RE_PARTS.length; r++) {
    let ph = 0;
    RE_PARTS.slice(r * cols, r * cols + cols).forEach(([k, l, w], i) => {
      const p = partPanel(k, l[0].toUpperCase() + l.slice(1), w, 64 + i * (pw + gap), top, pw, hidden);
      body += p.body; ph = Math.max(ph, p.H); if (p.hasLegacy) { if (k === 're_released') relPanelLeg = true; else hardPanelLeg = true; }
    });
    top += ph + 40;
  }
  const subset = DATA.filter((d) => !hidden.has(d.id) && d.reNote && RE_PARTS.some(([k]) => valOfPart(d, k) != null));
  const notes = [
    subset.length ? reFootnote(subset) : null,
    hardPanelLeg ? `† In the Blind hard and Assisted hard panels, marks a recalculated v1.5.1 run (human-rated cards only, 1x) until the model is re-run on ${CUR_STD()}.` : null,
    relPanelLeg ? REL_OLD_NOTE().replace('† Outdated:', '† In the Released panel, outdated:') : null,
  ].filter(Boolean).flatMap((t) => wrapText(t, 20, 600, W - 128));
  notes.forEach((t, i) => { body += `<text x="64" y="${top + 30 * i}" font-size="20" font-weight="600" fill="${C.soft}">${esc(t)}</text>`; });
  const H = top + 30 * notes.length + 50;
  return { W, H, body: frame(W, H, 'GAMEFEEL · RE BOARD', lines) + body, wide: true, ...(wide ? { exportScale: 2 } : {}) };
}

/* ---------- figure: one RE section on its own — exported separately as scores-re-blind / -assisted / -combined ---------- */
function reSingleFig(view) { return withLegacy(RE_FIELD[view], () => reSingleFigInner(view)); }
function reSingleFigInner(view) {
  const key = RE_FIELD[view];
  const rows = reRows(key);
  const items = rows.map((d) => { const v = valOfPart(d, key); const ft = view === 'blind-extra-hard' ? fmt3 : fmt2; return { d, v, segs: view === 'blind-extra-hard' ? xhSegs(d) : undefined, value: view === 'blind-extra-hard' ? fmtXh(d) : ft(v), tip: `${RE_LABEL[view].toLowerCase()} ${ft(v)} · ${priceText(d)}${view === 'combined' ? ` · ${reParts(d)}` : ''}` }; });
  const lines0 = [...RE_LINES[view]];
  const xh = view === 'blind-extra-hard', refLines = view === 'blind-hard' ? [HUMAN_AVG_BLIND_HARD] : xh ? [HUMAN_PAIR_EXTRA_HARD] : [];
  const chart = columnChart(items, { top: topFor([...lines0, '']), ...fitAxis(rows.length ? Math.max(valOfPart(rows[rows.length - 1], key), xh ? HUMAN_PAIR_EXTRA_HARD.v * 1.15 : 0) : 1), unit: 'score', refLines, empty: `No model has a ${RE_LABEL[view].toLowerCase()} score yet.` });
  const lines = [...lines0,
    `Best reasoning effort per model, all ${rows.length} models. ${xh ? 'Scale fits the human line' : 'Scale 0 to the best score'}; price per task under each column.`];
  const subset = rows.filter((d) => d.reNote);
  const foot = footNotes([subset.length ? reFootnote(subset) : null, xh && rows.some((d) => d.xhEst) ? XH_NOTE : null, LEGACY_MARK ? legacyFootnote(rows) : null].filter(Boolean), chart.H);
  return { W: WC, H: foot.H, body: frame(WC, foot.H, xh ? XH_TITLE : `GAMEFEEL · RE (${RE_LABEL[view].toUpperCase()}) · SCORES`, lines) + chart.body + foot.body, wide: true };
}

/* ---------- figure: Blind Hard vs Human baselines (scaled to 60% so ~2% avg gamer and ~60% expert both show cleanly) ---------- */
function reBlindHardHumanFig(hidden = NONE) {
  return withLegacy('re_blind_hard', () => {
    let rows = DATA.filter((d) => !hidden.has(d.id) && valOfPart(d, 're_blind_hard') != null)
      .sort((a, b) => valOfPart(b, 're_blind_hard') - valOfPart(a, 're_blind_hard'));
    rows = bestPerModel(rows);
    const total = rows.length;
    rows = rows.slice(0, TOP_N);
    const best = rows[0] ? valOfPart(rows[0], 're_blind_hard') : 0;
    const maxVal = Math.max(HUMAN_EXPERT_BLIND_HARD.v, best);
    const lines = [
      ...RE_LINES['blind-hard-human'],
      `${topNote(rows.length, total)} Scale 0 to ${maxVal} (includes ~60% expert baseline); price per task under each column.`,
    ];
    const items = rows.slice().reverse().map((d) => {
      const v = valOfPart(d, 're_blind_hard');
      return { d, v, value: fmt2(v), tip: `blind hard ${fmt2(v)} · ${priceText(d)}` };
    });
    const chart = columnChart(items, {
      top: topFor(lines),
      ...fitAxis(maxVal),
      unit: 'score',
      refLines: [HUMAN_AVG_BLIND_HARD, HUMAN_EXPERT_BLIND_HARD],
      empty: 'No model is shown for this view.',
    });
    const subset = rows.filter((d) => d.reNote);
    const foot = footNotes([
      ...(subset.length ? [reFootnote(subset)] : []),
      ...(LEGACY_MARK && legacyFootnote(rows) ? [legacyFootnote(rows)] : []),
    ], chart.H);
    return {
      W: WC,
      H: foot.H,
      body: frame(WC, foot.H, 'GAMEFEEL · RE (BLIND HARD · VS HUMAN) · SCORES', lines) + chart.body + foot.body,
      wide: true,
    };
  });
}

/* ---------- the pareto frontier and text widths (price and size charts) ---------- */
function paretoFront(rows, scope) {
  const sorted = [...rows].sort((a, b) => a.px - b.px || scoreOf(b, scope) - scoreOf(a, scope));
  const front = [];
  let best = -Infinity;
  for (const d of sorted) {
    if (scoreOf(d, scope) > best) { front.push(d); best = scoreOf(d, scope); }
  }
  return front;
}
/* Real glyph widths (in figure units) from the browser, so label boxes match the drawn text. */
const _measure = document.createElement('canvas').getContext('2d');
const textW = (t, size, weight) => {
  _measure.font = `${weight} ${size}px "Ubuntu Sans", "Segoe UI", system-ui, sans-serif`;
  return _measure.measureText(t).width;
};
/* ---------- figures: price to performance and size to performance ----------
   Both charts use the look of the singularityindex.xyz Pareto charts (paretoPlot in its pareto.js, restyled there on 19 Dec 2026):
   a frontier model is a disc in its lab colour with the lab logo in white and its name in a darker shade of that colour,
   every other model is a smaller disc of the same kind, the frontier is one dark gray line, and hover enlarges a point and its name.
   Sizes are SI's CSS pixel sizes times PP_K figure units. On the site the canvas is the chart's own width times PP_K, so every mark
   keeps SI's pixel size at any width; the exports keep the fixed 3400-unit canvas, which reads like a 1360 px wide chart. */
const PP_K = 2.5;
const PP_LINE = '#3d4450';   // the frontier line and its legend swatch (SI)
const PP_TICK = '#566178';   // tick and axis text (SI)
const PP_TILES = new Set(['xiaomi', 'moonshot']);   // logos that are a solid tile (over half opaque at 64 px, the same two SI lists): kept in colour on a white inner disc
const PP_EXPORT = { W: WP, compact: false, full: false, export: true };   // 3400 x 1700 (2:1, the user's ratio, 2026-10-12), taller only for extra note lines
let PP_BOX = null;   // the site chart's measured width and, in full screen, the height it may fill (CSS px); ppFit keeps it current
const ppView = () => state.tab === 'explorer' && (state.mode === 'p2p' || state.mode === 'size');
const barView = () => (state.tab === 'explorer' && state.mode === 'score' && !isPhone()) || state.tab === 'speed';
const fsView = () => ppView() || barView();
function ppLayout() {
  const w = PP_BOX ? PP_BOX.w : Math.max(300, ($('#stage') ? $('#stage').clientWidth : 1240) - 70);
  const compact = w < 560, full = !!state.ppFull;
  return { W: Math.round(w * PP_K), plotPx: compact ? 400 : 450, compact, full, fitPx: full && PP_BOX ? PP_BOX.h : null };
}
function ppSizes(lay) {
  const c = lay.compact, f = lay.full, k = PP_K;
  return {
    iconR: (c ? 11.5 : f ? 16 : 15) * k, img: (c ? 14.5 : f ? 20 : 19) * k,
    dotR: (c ? 6.5 : f ? 9 : 8.5) * k, dotImg: (c ? 8 : f ? 11.5 : 11) * k,
    font: (c ? 11.5 : 13.5) * k, fontH: (c ? 13.5 : 18.5) * k, tick: (c ? 11 : 12) * k,
  };
}
const ppShade = (hex, f) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * f).toString(16).padStart(2, '0')).join('');
// the lab logo inside a disc of radius r centred on 0,0: white, or for a tile logo in its colour on a white inner disc
function ppLogo(d, r, img) {
  const ic = ICONS[d.icon] || ICONS.unknown, f = (v) => v.toFixed(1);
  if (PP_TILES.has(d.icon)) {
    const ir = r * 0.8, s = ir * 1.48;
    return `<circle r="${f(ir)}" fill="#fefefe"/><svg x="${f(-s / 2)}" y="${f(-s / 2)}" width="${f(s)}" height="${f(s)}" viewBox="${ic.vb}" color="${d.tint0 || d.tint}" fill="currentColor">${ic.inner}</svg>`;
  }
  return `<svg x="${f(-img / 2)}" y="${f(-img / 2)}" width="${f(img)}" height="${f(img)}" viewBox="${ic.vb}" color="#ffffff" fill="currentColor">${ic.inner}</svg>`;
}
const ppStep = (span, n) => { const raw = span / n, p = 10 ** Math.floor(Math.log10(raw)); return [1, 2, 2.5, 5, 10].map((m) => m * p).find((s) => s >= raw - 1e-9); };
// does the segment (ax,ay)-(bx,by) cross the box? (Liang-Barsky clipping)
function ppSegHits(ax, ay, bx, by, b) {
  let t0 = 0, t1 = 1;
  const dx = bx - ax, dy = by - ay;
  for (const [p, q] of [[-dx, ax - b.x0], [dx, b.x1 - ax], [-dy, ay - b.y0], [dy, b.y1 - ay]]) {
    if (p === 0) { if (q < 0) return false; continue; }
    const t = q / p;
    if (p < 0) { if (t > t1) return false; if (t > t0) t0 = t; } else { if (t < t0) return false; if (t < t1) t1 = t; }
  }
  return true;
}
const LABEL_STATS = { fallback: 0, last: null };   // labels with no clear slot (checked by the test run); last = the latest chart's counts
/* The chart: axes, frontier, points and labels. o.pts: { d, x (price or size), sc }; o.front: the frontier rows (a Set).
   Only the frontier is named, unless o.labelAll (the size chart, which has few points). */
function ppPlot(o) {
  const k = PP_K, z = ppSizes(o.lay), f1 = (v) => v.toFixed(1);
  const { W, T, B, X0, XR } = o, L = X0 + 48 * k, R = W - XR - 28 * k;
  // x: log price (or size), padded so the outermost discs clear both ends of the axis
  let lo = Math.log10(Math.min(...o.pts.map((p) => p.x))), hi = Math.log10(Math.max(...o.pts.map((p) => p.x)));
  if (hi - lo < 0.3) { lo -= 0.15; hi += 0.15; }
  const pad = z.iconR + 8 * k;
  const X = (v) => L + pad + ((Math.log10(v) - lo) / (hi - lo)) * (R - L - 2 * pad);
  // y: steps of 5 points while the scores span 50 or less, else 10 (the user's rule, 2026-10-12); a narrow span or a phone takes
  // round steps for about five or four intervals; the outer points may sit on the end lines
  const ys = o.pts.map((p) => p.sc), yMin = Math.min(...ys), yMax = Math.max(...ys), span = yMax - yMin || 1;
  const step = o.lay.compact ? ppStep(span, 4) : span < 15 ? ppStep(span, 5) : span <= 45 ? 5 : 10;
  let y0 = Math.floor(yMin / step) * step, y1 = Math.ceil(yMax / step) * step;
  if (y1 === y0) y1 = y0 + step;
  const Y = (v) => B - ((v - y0) / (y1 - y0)) * (B - T);
  const pts = o.pts.map((p) => ({ ...p, cx: X(p.x), cy: Y(p.sc), on: o.front.has(p.d) }));
  const rOf = (p) => (p.on ? z.iconR : z.dotR);

  let s = '';
  for (let i = 0, v = y0; v <= y1 + step / 1e6; i++, v = y0 + i * step) {
    const y = Y(v);
    s += `<path d="M${f1(L)} ${f1(y)}H${f1(R)}" stroke="#dce0e7" stroke-width="${k}"/>`;
    s += `<text x="${f1(L - 8 * k)}" y="${f1(y + 4 * k)}" font-size="${z.tick}" text-anchor="end" fill="${PP_TICK}">${+v.toFixed(2)}</text>`;
  }
  let lastX = -Infinity;
  for (const t of o.xTicks) {
    const x = X(t);
    if (x < L - 1 || x > R + 1 || x - lastX < (o.lay.compact ? 48 : 54) * k) continue;
    s += `<text x="${f1(x)}" y="${f1(B + 27 * k)}" font-size="${z.tick}" text-anchor="middle" fill="${PP_TICK}">${esc(o.xFmt(t))}</text>`;
    lastX = x;
  }
  const ty = T - 20 * k, lw = textW('Frontier', 13 * k, 500);
  s += `<text x="${X0}" y="${f1(ty)}" font-size="${f1(13.5 * k)}" font-weight="700" fill="${C.ink}">${esc(o.yTitle)}</text>`;
  s += `<path d="M${f1(R - lw - 26 * k)} ${f1(ty - 4.5 * k)}h${f1(18 * k)}" stroke="${PP_LINE}" stroke-width="${2 * k}"/><text x="${f1(R)}" y="${f1(ty)}" font-size="${f1(13 * k)}" text-anchor="end" fill="${PP_TICK}">Frontier</text>`;
  s += `<text x="${f1((L + R) / 2)}" y="${f1(B + 50 * k)}" font-size="${f1(13 * k)}" text-anchor="middle" fill="${PP_TICK}">${esc(o.xTitle)}</text>`;

  // one model at several efforts: a dotted line in its lab colour joins them
  const fam = {};
  pts.forEach((p) => { (fam[p.d.model] = fam[p.d.model] || []).push(p); });
  Object.values(fam).forEach((g) => {
    if (g.length < 2) return;
    const seq = [...g].sort((a, b) => a.cx - b.cx);
    s += `<path d="${seq.map((p, i) => (i ? 'L' : 'M') + f1(p.cx) + ' ' + f1(p.cy)).join('')}" fill="none" stroke="${g[0].d.tint}" stroke-opacity=".55" stroke-width="${1.5 * k}" stroke-dasharray="${f1(0.4 * k)} ${f1(5 * k)}" stroke-linecap="round"/>`;
  });
  // the pareto frontier: straight segments between the non-dominated points, in log price
  const fr = pts.filter((p) => p.on).sort((a, b) => a.cx - b.cx);
  if (fr.length > 1) s += `<path d="${fr.map((p, i) => (i ? 'L' : 'M') + f1(p.cx) + ' ' + f1(p.cy)).join('')}" fill="none" stroke="${PP_LINE}" stroke-width="${2 * k}" stroke-linejoin="round"/>`;

  // labels: each takes the free slot it displaces least, preferring above-left of a rising frontier (SI's order), and never
  // covers another label, a disc or a warning mark; the frontier line is avoided too where there is any other room
  const hit = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
  const discs = pts.map((p) => { const r = rOf(p) + 2 * k; return { x0: p.cx - r, x1: p.cx + r, y0: p.cy - r - (isWarn(p.d) ? 13 * k : 0), y1: p.cy + r }; });
  // the axis title and the legend above the plot are kept clear too; the rest of that row is free for names
  discs.push({ x0: X0, x1: X0 + textW(o.yTitle, 13.5 * k, 700) + 4 * k, y0: ty - 12 * k, y1: ty + 4 * k }, { x0: R - lw - 28 * k, x1: R + 2 * k, y0: ty - 12 * k, y1: ty + 4 * k });
  const segs = fr.slice(1).map((p, i) => [fr[i].cx, fr[i].cy, p.cx, p.cy]);
  const placed = [], stats = { labels: 0, crowded: 0, onLine: 0, hidden: 0 };
  pts.filter((p) => p.on || o.labelAll).sort((a, b) => a.cx - b.cx).forEach((p) => {
    const parts = o.label(p.d, p.sc), w = textW(parts.main + parts.extra, z.font, 500) + 2 * k;
    const wh = textW(parts.main + parts.extra, z.fontH, 650) * 1.03 + 6 * k;   // the hovered name: larger, bolder, nudged 6px outward   // (on a phone the name only; the score is in the tap tooltip)
    const b = rOf(p) / k + 5, nearL = p.cx < L + 90 * k, nearR = p.cx > R - 90 * k;
    const cand = [
      ...(nearL ? [[b, -6, 'start'], [b, 12, 'start']] : []),
      ...(nearR ? [[-b, -3, 'end'], [-b, 14, 'end']] : []),
      [-b, -5, 'end'], [b, 11, 'start'], [-b, 11, 'end'], [b, -6, 'start'],
      [-b, -19, 'end'], [b, 25, 'start'], [-b - 6, -33, 'end'], [b + 6, 38, 'start'],
      [-b - 10, -48, 'end'], [b + 10, 52, 'start'], [-b - 14, -64, 'end'], [b + 14, 68, 'start'],
      [0, -b - 5, 'middle'], [0, b + 14, 'middle'], [0, -b - 21, 'middle'], [0, b + 30, 'middle'],   // centred: a long name that fits nowhere else
    ];
    for (let j = 1; j <= 8; j++) { const dy = 68 + 16 * j; cand.push([-b - 14, -dy, 'end'], [b + 14, dy, 'start'], [b + 14, -dy, 'start'], [-b - 14, dy, 'end']); }
    if (o.lay.compact) cand.splice(0, cand.length, ...cand.filter(([, dy]) => Math.abs(dy) <= 68));   // a phone keeps to SI's own slots, near the point; a name with no room shows on tap
    let best = null;
    for (const [dx, dy, anchor] of cand) {
      const ax = p.cx + dx * k, by = p.cy + dy * k;
      const x0 = anchor === 'end' ? ax - w : anchor === 'middle' ? ax - w / 2 : ax;
      const box = { x0: x0 - 2 * k, x1: x0 + w + 2 * k, y0: by - z.font * 0.78 - 2 * k, y1: by + z.font * 0.24 + 2 * k };
      let pen = Math.hypot(dx, dy) * 0.12;
      // outside the plot costs most, and more the further out, so even a name hidden for lack of room stays inside the chart
      const out = Math.max(0, L - 2 * k - box.x0) + Math.max(0, box.x1 - (W - XR - 2 * k)) + Math.max(0, T - 32 * k - box.y0) + Math.max(0, box.y1 - (B + 12 * k));
      const gw = wh, gx0 = anchor === 'end' ? ax - gw : anchor === 'middle' ? ax - gw / 2 : ax;
      const gout = Math.max(0, X0 - gx0) + Math.max(0, gx0 + gw - (W - XR));   // it must still fit inside the chart
      if (out || gout) pen += 1000 + out + gout;
      if (discs.some((q) => hit(q, box)) || placed.some((q) => hit(q, box))) pen += 300;
      if (segs.some(([a1, a2, b1, b2]) => ppSegHits(a1, a2, b1, b2, box))) pen += 60;
      if (!best || pen < best.pen) best = { dx: dx * k, dy: dy * k, anchor, box, pen };
    }
    const crowded = best.pen >= 300, hide = crowded && !o.lay.export;   // on the site a name with no room is hidden; it shows on hover or tap (as on SI)
    stats.labels++; if (crowded) { stats.crowded++; if (!o.lay.compact) LABEL_STATS.fallback++; } else if (best.pen >= 60) stats.onLine++;   // fallback: a wide chart that had to hide or crowd a name
    if (hide) stats.hidden++; else placed.push(best.box);
    p.lab = { ...best, parts, hide };
  });
  LABEL_STATS.last = stats;

  // points: every other model first, the frontier on top; a hovered point comes to the front (ppHover)
  const node = (p) => {
    const d = p.d, r = rOf(p), lab = p.lab, base = d.tint0 || d.tint;
    const hx = !lab ? 0 : lab.anchor === 'end' ? -6 * k : lab.anchor === 'start' ? 6 * k : 0, hy = !lab ? 0 : lab.dy < 0 ? -3 * k : 3 * k;
    let g = `<g class="pp-node ${p.on ? 'pp-on' : 'pp-off'}" data-m="${esc(d.id)}" data-tip="${esc(o.tip(d, p.sc))}" transform="translate(${f1(p.cx)},${f1(p.cy)})" style="--lc:${ppShade(base, 0.6)};--lch:${ppShade(base, 0.45)};--lcd:${lighten(base, 0.4)};--lchd:${lighten(base, 0.6)};--hx:${hx}px;--hy:${hy}px">`;
    if (lab) {
      const dist = Math.hypot(lab.dx, lab.dy);
      if (dist > 22 * k && lab.anchor !== 'middle') {   // a name centred right above or below its point needs no leader
        const ux = lab.dx / dist, uy = (lab.dy - 3 * k) / dist;
        g += `<line class="pp-lead${lab.hide ? ' pp-hide' : ''}" x1="${f1(ux * (r + k))}" y1="${f1(uy * (r + k))}" x2="${f1(lab.dx * 0.86)}" y2="${f1(lab.dy - 3 * k)}" stroke="#8c97a8" stroke-width="${f1(0.9 * k)}" opacity=".55"/>`;
      }
    }
    g += `<g class="pp-ic"><circle class="pp-disc" r="${f1(r)}" fill="${d.tint}" stroke="#ffffff" stroke-width="${f1((p.on ? 1.5 : 1.2) * k)}"/>${ppLogo(d, r, p.on ? z.img : z.dotImg)}</g>`;
    if (isWarn(d)) g += warnSvg(0, -r - 2 * k, 11 * k);
    if (lab) g += `<text class="pp-lab${lab.hide ? ' pp-hide' : ''}" x="${f1(lab.dx)}" y="${f1(lab.dy)}" text-anchor="${lab.anchor}" font-size="${f1(z.font)}" font-weight="500" fill="${ppShade(base, 0.6)}" stroke="#ffffff" stroke-width="${f1(3.2 * k)}" stroke-linejoin="round" paint-order="stroke">${esc(lab.parts.main)}<tspan fill-opacity=".72">${esc(lab.parts.extra)}</tspan></text>`;
    return g + '</g>';
  };
  const order = [...pts].sort((a, b) => (a.on - b.on) || (!!a.lab - !!b.lab));
  s += `<g class="pp-pts">${order.map(node).join('')}</g>`;
  return s;
}
/* The whole figure: the title block (shown as the chart header on the site, drawn in the exports), the chart, then the notes. */
function ppFigure(o) {
  const lay = o.lay, k = PP_K, W = lay.W, exp = !!lay.export, X0 = exp ? 64 : 0, XR = exp ? 64 : 0;
  const y0 = 188 + 36 * o.lines.length - 6;   // where the site crops the title block off (frame() sets FRAME_INFO.y to this)
  const T = y0 + (exp ? 100 : 46 * k);
  const z = ppSizes(lay);
  const noteLines = o.notes.flatMap((t) => wrapText(t, z.tick, 500, (W - X0 - XR) * 0.95));   // SVG text runs about 2% wider than the canvas measure
  const under = (noteLines.length ? 76 : 60) * k + noteLines.length * 17 * k;   // the price ticks, the axis title and the notes under the plot
  const B = exp ? 1700 - 40 - 93 * k : lay.fitPx ? Math.max(T + 360 * k, y0 + lay.fitPx * k - under - 4 * k) : T + lay.plotPx * k;
  const H = Math.round(exp ? Math.max(1700, B + under + 40) : B + under + 4 * k);
  let s = `<g class="ppc" style="--fh:${z.fontH}px">` + ppPlot({ ...o, W, T, B, X0, XR });
  noteLines.forEach((t, i) => { s += `<text x="${X0}" y="${(B + 80 * k + i * 17 * k).toFixed(1)}" font-size="${z.tick}" font-weight="500" fill="${C.soft}">${esc(t)}</text>`; });
  s += '</g>';
  return { W, H, body: frame(W, H, o.title, o.lines) + s, wide: true, pp: true };
}
const ppLabel = (d, extra, lay) => ({ main: d.effort ? `${d.model} · ${d.effort}` : d.model, extra: lay.compact ? '' : `\u2002${extra}` });
/* figure: price to performance (log price vs score) */
function ppFig(scope, hidden, lay = PP_EXPORT) {
  const title = `${figTitle(scope)} · PRICE TO PERFORMANCE`;
  const lines = [
    'Price per task against score, log scale. Up and to the left is cheaper and higher.',
    'Line and large discs: the pareto frontier, named; no model beats it on both price and score. Small discs: every other model, named on hover. Dotted: one model at several efforts.',
  ];
  if (scope === 're') lines.push(reContextLine());
  const rows = DATA.filter((d) => !hidden.has(d.id) && scoreOf(d, scope) != null && d.price != null);
  const unpriced = DATA.filter((d) => !hidden.has(d.id) && scoreOf(d, scope) != null && d.price == null);
  if (!rows.length) return { W: lay.W, H: 600, body: frame(lay.W, 600, title, lines) + emptyNote(lay.W, 360, 'No model is shown for this view.') };
  const notes = [];
  if (unpriced.length) notes.push(`Not shown, no price given: ${namesOf(unpriced)}.`);
  const noted = scope === 're' ? rows.filter((d) => d.reNote) : [];
  if (noted.length) notes.push(reFootnote(noted));
  if (lay.compact) notes.push('Free models are drawn at $0.02.');   // a phone has no room for it in the axis title
  return ppFigure({
    title, lines, lay, notes, front: new Set(paretoFront(rows, scope)),
    pts: rows.map((d) => ({ d, x: d.px, sc: scoreOf(d, scope) })),
    xTicks: [0.001, 0.002, 0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100], xFmt: (t) => `$${t}`,
    xTitle: lay.compact ? 'Price per task · log scale' : 'Price per task · log scale · free models are drawn at $0.02', yTitle: 'Score (out of 100)',
    label: (d, sc) => ppLabel(d, fmtScope(scope, sc), lay),
    tip: (d, sc) => `${d.model} · ${d.effort} · ${priceText(d)} · score ${fmtScope(scope, sc)}`,
  });
}

// splits a footnote into lines no wider than maxW, measured in the figure's own units
function wrapText(t, size, weight, maxW) {
  const out = [];
  let cur = '';
  for (const word of t.split(' ')) {
    const next = cur ? `${cur} ${word}` : word;
    if (cur && textW(next, size, weight) > maxW) { out.push(cur); cur = word; } else cur = next;
  }
  if (cur) out.push(cur);
  return out;
}

/* figure: size to performance (log model size vs score; open-weight models with a size only). Few points, so every one is named. */
function sizeFig(scope, hidden, lay = PP_EXPORT) {
  const title = `${figTitle(scope)} · SIZE TO PERFORMANCE`;
  const lines = [
    'Model size against score, log scale. Up and to the left is smaller and higher.',
    'Open-weight models with a recorded size only. Line and large discs: the pareto frontier, no model on it is both smaller and higher.',
  ];
  if (scope === 're') lines.push(reContextLine());
  const shown = DATA.filter((d) => !hidden.has(d.id) && d.openWeights && d.size != null && scoreOf(d, scope) != null);
  if (!shown.length) return { W: lay.W, H: 600, body: frame(lay.W, 600, title, lines) + emptyNote(lay.W, 360, 'No open-weight model with a size is shown for this view.') };
  const rows = shown.map((d) => ({ ...d, px: d.size }));     // paretoFront reads px as the cost; here the cost is the size
  // footnotes: the sizes with their quantization and what is still missing
  const notes = [`Sizes: ${rows.map((d) => `${d.model} ${d.size} GB${d.sizeBasis ? ` (${d.sizeBasis})` : ''}`).join('; ')}.`];
  const unsized = [...new Set(DATA.filter((d) => !hidden.has(d.id) && d.openWeights && d.size == null).map((d) => d.model))];
  if (unsized.length) notes.push(`Not shown, open weights but no size yet: ${unsized.join(', ')}.`);
  return ppFigure({
    title, lines, lay, notes, front: new Set(paretoFront(rows, scope)), labelAll: true,
    pts: rows.map((d) => ({ d, x: d.size, sc: scoreOf(d, scope) })),
    xTicks: [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000], xFmt: (t) => `${t} GB`,
    xTitle: 'Model size (GB) · log scale', yTitle: 'Score (out of 100)',
    label: (d, sc) => ppLabel(d, `${fmtScope(scope, sc)} · ${d.size} GB`, lay),
    tip: (d, sc) => `${d.model} · ${d.effort} · ${d.size} GB · score ${fmtScope(scope, sc)}`,
  });
}

/* ---------- figure: profiles (radar) ---------- */
function radarFig(ids, hidden) {
  const H = 1000, cx = 520, cy = 590, R = 280;
  const ALL_AX = [['create', 'coding · create'], ['bugfix', 'coding · debugging'], ['gamefeel', 'gamefeel'],
    ['ideas', 'creativity · ideas'], ['visuals', 'creativity · visuals'], ['audio', 'creativity · audio'],
    ['re', 'gamefeel · RE']];
  const ks = new Set(activeScoreKeys());
  const AX = ALL_AX.filter(([k]) => ks.has(k));
  const ang = (i) => -Math.PI / 2 + (i * 2 * Math.PI) / AX.length;
  const pt = (i, r) => [cx + Math.cos(ang(i)) * r, cy + Math.sin(ang(i)) * r];
  const sel = DATA.filter((d) => ids.includes(d.id) && !hidden.has(d.id));
  const lines = [
    `${AX.length === 6 ? 'Six' : 'Seven'} scores as one shape per model. Rings are 20 points apart, out to 100.`,
    'Pick models with the chips above. The list on the right shows each model’s strongest score.',
  ];
  let s = '';
  const ringPath = (r) => AX.map((_, i) => { const [x, y] = pt(i, r); return `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`; }).join('') + 'Z';
  for (let ring = 1; ring <= 5; ring++) {
    s += `<path d="${ringPath((R * ring) / 5)}" fill="none" stroke="${C.ink}" stroke-opacity=".1" stroke-width="2"/>`;
    const [tx, ty] = pt(0, (R * ring) / 5);
    s += `<text x="${(tx + 10).toFixed(1)}" y="${(ty - 6).toFixed(1)}" font-size="17" font-weight="700" fill="${C.faint}">${ring * 20}</text>`;
  }
  AX.forEach(([, label], i) => {
    const [x, y] = pt(i, R), [lx, ly] = pt(i, R + 64), c = Math.cos(ang(i));
    s += `<line x1="${cx}" y1="${cy}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" stroke="${C.ink}" stroke-opacity=".12" stroke-width="2"/>`;
    const anchor = Math.abs(c) < 0.2 ? 'middle' : c > 0 ? 'start' : 'end';
    s += `<text x="${lx.toFixed(1)}" y="${(ly + 7).toFixed(1)}" font-size="22" font-weight="700" text-anchor="${anchor}" fill="${C.soft}">${esc(label)}</text>`;
  });
  sel.forEach((d) => {
    const poly = AX.map(([k], i) => { const [x, y] = pt(i, (R * (d[k] ?? 0)) / 100); return `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`; }).join('') + 'Z';
    s += `<g data-m="${esc(d.id)}"><path d="${poly}" fill="${d.tint}" fill-opacity=".1" stroke="${d.tint}" stroke-width="4" stroke-linejoin="round"/>`;
    AX.forEach(([k, label], i) => {
      if (d[k] == null) return;
      const [x, y] = pt(i, (R * d[k]) / 100);
      s += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="8" fill="${d.tint}" data-tip="${esc(`${d.model} · ${d.effort} · ${label}: ${d[k]}`)}"/>`;
    });
    s += `</g>`;
  });
  const px = 1010;
  s += `<text x="${px}" y="${TOP + 10}" font-size="22" font-weight="800" letter-spacing="3" fill="${C.faint}">SELECTED · ${sel.length}</text>`;
  if (!sel.length) s += `<text x="${px}" y="${TOP + 60}" font-size="24" font-weight="600" fill="${C.soft}">Pick models with the chips above.</text>`;
  sel.slice(0, 10).forEach((d, i) => {
    const y = TOP + 50 + i * 60;
    const best = AX.filter(([k]) => d[k] != null).sort((a, b) => d[b[0]] - d[a[0]])[0];
    s += `<g data-m="${esc(d.id)}">`;
    s += iconSvg(d, px, y - 14, 44);
    s += `<text x="${px + 62}" y="${y + 6}" font-size="26" font-weight="800" fill="${C.ink}">${esc(d.model)}<tspan font-size="19" font-weight="700" fill="${C.soft}">  ${esc(d.effort)}</tspan></text>`;
    s += `<text x="${px + 62}" y="${y + 30}" font-size="18" font-weight="600" fill="${C.soft}">strongest: ${esc(best ? best[1] : '—')}</text>`;
    s += `<text x="1536" y="${y + 18}" font-size="40" font-weight="800" text-anchor="end" fill="${C.ink}">${d.complete ? d.avg.toFixed(2) : 'partial'}</text>`;
    s += `</g>`;
  });
  if (sel.length > 10) s += `<text x="${px}" y="${TOP + 50 + 10 * 60}" font-size="20" font-weight="600" fill="${C.faint}">+ ${sel.length - 10} more not listed</text>`;
  return { W, H, body: frame(W, H, 'PROFILES · SCORE SHAPES', lines) + s };
}

/* ---------- figure: speed ---------- */
function speedFig(metric, hidden) {
  const tps = metric === 'tps';
  const value = (d) => (tps ? d.tps : d.timeMin);
  const rows = DATA.filter((d) => !hidden.has(d.id) && value(d) != null)
    .sort((a, b) => (tps ? b.tps - a.tps : a.timeMin - b.timeMin));
  const vals = rows.map((d) => value(d));
  const unmeasured = DATA.filter((d) => !hidden.has(d.id) && value(d) == null);
  const chart = columnChart(rows.map((d, i) => ({ d, v: vals[i], value: String(vals[i]), tip: `${vals[i]} ${tps ? 'tok/s' : 'min per task'} · ${priceText(d)}` })),
    { top: TOP, ...fitAxis(Math.max(1, ...vals)), unit: tps ? 'tok/s' : 'min/task', empty: 'No model is shown. Tick one on the left.' });
  const title = tps ? 'THROUGHPUT · TOKENS PER SECOND' : 'TIME SPENT · MINUTES PER TASK';
  const lines = tps
    ? ['Output speed of each model. Taller column = faster.', 'Context compression (how often a model summarises to fit its window) is in the ledger.']
    : ['Minutes each model spent per task. Shorter column = quicker.', 'Context compression (how often a model summarises to fit its window) is in the ledger.'];
  let body = frame(WC, chart.H, title, lines) + chart.body;
  if (unmeasured.length) body += `<text x="64" y="${chart.H - 40}" font-size="20" font-weight="600" fill="${C.soft}">Not shown, no ${tps ? 'tokens per second' : 'minutes per task'} given: ${namesOf(unmeasured)}.</text>`;
  return { W: WC, H: chart.H, body, wide: true };
}

/* ---------- figure: ledger (every column, sortable) ---------- */
const LEDGER = [
  ['model', 'MODEL', 450, 'start'], ['effort', 'EFFORT', 130, 'start'], ['price', '$/TASK', 110, 'end'],
  ['basis', 'BASIS', 150, 'start'], ['context', 'CONTEXT', 120, 'end'], ['timeMin', 'MIN/TASK', 130, 'end'],
  ['compress', 'COMPRESS', 130, 'end'], ['tps', 'TOK/S', 110, 'end'],
  ...SCORE_KEYS.map((k) => (k === 'bugfix' ? [k, 'DEBUGGING', 140, 'end'] : [k, k.toUpperCase(), 120, 'end'])),
  ['avg', 'AVG', 120, 'end'], ['value', 'PTS/$', 120, 'end'],
];
function sortRows(rows, sort) {
  return [...rows].sort((a, b) => {
    const va = a[sort.key], vb = b[sort.key];
    if (va == null || vb == null) return va == null && vb == null ? 0 : va == null ? 1 : -1;
    if (typeof va === 'string') return va.localeCompare(vb) * sort.dir;
    return (va - vb) * sort.dir;
  });
}
function cellText(d, k) {
  switch (k) {
    case 'effort': return d.effort || '—';
    case 'price': return d.price == null ? '—' : d.free ? 'free' : `$${d.price.toFixed(2)}`;
    case 'basis': return BASIS_WORD[d.basis] || d.basis || '—';
    case 'context': return d.context || '—';
    case 'timeMin': return d.timeMin == null ? '—' : String(d.timeMin);
    case 'compress': return d.compress == null ? '—' : String(d.compress);
    case 'tps': return d.tps == null ? '—' : String(d.tps);
    case 're': return d.re == null ? '—' : d.re.toFixed(2);
    case 'avg': return d.avg == null ? '—' : d.avg.toFixed(2);
    case 'value': return d.value == null ? '—' : d.value.toFixed(2);
    default: return d[k] == null ? '—' : String(d[k]);
  }
}
function ledgerFig(sort, hidden) { return withLegacy(true, () => ledgerFigInner(sort, hidden)); }
function ledgerFigInner(sort, hidden) {
  const rows = sortRows(DATA.filter((d) => !hidden.has(d.id) && !xhOnly(d)), sort);
  const total = LEDGER.reduce((a, c) => a + c[2], 0), left = (WL - total) / 2;
  const subset = rows.filter((d) => d.reNote);
  const lines = ['Click a column heading to sort. PTS/$ = average score per dollar of task price. A dash means no value for that column.',
    'RE = Gamefeel Reverse-Evaluation. A partial record (not all seven scores) has no average and is not in overall.'];
  if (subset.length) lines.push(reFootnote(subset));
  if (legacyFootnote(rows)) lines.push(legacyFootnote(rows));
  const top = topFor(lines) + 40, rowH = 74;
  const H = top + Math.max(rows.length, 1) * rowH + 150;
  let s = '', x = left;
  LEDGER.forEach(([k, label, w, anchor]) => {
    const on = sort.key === k, arrow = on ? (sort.dir < 0 ? ' ▾' : ' ▴') : '';
    const tx = anchor === 'end' ? x + w - 14 : x + 14;
    s += `<rect data-sortkey="${k}" x="${x}" y="${top - 40}" width="${w}" height="44" rx="10" fill="transparent"/>`;
    s += `<text x="${tx}" y="${top - 10}" font-size="18" font-weight="800" letter-spacing="1" text-anchor="${anchor}" fill="${on ? C.azure : C.faint}" pointer-events="none">${label}${arrow}</text>`;
    x += w;
  });
  rows.forEach((d, i) => {
    const y = top + i * rowH, ty = y + rowH / 2 + 8;
    s += `<g data-m="${esc(d.id)}" data-tip="${esc(`${modelEffort(d)} · ${priceText(d)}`)}">`;
    if (i % 2 === 0) s += `<rect x="${left - 16}" y="${y}" width="${total + 32}" height="${rowH - 4}" rx="12" fill="${C.zebra}"/>`;
    x = left;
    LEDGER.forEach(([k, , w, anchor]) => {
      if (k === 'model') {
        s += iconSvg(d, x + 10, y + (rowH - 4) / 2 - 16, 32);   // centred on the row, level with the name (it sat 9px high)
        s += `<text x="${x + 52}" y="${ty}" font-size="25" font-weight="800" fill="${C.ink}">${esc(shortName(d))}</text>`;
      } else {
        const tx = anchor === 'end' ? x + w - 14 : x + 14, avg = k === 'avg';
        s += `<text x="${tx}" y="${ty}" font-size="24" font-weight="${avg ? 800 : 600}" text-anchor="${anchor}" fill="${avg ? C.ink : C.soft}">${esc(cellText(d, k))}</text>`;
      }
      x += w;
    });
    s += `</g>`;
  });
  if (!rows.length) s += emptyNote(WL, top + 80, 'No model is shown. Tick one on the left.');
  return { W: WL, H, body: frame(WL, H, 'EVERYTHING, ON ONE LEDGER', lines) + s };
}

/* ============================================================
   EXTRA SECTIONS (reached from the ☰ menu) and the phone ranking list.
   These are HTML, not export figures: they reflow to the screen and their tables sort in place.
   ============================================================ */
/* ---------- custom benchmark: the visitor sets a weight for each score and gets their own ranking (user, 2026-12-05) ----------
   Custom score = sum(weight x score) / sum(weight), over the scores with a weight above zero. A model needs every weighted
   score unless "Fill gaps" is on; then it is averaged over the weighted scores it has, and shows how much weight that covers.
   The rank change compares with the official overall ranking of the same visible models. The weights live in the link. */
const CB_LABEL = { create: 'Create', bugfix: 'Debugging', gamefeel: 'Gamefeel', ideas: 'Ideas', visuals: 'Visuals', audio: 'Audio', re: 'Gamefeel RE' };
const CB_GROUP = { create: 'Coding', bugfix: 'Coding', gamefeel: 'Gamefeel', ideas: 'Creativity', visuals: 'Creativity', audio: 'Creativity', re: 'Gamefeel' };
const CB_MAX = 5;
const CB_STEP = 0.5;
const CB_PRICES = [['', 'Any price'], ['0.1', 'Up to $0.10'], ['0.25', 'Up to $0.25'], ['0.5', 'Up to $0.50'], ['1', 'Up to $1'], ['2', 'Up to $2']];
const cbOfficial = () => Object.fromEntries(activeScoreKeys().map((k) => [k, k === 're' ? activeReWeight() : 1]));
const CB_PRESETS = [
  ['official', 'Official', () => cbOfficial()],
  ['equal', 'Equal', () => Object.fromEntries(activeScoreKeys().map((k) => [k, 1]))],
  ['coding', 'Coding', () => Object.fromEntries(activeScoreKeys().map((k) => [k, ['create', 'bugfix'].includes(k) ? 1 : 0]))],
  ['creativity', 'Creativity', () => Object.fromEntries(activeScoreKeys().map((k) => [k, ['ideas', 'visuals', 'audio'].includes(k) ? 1 : 0]))],
  ['gamefeel', 'Gamefeel', () => Object.fromEntries(activeScoreKeys().map((k) => [k, ['gamefeel', 're'].includes(k) ? 1 : 0]))],
];
const cbWeights = () => { const o = cbOfficial(); if (state.cw) for (const k of Object.keys(o)) if (Number.isFinite(state.cw[k])) o[k] = state.cw[k]; return o; };
const cbSame = (a, b) => Object.keys(a).every((k) => Math.abs(a[k] - (b[k] ?? 0)) < 1e-9);
const cbWeightText = (w) => (Number.isInteger(w) ? `${w}` : w.toFixed(1));
function cbRows(hidden) {
  const w = cbWeights(), ks = Object.keys(w).filter((k) => w[k] > 0), wsum = ks.reduce((a, k) => a + w[k], 0);
  const max = state.cmax ? Number(state.cmax) : null;
  const pool = DATA.filter((d) => !hidden.has(d.id) && (max == null || (d.price != null && d.price <= max)));
  const out = [];
  if (!ks.length) return { rows: out, ks, wsum, pool };
  for (const d of pool) {
    const have = ks.filter((k) => d[k] != null);
    if (!have.length) continue;
    if (have.length < ks.length && !state.cgap) continue;
    const hw = have.reduce((a, k) => a + w[k], 0);
    if (state.cgap && hw / wsum < 0.5) continue;   // fewer than half the weight measured: too little to rank
    out.push({ d, score: have.reduce((a, k) => a + w[k] * d[k], 0) / hw, cover: hw / wsum });
  }
  out.sort((a, b) => b.score - a.score || a.d.model.localeCompare(b.d.model));
  const official = pool.filter((d) => d.avg != null).sort((a, b) => b.avg - a.avg).map((d) => d.id);
  out.forEach((r, i) => { r.rank = i + 1; const o = official.indexOf(r.d.id); r.was = o < 0 ? null : o + 1; });
  // the official order counts only models that are also ranked here, so a move means passing or falling behind a model in this list
  const here = new Set(out.map((r) => r.d.id)), offHere = official.filter((id) => here.has(id));
  const cmpRank = out.filter((r) => r.was != null);
  cmpRank.forEach((r, i) => { r.move = offHere.indexOf(r.d.id) - i; });
  return { rows: out, ks, wsum, pool };
}
function cbResultsHTML(hidden) {
  const { rows, ks, wsum } = cbRows(hidden);
  if (!ks.length) return '<p class="cb-empty">Give at least one score a weight above zero.</p>';
  if (!rows.length) return '<p class="cb-empty">No visible model has these scores at this price. Turn on Fill gaps, raise the price limit or tick more models.</p>';
  const top = rows[0].score;
  const lead = ks.map((k) => `${CB_LABEL[k]} ${Math.round((cbWeights()[k] / wsum) * 100)}%`).join(' · ');
  const body = rows.map((r) => {
    const d = r.d, mv = r.move;
    const move = mv == null ? '<span class="cb-mv na" title="No official overall score">new</span>'
      : mv > 0 ? `<span class="cb-mv up" title="${mv} above its official place">▲${mv}</span>`
      : mv < 0 ? `<span class="cb-mv dn" title="${-mv} below its official place">▼${-mv}</span>` : '<span class="cb-mv eq" title="Same place as in the official ranking">=</span>';
    const part = r.cover < 0.999 ? `<span class="cb-part" title="Averaged over the scores it has: ${Math.round(r.cover * 100)}% of the weight">${Math.round(r.cover * 100)}%</span>` : '';
    const price = d.price == null ? '—' : d.price === 0 ? 'free' : `$${d.price.toFixed(2)}`;
    return `<li data-m="${esc(d.id)}"><span class="cb-rk">${r.rank}</span><span class="cb-nm">${nameCell(d)}</span>` +
      `<span class="cb-bar"><i style="width:${Math.max(1, (r.score / top) * 100).toFixed(1)}%;background:${d.tint}"></i></span>` +
      `<b class="cb-sc">${r.score.toFixed(1)}</b>${part}${move}<span class="cb-pr">${price}</span></li>`;
  }).join('');
  return `<p class="cb-mix">${esc(lead)}</p><ol class="cb-list">${body}</ol>` +
    `<p class="cb-foot">${rows.length} ranked. The arrows compare with the official overall ranking of the same models. Price is per task.${state.cgap ? ' A percentage marks a model scored on part of the weight.' : ''}${cbLegacy() && legacyFootnote(rows.map((r) => r.d)) ? ' ' + esc(legacyFootnote(rows.map((r) => r.d))) : ''}</p>`;
}
const cbLegacy = () => (cbWeights().re > 0 ? true : null);   // the † for an older RE score only matters while RE counts
function customHTML(hidden) { return withLegacy(cbLegacy(), () => customInner(hidden)); }
function customInner(hidden) {
  const w = cbWeights(), wsum = Object.values(w).reduce((a, b) => a + b, 0);
  const preset = CB_PRESETS.find(([, , f]) => cbSame(w, f()));
  const sliders = Object.keys(w).map((k) => `<label class="cb-w${w[k] > 0 ? '' : ' off'}"><span class="cb-wl"><b>${CB_LABEL[k] || k}</b><small>${CB_GROUP[k] || ''}</small></span>` +
    `<input type="range" min="0" max="${CB_MAX}" step="${CB_STEP}" value="${w[k]}" data-cw="${k}" aria-label="${esc(CB_LABEL[k] || k)} weight">` +
    `<span class="cb-wv"><b data-cwv="${k}">×${cbWeightText(w[k])}</b><small data-cws="${k}">${wsum ? Math.round((w[k] / wsum) * 100) : 0}%</small></span></label>`).join('');
  const presets = CB_PRESETS.map(([id, l]) => `<button type="button" data-cpreset="${id}" class="${preset && preset[0] === id ? 'on' : ''}" aria-pressed="${!!preset && preset[0] === id}">${l}</button>`).join('');
  const opts = `<div class="cb-opts"><div class="modes cb-presets" role="group" aria-label="Start from">${presets}</div>` +
    // the price limit is the site's own dropdown (extras.js ddHTML), not the browser's select
    `<div class="cb-sel"><span>Price</span>${(() => { const cur = CB_PRICES.find(([v]) => String(state.cmax || '') === v) || CB_PRICES[0];
      return ddHTML({ act: 'cmax', label: 'Highest price per task', text: cur[1], items: CB_PRICES.map(([v, l]) => ({ value: v, label: l, on: v === cur[0] })) }); })()}</div>` +
    `<button type="button" class="oswitch cb-gap" role="switch" aria-checked="${!!state.cgap}" data-cgap="${state.cgap ? '0' : '1'}" title="Also rank models that miss some of the weighted scores"><span>Fill gaps</span><span class="knob" aria-hidden="true"></span></button></div>`;
  return `<section class="card cb"><div class="kick">THE GAMEFEEL BENCHMARK${standardTag()}</div><h2>Custom benchmark</h2>` +
    '<p class="sub">Set how much each score counts and the models are ranked by your mix. The official overall score counts every score once and Gamefeel RE 1.5 times. The link keeps your weights, so you can share it.</p>' +
    `<div class="cb-grid"><div class="cb-panel">${opts}<div class="cb-ws">${sliders}</div></div><div class="cb-res" id="cbRes">${cbResultsHTML(hidden)}</div></div></section>`;
}
function syncCbSliders() { const w = cbWeights(); document.querySelectorAll('[data-cw]').forEach((r) => { r.value = w[r.dataset.cw]; }); }
function cbRefresh() {   // after a slider move: only the numbers and the list change, so the slider keeps the pointer
  const w = cbWeights(), wsum = Object.values(w).reduce((a, b) => a + b, 0);
  for (const k of Object.keys(w)) {
    const v = $(`[data-cwv="${k}"]`), s = $(`[data-cws="${k}"]`);
    if (v) v.textContent = `×${cbWeightText(w[k])}`;
    if (s) s.textContent = `${wsum ? Math.round((w[k] / wsum) * 100) : 0}%`;
    const lab = $(`[data-cw="${k}"]`); if (lab) lab.closest('.cb-w').classList.toggle('off', !(w[k] > 0));
  }
  const preset = CB_PRESETS.find(([, , f]) => cbSame(w, f()));
  document.querySelectorAll('[data-cpreset]').forEach((b) => { const on = !!preset && preset[0] === b.dataset.cpreset; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
  const res = $('#cbRes'); if (res) res.innerHTML = withLegacy(cbLegacy(), () => cbResultsHTML(viewHidden()));
  applySpot();
  writeHash();
}
const EXTRA = [
  ['glance', 'Every score at a glance', 'All seven scores in one sortable heatmap'],
  ['rehelp', 'Blind vs assisted RE', 'How much the 39 rated examples help each model'],
  ['released', 'Released vs unreleased games', 'How much weaker each model is on the unreleased games'],
  ['effort', 'Is more effort worth it?', 'Each model across its reasoning-effort levels'],
  ['general', 'Gamefeel vs general capability', 'Outliers against the Artificial Analysis index'],
  ['progress', 'Progress over time', 'GCI, the best score so far, by date'],
  ['agentic', 'Creativity vs Agentic Coding', 'Gamefeel creativity against agentic coding benchmarks'],
  ['balance', 'Game Balance Judgment vs Agentic Coding', 'Gamefeel RE against Terminal-Bench 4.1'],
  ['extrahard', 'How Blind Extra Hard is scored', 'The formula, the worst-of-2 rule and why it is unfairly hard'],
  ['aeci', 'Blind Hard on the AECI scale', 'Its estimated difficulty against Anthropic’s benchmark chart'],
];
const EXTRA_KEYS = EXTRA.map((e) => e[0]);
const isPhone = () => matchMedia('(max-width: 700px)').matches;
const GLANCE_COLS = [['create', 'Create'], ['bugfix', 'Debugging'], ['gamefeel', 'Gamefeel'], ['ideas', 'Ideas'],
  ['visuals', 'Visuals'], ['audio', 'Audio'], ['re', 'RE'], ['avg', 'Overall']];
const nameCell = (d) => `${iconHTML(d)}<span class="nm"><b>${esc(shortName(d))}</b>${d.effort ? `<small>${esc(d.effort)}</small>` : ''}${isNew(d) ? `<span class="newb" style="background:${d.tint}">NEW</span>` : ''}${isWarn(d) ? warnHTML : ''}</span>`;
const card = (title, sub, inner, foot = '') => `<section class="card"><div class="kick">THE GAMEFEEL BENCHMARK${standardTag()}</div><h2>${esc(title)}</h2>` +
  `${sub ? `<p class="sub">${sub}</p>` : ''}${inner}${foot ? `<p class="foot">${foot}</p>` : ''}</section>`;
const sortBy = (rows, key, dir, val = (d, k) => d[k]) => [...rows].sort((a, b) => {
  const va = val(a, key), vb = val(b, key);
  if (va == null || vb == null) return va == null && vb == null ? 0 : va == null ? 1 : -1;
  return typeof va === 'string' ? va.localeCompare(vb) * dir : (va - vb) * dir;
});
const sortHead = (attr, key, label, sort, cls = '') => `<th class="${cls}"><button type="button" data-${attr}="${key}" class="${sort.key === key ? 'on' : ''}">${esc(label)}${sort.key === key ? (sort.dir < 0 ? ' ▾' : ' ▴') : ''}</button></th>`;

/* ---------- phone: one ranked list per scope instead of a shrunken column chart ---------- */
function rankListHTML(scope, hidden) { return withLegacy(scopeLegacyKey(scope), () => rankListInner(scope, hidden)); }
function rankListInner(scope, hidden) {
  let rows = DATA.filter((d) => !hidden.has(d.id) && scoreOf(d, scope) != null).sort((a, b) => scoreOf(b, scope) - scoreOf(a, scope));
  rows = bestPerModel(rows);
  const total = rows.length;
  rows = rows.slice(0, TOP_N);
  const isBH = scope === 're' && RE_VIEW === 'blind-hard';
  const isXH = scope === 're' && RE_VIEW === 'blind-extra-hard';
  const isBHH = scope === 're' && RE_VIEW === 'blind-hard-human';
  const refs = isBHH ? [
    { v: HUMAN_EXPERT_BLIND_HARD.v, name: 'Human expert', note: '100+ hrs experience', color: HUMAN_EXPERT_BLIND_HARD.color },
    { v: HUMAN_AVG_BLIND_HARD.v, name: 'Avg 120 IQ human gamer', note: 'no experience', color: HUMAN_AVG_BLIND_HARD.color },
  ] : isXH ? [
    { v: HUMAN_PAIR_EXTRA_HARD.v, name: '2x 120 IQ human gamers', note: 'two people, one score', color: HUMAN_PAIR_EXTRA_HARD.color },
  ] : isBH ? [
    { v: HUMAN_AVG_BLIND_HARD.v, name: 'Avg 120 IQ human gamer', note: 'no experience', color: HUMAN_AVG_BLIND_HARD.color },
  ] : [];
  const maxAI = rows.length ? scoreOf(rows[0], scope) : 1;
  const max = isBHH ? Math.max(HUMAN_EXPERT_BLIND_HARD.v, maxAI) : isXH ? Math.max(HUMAN_PAIR_EXTRA_HARD.v, maxAI) : maxAI;
  const title = scope === 'overall' ? 'Overall' : isXH ? RE_LABEL[RE_VIEW] : scope === 're' ? `Gamefeel RE · ${RE_LABEL[RE_VIEW].toLowerCase()}` : SCOPE_LABEL[scope];
  const merged = [
    ...rows.map((d, i) => ({ kind: 'ai', d, i, v: scoreOf(d, scope) })),
    ...refs.map((r) => ({ kind: 'ref', r, v: r.v })),
  ].sort((a, b) => b.v - a.v || (a.kind === 'ref' ? -1 : 1));
  const list = merged.map((it) => {
    if (it.kind === 'ref') {
      const r = it.r;
      return `<li class="href-row" style="--ref-c:${r.color}"><span class="rk">Ref</span><div class="rl"><div class="rn"><span class="nm"><b>${esc(r.name)}</b><small>${esc(r.note)}</small></span></div>` +
        `<div class="rb"><i style="width:${Math.max(1.5, (r.v / max) * 72).toFixed(1)}%;background:${r.color}"></i><b style="color:${r.color}">~${r.v}%</b><em>human baseline</em></div></div></li>`;
    }
    const d = it.d, v = it.v;
    return `<li data-m="${esc(d.id)}"><span class="rk">${it.i + 1}</span><div class="rl"><div class="rn">${nameCell(d)}</div>` +
      `<div class="rb"><i style="width:${Math.max(1, (v / max) * 72).toFixed(1)}%;background:${d.unreleased ? `repeating-linear-gradient(-45deg,rgba(255,255,255,.55) 0 4px,transparent 4px 10px),` : ''}${d.tint}"></i><b>${(isXH ? fmtXh(d) : fmtScope(scope, v))}</b><em>${priceLabel(d)}</em></div></div></li>`;
  }).join('');
  const sub = scope === 'overall' ? 'Weighted average of the seven scores (RE combined counts 1.5x). Models with a partial record are not ranked.'
    : isBHH ? 'Blind hard (hand-rated cards, 1x) scaled to 60% against human baselines (~2% avg 120 IQ gamer with no experience, ~60% human expert with 100+ hrs).'
    : isXH ? 'Experimental, unfairly hard on purpose: worst of 2 runs per card. Score = (separation × eAUC) ÷ max(1, 2 × MAE) × L2.5. Not part of RE combined or Overall.'
    : isBH ? 'Blind hard (hand-rated cards, 1x). Includes ~2% average 120 IQ human gamer baseline; see Blind hard · vs Human for the ~60% expert scale.'
    : scope === 're' ? 'Feedback on game proposals, especially balancing.' : 'Score out of 100.';
  const subFull = `${sub} ${topNote(rows.length, total)}${isXH && rows.some((d) => d.xhEst) ? ` ${XH_NOTE}` : ''}`;
  const subset = rows.filter((d) => d.reNote);
  const foot = [subset.length ? reFootnote(subset) : null, LEGACY_MARK ? legacyFootnote(rows) : null, rows.some((d) => d.unreleased) ? 'Striped bars: unreleased models.' : null].filter(Boolean).join(' ');
  return card(title, subFull, rows.length ? `<ol class="rank">${list}</ol>` : '<p class="sub">No model is shown.</p>', esc(foot));
}

/* ---------- every score at a glance: sortable heatmap ---------- */
function glanceHTML(sort, hidden) { return withLegacy(true, () => glanceInner(sort, hidden)); }
function glanceInner(sort, hidden) {
  const all = DATA.filter((d) => !hidden.has(d.id) && SCORE_KEYS.filter((k) => d[k] != null).length >= 2);
  const rows = sortBy(all, sort.key, sort.dir, (d, k) => (k === 'model' ? d.model : d[k]));
  const range = Object.fromEntries(GLANCE_COLS.map(([k]) => { const v = DATA.map((d) => d[k]).filter((x) => x != null); return [k, [Math.min(...v), Math.max(...v)]]; }));
  const shade = (k, v) => {
    if (v == null) return 'class="na"';
    const [a, b] = range[k], t = (v - a) / (b - a || 1);
    return `style="background:${heatBg(t)};color:${t > 0.55 || isDark() ? '#fff' : 'var(--ink)'}"`;
  };
  const head = `<tr>${sortHead('gsort', 'model', 'Model', sort, 'm')}${GLANCE_COLS.map(([k, l]) => sortHead('gsort', k, l, sort)).join('')}</tr>`;
  const body = rows.map((d) => `<tr data-m="${esc(d.id)}"><td class="m">${nameCell(d)}</td>${GLANCE_COLS.map(([k]) =>
    `<td ${k === 'avg' && d.avg != null ? 'class="ov"' : shade(k, d[k])}>${d[k] == null ? '—' : (k === 'avg' || k === 're') ? d[k].toFixed(2) : fmtScore(d[k])}</td>`).join('')}</tr>`).join('');
  return card('Every score at a glance',
    'Darker = better within that column, so a strong ideas score and a strong RE score read the same way. Click a heading to sort; click again to reverse.',
    `<div class="tscroll"><table class="hm">${head}${body}</table></div>`,
    esc(`RE is the combined score. Overall needs all seven scores; a dash means no score yet. ${rows.length} entries with at least two scores.${legacyFootnote(rows) ? ' ' + legacyFootnote(rows) : ''}`));
}

/* ---------- paired columns: one score against a reference, per entry (blind vs assisted, released vs unreleased, expected vs actual) ----------
   Solid column = the score the view is about; dashed outline = the reference it is measured against. When the solid column is taller,
   a white dashed line inside it marks the reference. A chip on top gives the difference, green when it is in the model's favour,
   red when not. Under the axis: the lab logo, the name (wrapped) and the reasoning effort. */
function pairBars(rows, o) {
  const n = rows.length, ph = isPhone();
  const W = Math.max(ph ? 860 : 1000, 60 + n * (n > 12 ? 54 : 76)), R = W - 12, T = 50, B = T + 300;
  let L = 46;   // long lists get narrower columns, so the text keeps its size
  const top = Math.max(10, Math.ceil(Math.max(0, ...rows.flatMap((d) => [o.main(d), o.ref(d)])) / 5) * 5);   // the scale ends just above the tallest column
  const Y = (v) => B - (Math.max(0, v) / top) * (B - T);
  let pitch = (R - L) / Math.max(n, 1), bw = Math.min(pitch * 0.66, 80);
  const wrap = (t, maxW) => {   // the model name in lines no wider than maxW, broken at spaces and hyphens
    const parts = t.replace(/-/g, '- ').split(' ').filter(Boolean), out = [];
    let cur = '';
    for (const w of parts) {
      const next = cur ? (cur.endsWith('-') ? cur + w : `${cur} ${w}`) : w;
      if (cur && textW(next, 12.5, 800) > maxW) { out.push(cur); cur = w; } else cur = next;
    }
    if (cur) out.push(cur);
    return out;
  };
  // names: wrapped under wide columns; past 12 columns, one line at an angle (as on the main charts), so no name breaks into fragments
  const label = (d) => shortName(d) + (o.suffix ? o.suffix(d) : '');
  const tilt = n > 12, ANG = 40, ca = Math.cos((ANG * Math.PI) / 180), sa = Math.sin((ANG * Math.PI) / 180);
  const fullW = (d) => textW(`${label(d)}  ${d.effort || ''}`, 12.5, 800);
  const names = rows.map((d) => (tilt ? [label(d)] : wrap(label(d), pitch - 6)));
  const nameLines = Math.max(1, ...names.map((l) => l.length));
  const H = tilt ? B + 40 + Math.max(...rows.map(fullW)) * sa + 24 : B + 36 + nameLines * 15 + 20;
  if (tilt) {   // room on the left for the first tilted names, so none is pushed onto its neighbour
    for (let k = 0; k < 3; k++) L = Math.max(46, ...rows.map((d, i) => fullW(d) * ca + 8 - ((R - L) / n) * (i + 0.5)));
    pitch = (R - L) / n; bw = Math.min(pitch * 0.66, 80);
  }
  const col = (x, y, w, h, r) => (h <= 0 ? '' : `M${x.toFixed(1)} ${(y + h).toFixed(1)}V${(y + Math.min(r, h)).toFixed(1)}Q${x.toFixed(1)} ${y.toFixed(1)} ${(x + r).toFixed(1)} ${y.toFixed(1)}H${(x + w - r).toFixed(1)}Q${(x + w).toFixed(1)} ${y.toFixed(1)} ${(x + w).toFixed(1)} ${(y + Math.min(r, h)).toFixed(1)}V${(y + h).toFixed(1)}Z`);
  let s = rows.some((d) => d.unreleased) ? unrelDefs() : '';
  for (let t = 0; t <= top; t += top > 50 ? 20 : top > 25 ? 10 : 5) s += `<line x1="${L}" x2="${R}" y1="${Y(t)}" y2="${Y(t)}" class="grid"/><text x="${L - 8}" y="${Y(t) + 4}" class="ax" text-anchor="end">${t}</text>`;
  rows.forEach((d, i) => {
    const cx = L + pitch * (i + 0.5), x = cx - bw / 2, vm = o.main(d), vr = o.ref(d), ym = Y(vm), yr = Y(vr), y0 = Y(0);
    const chip = o.chip(d), tone = chip.tone === 'good' ? ['var(--good-bg)', 'var(--good-ink)'] : chip.tone === 'bad' ? ['var(--bad-bg)', 'var(--bad-ink)'] : ['var(--track)', 'var(--ink-soft)'];
    s += `<g data-m="${esc(d.id)}" data-tip="${esc(o.tip(d))}">`;
    s += `<rect x="${(cx - pitch / 2).toFixed(1)}" y="${T - 60}" width="${pitch.toFixed(1)}" height="${H - T + 60}" fill="transparent"/>`;
    if (vr > vm) {   // the outline only where it rises above the column: a light fill and a dashed cap, open at the bottom
      const r = Math.min(5, ym - yr), xr = x + bw;
      s += `<path d="${col(x, yr, bw, ym - yr, 5)}" fill="${d.tint}" fill-opacity=".09"/>`;
      s += `<path d="M${x.toFixed(1)} ${ym.toFixed(1)}V${(yr + r).toFixed(1)}Q${x.toFixed(1)} ${yr.toFixed(1)} ${(x + r).toFixed(1)} ${yr.toFixed(1)}H${(xr - r).toFixed(1)}Q${xr.toFixed(1)} ${yr.toFixed(1)} ${xr.toFixed(1)} ${(yr + r).toFixed(1)}V${ym.toFixed(1)}" fill="none" stroke="${d.tint}" stroke-width="1.8" stroke-dasharray="5 4"/>`;
    }
    s += `<path d="${col(x, ym, bw, y0 - ym, 5)}" fill="${d.tint}"/>` + unrelOver(d, col(x, ym, bw, y0 - ym, 5));
    if (vm > vr && y0 - yr > 2) s += `<line x1="${(x + 3).toFixed(1)}" x2="${(x + bw - 3).toFixed(1)}" y1="${yr.toFixed(1)}" y2="${yr.toFixed(1)}" stroke="#fff" stroke-width="2.2" stroke-dasharray="5 4"/>`;
    const mk = o.marker ? o.marker(d) : null;   // optional third value: a short ink bar across the column
    if (mk != null) s += `<line x1="${(x - 5).toFixed(1)}" x2="${(x + bw + 5).toFixed(1)}" y1="${Y(mk).toFixed(1)}" y2="${Y(mk).toFixed(1)}" stroke="var(--ink)" stroke-opacity=".8" stroke-width="2.2" stroke-linecap="round"/>`;
    // the value: inside the top of the column when it is tall enough, else above it, and above the dashed cap when that cap is close
    const hm = y0 - ym, inside = hm >= 26 && (mk == null || Y(mk) - ym > 22) && !(vm > vr && yr - ym < 24);   // not where the white reference line crosses it
    let yv;
    if (inside) {
      yv = ym + 17;
      s += `<text x="${cx.toFixed(1)}" y="${yv.toFixed(1)}" text-anchor="middle" style="font-size:13px;font-weight:800;fill:#fff;font-variant-numeric:tabular-nums">${esc(o.value(d))}</text>`;
    } else {
      yv = (vr > vm && ym - yr < 22 ? yr : Math.min(ym, mk != null ? Y(mk) : ym)) - 7;
      s += `<text x="${cx.toFixed(1)}" y="${yv.toFixed(1)}" text-anchor="middle" style="font-size:13.5px;font-weight:800;fill:var(--ink);stroke:var(--card);stroke-width:4px;paint-order:stroke;stroke-linejoin:round;font-variant-numeric:tabular-nums">${esc(o.value(d))}</text>`;
    }
    const cw = Math.max(34, textW(chip.text, 11.5, 800) + 14), cyTop = Math.min(inside ? ym : yv - 14, yr) - 26;
    s += `<rect x="${(cx - cw / 2).toFixed(1)}" y="${cyTop.toFixed(1)}" width="${cw.toFixed(1)}" height="19" rx="9.5" fill="${tone[0]}"/>`;
    s += `<text x="${cx.toFixed(1)}" y="${(cyTop + 13.5).toFixed(1)}" text-anchor="middle" style="font-size:11.5px;font-weight:800;fill:${tone[1]};font-variant-numeric:tabular-nums">${esc(chip.text)}</text>`;
    if (isNew(d)) s += `<text x="${cx.toFixed(1)}" y="${(cyTop - 6).toFixed(1)}" text-anchor="middle" style="font-size:10.5px;font-weight:800;letter-spacing:.5px;fill:${d.tint}">NEW!</text>`;
    if (isWarn(d)) s += `<g transform="translate(${(cx + cw / 2 + 2).toFixed(1)} ${(cyTop + 18).toFixed(1)}) scale(.5)">${warnSvg(12, 0, 34)}</g>`;
    s += iconSvg(d, (cx - 9).toFixed(1), B + 9, 18);
    if (tilt) {
      const nx = Math.max(cx + 4, 8 + fullW(d) * ca);   // a long name stays inside the chart
      s += `<text transform="translate(${nx.toFixed(1)} ${B + 40}) rotate(-${ANG})" text-anchor="end" style="font-size:12.5px;font-weight:800;fill:var(--ink)">${esc(label(d))}<tspan dx="6" style="font-weight:600;fill:var(--ink-faint)">${esc(d.effort || '')}</tspan></text></g>`;
    } else {
      names[i].forEach((ln, k) => { s += `<text x="${cx.toFixed(1)}" y="${B + 44 + k * 15}" text-anchor="middle" style="font-size:12.5px;font-weight:800;fill:var(--ink)">${esc(ln)}</text>`; });
      s += `<text x="${cx.toFixed(1)}" y="${B + 44 + names[i].length * 15 + 2}" text-anchor="middle" class="ax">${esc(d.effort || '')}</text></g>`;
    }
  });
  s += `<line x1="${L}" x2="${R}" y1="${B}" y2="${B}" stroke="var(--ink)" stroke-opacity=".25" stroke-width="1.5"/>`;
  const svg = `<svg class="hsvg pairs" viewBox="0 0 ${W} ${H}"${ph ? ` style="min-width:${W * 0.86}px"` : ''}>${s}</svg>`;
  return ph ? `<div class="hscroll">${svg}</div>` : svg;
}
// the key above a paired-column chart: what the solid column, the dashed outline and (optionally) the ink bar are
const pairKey = (main, ref, marker) => `<div class="pairkey"><span><i class="k-solid"></i>${esc(main)}</span><span><i class="k-dash"></i>${esc(ref)}</span>${marker ? `<span><i class="k-mark"></i>${esc(marker)}</span>` : ''}<span><i class="k-chip"></i>difference</span></div>`;
const signed = (v, digits = 2) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(digits)}`;

/* ---------- blind vs assisted RE ---------- */
function reHelpHTML(sort, hidden) {
  // like the released view: solid = blind (no examples), dashed outline = assisted (after 39 rated examples), which usually rises above it;
  // the chip is what the examples add. A model not re-run on v1.5.2 shows its v1.5.1 run for either part, marked † outdated.
  const B = (d) => valOfPart(d, 're_blind'), A = (d) => valOfPart(d, 're_assisted');
  const out = (d) => isPartLegacy(d, 're_blind') || isPartLegacy(d, 're_assisted');
  const base = DATA.filter((d) => !hidden.has(d.id) && B(d) != null && A(d) != null);
  const rows = sortBy(base, sort.key, sort.dir, (d, k) => (k === 'gain' ? A(d) - B(d) : k === 'model' ? d.model : k === 're_blind' ? B(d) : k === 're_assisted' ? A(d) : d[k]));
  const opts = [['gain', 'Gain from examples'], ['re_assisted', 'Assisted'], ['re_blind', 'Blind'], ['re_combined', 'Combined'], ['model', 'Name']];
  const chart = rows.length ? pairBars(rows, {
    main: B, ref: A, value: (d) => fmt2(B(d)), suffix: (d) => (out(d) ? '†' : ''),
    chip: (d) => { const g = A(d) - B(d); return { text: signed(g), tone: g > 0 ? 'good' : g < 0 ? 'bad' : '' }; },
    tip: (d) => `${modelEffort(d)} · blind ${fmt2(B(d))}${isPartLegacy(d, 're_blind') ? ' (outdated v1.5.1)' : ''} · assisted ${fmt2(A(d))}${isPartLegacy(d, 're_assisted') ? ' (outdated v1.5.1)' : ''} · RE combined ${fmt2(d.re_combined)}`,
  }) : `<p class="sub">${activeReMode() === 'none' || activeReMode() === 'single' ? 'Blind vs assisted RE was introduced in v1.5.' : 'No model with both scores is shown.'}</p>`;
  return card('Blind vs assisted RE: how much do examples help?',
    'The same RE test, run twice: blind, and again after the model studies 39 rated examples. The chip is what the examples add, in points.',
    `<div class="sortbar"><span class="seg-cap">Sort</span><div class="seg">${opts.map(([k, l]) => `<button type="button" data-hsort="${k}" class="${sort.key === k ? 'on' : ''}">${l}${sort.key === k ? (sort.dir < 0 ? ' ▾' : ' ▴') : ''}</button>`).join('')}</div></div>` +
    pairKey('Blind (no examples)', 'Assisted (after 39 rated examples)') + chart,
    `Only the ${rows.length} entries with both runs; every reasoning effort is its own column.${rows.some(out) ? ` † Outdated: a score from the model's v1.5.1 run (same games, older handoff wording), until it is re-run on ${CUR_STD()}.` : ''}`);
}

/* ---------- released vs unreleased: RE blind on the unreleased test games against RE blind on released games ---------- */
function releasedHTML(sort, hidden, mode = 'pts') {
  // solid = RE blind on the benchmark's unreleased games, dashed outline = RE blind on released games;
  // the chip says how much weaker the unreleased score is: points (unreleased − released) or percent of the released score
  // unreleased = the v1.5.2 blind score, or for a model not re-run yet its v1.5.1 blind run (same games, older handoff wording), marked †
  const ub = (d) => valOfPart(d, 're_blind'), old = (d) => isPartLegacy(d, 're_blind'), rel = (d) => valOfPart(d, 're_released'), relOld = (d) => d.reReleasedOld != null;
  const base = DATA.filter((d) => !hidden.has(d.id) && ub(d) != null && rel(d) != null);
  const pct = mode === 'pct';
  const dropPts = (d) => ub(d) - rel(d);                                       // negative = weaker on unreleased
  const dropPct = (d) => (rel(d) > 0 ? (dropPts(d) / rel(d)) * 100 : null);
  const fmtPct = (v) => (v == null ? 'n/a' : `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.round(Math.abs(v))}%`);
  const sizeOf = (d) => -(pct ? dropPct(d) ?? 0 : dropPts(d));                             // size of the drop: larger = weaker on unreleased
  const rows = sortBy(base, sort.key, sort.dir, (d, k) => (k === 'gap' ? sizeOf(d) : k === 'model' ? d.model : k === 're_blind' ? ub(d) : k === 're_released' ? rel(d) : d[k]));
  const opts = [['gap', 'Biggest drop'], ['re_released', 'Released'], ['re_blind', 'Unreleased'], ['model', 'Name']];
  const avgDrop = base.length ? base.reduce((a, d) => a + dropPts(d), 0) / base.length : 0;
  const sumB = base.reduce((a, d) => a + ub(d), 0), sumR = base.reduce((a, d) => a + rel(d), 0);
  const pooled = sumR > 0 ? ((sumB - sumR) / sumR) * 100 : null;
  const modeSeg = `<div class="seg" role="group" aria-label="Show the difference as">${[['pts', 'Points'], ['pct', 'Percent']].map(([k, l]) => `<button type="button" data-rmode="${k}" class="${mode === k ? 'on' : ''}">${l}</button>`).join('')}</div>`;
  const chart = rows.length ? pairBars(rows, {
    main: ub, ref: (d) => rel(d), value: (d) => fmt2(ub(d)), suffix: (d) => (old(d) || relOld(d) ? '†' : ''),
    chip: (d) => { const v = pct ? dropPct(d) : dropPts(d); return { text: pct ? fmtPct(v) : signed(v), tone: v == null ? '' : v < 0 ? 'bad' : v > 0 ? 'good' : '' }; },
    tip: (d) => `${modelEffort(d)} · unreleased ${fmt2(ub(d))}${old(d) ? ' (v1.5.1 run)' : ''} · released ${fmt2(rel(d))}${relOld(d) ? ' (v1.5.3 run)' : ''} · ${signed(dropPts(d))} points (${fmtPct(dropPct(d))})`,
  }) : `<p class="sub">${['none', 'single', 'split3'].includes(activeReMode()) ? 'Released-games RE was introduced in v1.5.1.' : 'No model with both scores is shown.'}</p>`;
  return card('Released vs unreleased games: how much weaker on unseen games?',
    `Both runs are blind. The chip is how much weaker the score on the benchmark's own unreleased games is than on released commercial games (Balatro, Slay the Spire, World of Warcraft and others)${pct ? ', as a percent of the released score' : ', in points'}.`,
    `<div class="sortbar"><span class="sortgrp"><span class="seg-cap">Show</span>${modeSeg}</span><span class="sortgrp"><span class="seg-cap">Sort</span><div class="seg">${opts.map(([k, l]) => `<button type="button" data-rsort="${k}" class="${sort.key === k ? 'on' : ''}">${l}${sort.key === k ? (sort.dir < 0 ? ' ▾' : ' ▴') : ''}</button>`).join('')}</div></span></div>` +
    pairKey('Unreleased games', 'Released games') + chart,
    `A big drop can mean the model leans on what it already knows about famous games rather than reading the game in front of it. Only the ${base.length} entries with a released-games run so far; every reasoning effort is its own column.${base.some(old) || base.some(relOld) ? ` † Outdated: ${[base.some(old) ? 'unreleased score from the v1.5.1 blind run' : '', base.some(relOld) ? 'released score from the v1.5.3 run' : ''].filter(Boolean).join(', or ')}, until the model is re-run.` : ''} On average the unreleased score is ${signed(avgDrop)} points${pooled != null ? `; all entries together score ${fmtPct(pooled)} on unreleased games` : ''}.`);
}

/* ---------- is more effort worth it: each model's effort levels as one line ---------- */
const EFFORT_ORDER = { Low: 0, Medium: 1, High: 2, XHigh: 3, Max: 4, 'Max-Ultra': 5 };
function effortHTML(metric, hidden) {
  const val = (d) => (metric === 're' ? d.re : d.avg);
  const fam = {};
  DATA.filter((d) => !hidden.has(d.id) && val(d) != null && d.price > 0 && d.effort in EFFORT_ORDER).forEach((d) => { (fam[d.model] = fam[d.model] || []).push(d); });
  const F = Object.values(fam).filter((g) => g.length > 1).map((g) => g.sort((a, b) => EFFORT_ORDER[a.effort] - EFFORT_ORDER[b.effort]));
  const tog = `<div class="sortbar"><span class="seg-cap">Score</span><div class="seg">${[['avg', 'Overall'], ['re', 'Gamefeel RE (combined)']].map(([k, l]) => `<button type="button" data-emetric="${k}" class="${metric === k ? 'on' : ''}">${l}</button>`).join('')}</div></div>`;
  if (!F.length) return card('Is more reasoning effort worth it?', '', tog + '<p class="sub">No model has two or more effort levels with a price and a score in this view.</p>');
  const ph = isPhone(), W = ph ? 620 : 1000, H = ph ? 460 : 520, L = 50, B = H - 56, T = 26, R = W - (ph ? 130 : 190);
  const pts = F.flat(), xs = pts.map((d) => d.price), ys = pts.map(val);
  const x0 = Math.min(...xs) / 1.6, x1 = Math.max(...xs) * 1.6;
  const y0 = Math.max(0, Math.floor((Math.min(...ys) - 3) / 5) * 5), y1 = Math.ceil((Math.max(...ys) + 3) / 5) * 5;
  const X = (v) => L + (Math.log(v / x0) / Math.log(x1 / x0)) * (R - L), Y = (v) => B - ((v - y0) / (y1 - y0)) * (B - T);
  let s = '';
  for (let v = y0; v <= y1; v += 5) s += `<line x1="${L}" x2="${R}" y1="${Y(v)}" y2="${Y(v)}" class="grid"/><text x="${L - 10}" y="${Y(v) + 4}" class="ax" text-anchor="end">${v}</text>`;
  [0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10].filter((t) => t >= x0 && t <= x1).forEach((t) => { s += `<text x="${X(t)}" y="${B + 22}" class="ax" text-anchor="middle">$${t}</text>`; });
  s += `<text x="${(L + R) / 2}" y="${H - 6}" class="note" text-anchor="middle">price per task (log scale)</text>`;
  const dashes = ['', '10 6', '2 6', '14 4 2 4', '6 3'], ends = [];
  F.forEach((g, fi) => {
    const c = g[0].tint;
    s += `<g data-m="${esc(g[0].id)}"><path d="${g.map((d, i) => (i ? 'L' : 'M') + X(d.price).toFixed(1) + ' ' + Y(val(d)).toFixed(1)).join('')}" fill="none" stroke="${c}" stroke-width="3" stroke-dasharray="${dashes[fi % dashes.length]}"/>`;
    g.forEach((d, i) => {
      s += `<g data-tip="${esc(`${modelEffort(d)} · ${fmtScore(val(d))} · ${priceText(d)}`)}"><circle cx="${X(d.price)}" cy="${Y(val(d))}" r="${5 + i * 1.8}" fill="${c}"/>` +
        `<text x="${X(d.price)}" y="${Y(val(d)) - 11 - i * 1.8}" class="tiny" text-anchor="middle">${esc(d.effort)}</text></g>`;
    });
    s += '</g>';
    const e = g[g.length - 1]; ends.push({ y: Y(val(e)), t: e.model, c });
  });
  ends.sort((a, b) => a.y - b.y).forEach((e, i, arr) => { if (i && e.y - arr[i - 1].y < 18) e.y = arr[i - 1].y + 18; s += `<text x="${R + 14}" y="${e.y + 4}" class="lbl" style="fill:${e.c}">${esc(e.t)}</text>`; });
  return card('Is more reasoning effort worth it?',
    'Each line is one model at its effort levels; bigger dot = more effort. Up and to the right is the normal trade. A line that goes down to the right means paying for more effort bought a lower score.',
    tog + `<svg class="hsvg" viewBox="0 0 ${W} ${H}">${s}</svg>`,
    'Only models tested at two or more effort levels, each with a price and a score in this view.' + effortGap(metric, hidden, F));
}
/* Models tested at several efforts that this view cannot draw as a line, and why. */
function effortGap(metric, hidden, F) {
  const shown = new Set(F.map((g) => g[0].model)), fam = {};
  DATA.filter((d) => !hidden.has(d.id) && d.effort in EFFORT_ORDER).forEach((d) => { (fam[d.model] = fam[d.model] || []).push(d); });
  const miss = Object.entries(fam).filter(([m, g]) => g.length > 1 && !shown.has(m));
  if (!miss.length) return '';
  return ' Not drawn: ' + miss.map(([m, g]) => {
    const lacking = g.filter((d) => (metric === 're' ? d.re : d.avg) == null || !(d.price > 0)).map((d) => d.effort);
    return `${esc(m)} (${lacking.join(' and ')} ${lacking.length > 1 ? 'have' : 'has'} no ${metric === 're' ? 'RE score' : 'overall score'} or price yet${metric === 're' ? '' : '; switch to Gamefeel RE to see all its levels'})`;
  }).join('; ') + '.';
}

/* ---------- Gamefeel vs general capability (Artificial Analysis Intelligence Index) ---------- */
function linFit(pts) {
  const n = pts.length, mx = pts.reduce((a, p) => a + p[0], 0) / n, my = pts.reduce((a, p) => a + p[1], 0) / n;
  const sxx = pts.reduce((a, p) => a + (p[0] - mx) ** 2, 0), sxy = pts.reduce((a, p) => a + (p[0] - mx) * (p[1] - my), 0);
  const b = sxx ? sxy / sxx : 0, a = my - b * mx;
  const ssr = pts.reduce((s, p) => s + (p[1] - (a + b * p[0])) ** 2, 0), sst = pts.reduce((s, p) => s + (p[1] - my) ** 2, 0);
  return { a, b, r2: sst ? 1 - ssr / sst : 0 };
}
function generalHTML(metric, sort, hidden) {
  const val = (d) => (metric === 're' ? d.re : d.avg);
  const base = DATA.filter((d) => !hidden.has(d.id) && d.aaIndex != null && val(d) != null);
  const tog = `<div class="sortbar"><span class="seg-cap">Gamefeel score</span><div class="seg">${[['avg', 'Overall'], ['re', 'RE (combined)']].map(([k, l]) => `<button type="button" data-gmetric="${k}" class="${metric === k ? 'on' : ''}">${l}</button>`).join('')}</div></div>`;
  if (base.length < 3) return card('Gamefeel vs general capability', '', tog + '<p class="sub">Fewer than three shown models have both scores.</p>');
  const fit = linFit(base.map((d) => [d.aaIndex, val(d)]));
  base.forEach((d) => { d._exp = fit.a + fit.b * d.aaIndex; d._gap = val(d) - d._exp; d._val = val(d); });
  const rows = sortBy(base, sort.key, sort.dir, (d, k) => (k === 'model' ? d.model : k === 'gap' ? d._gap : k === 'aa' ? d.aaIndex : d._val));
  const chart = pairBars(rows, {
    main: (d) => d._val, ref: (d) => d._exp, value: (d) => fmt2(d._val), suffix: (d) => (d.reLegacy ? '†' : ''),
    chip: (d) => ({ text: signed(d._gap), tone: d._gap > 0 ? 'good' : d._gap < 0 ? 'bad' : '' }),
    tip: (d) => `${modelEffort(d)} · Gamefeel ${fmt2(d._val)} · expected from AA index ${d.aaIndex}: ${d._exp.toFixed(2)}`,
  });
  const opts = [['gap', 'Outlier gap'], ['val', 'Gamefeel'], ['aa', 'AA index'], ['model', 'Name']];
  const what = metric === 're' ? 'RE combined' : 'overall';
  return card('Gamefeel vs general capability',
    `The dashed outline is the Gamefeel ${what} score a model would get from its general capability alone: a straight-line fit on the Artificial Analysis Intelligence Index (r² = ${fit.r2.toFixed(2)}). The chip is how far its real score is from that: green = better at game work than its general capability predicts, red = worse.`,
    tog + `<div class="sortbar"><span class="seg-cap">Sort</span><div class="seg">${opts.map(([k, l]) => `<button type="button" data-asort="${k}" class="${sort.key === k ? 'on' : ''}">${l}${sort.key === k ? (sort.dir < 0 ? ' ▾' : ' ▴') : ''}</button>`).join('')}</div></div>` +
    pairKey(`Gamefeel ${what} score`, 'Expected from the AA index') + chart,
    `AA index: Artificial Analysis Intelligence Index from artificialanalysis.ai, read 2026-11-13, matched to the same model and reasoning effort; ${base.length} entries have both. Models not on their leaderboard are left out.${base.some((d) => d.reLegacy) ? ` † Outdated: RE combined estimated from the model's v1.5.1 run until it is re-run on ${CUR_STD()}.` : ''}`);
}

/* ---------- progress over time: GCI (Gamefeel Capabilities Index) by each model's public release date ---------- */
function progressHTML(hidden) {
  const rows = DATA.filter((d) => !hidden.has(d.id) && d.gci != null && d.firstSeen).sort((a, b) => a.firstSeen.localeCompare(b.firstSeen) || b.gci - a.gci);
  if (rows.length < 2) return card('Progress over time', '', '<p class="sub">Not enough models with a GCI are shown.</p>');
  const t = (s) => Date.parse(s + 'T00:00:00Z');
  const days = rows.map((d) => t(d.firstSeen)), d0 = Math.min(...days) - 2 * 864e5, d1 = Math.max(Date.now(), Math.max(...days)) + 2 * 864e5;
  const ph = isPhone(), W = ph ? 690 : 1000, H = ph ? 520 : 540, L = 56, R = W - (ph ? 24 : 200), T = 24, B = H - 52;
  const g = rows.map((d) => d.gci), y0 = Math.max(0, Math.floor((Math.min(...g) - 4) / 5) * 5), y1 = Math.ceil((Math.max(...g) + 4) / 5) * 5;
  const X = (ms) => L + ((ms - d0) / (d1 - d0)) * (R - L), Y = (v) => B - ((v - y0) / (y1 - y0)) * (B - T);
  let s = '';
  for (let v = y0; v <= y1; v += 5) s += `<line x1="${L}" x2="${R}" y1="${Y(v)}" y2="${Y(v)}" class="grid"/><text x="${L - 10}" y="${Y(v) + 4}" class="ax" text-anchor="end">${v}</text>`;
  // date ticks: weekly over a short span, monthly (1st of the month) once the span passes ten weeks
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  if (d1 - d0 > 70 * 864e5) {
    const m0 = new Date(d0);
    for (let k = 1; ; k++) {
      const ms = Date.UTC(m0.getUTCFullYear(), m0.getUTCMonth() + k, 1); if (ms > d1) break;
      s += `<line x1="${X(ms)}" x2="${X(ms)}" y1="${B}" y2="${B + 6}" stroke="${C.faint}"/><text x="${X(ms)}" y="${B + 22}" class="ax" text-anchor="middle">1 ${MON[new Date(ms).getUTCMonth()]}</text>`;
    }
  } else {
    for (let ms = Math.ceil(d0 / (7 * 864e5)) * 7 * 864e5; ms <= d1; ms += 7 * 864e5) {
      s += `<text x="${X(ms)}" y="${B + 22}" class="ax" text-anchor="middle">${new Date(ms).toISOString().slice(5, 10)}</text>`;
    }
  }
  // best GCI so far, as a step line: one for every model shown, one for open weights only
  const steps = (list, color, dash, label) => {
    let best = -Infinity, path = '', recs = [];
    list.forEach((d) => { if (d.gci > best) { const x = X(t(d.firstSeen)); path += path ? `H${x.toFixed(1)}V${Y(d.gci).toFixed(1)}` : `M${x.toFixed(1)} ${Y(d.gci).toFixed(1)}`; best = d.gci; recs.push(d); } });
    if (!path) return { s: '', recs };
    path += `H${X(d1).toFixed(1)}`;
    const end = ph ? '' : `${label} ${best.toFixed(2)}`;
    return { s: `<path d="${path}" fill="none" stroke="${color}" stroke-width="3" ${dash ? `stroke-dasharray="${dash}"` : ''}/><text x="${R + 8}" y="${Y(best) + 4}" class="lbl" style="fill:${color}">${end}</text>`, recs, endBox: end ? { x0: R + 6, x1: R + 12 + textW(end, 13, 800), y0: Y(best) - 10, y1: Y(best) + 6 } : null };
  };
  const all = steps(rows, C.azure, '', 'best');
  const open = state.openOnly ? { s: '', recs: [] } : steps(rows.filter((d) => d.openWeights), 'var(--good)', '9 6', 'best open');
  s += all.s + open.s;
  // labels already placed (the two end labels first): a new one moves down (then up), right of its dot, then left of it, until it is clear
  const boxes = [all.endBox, open.endBox].filter(Boolean);
  let labels = '';
  const place = (cx, y, text) => {
    const w = textW(text, 11, 700) + 6;
    for (const side of [1, -1]) {
      for (let k = 0; k < 14; k++) {
        const yy = y + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 15;
        const x = side > 0 ? cx + 10 : cx - 10 - w;
        const b = { x0: x, x1: x + w, y0: yy - 11, y1: yy + 3 };
        if (!boxes.some((o) => o.x0 < b.x1 && b.x0 < o.x1 && o.y0 < b.y1 && b.y0 < o.y1) && b.x1 < W - 4 && b.x0 > L) { boxes.push(b); return { x: side > 0 ? x : cx - 10, y: yy, anchor: side > 0 ? 'start' : 'end' }; }
      }
    }
    return null;
  };
  rows.forEach((d) => {
    const rec = all.recs.includes(d) || open.recs.includes(d);
    const lp = rec && !ph ? place(X(t(d.firstSeen)), Y(d.gci) - 9, modelEffort(d)) : null;
    s += `<g data-m="${esc(d.id)}" data-tip="${esc(`${modelEffort(d)} · GCI ${d.gci.toFixed(2)} · released ${d.firstSeen}${d.openWeights ? ' · open weights' : ''}`)}">` +
      `<circle cx="${X(t(d.firstSeen)).toFixed(1)}" cy="${Y(d.gci).toFixed(1)}" r="${rec ? 7 : 5}" fill="${d.tint}" ${d.openWeights ? '' : 'fill-opacity=".85"'} stroke="#fff" stroke-width="1.5"/>` +
      '</g>';
    if (lp) labels += `<text x="${lp.x.toFixed(1)}" y="${lp.y}" class="tiny" text-anchor="${lp.anchor}" data-m="${esc(d.id)}">${esc(modelEffort(d))}</text>`;
  });
  s += labels;   // drawn after every dot, so no dot covers a label
  const recList = [...all.recs.map((d) => ['best', d]), ...open.recs.map((d) => ['open', d])].sort((a, b) => a[1].firstSeen.localeCompare(b[1].firstSeen));
  const table = `<table class="plist"><tr><th>Date</th><th>New record</th><th></th><th>GCI</th></tr>${recList.map(([k, d]) => `<tr data-m="${esc(d.id)}"><td>${d.firstSeen}</td><td><span class="nm">${iconHTML(d)}<b>${esc(d.model)}</b><small>${esc(d.effort)}</small></span></td><td><span class="ptag ${k}">${k === 'open' ? 'best open' : 'best overall'}</span></td><td><b>${d.gci.toFixed(2)}</b></td></tr>`).join('')}</table>`;
  const gci = META.gci || {};
  const chain = Array.isArray(gci.chain) ? gci.chain : [];
  const scaleTable = chain.length ? (
    '<h3 class="gci-scale-title">Version history &amp; GCI scaling</h3>' +
    `<p class="gci-scale-sub">Each version change is calibrated from overlapping models tested in both versions (ordinary least squares, chained from base ${esc(gci.base || 'v1.5')}). Click any version to inspect its historical scores.</p>` +
    '<div class="tscroll"><table class="plist"><tr><th>Version</th><th>Date</th><th>Entries</th><th>Shift vs prev</th><th>GCI scale</th><th>What changed</th><th></th></tr>' +
    chain.slice().reverse().map((v) => {
      const tr = v.transition;
      const fit = v.gci_fit || {};
      const shiftCell = tr
        ? `${signed(tr.delta_mean)} pts <small>(R² ${tr.r2.toFixed(3)}, ${tr.anchors} models)</small>`
        : '<small>initial</small>';
      const eqCell = fit.ref === 'base'
        ? '1.00 × avg <small>(base)</small>'
        : `${Number(fit.a).toFixed(3)} × avg ${fit.b >= 0 ? '+' : '−'} ${Math.abs(fit.b).toFixed(2)}`;
      const isCur = v.id === META.standard;
      const btn = isCur
        ? '<span class="vbtn cur">Viewing</span>'
        : `<button type="button" class="vbtn" data-switch-ver="${esc(v.id)}">View ${esc(v.id)}</button>`;
      return `<tr><td><b>${esc(v.id)}</b>${v.id === (VERSIONS && VERSIONS.latest) ? ' <span class="ptag best">latest</span>' : ''}</td><td>${esc(v.date)}</td><td class="num">${v.entries}</td><td class="num">${shiftCell}</td><td class="num">${eqCell}</td><td class="wrap">${esc(v.step_note || '')}</td><td>${btn}</td></tr>`;
    }).join('') + '</table></div>'
  ) : '';
  return card('Progress over time · GCI',
    'GCI, the Gamefeel Capabilities Index: one number per model that stays comparable when the benchmark moves to a new version. Each dot is a model at its public release date; the lines step up each time a new best arrives.' + (state.openOnly ? '' : ' <span style="color:var(--azure);font-weight:800">Solid blue</span>: best of all models. <span style="color:var(--good-ink);font-weight:800">Dashed green</span>: best open-weight model.'),
    `<svg class="hsvg" viewBox="0 0 ${W} ${H}">${s}</svg><div class="tscroll">${table}</div>${scaleTable}`,
    `GCI on ${esc(gci.base || 'v1.5')} = the overall score. Across every version change (v1.2 through ${esc((VERSIONS && VERSIONS.latest) || META.standard || 'v1.5.4')}), the build fits a straight line over all overlapping models tested in both versions, chaining backward and forward so scores stay on one comparable scale; all versions are kept in data/gci-history.csv. Dates are each model's public release date. Only released models with all category scores have a GCI; unreleased and stealth models are left out until they ship.`);
}

/* ---------- overview: a tile per view, each with a small live preview; a click opens the view ---------- */
const TILE_EXTRA = 14;   // rows past n wait hidden; fillTiles() shows as many as fit the card
const exAttr = (i, n) => (i >= n ? ' class="ex" data-ex="1"' : '');
const miniBars = (rows, val, fmt = fmtScore, n = 4) => {
  const top = rows.slice(0, n + TILE_EXTRA), max = top.length ? Math.max(...top.map(val)) || 1 : 1;
  return `<ol class="mini">${top.map((d, i) => `<li${exAttr(i, n)}><span class="mn">${iconHTML(d)}<b>${esc(d.model)}</b>${isWarn(d) ? warnHTML : ''}</span><i style="width:${Math.max(3, (val(d) / max) * 100).toFixed(0)}%;background:${d.tint}"></i><em>${fmt(val(d))}</em></li>`).join('')}</ol>`;
};
function miniScatter(rows, xv, yv, logX = true) {
  if (rows.length < 2) return '';
  const W = 240, H = 92, xs = rows.map(xv), ys = rows.map(yv);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const X = (v) => 6 + (logX ? Math.log(v / x0) / Math.log(x1 / x0 || 2) : (v - x0) / (x1 - x0 || 1)) * (W - 12);
  const Y = (v) => H - 6 - ((v - y0) / (y1 - y0 || 1)) * (H - 12);
  const front = [...rows].sort((a, b) => xv(a) - xv(b)).filter(((best) => (d) => (yv(d) > best ? ((best = yv(d)), true) : false))(-Infinity));
  return `<svg class="msc" viewBox="0 0 ${W} ${H}"><path d="${front.map((d, i) => (i ? 'L' : 'M') + X(xv(d)).toFixed(1) + ' ' + Y(yv(d)).toFixed(1)).join('')}" fill="none" stroke="${PP_LINE}" stroke-width="2"/>` +
    rows.map((d) => `<circle cx="${X(xv(d)).toFixed(1)}" cy="${Y(yv(d)).toFixed(1)}" r="${front.includes(d) ? 4.6 : 3.4}" fill="${d.tint}" stroke="#ffffff" stroke-width="1"/>`).join('') + '</svg>';
}
function tilesHTML(hidden, asList = false) {
  const vis = DATA.filter((d) => !hidden.has(d.id));
  const ranked = (key) => bestPerModel(vis.filter((d) => d[key] != null).sort((a, b) => b[key] - a[key]));
  const tiles = [];
  const add = (go, title, sub, body, big = false) => tiles.push({ go, title, sub, body, big });
  const rw = activeReWeight(), pks = activeScoreKeys();
  const ovSub = rw === 1.5 ? 'Weighted average, RE at 1.5x' : rw === 1 ? 'Equal average of 7 scores' : 'Equal average of 6 scores';
  add('explorer/overall/score', 'Overall ranking', ovSub, miniBars(ranked('avg'), (d) => d.avg, fmt2, 5), true);
  SCOPES.slice(1).forEach(([k, l]) => add(`explorer/${k}/score`, l, k === 're' ? 'Feedback on game proposals' : 'Score out of 100', miniBars(ranked(k), (d) => d[k], k === 're' ? fmt2 : fmtScore, 3)));
  const priced = vis.filter((d) => d.complete && d.px != null);
  add('explorer/overall/p2p', 'Price to performance', 'Overall score against price per task; the line is the best value', miniScatter(priced, (d) => d.px, (d) => d.avg));
  const sized = vis.filter((d) => d.complete && d.openWeights && d.size != null);
  add('explorer/overall/size', 'Size to performance', 'Open-weight models: size against score', miniScatter(sized, (d) => d.size, (d) => d.avg));
  add('speed/tps', 'Speed', 'Output tokens per second', miniBars(ranked('tps'), (d) => d.tps, (v) => `${v}`, 3));
  const best = ranked('avg')[0];
  add('profiles', 'Profiles', `${pks.length === 6 ? 'Six' : 'Seven'} scores as one shape per model`, best ? `<svg class="msc" viewBox="0 0 240 92">${[best].map((d) => { const pts = pks.map((k, i) => { const a = -Math.PI / 2 + (i * 2 * Math.PI) / pks.length, r = ((d[k] ?? 0) / 100) * 42; return `${(120 + Math.cos(a) * r).toFixed(1)},${(46 + Math.sin(a) * r).toFixed(1)}`; }); return `<polygon points="${pks.map((k, i) => { const a = -Math.PI / 2 + (i * 2 * Math.PI) / pks.length; return `${(120 + Math.cos(a) * 42).toFixed(1)},${(46 + Math.sin(a) * 42).toFixed(1)}`; }).join(' ')}" fill="none" stroke="${C.track}" stroke-width="1.5"/><polygon points="${pts.join(' ')}" fill="${d.tint}" fill-opacity=".2" stroke="${d.tint}" stroke-width="2"/>`; }).join('')}</svg><p class="tnote">${esc(modelEffort(best))}</p>` : '');
  const lg = ranked('avg').slice(0, 3), lgPrice = (d) => (d.price == null ? '—' : d.free ? 'free' : `$${d.price.toFixed(2)}`);   // a taste of the table itself
  add('ledger', 'Ledger', 'Every column for every entry, sortable', `<table class="mledg"><thead><tr><th>Model</th><th>Avg</th><th>$/task</th><th>Tok/s</th></tr></thead><tbody>${lg.map((d) =>
    `<tr><td><span class="ln">${iconHTML(d)}<b>${esc(d.model)}</b></span></td><td><b>${fmt2(d.avg)}</b></td><td>${lgPrice(d)}</td><td>${d.tps ?? '—'}</td></tr>`).join('')}</tbody></table><p class="tnote">${vis.length} entries · price, speed, context and every score</p>`);
  const hm = ranked('avg').slice(0, 5), range = Object.fromEntries(GLANCE_COLS.map(([k]) => { const v = DATA.map((d) => d[k]).filter((x) => x != null); return [k, v.length ? [Math.min(...v), Math.max(...v)] : [0, 1]]; }));
  add('glance', 'Every score at a glance', 'Sortable heatmap of all scores', `<div class="mhm">${hm.map((d) => GLANCE_COLS.map(([k]) => { const [a, b] = range[k], t = d[k] == null ? 0 : (d[k] - a) / (b - a || 1); return `<i style="background:${k === 'avg' ? 'var(--ink)' : heatBg(t)}"></i>`; }).join('')).join('')}</div>`);
  const tb = (d) => valOfPart(d, 're_blind'), ta = (d) => valOfPart(d, 're_assisted');   // as in the view: outdated v1.5.1 runs count too
  const ra = vis.filter((d) => tb(d) != null && ta(d) != null).sort((a, b) => (ta(b) - tb(b)) - (ta(a) - tb(a))).slice(0, 3 + TILE_EXTRA);
  add('rehelp', 'Blind vs assisted RE', 'How much rated examples help', `<ol class="mini">${ra.map((d, i) => `<li${exAttr(i, 3)}><span class="mn">${iconHTML(d)}<b>${esc(modelEffort(d))}</b></span><span class="db"><i style="left:${tb(d)}%;width:${Math.max(1, ta(d) - tb(d))}%;background:${d.tint}"></i></span><em>+${(ta(d) - tb(d)).toFixed(2)}</em></li>`).join('')}</ol>`);
  const ubv = (d) => d.re_blind ?? d.reBlindOld;   // as in the released view: the older blind run stands in until a model is re-run
  const rl = (d) => valOfPart(d, 're_released');
  const rv = vis.filter((d) => ubv(d) != null && rl(d) > 0).sort((a, b) => (ubv(a) - rl(a)) / rl(a) - (ubv(b) - rl(b)) / rl(b)).slice(0, 3 + TILE_EXTRA);
  add('released', 'Released vs unreleased games', 'How much weaker on unseen games', `<ol class="mini">${rv.map((d, i) => { const g = ((ubv(d) - rl(d)) / rl(d)) * 100; return `<li${exAttr(i, 3)}><span class="mn">${iconHTML(d)}<b>${esc(modelEffort(d))}</b></span><em class="${g >= 0 ? 'up' : 'dn'}">${g >= 0 ? '+' : '−'}${Math.round(Math.abs(g))}%</em></li>`; }).join('')}</ol>`);
  if (activeReMode() === 'v152') {
    const bhTop = bestPerModel(vis.filter((d) => valOfPart(d, 're_blind_hard') != null).sort((a, b) => valOfPart(b, 're_blind_hard') - valOfPart(a, 're_blind_hard')))[0];
    const bhTopV = bhTop ? valOfPart(bhTop, 're_blind_hard') : null;
    const bhMax = Math.max(HUMAN_EXPERT_BLIND_HARD.v, bhTopV || 0);
    const bhRows = [
      `<li><span class="mn"><b style="color:${HUMAN_EXPERT_BLIND_HARD.color}">Human expert (100+ hrs)</b></span><i style="width:${((HUMAN_EXPERT_BLIND_HARD.v / bhMax) * 100).toFixed(1)}%;background:${HUMAN_EXPERT_BLIND_HARD.color}"></i><em>~60%</em></li>`,
      ...(bhTop ? [`<li><span class="mn">${iconHTML(bhTop)}<b>${esc(modelEffort(bhTop))}</b></span><i style="width:${Math.max(4, (bhTopV / bhMax) * 100).toFixed(1)}%;background:${bhTop.tint}"></i><em>${fmt2(bhTopV)}</em></li>`] : []),
      `<li><span class="mn"><b style="color:${HUMAN_AVG_BLIND_HARD.color}">120 IQ avg gamer</b></span><i style="width:${Math.max(3, (HUMAN_AVG_BLIND_HARD.v / bhMax) * 100).toFixed(1)}%;background:${HUMAN_AVG_BLIND_HARD.color}"></i><em>~2%</em></li>`,
    ].join('');
    add('explorer/re/score/blind-hard-human', 'Blind hard vs human', 'AI vs ~2% avg gamer and ~60% expert', `<ol class="mini">${bhRows}</ol>`);
    const xhs = vis.filter((d) => d.re_extra_hard != null).sort((a, b) => b.re_extra_hard - a.re_extra_hard).slice(0, 3), xm = Math.max(HUMAN_PAIR_EXTRA_HARD.v, ...xhs.map((d) => d.re_extra_hard));
    if (xhs.length) add('explorer/re/score/blind-extra-hard', 'Blind extra hard (experimental)', 'The worst of 2 runs counts', `<ol class="mini">${[...xhs.map((d) => [d.re_extra_hard, `<li><span class="mn">${iconHTML(d)}<b>${esc(modelEffort(d))}</b></span><i style="width:${Math.max(1, (d.re_extra_hard / xm) * 100).toFixed(1)}%;background:${d.tint}"></i><em>${fmtXh(d)}</em></li>`]),
      [HUMAN_PAIR_EXTRA_HARD.v, `<li><span class="mn"><b style="color:${HUMAN_PAIR_EXTRA_HARD.color}">2x 120 IQ gamers</b></span><i style="width:${((HUMAN_PAIR_EXTRA_HARD.v / xm) * 100).toFixed(1)}%;background:${HUMAN_PAIR_EXTRA_HARD.color}"></i><em>~0.28%</em></li>`]].sort((a, b) => b[0] - a[0]).map((r) => r[1]).join('')}</ol>`);
  }
  const fam = {}; vis.filter((d) => d.avg != null && d.price > 0 && d.effort in EFFORT_ORDER).forEach((d) => { (fam[d.model] = fam[d.model] || []).push(d); });
  const F = Object.values(fam).filter((g) => g.length > 1).map((g) => g.sort((a, b) => EFFORT_ORDER[a.effort] - EFFORT_ORDER[b.effort]));
  add('effort', 'Is more effort worth it?', 'Each model across its effort levels', `<ol class="mini">${F.slice(0, 3 + TILE_EXTRA).map((g, i) => `<li${exAttr(i, 3)}><span class="mn">${iconHTML(g[0])}<b>${esc(g[0].model)}</b></span><em class="wide">${g.map((d) => `${d.effort[0]}${d.effort === 'XHigh' ? 'H' : ''} ${d.avg.toFixed(2)}`).join(' → ')}</em></li>`).join('')}</ol>`);
  const both = vis.filter((d) => d.aaIndex != null && d.avg != null);
  let gen = '';
  if (both.length >= 3) {
    const fit = linFit(both.map((d) => [d.aaIndex, d.avg]));
    const g = both.map((d) => ({ d, gap: d.avg - (fit.a + fit.b * d.aaIndex) })).sort((a, b) => b.gap - a.gap);
    gen = `<ol class="mini">${[...g.slice(0, 2 + TILE_EXTRA).filter((x) => x !== g[g.length - 1]), g[g.length - 1]].map(({ d, gap }, i, arr) => `<li${i >= 2 && i < arr.length - 1 ? ' class="ex" data-ex="1"' : ''}><span class="mn">${iconHTML(d)}<b>${esc(d.model)}</b></span><em class="${gap >= 0 ? 'up' : 'dn'}">${gap >= 0 ? '▲ +' : '▼ −'}${Math.abs(gap).toFixed(2)}</em></li>`).join('')}</ol>`;
  }
  add('general', 'Gamefeel vs general capability', 'Who beats their Artificial Analysis index', gen);
  const pg = vis.filter((d) => d.gci != null && d.firstSeen).sort((a, b) => a.firstSeen.localeCompare(b.firstSeen));
  let bestSoFar = -Infinity; const recs = pg.filter((d) => (d.gci > bestSoFar ? ((bestSoFar = d.gci), true) : false));
  add('progress', 'Progress over time', 'GCI: the best Gamefeel score so far', recs.length ? `<ol class="mini">${recs.slice(-(3 + TILE_EXTRA)).reverse().map((d, i) => `<li${exAttr(i, 3)}><span class="mn">${iconHTML(d)}<b>${esc(d.model)}</b></span><em class="wide">${d.firstSeen.slice(5)} · GCI ${d.gci.toFixed(2)}</em></li>`).join('')}</ol>` : '');
  if (asList) return tiles;
  return `<div class="tiles">${tiles.map((t) => `<button type="button" class="tile${t.big ? ' big' : ''}" data-open="${t.go}"><span class="th"><b>${esc(t.title)}</b><span class="arrow">↗</span></span><small>${esc(t.sub)}</small><div class="tb">${t.body}</div></button>`).join('')}</div>`;
}

/* ---------- overview: headline, top-3 cards, the top-12 leaderboard, category leaders and best value; the view tiles below ---------- */
const OV_EFFORT = { Low: 1, Medium: 2, High: 3, XHigh: 4, Max: 5, 'Max-Ultra': 6 };
const OV_ABBR = { create: 'CR', bugfix: 'DB', gamefeel: 'GF', ideas: 'ID', visuals: 'VI', audio: 'AU', re: 'RE' };
const OV_CAT = { create: 'Create', bugfix: 'Debugging', gamefeel: 'Gamefeel', ideas: 'Ideas', visuals: 'Visuals', audio: 'Audio', re: 'Reverse-eval' };
const ovMeter = (d) => `<span class="ov-mtr" title="${esc(d.effort || 'No')} reasoning effort">${[1, 2, 3, 4, 5].map((i) => `<i class="${i <= (OV_EFFORT[d.effort] || 0) ? 'f' : ''}"></i>`).join('')}</span>`;
const ovCost = (d) => (d.price == null ? '<span class="ov-cost">no price</span>' : d.free ? '<span class="ov-cost">Free</span>' : `<span class="ov-cost">$${d.price.toFixed(2)}<small> per task</small></span>`);
const ovFloor = (lb) => (lb.length ? Math.max(0, Math.floor((Math.min(...lb.map((d) => d.avg)) - 5) / 5) * 5) : 0);   // the leaderboard axis starts one step below the 12th score
function overviewHTML(hidden) {
  return withLegacy(true, () => {
    const vis = DATA.filter((d) => !hidden.has(d.id));
    const ks = activeScoreKeys();
    const top = vis.filter((d) => d.complete).sort((a, b) => b.avg - a.avg);
    // the small bars on each top-3 card run from the worst to the best score in that category
    const range = Object.fromEntries(ks.map((k) => { const v = DATA.map((d) => d[k]).filter((x) => x != null); return [k, v.length ? [Math.min(...v), Math.max(...v)] : [0, 1]]; }));
    const nm = (d) => `${esc(shortName(d))}${isWarn(d) ? warnHTML : ''}`;
    const pod = top.slice(0, 3).map((d, i) => `<button type="button" class="ov-pod" data-open="explorer/overall/score" style="--c:${d.tint}"><span class="ov-rank">#${i + 1}</span>` +
      `<span class="ov-lg">${iconHTML(d)}</span><span class="ov-nm">${nm(d)}</span>` +
      `<span class="ov-meta"><span class="ov-eff">${ovMeter(d)}${esc(d.effort || '—')}</span>${ovCost(d)}</span>` +
      `<span class="ov-score"><span data-count="${d.avg}" data-dec="2" data-i="${i}">${fmt2(d.avg)}</span><small>/ 100</small></span>` +
      `<span class="ov-mini">${ks.map((k) => { const [a, b] = range[k], v = d[k]; const h = v == null ? 0 : 6 + 94 * (v - a) / (b - a || 1);
        return `<span><i><b style="height:${h.toFixed(1)}%"></b></i><em>${v == null ? '—' : Math.round(v)}</em>${OV_ABBR[k] || k}</span>`; }).join('')}</span></button>`).join('');
    const lb = top.slice(0, 12);
    let chart = '', list = '';
    const mn = ovFloor(lb);
    if (lb.length) {
      const mx = Math.ceil(Math.max(...lb.map((d) => d.avg)) / 5) * 5, rg = mx - mn || 5;
      const ticks = []; for (let t = mn; t <= mx; t += 5) ticks.push(t);
      chart = `<div class="ov-vc"><div class="ov-ax">${ticks.map((t) => `<span style="bottom:${((t - mn) / rg) * 100}%">${t}</span>`).join('')}</div><div class="ov-plot"><div class="ov-grid">${ticks.map((t) => `<i style="bottom:${((t - mn) / rg) * 100}%"></i>`).join('')}</div>` +
        [...lb].reverse().map((d) => `<div class="ov-col" style="--c:${d.tint}" data-tip="${esc(modelEffort(d))} · ${fmt2(d.avg)} · ${esc(priceText(d))}"><div class="ov-top"><b>${fmt2(d.avg)}</b><i style="height:${(((d.avg - mn) / rg) * 100).toFixed(1)}%"></i></div>` +
          `<div class="ov-foot">${iconHTML(d)}<em>${esc(d.effort === 'Medium' ? 'Med' : d.effort === 'Max-Ultra' ? 'Ultra' : (d.effort || ''))}</em><u>${esc(priceLabel(d))}</u></div><div class="ov-rot"><span>${esc(shortName(d))}</span></div></div>`).join('') + '</div></div>';
      list = `<ol class="ov-list">${lb.map((d, i) => `<li><span class="rk">${i + 1}</span>${iconHTML(d)}<span class="n"><b>${nm(d)}</b><em>${esc(d.effort || '')}</em></span><span class="v">${fmt2(d.avg)}</span></li>`).join('')}</ol>`;
    }
    const foot = [mn ? `Scale starts at ${mn} to separate the top ${lb.length}.` : '', legacyFootnote(lb) || ''].filter(Boolean).join(' ');
    const cats = ks.map((k) => { const w = bestPerModel(vis.filter((d) => d[k] != null).sort((a, b) => b[k] - a[k]))[0]; if (!w) return '';
      return `<button type="button" class="ov-cat" data-open="explorer/${k}/score"><span class="k">${OV_CAT[k] || k}</span><span class="w">${iconHTML(w)}<span class="t"><b>${nm(w)}</b> <em>${esc(w.effort || '')}</em></span></span><span class="s">${k === 're' ? fmt2(w[k]) : Math.round(w[k])}</span></button>`; }).join('');
    const val = vis.filter((d) => d.avg != null && d.avg >= 40 && d.price > 0).sort((a, b) => b.avg / b.price - a.avg / a.price).slice(0, 4)
      .map((d) => `<div class="ov-cat"><span class="w">${iconHTML(d)}<span class="t"><b>${nm(d)}</b> <em>${esc(d.effort || '')}</em></span></span><span class="s">${d.avg.toFixed(1)}</span><span class="p">${esc(priceLabel(d))}</span></div>`).join('');
    const eyebrow = `${esc(META.standard || '')}${META.updated ? ` · updated ${esc(shortDate(META.updated))}` : ''}`;
    return '<div class="ov">' +
      // the version line sits under the paragraph, so the headline starts level with the top of the three cards (user, 2026-12-09)
      `<section class="ov-hero"><div class="ov-hl"><h1>Game development, focused on creativity and game balancing</h1>` +
      `<p>Each model adds content and balance changes to 12 unpublished games, then is scored on coding, gamefeel, creativity and how well it judges other people's designs, across more than 70,000 tasks.</p><span class="ov-eyebrow">${eyebrow}</span></div>` +
      `<div class="ov-podium">${pod || '<p class="ov-empty">No model with every score is shown.</p>'}</div></section>` +
      `<div class="ov-cols"><section class="ov-card"><header><h2>Overall leaderboard</h2><span class="ov-links"><a data-open="embed/overall">Embed top 5</a><a data-open="explorer/overall/score">See every score →</a></span></header>` +
      `<div class="ov-desk">${chart}</div><div class="ov-mob">${list}</div>${foot ? `<p class="ov-fn">${esc(foot)}</p>` : ''}</section>` +
      `<div class="ov-stack"><section class="ov-card"><header><h2>Category leaders</h2></header>${cats}</section>` +
      (val ? `<section class="ov-card"><header><h2>Best value</h2><span class="ov-sub">score ≥ 40, most points per $</span></header>${val}</section>` : '') + '</div></div>' +
      `<h2 class="ov-more">More views <a data-open="views">See all views →</a></h2>${galleryStrip(hidden)}</div>`;
  });
}

/* ---------- quadrant views: Creativity vs Agentic Coding, Game Balance Judgment vs Agentic Coding ----------
   Outside benchmark scores (FrontierCode-AA 2.0, ARC-AGI-3, Terminal-Bench) come from data/external.csv, published numbers
   only (written by infographics/creativity-intelligence/export_external.py). A missing outside score on the agentic-coding axis
   is estimated here by least squares, the rule of infographics/creativity-intelligence/data.py: from the model's published
   outside scores, else from its Gamefeel Create/Debugging mean, training only on published scores. */
const AGENTIC_EXCLUDE = ['Space Bunny', 'gpt-6-auto (astra+luna)'];   // user, 2026-11-30: left out of the creativity chart
const EXT_KEYS = ['fc', 'arc', 'tb'];
const EXT_NAME = { fc: 'FrontierCode-AA 2.0', arc: 'ARC-AGI-3', tb: 'Terminal-Bench 4.1' };
const xnum = (v) => (v === '' || v == null ? null : Number(v));
function lstsq(X, y) {   // ordinary least squares with the intercept in column 0 (normal equations, Gaussian elimination)
  const k = X[0].length;
  const M = Array.from({ length: k }, (_, i) => [...Array.from({ length: k }, (_, j) => X.reduce((a, r) => a + r[i] * r[j], 0)), X.reduce((a, r, n) => a + r[i] * y[n], 0)]);
  for (let i = 0; i < k; i++) {
    let p = i; for (let r = i + 1; r < k; r++) if (Math.abs(M[r][i]) > Math.abs(M[p][i])) p = r;
    [M[i], M[p]] = [M[p], M[i]];
    for (let r = 0; r < k; r++) if (r !== i) { const f = M[r][i] / M[i][i]; M[r] = M[r].map((v, j) => v - f * M[i][j]); }
  }
  return M.map((row, i) => row[k] / M[i][i]);
}
const byModel = () => { const m = new Map(); DATA.forEach((d) => { if (!m.has(d.model)) m.set(d.model, []); m.get(d.model).push(d); }); return m; };
const maxOf = (rows, k) => { const v = rows.map((d) => d[k]).filter((x) => x != null); return v.length ? Math.max(...v) : null; };
const repRow = (rows) => rows.reduce((a, b) => ((b.avg ?? -1) > (a.avg ?? -1) ? b : a));   // icon, colour and id for a model's point

function agenticPoints() {
  const ext = new Map(EXTERNAL.filter((r) => r.fit_only !== 'yes').map((r) => [r.model, r]));
  const recs = [];
  for (const [m, rows] of byModel()) {
    if (AGENTIC_EXCLUDE.includes(m)) continue;
    const v = { create: maxOf(rows, 'create'), bugfix: maxOf(rows, 'bugfix'), gf: maxOf(rows, 'gamefeel'), ideas: maxOf(rows, 'ideas'), re: maxOf(rows, 're_combined') };
    if (Object.values(v).some((x) => x == null)) continue;
    const e = ext.get(m) || {};
    recs.push({ model: m, rows, rep: repRow(rows), ...v, cb: (v.create + v.bugfix) / 2, fc: xnum(e.fc), arc: xnum(e.arc), tb: xnum(e.tb) });
  }
  const pool = recs.map((r) => ({ ...r })).concat(EXTERNAL.filter((r) => r.fit_only === 'yes').map((r) => ({ fc: xnum(r.fc), arc: xnum(r.arc), tb: xnum(r.tb), cb: null })));
  recs.forEach((d) => {
    const have = EXT_KEYS.filter((k) => d[k] != null); d.est = EXT_KEYS.filter((k) => d[k] == null);
    d.est.forEach((t) => {
      const preds = have.length ? have : ['cb'];
      const train = pool.filter((p) => p[t] != null && preds.every((q) => p[q] != null));
      const c = lstsq(train.map((p) => [1, ...preds.map((q) => p[q])]), train.map((p) => p[t]));
      d[t] = Math.max(0, Math.min(100, c[0] + preds.reduce((a, q, i) => a + c[i + 1] * d[q], 0)));
    });
    d.x = (d.create + d.bugfix + d.fc + d.arc + d.tb) / 5; d.y = (d.gf + d.ideas + d.re) / 3;
    d.mark = !d.est.length ? '' : d.est.length === 3 ? '**' : '*';
    const sc = (k) => `${EXT_NAME[k]} ${d[k].toFixed(1)}${d.est.includes(k) ? ' (estimated)' : ''}`;
    d.tip = `${d.model} · agentic coding ${d.x.toFixed(1)}: Create ${d.create}, Debugging ${d.bugfix}, ${EXT_KEYS.map(sc).join(', ')} · creativity ${d.y.toFixed(1)}: Gamefeel ${d.gf}, Ideas ${d.ideas}, RE ${d.re.toFixed(2)}`;
  });
  return recs;
}
const TB_SRC = { tb41: '', aa41: '*', aa40: '‡' };
function balancePoints() {
  const pts = [];
  EXTERNAL.filter((r) => r.fit_only !== 'yes' && xnum(r.tb_re) != null).forEach((r) => {
    const rows = DATA.filter((d) => d.model === r.model && d.re_combined != null); if (!rows.length) return;
    const best = rows.reduce((a, b) => (b.re_combined > a.re_combined ? b : a));
    const legacy = !!best.reLegacy, x = xnum(r.tb_re);
    pts.push({ model: r.model, rows, rep: best, x, y: best.re_combined, mark: (legacy ? '†' : '') + (TB_SRC[r.tb_re_src] || ''),
      tip: `${r.model} · RE combined ${best.re_combined.toFixed(2)}${best.effort ? ` (${best.effort})` : ''}${legacy ? ', estimated from the older v1.5.1 run' : ''} · Terminal-Bench ${x}${r.tb_re_src === 'aa41' ? ' (Artificial Analysis run)' : r.tb_re_src === 'aa40' ? ' (4.0, Artificial Analysis run)' : ''}` });
  });
  return pts;
}
const QUAD_AXES = {
  agentic: { xmin: 0, xmax: 70, ymin: 0, ymax: 44, xticks: [0, 10, 20, 30, 40, 50, 60, 70], yticks: [0, 11, 22, 33, 44] },
  balanceLog: { xmin: -6, xmax: 76, ymin: 0, ymax: 28, ylog: 1.5, xticks: [0, 10, 20, 30, 40, 50, 60, 70], yticks: [0, 1, 2, 5, 10, 20] },
  balanceLin: { xmin: -6, xmax: 76, ymin: -1.5, ymax: 31.5, xticks: [0, 10, 20, 30, 40, 50, 60, 70], yticks: [0, 5, 10, 15, 20, 25, 30] },
};
function quadScale(ax, x0, y0, w, h) {   // data -> drawing coordinates; the RE axis can be ln(v + c), padded 4% at both ends
  const X = (v) => x0 + ((v - ax.xmin) / (ax.xmax - ax.xmin)) * w;
  if (!ax.ylog) return { X, Y: (v) => y0 + h - ((v - ax.ymin) / (ax.ymax - ax.ymin)) * h, midY: (ax.ymin + ax.ymax) / 2 };
  const f = (v) => Math.log(Math.max(v, 0) + ax.ylog);
  let lo = f(ax.ymin), hi = f(ax.ymax); const pad = (hi - lo) * 0.04; lo -= pad; hi += pad;
  return { X, Y: (v) => y0 + h - ((f(v) - lo) / (hi - lo)) * h, midY: Math.exp((lo + hi) / 2) - ax.ylog };
}
function quadFig(o) {
  const W = 1600, L = 150, PW = W - 2 * L, PH = 860;   // equal margins: the plot sits centred on the image (user, 2026-11-30)
  let s = frame(W, 10, o.title, o.exp ? o.lines.slice(0, 1) : o.lines);
  FRAME_INFO.keepCase = true;   // the card title keeps its capitals (Creativity vs Agentic Coding)
  const T = FRAME_INFO.y + 54;
  // an exported image carries its notes small at the bottom (user, 2026-11-30); on the site they sit under "How to read this chart"
  const notes = o.exp ? o.lines.slice(1).flatMap((t) => wrapText(t, 18, 500, W - 128)) : [];
  const H = T + PH + 150 + (notes.length ? 66 + notes.length * 27 : 0);
  s = s.replace('height="10"', `height="${H}"`);
  if (notes.length) {
    const ny = T + PH + 178;
    s += `<line x1="64" y1="${ny - 8}" x2="${W - 64}" y2="${ny - 8}" stroke="${C.track}" stroke-width="2"/>`;
    notes.forEach((t, i) => { s += `<text x="64" y="${ny + 26 + i * 27}" font-size="18" font-weight="500" fill="${C.soft}">${esc(t)}</text>`; });
  }
  const { X, Y, midY } = quadScale(o.axes, L, T, PW, PH);
  const cx = X((o.axes.xmin + o.axes.xmax) / 2), cy = T + PH / 2;
  s += '<defs><filter id="qsh" x="-30%" y="-30%" width="160%" height="170%"><feDropShadow dx="0" dy="2" stdDeviation="2.6" flood-color="#1b2434" flood-opacity=".16"/></filter></defs>';
  const obstacles = [];
  o.quads.forEach(([name, sub, col, c, flip]) => {
    const x0 = c[1] === 'r' ? cx : L, x1 = c[1] === 'r' ? L + PW : cx, y0 = c[0] === 't' ? T : cy, y1 = c[0] === 't' ? cy : T + PH;
    s += `<rect x="${x0}" y="${y0}" width="${x1 - x0}" height="${y1 - y0}" fill="${col}" fill-opacity=".055"/>`;
    const right = c[1] === 'r', lx = right ? L + PW - 22 : L + 22, anc = right ? 'end' : 'start';
    const ly = c[0] === 't' ? (flip ? cy - 58 : T + 46) : (flip ? cy + 46 : T + PH - 52);
    s += `<text x="${lx}" y="${ly}" text-anchor="${anc}" font-size="26" font-weight="800" letter-spacing="3" fill="${col}">${esc(name)}</text>`;
    s += `<text x="${lx}" y="${ly + 27}" text-anchor="${anc}" font-size="19" font-weight="600" fill="${C.soft}">${esc(sub)}</text>`;
    const w = Math.max(19 * name.length, 10.4 * sub.length) + 12; obstacles.push([right ? lx - w : lx, ly - 28, right ? lx : lx + w, ly + 34]);
  });
  o.axes.xticks.forEach((v) => { s += `<text x="${X(v)}" y="${T + PH + 36}" font-size="19" font-weight="700" text-anchor="middle" fill="${C.faint}">${v}</text>`; });
  o.axes.yticks.forEach((v) => { s += `<text x="${L - 16}" y="${Y(v) + 7}" font-size="19" font-weight="700" text-anchor="end" fill="${C.faint}">${v}</text>`; });
  s += `<line x1="${cx}" y1="${T}" x2="${cx}" y2="${T + PH}" stroke="${C.faint}" stroke-width="2.5" stroke-dasharray="9 8"/><line x1="${L}" y1="${cy}" x2="${L + PW}" y2="${cy}" stroke="${C.faint}" stroke-width="2.5" stroke-dasharray="9 8"/>`;
  s += `<rect x="${L}" y="${T}" width="${PW}" height="${PH}" rx="6" fill="none" stroke="${C.track}" stroke-width="2"/>`;
  s += `<text x="${L + PW / 2}" y="${T + PH + 86}" text-anchor="middle" font-size="21" font-weight="800" letter-spacing="4" fill="${C.ink}">${esc(o.xlab)}</text>`;
  s += `<text x="${L + PW / 2}" y="${T + PH + 118}" text-anchor="middle" font-size="19" font-weight="500" fill="${C.soft}">${esc(o.xsub)}</text>`;
  s += `<text transform="translate(${L - 92} ${T + PH / 2}) rotate(-90)" text-anchor="middle" font-size="21" font-weight="800" letter-spacing="4" fill="${C.ink}">${esc(o.ylab)}</text>`;
  s += `<text transform="translate(${L - 64} ${T + PH / 2}) rotate(-90)" text-anchor="middle" font-size="19" font-weight="500" fill="${C.soft}">${esc(o.ysub)}</text>`;
  const pts = o.pts.map((p) => ({ ...p, tx: X(p.x), ty: Y(p.y) }));
  if (!pts.length) return { W, H, body: s + emptyNote(W, T + PH / 2, 'No model is shown. Tick one in the model list.') };
  // icons that would overlap are pushed apart and kept inside the plot; a dot marks each exact value
  const R = 22, GAP = 2 * R + 5;
  pts.forEach((p) => { p.px = p.tx; p.py = p.ty; });
  for (let it = 0; it < 300; it++) {
    let moved = false;
    for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) {
      const a = pts[i], b = pts[j], dx = b.px - a.px, dy = b.py - a.py, d = Math.hypot(dx, dy) || 0.01;
      if (d < GAP) { const push = (GAP - d) / 2, ux = dx / d, uy = dy / d; a.px -= ux * push; a.py -= uy * push; b.px += ux * push; b.py += uy * push; moved = true; }
    }
    pts.forEach((p) => {
      const nx = Math.min(Math.max(p.px, L + R + 4), L + PW - R - 4), ny = Math.min(Math.max(p.py, T + R + 4), T + PH - R - 4);
      if (nx !== p.px || ny !== p.py) { p.px = nx; p.py = ny; moved = true; }
    });
    if (!moved) break;
  }
  // names: beside their own icon when that cannot be read as another icon's; else further out with a leader line
  const boxes = pts.map((p) => [p.px - R - 3, p.py - R - 3, p.px + R + 3, p.py + R + 3]).concat(obstacles);
  const hit = (b) => boxes.some((q) => !(b[2] < q[0] || b[0] > q[2] || b[3] < q[1] || b[1] > q[3])) || b[0] < L + 5 || b[2] > L + PW - 5 || b[1] < T + 5 || b[3] > T + PH - 5;
  const boxDist = (b, x, y) => Math.hypot(Math.max(b[0] - x, 0, x - b[2]), Math.max(b[1] - y, 0, y - b[3]));
  const ambiguous = (b, p) => { const own = boxDist(b, p.px, p.py); return pts.some((q) => q !== p && boxDist(b, q.px, q.py) < own + 8); };
  const labels = [];
  const crosses = (p, b) => {
    const ex = Math.min(Math.max(p.px, b[0]), b[2]), ey = Math.min(Math.max(p.py, b[1]), b[3]);
    for (let i = 1; i < 13; i++) {
      const t = i / 13, sx = p.px + (ex - p.px) * t, sy = p.py + (ey - p.py) * t;
      if (pts.some((q) => q !== p && Math.hypot(sx - q.px, sy - q.py) < R + 4)) return true;
      if (labels.some((l) => sx > l.b[0] - 3 && sx < l.b[2] + 3 && sy > l.b[1] - 3 && sy < l.b[3] + 3)) return true;
    }
    return false;
  };
  const near = [[R + 8, 0, 'start'], [-R - 8, 0, 'end'], [0, -R - 11, 'middle'], [0, R + 22, 'middle'], [R + 5, -R + 2, 'start'], [R + 5, R - 2, 'start'],
    [-R - 5, -R + 2, 'end'], [-R - 5, R - 2, 'end'], [R + 8, -16, 'start'], [R + 8, 16, 'start'], [-R - 8, -16, 'end'], [-R - 8, 16, 'end']];
  const far = [];
  [54, 76, 102, 136, 176].forEach((rad) => { for (let k = 0; k < 16; k++) { const a = (k * Math.PI) / 8, dx = rad * Math.cos(a), dy = -rad * Math.sin(a); far.push([dx, dy, dx > 10 ? 'start' : dx < -10 ? 'end' : 'middle']); } });
  const crowd = (p) => pts.filter((q) => Math.hypot(q.px - p.px, q.py - p.py) < 150).length;
  [...pts].sort((a, b) => crowd(b) - crowd(a)).forEach((p) => {
    const w = 9.6 * p.model.length + 11 * p.mark.length + 6;
    const box = ([dx, dy, anc]) => { const x0 = p.px + dx - (anc === 'end' ? w : anc === 'middle' ? w / 2 : 0); return [x0, p.py + dy - 12, x0 + w, p.py + dy + 8]; };
    const pick = near.find((c) => !hit(box(c)) && !ambiguous(box(c), p)) || far.find((c) => !hit(box(c)) && !crosses(p, box(c)))
      || far.find((c) => !hit(box(c))) || near.find((c) => !hit(box(c))) || far[far.length - 1];
    const b = box(pick); boxes.push(b); labels.push({ p, c: pick, b });
  });
  let dots = '', leaders = '', icons = '', names = '';
  pts.forEach((p) => {
    if (Math.hypot(p.px - p.tx, p.py - p.ty) > 3) dots += `<line x1="${p.tx.toFixed(1)}" y1="${p.ty.toFixed(1)}" x2="${p.px.toFixed(1)}" y2="${p.py.toFixed(1)}" stroke="${p.rep.tint}" stroke-width="2"/><circle cx="${p.tx.toFixed(1)}" cy="${p.ty.toFixed(1)}" r="4" fill="${p.rep.tint}"/>`;
  });
  labels.forEach(({ p, c, b }) => {
    if (Math.hypot(c[0], c[1]) > 49) {
      const ex = Math.min(Math.max(p.px, b[0]), b[2]), ey = Math.min(Math.max(p.py, b[1]), b[3]), d = Math.hypot(ex - p.px, ey - p.py) || 1;
      leaders += `<line x1="${(p.px + ((ex - p.px) / d) * (R + 2)).toFixed(1)}" y1="${(p.py + ((ey - p.py) / d) * (R + 2)).toFixed(1)}" x2="${ex.toFixed(1)}" y2="${ey.toFixed(1)}" stroke="${C.faint}" stroke-width="1.6"/>`;
    }
    names += `<text x="${(p.px + c[0]).toFixed(1)}" y="${(p.py + c[1] + 6).toFixed(1)}" text-anchor="${c[2]}" font-size="17" font-weight="700" fill="${C.ink}" stroke="#ffffff" stroke-width="5" stroke-linejoin="round" paint-order="stroke">${esc(p.model)}${p.mark ? `<tspan fill="#e58a00">${esc(p.mark)}</tspan>` : ''}</text>`;
  });
  pts.forEach((p) => {
    icons += `<g data-m="${esc(p.rep.id)}" data-tip="${esc(p.tip)}"><rect x="${(p.px - R).toFixed(1)}" y="${(p.py - R).toFixed(1)}" width="${2 * R}" height="${2 * R}" rx="13" fill="#ffffff" stroke="#e3e8f1" stroke-width="1.5" filter="url(#qsh)"/>` +
      iconSvg(p.rep, +(p.px - 15).toFixed(1), +(p.py - 15).toFixed(1), 30) + '</g>';
  });
  return { W, H, body: s + dots + leaders + icons + names, midY };
}
const visibleOnly = (pts, hidden) => pts.filter((p) => p.rows.some((d) => !hidden.has(d.id)));
function agenticFig(hidden, exp = false) {
  const pts = visibleOnly(agenticPoints(), hidden);
  const n1 = pts.filter((p) => p.mark === '*').length, n2 = pts.filter((p) => p.mark === '**').length;
  return quadFig({
    title: 'Creativity vs Agentic Coding',
    exp, lines: [`Gamefeel creativity against five agentic coding benchmarks. ${pts.length} models${exp ? '' : '; hover one for every score behind it'}.`,
      'Creativity is the mean of the Gamefeel Benchmark Gamefeel, Ideas and RE (combined) scores.',
      'Agentic coding is the mean of five: Gamefeel Create, Gamefeel Debugging, FrontierCode-AA 2.0, ARC-AGI-3 and Terminal-Bench 4.1.',
      `* (${n1}) One or two of the three outside scores are not published: estimated by least squares from the ones that are.`,
      `** (${n2}) None of the three is published: all estimated from the Gamefeel Create/Debugging mean. Read these as rough positions.`,
      'Each model once, at its best score per benchmark across effort levels. Lines at the middle of each axis (35 and 22).',
      'Sources, Nov 2026: FrontierCode-AA 2.0, Artificial Analysis via Klu / BenchLeader. ARC-AGI-3, arcprize.org (Standard).',
      `Terminal-Bench 4.1, BenchLM / Snorkel (agent harnesses).${exp ? '' : ' Hover a model for every score behind its position.'}`],
    axes: QUAD_AXES.agentic, pts,
    quads: [['VISIONARIES', 'smart and creative', '#2f6df0', 'tr', true], ['DREAMERS', 'creative, less capable', '#9b51e0', 'tl'],
      ['TECHNICIANS', 'capable, less creative', '#16874b', 'br'], ['NOT THERE YET', 'neither, for now', '#7c8799', 'bl']],
    xlab: 'AGENTIC CODING →', xsub: '⅕ Gamefeel Create + ⅕ Gamefeel Debugging + ⅕ FrontierCode-AA 2.0 + ⅕ ARC-AGI-3 + ⅕ Terminal-Bench 4.1',
    ylab: 'CREATIVITY →', ysub: '⅓ Gamefeel + ⅓ Ideas + ⅓ RE (Gamefeel Benchmark)',
  });
}
function balanceFig(hidden, log = true, exp = false) {
  const pts = visibleOnly(balancePoints(), hidden);
  const ax = log ? QUAD_AXES.balanceLog : QUAD_AXES.balanceLin, mid = quadScale(ax, 0, 0, 1, 1).midY;
  return quadFig({
    title: 'Game Balance Judgment vs Agentic Coding',
    exp, lines: [`How well a model judges game balance proposals (Gamefeel RE) against Terminal-Bench 4.1. ${pts.length} models.`,
      `RE is each model's best RE combined across effort levels; † that best score is estimated from the older v1.5.1 run.`,
      'Terminal-Bench 4.1 is the BenchLM / Snorkel leaderboard (agent harnesses), best result per model.',
      '* Not on that leaderboard: Artificial Analysis\'s own 4.1 run. Stepfun Step 5 uses the "Step 5 Preview" result.',
      '‡ No 4.1 result: Artificial Analysis\'s 4.0 run. GPT-6.1 and 6.2 RE come from the semi-private RE subset.',
      log ? `RE axis on a gentle log scale, ln(RE + 1.5). Lines at the middle of each axis: Terminal-Bench 35, RE about ${mid.toFixed(1)}.`
        : `RE axis linear. Lines at the middle of each axis: Terminal-Bench 35, RE ${mid}.`],
    axes: ax, pts,
    quads: [['ALL-ROUNDERS', 'good judges, strong agents', '#2f6df0', 'tr', log], ['BALANCE CRITICS', 'good judges, weaker agents', '#9b51e0', 'tl'],
      ['AGENTS', 'strong agents, weak judges', '#16874b', 'br'], ['NOT THERE YET', 'neither, for now', '#7c8799', 'bl']],
    xlab: 'TERMINAL-BENCH 4.1 →', xsub: '% of agentic terminal tasks solved (best result per model)',
    ylab: 'GAMEFEEL RE →', ysub: `Reverse-evaluation: how well a model judges game balance proposals${log ? ' (log scale)' : ''}`,
  });
}
function quadMini(pts, ax) {   // gallery preview: the four quadrants and a dot per model in its lab's colour
  if (!pts.length) return '';
  const { X, Y } = quadScale(ax, 8, 6, 224, 80);
  const cx = X((ax.xmin + ax.xmax) / 2), cy = 46;
  return `<svg class="msc" viewBox="0 0 240 92"><rect x="${cx}" y="6" width="${232 - cx}" height="40" fill="#2f6df0" fill-opacity=".08"/><rect x="8" y="6" width="${cx - 8}" height="40" fill="#9b51e0" fill-opacity=".07"/>` +
    `<rect x="${cx}" y="46" width="${232 - cx}" height="40" fill="#16874b" fill-opacity=".07"/><rect x="8" y="46" width="${cx - 8}" height="40" fill="#7c8799" fill-opacity=".06"/>` +
    `<path d="M${cx} 6V86M8 ${cy}H232" stroke="${C.faint}" stroke-width="1" stroke-dasharray="3 3"/>` +
    pts.map((p) => `<circle cx="${X(p.x).toFixed(1)}" cy="${Y(p.y).toFixed(1)}" r="3.4" fill="${p.rep.tint}"/>`).join('') + '</svg>';
}
/* ---------- More views: one gallery of every extra chart; a card opens its view, "← More views" comes back ---------- */
const GALLERY = [
  ['Model comparisons', ['agentic', 'balance', 'general']],
  ['Tables', ['glance', 'ledger']],   // the heatmap and the Ledger: every number, in rows
  ['Reverse evaluation', ['rehelp', 'released', 'explorer/re/score/blind-hard-human', 'explorer/re/score/blind-extra-hard', 'extrahard']],
  ['Benchmark difficulty', ['aeci', 'aeci/method', 'aeci/update']],   // the RE Blind Hard AECI estimate, three infographics
  ['Cost, size and speed', ['explorer/overall/p2p', 'explorer/overall/size', 'speed/tps', 'effort']],
  ['Over time', ['progress']],
];
function galleryCards(hidden) {
  const tiles = Object.fromEntries(tilesHTML(hidden, true).map((t) => [t.go, t]));
  tiles.agentic = { go: 'agentic', title: 'Creativity vs Agentic Coding', sub: 'Gamefeel creativity against agentic coding benchmarks', body: quadMini(visibleOnly(agenticPoints(), hidden), QUAD_AXES.agentic) };
  tiles.balance = { go: 'balance', title: 'Game Balance Judgment vs Agentic Coding', sub: 'Gamefeel RE against Terminal-Bench 4.1', body: quadMini(visibleOnly(balancePoints(), hidden), QUAD_AXES.balanceLog) };
  tiles.extrahard = { go: 'extrahard', title: 'How Blind Extra Hard is scored', sub: 'Worst of 2 and an unfairly hard formula', body: '<p class="xh-f mini"><span class="xh-frac"><span>separation × eAUC</span><span>max(1, 2 × MAE)</span></span><span>× L2.5</span></p><p class="tnote">For every card, the worse of two runs counts</p>' };
  tiles.aeci = { go: 'aeci', title: 'Blind Hard on the AECI scale', sub: 'Estimated difficulty against Anthropic’s chart', body: aeciMiniLadder() };
  tiles['aeci/method'] = { go: 'aeci/method', title: 'How the difficulty was estimated', sub: '37 results, a custom slope, 4,000 simulations', body: aeciMiniCurve() };
  tiles['aeci/update'] = { go: 'aeci/update', title: 'What changed in the 14 December update', sub: '37 results, custom slope, v1.5.1 ×0.75', body: aeciMiniUpdate() };
  return tiles;
}
const cardHTML = (t) => `<button type="button" class="tile" data-open="${t.go}"><span class="th"><b>${esc(t.title)}</b><span class="arrow">↗</span></span><small>${esc(t.sub)}</small><div class="tb">${t.body}</div></button>`;
function galleryHTML(hidden) {
  const tiles = galleryCards(hidden);
  return '<div class="gal"><header class="gal-head"><h1>More views</h1><p>Every extra chart, and the full ledger, in one place. Pick one to open it; the <b>← More views</b> button above each chart brings you back here.</p></header>' +
    GALLERY.map(([group, keys]) => { const cards = keys.filter((k) => tiles[k]).map((k) => cardHTML(tiles[k])).join(''); return cards ? `<section class="gal-g"><h2>${esc(group)}</h2><div class="tiles">${cards}</div></section>` : ''; }).join('') + '</div>';
}
function galleryStrip(hidden) {   // the Overview's More views: the same cards, without the group headings
  const tiles = galleryCards(hidden);
  // the Overview keeps its twelve chart cards (three full rows); the Ledger and the three AECI infographics are one click away on the More views page
  return `<div class="tiles">${GALLERY.flatMap(([, keys]) => keys).filter((k) => tiles[k] && k !== 'ledger' && !k.startsWith('aeci') && k !== 'extrahard' && k !== 'explorer/re/score/blind-extra-hard').map((k) => cardHTML(tiles[k])).join('')}</div>`;
}

/* ---------- method / how it works page ---------- */
function methodHTML() {
  return `<div class="method-wrap">
    <section class="method-sec" id="method-re">
      <img class="method-img" src="assets/how-re-works.png" alt="How Reverse-Evaluation (RE) Works" />
    </section>
    <section class="method-sec" id="method-visuals">
      <img class="method-img" src="assets/visuals-example-typecast.png" alt="Visuals Subsection Example: Typecast across 6 AI models" />
    </section>
  </div>`;
}

/* ---------- How RE Blind Extra Hard is scored (user, 2026-12-12): a page under More views; the chart itself is in the Explorer ---------- */
function extraHardHTML(hidden) {
  const top = (d) => Math.max(d.xhRun1, d.xhRun2), rows = DATA.filter((d) => !hidden.has(d.id) && d.re_extra_hard != null).sort((a, b) => b.re_extra_hard - a.re_extra_hard || top(b) - top(a));
  const max = Math.max(HUMAN_PAIR_EXTRA_HARD.v, ...rows.map(top), ...rows.map((d) => d.re_extra_hard));
  const bar = (label, v, colour, main, text) => `<div class="xh-b${main ? ' main' : ''}"><span>${label}</span><span class="xh-t"><i style="width:${Math.max(0.6, (v / max) * 100).toFixed(1)}%;background:${colour}"></i></span><b>${text}</b></div>`;
  const human = { v: HUMAN_PAIR_EXTRA_HARD.v, html: `<li class="xh-row"><div class="xh-n"><b>2x 120 IQ human gamers</b><small>two different people, counted as one score</small></div><div>${bar('Worst of 2', HUMAN_PAIR_EXTRA_HARD.v, HUMAN_PAIR_EXTRA_HARD.color, true, '~0.28%')}</div></li>` };
  const list = [...rows.map((d) => ({ v: d.re_extra_hard, html: `<li class="xh-row" data-m="${esc(d.id)}"><div class="xh-n">${nameCell(d)}</div>` +
    `<div>${bar('Worst of 2', d.re_extra_hard, d.tint, true, fmtXh(d))}${d.xhEst ? '<small class="xh-est">Partial, missing sections estimated</small>' : bar('Run 1 alone', d.xhRun1, 'var(--ink-faint)', false, fmt3(d.xhRun1)) + bar('Run 2 alone', d.xhRun2, 'var(--ink-faint)', false, fmt3(d.xhRun2))}</div></li>` })), human].sort((a, b) => b.v - a.v).map((r) => r.html).join('');
  const term = (t, d) => `<div><dt>${t}</dt><dd>${d}</dd></div>`;
  return `<div class="xh">
    <section class="card"><h2>How Blind Extra Hard is scored <span class="xh-tag">Experimental</span></h2>
      <p class="sub">This one is unfair on purpose. A model has to judge the cards twice, and only its worse answer on each card counts. Scores close to 0 are expected, also for strong models. <button type="button" class="xh-link" data-goto="explorer/re/score/blind-extra-hard">Open the chart</button></p>
      <p class="xh-f" role="math" aria-label="Score equals separation times e A U C, divided by the larger of 1 and 2 times M A E, times L 2.5"><span>Score =</span><span class="xh-frac"><span>separation × eAUC</span><span>max(1, 2 × MAE)</span></span><span>× L2.5</span></p>
      <dl class="xh-dl">${term('Separation', 'How far apart the model puts good cards (6 and up) and bad cards, as a share of the real gap. 0 means it cannot tell them apart.')}${term('eAUC', 'How often a good card gets a higher rating than a bad one, rescaled so that guessing is 0 and perfect order is 1.')}${term('MAE', 'The average miss in points. Blind Hard divides by its square root; here the score is divided by twice the whole miss.')}${term('L2.5', 'Accuracy out of 100 that punishes big misses much more than small ones.')}</dl>
      <p class="foot">If the separation or eAUC is below 0, the score is 0. A perfect judge scores 100. This score is not part of RE combined or Overall.</p></section>
    <section class="card"><h2>Worst of 2</h2>
      <p class="sub">The model rates every card in two independent runs that cannot see each other. For each card, the rating further from the true one is kept and the better one is thrown away. All the numbers in the formula come from the kept ratings.</p>
      <div class="xh-ex"><div><small>True rating</small><b>7.5</b><em>made-up example</em></div><div><small>Run 1</small><b>7.1</b><em>misses by 0.4</em></div><div class="on"><small>Run 2</small><b>5.8</b><em>misses by 1.7, counts</em></div></div>
      <p class="foot">If both runs miss by the same amount, the rating that hurts the score more is kept.</p></section>
    <section class="card"><h2>Why it is unfairly hard</h2>
      <ul class="xh-why"><li><b>One good run is not enough.</b> A lucky rating never helps, because only the worse of the two answers is used.</li><li><b>Same cards as Blind Hard.</b> It uses items rated by hand by the game’s designers.</li><li><b>Misses cost more.</b> Being 2 points off on average divides the score by 4. On Blind Hard it divides by about 1.4.</li><li><b>Ratings have one decimal.</b> A model answers 6.3 or 7.8, not just 6 or 8.</li><li><b>People find it hard too.</b> Two different 120 IQ gamers, counted together as one score, get about 0.28%.</li></ul></section>
    <section class="card"><h2>What worst of 2 does to a score</h2>
      <p class="sub">The grey bars score each run alone with the same formula. Only the top bar is the result.</p>
      <ol class="xh-list">${list}</ol></section>
  </div>`;
}

/* ---------- Blind Hard on the AECI scale (user, 2026-12-11) ----------
   Three infographics: where GameFeel V1.5.3 RE Blind Hard would sit on Anthropic's AECI difficulty scale, how that was
   estimated, and what changed in the 14 December update. They are images (assets/aeci-*.webp, drawn at 1600px, saved at 2x); the numbers are an outside estimate,
   not an Anthropic or Epoch value. The gallery cards below are small static drawings of the same results. */
const AECI_POST = 'https://kodasdream.github.io/personal/newsletter/re-blind-hard-on-the-aeci-scale/';
function aeciHTML() {
  return `<div class="method-wrap aeci-wrap">
    <section class="method-sec" id="aeci-estimate">
      <a href="assets/aeci-blind-hard.webp" target="_blank" rel="noopener" title="Open full size"><img class="method-img" src="assets/aeci-blind-hard.webp" width="1600" height="1637" alt="GameFeel V1.5.3 RE Blind Hard on Anthropic’s AECI difficulty scale: an estimated 200.3 (50% range 193 to 211, 90% range 185 to 260), above every benchmark on Anthropic’s chart. The hardest plotted are an unnamed long-context benchmark at 199, an unnamed life-sciences benchmark at 198 and an unnamed AI-research benchmark at 190. A 120-IQ human familiar with video games scores about 2% on Blind Hard; the best single model 11.1%." /></a>
    </section>
    <section class="method-sec" id="aeci-method">
      <a href="assets/aeci-method.webp" target="_blank" rel="noopener" title="Open full size"><img class="method-img" src="assets/aeci-method.webp" width="1600" height="2363" alt="How the difficulty was estimated: Epoch’s logistic item-response model, score = sigma(alpha times (C minus D)); 37 GameFeel results from 35 models with a known ECI; a custom slope fitted from the results; horizontal 1σ ECI error bars for the unreleased Opus-Next and Sonnet-next estimates; the 11 v1.5.1 results at 0.75 confidence; 4,000 simulated draws weighted at 5% likelihood; and a shift of +1.5 to +11 onto Anthropic’s AECI scale. Weighted median 200.3 AECI." /></a>
    </section>
    <section class="method-sec" id="aeci-update">
      <a href="assets/aeci-update.webp" target="_blank" rel="noopener" title="Open full size"><img class="method-img" src="assets/aeci-update.webp" width="1600" height="1880" alt="The 14 December 2026 update: 37 results from 35 models. Eleven results were added or newly counted: both Opus-Next checkpoints, six Sonnet-next checkpoints, DeepSeek-V4.1-Flash-1214 and the two additional Fable-5.2 runs; all three Fable-5.2 results now count. The logistic method scores a model as sigma(alpha times (C minus D)); 4,000 draws resample the results, fit the slope and difficulty, weight each draw at 5% likelihood, and add an AECI offset. The unreleased Opus-Next and Sonnet-next ECI estimates carry a 1σ error of 5 ECI points, the 11 v1.5.1 results count at 0.75 confidence, and the weighted median is 200.3 AECI, close to the previous 199.75." /></a>
    </section>
    <p class="aeci-note">An estimate from current results, not an Anthropic or Epoch value. ECI data: Epoch AI, CC BY 4.0. The write-up is in the <a href="${AECI_POST}">newsletter</a>.</p>
  </div>`;
}
// gallery card: the hardest benchmarks on Anthropic's chart, each a mark on one AECI scale (175 to 225); Blind Hard shows its 50% range
function aeciMiniLadder() {
  const lo = 175, hi = 225, at = (v) => (((v - lo) / (hi - lo)) * 100).toFixed(1);
  const mark = (v, c) => `<i style="left:calc(${at(v)}% - 2px);width:4px;background:${c}"></i>`;
  const row = (name, v, val, hl) => `<li><span class="mn"><b${hl ? ' style="color:var(--azure)"' : ''}>${name}</b></span><span class="db">` +
    (hl ? `<i style="left:${at(193)}%;width:${(at(211) - at(193)).toFixed(1)}%;background:var(--azure);opacity:.3"></i>${mark(v, 'var(--azure)')}` : mark(v, 'var(--ink-faint)')) + `</span><em>${val}</em></li>`;
  return `<ol class="mini">${row('RE Blind Hard', 200.3, '≈200.3', true)}${row('Long context (unnamed)', 199, '199')}${row('Life sciences (unnamed)', 198, '198')}` +
    `${row('AI research (unnamed)', 190, '190')}${row('Remote Labor Index', 183, '183')}</ol><p class="tnote">AECI · the blue bar is the estimate’s 50% range</p>`;
}
// gallery card: the logistic curve at the median slope, with the 37 measured results (Epoch ECI, RE Blind Hard %) in its bottom corner
const AECI_PTS = [[175,11.14],[175,9.56],[172.9,7.13],[172.9,5.54],[172.9,3.68],[172,2.32],[172,2.2],[172,1.71],[172,1.0],[172,0.94],[172,0.86],[171.9,2.66],[171.6,6.32],[171.4,2.8],[169,1.6],[168.9,4.66],[168.3,3.41],[168.3,0.67],[168.1,0.54],[167.1,1.3],[166.3,6.74],[166.3,2.42],[166.3,1.85],[161.9,1.46],[161.7,0],[161.6,0.45],[160.9,0],[160.1,1.43],[159.8,0.09],[159.4,1.79],[159.2,0.94],[158.2,0.54],[158.1,0],[156.4,0.01],[152.6,0.09],[151.7,0.3],[150.8,0]];
function aeciMiniCurve() {
  const X = (c) => 10 + ((c - 145) / 90) * 220, Y = (p) => 80 - (p / 100) * 72, D = 194.9, a = 0.139;
  let path = '';
  for (let c = 145; c <= 235; c += 1.5) path += `${path ? 'L' : 'M'}${X(c).toFixed(1)} ${Y(100 / (1 + Math.exp(-a * (c - D)))).toFixed(1)}`;
  return `<svg class="msc" viewBox="0 0 240 92" role="img" aria-label="A logistic curve rising from 0 to 100%, crossing 50% at the benchmark’s difficulty; all 37 measured results sit near 0% in the bottom-left corner">` +
    `<path d="M10 80H230" stroke="var(--track)" stroke-width="1.5"/><path d="M10 ${Y(50)}H230M${X(D).toFixed(1)} ${Y(50)}V80" stroke="var(--ink-faint)" stroke-width="1" stroke-dasharray="3 3"/>` +
    `<path d="${path}" fill="none" stroke="var(--azure)" stroke-width="2" stroke-linecap="round"/>` +
    AECI_PTS.map(([c, p]) => `<circle cx="${X(c).toFixed(1)}" cy="${Y(p).toFixed(1)}" r="2.6" fill="var(--azure)" fill-opacity=".55"/>`).join('') +
    `<text x="230" y="${Y(50) + 12}" text-anchor="end" font-size="9" font-weight="700" fill="var(--ink-soft)">50% score = difficulty</text></svg>` +
    '<p class="tnote">All 37 results score 11.1% or less; the slope is fitted from them</p>';
}
function aeciMiniUpdate() {
  return `<svg class="msc" viewBox="0 0 240 92" role="img" aria-label="The 14 December update adds 11 results, fits the slope, gives the unreleased Opus-Next and Sonnet-next ECI estimates 5-point error bars, weights the 11 v1.5.1 results at 0.75 confidence and weights the fit at 5%. The weighted median is 200.3 AECI.">` +
    `<text x="8" y="18" font-size="9.5" font-weight="800" letter-spacing=".12em" fill="var(--ink-faint)">14 DECEMBER UPDATE</text>` +
    `<text x="8" y="42" font-size="18" font-weight="800" fill="var(--ink)">26 → 37 results</text>` +
    `<text x="8" y="60" font-size="11.5" font-weight="700" fill="var(--ink-soft)">borrowed slope → fitted</text>` +
    `<text x="8" y="78" font-size="12" font-weight="700" fill="var(--ink-soft)">199.75 → 200.3 AECI</text></svg>` +
    '<p class="tnote">37 results · 35 models · 1σ = 5 ECI</p>';
}

/* ---------- app state ---------- */
const TABS_KEYS = TABS.map((t) => t[0]);
const TOP3 = () => DATA.filter((d) => d.complete).sort((a, b) => b.avg - a.avg).slice(0, 3).map((d) => d.id);
const state = {
  tab: 'overview', scope: 'overall', mode: 'score', metric: 'tps', reView: 'combined', reLook: 'classic', methodSec: '', aeciSec: '',
  sort: { key: 'avg', dir: -1 }, hidden: new Set(), prof: new Set(), spot: null, labFilter: 'all',
  openOnly: false, hideUnrel: false, q: '', reLog: true,
  gsort: { key: 'avg', dir: -1 }, hsort: { key: 'gain', dir: -1 }, rsort: { key: 'gap', dir: -1 }, rmode: 'pts', asort: { key: 'gap', dir: -1 }, emetric: 'avg', gmetric: 'avg',
  cw: null, cgap: false, cmax: '',
  model: '', modelEffort: '', cmpA: '', cmpB: '',   // model page (family and effort slugs) and head to head (two entry slugs)
  emb: { scope: 'overall', theme: 'auto', open: false, unrel: true, title: true },   // embed builder
  ppFull: false,   // the price or size chart is full screen (not kept in the address)
};

/* The open-weights switch hides every closed (or unflagged) model in every view, on top of the ticks in the model list. */
/* The header search does the same for every model whose name, effort or lab does not match. */
const viewHidden = () => {
  const out = state.openOnly ? new Set([...state.hidden, ...DATA.filter((d) => !d.openWeights).map((d) => d.id)]) : new Set(state.hidden);
  if (state.hideUnrel) DATA.forEach((d) => { if (d.unreleased) out.add(d.id); });
  const q = state.q.trim().toLowerCase();
  if (q) DATA.forEach((d) => { if (!`${d.model} ${d.effort} ${d.lab}`.toLowerCase().includes(q)) out.add(d.id); });
  return out;
};
function buildCurrent() {
  const phone = isPhone();
  const hidden = viewHidden();
  if (state.tab === 'overview') return { html: overviewHTML(hidden) };
  if (state.tab === 'views') return { html: galleryHTML(hidden) };
  if (state.tab === 'models' || PAGE_KEYS.includes(state.tab)) return { html: pageHTML(state.tab) };   // extras.js
  if (state.tab === 'profiles') return { html: profilesHTML() };   // extras.js: the radar, the picked models and score by score (radarFig stays for the image export)
  if (phone && state.tab === 'explorer' && state.mode === 'score') return { html: rankListHTML(state.scope, hidden) };
  switch (state.tab) {
    case 'glance': return { html: glanceHTML(state.gsort, hidden) };
    case 'rehelp': return { html: reHelpHTML(state.hsort, hidden) };
    case 'released': return { html: releasedHTML(state.rsort, hidden, state.rmode) };
    case 'effort': return { html: effortHTML(state.emetric, hidden) };
    case 'general': return { html: generalHTML(state.gmetric, state.asort, hidden) };
    case 'progress': return { html: progressHTML(hidden) };
    case 'agentic': return agenticFig(hidden);
    case 'balance': return balanceFig(hidden, state.reLog);
    case 'overview': return overviewFig(hidden);
    case 'explorer': return state.mode === 'score' ? (state.scope === 're' && state.reLook === 'board' ? reBoardFig(hidden)
      : state.scope === 're' && state.reView === 'blind-hard-human' ? reBlindHardHumanFig(hidden)
      : scoresFig(state.scope, hidden))
      : state.mode === 'size' ? sizeFig(state.scope, hidden, ppLayout()) : ppFig(state.scope, hidden, ppLayout());
    case 'profiles': return radarFig([...state.prof], hidden);
    case 'speed': return speedFig(state.metric, hidden);
    case 'ledger': return ledgerFig(state.sort, hidden);
    case 'method': return { html: methodHTML() };
    case 'aeci': return { html: aeciHTML() };
    case 'extrahard': return { html: extraHardHTML(hidden) };
    case 'custom': return { html: customHTML(hidden) };
    default: return overviewFig(hidden);
  }
}
// controls toolbar: the explorer's score picker in groups, chart type with icons, the open-weights switch on the right
const SCOPE_GROUPS = [[null, ['overall']], ['Coding', ['create', 'bugfix']], [null, ['gamefeel']], ['Creativity', ['ideas', 'visuals', 'audio']], [null, ['re']]];
const SCOPE_BTN = { overall: 'Overall', create: 'Create', bugfix: 'Debugging', gamefeel: 'Gamefeel', ideas: 'Ideas', visuals: 'Visuals', audio: 'Audio', re: 'Gamefeel · RE' };
const MODES = [['score', 'Scores', 'Scores, as columns'], ['p2p', 'Price', 'Price to performance'], ['size', 'Size', 'Size to performance (open-weight models)']];
const MODE_ICON = {
  score: '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="1.5" y="8.5" width="3" height="6" rx="1"/><rect x="6.5" y="5" width="3" height="9.5" rx="1"/><rect x="11.5" y="1.5" width="3" height="13" rx="1"/></svg>',
  p2p: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 13 7 7.5 14 3" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="2.5" cy="12.5" r="1.9"/><circle cx="7" cy="7.5" r="1.9"/><circle cx="13.5" cy="3.5" r="1.9"/><circle cx="11" cy="11.5" r="1.5" opacity=".45"/></svg>',
  size: '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="5.5" cy="10" r="4"/><circle cx="12" cy="5" r="2.6" opacity=".55"/></svg>',
};
function subControlsHTML() {   // a second row inside the toolbar, only in the explorer's RE section
  if (state.tab !== 'explorer' || state.scope !== 're') return '';
  const rm = activeReMode();
  const views = activeReViews();
  if (views.length <= 1 && rm !== 'v152') return '';
  const hasBoard = rm === 'v152';
  const board = hasBoard && state.mode === 'score' && state.reLook === 'board';
  return `<div class="tb-sub">${board ? '' : `<span class="sub-g"><span class="seg-cap">RE score</span><span class="subtabs" role="group" aria-label="RE score view">${views.map((v) =>
    `<button type="button" data-review="${v}" class="${state.reView === v ? 'on' : ''}" aria-pressed="${state.reView === v}" title="${esc(RE_TIP[v])}">${RE_LABEL[v].replace(' (experimental)', '')}</button>`).join('')}</span></span>`}` +
    (hasBoard && state.mode === 'score' ? `<span class="sub-g look"><span class="seg-cap">Look</span><span class="subtabs" role="group" aria-label="RE look">${[['classic', 'Classic', 'One RE score at a time, as columns'], ['board', 'Board', 'RE combined split into its five parts, with every part ranked']].map(([k, l, t]) =>
      `<button type="button" data-relook="${k}" class="${state.reLook === k ? 'on' : ''}" aria-pressed="${state.reLook === k}" title="${t}">${l}</button>`).join('')}</span></span>` : '') + '</div>';
}
function controlsHTML() {
  switch (state.tab) {
    case 'overview':
      return '<span class="slim-cap">Overview</span>';
    case 'explorer':
      // the score to show, grouped the way the benchmark is built (Coding and Creativity have two and three parts), then the chart type
      return `<div class="scopes" role="group" aria-label="Score">${SCOPE_GROUPS.map(([cap, ks]) => `<div class="sg${cap ? ' cap' : ''}">${cap ? `<span class="sgc">${cap}</span>` : ''}<div class="sgb">${ks.map((k) =>
        `<button type="button" data-scope="${k}" class="${state.scope === k ? 'on' : ''}" aria-pressed="${state.scope === k}" title="${esc(SCOPE_LABEL[k])}">${SCOPE_BTN[k]}</button>`).join('')}</div></div>`).join('')}</div>` +
        `<div class="modes" role="group" aria-label="Chart type">${MODES.map(([k, l, t]) => `<button type="button" data-mode="${k}" class="${state.mode === k ? 'on' : ''}" aria-pressed="${state.mode === k}" title="${t}">${MODE_ICON[k]}<span>${l}</span></button>`).join('')}</div>` +
        (state.scope === 'overall' || state.scope === 're' ? `<button type="button" class="chip plain gf-emb-chip" data-gf-embed="${state.scope}" title="Embed the top 5 of this score on your own page"><span aria-hidden="true">&lt;/&gt;</span> Embed top 5</button>` : '');
    case 'profiles':   // the models are picked on the page itself now (extras.js)
      return '<span class="slim-cap"><span class="desk-only">Profiles · score shapes</span><span class="mob-only">Profiles</span></span>';
    case 'speed':
      return `<div class="modes" role="group" aria-label="Speed measure"><button type="button" data-metric="tps" class="${state.metric === 'tps' ? 'on' : ''}" aria-pressed="${state.metric === 'tps'}">Tokens per second</button><button type="button" data-metric="min" class="${state.metric === 'min' ? 'on' : ''}" aria-pressed="${state.metric === 'min'}">Minutes per task</button></div>`;
    case 'ledger':   // opened from More views: the same way back as the other extra views
      return '<button type="button" class="crumb-btn" data-goto="views" title="Back to every extra chart"><span class="crumb-k">← More views</span><span class="crumb-sep">·</span><span>Ledger</span></button>' +
        '<span class="slim-cap"><span class="desk-only">click any column heading to sort</span></span>';
    case 'method':
      return '<span class="crumb">Methodology</span><span class="crumb-sub">How Reverse-Evaluation and Visuals are scored</span>';
    case 'views':
      return '<span class="slim-cap">More views</span>';
    case 'custom':
      return '<span class="slim-cap"><span class="desk-only">Custom benchmark · your own weights</span><span class="mob-only">Custom</span></span>';
    case 'glance': case 'rehelp': case 'released': case 'effort': case 'general': case 'progress': case 'agentic': case 'balance': case 'aeci': case 'extrahard':
      return `<button type="button" class="crumb-btn" data-goto="views" title="Back to every extra chart"><span class="crumb-k">← More views</span><span class="crumb-sep">·</span><span>${esc(EXTRA.find((e) => e[0] === state.tab)[1])}</span></button>` +
        (state.tab === 'balance' ? `<div class="modes" role="group" aria-label="RE scale"><span class="seg-cap">RE scale</span>${[['1', 'Log'], ['0', 'Linear']].map(([v, l]) => `<button type="button" data-relog="${v}" class="${String(+state.reLog) === v ? 'on' : ''}" aria-pressed="${String(+state.reLog) === v}">${l}</button>`).join('')}</div>` : '');
    case 'models': case 'model': case 'compare': case 'embed':
      return pageControlsHTML(state.tab);   // extras.js
    default: return '';
  }
}

const LAB_BUCKETS = [
  ['all', 'All', () => true],
  ['google', 'Google', (d) => /google|deepmind/i.test(d.lab)],
  ['anthropic', 'Anthropic', (d) => /anthropic/i.test(d.lab)],
  ['openai', 'OpenAI', (d) => /openai/i.test(d.lab)],
  ['alibaba', 'Alibaba', (d) => /alibaba|qwen/i.test(d.lab)],
  ['deepseek', 'DeepSeek', (d) => /deepseek/i.test(d.lab)],
  ['other', 'Other', (d) => !/google|deepmind|anthropic|openai|alibaba|qwen|deepseek/i.test(d.lab)],
];
function sidebarFilteredList() {
  const q = $('#q').value.trim().toLowerCase();
  const bucket = LAB_BUCKETS.find(([k]) => k === state.labFilter) || LAB_BUCKETS[0];
  return DATA.filter((d) => bucket[2](d) && (!q || `${d.model} ${d.effort} ${d.lab}`.toLowerCase().includes(q)));
}
function applySpot() {
  document.querySelectorAll('#stage [data-m]').forEach((el) => {
    el.style.opacity = !state.spot || el.dataset.m === state.spot ? '' : '0.16';
  });
}
function renderSidebar() {
  const pillsEl = $('#labPills');
  if (pillsEl) {
    pillsEl.innerHTML = LAB_BUCKETS.map(([k, l, fn]) => {
      const cnt = k === 'all' ? DATA.length : DATA.filter(fn).length;
      if (k !== 'all' && cnt === 0) return '';
      const on = state.labFilter === k;
      return `<button type="button" data-lab="${k}" class="${on ? 'on' : ''}" aria-pressed="${on}">${k === 'all' ? `All (${cnt})` : esc(l)}</button>`;
    }).join('');
  }
  const list = sidebarFilteredList();
  // one card per model, best overall first; its reasoning-effort levels are toggles inside it
  const groups = new Map();
  list.forEach((d) => { if (!groups.has(d.model)) groups.set(d.model, []); groups.get(d.model).push(d); });
  const best = (g) => Math.max(...g.map((d) => (d.complete ? d.avg : -1)));
  const ordered = [...groups.values()].map((g) => g.sort((a, b) => (EFFORT_ORDER[b.effort] ?? -1) - (EFFORT_ORDER[a.effort] ?? -1))).sort((a, b) => best(b) - best(a));
  $('#modelList').innerHTML = ordered.map((g) => {
    const nOn = g.filter((d) => !state.hidden.has(d.id)).length;
    const st = nOn === g.length ? 'all' : nOn ? 'some' : 'none';
    const top = g.reduce((a, b) => ((b.complete ? b.avg : -1) > (a.complete ? a.avg : -1) ? b : a));
    return `<div class="mgrp ${st}" data-row="${esc(top.id)}" style="--c:${top.tint}">` +
      `<button type="button" class="mg-main" data-hide-group="${esc(g[0].model)}" aria-pressed="${st !== 'none'}" title="${st === 'all' ? 'Hide' : 'Show'} every effort level">` +
      `<span class="mg-box" aria-hidden="true"></span>${iconHTML(top)}<span class="mtxt"><b>${esc(g[0].model)}</b><small>${esc(top.lab)}</small></span>` +
      `<span class="mavg${top.complete ? '' : ' is-part'}">${top.complete ? top.avg.toFixed(2) : 'partial'}</span></button>` +
      `<div class="mg-eff">${g.map((d) => { const on = !state.hidden.has(d.id);
        return `<button type="button" class="ef${on ? ' on' : ''}" data-hide="${esc(d.id)}" data-row="${esc(d.id)}" aria-pressed="${on}" title="${esc(modelEffort(d))}${d.complete ? ` · ${d.avg.toFixed(2)}` : ' · partial run'}">${esc(d.effort || 'Default')}${d.complete ? `<i>${d.avg.toFixed(1)}</i>` : ''}</button>`; }).join('')}</div></div>`;
  }).join('') || '<div class="side-foot">No model matches that filter.</div>';
  $('#shown').textContent = `${DATA.length - viewHidden().size} / ${DATA.length} shown${state.openOnly ? ' · open' : ''}${state.hideUnrel ? ' · released' : ''}`;
}
function render() {
  // the RE view toggle applies to the explorer's RE section only; every other tab and view uses combined
  RE_VIEW = state.tab === 'explorer' && state.scope === 're' ? state.reView : 'combined';
  const hlTab = state.tab === 'model' || state.tab === 'compare' ? 'models' : state.tab;   // a model page and head to head sit under the Models tab
  document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === hlTab));
  const isProf = false;   // the Profiles chip picker moved onto the page; its toolbar is slim like the other pages'
  const isSlim = state.tab === 'overview' || state.tab === 'ledger' || state.tab === 'views' || state.tab === 'custom' || state.tab === 'models' || state.tab === 'profiles' || PAGE_KEYS.includes(state.tab);
  const sideCtrl = state.tab === 'method'
    ? `<div class="modes" role="group" aria-label="Jump to section"><button type="button" data-msec="re" class="${state.methodSec !== 'visuals' ? 'on' : ''}">Reverse-Evaluation</button><button type="button" data-msec="visuals" class="${state.methodSec === 'visuals' ? 'on' : ''}">Visuals</button></div>`
    : state.tab === 'aeci'   // three images: the model filters do not apply, so the side holds the jump between them
    ? `<div class="modes" role="group" aria-label="Jump to section">${[['estimate', 'Estimate'], ['method', 'Method'], ['update', 'Update']].map(([k, l]) => { const on = (state.aeciSec || 'estimate') === k; return `<button type="button" data-asec="${k}" class="${on ? 'on' : ''}" aria-pressed="${on}">${l}</button>`; }).join('')}</div>`
    : PAGE_KEYS.includes(state.tab) ? '' : `<button type="button" class="oswitch" role="switch" aria-checked="${state.openOnly}" data-open-only="${state.openOnly ? '0' : '1'}" title="Show only models whose weights are published"><span>Open weights only</span><span class="knob" aria-hidden="true"></span></button>` +
      `<button type="button" class="oswitch" role="switch" aria-checked="${state.hideUnrel}" data-hide-unrel="${state.hideUnrel ? '0' : '1'}" title="Hide results of unreleased models: test builds and stealth models, drawn striped"><span>Hide unreleased</span><span class="knob" aria-hidden="true"></span></button>`;
  $('#controls').className = `controls tb${isProf ? ' is-profiles' : ''}${isSlim ? ' is-slim' : ''}`;
  $('#controls').innerHTML = `<div class="tb-main${isProf ? ' is-profiles' : ''}">${controlsHTML()}</div><div class="tb-side">${sideCtrl}</div>` + subControlsHTML();
  const sc = $('#controls .scopes'), on = sc && sc.querySelector('button.on');   // on a phone the score row scrolls: keep the chosen one in view
  if (on && sc.scrollWidth > sc.clientWidth) sc.scrollLeft = on.offsetLeft - (sc.clientWidth - on.offsetWidth) / 2;
  if (!fsView()) state.ppFull = false;   // full screen belongs to the price, size and bar chart views
  document.body.classList.toggle('pp-full', !!state.ppFull);
  const f = buildCurrent();
  const sentence = (t) => { const x = t.toLowerCase().replace(/\bre\b/g, 'RE').replace(/\bgci\b/g, 'GCI'); return x[0].toUpperCase() + x.slice(1); };
  const fi = FRAME_INFO, y0 = fi ? fi.y : 0;
  // Overall and RE charts: "Embed top 5" sits in the chart's own header (the toolbar chip stays only where there is no chart header)
  const embAct = !f.html && state.tab === 'explorer' && (state.scope === 'overall' || state.scope === 're') && !(state.scope === 're' && RE_VIEW === 'blind-extra-hard')
    ? `<button type="button" class="chead-act" data-gf-embed="${state.scope}" title="Embed the top 5 of this score on your own page"><span aria-hidden="true">&lt;/&gt;</span> Embed top 5</button>` : '';
  // price, size and bar charts: a full screen switch, as on the singularityindex.xyz Pareto page (Esc leaves it)
  const fsAct = !f.html && (f.pp || barView()) ? `<button type="button" class="chead-act pp-fs" data-pp-full aria-pressed="${!!state.ppFull}" title="${state.ppFull ? 'Leave full screen (Esc)' : 'Show this chart full screen'}">${state.ppFull ? PP_FS_OFF : PP_FS_ON}<b>${state.ppFull ? 'Exit' : 'Fullscreen'}</b></button>` : '';
  const xhAct = !f.html && state.tab === 'explorer' && state.scope === 're' && RE_VIEW === 'blind-extra-hard' ? '<button type="button" class="chead-act" data-goto="extrahard" title="The formula and the worst-of-2 rule">How it is scored</button>' : '';
  $('#controls').classList.toggle('emb-in-card', !!embAct);
  $('#stage').innerHTML = f.html ? `<div class="fig sections">${f.html}</div>`
    : `<div class="fig${f.wide ? ' wide' : ''}"><section class="card chart${f.pp ? ' pp-card' : ''}"><header class="chead">${fsAct || embAct || xhAct ? `<div class="chead-acts">${xhAct}${fsAct}${embAct}</div>` : ''}<h2>${esc(fi.keepCase ? fi.title : sentence(fi.title))}</h2><p>${esc(fi.lines[0] || '')}</p>` +
      (fi.lines.length > 1 ? `<details><summary>How to read this chart</summary>${fi.lines.slice(1).map((l) => `<p>${esc(l)}</p>`).join('')}</details>` : '') +
      `</header>${figSvgHTML(f, y0)}</section></div>`;
  if (!f.html) fitChartSvg($('#stage .card.chart > svg'), f, y0);
  renderMenu();
  gfAfterRender();   // extras.js: close the menu, page title, count-up and bar motion when the page changed
  if (state.tab === 'method' && state.methodSec) {
    const target = $(`#method-${state.methodSec}`);
    if (target) target.scrollIntoView({ behavior: 'auto', block: 'start' });
    else $('.main').scrollTop = 0;
  } else if (state.tab === 'aeci' && state.aeciSec) {
    const target = $(`#aeci-${state.aeciSec}`);
    if (target) target.scrollIntoView({ behavior: 'auto', block: 'start' });
    else $('.main').scrollTop = 0;
  } else {
    $('.main').scrollTop = 0;   // .main, not #stage, scrolls on a wide screen, so the toolbar scrolls away with the page (extras.css)
  }
  applySpot();
  renderSidebar();
  writeHash();
  fillTiles();
  ppFit();
}
/* A chart figure on the page: the title block is shown as the HTML header above, so the SVG starts just below it (y0). */
const figSvgHTML = (f, y0) => `<svg${f.pp ? ' class="ppsvg"' : ''} viewBox="0 ${y0} ${f.W} ${f.H - y0}" xmlns="http://www.w3.org/2000/svg">${f.body}</svg>`;
function fitChartSvg(svg, f, y0) {
  if (!svg) return;
  svg.querySelectorAll('.gf-xlogo').forEach((g) => g.remove());   // the logo is for exports; the page header has its own brand
  if (f.pp) {   // drawn with overflow visible (a hovered name may grow past the edge), so the title block's text and white sheet go;
    svg.querySelectorAll(':scope > text, :scope > rect').forEach((e) => e.remove());   // the chart itself stays below y0
    return;
  }
  // the crop sits just below the title block; a chart label that reaches above it (the radar's top axis) moves the crop up
  let top = y0;
  const above = [];
  svg.querySelectorAll('text').forEach((t) => { const bb = t.getBBox(); if (bb.y + bb.height > y0 + 2) { if (bb.y < top) top = bb.y; } else above.push(t); });
  if (top < y0) { above.forEach((t) => t.remove()); svg.setAttribute('viewBox', `0 ${top - 8} ${f.W} ${f.H - top + 8}`); }
}
/* Price and size charts are drawn at their real width (and in full screen at the height left on screen), so marks and names keep
   SI's pixel sizes. After a render, or when the chart's width changes, measure and redraw only the chart if the size moved. */
const PP_FS_ON = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 6V2h4M10 2h4v4M14 10v4h-4M6 14H2v-4"/></svg>';
const PP_FS_OFF = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 2v4H2M14 6h-4V2M10 14v-4h4M2 10h4v4"/></svg>';
let PP_FITTING = false;
function ppFit() {
  const svg = $('#stage .card.chart > svg.ppsvg');
  if (!svg || PP_FITTING) return;
  const r = svg.getBoundingClientRect(), w = Math.round(r.width);
  if (w < 50) return;
  const h = state.ppFull ? Math.max(360, Math.floor(innerHeight - r.top - 22)) : null;   // 22: the card's and the stage's bottom padding
  if (PP_BOX && PP_BOX.w === w && PP_BOX.h === h) return;
  PP_BOX = { w, h };
  PP_FITTING = true;
  try {
    const f = buildCurrent(), y0 = FRAME_INFO ? FRAME_INFO.y : 0;
    svg.outerHTML = figSvgHTML(f, y0);
    fitChartSvg($('#stage .card.chart > svg'), f, y0);
    applySpot();
  } finally { PP_FITTING = false; }
}
{
  let t = 0;
  new ResizeObserver(() => { if (ppView()) { clearTimeout(t); t = setTimeout(ppFit, 60); } }).observe($('#stage'));
  addEventListener('resize', () => { if (ppView() && state.ppFull) { clearTimeout(t); t = setTimeout(ppFit, 60); } });
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-pp-full]');
  if (b) { state.ppFull = !state.ppFull; render(); return; }
  // a tap on a point keeps it enlarged and named (on a phone a name with no room is hidden until then); a tap elsewhere lets go
  const n = e.target.closest('#stage .ppc .pp-node');
  document.querySelectorAll('#stage .ppc .pp-node.is-active').forEach((x) => { if (x !== n) x.classList.remove('is-active'); });
  if (n) n.classList.toggle('is-active');
  // its tooltip (price and score) too, under the point: a tap is not always followed by the mouse move that shows it
  const tp = $('#tip'), on = n && n.classList.contains('is-active');
  if (!on) { if (n || document.querySelector('#stage .ppc')) tp.style.opacity = 0; return; }
  const r = n.querySelector('.pp-ic').getBoundingClientRect();
  tp.textContent = n.dataset.tip; tp.style.opacity = 1;
  tp.style.left = Math.max(8, Math.min(r.left + r.width / 2 - tp.offsetWidth / 2, innerWidth - tp.offsetWidth - 8)) + 'px';
  tp.style.top = (r.bottom + 10 + tp.offsetHeight > innerHeight - 8 ? r.top - 10 - tp.offsetHeight : r.bottom + 10) + 'px';
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && state.ppFull) { state.ppFull = false; render(); } });
// a hovered point is drawn above its neighbours (as on SI)
$('#stage').addEventListener('pointerover', (e) => {
  const n = e.target.closest('.ppc .pp-node');
  if (n && n !== n.parentNode.lastElementChild) n.parentNode.appendChild(n);
});
/* Overview cards share a row height; reveal extra list rows one by one until the next one would make the card taller. */
function fillTiles() {
  document.querySelectorAll('#stage .tile').forEach((t) => {
    const ex = [...t.querySelectorAll('li[data-ex]')];
    ex.forEach((li) => li.classList.add('ex'));
    for (const li of ex) {
      const h = t.offsetHeight;
      li.classList.remove('ex');
      if (t.offsetHeight > h + 0.5 || t.scrollHeight > t.clientHeight + 1) { li.classList.add('ex'); break; }
    }
  });
}
let fillT = 0;
addEventListener('resize', () => { clearTimeout(fillT); fillT = setTimeout(fillTiles, 120); });
/* Page names people type (user, 2026-12-06: typing an unknown page left you on the current one, e.g. stuck on
   #general). Hashes are read case-insensitively, these aliases are understood, and anything else opens Overview. */
const HASH_ALIAS = { '': 'overview', home: 'overview', start: 'overview', more: 'views', 'more-views': 'views', gallery: 'views',
  leaderboard: 'explorer', scores: 'explorer', charts: 'explorer', weights: 'custom', 'custom-weights': 'custom', methods: 'method', 'how-it-works': 'method',
  'extra-hard': 'explorer/re/score/blind-extra-hard', heatmap: 'glance', 'blind-vs-assisted': 'rehelp', 'blind-hard-aeci': 'aeci', difficulty: 'aeci', eci: 'aeci', progress: 'progress', 'general-capability': 'general', debugging: 'explorer/bugfix',
  browse: 'models', 'all-models': 'models', 'head-to-head': 'compare', h2h: 'compare', versus: 'compare', vs: 'compare', widget: 'embed', embeds: 'embed', 'embed-top-5': 'embed' };
function normHash(raw) {
  let parts = decodeURIComponent(raw).trim().toLowerCase().replace(/\s+/g, '-').split('/');
  const t = parts[0];
  if (HASH_ALIAS[t] != null) parts = [...HASH_ALIAS[t].split('/'), ...parts.slice(1)];
  else if (SCOPES.some(([k]) => k === t)) parts = ['explorer', ...parts];                        // #re, #overall, #gamefeel ...
  else if (/^re-/.test(t) && RE_VIEWS.includes(t.slice(3))) parts = ['explorer', 're', 'score', t.slice(3)];   // #re-blind, #re-blind-hard ...
  if (parts[0] === 'explorer' && parts[1] === 'debugging') parts[1] = 'bugfix';
  if (parts[0] === 'explorer' && parts[1] === 're' && parts[2] && RE_VIEWS.concat('board').includes(parts[2])) parts.splice(2, 0, 'score');
  return parts;
}
function readHash() {
  const [tab, a, b, c] = normHash(location.hash.slice(1));
  state.tab = TABS_KEYS.includes(tab) || EXTRA_KEYS.includes(tab) || PAGE_KEYS.includes(tab) ? tab : 'overview';   // an unknown page opens Overview, never the page you were on
  if (tab === 'model') { state.model = a || ''; state.modelEffort = b || ''; }          // model/<model>[/<effort>]
  if (tab === 'compare') { state.cmpA = a || ''; state.cmpB = b || ''; }                 // compare/<entry>/<entry>
  if (tab === 'embed' && SCOPES.some(([k]) => k === a)) state.emb.scope = a;             // embed/<score>
  if (tab === 'profiles' && a) state.profQ = a;                                          // profiles/<entry>,<entry>,… (extras.js reads it)
  if (tab === 'explorer') {
    if (SCOPES.some(([k]) => k === a)) state.scope = a;
    if (['score', 'p2p', 'size'].includes(b)) state.mode = b;
    if (a === 're') { state.reLook = c === 'board' ? 'board' : 'classic'; state.reView = RE_VIEWS.includes(c) ? c : 'combined'; }
  }
  if (tab === 'speed' && (a === 'min' || a === 'tps')) state.metric = a;
  if (tab === 'balance') state.reLog = a !== 'linear';
  if (tab === 'method') state.methodSec = (a === 're' || a === 'visuals') ? a : '';
  if (tab === 'aeci') state.aeciSec = ['method', 'update'].includes(a) ? a : '';          // aeci[/method] or aeci[/update]
  if (tab === 'custom') {   // custom/<weights in score order>/<fill gaps 0|1>/<max price>
    const ks = activeScoreKeys(), ws = String(a || '').split(',').map(Number);
    if (ws.length === ks.length && ws.every((v) => Number.isFinite(v) && v >= 0 && v <= CB_MAX)) state.cw = Object.fromEntries(ks.map((k, i) => [k, ws[i]]));
    state.cgap = b === '1';
    state.cmax = CB_PRICES.some(([v]) => v && v === c) ? c : '';
  }
}
function urlWithHash(h) {
  const qs = META.is_historical && META.standard ? `?v=${encodeURIComponent(META.standard)}` : '';
  return `${location.pathname}${qs}#${h}`;
}
function writeHash() {
  let h = state.tab;
  if (state.tab === 'explorer') {
    h += `/${state.scope}/${state.mode}`;
    if (state.scope === 're' && state.mode === 'score' && state.reLook === 'board' && activeReMode() === 'v152') h += '/board';
    else if (state.scope === 're' && state.reView !== 'combined' && activeReViews().includes(state.reView)) h += `/${state.reView}`;
  }
  if (state.tab === 'speed') h += `/${state.metric}`;
  if (state.tab === 'model' && state.model) h += `/${state.model}${state.modelEffort ? `/${state.modelEffort}` : ''}`;
  if (state.tab === 'compare' && state.cmpA && state.cmpB) h += `/${state.cmpA}/${state.cmpB}`;
  if (state.tab === 'embed') h += `/${state.emb.scope}`;
  if (state.tab === 'profiles' && window.profHash) { const p = profHash(); if (p) h += `/${p}`; }
  if (state.tab === 'balance' && !state.reLog) h += '/linear';
  if (state.tab === 'method' && state.methodSec) h += `/${state.methodSec}`;
  if (state.tab === 'aeci' && state.aeciSec) h += `/${state.aeciSec}`;
  if (state.tab === 'custom') {
    const w = cbWeights(), def = cbSame(w, cbOfficial());
    if (!def || state.cgap || state.cmax) h += `/${Object.values(w).map(cbWeightText).join(',')}/${state.cgap ? 1 : 0}${state.cmax ? `/${state.cmax}` : ''}`;
  }
  history.replaceState(null, '', urlWithHash(h));
}
function shortDate(s) {
  const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return String(s || '');
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${MON[Number(m[2]) - 1] || m[2]} ${Number(m[3])}`;
}
function updateMetaAndBanner() {
  const csvHref = (META.version_info && META.version_info.csv) || 'data/gamefeelbench.csv';
  $('#meta').innerHTML =
    `<a class="csv-btn" href="${esc(csvHref)}" download aria-label="CSV" title="Download ${esc(META.standard || 'benchmark')} data as CSV"><svg viewBox="0 0 14 14" aria-hidden="true"><path d="M7 2v7.2M4 6.6 7 9.6l3-3M2.5 11.8h9" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg><span class="csv-lbl">CSV</span></a>`;
  const vVal = $('#verVal');
  if (vVal && META.standard) {
    const isLat = !META.is_historical;
    vVal.innerHTML = isLat
      ? `${esc(META.standard)}<span class="ver-lat"> (latest)</span>`
      : esc(META.standard);
  }
  document.querySelectorAll('#verMenu .ver-opt').forEach((b) => {
    const on = b.dataset.ver === META.standard;
    b.classList.toggle('on', on);
    b.setAttribute('aria-selected', String(on));
  });
  document.body.classList.toggle('is-history', Boolean(META.is_historical));
  const ban = $('#verBanner');
  if (!ban) return;
  if (!META.is_historical || !META.version_info) {
    ban.hidden = true;
    ban.innerHTML = '';
    return;
  }
  const v = META.version_info;
  const fit = v.gci_fit || {};
  const scaleTxt = fit.ref === 'base'
    ? 'GCI base (1.00 × avg)'
    : `GCI scale: ${Number(fit.a).toFixed(3)} × avg ${fit.b >= 0 ? '+' : '−'} ${Math.abs(fit.b).toFixed(2)} (${fit.anchors} anchors, R² ${Number(fit.r2).toFixed(3)})`;
  const latest = (VERSIONS && VERSIONS.latest) || 'v1.5.4';
  ban.hidden = false;
  ban.innerHTML = `<span><b>Historical snapshot · ${esc(v.id)}</b> <span class="vb-meta">(${esc(v.date)} · ${v.entries} entries) — ${esc(v.summary)} ${esc(scaleTxt)}.</span></span>` +
    `<button type="button" data-switch-ver="${esc(latest)}">Back to ${esc(latest)} (latest)</button>`;
}
async function switchVersion(verId) {
  if (!VERSIONS || !VERSIONS.versions) return;
  const v = VERSIONS.versions.find((x) => x.id === verId);
  if (!v) return;
  let bundle = VERSION_CACHE.get(verId);
  if (!bundle) {
    $('#stage').innerHTML = `<div class="fig">${loaderHTML()}</div>`;   // the score-stack loader while the version's CSV loads
    let csvText;
    try { csvText = await fetchText(v.csv); } catch (err) { console.error(err); render(); return; }
    const rows = parseRows(csvText, LABS_MAP);
    const baseGci = (LATEST_BUNDLE && LATEST_BUNDLE.meta && LATEST_BUNDLE.meta.gci) || {};
    const meta = {
      updated: v.date,
      entries: rows.length,
      standard: v.id,
      score_keys: v.score_keys,
      re_weight: v.re_weight,
      re_mode: v.re_mode,
      is_historical: !v.is_latest,
      version_info: v,
      gci: { ...baseGci, standard: v.id, a: v.gci_fit.a, b: v.gci_fit.b, r2: v.gci_fit.r2, anchors: v.gci_fit.anchors },
      re_combined: v.is_latest && LATEST_BUNDLE ? LATEST_BUNDLE.meta.re_combined : null,
    };
    bundle = { rows, meta };
    VERSION_CACHE.set(verId, bundle);
  }
  DATA = bundle.rows;
  META = bundle.meta;
  deriveFields();
  const validIds = new Set(DATA.map((d) => d.id));
  // a model that is off by default stays off across versions, even through one that does not have it
  const offIds = new Set((LATEST_BUNDLE ? LATEST_BUNDLE.rows : []).filter(isDefaultOff).map((d) => d.id));
  state.hidden = new Set([...state.hidden].filter((id) => validIds.has(id) || offIds.has(id)));
  const keptProf = [...state.prof].filter((id) => validIds.has(id));
  state.prof = new Set(keptProf.length ? keptProf : TOP3());
  if (!activeReViews().includes(state.reView)) state.reView = 'combined';
  if (activeReMode() !== 'v152') state.reLook = 'classic';
  updateMetaAndBanner();
  render();
}
const toggle = (set, v) => (set.has(v) ? set.delete(v) : set.add(v));

/* ---------- events ---------- */
const TAB_ICON = {
  custom: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M4 5h12M4 10h12M4 15h12"/><circle cx="7" cy="5" r="1.9" fill="var(--card)"/><circle cx="13" cy="10" r="1.9" fill="var(--card)"/><circle cx="9" cy="15" r="1.9" fill="var(--card)"/></svg>',
  views: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round"><path d="M10 2.8 17.4 6.8 10 10.8 2.6 6.8Z"/><path d="M2.6 10.3 10 14.3 17.4 10.3"/><path d="M2.6 13.6 10 17.6 17.4 13.6"/></svg>',
  overview: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><rect x="3" y="3" width="5.8" height="5.8" rx="1.4"/><rect x="11.2" y="3" width="5.8" height="5.8" rx="1.4"/><rect x="3" y="11.2" width="5.8" height="5.8" rx="1.4"/><rect x="11.2" y="11.2" width="5.8" height="5.8" rx="1.4"/></svg>',
  explorer: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M5 16v-4.5M10 16V5M15 16V9.5"/></svg>',
  profiles: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><polygon points="10,2.8 17,7.8 14.3,16.2 5.7,16.2 3,7.8"/></svg>',
  speed: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M11 2.5 4.8 11h4.8l-.6 6.5L15.2 9h-4.8z"/></svg>',
  ledger: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M3.5 5.5h13M3.5 10h13M3.5 14.5h13"/></svg>',
  method: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 4.5h5a2 2 0 0 1 2 2v9.5a1.5 1.5 0 0 0-1.5-1.5h-5.5zM16.5 4.5h-5a2 2 0 0 0-2 2v9.5a1.5 1.5 0 0 1 1.5-1.5h5.5z"/></svg>',
};
const HEADER_TABS = ['overview', 'explorer', 'profiles', 'models', 'custom', 'views'];   // Speed and Method are in the ☰ menu (keys 4 and 6 still work); Ledger lives in More views (key 5 and #ledger still work); Models is key 9, Head to head key 0
TAB_ICON.models = '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round"><rect x="3" y="3.5" width="6" height="6" rx="1.6"/><rect x="11" y="3.5" width="6" height="6" rx="1.6"/><rect x="3" y="11.5" width="6" height="5" rx="1.6"/><path d="M11 14h6"/></svg>';
const HEADER_LABEL = { views: 'More' };   // user, 2026-11-30: the header says More; the menu and the page keep More views
$('#tabs').innerHTML = HEADER_TABS.map((k) => { const i = TABS_KEYS.indexOf(k), l = TABS[i][1];
  return `<button type="button" data-tab="${k}"><span class="tab-ico" aria-hidden="true">${TAB_ICON[k] || ''}</span><span class="tab-lbl">${HEADER_LABEL[k] || l}</span><kbd>${i + 1}</kbd></button>`; }).join('');
$('#tabs').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  state.tab = b.dataset.tab; render();
});
$('#controls').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  const ds = b.dataset;
  if (ds.openMenu) { e.stopPropagation(); setMenu(!CS.open); return; }
  if (ds.msec) { state.methodSec = ds.msec; render(); return; }
  if (ds.asec) { state.aeciSec = ['method', 'update'].includes(ds.asec) ? ds.asec : ''; render(); return; }
  if (ds.goto) { state.tab = ds.goto; render(); return; }
  if (ds.relog) { state.reLog = ds.relog === '1'; render(); return; }
  if (ds.scope) state.scope = ds.scope;
  else if (ds.mode) state.mode = ds.mode;
  else if (ds.review) state.reView = ds.review;
  else if (ds.relook) state.reLook = ds.relook;
  else if (ds.pscope) state.pscope = ds.pscope;
  else if (ds.openOnly) { state.openOnly = ds.openOnly === '1'; try { localStorage.setItem('gfOpenOnly', ds.openOnly); } catch (err) { /* private mode */ } }
  else if (ds.hideUnrel) { state.hideUnrel = ds.hideUnrel === '1'; try { localStorage.setItem('gfHideUnrel', ds.hideUnrel); } catch (err) { /* private mode */ } }
  else if (ds.metric) state.metric = ds.metric;
  else if (ds.prof) toggle(state.prof, ds.prof);
  else if (ds.act === 'top3') state.prof = new Set(TOP3());
  else return;
  render();
});
$('#stage').addEventListener('input', (e) => {
  const r = e.target.closest('[data-cw]');
  if (!r) return;
  state.cw = { ...cbWeights(), [r.dataset.cw]: Number(r.value) };
  cbRefresh();
});
$('#stage').addEventListener('change', (e) => {
  const sel = e.target.closest('[data-cmax]');
  if (!sel) return;
  state.cmax = sel.value; cbRefresh();
});
$('#stage').addEventListener('click', (e) => {
  const cp = e.target.closest('[data-cpreset]');
  if (cp) { const p = CB_PRESETS.find(([id]) => id === cp.dataset.cpreset); if (p) { state.cw = p[2](); syncCbSliders(); cbRefresh(); } return; }
  const cg = e.target.closest('[data-cgap]');
  if (cg) { state.cgap = cg.dataset.cgap === '1'; cg.setAttribute('aria-checked', String(state.cgap)); cg.dataset.cgap = state.cgap ? '0' : '1'; cbRefresh(); return; }
  const sv = e.target.closest('[data-switch-ver]');
  if (sv) { switchVersion(sv.dataset.switchVer); return; }
  const tile = e.target.closest('[data-open]');
  if (tile) {
    const go = () => { history.replaceState(null, '', urlWithHash(tile.dataset.open)); readHash(); render(); const f = $('#stage .fig'); if (f) f.style.viewTransitionName = 'hero'; };
    if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) { go(); return; }
    tile.style.viewTransitionName = 'hero';
    document.startViewTransition(go).finished.finally(() => { const f = $('#stage .fig'); if (f) f.style.viewTransitionName = ''; });
    return;
  }
  const b = e.target.closest('[data-gsort],[data-hsort],[data-rsort],[data-rmode],[data-asort],[data-emetric],[data-gmetric]');
  if (b) {
    const flip = (cur, k, textFirst) => (cur.key === k ? { key: k, dir: -cur.dir } : { key: k, dir: textFirst ? 1 : -1 });
    const ds = b.dataset;
    if (ds.gsort) state.gsort = flip(state.gsort, ds.gsort, ds.gsort === 'model');
    else if (ds.hsort) state.hsort = flip(state.hsort, ds.hsort, ds.hsort === 'model');
    else if (ds.rsort) state.rsort = flip(state.rsort, ds.rsort, ds.rsort === 'model');
    else if (ds.rmode) state.rmode = ds.rmode;
    else if (ds.asort) state.asort = flip(state.asort, ds.asort, ds.asort === 'model');
    else if (ds.emetric) state.emetric = ds.emetric;
    else if (ds.gmetric) state.gmetric = ds.gmetric;
    render(); return;
  }
  const h = e.target.closest('[data-sortkey]'); if (!h) return;
  const k = h.dataset.sortkey;
  state.sort = state.sort.key === k ? { key: k, dir: -state.sort.dir } : { key: k, dir: ['model', 'effort', 'basis'].includes(k) ? 1 : -1 };
  render();
});
$('#modelList').addEventListener('click', (e) => {
  const one = e.target.closest('[data-hide]');
  if (one) { toggle(state.hidden, one.dataset.hide); render(); return; }
  const grp = e.target.closest('[data-hide-group]'); if (!grp) return;
  const ids = DATA.filter((d) => d.model === grp.dataset.hideGroup).map((d) => d.id);
  if (ids.every((id) => !state.hidden.has(id))) ids.forEach((id) => state.hidden.add(id)); else ids.forEach((id) => state.hidden.delete(id));
  render();
});
$('#modelList').addEventListener('change', (e) => {
  const id = e.target.dataset.hide; if (!id) return;
  toggle(state.hidden, id); render();
});
$('#modelList').addEventListener('mouseover', (e) => {
  const r = e.target.closest('[data-row]'); const id = r ? r.dataset.row : null;
  if (id !== state.spot) { state.spot = id; applySpot(); }
});
$('#modelList').addEventListener('mouseleave', () => { state.spot = null; applySpot(); });
$('#q').addEventListener('input', renderSidebar);
$('#themeBtn').addEventListener('click', () => {
  const next = isDark() ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  try { localStorage.setItem('gfTheme', next); } catch (err) { /* private mode */ }
  DATA.forEach((d) => { d.tint = themedTint(d.tint0 ?? d.tint); });
  render();
});
$('#gq').addEventListener('input', (e) => { state.q = e.target.value; e.target.closest('.gsearch').classList.toggle('has-q', !!state.q); render(); });
$('#labPills').addEventListener('click', (e) => {
  const b = e.target.closest('[data-lab]'); if (!b) return;
  state.labFilter = b.dataset.lab;
  renderSidebar();
});
$('#showAll').addEventListener('click', () => {
  const list = sidebarFilteredList();
  if (list.length === DATA.length) state.hidden.clear();
  else list.forEach((d) => state.hidden.delete(d.id));
  render();
});
$('#hideAll').addEventListener('click', () => {
  const list = sidebarFilteredList();
  list.forEach((d) => state.hidden.add(d.id));
  render();
});
/* Collapsible model sidebar: give the charts the full width on demand (and start collapsed on small screens). */
const setSide = (show) => {
  $('#app').classList.toggle('no-side', !show);
  $('#sideToggle').setAttribute('aria-pressed', String(show));
};
$('#sideToggle').addEventListener('click', () => setSide($('#app').classList.contains('no-side')));
setSide(false);   // the model list starts collapsed; the Models button opens it
try { state.openOnly = localStorage.getItem('gfOpenOnly') === '1'; } catch (err) { /* private mode */ }
try { state.hideUnrel = localStorage.getItem('gfHideUnrel') === '1'; } catch (err) { /* private mode */ }
const tip = $('#tip');
$('#stage').addEventListener('mousemove', (e) => {
  const t = e.target.closest('[data-tip]');
  if (!t) { tip.style.opacity = 0; return; }
  tip.textContent = t.dataset.tip;
  tip.style.opacity = 1;
  tip.style.left = Math.max(8, Math.min(e.clientX + 18, innerWidth - tip.offsetWidth - 8)) + 'px';   // kept on screen (a phone is narrower than the tip's 460px)
  tip.style.top = (e.clientY + 18) + 'px';
});
$('#stage').addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') tip.style.opacity = 0; });   // a finger lifting off is no leave: a tapped tip stays
addEventListener('scroll', () => { tip.style.opacity = 0; }, { capture: true, passive: true });   // until the next tap or a scroll
/* ☰ menu: every section, the five tabs first, then the extra views */
/* ☰ menu: the main views; every extra chart sits behind the one More views entry (the gallery) */
const MENU_SUB = { views: 'Every extra chart, in one gallery', overview: 'Top models, leaderboard, every view', explorer: 'Scores, price and size by category', profiles: 'Seven scores as one shape per model', speed: 'Tokens per second, minutes per task', ledger: 'Every column for every entry', custom: 'Your own weights for each score', method: 'How RE and Visuals are scored' };
const sv = (d) => `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const EXTRA_ICON = {
  agentic: sv('<rect x="3" y="3" width="14" height="14" rx="2.5"/><path d="M10 3v14M3 10h14"/><circle cx="13.6" cy="6.4" r="1.3"/><circle cx="6.4" cy="13.4" r="1.3"/>'),
  balance: sv('<rect x="3" y="3" width="14" height="14" rx="2.5"/><path d="M10 3v14M3 10h14"/><circle cx="14" cy="6" r="1.3"/><circle cx="12.6" cy="13.2" r="1.3"/>'),
  glance: sv('<rect x="3" y="3" width="14" height="14" rx="2.5"/><path d="M3 8h14M3 12.5h14M8 3v14M12.5 3v14"/>'),
  rehelp: sv('<path d="M4 16V10M10 16V6M16 16V3"/><path d="M8 8l2-2 2 2"/>'),
  released: sv('<rect x="3" y="4" width="14" height="11" rx="2.5"/><path d="M3 8h14M7 15v2M13 15v2"/>'),
  effort: sv('<path d="M3.5 14a6.5 6.5 0 1 1 13 0"/><path d="M10 14l3.5-4"/>'),
  general: sv('<path d="M3 17h14M3 17V3"/><circle cx="7" cy="12" r="1.3"/><circle cx="11" cy="9" r="1.3"/><circle cx="15" cy="5.5" r="1.3"/>'),
  progress: sv('<path d="M3 15l4.5-4.5 3 3L17 6"/><path d="M13 6h4v4"/>'),
};
/* The menu is the command sheet in extras.js (user, 2026-12-09: variant A of the menu redesign). It lists the views in groups,
   previews the one you point at, and searches views and models together. These three hand over to it. */
function renderMenu() { csRender(); }
const setMenu = (open) => csSet(open);
const setVerMenu = (open) => { const m = $('#verMenu'), b = $('#verBtn'); if (!m || !b) return; m.hidden = !open; b.setAttribute('aria-expanded', String(open)); if (open) csSet(false); };
$('#menuBtn').addEventListener('click', (e) => { e.stopPropagation(); csSet(!CS.open); });
document.addEventListener('click', (e) => {
  const vm = $('#verMenu');
  if (vm && !vm.hidden && !e.target.closest('#verDrop')) setVerMenu(false);
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { setMenu(false); setVerMenu(false); return; }
  if (e.key === '/' && e.target.tagName !== 'INPUT' && !e.metaKey && !e.ctrlKey) { e.preventDefault(); (CS.open ? $('#csQ') : $('#gq')).focus(); return; }
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.metaKey || e.ctrlKey || e.altKey) return;
  const i = '123456789'.indexOf(e.key);   // 1-8 tabs, 9 Models, 0 Head to head (the extra views are in More views)
  if (i >= 0) { state.tab = i < TABS_KEYS.length ? TABS_KEYS[i] : EXTRA_KEYS[i - TABS_KEYS.length]; render(); }
  else if (e.key === '0') { state.tab = 'compare'; render(); }
});
let wasPhone = isPhone();
addEventListener('resize', () => { if (isPhone() !== wasPhone) { wasPhone = isPhone(); render(); } });
window.addEventListener('hashchange', () => { readHash(); render(); });

/* ---------- export hooks (used by export-figures.mjs; they ignore the visible filters) ---------- */
const EXPORTS = [
  { name: '01-overview', build: () => overviewFig(NONE) },
  { name: '02-profiles', build: () => radarFig(TOP3(), NONE) },
  { name: '03-speed-tokens', build: () => speedFig('tps', NONE) },
  { name: '04-speed-minutes', build: () => speedFig('min', NONE) },
  { name: '05-ledger', build: () => ledgerFig({ key: 'avg', dir: -1 }, NONE) },
  ...SCOPES.flatMap(([k]) => [
    { name: `scores-${k}`, build: () => (k === 're' ? reStackedFig() : scoresFig(k, NONE)) },
    { name: `price-performance-${k}`, build: () => ppFig(k, NONE) },
  ]),
  // the three RE sections also ship as separate images, alongside the stacked scores-re above
  { name: 'scores-re-blind', build: () => reSingleFig('blind') },
  { name: 'scores-re-assisted', build: () => reSingleFig('assisted') },
  { name: 'scores-re-released', build: () => reSingleFig('released') },
  { name: 'scores-re-combined', build: () => reSingleFig('combined') },
  { name: 'scores-re-blind-hard', build: () => reSingleFig('blind-hard') },
  { name: 'scores-re-blind-hard-human', build: () => reBlindHardHumanFig(NONE) },
  { name: 'scores-re-blind-extra-hard', build: () => reSingleFig('blind-extra-hard') },
  { name: 'scores-re-assisted-hard', build: () => reSingleFig('assisted-hard') },
  { name: 'scores-re-combined-hard', build: () => reSingleFig('combined-hard') },
  { name: 'scores-re-board', build: () => reBoardFig(NONE, true) },   // the opt-in board look, as an extra RE image
  { name: 'size-performance-overall', build: () => sizeFig('overall', NONE) },
  // the HTML views from the ☰ menu, all models, default sort
  { name: 'view-every-score-at-a-glance', build: () => ({ html: glanceHTML({ key: 'avg', dir: -1 }, NONE) }) },
  { name: 'view-re-blind-vs-assisted', build: () => ({ html: reHelpHTML({ key: 'gain', dir: -1 }, NONE) }) },
  { name: 'view-re-released-vs-unreleased', build: () => ({ html: releasedHTML({ key: 'gap', dir: -1 }, NONE) }) },
  { name: 'view-re-released-vs-unreleased-percent', build: () => ({ html: releasedHTML({ key: 'gap', dir: -1 }, NONE, 'pct') }) },
  { name: 'view-effort-overall', build: () => ({ html: effortHTML('avg', NONE) }) },
  { name: 'view-effort-re', build: () => ({ html: effortHTML('re', NONE) }) },
  { name: 'view-general-capability-overall', build: () => ({ html: generalHTML('avg', { key: 'gap', dir: -1 }, NONE) }) },
  { name: 'view-general-capability-re', build: () => ({ html: generalHTML('re', { key: 'gap', dir: -1 }, NONE) }) },
  { name: 'view-progress-gci', build: () => ({ html: progressHTML(NONE) }) },
  { name: 'view-creativity-vs-agentic-coding', build: () => agenticFig(NONE, true) },
  { name: 'view-balance-judgment-vs-agentic-coding', build: () => balanceFig(NONE, true, true) },
];
window.renderExport = (name) => {
  const e = EXPORTS.find((x) => x.name === name);
  if (!e) throw new Error('unknown export ' + name);
  const keepData = DATA, keepMeta = META;
  if (LATEST_BUNDLE && META.is_historical) { DATA = LATEST_BUNDLE.rows; META = LATEST_BUNDLE.meta; deriveFields(); }
  DATA = DATA.filter((d) => !isDefaultOff(d) || exportIncluded(d));
  RE_VIEW = 'combined';   // exports always use the combined RE score, whatever the explorer is showing
  const keepOpen = state.openOnly, keepUnrel = state.hideUnrel; state.openOnly = false; state.hideUnrel = false;   // exports always show every model (but the DEFAULT_OFF ones); unreleased ones striped
  const f = e.build();
  state.openOnly = keepOpen; state.hideUnrel = keepUnrel;
  DATA = keepData; META = keepMeta;
  if (f.html) {   // an HTML view: laid out at 1536 CSS px and zoomed 2x, so it is captured 6144 px wide like the rest
    $('#exportStage').style.width = '';
    $('#exportStage').innerHTML = `<div class="fig hexport">${f.html}</div>`;
    document.body.classList.add('exporting');
    return { W: 3072, H: Math.round($('#exportStage .fig').getBoundingClientRect().height) };
  }
  // a figure with exportScale k is laid out k times wider (the 2x2 RE export), so its parts keep full resolution
  const k = f.exportScale || 1;
  $('#exportStage').style.width = `${3072 * k}px`;
  $('#exportStage').innerHTML = `<div class="fig" style="width:${3072 * k}px"><svg viewBox="0 0 ${f.W} ${f.H}" xmlns="http://www.w3.org/2000/svg">${f.body}</svg></div>`;
  document.body.classList.add('exporting');
  return { W: f.W, H: f.H };
};

/* Start-up: load the data, then draw. window.EXPORTS is set only once the data is in, so the
   export script can wait for it. */
async function init() {
  try {
    // the bundled Ubuntu Sans loads alongside the data, so the charts measure their labels in the real font (never longer than 2.5s)
    const fontsIn = document.fonts ? Promise.race([Promise.all(['400 16px "Ubuntu Sans"', '800 16px "Ubuntu Sans"'].map((f) => document.fonts.load(f))), new Promise((r) => setTimeout(r, 2500))]).catch(() => {}) : null;
    ({ rows: DATA, icons: ICONS, labs: LABS_MAP, meta: META, versions: VERSIONS, external: EXTERNAL } = await loadData());
    await fontsIn;
  } catch (err) {
    console.error(err);
    $('#stage').innerHTML = `<div class="fig"><p class="notice">The data could not be loaded (${esc(err.message)}). ` +
      'Open the page from its web address, not as a local file. The README explains how to preview it.</p></div>';
    if (EMBED) embedError(err);
    return;
  }
  deriveFields();
  if (EMBED) { renderEmbed(); return; }   // ?embed=overall|re|...: only the top-5 widget (extras.js), no app
  if (VERSIONS && VERSIONS.versions) {
    const latestInfo = VERSIONS.versions.find((x) => x.is_latest);
    META.is_historical = false;
    if (latestInfo) META.version_info = latestInfo;
    LATEST_BUNDLE = { rows: DATA, meta: META };
    VERSION_CACHE.set(META.standard, LATEST_BUNDLE);
    const vBtn = $('#verBtn'), vMenu = $('#verMenu');
    if (vBtn && vMenu) {
      const chk = '<svg class="vo-chk" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5 6.5 11.5 12.5 4.8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
      vMenu.innerHTML = VERSIONS.versions.map((v) =>
        `<button type="button" class="ver-opt" role="option" data-ver="${esc(v.id)}" aria-selected="false">` +
        `<span class="vo-top"><span class="vo-id">${esc(v.id)}</span>${v.is_latest ? '<span class="vo-tag">Latest</span>' : ''}</span>` +
        `<span class="vo-sub">${esc(v.date)} · ${v.entries} entries</span>${chk}</button>`).join('');
      vBtn.addEventListener('click', (e) => { e.stopPropagation(); setVerMenu(vMenu.hidden); });
      vMenu.addEventListener('click', (e) => {
        const opt = e.target.closest('[data-ver]'); if (!opt) return;
        setVerMenu(false);
        if (opt.dataset.ver !== META.standard) switchVersion(opt.dataset.ver);
      });
    }
    const ban = $('#verBanner');
    if (ban) ban.addEventListener('click', (e) => { const b = e.target.closest('[data-switch-ver]'); if (b) switchVersion(b.dataset.switchVer); });
  } else {
    const vd = $('#verDrop'); if (vd) vd.style.display = 'none';
  }
  state.hidden = new Set(DATA.filter(isDefaultOff).map((d) => d.id));
  state.prof = new Set(TOP3());
  updateMetaAndBanner();
  window.EXPORTS = EXPORTS.map((e) => e.name);
  window.LABEL_STATS = LABEL_STATS;
  readHash();
  const reqVer = new URLSearchParams(location.search).get('v');
  if (reqVer && VERSIONS && VERSIONS.versions && VERSIONS.versions.some((x) => x.id === reqVer) && reqVer !== META.standard) {
    await switchVersion(reqVer);
    return;
  }
  render();
}
// extras.js (the menu, the model pages, the embed) is the next script on the page: start once both have run
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
