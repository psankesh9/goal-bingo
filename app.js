/* Goal Bingo: board, squares, drag to rearrange, photos, share links, pace chart and the recap dialog.
   Everything is kept in the browser: the board in localStorage, photos and the recap video in IndexedDB. */
(() => {
'use strict';

const HUE_HEX = ['#FF6B4A', '#FFB627', '#2ED18A', '#4CB5FF', '#9D8CFF', '#FF7AB6'];
const HEADS = { 3: 'WIN', 4: 'GOAL', 5: 'BINGO' };
const STARTERS = [
  'Read ___ books', 'Run ___ miles', 'Visit ___', 'Learn to ___', 'Save $___ for ___',
  'Cook ___ new recipes', 'Call ___ every month', 'Finish ___', 'Try ___ for the first time', 'Hike ___',
  'See ___ live', 'Give up ___ for a month', 'Take ___ to ___', 'Write ___', 'Volunteer at ___',
  'Lift ___ lbs', 'Host a ___ night', 'Photograph ___', 'Meet ___ new people', 'Fix ___ at home',
  'Pay off ___', 'Say yes to ___', 'Sleep by ___ for 30 nights', 'Ship ___', 'Plant ___'
];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MAX_PHOTOS = 12;
const NS = 'http://www.w3.org/2000/svg';
const TULIP = '<svg class="tulip-o" viewBox="0 0 28 44" aria-hidden="true"><path d="M14 43V13" fill="none" stroke="#17A862" stroke-width="2.8" stroke-linecap="round"></path><path d="M14.4 42.4c4.2-.6 7.4-3.4 7.8-7.2-3.9.5-7 3-7.8 7.2z" fill="#17A862"></path><circle cx="14" cy="25.4" r="7.3" fill="none" stroke="currentColor" stroke-width="4.2"></circle><path d="M14 30.5V13" fill="none" stroke="#17A862" stroke-width="2.8" stroke-linecap="round"></path><path transform="translate(14 14.6) scale(1.32) translate(-14 -14.6)" d="M7.6 3.6c1.6.9 2.9 2.3 3.6 4C11.7 5.3 12.7 3 14 1.4c1.3 1.6 2.3 3.9 2.8 6.2.7-1.7 2-3.1 3.6-4 .9 5.6-1 11-6.4 11S6.7 9.2 7.6 3.6z" fill="#FF5C8A"></path></svg>';
const ICONS = {
  check: 'M5 12.5l4.5 4.5L19 7.5', plus: 'M12 5v14M5 12h14', close: 'M6 6l12 12M18 6L6 18',
  link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  out: 'M14 5h5v5M19 5l-8 8M11 7H6a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1v-5',
  camera: 'M4 8h3l1.5-2h7L17 8h3v11H4zM12 16.6a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4z',
  up: 'M12 19V6M6 12l6-6 6 6', down: 'M12 5v13M6 12l6 6 6-6', flat: 'M5 12h14',
  copy: 'M9 9h10v11H9zM5 15V4h10',
  heart: 'M12 20s-7-4.4-7-9.6A3.9 3.9 0 0 1 12 8a3.9 3.9 0 0 1 7 2.4C19 15.6 12 20 12 20z'
};

/* ---------- small helpers ---------- */
const $ = (s, r) => (r || document).querySelector(s);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PROPS = { hidden: 1, disabled: 1, checked: 1, multiple: 1, value: 1 };
function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  if (attrs) for (const k in attrs) {
    const v = attrs[k];
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
    else if (PROPS[k]) el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  kids.flat().forEach(kid => { if (kid != null && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(String(kid))); });
  return el;
}
function sv(tag, attrs) { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); return e; }
function icon(name) { const s = sv('svg', { viewBox: '0 0 24 24', class: 'ic', 'aria-hidden': 'true' }); s.append(sv('path', { d: ICONS[name] })); return s; }
const pad2 = n => (n < 10 ? '0' : '') + n;
const ymd = d => d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
const parseYmd = s => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ''); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; };
const fmtDate = s => { const d = parseYmd(s); return d ? MONTHS[d.getMonth()] + ' ' + d.getDate() : ''; };
const startOfDay = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const plural = (n, one, many) => n + ' ' + (n === 1 ? one : (many || one + 's'));
const debounce = (fn, ms) => { let t; const f = () => { clearTimeout(t); t = setTimeout(fn, ms); }; f.flush = () => { clearTimeout(t); fn(); }; return f; };

/* ---------- state ---------- */
function defaultYear() { const d = new Date(); return d.getMonth() >= 10 ? d.getFullYear() + 1 : d.getFullYear(); }
const S = {
  meta: { title: 'My board', year: defaultYear(), size: 5, prize: '', recap: null },
  squares: {}, buddy: { name: '', contact: '' },
  cheers: {}, mine: new Set(), cheersOk: false, canCheer: true,
  canWrite: false, canUpload: false, locked: true, mode: 'loading', open: -1, sharedAt: ''
};
const blank = () => ({ text: '', url: '', done: false, doneAt: '', doneTs: 0, note: '', photos: [] });
const get = i => S.squares[i] || blank();
const sid = i => 's' + pad2(i);
const idx = id => { const m = /^s(\d{2})$/.exec(id); return m ? +m[1] : -1; };
const hueOf = i => { const n = S.meta.size; return ((Math.floor(i / n)) + 2 * (i % n)) % 6; };
const coord = i => { const n = S.meta.size; return HEADS[n][i % n] + (Math.floor(i / n) + 1); };
const editable = () => S.canWrite && !S.locked;
const str = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');
const okId = id => typeof id === 'string' && /^[A-Za-z0-9_-]{4,80}$/.test(id);

function cleanUrl(v) {
  if (typeof v !== 'string') return '';
  let u = v.trim();
  if (!u) return '';
  if (/^http:\/\//i.test(u)) u = 'https://' + u.slice(7);
  if (!/^https:\/\//i.test(u)) { if (/^[a-z][a-z0-9+.-]*:/i.test(u) && !/^[^/:]+:\d/.test(u)) return ''; u = 'https://' + u; }
  try { const p = new URL(u); return p.protocol === 'https:' && p.hostname.indexOf('.') > 0 ? p.href : ''; } catch (e) { return ''; }
}
const hostOf = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return 'link'; } };
function cleanSquare(d) {
  d = d || {};
  const photos = Array.isArray(d.photos) ? d.photos.filter(p => p && okId(p.id)).slice(0, MAX_PHOTOS).map(p => ({ id: p.id, w: +p.w || 0, h: +p.h || 0, at: +p.at || 0 })) : [];
  const doneAt = parseYmd(d.doneAt) ? d.doneAt : '';
  return { text: str(d.text, 140), url: cleanUrl(d.url), done: d.done === true && !!doneAt, doneAt, doneTs: +d.doneTs || 0, note: str(d.note, 200), photos };
}
function cleanMeta(d) {
  d = d || {};
  const y = Math.round(+d.year), r = d.recap;
  return {
    title: str(d.title, 40) || 'My board', year: y >= 2000 && y <= 2100 ? y : defaultYear(),
    size: [3, 4, 5].indexOf(d.size) >= 0 ? d.size : 5, prize: str(d.prize, 80),
    recap: r && okId(r.id) ? { id: r.id, at: +r.at || 0, kind: r.kind === 'video/webm' ? 'video/webm' : 'video/mp4' } : null
  };
}
function stats() {
  const n = S.meta.size, total = n * n, d = [];
  let done = 0, set = 0, photos = 0;
  for (let i = 0; i < total; i++) { const q = get(i); d[i] = q.done; if (q.done) done++; if (q.text) set++; photos += q.photos.length; }
  const cand = [];
  for (let r = 0; r < n; r++) { const a = [], b = []; for (let c = 0; c < n; c++) { a.push(r * n + c); b.push(c * n + r); } cand.push(a, b); }
  const d1 = [], d2 = []; for (let k = 0; k < n; k++) { d1.push(k * n + k); d2.push(k * n + (n - 1 - k)); } cand.push(d1, d2);
  const lines = cand.filter(l => l.every(i => d[i]));
  const inLine = new Set(); lines.forEach(l => l.forEach(i => inLine.add(i)));
  return { n, total, done, set, photos, lines: lines.length, inLine };
}
function doneList() {
  const out = [], total = S.meta.size * S.meta.size;
  for (let i = 0; i < total; i++) { const sq = get(i); if (sq.done) out.push({ i, sq }); }
  return out.sort((a, b) => (a.sq.doneAt < b.sq.doneAt ? -1 : a.sq.doneAt > b.sq.doneAt ? 1 : a.sq.doneTs - b.sq.doneTs));
}

/* ---------- storage: the board is kept in this browser (localStorage); photos and the recap video in IndexedDB ---------- */
const KEY = 'goalbingo.board.v1';
const BASE = location.href.split('#')[0].split('?')[0];
const EMPTY_PX = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';
const localUrls = new Map();
let demo = false, idb = null, askedPersist = false, saveWarned = false;
const own = () => S.mode === 'mine' || S.mode === 'demo';
const photoUrl = p => localUrls.get(p.id) || EMPTY_PX;

function openIdb() {
  return new Promise(res => {
    try {
      const r = indexedDB.open('goalbingo', 1);
      r.onupgradeneeded = () => { r.result.createObjectStore('blobs'); };
      r.onsuccess = () => res(r.result);
      r.onerror = () => res(null); r.onblocked = () => res(null);
    } catch (e) { res(null); }
  });
}
function idbReq(mode, fn) {
  return new Promise((res, rej) => {
    if (!idb) { rej({ code: 'nostore' }); return; }
    try {
      const tx = idb.transaction('blobs', mode), rq = fn(tx.objectStore('blobs'));
      tx.oncomplete = () => res(rq.result);
      tx.onerror = tx.onabort = () => rej(tx.error || { code: 'store' });
    } catch (e) { rej(e); }
  });
}
async function loadBlobs() {
  if (!idb) return;
  try {
    const keys = await idbReq('readonly', s => s.getAllKeys()), vals = await idbReq('readonly', s => s.getAll());
    keys.forEach((k, n) => { if (vals[n] && !localUrls.has(k)) localUrls.set(k, URL.createObjectURL(vals[n])); });
  } catch (e) { /* photos stay hidden until the next load */ }
}
function dropBlob(id) { localUrls.delete(id); if (idb) idbReq('readwrite', s => s.delete(id)).catch(() => {}); }
function keepStorage() {
  if (askedPersist) return; askedPersist = true;
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); } catch (e) { /* best effort */ }
}
async function upload(blob) {
  const id = 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  if (!demo) { await idbReq('readwrite', s => s.put(blob, id)); keepStorage(); }
  localUrls.set(id, URL.createObjectURL(blob));
  return { id };
}
function uploadMsg(e) {
  if (e && e.code === 'decode') return 'That photo format cannot be read here. Try a JPEG or PNG.';
  if (e && e.code === 'nostore') return 'This browser is not storing photos. Private browsing turns that off.';
  if (e && e.name === 'QuotaExceededError') return 'This device is out of room for more photos.';
  return 'That did not save. Try again.';
}

const cleanBuddy = b => ({ name: str(b && b.name, 40), contact: str(b && b.contact, 80) });
function cleanSquares(from) {
  const out = {};
  Object.keys(from || {}).forEach(k => {
    const i = +k; if (!(i >= 0 && i < 25) || i !== Math.floor(i)) return;
    const c = cleanSquare(from[k]);
    if (c.text || c.url || c.done || c.note || c.photos.length) out[i] = c;
  });
  return out;
}
function writeStore(o) { localStorage.setItem(KEY, JSON.stringify({ v: 1, at: Date.now(), meta: o.meta, squares: o.squares, buddy: o.buddy })); }
function readStore() {
  try { const d = JSON.parse(localStorage.getItem(KEY) || 'null'); return d && d.meta ? { meta: cleanMeta(d.meta), squares: cleanSquares(d.squares), buddy: cleanBuddy(d.buddy) } : null; }
  catch (e) { return null; }
}
const metaDoc = () => ({ title: S.meta.title, year: S.meta.year, size: S.meta.size, prize: S.meta.prize, recap: S.meta.recap });
function persist() {
  if (S.mode !== 'mine') return;
  try { writeStore({ meta: metaDoc(), squares: S.squares, buddy: S.buddy }); }
  catch (e) { if (!saveWarned) { saveWarned = true; toast('This browser is not saving the board. Leave private browsing, or download a backup from Settings.'); } }
}
function putMeta() { persist(); schedule(); }
function putSquare(i, sq) {
  const empty = !sq.text && !sq.url && !sq.done && !sq.note && !sq.photos.length;
  if (empty) delete S.squares[i]; else S.squares[i] = sq;
  persist(); schedule();
}
function saveBuddy() { persist(); }
window.addEventListener('storage', e => {
  if (e.key !== KEY || S.mode !== 'mine') return;
  const st = readStore(); if (!st) return;
  S.meta = st.meta; S.squares = st.squares; S.buddy = st.buddy;
  loadBlobs().then(schedule); schedule();
});

/* ---------- share links: the whole board (words, links, dates; no photos) rides in the link itself ---------- */
function b64u(bytes) {
  let s = '';
  for (let k = 0; k < bytes.length; k += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(k, k + 0x8000));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function unb64u(s) {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/')), out = new Uint8Array(bin.length);
  for (let k = 0; k < bin.length; k++) out[k] = bin.charCodeAt(k);
  return out;
}
async function pipe(bytes, through) { return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(through)).arrayBuffer()); }
async function packBoard() {
  const total = S.meta.size * S.meta.size, s = [];
  for (let i = 0; i < total; i++) { const q = get(i); if (q.text || q.done) s.push([i, q.text, q.url, q.done ? q.doneAt : '', q.note]); }
  const raw = new TextEncoder().encode(JSON.stringify({ v: 1, t: S.meta.title, y: S.meta.year, n: S.meta.size, p: S.meta.prize, a: ymd(new Date()), s }));
  if ('CompressionStream' in window) { try { return 'z' + b64u(await pipe(raw, new CompressionStream('deflate-raw'))); } catch (e) { /* plain instead */ } }
  return 'j' + b64u(raw);
}
async function unpackBoard(code) {
  if (code.length > 24000) throw new Error('too long');
  const bytes = unb64u(code.slice(1));
  const raw = code[0] === 'z' ? await pipe(bytes, new DecompressionStream('deflate-raw')) : bytes;
  const d = JSON.parse(new TextDecoder().decode(raw));
  const meta = cleanMeta({ title: d.t, year: d.y, size: d.n, prize: d.p }), squares = {};
  (Array.isArray(d.s) ? d.s : []).forEach(r => {
    if (!Array.isArray(r)) return;
    const i = +r[0]; if (!(i >= 0 && i < meta.size * meta.size) || i !== Math.floor(i)) return;
    const at = parseYmd(r[3]) ? r[3] : '';
    squares[i] = cleanSquare({ text: r[1], url: r[2], done: !!at, doneAt: at, note: r[4] });
  });
  return { meta, squares, at: parseYmd(d.a) ? d.a : '' };
}
let shareUrl = '', linkSig = '', linkBusy = false;
function refreshLink() {
  if (!own() || linkBusy) return;
  const sig = JSON.stringify([metaDoc(), S.squares]);
  if (sig === linkSig) return;
  linkBusy = true;
  packBoard().then(code => { shareUrl = BASE + '#b=' + code; linkSig = sig; linkBusy = false; schedule(); }, () => { linkBusy = false; });
}
async function shareBoard(copyOnly) {
  if (!shareUrl) { toast('One moment, the link is still being made.'); return; }
  const st = stats();
  if (!copyOnly && navigator.share) {
    try { await navigator.share({ title: S.meta.title + ' · Goal Bingo', text: 'My ' + S.meta.year + ' goal bingo: ' + st.done + ' of ' + st.total + ' done.', url: shareUrl }); return; }
    catch (e) { if (e && e.name === 'AbortError') return; }
  }
  copyText(shareUrl, 'Board link copied. Send it to anyone.');
}
/* put goals from a shared board onto the board saved in this browser */
function addToMine(list, whole) {
  const mine = readStore() || { meta: cleanMeta({}), squares: {}, buddy: cleanBuddy(null) };
  const fresh = !Object.keys(mine.squares).length;
  if (whole && fresh) mine.meta.size = S.meta.size;
  const total = mine.meta.size * mine.meta.size, has = new Set(Object.keys(mine.squares).map(k => mine.squares[k].text.toLowerCase()));
  const free = k => !mine.squares[k] || (!mine.squares[k].text && !mine.squares[k].done);
  let added = 0, full = false;
  list.forEach(q => {
    if (!q.text || has.has(q.text.toLowerCase())) return;
    let at = whole && fresh && q.i < total && free(q.i) ? q.i : -1;
    for (let k = 0; at < 0 && k < total; k++) if (free(k)) at = k;
    if (at < 0) { full = true; return; }
    mine.squares[at] = Object.assign(blank(), mine.squares[at] || {}, { text: q.text, url: q.url || (mine.squares[at] || {}).url || '' });
    has.add(q.text.toLowerCase()); added++;
  });
  try { writeStore(mine); } catch (e) { toast('This browser is not saving boards right now.'); return 0; }
  toast(added ? (added === 1 ? 'Added to your board.' : added + ' goals added to your board.') + (full ? ' It is full now, so the rest were left out.' : '') : full ? 'Your board is full.' : 'Already on your board.');
  return added;
}

/* ---------- backup file: the board plus its photos, to keep safe or move to another device ---------- */
const blobToDataUrl = b => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsDataURL(b); });
function saveFile(blob, filename) {
  const u = URL.createObjectURL(blob), a = h('a', { href: u, download: filename, hidden: true });
  (document.querySelector('dialog[open]') || document.body).append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(u), 60000);
}
function backupStatus(...kids) { const s = $('#backupStatus'); if (s) s.replaceChildren(...kids); }
async function exportBoard() {
  saveSettings.flush();
  backupStatus('Packing the backup…');
  try {
    const files = {}, ids = [];
    Object.keys(S.squares).forEach(k => S.squares[k].photos.forEach(p => ids.push(p.id)));
    if (S.meta.recap) ids.push(S.meta.recap.id);
    for (const id of ids) { const b = idb ? await idbReq('readonly', s => s.get(id)) : null; if (b) files[id] = await blobToDataUrl(b); }
    const data = JSON.stringify({ app: 'goal-bingo', v: 1, at: Date.now(), meta: metaDoc(), squares: S.squares, buddy: S.buddy, files });
    saveFile(new Blob([data], { type: 'application/json' }), 'goal-bingo-' + S.meta.year + '-backup.json');
    backupStatus('Backup downloaded, with ' + plural(Object.keys(files).length, 'photo') + '.');
  } catch (e) { backupStatus('The backup could not be made. Try again.'); }
}
async function importBoard(f) {
  let d = null;
  try { d = JSON.parse(await f.text()); } catch (e) { d = null; }
  if (!d || d.app !== 'goal-bingo' || !d.meta) { backupStatus('That file is not a Goal Bingo backup.'); return; }
  const when = d.at ? ' from ' + new Date(d.at).toLocaleDateString() : '';
  backupStatus('This replaces the board on this device with the backup' + when + '. ', h('button', { type: 'button', class: 'textbtn danger', id: 'restoreGo', onclick: () => applyBackup(d) }, 'Replace my board'));
}
async function applyBackup(d) {
  try {
    const files = d.files || {};
    for (const id of Object.keys(files)) {
      if (!okId(id) || typeof files[id] !== 'string' || !/^data:(image|video)\//.test(files[id])) continue;
      const blob = await (await fetch(files[id])).blob();
      if (idb) await idbReq('readwrite', s => s.put(blob, id));
      localUrls.set(id, URL.createObjectURL(blob));
    }
    S.meta = cleanMeta(d.meta); S.squares = cleanSquares(d.squares); S.buddy = cleanBuddy(d.buddy);
    persist();
    settings.replaceChildren(); settings.close();
    $('#board').replaceChildren(); schedule(); toast('Board restored.');
  } catch (e) { backupStatus('The backup could not be restored. The board on this device is unchanged.'); }
}

function banner(msg) { const b = $('#banner'); b.textContent = msg || ''; b.hidden = !msg; }

/* ---------- rendering ---------- */
let raf = 0;
function schedule() { if (!raf) raf = requestAnimationFrame(() => { raf = 0; renderAll(); }); }
function renderAll() { const st = stats(); renderTop(st); renderBoard(st); renderChart(st); renderRecapCard(st); renderShareCard(); renderWins(); syncSheet(); refreshLink(); }

function paceInfo(st) {
  const y = S.meta.year, now = new Date(), start = new Date(y, 0, 1), end = new Date(y + 1, 0, 1);
  if (now < start) { const d = Math.ceil((start - now) / 864e5); return { cls: '', ic: null, text: 'Starts in ' + plural(d, 'day') }; }
  if (now >= end) return { cls: '', ic: null, text: y + ' is in the books' };
  const diff = st.done - st.total * ((now - start) / (end - start)), r = Math.round(Math.abs(diff));
  if (r < 1) return { cls: '', ic: 'flat', text: 'On pace' };
  return diff > 0 ? { cls: 'up', ic: 'up', text: r + ' ahead of pace' } : { cls: 'down', ic: 'down', text: r + ' behind pace' };
}
function renderTop(st) {
  const ed = editable();
  $('#boardTitle').textContent = S.meta.title + ' · ' + S.meta.year;
  const pill = $('#modePill');
  const label = S.mode === 'demo' ? 'Example' : S.mode === 'shared' ? 'Shared board' : S.locked ? 'Loading' : '';
  pill.textContent = label; pill.hidden = !label;
  $('#btnSettings').hidden = !ed;
  const line = $('#prizeLine'), inp = $('#prizeInput'), txt = $('#prizeText');
  const won = st.lines > 0 && !!S.meta.prize;
  line.hidden = !ed && !S.meta.prize;
  line.classList.toggle('won', won);
  $('#prizeTag').textContent = won ? 'Prize won' : 'Prize';
  inp.hidden = !ed; txt.hidden = ed; txt.textContent = S.meta.prize;
  if (ed && document.activeElement !== inp && inp.value !== S.meta.prize) inp.value = S.meta.prize;
  $('#nDone').textContent = st.done;
  $('#nOf').textContent = 'of ' + st.total + ' done';
  const p = paceInfo(st), pe = $('#pace');
  pe.className = 'delta ' + p.cls; pe.replaceChildren(p.ic ? icon(p.ic) : '', p.text);
  $('#linesLbl').textContent = st.done === st.total ? 'Blackout: every square done' : st.lines ? plural(st.lines, 'bingo', 'bingos') : 'No bingo yet';
  $('#boardHint').textContent = S.locked ? '' : ed ? (st.set ? (window.matchMedia && matchMedia('(pointer: coarse)').matches ? 'Press and hold a square, then drag it onto another to swap them.' : 'Drag a square onto another to swap them.') : 'Tap a square, finish the sentence, and it saves by itself. A full row, column or diagonal is a bingo.') : 'Tap a square to see the goal and the link behind it.';
}

let headsFor = 0;
function renderBoard(st) {
  const n = st.n, board = $('#board'), heads = $('#colheads');
  board.style.setProperty('--n', n); heads.style.setProperty('--n', n);
  board.classList.toggle('can-drag', editable());
  if (headsFor !== n) {
    headsFor = n;
    heads.replaceChildren(...HEADS[n].split('').map(ch => { const s = h('span', null); if (ch === 'O') s.innerHTML = TULIP; else s.textContent = ch; return s; }));
  }
  while (board.children.length > st.total) board.lastChild.remove();
  while (board.children.length < st.total) {
    const i = board.children.length;
    board.append(h('button', { type: 'button', class: 'tile', onclick: () => openSquare(i) }));
  }
  for (let i = 0; i < st.total; i++) paintTile(board.children[i], i, st);
}
function paintTile(el, i, st) {
  const sq = get(i), ed = editable(), ph = sq.photos[0];
  const sig = JSON.stringify([sq.text, sq.url, sq.done, ph && ph.id, sq.photos.length, st.n, ed, st.inLine.has(i)]);
  if (el._sig === sig) return;
  const wasDone = el._done; el._sig = sig; el._done = sq.done;
  const empty = !sq.text && !sq.done;
  el.className = 'tile hue' + hueOf(i) + (sq.done ? ' done' : '') + (empty ? ' empty' : '') + (empty && !ed ? ' bare' : '') + (sq.done && ph ? ' has-photo' : '') + (st.inLine.has(i) ? ' inline' : '') + (sq.done && wasDone === false ? ' pop' : '');
  el.setAttribute('aria-label', coord(i) + ': ' + (sq.text || (ed ? 'Empty square, add a goal' : 'Empty square')) + (sq.done ? ', done ' + fmtDate(sq.doneAt) : ''));
  const kids = [];
  if (sq.done && ph) { const im = h('img', { class: 'ph', alt: '', loading: 'lazy' }); im.src = photoUrl(ph); kids.push(im); }
  if (sq.done && sq.photos.length > 1) kids.push(h('span', { class: 'cnt' }, sq.photos.length));
  if (sq.done) kids.push(h('span', { class: 'chk' }, icon('check')));
  else if (empty && ed) kids.push(h('span', { class: 'plus' }, icon('plus')));
  else if (sq.url) kids.push(h('span', { class: 'lk' }, icon('link')));
  kids.push(h('span', { class: 't' }, sq.text || (ed ? STARTERS[i % STARTERS.length] : '')));
  el.replaceChildren(...kids);
}

/* pace chart: goals done over the year against an even pace */
let chart = null;
function renderChart(st) {
  const box = $('#chart');
  const w = Math.max(260, Math.round(box.clientWidth || 320)), hgt = 168, y = S.meta.year;
  const start = new Date(y, 0, 1), days = Math.round((new Date(y, 11, 31) - start) / 864e5);
  const dayOf = d => Math.round((startOfDay(d) - start) / 864e5);
  const tRaw = dayOf(new Date()), tIdx = Math.min(days, tRaw);
  const evs = [];
  for (let i = 0; i < st.total; i++) { const q = get(i); const d = q.done && parseYmd(q.doneAt); if (d) evs.push(Math.max(0, Math.min(days, dayOf(d)))); }
  evs.sort((a, b) => a - b);
  const sig = [w, y, st.total, tIdx, evs.join(',')].join('|');
  if (box._sig === sig) return;
  box._sig = sig;
  const countAt = d => { let c = 0; for (const e of evs) if (e <= d) c++; return c; };
  const M = { l: 6, r: 56, t: 22, b: 24 }, pw = w - M.l - M.r, ph = hgt - M.t - M.b;
  const X = d => M.l + pw * d / days, Y = v => M.t + ph * (1 - v / st.total);
  const f = v => v.toFixed(1);
  const svg = sv('svg', { viewBox: '0 0 ' + w + ' ' + hgt, width: w, height: hgt, 'aria-hidden': 'true' });
  [0, st.total].forEach(v => svg.append(sv('line', { x1: M.l, x2: M.l + pw, y1: f(Y(v)), y2: f(Y(v)), stroke: 'var(--line)', 'stroke-width': 1 })));
  for (let m = 0; m < 12; m++) {
    const t = sv('text', { x: f(X(dayOf(new Date(y, m, 15)))), y: hgt - 6, 'text-anchor': 'middle' }); t.textContent = MONTHS[m][0]; svg.append(t);
  }
  svg.append(sv('line', { x1: f(X(0)), y1: f(Y(0)), x2: f(X(days)), y2: f(Y(st.total)), stroke: 'var(--muted)', 'stroke-width': 1.5, 'stroke-dasharray': '6 4' }));
  const pl = sv('text', { x: f(M.l + pw + 7), y: f(Y(st.total) + 4) }); pl.textContent = 'Pace ' + st.total; svg.append(pl);
  if (tRaw < 0) {
    const t = sv('text', { x: f(M.l + pw / 2), y: f(M.t + ph * 0.72), 'text-anchor': 'middle' }); t.textContent = 'Your line starts Jan 1, ' + y; svg.append(t);
  } else {
    let c = countAt(0), d = 'M' + f(X(0)) + ' ' + f(Y(c));
    evs.forEach(e => { if (e > 0 && e <= tIdx) { c++; d += ' H' + f(X(e)) + ' V' + f(Y(c)); } });
    d += ' H' + f(X(tIdx));
    svg.append(sv('path', { d: d + ' V' + f(Y(0)) + ' H' + f(X(0)) + ' Z', fill: 'var(--series)', opacity: 0.1 }));
    svg.append(sv('path', { d, fill: 'none', stroke: 'var(--series)', 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }));
    svg.append(sv('circle', { cx: f(X(tIdx)), cy: f(Y(c)), r: 5, fill: 'var(--series)', stroke: 'var(--bg)', 'stroke-width': 2 }));
    const right = X(tIdx) < M.l + pw * 0.8;
    const vl = sv('text', { class: 'val', x: f(X(tIdx) + (right ? 10 : -9)), y: f(Y(c) + (right ? 4 : -10)), 'text-anchor': right ? 'start' : 'end' }); vl.textContent = c; svg.append(vl);
  }
  const cross = sv('line', { y1: M.t - 4, y2: M.t + ph, stroke: 'var(--ink)', 'stroke-width': 1, opacity: 0 }); svg.append(cross);
  const tip = h('div', { class: 'tip', hidden: true });
  box.replaceChildren(svg, tip);
  chart = { M, pw, days, y, tIdx, countAt, total: st.total, X, cross, tip, w, at: Math.max(0, tIdx) };
}
function chartShow(d) {
  if (!chart) return;
  d = Math.max(0, Math.min(chart.days, Math.round(d))); chart.at = d;
  const date = new Date(chart.y, 0, 1 + d), x = chart.X(d);
  chart.cross.setAttribute('x1', x); chart.cross.setAttribute('x2', x); chart.cross.setAttribute('opacity', 0.5);
  chart.tip.replaceChildren(h('b', null, d <= chart.tIdx ? chart.countAt(d) + ' done' : 'Not there yet'), MONTHS[date.getMonth()] + ' ' + date.getDate() + ' · even pace ' + Math.round(chart.total * d / chart.days));
  chart.tip.hidden = false;
  chart.tip.style.left = Math.max(64, Math.min(chart.w - 64, x)) + 'px';
  chart.tip.style.top = '-22px';
}
function chartHide() { if (chart) { chart.cross.setAttribute('opacity', 0); chart.tip.hidden = true; } }

function renderRecapCard(st) {
  const card = $('#recapCard'), ed = editable(), r = S.meta.recap && localUrls.has(S.meta.recap.id) ? S.meta.recap : null;
  card.hidden = S.mode === 'shared'; if (card.hidden) return;
  const thumbs = []; doneList().forEach(o => o.sq.photos.forEach(p => { if (thumbs.length < 6) thumbs.push({ p, i: o.i }); }));
  const sig = JSON.stringify([r && r.id, ed, st.done, st.photos, S.meta.year, thumbs.map(t => t.p.id)]);
  if (card._sig === sig) return;
  card._sig = sig;
  const kids = [h('h2', { id: 'recapH' }, r ? 'The ' + S.meta.year + ' recap' : 'Your ' + S.meta.year + ' in one video')];
  if (r) {
    const v = h('video', { controls: true, playsinline: true, preload: 'metadata' }); v.src = photoUrl(r); kids.push(v);
  } else {
    kids.push(h('p', null, 'Every photo you add to a finished square is saved for the end of the year, when they become a collage video you can keep and send.'));
    const strip = h('div', { class: 'strip' });
    if (thumbs.length) thumbs.forEach(t => { const im = h('img', { alt: '', class: 'hue' + hueOf(t.i), loading: 'lazy' }); im.src = photoUrl(t.p); strip.append(im); });
    else for (let k = 0; k < 5; k++) strip.append(h('span', { class: 'hue' + k }));
    kids.push(strip);
  }
  kids.push(h('p', { class: 'fine' }, st.photos ? plural(st.photos, 'photo') + ' from ' + plural(st.done, 'finished goal') + ' so far' : 'No photos yet. The first one goes on a square you have checked off.'));
  if (ed) kids.push(h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn onink', id: 'btnRecap', disabled: st.done === 0, onclick: openRecap }, r ? 'Make a new video' : 'Make the video'),
    st.done === 0 ? h('span', { class: 'fine' }, 'Check off one square to unlock it.') : null));
  card.replaceChildren(...kids);
}

function renderShareCard() {
  let card = $('#shareCard');
  const show = S.mode === 'mine' && !S.locked;
  $('#btnShare').hidden = !show;
  if (!show) { if (card) card.hidden = true; return; }
  if (!card) {
    card = h('section', { class: 'sharecard', id: 'shareCard' },
      h('h2', null, 'Bring people along'),
      h('p', null, 'Send your board link and anyone who opens it can:'),
      h('ul', null, h('li', null, 'see your goals, wins and bingos'), h('li', null, 'open the link behind a goal and try it too'),
        h('li', null, 'add your goals to a board of their own'), h('li', null, 'start their own board in one tap, no account needed')),
      h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn small', id: 'btnCopyLink', onclick: () => shareBoard(true) }, icon('copy'), 'Copy my board link'),
        navigator.share ? h('button', { type: 'button', class: 'btn quiet small', onclick: () => shareBoard(false) }, 'Share…') : null),
      h('p', { class: 'fine' }, 'The link shows your board as it is right now, so send a fresh one after a win. Photos stay on this device; the recap video is how you share those.'),
      h('button', { type: 'button', class: 'textbtn', style: 'justify-self:start', onclick: () => copyText(BASE, 'Invite link copied. It opens a blank board.') }, 'Copy a blank-board link for friends'));
    $('.rail').insertBefore(card, $('.wins'));
  }
  card.hidden = false;
}

function renderWins() {
  const list = $('#winlist'), wins = doneList().reverse();
  const sig = JSON.stringify(wins.map(o => [o.i, o.sq.text, o.sq.doneAt, o.sq.photos.length, o.sq.photos[0] && o.sq.photos[0].id, S.cheers[sid(o.i)] || 0]));
  if (list._sig === sig) return;
  list._sig = sig;
  $('#winsCount').textContent = wins.length ? wins.length + ' so far' : '';
  if (!wins.length) { list.replaceChildren(h('li', { class: 'empty-note' }, 'Nothing checked off yet. Your first finished goal shows up here with its date and photos.')); return; }
  list.replaceChildren(...wins.map(o => {
    const p = o.sq.photos[0], th = h('span', { class: 'th hue' + hueOf(o.i) });
    if (p) { const im = h('img', { alt: '', loading: 'lazy' }); im.src = photoUrl(p); th.append(im); } else th.append(icon('check'));
    const ch = S.cheers[sid(o.i)] || 0, bits = [];
    if (o.sq.photos.length) bits.push(plural(o.sq.photos.length, 'photo'));
    if (ch) bits.push(plural(ch, 'cheer'));
    return h('li', null, h('button', { type: 'button', class: 'win', onclick: () => openSquare(o.i) }, th,
      h('span', { class: 'tx' }, o.sq.text || coord(o.i), bits.length ? h('span', { class: 'mt' }, bits.join(' · ')) : null),
      h('span', { class: 'dt' }, fmtDate(o.sq.doneAt))));
  }));
}

/* ---------- toast, confetti, clipboard ---------- */
let toastT;
function toast(msg) {
  const t = $('#toast'); t.textContent = msg;
  try { if (t.matches(':popover-open')) t.hidePopover(); t.showPopover(); } catch (e) { /* stays inline */ }
  clearTimeout(toastT); toastT = setTimeout(() => { try { t.hidePopover(); } catch (e) { t.textContent = ''; } }, 3400);
}
function celebrate(big) {
  if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const c = $('#confetti');
  try { if (c.matches(':popover-open')) c.hidePopover(); c.showPopover(); } catch (e) { return; }
  const W = c.width = window.innerWidth, H = c.height = window.innerHeight, ctx = c.getContext('2d');
  const N = big ? 170 : 80, dur = big ? 2200 : 1500, ps = [];
  for (let k = 0; k < N; k++) ps.push({ x: W / 2 + (Math.random() - 0.5) * W * 0.3, y: H * 0.6, vx: (Math.random() - 0.5) * 16, vy: -(9 + Math.random() * 13), s: 6 + Math.random() * 8, r: Math.random() * 6.3, vr: (Math.random() - 0.5) * 0.4, c: HUE_HEX[k % 6] });
  const t0 = performance.now();
  const step = now => {
    const el = now - t0; ctx.clearRect(0, 0, W, H);
    ps.forEach(p => { p.vy += 0.42; p.vx *= 0.99; p.x += p.vx; p.y += p.vy; p.r += p.vr; ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.globalAlpha = Math.max(0, 1 - el / dur); ctx.fillStyle = p.c; ctx.fillRect(-p.s / 2, -p.s / 3, p.s, p.s * 0.66); ctx.restore(); });
    if (el < dur) requestAnimationFrame(step); else { try { c.hidePopover(); } catch (e) { /* gone */ } }
  };
  requestAnimationFrame(step);
}
async function copyText(text, okMsg) {
  try { await navigator.clipboard.writeText(text); toast(okMsg); }
  catch (e) { toast('Copying is blocked here. Select the text and copy it by hand.'); }
}

/* ---------- square sheet ---------- */
const sheet = $('#sheet');
let view = 'edit', prefilled = false, starterAt = 0, justDone = false, uploading = 0, armed = '';
const saveDraft = debounce(commitEdit, 600);

function openSquare(i) {
  const sq = get(i), ed = editable();
  if (!ed && !sq.text && !sq.done) return;
  S.open = i; view = sq.done ? 'memory' : 'edit'; justDone = false; armed = ''; starterAt = i;
  buildSheet();
  if (!sheet.open) sheet.showModal();
  if (ed && view === 'edit' && !sq.text) focusBlank();
}
function closeSheet() { if (sheet.open) sheet.close(); }
sheet.addEventListener('close', () => { saveDraft.flush(); S.open = -1; sheet.replaceChildren(); });
function focusBlank() {
  const ta = $('#goalText'); if (!ta) return;
  ta.focus();
  const k = ta.value.indexOf('___');
  if (k >= 0) ta.setSelectionRange(k, k + 3); else ta.setSelectionRange(ta.value.length, ta.value.length);
}
function commitEdit() {
  const i = S.open;
  if (i < 0 || !editable()) return;
  const sq = Object.assign({}, get(i)); let changed = false;
  const ta = $('#goalText');
  if (ta && !prefilled) { const t = ta.value.replace(/\s+/g, ' ').trim(); if (t !== sq.text) { sq.text = t; changed = true; } }
  const ui = $('#goalUrl');
  if (ui) { const raw = ui.value.trim(), u = cleanUrl(raw); if (!raw ? sq.url !== '' : (u && u !== sq.url)) { sq.url = raw ? u : ''; changed = true; } }
  const no = $('#goalNote');
  if (no) { const n = no.value.trim().slice(0, 200); if (n !== sq.note) { sq.note = n; changed = true; } }
  if (changed) putSquare(i, sq);
}
const goalReady = () => { const ta = $('#goalText'); const t = ta ? ta.value.trim() : get(S.open).text; return !!t && !prefilled && t.indexOf('___') < 0; };
function refreshEditState() {
  const go = $('#btnDone'), hint = $('#doneHint'), ui = $('#goalUrl'), lk = $('#goLink');
  if (go) go.disabled = !goalReady();
  if (hint) hint.hidden = goalReady();
  if (ui && lk) { const u = cleanUrl(ui.value); lk.hidden = !u; if (u) { lk.href = u; $('span', lk).textContent = 'Open ' + hostOf(u); } const bad = !!ui.value.trim() && !u; $('#urlHelp').textContent = bad ? 'That does not look like a web address yet.' : 'Where this goal happens: a class, a race page, a recipe, an app.'; }
}
function linkEl(url, id) {
  return h('a', { class: 'golink', id, href: url || 'https://example.com', target: '_blank', rel: 'noopener noreferrer', hidden: !url }, icon('out'), h('span', null, url ? 'Open ' + hostOf(url) : ''));
}

function buildSheet() {
  const i = S.open; if (i < 0) return;
  const sq = get(i), ed = editable();
  sheet.className = 'sheet hue' + hueOf(i);
  sheet._sig = sheetSig();
  const band = h('div', { class: 'band' },
    h('span', { class: 'coord' }, coord(i)),
    h('span', { class: 'state' }, sq.done ? 'Done ' + fmtDate(sq.doneAt) : sq.text ? 'In play' : 'Empty square'),
    h('button', { type: 'button', class: 'iconbtn', 'aria-label': 'Close', onclick: closeSheet }, icon('close')));
  const body = h('div', { class: 'sheet-body' }, !ed ? readView(i, sq) : view === 'edit' ? editView(i, sq) : memoryView(i, sq));
  sheet.replaceChildren(band, body);
  refreshEditState();
}
const sheetSig = () => { const i = S.open, sq = get(i); return JSON.stringify([i, view, editable(), sq.done, sq.doneAt, sq.photos.map(p => p.id), S.cheers[sid(i)] || 0, S.mine.has(sid(i)), S.canUpload, S.buddy, uploading]); };
function syncSheet() {
  if (S.open < 0 || !sheet.open) return;
  if (sheet._sig === sheetSig()) return;
  const a = document.activeElement;
  if (a && sheet.contains(a) && /^(TEXTAREA|INPUT)$/.test(a.tagName)) { paintPhotos(); return; }
  buildSheet();
}

function editView(i, sq) {
  prefilled = !sq.text;
  const ta = h('textarea', { id: 'goalText', class: 'goal', rows: '3', maxlength: '90', placeholder: 'I will…', 'aria-describedby': 'goalHelp' });
  ta.value = sq.text || STARTERS[starterAt % STARTERS.length];
  ta.addEventListener('input', () => { prefilled = false; const b = $('#btnIdea'); if (b && ta.value.trim()) b.hidden = true; refreshEditState(); saveDraft(); });
  const url = h('input', { id: 'goalUrl', type: 'text', inputmode: 'url', autocapitalize: 'off', autocomplete: 'off', spellcheck: 'false', placeholder: 'Paste a link (optional)', 'aria-describedby': 'urlHelp' });
  url.value = sq.url;
  url.addEventListener('input', () => { refreshEditState(); saveDraft(); });
  const kids = [
    h('div', { class: 'field' },
      h('div', { class: 'row' }, h('label', { for: 'goalText' }, 'Your goal'),
        h('button', { type: 'button', class: 'textbtn', id: 'btnIdea', hidden: !!sq.text, onclick: () => { starterAt += 7; ta.value = STARTERS[starterAt % STARTERS.length]; prefilled = true; refreshEditState(); focusBlank(); } }, 'Another idea')),
      ta, h('p', { class: 'help', id: 'goalHelp' }, sq.text ? 'Edits save by themselves.' : 'Type over the blank, or clear it and write your own sentence.')),
    h('div', { class: 'field' }, h('label', { for: 'goalUrl' }, 'Link'), url, h('p', { class: 'help', id: 'urlHelp' }, ''), linkEl(sq.url, 'goLink'))
  ];
  if (sq.done) kids.push(h('button', { type: 'button', class: 'btn hue block', onclick: () => { saveDraft.flush(); view = 'memory'; buildSheet(); } }, 'Back to the memory'));
  else kids.push(h('div', { class: 'field' },
    h('button', { type: 'button', class: 'btn hue block', id: 'btnDone', onclick: markDone }, icon('check'), 'I did it'),
    h('p', { class: 'help', id: 'doneHint' }, 'Finish the sentence first, then check it off when it is done.')));
  if (sq.text || sq.url) kids.push(h('div', { class: 'foot' }, h('span', null), armBtn('clear', 'Clear this square', 'Tap again to clear it', () => {
    const cur = get(i); if (cur.photos.length) { toast('Remove its photos first, then clear the square.'); return; }
    putSquare(i, blank()); closeSheet();
  })));
  return kids;
}
function armBtn(key, label, sure, fn) {
  const b = h('button', { type: 'button', class: 'textbtn danger' }, armed === key ? sure : label);
  b.addEventListener('click', () => { if (armed === key) { armed = ''; fn(); } else { armed = key; b.textContent = sure; setTimeout(() => { if (armed === key) { armed = ''; b.textContent = label; } }, 4000); } });
  return b;
}
function markDone() {
  const i = S.open; saveDraft.flush();
  if (!goalReady()) return;
  const before = stats().lines;
  putSquare(i, Object.assign({}, get(i), { done: true, doneAt: ymd(new Date()), doneTs: Date.now() }));
  const after = stats();
  view = 'memory'; justDone = true; buildSheet();
  celebrate(after.lines > before);
  toast(after.done === after.total ? 'Blackout! Every square is done.' : after.lines > before ? 'Bingo! That finishes a line.' + (S.meta.prize ? ' Prize: ' + S.meta.prize : '') : 'Checked off. Add a photo so you remember it.');
}

function tellMessage(i, link) {
  const sq = get(i), st = stats();
  let m = 'I just checked off "' + sq.text + '" on my ' + S.meta.year + ' goal bingo. That is ' + st.done + ' of ' + st.total;
  m += st.lines ? ' and ' + plural(st.lines, 'bingo', 'bingos') + ' so far.' : ' so far.';
  if (link) m += ' See my board: ' + link;
  return m;
}
function tellBlock(i) {
  const b = S.buddy, c = b.contact.trim();
  const isMail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c), isTel = !isMail && /^\+?[\d\s().-]{7,}$/.test(c);
  const full = () => tellMessage(i, shareUrl);
  const acts = [h('button', { type: 'button', class: 'btn small', id: 'btnTellCopy', onclick: () => copyText(full(), 'Message copied. Paste it wherever you talk.') }, icon('copy'), 'Copy message')];
  if (navigator.share) acts.push(h('button', { type: 'button', class: 'btn quiet small', onclick: () => { const o = { text: tellMessage(i, '') }; if (shareUrl) o.url = shareUrl; navigator.share(o).catch(() => {}); } }, 'Send…'));
  if (isMail) { const a = h('a', { class: 'btn quiet small', href: 'mailto:' + encodeURIComponent(c) }, 'Email it'); a.addEventListener('click', () => { a.href = 'mailto:' + encodeURIComponent(c) + '?subject=' + encodeURIComponent('Goal bingo: one more done') + '&body=' + encodeURIComponent(full()); }); acts.push(a); }
  if (isTel) { const a = h('a', { class: 'btn quiet small', href: 'sms:' + c.replace(/[^\d+]/g, '') }, 'Text it'); a.addEventListener('click', () => { a.href = 'sms:' + c.replace(/[^\d+]/g, '') + '?&body=' + encodeURIComponent(full()); }); acts.push(a); }
  return h('div', { class: 'tell' },
    h('h3', null, b.name ? 'Tell ' + b.name : 'Tell someone'),
    h('p', { class: 'msg' }, tellMessage(i, '')),
    h('div', { class: 'acts' }, acts),
    h('p', { class: 'addr' }, (c ? 'To: ' + c + '. ' : '') + 'The message goes out with a link to your board as it stands now. Nothing is sent until you send it.'),
    h('button', { type: 'button', class: 'textbtn', style: 'justify-self:start', onclick: () => openSettings('buddyName') }, b.name || c ? 'Change who you tell' : 'Add the person you tell'));
}
function cheerBtn() { return null; }

function photoGrid(i, sq, ed) {
  const grid = h('div', { class: 'photos', id: 'photoGrid' });
  sq.photos.forEach((p, k) => { const im = h('img', { alt: 'Photo ' + (k + 1) + ' for this goal', loading: 'lazy' }); im.src = photoUrl(p); grid.append(h('button', { type: 'button', class: 'p', onclick: () => openLightbox(i, k) }, im)); });
  for (let k = 0; k < uploading; k++) grid.append(h('div', { class: 'wait', role: 'img', 'aria-label': 'Uploading photo' }));
  if (ed && S.canUpload && sq.photos.length + uploading < MAX_PHOTOS) {
    const inp = h('input', { type: 'file', id: 'photoInput', class: 'vh', accept: 'image/*', multiple: true });
    inp.addEventListener('change', () => { const fs = Array.from(inp.files || []); inp.value = ''; addPhotos(i, fs); });
    grid.append(h('label', { class: 'add' + (sq.photos.length + uploading ? '' : ' first'), for: 'photoInput' }, icon('camera'), sq.photos.length + uploading ? 'Add more' : 'Add photos from this goal', inp));
  }
  return grid;
}
function paintPhotos() { const g = $('#photoGrid'); if (g && S.open >= 0) { g.replaceWith(photoGrid(S.open, get(S.open), editable())); sheet._sig = sheetSig(); } }

function memoryView(i, sq) {
  const date = h('input', { id: 'doneDate', type: 'date', max: ymd(new Date()) });
  date.value = sq.doneAt;
  date.addEventListener('change', () => { if (parseYmd(date.value)) putSquare(i, Object.assign({}, get(i), { doneAt: date.value })); });
  const note = h('textarea', { id: 'goalNote', rows: '2', maxlength: '200', placeholder: 'One line to remember it by' });
  note.value = sq.note; note.addEventListener('input', saveDraft);
  return [
    justDone ? h('p', { class: 'cheer' }, 'Done. Add the memory while it is fresh.') : null,
    h('h2', { class: 'goal-title' }, sq.text),
    sq.url ? linkEl(sq.url) : null,
    h('div', { class: 'field' }, h('span', { class: 'lbl' }, S.canUpload ? 'Memories' : 'Memories (this browser is not storing photos)'), photoGrid(i, sq, true)),
    h('div', { class: 'field' }, h('label', { for: 'goalNote' }, 'Note'), note),
    tellBlock(i),
    h('div', { class: 'when' }, h('label', { class: 'lbl', for: 'doneDate' }, 'Done on'), date, cheerBtn(i)),
    h('div', { class: 'foot' },
      h('button', { type: 'button', class: 'textbtn', onclick: () => { saveDraft.flush(); view = 'edit'; buildSheet(); } }, 'Edit the goal or link'),
      armBtn('undo', 'Mark as not done', 'Tap again to undo it', () => { putSquare(i, Object.assign({}, get(i), { done: false, doneAt: '', doneTs: 0 })); view = 'edit'; buildSheet(); }))
  ];
}
function readView(i, sq) {
  const perks = [];
  if (sq.text) perks.push(h('button', { type: 'button', class: 'btn small', onclick: () => addToMine([{ i, text: sq.text, url: sq.url }], false) }, icon('plus'), 'Add to my board'));
  if (sq.done && sq.text) perks.push(h('button', { type: 'button', class: 'btn quiet small', onclick: () => copyText('Saw you checked off "' + sq.text + '" on your goal bingo. Huge. Congrats!', 'Cheer copied. Send it over.') }, icon('heart'), 'Copy a cheer'));
  return [
    h('h2', { class: 'goal-title' }, sq.text || 'Nothing here yet'),
    sq.url ? linkEl(sq.url) : null,
    sq.note ? h('p', null, sq.note) : null,
    sq.photos.length ? photoGrid(i, sq, false) : null,
    h('div', { class: 'perks' }, perks)
  ];
}

async function shrink(file) {
  let src = null;
  try { src = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
  catch (e) {
    src = await new Promise((res, rej) => { const u = URL.createObjectURL(file), im = new Image(); im.onload = () => { URL.revokeObjectURL(u); res(im); }; im.onerror = () => { URL.revokeObjectURL(u); rej({ code: 'decode' }); }; im.src = u; });
  }
  const sw = src.width, sh = src.height, k = Math.min(1, 1600 / Math.max(sw, sh));
  const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(sw * k)); c.height = Math.max(1, Math.round(sh * k));
  c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
  if (src.close) src.close();
  const blob = await new Promise(res => c.toBlob(res, 'image/jpeg', 0.86));
  if (!blob) throw { code: 'decode' };
  return { blob, w: c.width, h: c.height };
}
async function addPhotos(i, files) {
  const room = MAX_PHOTOS - get(i).photos.length - uploading;
  if (files.length > room) toast('A square holds up to ' + MAX_PHOTOS + ' photos.');
  const todo = files.slice(0, Math.max(0, room));
  uploading += todo.length; paintPhotos();
  for (const f of todo) {
    try {
      const s = await shrink(f), r = await upload(s.blob, 'image/jpeg');
      const sq = Object.assign({}, get(i)); sq.photos = sq.photos.concat([{ id: r.id, w: s.w, h: s.h, at: Date.now() }]);
      uploading--; putSquare(i, sq);
    } catch (e) { uploading--; toast(uploadMsg(e)); }
    paintPhotos();
  }
}

/* ---------- lightbox ---------- */
const lightbox = $('#lightbox');
function openLightbox(i, k) {
  const sq = get(i), p = sq.photos[k]; if (!p) return;
  const im = h('img', { alt: 'Photo for: ' + sq.text }); im.src = photoUrl(p);
  const acts = [h('button', { type: 'button', class: 'btn onink small', onclick: () => lightbox.close() }, 'Close')];
  if (editable()) {
    let sure = false;
    const rm = h('button', { type: 'button', class: 'btn quiet small' }, 'Remove photo');
    rm.addEventListener('click', async () => {
      if (!sure) { sure = true; rm.textContent = 'Tap again to remove for good'; return; }
      const cur = Object.assign({}, get(i)); cur.photos = cur.photos.filter(x => x.id !== p.id);
      putSquare(i, cur); lightbox.close();
      dropBlob(p.id);
    });
    acts.push(rm);
  }
  lightbox.replaceChildren(im, h('div', { class: 'acts' }, acts));
  lightbox.showModal();
}
[sheet, lightbox].forEach(d => d.addEventListener('click', e => { if (e.target === d) d.close(); }));

/* ---------- settings ---------- */
const settings = $('#settings');
const saveSettings = debounce(applySettings, 500);
function openSettings(focusId) {
  if (!editable()) return;
  if (sheet.open) closeSheet();
  const fld = (id, label, attrs, val, help) => { const inp = h('input', Object.assign({ id, type: 'text', autocomplete: 'off' }, attrs)); inp.value = val; inp.addEventListener('input', saveSettings); return h('div', { class: 'field' }, h('label', { for: id }, label), inp, help ? h('p', { class: 'help' }, help) : null); };
  const seg = h('div', { class: 'seg', role: 'radiogroup', 'aria-label': 'Board size' }, [3, 4, 5].map(n => {
    const r = h('input', { type: 'radio', name: 'size', id: 'size' + n, value: String(n), checked: S.meta.size === n }); r.addEventListener('change', applySettings);
    return h('label', { for: 'size' + n }, r, n + ' × ' + n, h('small', null, n * n + ' goals'));
  }));
  settings.replaceChildren(
    h('div', { class: 'band' }, h('h2', { id: 'setH' }, 'Board settings'), h('button', { type: 'button', class: 'iconbtn', 'aria-label': 'Close', onclick: () => settings.close() }, icon('close'))),
    h('div', { class: 'sheet-body' },
      h('div', { class: 'two' }, fld('setTitle', 'Board name', { maxlength: '40' }, S.meta.title), fld('setYear', 'Year', { type: 'number', min: '2020', max: '2100', inputmode: 'numeric' }, S.meta.year)),
      fld('setPrize', 'Prize', { maxlength: '80', placeholder: 'What do you win for a bingo?' }, S.meta.prize, 'Shown at the top of the board for everyone you share it with.'),
      h('div', { class: 'field' }, h('span', { class: 'lbl' }, 'Board size'), seg, h('p', { class: 'help' }, 'Sizing down hides the extra squares. They come back if you size up again.')),
      h('div', { class: 'grp' }, h('h3', null, 'Who do you tell when you check one off?'),
        h('p', { class: 'help' }, 'Stays on this device. It addresses the message you get after each win.'),
        fld('buddyName', 'Their name', { maxlength: '40' }, S.buddy.name), fld('buddyContact', 'Their email or phone', { maxlength: '80', autocapitalize: 'off' }, S.buddy.contact)),
      (() => {
        const inp = h('input', { type: 'file', id: 'restoreInput', class: 'vh', accept: '.json,application/json' });
        inp.addEventListener('change', () => { const f = (inp.files || [])[0]; inp.value = ''; if (f) importBoard(f); });
        return h('div', { class: 'grp' }, h('h3', null, 'Keep it safe'),
          h('p', { class: 'help' }, 'This board is saved in this browser, on this device. A backup file holds everything, photos included, and is also how you move the board to another device.'),
          h('div', { class: 'perks' }, h('button', { type: 'button', class: 'btn quiet small', id: 'backupGo', onclick: exportBoard }, 'Download a backup'), h('label', { class: 'btn quiet small', for: 'restoreInput' }, 'Restore from a backup', inp)),
          h('p', { class: 'help', id: 'backupStatus', role: 'status' }, ''));
      })(),
      h('button', { type: 'button', class: 'btn block', onclick: () => settings.close() }, 'Done')));
  settings.showModal();
  if (focusId && $('#' + focusId)) $('#' + focusId).focus();
}
function applySettings() {
  if (!$('#setTitle') || !editable()) return;
  const m = Object.assign({}, S.meta);
  m.title = $('#setTitle').value.trim().slice(0, 40) || 'My board';
  const y = Math.round(+$('#setYear').value); if (y >= 2020 && y <= 2100) m.year = y;
  m.prize = $('#setPrize').value.trim().slice(0, 80);
  const r = $('input[name=size]:checked', settings); if (r) m.size = +r.value;
  if (JSON.stringify(m) !== JSON.stringify(S.meta)) { S.meta = m; putMeta(); }
  const b = { name: $('#buddyName').value.trim().slice(0, 40), contact: $('#buddyContact').value.trim().slice(0, 80) };
  if (b.name !== S.buddy.name || b.contact !== S.buddy.contact) { S.buddy = b; saveBuddy(); schedule(); }
}
settings.addEventListener('close', () => { saveSettings.flush(); settings.replaceChildren(); });
settings.addEventListener('click', e => { if (e.target === settings) settings.close(); });
$('#btnSettings').addEventListener('click', () => openSettings());
const savePrize = debounce(() => { if (!editable()) return; const v = $('#prizeInput').value.trim().slice(0, 80); if (v !== S.meta.prize) { S.meta = Object.assign({}, S.meta, { prize: v }); putMeta(); } }, 600);
$('#prizeInput').addEventListener('input', savePrize);
$('#prizeInput').addEventListener('blur', () => savePrize.flush());

/* ---------- recap dialog ---------- */
const recapDlg = $('#recapDlg');
const FORMATS = { tall: [1080, 1920, 'Tall', 'Stories, Reels'], square: [1080, 1080, 'Square', 'Feeds'], wide: [1920, 1080, 'Wide', 'TV, YouTube'] };
let rc = { state: 'idle', cancel: false, result: null, url: '' };
async function loadBitmap(p) {
  const url = photoUrl(p); let blob = null;
  try { const r = await fetch(url); if (r.ok) blob = await r.blob(); } catch (e) { blob = null; }
  if (blob) {
    const o = {}, m = Math.max(p.w || 0, p.h || 0);
    if (m > 1400) { o.resizeWidth = Math.round(p.w * 1400 / m); o.resizeHeight = Math.round(p.h * 1400 / m); o.resizeQuality = 'high'; }
    try { return await createImageBitmap(blob, o); } catch (e) { /* fall through to an image element */ }
  }
  return await new Promise((res, rej) => { const im = new Image(); im.crossOrigin = 'anonymous'; im.onload = () => res(im); im.onerror = () => rej(new Error('photo')); im.src = url; });
}
function recapItems() {
  return doneList().map(o => ({ text: o.sq.text, note: o.sq.note, date: fmtDate(o.sq.doneAt), hue: HUE_HEX[hueOf(o.i)], photos: o.sq.photos.map(p => ({ load: () => loadBitmap(p) })) }));
}
function openRecap() {
  if (!editable()) return;
  if (rc.url) URL.revokeObjectURL(rc.url);
  rc = { state: 'idle', cancel: false, result: null, url: '' };
  buildRecap(); recapDlg.showModal();
}
function buildRecap() {
  const st = stats(), items = recapItems(), secs = window.Recap ? window.Recap.estimate(items) : 0;
  const seg = h('div', { class: 'seg', role: 'radiogroup', 'aria-label': 'Video shape' }, Object.keys(FORMATS).map((k, n) => {
    const r = h('input', { type: 'radio', name: 'fmt', id: 'fmt-' + k, value: k, checked: n === 0 });
    return h('label', { for: 'fmt-' + k }, r, FORMATS[k][2], h('small', null, FORMATS[k][3]));
  }));
  const canvas = h('canvas', { id: 'recapCanvas', hidden: true, width: '1080', height: '1920' });
  const video = h('video', { id: 'recapVideo', controls: true, playsinline: true, hidden: true });
  recapDlg.replaceChildren(
    h('div', { class: 'band' }, h('h2', { id: 'rdH' }, 'Recap video'), h('button', { type: 'button', class: 'iconbtn', 'aria-label': 'Close', onclick: () => recapDlg.close() }, icon('close'))),
    h('div', { class: 'sheet-body' },
      h('p', null, plural(st.done, 'finished goal') + ' and ' + plural(st.photos, 'photo') + ' become one video, about ' + (secs >= 60 ? Math.floor(secs / 60) + ' min ' + (secs % 60) + ' s' : secs + ' seconds') + ' long, ending in a collage of every photo.'),
      h('div', { class: 'field', id: 'fmtField' }, h('span', { class: 'lbl' }, 'Shape'), seg),
      h('div', { class: 'stage' }, canvas, video),
      h('div', { class: 'bar', id: 'recapBar', hidden: true }, h('i', null)),
      h('p', { class: 'status', id: 'recapStatus', hidden: true }, ''),
      h('div', { id: 'recapActs', style: 'display:grid;gap:10px' }, h('button', { type: 'button', class: 'btn block', id: 'recapGo', onclick: runRecap }, 'Make the video'))));
}
function recapStatus(msg) { const s = $('#recapStatus'); if (s) { s.hidden = !msg; s.textContent = msg || ''; } }
async function runRecap() {
  if (!window.Recap) { recapStatus('The video maker did not load. Reload the page and try again.'); return; }
  const key = ($('input[name=fmt]:checked', recapDlg) || {}).value || 'tall', F = FORMATS[key], st = stats();
  const canvas = $('#recapCanvas'), bar = $('#recapBar'), acts = $('#recapActs');
  rc.state = 'working'; rc.cancel = false;
  $('#fmtField').hidden = true; canvas.hidden = false; $('#recapVideo').hidden = true; bar.hidden = false;
  acts.replaceChildren(h('button', { type: 'button', class: 'btn quiet block', onclick: () => { rc.cancel = true; } }, 'Cancel'));
  const info = {
    year: S.meta.year, title: S.meta.title, prize: st.lines ? S.meta.prize : '', done: st.done, total: st.total,
    statLine: st.done + ' of ' + st.total + ' goals' + (st.lines ? ' · ' + plural(st.lines, 'bingo', 'bingos') : ''),
    board: { size: st.n, cells: Array.from({ length: st.total }, (_, i) => ({ done: get(i).done, hue: HUE_HEX[hueOf(i)] })) }
  };
  try {
    const res = await window.Recap.render({ canvas, W: F[0], H: F[1], items: recapItems(), info, cancelled: () => rc.cancel || !recapDlg.open,
      onProgress: (p, msg) => { $('i', bar).style.width = Math.round(p * 100) + '%'; recapStatus(msg + (p > 0 && p < 1 ? ' · ' + Math.round(p * 100) + '%' : '')); } });
    rc.result = res; rc.state = 'ready'; rc.url = URL.createObjectURL(res.blob);
    const v = $('#recapVideo'); v.src = rc.url; v.hidden = false; canvas.hidden = true; bar.hidden = true;
    const mb = res.blob.size / 1048576;
    recapStatus('Ready: ' + Math.round(res.seconds) + ' seconds, ' + mb.toFixed(1) + ' MB.');
    acts.replaceChildren(
      canSendFile(res) ? h('button', { type: 'button', class: 'btn block', onclick: sendRecap }, 'Send or save the video') : null,
      h('button', { type: 'button', class: canSendFile(res) ? 'btn quiet block' : 'btn block', id: 'recapSave', onclick: saveRecap }, canSendFile(res) ? 'Download the file' : 'Save the video'),
      S.canUpload && S.mode === 'mine' ? h('button', { type: 'button', class: 'btn quiet block', id: 'recapPin', onclick: pinRecap }, 'Keep it on my board') : null,
      h('button', { type: 'button', class: 'textbtn', onclick: () => { buildRecap(); } }, 'Make it in another shape'));
  } catch (e) {
    rc.state = 'idle';
    if (!recapDlg.open) return;
    buildRecap();
    if (e && e.noEncoder) recapStatus('This browser cannot make videos. Open the board in Chrome, Edge or Safari and try again.');
    else if (!(e && e.cancelled)) recapStatus('The video could not be made. Try again, or pick another shape.');
  }
}
const recapFile = r => new File([r.blob], 'goal-bingo-' + S.meta.year + '.' + r.ext, { type: r.mime });
function canSendFile(r) { try { return !!(navigator.canShare && navigator.canShare({ files: [recapFile(r)] })); } catch (e) { return false; } }
function saveRecap() {
  const r = rc.result; if (!r) return;
  saveFile(r.blob, 'goal-bingo-' + S.meta.year + '.' + r.ext);
  recapStatus('Saved to your downloads. Send it like any other video.');
}
function sendRecap() {
  const r = rc.result; if (!r) return;
  navigator.share({ files: [recapFile(r)], title: S.meta.title + ' ' + S.meta.year }).catch(() => {});
}
async function pinRecap() {
  const r = rc.result; if (!r || !editable()) return;
  const btn = $('#recapPin'); if (btn) { btn.disabled = true; btn.textContent = 'Saving…'; }
  try {
    const old = S.meta.recap, up = await upload(r.blob);
    S.meta = Object.assign({}, S.meta, { recap: { id: up.id, at: Date.now(), kind: r.mime } }); putMeta();
    if (old && old.id !== up.id) dropBlob(old.id);
    recapStatus('It is on your board, on this device.');
    if (btn) btn.textContent = 'On your board';
  } catch (e) { recapStatus(uploadMsg(e)); if (btn) { btn.disabled = false; btn.textContent = 'Keep it on my board'; } }
}
recapDlg.addEventListener('close', () => { rc.cancel = true; const v = $('#recapVideo'); if (v) v.pause(); });
recapDlg.addEventListener('click', e => { if (e.target === recapDlg) recapDlg.close(); });

/* ---------- chart pointer and keys ---------- */
const chartBox = $('#chart');
const dayFromX = e => { const r = chartBox.getBoundingClientRect(); return (e.clientX - r.left - chart.M.l) / chart.pw * chart.days; };
chartBox.addEventListener('pointermove', e => { if (chart) chartShow(dayFromX(e)); });
chartBox.addEventListener('pointerdown', e => { if (chart) chartShow(dayFromX(e)); });
chartBox.addEventListener('pointerleave', chartHide);
chartBox.addEventListener('focus', () => { if (chart) chartShow(chart.at); });
chartBox.addEventListener('blur', chartHide);
chartBox.addEventListener('keydown', e => { if (!chart) return; if (e.key === 'ArrowLeft') { chartShow(chart.at - 7); e.preventDefault(); } if (e.key === 'ArrowRight') { chartShow(chart.at + 7); e.preventDefault(); } });
if ('ResizeObserver' in window) new ResizeObserver(() => schedule()).observe(chartBox);

/* ---------- example data, only for the local preview opened with #demo ---------- */
function demoPhoto(a, b, k) {
  const c = document.createElement('canvas'); c.width = k % 2 ? 900 : 1200; c.height = k % 2 ? 1200 : 900;
  const x = c.getContext('2d'), g = x.createLinearGradient(0, 0, c.width, c.height); g.addColorStop(0, a); g.addColorStop(1, b);
  x.fillStyle = g; x.fillRect(0, 0, c.width, c.height);
  x.fillStyle = 'rgba(255,255,255,.55)'; x.beginPath(); x.arc(c.width * 0.7, c.height * 0.3, c.width * 0.14, 0, 7); x.fill();
  x.fillStyle = 'rgba(22,20,43,.35)'; x.beginPath(); x.moveTo(0, c.height); x.lineTo(c.width * 0.4, c.height * 0.45); x.lineTo(c.width * 0.75, c.height * 0.8); x.lineTo(c.width, c.height * 0.6); x.lineTo(c.width, c.height); x.fill();
  return new Promise(res => c.toBlob(res, 'image/jpeg', 0.8)).then(blob => ({ blob, w: c.width, h: c.height }));
}
async function seedDemo() {
  const y = new Date().getFullYear();
  S.meta = { title: 'Example board', year: y, size: 5, prize: 'Weekend in Big Sur', recap: null };
  S.buddy = { name: 'Maya', contact: 'maya@example.com' };
  const goals = ['Read 12 books', 'Run a half marathon', 'Visit Lisbon', 'Learn to make ramen', 'Save $3,000 for a camera', 'Cook 20 new recipes', 'Call Grandma every month', 'Finish the pottery course', 'Try bouldering', 'Hike Half Dome', 'See a symphony live', 'No takeout for a month', 'Take Dad to a ball game', 'Write 10 letters', 'Volunteer at the food bank', 'Deadlift 225 lbs', 'Host a board game night', 'Photograph 50 strangers'];
  const done = { 0: '02-11', 1: '05-03', 2: '06-20', 3: '03-08', 4: '09-14', 6: '01-28', 8: '04-02', 12: '07-19', 16: '10-05', 17: '08-23' };
  goals.forEach((t, i) => { S.squares[i] = Object.assign(blank(), { text: t, url: i % 3 === 0 ? 'https://example.com/' : '' }); });
  let k = 0;
  for (const i of Object.keys(done)) {
    const sq = S.squares[i]; sq.done = true; sq.doneAt = y + '-' + done[i]; sq.doneTs = +i;
    if (+i !== 6 && +i !== 16) for (let n = 0; n < (+i % 3 === 0 ? 2 : 1); n++) {
      const ph = await demoPhoto(HUE_HEX[k % 6], HUE_HEX[(k + 2) % 6], k); k++;
      const up = await upload(ph.blob, 'image/jpeg'); sq.photos.push({ id: up.id, w: ph.w, h: ph.h, at: k });
    }
  }
  S.squares[1].note = 'Two hours, four minutes, and one very good burrito after.';
  schedule();
  if (location.hash.indexOf('demo-sheet') >= 0) setTimeout(() => openSquare(1), 300);
  if (location.hash.indexOf('demo-recap') >= 0) setTimeout(async () => { openRecap(); const r = $('#fmt-square'); if (r) r.checked = true; await runRecap(); console.log('RECAP_RESULT ' + rc.state + ' ' + (rc.result ? rc.result.ext + ' ' + rc.result.blob.size + ' ' + rc.result.seconds.toFixed(1) : 'none') + ' ' + ($('#recapStatus') || {}).textContent); }, 400);
}

/* ---------- drag a square onto another to swap them (mouse: drag; touch: press and hold, then drag) ---------- */
const boardEl = $('#board');
let drag = null, dragEndedAt = 0;
function tileAt(x, y) {
  const el = document.elementFromPoint(x, y), t = el && el.closest ? el.closest('.tile') : null;
  return t && t.parentNode === boardEl ? Array.prototype.indexOf.call(boardEl.children, t) : -1;
}
function dragStart() {
  const d = drag; if (!d || d.on) return;
  const r = d.el.getBoundingClientRect(), g = d.el.cloneNode(true);
  d.on = true; d.ox = d.x - r.left; d.oy = d.y - r.top;
  g.classList.remove('pop'); g.classList.add('ghost'); g.removeAttribute('aria-label'); g.setAttribute('aria-hidden', 'true'); g.tabIndex = -1;
  g.style.width = r.width + 'px'; g.style.height = r.height + 'px'; g.style.padding = getComputedStyle(d.el).padding;
  document.body.append(g); d.ghost = g;
  d.el.classList.add('lifting'); boardEl.classList.add('dragging');
  try { d.el.setPointerCapture(d.id); } catch (e) { /* events still reach the window */ }
  if (d.touch && navigator.vibrate) { try { navigator.vibrate(12); } catch (e) { /* no haptics */ } }
  dragMove(d.cx, d.cy);
}
function dragMove(x, y) {
  const d = drag; d.cx = x; d.cy = y;
  d.ghost.style.transform = 'translate(' + (x - d.ox) + 'px,' + (y - d.oy) + 'px) scale(1.08) rotate(-2deg)';
  const over = tileAt(x, y);
  if (over === d.over) return;
  if (d.over >= 0 && boardEl.children[d.over]) boardEl.children[d.over].classList.remove('drop');
  d.over = over;
  if (over >= 0 && over !== d.i) boardEl.children[over].classList.add('drop');
}
function dragEnd(commit) {
  const d = drag; if (!d) return;
  drag = null; clearTimeout(d.timer);
  if (!d.on) return;
  dragEndedAt = Date.now();
  d.ghost.remove(); d.el.classList.remove('lifting'); boardEl.classList.remove('dragging');
  if (d.over >= 0 && boardEl.children[d.over]) boardEl.children[d.over].classList.remove('drop');
  if (commit && d.over >= 0 && d.over !== d.i && editable()) swapSquares(d.i, d.over);
}
function swapSquares(a, b) {
  const A = get(a), B = get(b), before = stats().lines;
  putSquare(a, Object.assign({}, B)); putSquare(b, Object.assign({}, A));
  if (stats().lines > before) { celebrate(true); toast('Bingo! That move finishes a line.' + (S.meta.prize ? ' Prize: ' + S.meta.prize : '')); }
}
boardEl.addEventListener('pointerdown', e => {
  if (drag || !editable() || (e.pointerType === 'mouse' && e.button !== 0)) return;
  const el = e.target.closest ? e.target.closest('.tile') : null; if (!el || el.parentNode !== boardEl) return;
  const i = Array.prototype.indexOf.call(boardEl.children, el), sq = get(i);
  if (!sq.text && !sq.done) return;
  drag = { i, el, id: e.pointerId, x: e.clientX, y: e.clientY, cx: e.clientX, cy: e.clientY, on: false, touch: e.pointerType !== 'mouse', over: -1, ghost: null, timer: 0 };
  if (drag.touch) drag.timer = setTimeout(dragStart, 300);
});
window.addEventListener('pointermove', e => {
  const d = drag; if (!d || e.pointerId !== d.id) return;
  if (d.on) { dragMove(e.clientX, e.clientY); return; }
  const far = Math.hypot(e.clientX - d.x, e.clientY - d.y);
  if (d.touch) { if (far > 10) dragEnd(false); else { d.cx = e.clientX; d.cy = e.clientY; } }
  else if (far > 6) { d.cx = e.clientX; d.cy = e.clientY; dragStart(); }
});
window.addEventListener('pointerup', e => { if (drag && e.pointerId === drag.id) dragEnd(true); });
window.addEventListener('pointercancel', e => { if (drag && e.pointerId === drag.id) dragEnd(false); });
window.addEventListener('keydown', e => { if (e.key === 'Escape' && drag) dragEnd(false); });
boardEl.addEventListener('touchmove', e => { if (drag && drag.on && e.cancelable) e.preventDefault(); }, { passive: false });
boardEl.addEventListener('contextmenu', e => { if (drag) e.preventDefault(); });
boardEl.addEventListener('dragstart', e => e.preventDefault());
boardEl.addEventListener('click', e => { if (Date.now() - dragEndedAt < 80) { e.stopPropagation(); e.preventDefault(); } }, true);

/* ---------- boot ---------- */
function goMine() { try { history.replaceState(null, '', BASE); } catch (e) { /* same page */ } location.reload(); }
function sharedBanner() {
  const b = $('#banner'), goals = [];
  Object.keys(S.squares).forEach(k => { if (S.squares[k].text) goals.push({ i: +k, text: S.squares[k].text, url: S.squares[k].url }); });
  b.replaceChildren(
    h('span', null, h('b', null, S.meta.title), ' was shared with you' + (S.sharedAt ? ', as it stood on ' + fmtDate(S.sharedAt) + '.' : '.')),
    h('span', { class: 'acts' },
      goals.length ? h('button', { type: 'button', class: 'btn small', id: 'btnAddAll', onclick: () => addToMine(goals, true) }, 'Add these goals to my board') : null,
      h('button', { type: 'button', class: 'btn quiet small', id: 'btnMine', onclick: goMine }, 'Open my board')));
  b.hidden = false;
}
async function boot() {
  const m = /[#&]b=([A-Za-z0-9_-]+)/.exec(location.hash);
  let bad = false;
  if (m) {
    try {
      const d = await unpackBoard(m[1]);
      S.meta = d.meta; S.squares = d.squares; S.sharedAt = d.at; S.mode = 'shared'; S.canWrite = false; S.locked = false;
      sharedBanner(); schedule(); return;
    } catch (e) { bad = true; }
  }
  if (!bad && location.hash.indexOf('demo') >= 0) {
    demo = true; S.mode = 'demo'; S.canWrite = true; S.canUpload = true; S.locked = false;
    banner('Example board: nothing you change here is saved.');
    seedDemo(); schedule(); return;
  }
  idb = await openIdb(); await loadBlobs();
  const st = readStore();
  if (st) { S.meta = st.meta; S.squares = st.squares; S.buddy = st.buddy; }
  S.mode = 'mine'; S.canWrite = true; S.canUpload = !!idb; S.locked = false;
  let saves = true;
  try { localStorage.setItem(KEY + '.probe', '1'); localStorage.removeItem(KEY + '.probe'); } catch (e) { saves = false; }
  if (bad) banner('That board link is cut off or damaged, so this is your own board. Ask for the link again.');
  else if (!saves) banner('This browser is not saving anything right now (private browsing does that). Your board will be gone when you close the tab.');
  schedule();
}
window.addEventListener('hashchange', () => location.reload());
$('#btnShare').addEventListener('click', () => shareBoard(false));
renderAll();
boot();
})();
