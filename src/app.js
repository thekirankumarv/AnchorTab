import {
  parseSettings, resolveQuery, matchLinks, hostOf, normalizeUrl, dayKey, anchorFor, skyAt,
  activeMode, chooseMode, ridgePath, mix, siteName, applyPreset, engineError, keepWatching, watchLeft,
} from './core.js';
import { createWidgets } from './widgets.js';
import { putFile, getFile } from './files.js';
import { startGlass } from './glass.js';

const KEY = { settings: 'anchortab.settings', anchor: 'anchortab.anchor', photo: 'anchortab.photo' };
const $ = (id) => document.getElementById(id);
const root = document.documentElement;
const isExtension = location.protocol === 'chrome-extension:';
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

const read = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k, v) => {
  if (isExtension) chrome.storage.local.set({ [k]: v });
  try { localStorage.setItem(k, v); return true; } catch { return false; }
};

if (isExtension && read(KEY.settings) === null) {
  chrome.storage.local.get(Object.values(KEY)).then((saved) => {
    for (const [k, v] of Object.entries(saved)) try { localStorage.setItem(k, v); } catch {}
    if (saved[KEY.settings] && read(KEY.settings)) location.reload();
  });
}

let settings = parseSettings(read(KEY.settings));
const save = () => write(KEY.settings, JSON.stringify(settings));

const params = new URLSearchParams(location.search);
const previewMinute = Number(params.get('t'));
const now = () => {
  const d = new Date();
  if (previewMinute) d.setHours(0, previewMinute, 0, 0);
  return d;
};

// Scene
const LANDSCAPES = {
  ridges: {
    tint: '#22304a',
    smooth: false,
    layers: [
      { seed: 11, base: 0.46, amp: 0.24, rough: 0.5, d: 0.12 },
      { seed: 23, base: 0.38, amp: 0.26, rough: 0.55, d: 0.25 },
      { seed: 5, base: 0.33, amp: 0.3, rough: 0.6, d: 0.5, front: true },
      { seed: 41, base: 0.17, amp: 0.22, rough: 0.6, d: 0.75, front: true },
      { seed: 8, base: 0.02, amp: 0.16, rough: 0.65, d: 1, front: true },
    ],
  },
  dunes: {
    tint: '#6b4428',
    smooth: true,
    layers: [
      { seed: 3, base: 0.42, amp: 0.16, d: 0.15 },
      { seed: 17, base: 0.36, amp: 0.2, d: 0.35, front: true },
      { seed: 29, base: 0.18, amp: 0.2, d: 0.65, front: true },
      { seed: 2, base: 0.03, amp: 0.18, d: 1, front: true },
    ],
  },
};

let builtScene = null;
function buildLandscape(name) {
  const spec = LANDSCAPES[name];
  const back = $('layers-back');
  const front = $('layers-front');
  back.replaceChildren();
  front.replaceChildren();
  builtScene = name;
  if (!spec) return;
  spec.layers.forEach((l, i) => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 2400 800');
    svg.setAttribute('preserveAspectRatio', 'xMidYMax slice');
    svg.style.setProperty('--d', l.d);
    svg.innerHTML = `<defs><linearGradient id="g${i}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="var(--l${i})"/><stop offset="1" stop-color="var(--l${i}b)"/></linearGradient></defs>
      <path fill="url(#g${i})" d="${ridgePath(l.seed, { base: l.base, amp: l.amp, rough: l.rough, smooth: spec.smooth })}"/>`;
    (l.front ? front : back).append(svg);
  });
}

function paintLandscape(s) {
  const spec = LANDSCAPES[builtScene];
  if (!spec) return;
  const n = spec.layers.length;
  spec.layers.forEach((_, i) => {
    const t = i / (n - 1);
    // Far ridges catch the horizon glow; near ones fall back to the sky's own colour,
    // so sunset reads as violet silhouettes against orange rather than brown.
    const hazy = mix(mix(s.glow, s.top, 0.2 + 0.5 * t), spec.tint, 0.2 + 0.35 * t);
    const c = mix(hazy, '#04060b', 0.04 + t * (0.42 + 0.32 * s.stars));
    root.style.setProperty(`--l${i}`, c);
    root.style.setProperty(`--l${i}b`, mix(c, s.glow, 0.28 - 0.22 * t));
  });
}

function renderScene() {
  const d = now();
  const s = skyAt(d.getHours() * 60 + d.getMinutes());
  root.style.setProperty('--sky-top', s.top);
  root.style.setProperty('--sky-glow', s.glow);
  root.style.setProperty('--sea', s.sea);
  root.style.setProperty('--orb-x', (8 + s.x * 84).toFixed(2) + '%');
  root.style.setProperty('--orb-y', s.y.toFixed(3));
  root.style.setProperty('--orb-o', Math.min(1, Math.max(0, (Math.abs(s.x - 0.5) - 0.22) / 0.08)).toFixed(2));
  root.style.setProperty('--stars', s.stars.toFixed(2));
  root.style.setProperty('--plain', settings.plainColor);
  root.dataset.orb = s.body;
  root.style.setProperty('--day', (1 - s.stars).toFixed(2));
  root.dataset.animate = String(settings.animate && !reduceMotion);
  const photo = settings.scene === 'photo' && read(KEY.photo);
  const missing = (settings.scene === 'photo' && !photo) || (settings.scene === 'video' && !settings.hasVideo);
  const scene = missing ? 'ridges' : settings.scene;
  root.dataset.scene = scene;
  if (scene === 'video') loadVideo(); else stopVideo();
  document.querySelector('.photo').style.backgroundImage = photo ? `url(${photo})` : '';
  if (builtScene !== scene) buildLandscape(scene);
  paintLandscape(s);
}

const video = $('video');
let videoUrl = null;

async function loadVideo() {
  if (videoUrl) return;
  videoUrl = 'loading';
  try {
    const blob = await getFile('video');
    if (!blob) throw new Error('no video');
    videoUrl = URL.createObjectURL(blob);
    video.src = videoUrl;
    if (!document.hidden) video.play().catch(() => {});
  } catch {
    videoUrl = null;
    settings.hasVideo = false;
    save(); renderScene();
  }
}

function stopVideo() {
  if (!videoUrl || videoUrl === 'loading') return;
  video.pause();
  video.removeAttribute('src');
  video.load();
  URL.revokeObjectURL(videoUrl);
  videoUrl = null;
}

document.addEventListener('visibilitychange', () => {
  if (!videoUrl || videoUrl === 'loading') return;
  if (document.hidden) video.pause(); else video.play().catch(() => {});
});

function drawStars() {
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  document.querySelector('.stars').style.boxShadow = Array.from({ length: 160 }, () => {
    const a = (0.25 + rand() * 0.75).toFixed(2);
    return `${(rand() * 100).toFixed(2)}vw ${(rand() * 60).toFixed(2)}vh 0 ${rand() > 0.9 ? 0.6 : 0}px rgb(255 255 255 / ${a})`;
  }).join(',');
}

if (!reduceMotion) {
  let frame = 0;
  addEventListener('pointermove', (e) => {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      root.style.setProperty('--px', ((e.clientX / innerWidth) * 2 - 1).toFixed(3));
      root.style.setProperty('--py', ((e.clientY / innerHeight) * 2 - 1).toFixed(3));
    });
  });
}

// Clock
function renderClock() {
  const d = now();
  const parts = new Intl.DateTimeFormat([], {
    hour: 'numeric',
    minute: '2-digit',
    second: settings.showSeconds ? '2-digit' : undefined,
    hour12: settings.hour12,
    hourCycle: settings.hour12 ? 'h12' : 'h23',
  }).formatToParts(d);
  $('hm').textContent = parts.filter((p) => p.type !== 'dayPeriod').map((p) => p.value).join('').trim();
  $('ampm').textContent = parts.find((p) => p.type === 'dayPeriod')?.value ?? '';
  $('clock').dateTime = d.toISOString();
  $('date').textContent = d.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' });
  const h = d.getHours();
  $('rest').textContent = h < 5 ? 'Rest well' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : h < 22 ? 'Good evening' : 'Rest well';
}

let lastMinute = -1;
function tick() {
  renderClock();
  widgets.tick();
  const m = now().getMinutes();
  if (m !== lastMinute) {
    lastMinute = m;
    renderScene();
    renderMode();
    syncAnchor();
  }
}

// Modes
let mode = null;

const widgets = createWidgets({ layer: $('widgets'), getSettings: () => settings, getMode: () => mode, save, favicon });

function setEditing(on) {
  widgets.setEditing(on);
  $('edit-bar').hidden = !on;
  $('dock-bar').hidden = on;
  $('edit-widgets').setAttribute('aria-pressed', String(on));
  root.dataset.editing = String(on);
}

$('edit-widgets').addEventListener('click', () => setEditing(!widgets.editing));
$('edit-done').addEventListener('click', () => setEditing(false));
document.querySelectorAll('[data-add]').forEach((b) => b.addEventListener('click', () => widgets.add(b.dataset.add)));
$('settings-edit-widgets').addEventListener('click', () => { dialog.close(); setEditing(true); });

function renderMode() {
  const next = activeMode(settings, now());
  document.querySelectorAll('#modes button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === next)));
  moveLens();
  if (next === mode) return;
  mode = next;
  root.dataset.mode = mode;
  $('anchor').inert = mode === 'chill';
  $('rest').setAttribute('aria-hidden', String(mode !== 'chill'));
  renderDock();
  widgets.render();
  renderShelf();
}

document.querySelectorAll('#modes button').forEach((b) => b.addEventListener('click', () => {
  settings = chooseMode(settings, b.dataset.mode, now());
  save(); renderMode();
}));

// Anchor
const anchorText = $('anchor-text');
const anchorDone = $('anchor-done');
let anchor = null;

function syncAnchor() {
  let stored = null;
  try { stored = JSON.parse(read(KEY.anchor)); } catch {}
  anchor = anchorFor(stored, now());
  if (document.activeElement !== anchorText) anchorText.value = anchor?.text ?? '';
  $('anchor').classList.toggle('is-empty', !anchor);
  $('anchor').classList.toggle('is-done', !!anchor?.done);
  const label = !anchor ? "Set today's one thing" : anchor.done ? 'Mark not done' : 'Mark done';
  anchorDone.setAttribute('aria-label', label);
  anchorDone.title = label;
  anchorDone.setAttribute('aria-pressed', String(!!anchor?.done));
}

function saveAnchor(patch) {
  const text = anchorText.value.trim();
  const keep = anchor?.text === text ? { done: anchor.done } : {};
  const next = text ? { text, day: dayKey(now()), done: false, ...keep, ...patch } : null;
  write(KEY.anchor, JSON.stringify(next));
  syncAnchor();
}

anchorText.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') { e.preventDefault(); anchorText.blur(); }
  if (e.key === 'Escape') { anchorText.value = anchor?.text ?? ''; anchorText.blur(); }
});
anchorText.addEventListener('blur', () => saveAnchor());
anchorDone.addEventListener('click', () => (anchor ? saveAnchor({ done: !anchor.done }) : anchorText.focus()));

// Icons
function favicon(url) {
  if (isExtension) return chrome.runtime.getURL(`/_favicon/?pageUrl=${encodeURIComponent(url)}&size=64`);
  const host = hostOf(url);
  return host ? `https://www.google.com/s2/favicons?domain=${host}&sz=128` : '';
}

function hue(text) {
  let h = 0;
  for (const ch of text) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return h;
}

function linkIcon(link) {
  const tile = document.createElement('span');
  tile.className = 'tile';
  const label = link.name || hostOf(link.url) || '?';
  tile.dataset.letter = label[0].toUpperCase();
  tile.style.setProperty('--h', hue(hostOf(link.url) || label));
  const src = favicon(link.url);
  if (src) {
    tile.classList.add('has-icon');
    const img = new Image();
    img.alt = '';
    img.addEventListener('error', () => { img.remove(); tile.classList.remove('has-icon'); });
    img.src = src;
    tile.append(img);
  }
  return tile;
}

// Dock
const dockBar = $('dock-bar');

function renderDock() {
  if (!mode) return;
  $('dock').replaceChildren(...settings.links[mode].map((link) => {
    const a = document.createElement('a');
    a.className = 'dock-item';
    a.href = link.url;
    a.setAttribute('aria-label', link.name);
    a.append(linkIcon(link), Object.assign(document.createElement('span'), { className: 'tip', textContent: link.name }));
    return a;
  }));
}

if (!reduceMotion) {
  dockBar.addEventListener('pointermove', (e) => {
    for (const item of dockBar.querySelectorAll('.dock-item')) {
      const r = item.getBoundingClientRect();
      const dist = Math.abs(e.clientX - (r.left + r.width / 2));
      const s = 1 + 0.5 * Math.max(0, Math.cos(Math.min(dist / 150, 1) * (Math.PI / 2)));
      item.style.setProperty('--s', s.toFixed(3));
    }
  });
  dockBar.addEventListener('pointerleave', () => {
    dockBar.querySelectorAll('.dock-item').forEach((i) => i.style.removeProperty('--s'));
  });
}

$('dock-add').addEventListener('click', () => {
  openSettings();
  $('links-set').scrollIntoView({ block: 'start' });
  $('link-url').focus();
});

// Search
const q = $('q');
const list = $('suggest');
let options = [];
let active = -1;

function toast(text) {
  const t = $('toast');
  t.textContent = text;
  t.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { t.hidden = true; }, 2600);
}

async function run(choice) {
  if (!choice) return;
  if (choice.copy) {
    try {
      await navigator.clipboard.writeText(choice.copy);
      toast(`Question copied. Paste it into ${choice.engine}.`);
      await new Promise((r) => setTimeout(r, 700));
    } catch {}
  }
  if (choice.url) { location.href = choice.url; return; }
  if (isExtension && chrome.search?.query) chrome.search.query({ text: choice.text, disposition: 'CURRENT_TAB' });
  else location.href = 'https://www.google.com/search?q=' + encodeURIComponent(choice.text);
}

function renderSuggest() {
  const text = q.value;
  const resolved = resolveQuery(text, settings.engines, settings.searchWith);
  const all = [...settings.links[mode], ...settings.links[mode === 'work' ? 'chill' : 'work']];
  const unique = [...new Map(all.map((l) => [l.url, l])).values()];
  options = matchLinks(unique, text).slice(0, 4).map((l) => ({ label: l.name, meta: hostOf(l.url), url: l.url, link: l }));
  if (resolved) {
    const label = resolved.kind === 'url' ? resolved.url : text.trim();
    const meta = resolved.kind === 'engine' ? `${verb(resolved.engine)} ${resolved.engine}` : resolved.kind === 'url' ? 'Open' : 'Search the web';
    const option = { label, meta, ...resolved };
    if (settings.searchWith && resolved.kind === 'engine') options.unshift(option);
    else options.push(option);
  }
  active = options.length ? 0 : -1;
  list.replaceChildren(...options.map((o, i) => {
    const li = document.createElement('li');
    li.role = 'option';
    li.id = 'opt-' + i;
    const icon = o.link ? linkIcon(o.link)
      : o.kind === 'engine' ? linkIcon({ name: o.engine, url: o.url })
      : Object.assign(document.createElement('span'), { className: 'tile ghost' });
    li.append(icon, Object.assign(document.createElement('span'), { className: 'label', textContent: o.label }),
      Object.assign(document.createElement('span'), { className: 'meta', textContent: o.meta }));
    li.addEventListener('mousedown', (e) => { e.preventDefault(); run(o); });
    return li;
  }));
  list.hidden = !options.length || !text.trim();
  q.setAttribute('aria-expanded', String(!list.hidden));
  highlight();
}

function highlight() {
  [...list.children].forEach((li, i) => li.setAttribute('aria-selected', String(i === active)));
  if (active >= 0) q.setAttribute('aria-activedescendant', 'opt-' + active);
  else q.removeAttribute('aria-activedescendant');
}

q.addEventListener('input', renderSuggest);
q.addEventListener('focus', renderSuggest);
q.addEventListener('blur', () => { list.hidden = true; q.setAttribute('aria-expanded', 'false'); });
q.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    if (!options.length) return;
    active = (active + (e.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length;
    highlight();
  }
  if (e.key === 'Escape') { q.value = ''; renderSuggest(); q.blur(); }
});
$('search').addEventListener('submit', (e) => {
  e.preventDefault();
  run(options[active] ?? resolveQuery(q.value, settings.engines, settings.searchWith));
});

document.addEventListener('keydown', (e) => {
  const typing = e.target.closest?.('input, textarea, [contenteditable]') || $('settings').open;
  if (typing || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === '/') { e.preventDefault(); q.focus(); return; }
  if (e.key.length === 1 && e.key !== ' ' && !widgets.editing) q.focus();
  if (e.key === 'Escape' && widgets.editing) setEditing(false);
});

// Keep watching
const WATCH_KEY = 'anchortab.watching';
const YT_ICON = '<svg viewBox="0 0 16 12" width="14" height="10" aria-hidden="true"><rect width="16" height="12" rx="3" fill="#ff0033"/><path d="M6.4 3.4v5.2L10.6 6z" fill="#fff"/></svg>';

function readWatching() {
  if (isExtension) return chrome.storage.local.get(WATCH_KEY).then((r) => r[WATCH_KEY] ?? []);
  try { return Promise.resolve(JSON.parse(read(WATCH_KEY)) ?? []); } catch { return Promise.resolve([]); }
}

async function renderShelf() {
  const show = settings.watchShow === 'both' || (settings.watchShow === 'chill' && mode === 'chill');
  const all = show ? await readWatching() : [];
  const items = keepWatching(all, 10);
  $('shelf').hidden = !items.length;
  $('shelf-row').replaceChildren(...items.map((v) => {
    const thumb = Object.assign(document.createElement('span'), { className: 'watch-thumb' });
    thumb.append(Object.assign(new Image(), { src: `https://i.ytimg.com/vi/${encodeURIComponent(v.id)}/mqdefault.jpg`, alt: '', loading: 'lazy' }));
    const src = Object.assign(document.createElement('span'), { className: 'watch-src' });
    src.innerHTML = YT_ICON;
    src.append('YouTube');
    const bar = Object.assign(document.createElement('span'), { className: 'watch-bar' });
    bar.append(Object.assign(document.createElement('span'), { style: `width:${Math.round((v.time / v.duration) * 100)}%` }));
    const info = Object.assign(document.createElement('span'), { className: 'watch-info' });
    info.append(src,
      Object.assign(document.createElement('span'), { className: 'watch-title', textContent: v.title }),
      Object.assign(document.createElement('span'), { className: 'watch-left', textContent: watchLeft(v.time, v.duration) }),
      bar);
    const a = Object.assign(document.createElement('a'), {
      className: 'watch-card glass',
      href: `https://www.youtube.com/watch?v=${encodeURIComponent(v.id)}&t=${v.time}s`,
      title: v.channel ? `${v.title} by ${v.channel}` : v.title,
    });
    a.append(thumb, info);
    const del = Object.assign(document.createElement('button'), { type: 'button', className: 'watch-del', textContent: '×' });
    del.setAttribute('aria-label', `Remove ${v.title}`);
    del.addEventListener('click', () => {
      const rest = all.filter((x) => x.id !== v.id);
      if (isExtension) chrome.storage.local.set({ [WATCH_KEY]: rest });
      else { write(WATCH_KEY, JSON.stringify(rest)); renderShelf(); }
    });
    const li = document.createElement('li');
    li.append(a, del);
    return li;
  }));
}

if (isExtension) chrome.storage.onChanged.addListener((changes) => { if (changes[WATCH_KEY]) renderShelf(); });

// Search with
const AI_NAMES = ['Claude', 'ChatGPT', 'Gemini'];
const verb = (name) => (AI_NAMES.includes(name) ? 'Ask' : 'Search');
const engineBtn = $('engine-btn');
const engineMenu = $('engine-menu');
let menuActive = 0;

function engineChoices() {
  return [{ key: '', name: 'Web', url: 'https://www.google.com/search?q=%s' }, ...settings.engines];
}

function renderEngineButton() {
  const current = engineChoices().find((e) => e.key === (settings.searchWith ?? '')) ?? engineChoices()[0];
  if (current.key && !settings.engines.some((e) => e.key === current.key)) settings.searchWith = '';
  engineBtn.replaceChildren(current.key ? linkIcon({ name: current.name, url: current.url }) : Object.assign(document.createElement('span'), { className: 'web-icon' }));
  engineBtn.setAttribute('aria-label', `Search with ${current.name}. Change`);
  engineBtn.title = `Search with ${current.name}`;
  q.placeholder = current.key ? `${verb(current.name)} ${current.name}` : 'Search';
}

function renderEngineMenu() {
  const choices = engineChoices();
  engineMenu.replaceChildren(...choices.map((e, i) => {
    const li = document.createElement('li');
    li.role = 'option';
    li.setAttribute('aria-selected', String(i === menuActive));
    li.dataset.current = String(e.key === (settings.searchWith ?? ''));
    const icon = e.key ? linkIcon({ name: e.name, url: e.url }) : Object.assign(document.createElement('span'), { className: 'tile web-icon' });
    li.append(icon, Object.assign(document.createElement('span'), { className: 'label', textContent: e.name }),
      Object.assign(document.createElement('span'), { className: 'meta', textContent: e.key ? '!' + e.key : 'Default' }));
    li.addEventListener('mousedown', (ev) => { ev.preventDefault(); pickEngine(e.key); });
    return li;
  }));
}

function toggleEngineMenu(open) {
  engineMenu.hidden = !open;
  engineBtn.setAttribute('aria-expanded', String(open));
  if (open) {
    menuActive = Math.max(0, engineChoices().findIndex((e) => e.key === (settings.searchWith ?? '')));
    renderEngineMenu();
  }
}

function pickEngine(key) {
  settings.searchWith = key;
  save();
  toggleEngineMenu(false);
  renderEngineButton();
  q.focus();
  if (q.value) renderSuggest();
}

engineBtn.addEventListener('click', () => toggleEngineMenu(engineMenu.hidden));
engineBtn.addEventListener('blur', () => toggleEngineMenu(false));
engineBtn.addEventListener('keydown', (e) => {
  if (engineMenu.hidden && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { e.preventDefault(); toggleEngineMenu(true); return; }
  if (engineMenu.hidden) return;
  const n = engineChoices().length;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    menuActive = (menuActive + (e.key === 'ArrowDown' ? 1 : -1) + n) % n;
    renderEngineMenu();
  }
  if (e.key === 'Enter') { e.preventDefault(); pickEngine(engineChoices()[menuActive].key); }
  if (e.key === 'Escape') { e.preventDefault(); toggleEngineMenu(false); }
});

// Settings
const dialog = $('settings');
let editMode = 'work';

function renderScenePicker() {
  document.querySelectorAll('#scenes button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.scene === settings.scene)));
  const photo = read(KEY.photo);
  $('photo-swatch').style.backgroundImage = photo ? `url(${photo})` : '';
}

function setScene(scene) {
  settings.scene = scene;
  save(); renderScene(); renderScenePicker();
}

document.querySelectorAll('#scenes button').forEach((b) => b.addEventListener('click', () => {
  if (b.dataset.scene === 'photo' && !read(KEY.photo)) return $('photo-file').click();
  if (b.dataset.scene === 'video' && !settings.hasVideo) return $('video-file').click();
  setScene(b.dataset.scene);
}));

function renderLinkList() {
  document.querySelectorAll('#link-modes button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === editMode)));
  const links = settings.links[editMode];
  const refresh = () => { save(); renderDock(); renderLinkList(); };
  renderTopSites(links, refresh);
  $('link-list').replaceChildren(...links.map((link, i) => {
    const li = document.createElement('li');
    const up = Object.assign(document.createElement('button'), { type: 'button', className: 'round small', textContent: '↑', disabled: i === 0 });
    up.setAttribute('aria-label', `Move ${link.name} up`);
    up.addEventListener('click', () => {
      [links[i - 1], links[i]] = [links[i], links[i - 1]];
      refresh();
      $('link-list').children[i - 1]?.querySelector('button')?.focus();
    });
    const remove = Object.assign(document.createElement('button'), { type: 'button', className: 'round small', textContent: '×' });
    remove.setAttribute('aria-label', `Remove ${link.name}`);
    remove.addEventListener('click', () => { links.splice(i, 1); refresh(); });
    li.append(linkIcon(link), Object.assign(document.createElement('span'), { className: 'label', textContent: link.name }),
      Object.assign(document.createElement('span'), { className: 'meta', textContent: hostOf(link.url) }), up, remove);
    return li;
  }));
}

function renderTopSites(links, refresh) {
  if (!isExtension || !chrome.topSites) return;
  chrome.topSites.get((sites) => {
    const taken = new Set(links.map((l) => hostOf(l.url)));
    const fresh = sites.filter((s) => hostOf(s.url) && !taken.has(hostOf(s.url))).slice(0, 8);
    $('top-sites').hidden = !fresh.length;
    $('top-sites-list').replaceChildren(...fresh.map((site) => {
      const link = { name: siteName(site.title, site.url), url: new URL(site.url).origin };
      const b = Object.assign(document.createElement('button'), { type: 'button', className: 'chip' });
      b.setAttribute('aria-label', `Add ${link.name}`);
      b.append(linkIcon(link), Object.assign(document.createElement('span'), { textContent: link.name }));
      b.addEventListener('click', () => { links.push(link); refresh(); });
      return b;
    }));
  });
}

function addLink() {
  const url = normalizeUrl($('link-url').value);
  if (!url) { $('link-error').textContent = 'Enter a web address, like example.com.'; return; }
  const name = $('link-name').value.trim() || hostOf(url).split('.')[0];
  settings.links[editMode].push({ name: name.charAt(0).toUpperCase() + name.slice(1), url });
  save(); renderDock(); renderLinkList();
  $('link-name').value = $('link-url').value = $('link-error').textContent = '';
  $('link-name').focus();
}

$('link-add').addEventListener('click', addLink);
$('add-link').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addLink(); } });
document.querySelectorAll('#link-modes button').forEach((b) => b.addEventListener('click', () => { editMode = b.dataset.mode; renderLinkList(); }));

function openSettings() {
  $('set-12').checked = settings.hour12;
  $('set-seconds').checked = settings.showSeconds;
  $('set-animate').checked = settings.animate;
  $('set-watch').value = settings.watchShow;
  $('plain-color').value = settings.plainColor;
  $('set-auto').checked = settings.mode === 'auto';
  $('work-start').value = settings.workStart;
  $('work-end').value = settings.workEnd;
  editMode = mode;
  renderScenePicker();
  renderHours();
  renderLinkList();
  renderEngines();
  dialog.showModal();
}

$('open-settings').addEventListener('click', openSettings);
dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });

const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];
$('work-days').replaceChildren(...DAY_ORDER.map((d) => {
  const b = Object.assign(document.createElement('button'), {
    type: 'button',
    textContent: new Date(2026, 11, 6 + d).toLocaleDateString([], { weekday: 'short' }),
  });
  b.dataset.day = d;
  b.addEventListener('click', () => {
    settings.workDays = settings.workDays.includes(d) ? settings.workDays.filter((x) => x !== d) : [...settings.workDays, d];
    settings.override = null;
    save(); renderHours(); renderMode();
  });
  return b;
}));

function renderHours() {
  const off = settings.mode !== 'auto';
  $('hours').classList.toggle('is-off', off);
  $('hours').inert = off;
  $('work-days').querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(settings.workDays.includes(Number(b.dataset.day)))));
}

$('set-auto').addEventListener('change', (e) => {
  settings.mode = e.target.checked ? 'auto' : mode;
  settings.override = null;
  save(); renderHours(); renderMode();
});
for (const [id, field] of [['work-start', 'workStart'], ['work-end', 'workEnd']]) {
  $(id).addEventListener('change', (e) => {
    if (!e.target.value) return;
    settings[field] = e.target.value;
    settings.override = null;
    save(); renderMode();
  });
}

$('set-12').addEventListener('change', (e) => { settings.hour12 = e.target.checked; save(); renderClock(); });
$('set-seconds').addEventListener('change', (e) => { settings.showSeconds = e.target.checked; save(); renderClock(); });
$('plain-color').addEventListener('input', (e) => {
  settings.plainColor = e.target.value;
  setScene('plain');
});

$('set-watch').addEventListener('change', (e) => { settings.watchShow = e.target.value; save(); renderShelf(); });
$('set-animate').addEventListener('change', (e) => { settings.animate = e.target.checked; save(); renderScene(); });

$('video-pick').addEventListener('click', () => $('video-file').click());
$('video-file').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  const note = $('photo-note');
  if (file.size > 300 * 1024 * 1024) { note.textContent = 'That video is over 300 MB. Pick a shorter or smaller one.'; return; }
  note.textContent = 'Saving video…';
  try {
    await putFile('video', file);
    stopVideo();
    settings.hasVideo = true;
    note.textContent = 'Video saved. It plays muted on a loop and pauses when the tab is hidden.';
    setScene('video');
  } catch {
    note.textContent = "That video couldn't be saved. Try an MP4 or WebM file.";
  }
});

$('photo-pick').addEventListener('click', () => $('photo-file').click());
$('photo-file').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const note = $('photo-note');
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, 2560 / Math.max(bmp.width, bmp.height));
    const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(bmp.width * scale), height: Math.round(bmp.height * scale) });
    canvas.getContext('2d').drawImage(bmp, 0, 0, canvas.width, canvas.height);
    if (!write(KEY.photo, canvas.toDataURL('image/jpeg', 0.82))) throw new Error('quota');
    setScene('photo');
  } catch {
    note.textContent = "That photo couldn't be used. Try a smaller JPG or PNG.";
  }
  e.target.value = '';
});

function renderEngines() {
  const engines = settings.engines;
  $('engine-list').replaceChildren(...engines.map((engine, i) => {
    const up = Object.assign(document.createElement('button'), { type: 'button', className: 'round small', textContent: '↑', disabled: i === 0 });
    up.setAttribute('aria-label', `Move ${engine.name} up`);
    up.addEventListener('click', () => { [engines[i - 1], engines[i]] = [engines[i], engines[i - 1]]; save(); renderEngines(); });
    const remove = Object.assign(document.createElement('button'), { type: 'button', className: 'round small', textContent: '×' });
    remove.setAttribute('aria-label', `Remove ${engine.name}`);
    remove.addEventListener('click', () => { engines.splice(i, 1); save(); renderEngines(); renderEngineButton(); });
    const li = document.createElement('li');
    li.append(Object.assign(document.createElement('code'), { textContent: '!' + engine.key }),
      Object.assign(document.createElement('span'), { className: 'label', textContent: engine.name }),
      Object.assign(document.createElement('span'), { className: 'meta', textContent: hostOf(engine.url) }), up, remove);
    return li;
  }));
}

function addEngine() {
  const engine = {
    key: $('engine-key').value.trim().replace(/^!/, '').toLowerCase(),
    name: $('engine-name').value.trim(),
    url: $('engine-url').value.trim(),
  };
  const error = engineError(engine, settings.engines);
  $('engine-error').textContent = error;
  if (error) return;
  settings.engines.push(engine);
  save(); renderEngines();
  $('engine-key').value = $('engine-name').value = $('engine-url').value = '';
  $('engine-key').focus();
  renderEngineButton();
}

$('engine-add').addEventListener('click', addEngine);
$('add-engine').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addEngine(); } });

addEventListener('storage', (e) => {
  if (e.key === KEY.settings && !widgets.editing) { settings = parseSettings(e.newValue); mode = null; renderMode(); renderScene(); renderClock(); }
  if (e.key === KEY.anchor) syncAnchor();
});

function moveLens() {
  const on = document.querySelector('#modes button[aria-pressed=true]');
  if (!on) return;
  const lens = document.querySelector('#modes .lens');
  lens.style.setProperty('--lens-x', on.offsetLeft + 'px');
  lens.style.setProperty('--lens-w', on.offsetWidth + 'px');
}

fetch('preset.json').then((r) => (r.ok ? r.json() : null)).then((preset) => {
  const next = applyPreset(settings, preset);
  if (!next) return;
  settings = parseSettings(JSON.stringify(next));
  save();
  mode = null;
  renderMode(); renderScene(); renderClock();
}).catch(() => {});

renderEngineButton();
drawStars();
startGlass();
tick();
setInterval(tick, 1000);
document.body.classList.add('ready');
