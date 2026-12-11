import { parseIssue, sortStates, isClosed, widgetDims, resizeWidget, hourLabel, nextHours, clockEntries, placeOptions, weatherInfo, zoneLabel, zoneOffset, offsetLabel, widgetVisible, FOCUS_MINS, focusTotal, focusLeft, focusAdvance, focusClock, bookmarkFrom, dayKey, hostOf } from './core.js';
import { linearAvailable, getKeys, connect, disconnect, fetchIssue, setIssueState } from './linear.js';

const NAMES = { todo: 'To-do', notes: 'Notes', clocks: 'World clock', weather: 'Weather', linear: 'Linear', focus: 'Focus timer', bookmarks: 'Bookmarks' };
const THEMES = { linear: 'linear-theme', focus: 'focus-theme' };
const RESIZABLE = ['todo', 'notes'];
const NEXT_SIZE = { s: 'm', m: 'l', l: 's' };
const WEATHER_TTL = 30 * 60 * 1000;

const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter((c) => c != null && c !== false));
  return node;
};
const uid = () => Math.random().toString(36).slice(2, 10);

let zonesList = null;
const choosingCity = new Set();
function allZones() {
  zonesList ??= Intl.supportedValuesOf?.('timeZone') ?? [];
  return zonesList;
}

export function createWidgets({ layer, getSettings, getMode, save, favicon }) {
  let editing = false;
  let saveTimer = 0;
  const saveSoon = () => { clearTimeout(saveTimer); saveTimer = setTimeout(save, 400); };
  const list = () => getSettings().widgets;
  const find = (id) => list().find((w) => w.id === id);

  // Widgets have fixed pixel sizes but fractional positions, so a smaller window
  // packs them on top of each other. Shrink them all by how much smaller this
  // window is than the area the layout was made for: the largest one seen on
  // this device, or the one the user last arranged at full size.
  const AREA_KEY = 'anchortab.layoutArea';
  let scale = 1;
  let ref = null;
  try { ref = JSON.parse(localStorage.getItem(AREA_KEY)); } catch {}
  function fit() {
    const { width, height } = layer.getBoundingClientRect();
    if (!width || !height) return;
    if (!ref?.fixed && (!ref || width > ref.w || height > ref.h)) {
      ref = { w: Math.max(ref?.w ?? 0, width), h: Math.max(ref?.h ?? 0, height) };
      try { localStorage.setItem(AREA_KEY, JSON.stringify(ref)); } catch {}
    }
    scale = Math.min(1, width / ref.w, height / ref.h);
    document.documentElement.style.setProperty('--fit', scale);
  }
  function arranged() {
    if (scale < 1) return;
    const { width, height } = layer.getBoundingClientRect();
    ref = { w: width, h: height, fixed: true };
    try { localStorage.setItem(AREA_KEY, JSON.stringify(ref)); } catch {}
  }
  fit();
  addEventListener('resize', fit);

  function place(node, w) {
    const [width, height] = widgetDims(w);
    node.style.setProperty('--w', width + 'px');
    node.style.setProperty('--h', height + 'px');
    node.style.setProperty('--x', w.x);
    node.style.setProperty('--y', w.y);
  }

  function render() {
    const mode = getMode();
    layer.classList.toggle('is-editing', editing);
    layer.replaceChildren(...list().filter((w) => widgetVisible(w, mode)).map((w) => {
      const node = el('article', { className: `widget ${THEMES[w.type] ?? 'glass'} size-${w.size}` });
      node.dataset.id = w.id;
      node.dataset.type = w.type;
      node.setAttribute('aria-label', NAMES[w.type]);
      place(node, w);
      node.append(body(w));
      if (RESIZABLE.includes(w.type)) {
        const grip = el('span', { className: 'w-resize', title: 'Drag to resize' });
        grip.setAttribute('aria-hidden', 'true');
        node.append(grip);
      }
      if (editing) node.append(tools(w));
      return node;
    }));
    tick();
  }

  function rerender(id) {
    const node = layer.querySelector(`[data-id="${id}"]`);
    const w = find(id);
    if (!node || !w) return render();
    node.querySelector('.w-body').replaceWith(body(w));
    tick();
  }

  function tools(w) {
    const size = el('button', { type: 'button', className: 'w-tool', textContent: w.size.toUpperCase(), title: 'Change size' });
    size.setAttribute('aria-label', `Size ${w.size.toUpperCase()}, change size`);
    size.addEventListener('click', () => { w.size = NEXT_SIZE[w.size]; delete w.w; delete w.h; save(); render(); });

    const show = el('select', { className: 'w-tool', title: 'Show in' },
      ...[['both', 'Both modes'], ['work', 'Work only'], ['chill', 'Chill only']].map(([v, t]) => el('option', { value: v, textContent: t, selected: w.show === v })));
    show.setAttribute('aria-label', 'Show in');
    show.addEventListener('change', () => { w.show = show.value; save(); render(); });

    const remove = el('button', { type: 'button', className: 'w-tool danger', textContent: '×', title: 'Remove widget' });
    remove.setAttribute('aria-label', `Remove ${NAMES[w.type]}`);
    remove.addEventListener('click', () => {
      getSettings().widgets = list().filter((x) => x !== w);
      save(); render();
    });
    return el('div', { className: 'w-tools' }, w.type === 'focus' ? '' : size, show, remove);
  }

  function body(w) {
    const wrap = el('div', { className: 'w-body' });
    ({ todo, notes, clocks, weather, linear, focus, bookmarks })[w.type](w, wrap);
    return wrap;
  }

  function todo(w, wrap) {
    w.data.items ??= [];
    const items = w.data.items;
    const left = items.filter((i) => !i.done).length;
    const input = el('input', { className: 'w-input', placeholder: 'Add a task', maxLength: 120 });
    input.setAttribute('aria-label', 'New task');
    input.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || !input.value.trim()) return;
      items.push({ id: uid(), text: input.value.trim(), done: false });
      save(); rerender(w.id);
      layer.querySelector(`[data-id="${w.id}"] .w-input`)?.focus();
    });
    const rows = items.map((item) => {
      const check = el('button', { type: 'button', className: 'w-check' });
      check.setAttribute('role', 'checkbox');
      check.setAttribute('aria-checked', String(item.done));
      check.setAttribute('aria-label', item.text);
      check.addEventListener('click', () => { item.done = !item.done; save(); rerender(w.id); });
      const del = el('button', { type: 'button', className: 'w-del', textContent: '×' });
      del.setAttribute('aria-label', `Delete ${item.text}`);
      del.addEventListener('click', () => { w.data.items = items.filter((i) => i !== item); save(); rerender(w.id); });
      return el('li', { className: item.done ? 'done' : '' }, check, el('span', { textContent: item.text }), del);
    });
    const clear = items.some((i) => i.done) && el('button', { type: 'button', className: 'w-link', textContent: 'Clear done' });
    if (clear) clear.addEventListener('click', () => { w.data.items = items.filter((i) => !i.done); save(); rerender(w.id); });
    wrap.append(
      el('header', {}, el('h3', { textContent: 'To-do' }), el('span', { className: 'w-meta', textContent: items.length ? `${left} left` : '' })),
      input,
      rows.length ? el('ul', { className: 'w-todo' }, ...rows) : el('p', { className: 'w-empty', textContent: 'Nothing yet. Type a task and press Enter.' }),
      clear || '',
    );
  }

  function notes(w, wrap) {
    const area = el('textarea', { className: 'w-notes', placeholder: 'Write anything…', value: w.data.text ?? '', spellcheck: true });
    area.setAttribute('aria-label', 'Notes');
    area.addEventListener('input', () => { w.data.text = area.value; saveSoon(); });
    wrap.append(el('header', {}, el('h3', { textContent: 'Notes' })), area);
  }

  function clocks(w, wrap) {
    const entries = clockEntries(w.data.zones);
    const add = el('button', { type: 'button', className: 'w-unit', textContent: '+', title: 'Add a city' });
    add.setAttribute('aria-label', 'Add a city');
    add.addEventListener('click', () => openPicker(w));
    wrap.append(el('header', {}, el('h3', { textContent: 'World clock' }), add));
    if (choosingCity.has(w.id)) {
      return placePicker(w, wrap, 'Search a city', (p) => {
        if (!p.timezone) return;
        if (!entries.some((e) => e.zone === p.timezone && e.name === p.name)) entries.push({ zone: p.timezone, name: p.name });
        w.data.zones = entries;
      }, { offlineZones: true });
    }
    const rows = entries.map((entry) => {
      const del = el('button', { type: 'button', className: 'w-del', textContent: '×' });
      del.setAttribute('aria-label', `Remove ${entry.name}`);
      del.addEventListener('click', () => { w.data.zones = entries.filter((e) => e !== entry); save(); rerender(w.id); });
      const li = el('li', {},
        el('span', { className: 'z-name', textContent: entry.name }),
        el('span', { className: 'z-diff' }),
        el('span', { className: 'z-time' }),
        del);
      li.dataset.zone = entry.zone;
      return li;
    });
    wrap.append(rows.length ? el('ul', { className: 'w-zones' }, ...rows) : el('p', { className: 'w-empty', textContent: 'Click + to add a city.' }));
  }

  function statusIcon(state) {
    const svg = {
      triage: '<circle cx="7" cy="7" r="5.5" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M5 7h4M7.5 5.5 9 7 7.5 8.5" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>',
      backlog: '<circle cx="7" cy="7" r="5.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-dasharray="1.4 1.6"/>',
      unstarted: '<circle cx="7" cy="7" r="5.5" fill="none" stroke="currentColor" stroke-width="1.5"/>',
      started: '<circle cx="7" cy="7" r="5.5" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M7 3.5a3.5 3.5 0 0 1 0 7z" fill="currentColor"/>',
      completed: '<circle cx="7" cy="7" r="6.25" fill="currentColor"/><path d="M4.4 7.2l1.8 1.8 3.5-3.6" fill="none" stroke="#101113" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>',
      canceled: '<circle cx="7" cy="7" r="6.25" fill="currentColor"/><path d="M5 5l4 4M9 5l-4 4" stroke="#101113" stroke-width="1.5" stroke-linecap="round"/>',
    }[state.type] ?? '<circle cx="7" cy="7" r="5.5" fill="none" stroke="currentColor" stroke-width="1.5"/>';
    return `<svg viewBox="0 0 14 14" width="14" height="14" aria-hidden="true" style="color:${state.color}">${svg}</svg>`;
  }

  const live = new Map();
  const liveKey = (ws, id) => `${ws}/${id}`;
  let menu = null;
  const closeMenu = () => { menu?.remove(); menu = null; };
  addEventListener('pointerdown', (e) => { if (menu && !menu.contains(e.target)) closeMenu(); });
  addEventListener('keydown', (e) => { if (e.key === 'Escape') closeMenu(); });

  function openStateMenu(button, key, issue, data, onPicked) {
    closeMenu();
    const r = button.getBoundingClientRect();
    menu = el('ul', { className: 'lin-menu', role: 'listbox' }, ...sortStates(data.team.states.nodes).map((st) => {
      const icon = el('span');
      icon.innerHTML = statusIcon(st);
      const li = el('li', { role: 'option' }, icon, el('span', { textContent: st.name }));
      li.setAttribute('aria-selected', String(st.id === data.state.id));
      li.tabIndex = 0;
      const pick = async () => {
        closeMenu();
        try {
          data.state = await setIssueState(key, data.id, st.id);
          onPicked();
        } catch {
          toastIn(button, "Couldn't change the status in Linear.");
        }
      };
      li.addEventListener('click', pick);
      li.addEventListener('keydown', (e) => { if (e.key === 'Enter') pick(); });
      return li;
    }));
    menu.style.left = r.left + 'px';
    menu.style.top = r.bottom + 6 + 'px';
    document.body.append(menu);
    menu.querySelector('[aria-selected=true]')?.focus();
  }

  function toastIn(near, text) {
    const note = near.closest('.widget')?.querySelector('.lin-note');
    if (note) note.textContent = text;
  }

  let dragFrom = -1;

  function linear(w, wrap) {
    const d = w.data;
    d.issues ??= [];
    const logo = el('span', { className: 'lin-logo' });
    logo.innerHTML = '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><rect width="16" height="16" rx="4" fill="#5e6ad2"/><path d="M4 9.5l2.5 2.5M4 7l5 5M5 5l6 6M7.5 4.2l4.3 4.3" stroke="#fff" stroke-width="1.2" stroke-linecap="round"/></svg>';
    const meta = el('span', { className: 'w-meta', textContent: d.issues.length ? `${d.issues.length} ${d.issues.length === 1 ? 'issue' : 'issues'}` : '' });
    wrap.append(el('header', {}, el('h3', {}, logo, 'My issues'), meta));

    if (choosingCity.has(w.id)) return connectPanel(w, wrap);

    const rows = d.issues.map((issue) => {
      const ws = issue.ws ?? d.workspace;
      const slot = el('span', { className: 'lin-slot' });
      const title = el('span', { className: 'lin-title', textContent: issue.title });
      const link = el(ws ? 'a' : 'span', { className: 'lin-link', ...(ws ? { href: `https://linear.app/${ws}/issue/${issue.id}`, title: `${issue.id} in ${ws}` } : {}) },
        el('span', { className: 'lin-id', textContent: issue.id }), title);
      const del = el('button', { type: 'button', className: 'w-del', textContent: '×' });
      del.setAttribute('aria-label', `Remove ${issue.id}`);
      del.addEventListener('click', () => { d.issues = d.issues.filter((i) => i !== issue); save(); rerender(w.id); });
      const li = el('li', {}, slot, link, del);
      li.dataset.ws = ws ?? '';
      if (!editing) {
        li.draggable = true;
        link.draggable = false;
        li.addEventListener('dragstart', (e) => {
          dragFrom = d.issues.indexOf(issue);
          e.dataTransfer.effectAllowed = 'move';
          li.classList.add('dragging');
        });
        li.addEventListener('dragend', () => li.classList.remove('dragging'));
        li.addEventListener('dragover', (e) => {
          if (dragFrom < 0) return;
          e.preventDefault();
          const box = li.getBoundingClientRect();
          const below = e.clientY > box.top + box.height / 2;
          li.classList.toggle('drop-below', below);
          li.classList.toggle('drop-above', !below);
        });
        li.addEventListener('dragleave', () => li.classList.remove('drop-above', 'drop-below'));
        li.addEventListener('drop', (e) => {
          e.preventDefault();
          const below = li.classList.contains('drop-below');
          li.classList.remove('drop-above', 'drop-below');
          if (dragFrom < 0 || d.issues[dragFrom] === issue) { dragFrom = -1; return; }
          const [moved] = d.issues.splice(dragFrom, 1);
          const at = d.issues.indexOf(issue) + (below ? 1 : 0);
          d.issues.splice(at, 0, moved);
          dragFrom = -1;
          save(); rerender(w.id);
        });
      }
      li._fill = (key, data) => {
        if (data.title && data.title !== issue.title) { issue.title = data.title; title.textContent = data.title; saveSoon(); }
        li.classList.toggle('done', isClosed(data.state));
        const btn = el('button', { type: 'button', className: 'lin-status', title: `${data.state.name}. Click to change` });
        btn.innerHTML = statusIcon(data.state);
        btn.setAttribute('aria-label', `Status ${data.state.name}, change`);
        btn.addEventListener('click', () => openStateMenu(btn, key, issue, data, () => li._fill(key, data)));
        slot.replaceChildren(btn);
        li.classList.add('live');
        const lis = [...wrap.querySelectorAll('.lin-list li')];
        if (lis.every((x) => x.classList.contains('live'))) meta.textContent = `${lis.filter((x) => !x.classList.contains('done')).length} open`;
      };
      return li;
    });

    const input = el('input', { className: 'lin-input', placeholder: d.workspace ? 'Issue ID or link' : 'Paste an issue link to start' });
    input.setAttribute('aria-label', 'Add a Linear issue by ID or link');
    const note = el('p', { className: 'lin-note', textContent: !d.workspace && d.issues.length ? 'Paste any one issue link to reconnect your workspace.' : '' });
    input.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || !input.value.trim()) return;
      const parsed = parseIssue(input.value);
      if (!parsed) { note.textContent = 'Enter an issue ID like ENG-123, or paste an issue link.'; return; }
      if (!parsed.workspace && !d.workspace) { note.textContent = 'Paste one issue link first so AnchorTab knows your workspace. After that, IDs work too.'; return; }
      if (parsed.workspace) {
        for (const i of d.issues) i.ws ??= d.workspace;
        d.workspace = parsed.workspace;
      }
      const ws = parsed.workspace ?? d.workspace;
      const existing = d.issues.find((i) => i.id === parsed.id && (i.ws ?? d.workspace) === ws);
      if (existing) { if (parsed.title) existing.title = parsed.title; }
      else d.issues.unshift({ id: parsed.id, ws, title: parsed.title ?? '' });
      save(); rerender(w.id);
      layer.querySelector(`[data-id="${w.id}"] .lin-input`)?.focus();
    });

    const foot = el('footer', { className: 'lin-foot' });
    wrap.append(
      el('div', { className: 'lin-add' }, input),
      note,
      rows.length ? el('ul', { className: 'lin-list' }, ...rows) : el('p', { className: 'w-empty', textContent: d.workspace ? 'No issues yet. Add the ones you are working on.' : 'Copy an issue link in Linear (Cmd+Shift+,) and paste it here.' }),
      foot,
    );

    if (!linearAvailable() || !d.workspace) return;
    getKeys().then((keys) => {
      const connected = keys[d.workspace];
      const button = el('button', { type: 'button', className: 'lin-ws' });
      if (connected) {
        button.textContent = `${d.workspace}, live`;
        button.title = 'Statuses come from Linear. Click to disconnect.';
        button.addEventListener('click', async () => { await disconnect(d.workspace); live.clear(); rerender(w.id); });
      } else {
        button.textContent = 'Show live status';
        button.title = 'Connect your Linear account to see and change real statuses';
        button.addEventListener('click', () => { choosingCity.add(w.id); rerender(w.id); });
      }
      foot.replaceChildren(button);
      for (const li of rows) {
        const key = keys[li.dataset.ws];
        const issue = d.issues[rows.indexOf(li)];
        if (!key || !issue) continue;
        const k = liveKey(li.dataset.ws, issue.id);
        const cached = live.get(k);
        if (cached && Date.now() - cached.at < 60000) { li._fill(key, cached.data); continue; }
        fetchIssue(key, issue.id).then((data) => {
          if (!data) return;
          live.set(k, { at: Date.now(), data });
          li._fill(key, data);
        }).catch(() => { note.textContent = "Couldn't reach Linear. Statuses will show when it's back."; });
      }
    });
  }

  function connectPanel(w, wrap) {
    const input = el('input', { className: 'lin-input', type: 'password', placeholder: 'lin_api_…', autocomplete: 'off' });
    input.setAttribute('aria-label', 'Linear personal API key');
    const note = el('p', { className: 'lin-note' });
    const help = el('p', { className: 'w-empty' },
      'In Linear, open ',
      el('a', { href: 'https://linear.app/settings/account/security', textContent: 'Settings, Security & access', target: '_blank' }),
      ', create a personal API key, and paste it here. It stays on this computer and is only sent to Linear.');
    const go = el('button', { type: 'button', className: 'lin-btn primary', textContent: 'Connect' });
    const cancel = el('button', { type: 'button', className: 'lin-btn', textContent: 'Cancel' });
    const submit = async () => {
      if (!input.value.trim()) return;
      go.disabled = true;
      note.textContent = '';
      try {
        const ws = await connect(input.value);
        if (ws !== w.data.workspace) note.textContent = `That key is for ${ws}. Statuses show for issues from ${ws}.`;
        choosingCity.delete(w.id);
        live.clear();
        rerender(w.id);
      } catch {
        go.disabled = false;
        note.textContent = 'Linear did not accept that key. Check it and try again.';
      }
    };
    go.addEventListener('click', submit);
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); if (e.key === 'Escape') cancel.click(); });
    cancel.addEventListener('click', () => { choosingCity.delete(w.id); rerender(w.id); });
    wrap.append(help, input, note, el('div', { className: 'lin-actions' }, cancel, go));
    queueMicrotask(() => input.focus());
  }

  function openPicker(w) {
    choosingCity.add(w.id);
    rerender(w.id);
    layer.querySelector(`[data-id="${w.id}"] .w-input`)?.focus();
  }

  function weather(w, wrap) {
    const d = w.data;
    const title = el('button', { type: 'button', className: 'w-city', textContent: d.name || 'Weather', title: 'Change city' });
    title.addEventListener('click', () => openPicker(w));
    const unit = el('button', { type: 'button', className: 'w-unit', textContent: d.unit === 'f' ? '°F' : '°C', title: 'Switch units' });
    unit.setAttribute('aria-label', d.unit === 'f' ? 'Fahrenheit, switch to Celsius' : 'Celsius, switch to Fahrenheit');
    unit.addEventListener('click', () => { d.unit = d.unit === 'f' ? 'c' : 'f'; clearCache(w); save(); rerender(w.id); });
    wrap.append(el('header', {}, title, unit));
    if (!d.lat || choosingCity.has(w.id)) {
      return placePicker(w, wrap, 'Search a city', (p) => {
        Object.assign(d, { lat: p.lat, lon: p.lon, name: p.name, region: p.region });
        clearCache(w);
      }, { required: !d.lat });
    }
    const out = el('div', { className: 'w-weather' }, el('p', { className: 'w-empty', textContent: 'Loading…' }));
    wrap.append(out);
    loadWeather(w).then((data) => paintWeather(w, out, data)).catch(() => {
      out.replaceChildren(el('p', { className: 'w-empty', textContent: "Couldn't load the weather. It will try again on the next new tab." }));
    });
  }

  function placePicker(w, wrap, placeholder, onPick, { required = false, offlineZones = false } = {}) {
    const input = el('input', { className: 'w-input', placeholder });
    input.setAttribute('aria-label', placeholder);
    input.setAttribute('role', 'combobox');
    input.setAttribute('aria-expanded', 'false');
    const results = el('ul', { className: 'w-places', role: 'listbox' });
    const hint = 'Type a few letters, then pick from the list.';
    const note = el('p', { className: 'w-empty', textContent: hint });
    let places = [];
    let active = 0;
    let timer = 0;
    let seq = 0;

    const close = () => { choosingCity.delete(w.id); rerender(w.id); };
    const choose = (p) => { onPick(p); choosingCity.delete(w.id); save(); rerender(w.id); };
    const paint = () => {
      input.setAttribute('aria-expanded', String(places.length > 0));
      results.replaceChildren(...places.map((p, i) => {
        const li = el('li', { role: 'option' }, el('span', { className: 'p-name', textContent: p.name }), el('span', { className: 'p-region', textContent: p.region }));
        li.setAttribute('aria-selected', String(i === active));
        li.addEventListener('mousedown', (e) => { e.preventDefault(); choose(p); });
        return li;
      }));
    };
    const offline = (q) => {
      const key = q.toLowerCase().replaceAll(' ', '_');
      return allZones().filter((z) => z.toLowerCase().includes(key)).slice(0, 8)
        .map((z) => ({ name: zoneLabel(z), region: z.replaceAll('_', ' '), timezone: z }));
    };
    input.addEventListener('input', () => {
      clearTimeout(timer);
      const q = input.value.trim();
      if (q.length < 2) { places = []; paint(); note.textContent = hint; return; }
      timer = setTimeout(async () => {
        const mine = ++seq;
        let found;
        try {
          const r = await fetch(`https://geocoding-api.open-meteo.com/v1/search?count=8&name=${encodeURIComponent(q)}`);
          found = placeOptions((await r.json()).results);
        } catch {
          found = offlineZones ? offline(q) : [];
          if (mine === seq && !found.length) { note.textContent = "Couldn't reach the city search. Check your connection."; return; }
        }
        if (mine !== seq) return;
        places = found;
        active = 0;
        note.textContent = found.length ? '' : `Nothing matches "${q}". Try another spelling, like Mangaluru for Mangalore.`;
        paint();
      }, 250);
    });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        if (!places.length) return;
        active = (active + (e.key === 'ArrowDown' ? 1 : -1) + places.length) % places.length;
        paint();
      }
      if (e.key === 'Enter') { e.preventDefault(); if (places[active]) choose(places[active]); }
      if (e.key === 'Escape' && !required) close();
    });
    wrap.append(input, note, results);
  }

  const cacheKey = (w) => 'anchortab.weather3.' + w.id;
  function clearCache(w) { try { localStorage.removeItem(cacheKey(w)); } catch {} }

  async function loadWeather(w) {
    try {
      const cached = JSON.parse(localStorage.getItem(cacheKey(w)));
      if (cached && Date.now() - cached.at < WEATHER_TTL) return cached.data;
    } catch {}
    const { lat, lon, unit } = w.data;
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,weather_code,is_day&hourly=temperature_2m,weather_code,is_day&daily=weather_code,temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=5${unit === 'f' ? '&temperature_unit=fahrenheit' : ''}`;
    const r = await fetch(url);
    if (!r.ok) throw new Error('weather ' + r.status);
    const data = await r.json();
    try { localStorage.setItem(cacheKey(w), JSON.stringify({ at: Date.now(), data })); } catch {}
    return data;
  }

  function paintWeather(w, out, data) {
    const now = weatherInfo(data.current.weather_code, data.current.is_day !== 0);
    const t = (n) => Math.round(n) + '°';
    const days = data.daily.time.slice(1, 5).map((day, i) => {
      const info = weatherInfo(data.daily.weather_code[i + 1]);
      return el('li', {},
        el('span', { textContent: new Date(day + 'T12:00').toLocaleDateString([], { weekday: 'short' }) }),
        el('span', { textContent: info.icon, title: info.label }),
        el('span', { className: 'w-meta', textContent: `${t(data.daily.temperature_2m_max[i + 1])} ${t(data.daily.temperature_2m_min[i + 1])}` }));
    });
    const hours = nextHours(data, w.size === 's' ? 3 : 5).map((h) => {
      const info = weatherInfo(h.code, h.isDay);
      return el('li', {},
        el('span', { className: 'w-meta', textContent: hourLabel(h.time, getSettings().hour12) }),
        el('span', { className: 'h-icon', textContent: info.icon, title: info.label }),
        el('span', { textContent: t(h.temp) }));
    });
    out.replaceChildren(
      el('div', { className: 'w-now' },
        el('span', { className: 'w-icon', textContent: now.icon }),
        el('span', { className: 'w-temp', textContent: t(data.current.temperature_2m) })),
      el('p', { className: 'w-meta', textContent: `${now.label}  ${t(data.daily.temperature_2m_max[0])} / ${t(data.daily.temperature_2m_min[0])}` }),
      el('ul', { className: 'w-hours' }, ...hours),
      w.size === 'l' ? el('ul', { className: 'w-days' }, ...days) : '',
    );
  }

  function tick() {
    const now = new Date();
    for (const node of layer.querySelectorAll('[data-type=focus]')) paintFocus(node, find(node.dataset.id), now.getTime());
    const local = -now.getTimezoneOffset();
    const fmt = (zone) => now.toLocaleTimeString([], { timeZone: zone, hour: 'numeric', minute: '2-digit', hour12: getSettings().hour12 });
    for (const li of layer.querySelectorAll('.w-zones li')) {
      const zone = li.dataset.zone;
      li.querySelector('.z-time').textContent = fmt(zone);
      const diff = zoneOffset(zone, now) - local;
      const there = now.toLocaleDateString('en-CA', { timeZone: zone });
      const here = now.toLocaleDateString('en-CA');
      li.querySelector('.z-diff').textContent = offsetLabel(diff) + (there > here ? ', tomorrow' : there < here ? ', yesterday' : '');
    }
  }

  function focus(w, wrap) {
    const d = w.data;
    const running = !!d.endsAt;
    const idle = !running && d.left == null;
    const chips = el('div', { className: 'f-mins' }, ...FOCUS_MINS.map((m) => {
      const b = el('button', { type: 'button', textContent: m, title: `${m} minute focus`, disabled: !idle });
      b.setAttribute('aria-pressed', String((d.mins ?? 25) === m));
      b.addEventListener('click', () => { d.mins = m; save(); rerender(w.id); });
      return b;
    }));
    const ring = el('div', { className: 'f-ring' });
    ring.innerHTML = '<svg viewBox="0 0 100 100" aria-hidden="true"><circle class="f-track" cx="50" cy="50" r="45" pathLength="100"/><circle class="f-arc" cx="50" cy="50" r="45" pathLength="100"/></svg>';
    const time = el('span', { className: 'f-time' });
    time.setAttribute('role', 'timer');
    ring.append(el('div', { className: 'f-face' }, time,
      el('span', { className: 'f-phase', textContent: d.phase === 'break' ? 'Break' : `Round ${(d.count ?? 0) + 1}` })));
    const go = el('button', { type: 'button', className: 'f-go', textContent: running ? 'Pause' : idle ? (d.phase === 'break' ? 'Start break' : 'Start') : 'Resume' });
    go.addEventListener('click', () => {
      ensureAudio();
      const now = Date.now();
      if (running) Object.assign(d, { left: d.endsAt - now, endsAt: null });
      else Object.assign(d, { endsAt: now + focusLeft(d, now), left: null });
      save(); rerender(w.id);
    });
    const reset = el('button', { type: 'button', className: 'f-reset', textContent: '↺', title: 'Reset to a new focus round' });
    reset.setAttribute('aria-label', 'Reset timer');
    reset.addEventListener('click', () => { Object.assign(d, { phase: 'focus', endsAt: null, left: null }); save(); rerender(w.id); });
    wrap.classList.toggle('is-break', d.phase === 'break');
    wrap.classList.toggle('is-running', running);
    wrap.append(el('header', {}, el('h3', { textContent: 'Focus' }), chips), ring, el('div', { className: 'f-controls' }, go, reset));
  }

  function paintFocus(node, w, now) {
    if (!w) return;
    const next = focusAdvance(w.data, now, dayKey(new Date(now)));
    if (next.phase !== w.data.phase || next.count !== w.data.count) {
      const finished = next.phase !== w.data.phase;
      w.data = next;
      save();
      rerender(w.id);
      if (finished) chime();
      return;
    }
    const left = focusLeft(w.data, now);
    node.querySelector('.f-time').textContent = focusClock(left);
    node.querySelector('.f-arc').style.strokeDashoffset = String(100 * (1 - left / focusTotal(w.data)));
  }

  let audio = null;
  const ensureAudio = () => { audio ??= new AudioContext(); audio.resume?.(); };
  function chime() {
    try {
      ensureAudio();
      [660, 880].forEach((hz, i) => {
        const osc = audio.createOscillator();
        const gain = audio.createGain();
        const t = audio.currentTime + i * 0.22;
        osc.frequency.value = hz;
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.exponentialRampToValueAtTime(0.25, t + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.6);
        osc.connect(gain).connect(audio.destination);
        osc.start(t);
        osc.stop(t + 0.65);
      });
    } catch {}
  }

  function bookmarks(w, wrap) {
    const d = w.data;
    d.items ??= [];
    const title = el('input', { className: 'b-title', value: d.title ?? 'Bookmarks', maxLength: 40, spellcheck: false });
    title.setAttribute('aria-label', 'List title');
    title.addEventListener('input', () => { d.title = title.value; saveSoon(); });
    title.addEventListener('keydown', (e) => { if (e.key === 'Enter') title.blur(); });
    title.addEventListener('blur', () => { if (!title.value.trim()) { title.value = d.title = 'Bookmarks'; save(); } });

    const name = el('input', { className: 'w-input', placeholder: 'Title', maxLength: 60 });
    name.setAttribute('aria-label', 'Bookmark title');
    const link = el('input', { className: 'w-input', placeholder: 'Paste a link' });
    link.setAttribute('aria-label', 'Bookmark link');
    const note = el('p', { className: 'b-note' });
    const submit = (e) => {
      if (e.key !== 'Enter') return;
      if (!link.value.trim()) return link.focus();
      const item = bookmarkFrom(link.value, name.value);
      if (!item) { note.textContent = 'That doesn’t look like a web link.'; return; }
      d.items.push({ id: uid(), ...item });
      save(); rerender(w.id);
      layer.querySelector(`[data-id="${w.id}"] .w-input`)?.focus();
    };
    name.addEventListener('keydown', submit);
    link.addEventListener('keydown', submit);

    const rows = d.items.map((item) => {
      const icon = el('span', { className: 'b-icon' });
      icon.dataset.letter = (item.name[0] ?? '?').toUpperCase();
      const src = favicon?.(item.url);
      if (src) {
        const img = el('img', { alt: '', src, loading: 'lazy' });
        img.addEventListener('error', () => img.remove());
        icon.append(img);
      }
      const host = hostOf(item.url);
      const a = el('a', { className: 'b-link', href: item.url, title: item.url }, icon,
        el('span', { className: 'b-name', textContent: item.name }), el('span', { className: 'b-host', textContent: host }));
      const del = el('button', { type: 'button', className: 'w-del', textContent: '×' });
      del.setAttribute('aria-label', `Remove ${item.name}`);
      del.addEventListener('click', () => { d.items = d.items.filter((i) => i !== item); save(); rerender(w.id); });
      return el('li', {}, a, del);
    });

    wrap.append(
      el('header', {}, title, el('span', { className: 'w-meta', textContent: d.items.length || '' })),
      rows.length ? el('ul', { className: 'b-list' }, ...rows) : el('p', { className: 'w-empty', textContent: 'Add a title and a link, then press Enter.' }),
      el('div', { className: 'w-row b-add' }, name, link),
      note,
    );
  }

  function startResize(e, node, w) {
    e.preventDefault();
    const [startW, startH] = widgetDims(w);
    const area = layer.getBoundingClientRect();
    const before = w.size;
    node.setPointerCapture(e.pointerId);
    node.classList.add('is-resizing');
    const move = (ev) => {
      Object.assign(w, resizeWidget(w, startW + (ev.clientX - e.clientX) / scale, startH + (ev.clientY - e.clientY) / scale, area.width / scale, area.height / scale));
      node.className = node.className.replace(/size-\w/, 'size-' + w.size);
      place(node, w);
    };
    const up = () => {
      node.classList.remove('is-resizing');
      node.dispatchEvent(new Event('glass:refresh', { bubbles: true }));
      node.removeEventListener('pointermove', move);
      arranged();
      save();
      if (w.size !== before) rerender(w.id);
    };
    node.addEventListener('pointermove', move);
    node.addEventListener('pointerup', up, { once: true });
    node.addEventListener('pointercancel', up, { once: true });
  }

  layer.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    const node = e.target.closest('.widget');
    if (!node) return;
    const w = find(node.dataset.id);
    if (e.target.closest('.w-resize')) return startResize(e, node, w);
    if (!editing || e.target.closest('button, input, select, textarea')) return;
    const [width, height] = widgetDims(w);
    const rect = node.getBoundingClientRect();
    const dx = e.clientX - rect.left;
    const dy = e.clientY - rect.top;
    const area = layer.getBoundingClientRect();
    node.setPointerCapture(e.pointerId);
    node.classList.add('is-dragging');
    const move = (ev) => {
      const spanX = area.width - width * scale;
      const spanY = area.height - height * scale;
      w.x = Math.min(1, Math.max(0, (ev.clientX - dx - area.left) / spanX));
      w.y = Math.min(1, Math.max(0, (ev.clientY - dy - area.top) / spanY));
      place(node, w);
    };
    const up = () => {
      node.classList.remove('is-dragging');
      node.removeEventListener('pointermove', move);
      arranged();
      save();
    };
    node.addEventListener('pointermove', move);
    node.addEventListener('pointerup', up, { once: true });
    node.addEventListener('pointercancel', up, { once: true });
  });

  function add(type) {
    const data = { todo: { items: [] }, notes: { text: '' }, clocks: { zones: [] }, weather: { unit: 'c' }, linear: { issues: [] }, focus: { mins: 25, phase: 'focus' }, bookmarks: { title: 'Bookmarks', items: [] } }[type];
    getSettings().widgets.push({ id: uid(), type, x: 0.5, y: 0.45, size: type === 'weather' || type === 'focus' ? 's' : 'm', show: getMode(), data });
    save(); render();
  }

  return {
    render,
    tick,
    add,
    get editing() { return editing; },
    setEditing(on) { editing = on; render(); },
  };
}
