/* Mémo.ries : une page par jour, gardée sur l'appareil et rangée dans un dépôt GitHub privé. */
(() => {
'use strict';

/* ---------- constantes ---------- */
const KINDS = {
  journee:   { add: 'Ma journée',    short: 'Journée',   prompt: 'Raconte ta journée…' },
  ressenti:  { add: 'Un ressenti',   short: 'Ressenti',  prompt: 'Qu’est-ce que tu ressens, là, maintenant ?' },
  idee:      { add: 'Une idée',      short: 'Idée',      prompt: 'Note-la avant qu’elle file…' },
  reflexion: { add: 'Une réflexion', short: 'Réflexion', prompt: 'À quoi penses-tu ?' },
};
const KIND_ORDER = ['journee', 'ressenti', 'idee', 'reflexion'];
const THEMES = {
  iris:     { name: 'Iris',               sample: '17/12',   bar: '#000000' },
  musicien: { name: 'Carnet de musicien', sample: '8 DÉC.',  bar: '#1a1816' },
  papier:   { name: 'Carnet papier',      sample: '8 déc.',  bar: '#f4f3f9' },
  nuit:     { name: 'Studio de nuit',     sample: '08:12:26', bar: '#0a0c0f' },
  net:      { name: 'Minimal et net',     sample: '8 déc.',  bar: '#f7f7f8' },
};
const API = 'https://api.github.com';

/* ---------- petits outils ---------- */
const $ = (sel) => document.querySelector(sel);
const pad = (n) => String(n).padStart(2, '0');
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = () => iso(new Date());
const toDate = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (s, n) => { const d = toDate(s); d.setDate(d.getDate() + n); return iso(d); };
const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && iso(toDate(s)) === s;
const nowIso = () => new Date().toISOString();
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const norm = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const plural = (n, one, many) => `${n.toLocaleString('fr-FR')} ${n > 1 ? many : one}`;

const fLong = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const fWeekday = new Intl.DateTimeFormat('fr-FR', { weekday: 'long' });
const fDayMonth = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long' });
const fShort = new Intl.DateTimeFormat('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });
const fMonth = new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric' });
const fTime = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' });
const fDayShort = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' });

function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  if (props) for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k in el) el[k] = v;
    else el.setAttribute(k, v);
  }
  for (const kid of kids.flat()) {
    if (kid == null || kid === false) continue;
    el.append(kid.nodeType ? kid : document.createTextNode(kid));
  }
  return el;
}

const LS = {
  get(k, d) { try { const v = localStorage.getItem('journal.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('journal.' + k, JSON.stringify(v)); } catch { /* stockage refusé */ } },
};

/* ---------- réglages ---------- */
const cfg = Object.assign({ theme: 'iris', name: '', owner: '', repo: '', token: '', branch: '' }, LS.get('cfg', {}));
const saveCfg = () => LS.set('cfg', cfg);
if (cfg.look !== 2) { cfg.look = 2; cfg.theme = 'iris'; saveCfg(); }   // nouvelle présentation : proposée une fois, puis le choix est respecté
if (!THEMES[cfg.theme]) cfg.theme = 'iris';

/* ---------- stockage local (IndexedDB) ---------- */
const store = (() => {
  let dbp = null, dead = false;
  const open = () => dbp ??= new Promise((res, rej) => {
    const r = indexedDB.open('journal', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('days', { keyPath: 'date' });
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  const run = async (mode, fn) => {
    if (dead) return undefined;
    try {
      const db = await open();
      return await new Promise((res, rej) => {
        const t = db.transaction('days', mode);
        const q = fn(t.objectStore('days'));
        t.oncomplete = () => res(q.result);
        t.onerror = t.onabort = () => rej(t.error);
      });
    } catch (e) { dead = true; console.warn('Stockage local indisponible', e); return undefined; }
  };
  const plain = (d) => ({
    date: d.date, u: d.u, sha: d.sha || null, dirty: !!d.dirty, gone: d.gone || [],
    entries: d.entries.filter((e) => e.text.trim()).map((e) => ({ id: e.id, kind: e.kind, t: e.t, u: e.u, text: e.text })),
  });
  return {
    all: () => run('readonly', (s) => s.getAll()),
    put: (d) => run('readwrite', (s) => s.put(plain(d))),
    del: (date) => run('readwrite', (s) => s.delete(date)),
    get dead() { return dead; },
  };
})();

/* ---------- état ---------- */
const days = new Map();           // date → page
let cur = today();                // date affichée
let curDay = null;
let calY = 0, calM = 0;
let filterKind = 'tout', query = '', tocLimit = 120;

const blankDay = (date) => ({ date, u: '', entries: [], sha: null, dirty: false, gone: [] });
const hasContent = (d) => d.entries.some((e) => e.text.trim());
const writtenDates = () => [...days.values()].filter(hasContent).map((d) => d.date).sort();
function pageNo(date) {
  let n = 1;
  for (const d of days.values()) if (d.date < date && hasContent(d)) n++;
  return n;
}

/* ---------- format des fichiers (Markdown, un par jour) ---------- */
const pathOf = (date) => `pages/${date.slice(0, 4)}/${date}.md`;

function serialize(day) {
  const L = ['---', `date: ${day.date}`];
  L.push(`maj: ${day.u}`, '---', '', `# ${fLong.format(toDate(day.date))}`, '');
  for (const e of day.entries) {
    if (!e.text.trim()) continue;
    L.push(`<!-- note id=${e.id} genre=${e.kind} cree=${e.t} maj=${e.u} -->`, `## ${fTime.format(new Date(e.t))} · ${KINDS[e.kind].short}`, '', e.text.trim(), '');
  }
  return L.join('\n');
}

function parse(src, date) {
  src = src.replace(/\r\n/g, '\n');
  const day = blankDay(date);
  let body = src;
  const fm = /^---\n([\s\S]*?)\n---\n?/.exec(src);
  if (fm) {
    body = src.slice(fm[0].length);
    for (const line of fm[1].split('\n')) {
      const m = /^(\w+):\s*(.*)$/.exec(line);
      if (!m) continue;
      if (m[1] === 'maj') day.u = m[2].trim();
    }
  }
  const re = /^<!-- note (.*?) -->[ \t]*$/gm;
  const marks = [];
  for (let m; (m = re.exec(body));) marks.push({ at: m.index, end: re.lastIndex, attrs: m[1] });
  if (!marks.length) {
    // fichier écrit à la main, sans repères : tout le texte devient une note
    const text = body.replace(/^\s*# [^\n]*\n/, '').replace(/^\s*\*Tempo du jour[^\n]*\n/, '').trim();
    if (text) day.entries.push({ id: 'm' + date.replace(/-/g, ''), kind: 'journee', t: `${date}T12:00:00.000Z`, u: day.u || `${date}T12:00:00.000Z`, text });
  }
  marks.forEach((mk, i) => {
    const a = {};
    for (const part of mk.attrs.split(/\s+/)) { const k = part.indexOf('='); if (k > 0) a[part.slice(0, k)] = part.slice(k + 1); }
    let text = body.slice(mk.end, i + 1 < marks.length ? marks[i + 1].at : body.length);
    text = text.replace(/^\n*## [^\n]*\n?/, '').trim();
    if (!text) return;
    const t = a.cree || `${date}T12:00:00.000Z`;
    day.entries.push({ id: a.id || uid(), kind: KINDS[a.genre] ? a.genre : 'journee', t, u: a.maj || t, text });
  });
  if (!day.u) day.u = '1970-01-01T00:00:00.000Z';
  return day;
}

/* Fusionne une version venue d'ailleurs dans la page locale, sans jamais perdre de texte. */
function mergeInto(local, remote) {
  const gone = new Set(local.gone || []);
  const mine = new Map(local.entries.map((e) => [e.id, e]));
  for (const r of remote.entries) {
    if (gone.has(r.id)) continue;
    const l = mine.get(r.id);
    if (!l) local.entries.push({ ...r });
    else if (r.u > l.u && r.text !== l.text) Object.assign(l, r);
  }
  if (remote.u > local.u) local.u = remote.u;
  local.entries.sort((a, b) => (a.t < b.t ? -1 : a.t > b.t ? 1 : 0));
}

/* ---------- enregistrement ---------- */
let localTimer = 0, pushTimer = 0, sideTimer = 0;
const pendingLocal = new Set();

function touch(day) {
  day.u = nowIso();
  day.dirty = true;
  days.set(day.date, day);
  pendingLocal.add(day.date);
  clearTimeout(localTimer); localTimer = setTimeout(flushLocal, 300);
  clearTimeout(pushTimer); pushTimer = setTimeout(() => sync(false), 2500);
  setStatus();
  clearTimeout(sideTimer); sideTimer = setTimeout(refreshSide, 400);
}

async function flushLocal() {
  clearTimeout(localTimer);
  const list = [...pendingLocal];
  pendingLocal.clear();
  for (const date of list) {
    const d = days.get(date);
    if (!d) continue;
    if (!hasContent(d) && !d.sha) await store.del(date);
    else await store.put(d);
  }
}

/* ---------- GitHub ---------- */
const b64enc = (s) => {
  const b = new TextEncoder().encode(s);
  let bin = '';
  for (let i = 0; i < b.length; i += 0x8000) bin += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
  return btoa(bin);
};
const b64dec = (s) => {
  const bin = atob(s.replace(/\s/g, ''));
  const b = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(b);
};

async function gh(method, path, body, c = cfg) {
  const r = await fetch(`${API}/repos/${encodeURIComponent(c.owner)}/${encodeURIComponent(c.repo)}${path}`, {
    method, cache: 'no-store',
    headers: {
      Accept: 'application/vnd.github+json', Authorization: `Bearer ${c.token}`, 'X-GitHub-Api-Version': '2022-11-28',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!r.ok) {
    const e = new Error(`GitHub ${r.status}`);
    e.status = r.status;
    try { e.detail = (await r.json()).message; } catch { /* pas de détail */ }
    throw e;
  }
  return r.status === 204 ? null : r.json();
}

function explain(e) {
  if (e.status === 401) return 'GitHub refuse le jeton : vérifie-le dans Réglages';
  if (e.status === 403) return 'GitHub bloque l’accès : droits du jeton insuffisants ou limite atteinte';
  if (e.status === 404) return 'Dépôt introuvable : vérifie le nom et les droits du jeton dans Réglages';
  if (!e.status) return 'Connexion à GitHub impossible pour l’instant';
  return `GitHub a répondu une erreur (${e.status})`;
}

async function pool(items, size, fn) {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, async () => {
    while (i < items.length) await fn(items[i++]);
  }));
}

/* Récupère ce qui a changé sur GitHub (écrit depuis un autre appareil). */
async function pull() {
  let tree;
  try { tree = await gh('GET', `/git/trees/${encodeURIComponent(cfg.branch || 'HEAD')}?recursive=1`); }
  catch (e) { if (e.status === 409 || e.status === 404) tree = { tree: [] }; else throw e; }   // dépôt encore vide
  const remote = new Map();
  for (const n of tree.tree) {
    const m = /^pages\/\d{4}\/(\d{4}-\d{2}-\d{2})\.md$/.exec(n.path);
    if (m && n.type === 'blob') remote.set(m[1], n.sha);
  }
  let curChanged = false;
  for (const [date, d] of [...days]) {
    if (!d.sha || remote.has(date)) continue;
    if (d.dirty && hasContent(d)) { d.sha = null; continue; }      // effacée ailleurs mais modifiée ici : on la garde
    days.delete(date); await store.del(date);
    if (date === cur) curChanged = true;
  }
  const todo = [...remote].filter(([date, sha]) => days.get(date)?.sha !== sha).sort((a, b) => (a[0] < b[0] ? 1 : -1));
  await pool(todo, 6, async ([date, sha]) => {
    const blob = await gh('GET', `/git/blobs/${sha}`);
    const theirs = parse(b64dec(blob.content), date);
    const local = days.get(date);
    if (local && local.dirty) { mergeInto(local, theirs); local.sha = sha; await store.put(local); }
    else if (local) { Object.assign(local, theirs, { sha, dirty: false, gone: [] }); await store.put(local); }
    else { const d = Object.assign(theirs, { sha, dirty: false, gone: [] }); days.set(date, d); await store.put(d); }
    if (date === cur) curChanged = true;
  });
  if (curChanged) { curDay = days.get(cur) || blankDay(cur); renderPage(); }
}

/* Envoie une page modifiée. En cas de conflit, on relit la version en ligne, on fusionne, on renvoie. */
async function pushDay(date, attempt) {
  const d = days.get(date);
  if (!d || !d.dirty) return;
  const stamp = d.u, path = `/contents/${pathOf(date)}`;
  const branch = cfg.branch ? { branch: cfg.branch } : {};
  try {
    if (!hasContent(d)) {
      if (d.sha) await gh('DELETE', path, { message: `Page du ${date} effacée`, sha: d.sha, ...branch });
      if (d.u !== stamp) return;                                    // réécrite entre-temps : prochain passage
      d.sha = null; d.dirty = false; d.gone = [];
      await store.del(date);
      if (date !== cur) days.delete(date);
      return;
    }
    const sent = new Set(d.gone);
    const res = await gh('PUT', path, { message: `Page du ${date}`, content: b64enc(serialize(d)), ...(d.sha ? { sha: d.sha } : {}), ...branch });
    d.sha = res.content.sha;
    d.gone = d.gone.filter((id) => !sent.has(id));
    if (d.u === stamp) d.dirty = false;
    await store.put(d);
  } catch (e) {
    if ((e.status === 409 || e.status === 422 || (e.status === 404 && d.sha)) && attempt < 2) {
      try {
        const file = await gh('GET', `${path}${cfg.branch ? `?ref=${encodeURIComponent(cfg.branch)}` : ''}`);
        mergeInto(d, parse(b64dec(file.content), date));
        d.sha = file.sha;
      } catch (e2) { if (e2.status === 404) d.sha = null; else throw e2; }
      if (date === cur) renderPage();
      return pushDay(date, attempt + 1);
    }
    throw e;
  }
}

const sync$ = { busy: false, again: false, pullAgain: false, err: null, last: 0 };
async function sync(withPull) {
  if (!cfg.token || !navigator.onLine) { setStatus(); return; }
  if (sync$.busy) { sync$.again = true; sync$.pullAgain ||= withPull; return; }
  sync$.busy = true; setStatus();
  try {
    await flushLocal();
    if (withPull) await pull();
    for (const date of [...days.keys()].sort()) if (days.get(date)?.dirty) await pushDay(date, 0);
    sync$.err = null; sync$.last = Date.now();
  } catch (e) { console.warn(e); sync$.err = explain(e); }
  finally {
    sync$.busy = false; setStatus(); refreshSide();
    if (sync$.again) { const p = sync$.pullAgain; sync$.again = false; sync$.pullAgain = false; sync(p); }
  }
}

function setStatus() {
  const el = $('#status');
  let state, text;
  if (!cfg.token) { state = 'local'; text = store.dead ? 'Ce navigateur ne garde pas tes pages : connecte GitHub dans Réglages' : 'Gardé sur cet appareil seulement'; }
  else if (!navigator.onLine) { state = 'wait'; text = 'Hors ligne · tes pages attendent sur cet appareil'; }
  else if (sync$.busy) { state = 'busy'; text = 'Synchronisation…'; }
  else if (sync$.err) { state = 'bad'; text = sync$.err; }
  else if ([...days.values()].some((d) => d.dirty)) { state = 'wait'; text = 'Modifications à envoyer…'; }
  else { state = 'ok'; text = 'À jour sur GitHub' + (sync$.last ? ` · ${fTime.format(new Date(sync$.last))}` : ''); }
  el.dataset.state = state;
  el.title = cfg.token ? 'Synchroniser maintenant' : 'Ouvrir les réglages pour connecter GitHub';
  $('#statusText').textContent = text;
}

/* ---------- la page ---------- */
function fit(ta) { ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 'px'; }
const fitAll = () => document.querySelectorAll('.entry textarea').forEach(fit);

function focusState() {
  const a = document.activeElement;
  const id = a?.closest?.('.entry')?.dataset.id;
  return id && a.tagName === 'TEXTAREA' ? { id, s: a.selectionStart, e: a.selectionEnd } : null;
}
function restoreFocus(st) {
  if (!st) return;
  const ta = document.querySelector(`.entry[data-id="${CSS.escape(st.id)}"] textarea`);
  if (ta) { ta.focus({ preventScroll: true }); try { ta.setSelectionRange(st.s, st.e); } catch { /* ignore */ } }
}

function renderPage() {
  const keep = focusState();
  const dt = toDate(cur), isToday = cur === today();
  $('#pageNo').textContent = `Page ${pageNo(cur)}`;
  const [wd, dm, yr] = $('#pageDate').children;
  wd.textContent = fWeekday.format(dt); dm.textContent = fDayMonth.format(dt); yr.textContent = dt.getFullYear();
  $('#timecode').textContent = `${pad(dt.getDate())}:${pad(dt.getMonth() + 1)}:${pad(dt.getFullYear() % 100)}`;
  $('#heroD').textContent = dt.getDate(); $('#heroM').textContent = dt.getMonth() + 1;
  renderHero(isToday);
  $('#sigD').textContent = dt.getDate(); $('#sigM').textContent = dt.getMonth() + 1;
  $('#nextDay').disabled = cur >= today();
  $('#todayBtn').hidden = isToday;
  if (isToday) $('#navToday').setAttribute('aria-current', 'true'); else $('#navToday').removeAttribute('aria-current');
  document.title = isToday ? 'Mémo.ries' : `${fShort.format(dt)} · Mémo.ries`;
  renderEntries();
  renderEcho();
  restoreFocus(keep);
}

/* ---------- accueil et tableau de bord (ambiance Iris) ---------- */
function since(date) {
  const n = Math.round((toDate(today()) - toDate(date)) / 864e5);
  if (n === 1) return 'Hier';
  if (n < 14) return `Il y a ${n} jours`;
  if (n < 60) return `Il y a ${Math.round(n / 7)} semaines`;
  if (n < 365) return `Il y a ${Math.round(n / 30.44)} mois`;
  const y = Math.floor(n / 365.25) || 1;
  return `Il y a ${y} an${y > 1 ? 's' : ''}`;
}
function renderHero(isToday) {
  const hour = new Date().getHours(), hello = hour >= 18 || hour < 5 ? 'Bonsoir' : 'Bonjour';
  $('#greet').textContent = isToday ? hello + (cfg.name ? ` ${cfg.name}` : '') : since(cur);
  $('#heroKicker').textContent = isToday ? 'Sur le moment' : 'Tu relis une page';
  $('#heroTitle').textContent = isToday ? 'Qu’est-ce que tu ressens, là ?' : 'Envie d’y ajouter quelque chose ?';
  $('#heroBtnText').textContent = isToday ? 'Écrire un ressenti' : 'Ajouter une réflexion';
  // un cadrage différent chaque jour, toujours le même pour une date donnée
  const n = Math.round(toDate(cur) / 864e5);
  $('#page').style.setProperty('--hero-x', `${35 + (n * 17) % 41}%`);
  $('#page').style.setProperty('--hero-y', `${(n * 29) % 46}%`);
}
const wordsOf = (d) => (d ? d.entries.reduce((n, e) => n + (e.text.trim() ? e.text.trim().split(/\s+/).length : 0), 0) : 0);
function weekOf(date) { const start = addDays(date, -((toDate(date).getDay() + 6) % 7)); return Array.from({ length: 7 }, (_, i) => addDays(start, i)); }
const last7 = () => Array.from({ length: 7 }, (_, i) => addDays(cur, i - 6));
function renderBoard() {
  const week = weekOf(cur), done = week.filter((d) => days.has(d) && hasContent(days.get(d)));
  $('#week').replaceChildren(...week.map((d) => h('span', { class: [done.includes(d) && 'on', d === cur && 'sel'].filter(Boolean).join(' ') })));
  $('#week').setAttribute('aria-label', `${plural(done.length, 'jour écrit', 'jours écrits')} cette semaine-là`);
  const dates = writtenDates(), total = dates.reduce((n, d) => n + wordsOf(days.get(d)), 0), run = streak(dates);
  $('#wordsBig').textContent = total.toLocaleString('fr-FR');
  $('#wordsSub').textContent = !dates.length ? 'Ta première page commence ici' : plural(dates.length, 'page', 'pages') + (run > 1 ? ` · ${run} jours d’affilée` : '');
  const seven = last7().map((d) => wordsOf(days.get(d))), top = Math.max(...seven);
  $('#wordsChart').replaceChildren(...(top ? seven.map((n, i) => { const b = h('span', { class: 'bar' + (i === 6 ? ' sel' : '') }); b.style.height = `${Math.max(8, Math.round((n / top) * 100))}%`; return b; }) : []));
}

function entryTimeLabel(e) {
  const made = new Date(e.t);
  return iso(made) === cur ? fTime.format(made) : `ajoutée le ${fDayShort.format(made)}`;
}

function renderEntries() {
  const box = $('#entries');
  if (!curDay.entries.length) curDay.entries.push({ id: uid(), kind: 'journee', t: nowIso(), u: nowIso(), text: '', fresh: true });
  box.replaceChildren(...curDay.entries.map(entryEl));
  fitAll();
}

function entryEl(e) {
  const time = h('span', { class: 'entry-time', text: e.fresh ? '' : entryTimeLabel(e) });
  const ta = h('textarea', {
    rows: 1, value: e.text, placeholder: KINDS[e.kind].prompt, spellcheck: true, lang: 'fr',
    'aria-label': `${KINDS[e.kind].short} : écrire ici`,
    oninput: () => {
      if (e.fresh) { e.t = nowIso(); delete e.fresh; time.textContent = entryTimeLabel(e); }
      e.text = ta.value; e.u = nowIso();
      fit(ta); touch(curDay);
    },
  });
  const sel = h('select', {
    class: 'kind', 'aria-label': 'Genre de la note',
    onchange: () => {
      e.kind = sel.value; e.u = nowIso();
      root.dataset.kind = e.kind; ta.placeholder = KINDS[e.kind].prompt;
      if (e.text.trim()) touch(curDay);
    },
  }, KIND_ORDER.map((k) => h('option', { value: k, text: KINDS[k].short, selected: k === e.kind })));
  let sureTimer = 0;
  const del = h('button', {
    type: 'button', class: 'btn small ghost entry-del', text: 'Supprimer',
    onclick: () => {
      if (e.text.trim() && !del.classList.contains('sure')) {
        del.classList.add('sure'); del.textContent = 'Supprimer pour de bon ?';
        sureTimer = setTimeout(() => { del.classList.remove('sure'); del.textContent = 'Supprimer'; }, 4000);
        return;
      }
      clearTimeout(sureTimer);
      const had = e.text.trim();
      curDay.entries = curDay.entries.filter((x) => x !== e);
      if (!e.fresh) curDay.gone.push(e.id);
      if (had || days.has(cur)) touch(curDay);
      renderEntries();
    },
  });
  const root = h('section', { class: 'entry', dataset: { id: e.id, kind: e.kind } },
    h('header', { class: 'entry-head' }, h('span', { class: 'kind-wrap' }, sel), time, del), ta);
  return root;
}

function addEntry(kind) {
  const last = curDay.entries[curDay.entries.length - 1];
  let e;
  if (last && !last.text.trim()) { e = last; e.kind = kind; }           // réutilise la note vide du bas
  else { e = { id: uid(), kind, t: nowIso(), u: nowIso(), text: '', fresh: true }; curDay.entries.push(e); }
  renderEntries();
  const ta = document.querySelector(`.entry[data-id="${CSS.escape(e.id)}"] textarea`);
  ta?.focus(); ta?.scrollIntoView({ block: 'center', behavior: 'smooth' });
}

function excerpt(text, q, len = 90) {
  const flat = text.replace(/\s+/g, ' ').trim();
  let from = 0;
  if (q) { const i = norm(flat).indexOf(q); if (i > 40) from = i - 30; }
  return (from ? '…' : '') + flat.slice(from, from + len) + (flat.length > from + len ? '…' : '');
}

function renderEcho() {
  const box = $('#echo'), dt = toDate(cur), found = [];
  const look = (date, label) => { const d = days.get(date); if (d && hasContent(d) && date !== cur) found.push([date, label, d]); };
  look(addDays(cur, -7), 'Il y a une semaine');
  const pm = new Date(dt.getFullYear(), dt.getMonth() - 1, dt.getDate());
  if (pm.getDate() === dt.getDate()) look(iso(pm), 'Il y a un mois');
  for (const d of days.values()) {
    if (d.date.slice(5) === cur.slice(5) && d.date < cur) { const n = dt.getFullYear() - Number(d.date.slice(0, 4)); look(d.date, n === 1 ? 'Il y a un an' : `Il y a ${n} ans`); }
  }
  box.hidden = !found.length;
  box.replaceChildren(...(found.length ? [h('p', { class: 'echo-title', text: 'Ce jour-là' })] : []),
    ...found.map(([date, label, d]) => h('button', { type: 'button', class: 'echo-item', onclick: () => go(date) },
      h('span', { class: 'echo-when', text: `${label} · ${fLong.format(toDate(date))}` }),
      h('span', { class: 'echo-text', text: excerpt(d.entries.map((e) => e.text).join(' '), '', 140) }))));
}

/* ---------- sommaire ---------- */
function refreshSide() {
  renderCal(); renderToc(); renderStats(); renderBoard();
  $('#pageNo').textContent = `Page ${pageNo(cur)}`;
}

function renderCal() {
  const grid = $('#calGrid'), now = today(), first = new Date(calY, calM, 1);
  $('#calTitle').textContent = fMonth.format(first);
  const cells = ['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((d) => h('span', { class: 'cal-wd', text: d, 'aria-hidden': 'true' }));
  for (let i = 0; i < (first.getDay() + 6) % 7; i++) cells.push(h('span'));
  const count = new Date(calY, calM + 1, 0).getDate();
  for (let n = 1; n <= count; n++) {
    const date = `${calY}-${pad(calM + 1)}-${pad(n)}`, d = days.get(date), has = d && hasContent(d);
    cells.push(h('button', {
      type: 'button', text: n, disabled: date > now,
      class: ['cal-day', has && 'has', date === now && 'today', date === cur && 'sel'].filter(Boolean).join(' '),
      'aria-label': fLong.format(toDate(date)) + (has ? ', page écrite' : ''),
      'aria-current': date === cur ? 'date' : null,
      onclick: () => go(date),
    }));
  }
  grid.replaceChildren(...cells);
  const n = new Date();
  $('#calNext').disabled = calY > n.getFullYear() || (calY === n.getFullYear() && calM >= n.getMonth());
}

function renderToc() {
  const box = $('#toc'), q = norm(query.trim()), filtering = q || filterKind !== 'tout';
  const dates = writtenDates().reverse();
  const numbers = new Map(writtenDates().map((d, i) => [d, i + 1]));
  const rows = [];
  let month = '', shown = 0, more = false;
  const monthHead = (date) => { const m = date.slice(0, 7); if (m !== month) { month = m; rows.push(h('p', { class: 'toc-month', text: fMonth.format(toDate(date)) })); } };
  const item = (date, meta, ...text) => h('button', { type: 'button', class: 'toc-item', 'aria-current': date === cur ? 'true' : null, onclick: () => go(date) },
    h('span', { class: 'toc-top' }, h('span', { class: 'toc-date', text: fShort.format(toDate(date)) }), h('span', { class: 'toc-meta', text: meta })),
    h('span', { class: 'toc-text' }, ...text));

  for (const date of dates) {
    const d = days.get(date);
    if (!filtering) {
      if (shown++ >= tocLimit) { more = true; break; }
      monthHead(date);
      const first = d.entries.find((e) => e.text.trim());
      rows.push(item(date, `p. ${numbers.get(date)}`, excerpt(first.text)));
      continue;
    }
    for (const e of d.entries) {
      if (!e.text.trim() || (filterKind !== 'tout' && e.kind !== filterKind) || (q && !norm(e.text).includes(q))) continue;
      if (shown++ >= tocLimit) { more = true; break; }
      monthHead(date);
      rows.push(item(date, `p. ${numbers.get(date)}`, h('span', { class: 'toc-kind', text: KINDS[e.kind].short + ' · ' }), excerpt(e.text, q)));
    }
    if (more) break;
  }
  if (!rows.length) rows.push(h('p', { class: 'toc-empty', text: filtering ? 'Rien ne correspond pour l’instant.' : 'Tes pages apparaîtront ici, de la plus récente à la plus ancienne.' }));
  if (more) rows.push(h('button', { type: 'button', class: 'btn small toc-more', text: 'Afficher la suite', onclick: () => { tocLimit += 200; renderToc(); } }));
  box.replaceChildren(...rows);
}

function streak(dates) {
  const set = new Set(dates);
  let n = 0, d = set.has(today()) ? today() : addDays(today(), -1);
  while (set.has(d)) { n++; d = addDays(d, -1); }
  return n;
}
function renderStats() {
  const dates = writtenDates();
  const words = dates.reduce((n, d) => n + wordsOf(days.get(d)), 0);
  const run = streak(dates);
  const parts = [plural(dates.length, 'page', 'pages'), plural(words, 'mot', 'mots')];
  if (run > 1) parts.push(`${run} jours d’affilée`);
  $('#stats').textContent = dates.length ? parts.join(' · ') : 'Aucune page encore';
}

function renderKindFilter() {
  $('#kindFilter').replaceChildren(...['tout', ...KIND_ORDER].map((k) => h('button', {
    type: 'button', class: 'chip', text: k === 'tout' ? 'Tout' : KINDS[k].short, 'aria-pressed': String(filterKind === k),
    onclick: () => { filterKind = k; tocLimit = 120; renderKindFilter(); renderToc(); },
  })));
}

/* ---------- navigation ---------- */
const closeSide = () => $('#app').classList.remove('side-open');
const hashDate = () => { const s = location.hash.slice(1); return isDate(s) && s <= today() ? s : today(); };

function go(date, fromHistory) {
  if (date > today()) date = today();
  flushLocal();
  cur = date;
  curDay = days.get(date) || blankDay(date);
  const dt = toDate(date); calY = dt.getFullYear(); calM = dt.getMonth();
  if (!fromHistory) {
    const want = date === today() ? '' : '#' + date;
    if (location.hash !== want) history.pushState(null, '', want || location.pathname + location.search);
  }
  renderPage(); refreshSide(); closeSide();
  $('#main').scrollTop = 0;
}

/* ---------- réglages ---------- */
const wide = matchMedia('(min-width: 1180px)');
function placeCal() {   // en Iris sur grand écran, le calendrier passe dans la colonne de droite
  const cal = $('#cal');
  if (cfg.theme === 'iris' && wide.matches) { if (cal.parentNode !== $('#rail')) $('#rail').insertBefore(cal, $('#echo')); }
  else if (cal.parentNode !== $('#side')) $('#navToday').after(cal);
}
function applyTheme() {
  placeCal();
  document.documentElement.dataset.theme = cfg.theme;
  document.querySelector('meta[name="theme-color"]').content = THEMES[cfg.theme].bar;
  requestAnimationFrame(fitAll);
  document.fonts?.ready.then(fitAll);
  setTimeout(fitAll, 600);
}

function renderThemes() {
  $('#themes').replaceChildren(...Object.entries(THEMES).map(([key, t]) => h('label', { class: 'theme-card', dataset: { theme: key } },
    h('input', { type: 'radio', name: 'theme', value: key, checked: cfg.theme === key, onchange: () => { cfg.theme = key; saveCfg(); applyTheme(); } }),
    h('span', { class: 'theme-prev' }, h('span', { class: 'theme-sheet', text: t.sample })),
    h('span', { class: 'theme-name', text: t.name }))));
}

function ghMsg(text, kind) { const el = $('#ghMsg'); el.textContent = text; el.className = 'set-msg' + (kind ? ' ' + kind : ''); }
function fillGitHub() {
  $('#ghOwner').value = cfg.owner || '';
  $('#ghRepo').value = cfg.repo || 'journal-pages';
  $('#ghToken').value = cfg.token;
  const on = !!cfg.token;
  $('#ghConnect').textContent = on ? 'Mettre à jour la connexion' : 'Connecter';
  $('#ghSync').hidden = !on; $('#ghDisconnect').hidden = !on;
  ghMsg(on ? `Connecté au dépôt ${cfg.owner}/${cfg.repo}.` : '', on ? 'ok' : '');
}

async function connect() {
  const c = { owner: $('#ghOwner').value.trim(), repo: $('#ghRepo').value.trim(), token: $('#ghToken').value.trim() };
  if (!c.owner || !c.repo || !c.token) { ghMsg('Remplis les trois champs pour connecter le journal.', 'bad'); return; }
  $('#ghConnect').disabled = true; ghMsg('Vérification…');
  try {
    const info = await gh('GET', '', null, c);
    if (!info.private) { ghMsg('Ce dépôt est public : tes pages seraient lisibles par tout le monde. Passe-le en privé sur GitHub, puis réessaie.', 'bad'); return; }
    if (info.permissions && !info.permissions.push) { ghMsg('Ce jeton peut lire le dépôt mais pas y écrire. Donne-lui le droit « Contents : Read and write ».', 'bad'); return; }
    Object.assign(cfg, c, { branch: info.default_branch || '' }); saveCfg();
    for (const d of days.values()) if (hasContent(d) && !d.sha) d.dirty = true;
    fillGitHub(); ghMsg(`Connecté au dépôt ${c.owner}/${c.repo}. Synchronisation en cours…`, 'ok');
    await sync(true);
    ghMsg(sync$.err || `Connecté au dépôt ${c.owner}/${c.repo}. Tes pages sont à jour.`, sync$.err ? 'bad' : 'ok');
  } catch (e) { ghMsg(explain(e), 'bad'); }
  finally { $('#ghConnect').disabled = false; }
}

function disconnect() {
  cfg.token = ''; saveCfg(); sync$.err = null;
  fillGitHub(); ghMsg('Cet appareil est déconnecté. Tes pages restent ici et sur GitHub.'); setStatus();
}

/* ---------- export / import ---------- */
function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = h('a', { href: url, download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
const dataMsg = (text, kind) => { const el = $('#dataMsg'); el.textContent = text; el.className = 'set-msg' + (kind ? ' ' + kind : ''); };

function exportMarkdown() {
  const dates = writtenDates();
  if (!dates.length) { dataMsg('Il n’y a encore aucune page à exporter.'); return; }
  const L = ['# Mémo.ries', '', `*${plural(dates.length, 'page', 'pages')}, du ${fLong.format(toDate(dates[0]))} au ${fLong.format(toDate(dates[dates.length - 1]))}.*`, ''];
  dates.forEach((date, i) => {
    const d = days.get(date);
    L.push('---', '', `## ${fLong.format(toDate(date))}`, '', `*Page ${i + 1}*`, '');
    for (const e of d.entries) if (e.text.trim()) L.push(`### ${fTime.format(new Date(e.t))} · ${KINDS[e.kind].short}`, '', e.text.trim(), '');
  });
  download(`memo-ries-${today()}.md`, L.join('\n'), 'text/markdown;charset=utf-8');
  dataMsg(`Export lancé : ${plural(dates.length, 'page', 'pages')}.`, 'ok');
}

function exportJson() {
  const out = { app: 'mon-journal', version: 1, exporte: nowIso(), pages: writtenDates().map((date) => {
    const d = days.get(date);
    return { date, u: d.u, entries: d.entries.filter((e) => e.text.trim()).map(({ id, kind, t, u, text }) => ({ id, kind, t, u, text })) };
  }) };
  download(`memo-ries-sauvegarde-${today()}.json`, JSON.stringify(out, null, 1), 'application/json');
  dataMsg(`Sauvegarde lancée : ${plural(out.pages.length, 'page', 'pages')}.`, 'ok');
}

async function importJson(file) {
  try {
    const data = JSON.parse(await file.text());
    if (data.app !== 'mon-journal' || !Array.isArray(data.pages)) throw new Error('format');
    let n = 0;
    for (const p of data.pages) {
      if (!p || !isDate(p.date) || !Array.isArray(p.entries)) continue;
      const theirs = blankDay(p.date);
      theirs.u = String(p.u || '1970-01-01T00:00:00.000Z');
      for (const e of p.entries) if (e && typeof e.text === 'string' && e.text.trim())
        theirs.entries.push({ id: String(e.id || uid()), kind: KINDS[e.kind] ? e.kind : 'journee', t: String(e.t || `${p.date}T12:00:00.000Z`), u: String(e.u || e.t || ''), text: e.text });
      const local = days.get(p.date);
      if (local) mergeInto(local, theirs); else days.set(p.date, theirs);
      const d = days.get(p.date); d.dirty = true; if (!d.u || d.u < '2000') d.u = nowIso();
      await store.put(d); n++;
    }
    curDay = days.get(cur) || blankDay(cur);
    renderPage(); refreshSide(); setStatus(); sync(false);
    dataMsg(`${plural(n, 'page importée', 'pages importées')}. Rien n’a été écrasé : les notes ont été fusionnées.`, 'ok');
  } catch { dataMsg('Ce fichier n’est pas une sauvegarde du journal. Choisis un fichier « memo-ries-sauvegarde ».', 'bad'); }
}

/* ---------- démarrage ---------- */
function wire() {
  $('#prevDay').onclick = () => go(addDays(cur, -1));
  $('#nextDay').onclick = () => go(addDays(cur, 1));
  $('#todayBtn').onclick = () => go(today());
  $('#navToday').onclick = () => go(today());
  $('#heroBtn').onclick = () => addEntry(cur === today() ? 'ressenti' : 'reflexion');
  wide.addEventListener('change', () => { placeCal(); fitAll(); });
  $('#firstName').oninput = (ev) => { cfg.name = ev.target.value.trim(); saveCfg(); renderHero(cur === today()); };
  $('#calPrev').onclick = () => { if (--calM < 0) { calM = 11; calY--; } renderCal(); };
  $('#calNext').onclick = () => { if (++calM > 11) { calM = 0; calY++; } renderCal(); };
  $('#q').oninput = (ev) => { query = ev.target.value; tocLimit = 120; renderToc(); };
  $('#openSide').onclick = () => $('#app').classList.add('side-open');
  $('#closeSide').onclick = closeSide; $('#scrim').onclick = closeSide;
  $('#status').onclick = () => (cfg.token ? sync(true) : openSettings());
  $('#add').append(...KIND_ORDER.map((k) => { const b = h('button', { type: 'button', class: 'btn small', text: KINDS[k].add, onclick: () => addEntry(k) }); b.style.setProperty('--k', `var(--k-${k})`); return b; }));

  const dlg = $('#settings');
  const openSettings = () => { renderThemes(); $('#firstName').value = cfg.name; fillGitHub(); dataMsg(''); closeSide(); dlg.showModal(); };
  $('#openSettings').onclick = openSettings;
  $('#closeSettings').onclick = () => dlg.close();
  dlg.addEventListener('click', (ev) => { if (ev.target === dlg) dlg.close(); });
  $('#ghConnect').onclick = connect;
  $('#ghDisconnect').onclick = disconnect;
  $('#ghSync').onclick = async () => { ghMsg('Synchronisation…'); await sync(true); ghMsg(sync$.err || 'Tes pages sont à jour.', sync$.err ? 'bad' : 'ok'); };
  $('#exportMd').onclick = exportMarkdown;
  $('#exportJson').onclick = exportJson;
  $('#importBtn').onclick = () => $('#importFile').click();
  $('#importFile').onchange = (ev) => { const f = ev.target.files[0]; ev.target.value = ''; if (f) importJson(f); };

  addEventListener('popstate', () => { const d = hashDate(); if (d !== cur) go(d, true); });
  addEventListener('hashchange', () => { const d = hashDate(); if (d !== cur) go(d, true); });
  addEventListener('resize', fitAll);
  addEventListener('online', () => sync(true));
  addEventListener('offline', setStatus);
  addEventListener('pagehide', flushLocal);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { flushLocal(); if ([...days.values()].some((d) => d.dirty)) sync(false); }
    else if (Date.now() - sync$.last > 120000) sync(true);
  });
}

async function start() {
  applyTheme();
  wire();
  renderKindFilter();
  for (const d of (await store.all()) || []) if (d && isDate(d.date)) days.set(d.date, Object.assign(blankDay(d.date), d));
  go(hashDate(), true);
  setStatus();
  if (matchMedia('(pointer: fine)').matches && cur === today() && !hasContent(curDay)) document.querySelector('.entry textarea')?.focus();
  sync(true);
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('sw.js').catch(() => {});
}

// Fonctions pures exposées pour les vérifications automatiques.
window.__journal = { serialize, parse, mergeInto, blankDay };
start();
})();
