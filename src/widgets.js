import { parseIssue, sortStates, isClosed, widgetDims, resizeWidget, hourLabel, nextHours, clockEntries, placeOptions, weatherInfo, zoneLabel, zoneOffset, offsetLabel, widgetVisible, FOCUS_MINS, focusTotal, focusLeft, focusAdvance, focusClock, bookmarkFrom, dayKey, hostOf, peelFold, peelEnd, flapTime } from './core.js';
import { linearAvailable, getKeys, connect, disconnect, fetchIssue, setIssueState } from './linear.js';

const NAMES = { todo: 'To-do', notes: 'Notes', clocks: 'World clock', weather: 'Weather', linear: 'Linear', focus: 'Focus timer', bookmarks: 'Bookmarks' };
const THEMES = { linear: 'linear-theme ticket-theme', focus: (w) => `focus-theme ${w.data.style === 'candle' ? 'candle' : 'sand'}-theme`, todo: 'receipt-theme', notes: 'sticky-theme', clocks: 'flap-theme', bookmarks: (w) => (w.data.style === 'shelf' ? 'shelf-theme' : 'cork-theme') };
const RESIZABLE = ['todo', 'notes'];
const NEXT_SIZE = { s: 'm', m: 'l', l: 's' };
const WEATHER_TTL = 30 * 60 * 1000;

const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter((c) => c != null && c !== false));
  return node;
};
const uid = () => Math.random().toString(36).slice(2, 10);

let audio = null;
let noiseBuf = null;
let lastClack = 0;
function sfx(kind) {
  try {
    audio ??= new AudioContext();
    if (audio.state === 'suspended') audio.resume();
    const now = audio.currentTime;
    if (!noiseBuf) {
      noiseBuf = audio.createBuffer(1, audio.sampleRate * 2, audio.sampleRate);
      const ch = noiseBuf.getChannelData(0);
      for (let i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1;
    }
    const shape = (node, at, dur, peak, attack = 0.003) => {
      const g = audio.createGain();
      g.gain.setValueAtTime(0, now + at);
      g.gain.linearRampToValueAtTime(peak, now + at + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, now + at + dur);
      node.connect(g).connect(audio.destination);
    };
    const noise = (at, dur, { type = 'bandpass', freq = 1000, to, q = 1, gain = 0.2, attack } = {}) => {
      const src = audio.createBufferSource();
      const f = audio.createBiquadFilter();
      src.buffer = noiseBuf;
      f.type = type; f.Q.value = q;
      f.frequency.setValueAtTime(freq, now + at);
      if (to) f.frequency.exponentialRampToValueAtTime(to, now + at + dur);
      src.connect(f);
      shape(f, at, dur, gain, attack);
      src.start(now + at, Math.random() * 1.5, dur + 0.05);
    };
    const tone = (at, dur, { freq = 440, to, type = 'sine', gain = 0.1, attack } = {}) => {
      const o = audio.createOscillator();
      o.type = type;
      o.frequency.setValueAtTime(freq, now + at);
      if (to) o.frequency.exponentialRampToValueAtTime(to, now + at + dur);
      shape(o, at, dur, gain, attack);
      o.start(now + at);
      o.stop(now + at + dur + 0.05);
    };
    const sounds = {
      print() {
        tone(0, 0.56, { freq: 210, type: 'square', gain: 0.014, attack: 0.02 });
        tone(0, 0.56, { freq: 630, type: 'sawtooth', gain: 0.006, attack: 0.02 });
        for (let i = 0; i < 14; i++) noise(i * 0.038, 0.026, { freq: 3400, q: 2.5, gain: 0.06 });
      },
      tear() {
        for (let i = 0; i < 22; i++) noise(i * 0.011 + Math.random() * 0.006, 0.016, { type: 'highpass', freq: 1800 + i * 90, gain: 0.05 + Math.random() * 0.08 });
        noise(0, 0.28, { freq: 2400, to: 5200, q: 0.7, gain: 0.05, attack: 0.06 });
      },
      spike() {
        noise(0, 0.07, { type: 'lowpass', freq: 600, gain: 0.32 });
        tone(0.004, 0.38, { freq: 2100, type: 'triangle', gain: 0.045 });
        tone(0.004, 0.22, { freq: 3170, gain: 0.02 });
      },
      peel() {
        let at = 0;
        for (let i = 0; i < 26; i++) {
          at += 0.005 + Math.random() * 0.012 * (1 + i / 10);
          noise(at, 0.007, { type: 'highpass', freq: 3000 + Math.random() * 3000, gain: 0.04 + Math.random() * 0.07 });
        }
        noise(0, at, { freq: 1300, q: 0.6, gain: 0.022, attack: 0.03 });
      },
      flutter() {
        for (let i = 0; i < 4; i++) noise(i * 0.25, 0.32, { freq: 480 + i * 70, to: 950, q: 0.8, gain: 0.03, attack: 0.12 });
      },
      land() {
        noise(0, 0.09, { type: 'lowpass', freq: 700, gain: 0.15, attack: 0.006 });
        noise(0.008, 0.05, { type: 'highpass', freq: 3200, gain: 0.025 });
      },
      stick() {
        noise(0, 0.06, { type: 'lowpass', freq: 420, gain: 0.28 });
        tone(0, 0.09, { freq: 160, to: 90, gain: 0.12 });
        noise(0.004, 0.03, { freq: 2200, q: 1.5, gain: 0.04 });
      },
      rub() {
        noise(0, 0.14, { freq: 800 + Math.random() * 500, q: 1.3, gain: 0.07, attack: 0.04 });
        noise(0.02, 0.1, { type: 'highpass', freq: 4200, gain: 0.012, attack: 0.03 });
      },
      flap() {
        noise(0, 0.01, { freq: 2600, q: 3, gain: 0.08 });
        noise(0.04, 0.012, { freq: 1700, q: 3, gain: 0.055 });
      },
      pin() {
        noise(0, 0.008, { type: 'highpass', freq: 4000, gain: 0.08 });
        noise(0.006, 0.06, { type: 'lowpass', freq: 500, gain: 0.22 });
        tone(0.004, 0.06, { freq: 2600, gain: 0.02 });
      },
      unpin() {
        tone(0, 0.06, { freq: 1800, to: 3000, gain: 0.04 });
        noise(0.05, 0.35, { freq: 600, to: 1200, q: 0.8, gain: 0.03, attack: 0.08 });
      },
      shelve() {
        noise(0, 0.14, { freq: 900, to: 500, q: 0.8, gain: 0.06, attack: 0.03 });
        noise(0.13, 0.08, { type: 'lowpass', freq: 350, gain: 0.3 });
      },
      slide() {
        noise(0, 0.17, { freq: 700, to: 1400, q: 0.9, gain: 0.06, attack: 0.02 });
      },
      topple() {
        noise(0, 0.05, { type: 'lowpass', freq: 300, gain: 0.1 });
        noise(0.3, 0.09, { type: 'lowpass', freq: 300, gain: 0.32 });
        tone(0.3, 0.09, { freq: 110, to: 70, gain: 0.1 });
      },
      flip() {
        tone(0, 0.18, { freq: 2400, type: 'triangle', gain: 0.03 });
        tone(0.01, 0.12, { freq: 3600, gain: 0.015 });
        noise(0.35, 0.7, { type: 'highpass', freq: 4500, gain: 0.025, attack: 0.15 });
      },
      match() {
        noise(0, 0.1, { freq: 2200, to: 4200, q: 1.2, gain: 0.12, attack: 0.01 });
        noise(0.08, 0.45, { type: 'lowpass', freq: 900, to: 500, gain: 0.08, attack: 0.06 });
      },
      blow() {
        noise(0, 0.4, { freq: 700, to: 300, q: 0.7, gain: 0.1, attack: 0.06 });
      },
      stamp() {
        noise(0, 0.09, { type: 'lowpass', freq: 320, gain: 0.34 });
        tone(0, 0.11, { freq: 130, to: 70, gain: 0.12 });
        noise(0.002, 0.012, { type: 'highpass', freq: 3500, gain: 0.05 });
      },
      pick() {
        tone(0, 0.07, { freq: 880, to: 1320, gain: 0.04, attack: 0.005 });
      },
    };
    sounds[kind]?.();
  } catch {}
}

const freshBookmark = new Map();
const focusFx = new Map();
const freshIssue = new Map();
const PIN_COLORS = ['#d9433b', '#3b7bd9', '#e0b52f', '#3bb36a', '#8a5bd9'];
const BOOK_COLORS = ['#b5473a', '#2f3a48', '#3d6a4a', '#7a5a2e', '#4b4f9a', '#8e2f45', '#2e6a75', '#9a6b2f'];
const hashOf = (text) => [...text].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7) >>> 0;

const FLAP_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
const flapTile = (cls = '') => {
  const half = (c) => el('span', { className: `sf-half ${c}` });
  const t = el('span', { className: `sf-tile ${cls}` }, half('sf-top'), half('sf-bot'), half('sf-ft'), half('sf-fb'));
  t.dataset.v = ' ';
  return t;
};
function flipTo(t, target, spin = 0) {
  t.dataset.target = target;
  if (t.dataset.busy) return;
  const [top, bot, ft, fb] = t.children;
  const step = (left) => {
    const goal = t.dataset.target;
    if (left <= 0 && t.dataset.v === goal) { delete t.dataset.busy; return; }
    t.dataset.busy = '1';
    const pool = /^[ \d]$/.test(goal) ? '0123456789' : FLAP_CHARS;
    const next = left > 0 ? pool[Math.floor(Math.random() * pool.length)] : goal;
    const old = t.dataset.v;
    const ms = left > 0 ? 55 : 120;
    top.textContent = next; bot.textContent = old; ft.textContent = old; fb.textContent = next;
    ft.animate([{ transform: 'rotateX(0deg)', filter: 'brightness(1)' }, { transform: 'rotateX(-90deg)', filter: 'brightness(0.5)' }], { duration: ms, easing: 'ease-in', fill: 'forwards' });
    fb.animate([{ transform: 'rotateX(90deg)', filter: 'brightness(1.6)' }, { transform: 'rotateX(0deg)', filter: 'brightness(1)' }], { duration: ms * 1.4, delay: ms, easing: 'cubic-bezier(.3,1.5,.55,1)', fill: 'both' })
      .onfinish = () => {
        bot.textContent = next; t.dataset.v = next;
        const at = performance.now();
        if (at - lastClack > 35 && document.hasFocus()) { lastClack = at; sfx('flap'); }
        step(left - 1);
      };
  };
  step(spin);
}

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
      const theme = typeof THEMES[w.type] === 'function' ? THEMES[w.type](w) : THEMES[w.type];
      const node = el('article', { className: `widget ${theme ?? 'glass'} size-${w.size}` });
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
    w.data.spiked ??= 0;
    const items = w.data.items;
    const open = items.filter((i) => !i.done);
    const done = items.filter((i) => i.done);
    const time = (at) => at ? new Date(at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }).replace(/\s/g, '').toUpperCase() : '';

    const input = el('input', { className: 'rc-input', placeholder: 'Type a task, press Enter', maxLength: 120 });
    input.setAttribute('aria-label', 'New task');
    input.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || !input.value.trim()) return;
      const item = { id: uid(), text: input.value.trim(), done: false, at: Date.now() };
      items.push(item);
      save(); rerender(w.id);
      const node = layer.querySelector(`[data-id="${w.id}"]`);
      node?.querySelector(`[data-item="${item.id}"]`)?.classList.add('is-fresh');
      node?.querySelector('.rc-printer')?.classList.add('is-printing');
      node?.querySelector('.rc-input')?.focus();
      sfx('print');
    });
    const printer = el('div', { className: 'rc-printer' },
      el('span', { className: 'rc-badge', textContent: 'ANCHOR · P1' }),
      el('span', { className: 'rc-led' }),
      input,
      el('span', { className: 'rc-slot' }));

    const lines = [...items].reverse().map((item) => {
      const check = el('button', { type: 'button', className: 'rc-check', textContent: item.done ? '[x]' : '[ ]' });
      check.setAttribute('role', 'checkbox');
      check.setAttribute('aria-checked', String(item.done));
      check.setAttribute('aria-label', item.text);
      check.addEventListener('click', () => { item.done = !item.done; save(); rerender(w.id); });
      const del = el('button', { type: 'button', className: 'rc-del', textContent: '×' });
      del.setAttribute('aria-label', `Delete ${item.text}`);
      del.addEventListener('click', () => { w.data.items = items.filter((i) => i !== item); save(); rerender(w.id); });
      const li = el('li', { className: item.done ? 'done' : '' }, check, el('span', { className: 'rc-text', textContent: item.text }), el('span', { className: 'rc-time', textContent: time(item.at) }), del);
      li.dataset.item = item.id;
      return li;
    });
    const row = (k, v) => el('p', { className: 'rc-row' }, el('span', { textContent: k }), el('span', { textContent: String(v) }));
    const perf = done.length && el('p', { className: 'rc-perf', tabIndex: 0, textContent: `pull down to tear · ${done.length} done` });
    if (perf) {
      perf.setAttribute('role', 'button');
      perf.setAttribute('aria-label', `Tear off ${done.length} done and spike them`);
    }
    const paper = el('div', { className: 'rc-paper' },
      lines.length ? el('ul', { className: 'rc-lines' }, ...lines) : el('p', { className: 'rc-empty', textContent: 'Nothing printed yet.' }),
      el('hr'),
      row('OPEN', open.length), row('DONE', done.length),
      el('hr'),
      el('p', { className: 'rc-title', textContent: 'TO-DO' }),
      el('p', { className: 'rc-date', textContent: new Date().toLocaleDateString([], { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' }).toUpperCase() }),
      el('p', { className: 'rc-bars' }),
      perf || '');
    const feed = el('div', { className: 'rc-feed' }, paper);

    const pile = el('div', { className: 'rc-pile' }, ...Array.from({ length: Math.min(w.data.spiked, 6) }, (_, i) =>
      el('span', { style: `--r:${((i * 47) % 30) - 15}deg; --b:${i * 3}px` })));
    const spike = el('div', { className: 'rc-spike', title: `${w.data.spiked} receipts spiked` },
      el('span', { className: 'rc-pin' }), pile, el('span', { className: 'rc-base' }),
      el('span', { className: 'rc-count', textContent: w.data.spiked ? String(w.data.spiked) : '' }));

    const pinPoint = () => {
      const r = layer.querySelector(`[data-id="${w.id}"] .rc-pin`)?.getBoundingClientRect();
      return r?.width ? { x: r.left + r.width / 2, top: r.top, bottom: r.bottom } : null;
    };

    const rip = (grabX, grabY) => {
      const from = paper.getBoundingClientRect();
      const slip = paper.cloneNode(true);
      slip.querySelectorAll('li:not(.done), .rc-perf, .rc-empty').forEach((n) => n.remove());
      slip.classList.add('rc-slip');
      slip.style.transform = paper.style.transform;
      Object.assign(slip.style, { left: from.left + 'px', top: from.top + 'px', width: from.width + 'px' });
      document.body.append(slip);
      sfx('tear');
      w.data.items = open;
      save(); rerender(w.id);

      const ox = grabX - from.left, oy = grabY - from.top;
      slip.style.transformOrigin = `${ox}px ${oy}px`;
      let x = from.left, y = from.top, angle = 0, spin = 0, vx = 0, lastX = grabX, frame = 0;
      const step = () => {
        spin += (Math.max(-28, Math.min(28, -vx * 1.6)) - angle) * 0.12;
        spin *= 0.82;
        angle += spin;
        vx *= 0.85;
        slip.style.transform = `rotate(${angle}deg)`;
        frame = requestAnimationFrame(step);
      };
      frame = requestAnimationFrame(step);
      return {
        move(px, py) {
          vx = px - lastX; lastX = px;
          x = px - ox; y = py - oy;
          slip.style.left = x + 'px'; slip.style.top = y + 'px';
        },
        drop() {
          cancelAnimationFrame(frame);
          const pin = pinPoint();
          const box = slip.getBoundingClientRect();
          const scale = 34 / box.width;
          const landed = () => {
            slip.remove();
            w.data.spiked += 1;
            save(); rerender(w.id);
            layer.querySelector(`[data-id="${w.id}"] .rc-spike`)?.classList.add('is-hit');
          };
          if (!pin) {
            slip.animate([{ transform: `rotate(${angle}deg)` }, { transform: `translateY(160px) rotate(${angle + 30}deg)`, opacity: 0 }], { duration: 500, easing: 'ease-in' }).onfinish = landed;
            return;
          }
          slip.style.transformOrigin = '50% 50%';
          const cx = x + slip.offsetWidth / 2, cy = y + slip.offsetHeight / 2;
          const dx = pin.x - cx;
          const stack = Math.min(w.data.spiked, 6) * 3;
          const above = pin.top - cy - 6;
          const rest = pin.bottom - 12 - stack - cy;
          const move = slip.animate([
            { transform: `rotate(${angle}deg)` },
            { transform: `translate(${dx}px, ${above}px) rotate(${((w.data.spiked * 47) % 30) - 15}deg) scale(${scale})`, offset: 0.55, easing: 'ease-in' },
            { transform: `translate(${dx}px, ${rest}px) rotate(${((w.data.spiked * 47) % 30) - 15}deg) scale(${scale})` },
          ], { duration: 650, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'forwards' });
          setTimeout(() => sfx('spike'), 520);
          move.onfinish = landed;
        },
      };
    };

    if (perf) perf.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
      const r = paper.getBoundingClientRect();
      rip(r.left + r.width / 2, r.top + 10).drop();
    });

    paper.addEventListener('pointerdown', (e) => {
      if (editing || e.button !== 0 || e.target.closest('button')) return;
      e.preventDefault();
      getSelection()?.removeAllRanges();
      const x0 = e.clientX, y0 = e.clientY;
      let slip = null;
      paper.classList.add('is-pulling');
      const move = (ev) => {
        if (slip) return slip.move(ev.clientX, ev.clientY);
        const dy = Math.max(0, ev.clientY - y0);
        paper.style.transform = `translateY(${Math.min(dy, 70) * 0.5}px) rotate(${(ev.clientX - x0) * 0.04}deg)`;
        if (dy > 70 && done.length) {
          slip = rip(ev.clientX, ev.clientY);
          slip.move(ev.clientX, ev.clientY);
        }
      };
      const up = (ev) => {
        removeEventListener('pointermove', move);
        removeEventListener('pointercancel', up);
        removeEventListener('pointerup', up);
        if (slip) return slip.drop();
        paper.classList.remove('is-pulling');
        paper.style.transform = '';
        if (ev.clientY - y0 > 40) paper.animate([{ translate: '-3px 0' }, { translate: '3px 0' }, { translate: '0 0' }], { duration: 180, iterations: 2 });
      };
      addEventListener('pointermove', move);
      addEventListener('pointerup', up);
      addEventListener('pointercancel', up);
    });

    wrap.classList.add('rc');
    wrap.append(el('div', { className: 'rc-main' }, printer, feed), spike);
  }

  const NOTE_COLORS = ['yellow', 'pink', 'mint', 'blue', 'lavender', 'peach'];

  function notes(w, wrap) {
    w.data.peeled ??= [];
    w.data.sheets ??= [];
    w.data.color = NOTE_COLORS.includes(w.data.color) ? w.data.color : 'yellow';
    const stack = w.data.peeled;
    const area = el('textarea', { className: 'sn-text', placeholder: 'Write anything…', value: w.data.text ?? '', spellcheck: true });
    area.setAttribute('aria-label', 'Note');
    area.addEventListener('input', () => { w.data.text = area.value; saveSoon(); });

    const shade = el('span', { className: 'sn-shade' });
    const sheet = el('div', { className: 'sn-sheet' }, area, shade);
    const ghost = el('div', { className: 'sn-ghost' });
    const flap = el('div', { className: 'sn-flap' }, ghost);
    const fly = el('div', { className: 'sn-fly' }, flap);
    const corner = el('span', { className: 'sn-corner', tabIndex: 0, role: 'button', title: 'Peel off this note' });
    corner.setAttribute('aria-label', 'Peel off this note');
    const pile = el('button', { type: 'button', className: `sn-pile${stack.length ? '' : ' is-empty'}`, title: `${stack.length} peeled · click to stick the last one back` },
      ...stack.slice(-4).map((_, i, shown) => el('i', { style: `--r:${((stack.length - shown.length + i) * 53) % 24 - 12}deg` })),
      el('b', { textContent: String(stack.length) }));
    pile.setAttribute('aria-label', `${stack.length} peeled notes, stick the last one back`);
    const swatches = NOTE_COLORS.map((c) => {
      const b = el('button', { type: 'button', className: 'sn-swatch', title: c[0].toUpperCase() + c.slice(1) });
      b.dataset.color = c;
      b.setAttribute('aria-label', `${c} paper`);
      b.setAttribute('aria-pressed', String(c === w.data.color));
      b.addEventListener('click', () => {
        if (busy) return;
        w.data.color = c;
        wrap.dataset.color = c;
        sfx('pick');
        swatches.forEach((s) => s.setAttribute('aria-pressed', String(s === b)));
        save();
      });
      return b;
    });
    const eraser = el('button', { type: 'button', className: 'sn-erase', title: 'Erase this page' });
    eraser.setAttribute('aria-label', 'Erase this page');
    eraser.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><g transform="rotate(-35 12 12)"><rect x="3" y="8" width="18" height="8" rx="2" fill="#f28aa0"/><rect x="14" y="8" width="7" height="8" rx="2" fill="#3d6fd6"/><rect x="14" y="8" width="2" height="8" fill="#3d6fd6"/></g></svg>';
    const head = el('header', { className: 'sn-head' }, el('h3', { textContent: 'Notes' }), el('div', { className: 'sn-swatches' }, ...swatches), eraser, pile);
    const below = el('div', { className: 'sn-under' }, el('div', { className: 'sn-next', textContent: w.data.sheets.at(-1) ?? '' }));
    const pad = el('div', { className: 'sn-pad' }, below, sheet, head, fly, corner);

    const widget = () => wrap.closest('.widget');
    const size = () => [pad.offsetWidth, pad.offsetHeight];
    const poly = (pts) => pts.length ? `polygon(${pts.map(([x, y]) => `${x}px ${y}px`).join(',')})` : 'polygon(0 0, 0 0, 0 0)';
    const inward = ([x, y]) => [Math.abs(x), -Math.abs(y)];
    const REST = [22, -22], HINT = [30, -30], LIFT = [40, -40];
    let d = [0, 0], fold = null, anim = 0, busy = false, held = false;

    const draw = (next) => {
      d = next;
      const [pw, ph] = size();
      fold = peelFold(pw, ph, d[0], d[1]);
      pad.classList.toggle('is-folded', !!fold);
      if (!fold) { sheet.style.clipPath = ''; return; }
      const { keep, flap: back, matrix, angle, at } = fold;
      sheet.style.clipPath = poly(keep);
      flap.style.clipPath = poly(back);
      flap.style.transform = `matrix(${matrix.join(',')})`;
      flap.style.background = `linear-gradient(${angle}deg, var(--sn-crease) ${at}px, var(--sn-p2) ${at + 3}px, var(--sn-back) ${at + 14}px, var(--sn-p3) ${at + 80}px, var(--sn-p2) ${at + 260}px)`;
      shade.style.background = `linear-gradient(${angle}deg, transparent ${at - 38}px, rgb(40 30 10 / 0.24) ${at}px)`;
    };
    const tween = (to, ms, ease) => new Promise((done) => {
      const from = d, t0 = performance.now(), id = ++anim;
      const step = (now) => {
        if (id !== anim) return;
        const t = Math.min(1, (now - t0) / ms), e = ease(t);
        draw([from[0] + (to[0] - from[0]) * e, from[1] + (to[1] - from[1]) * e]);
        if (t < 1) requestAnimationFrame(step); else done();
      };
      requestAnimationFrame(step);
    });
    const easeOut = (t) => 1 - (1 - t) ** 3;
    const easeIn = (t) => t * t;
    const prime = () => {
      ghost.textContent = area.value;
      ghost.style.translate = `0 ${-area.scrollTop}px`;
      widget()?.classList.add('is-peeling');
    };
    const settle = (to = REST) => tween(to, 260, easeOut).then(() => { if (!held && !busy) widget()?.classList.remove('is-peeling'); });

    const peel = async () => {
      busy = true;
      sfx('peel');
      const [pw, ph] = size();
      await tween(peelEnd(pw, ph, d[0], d[1]), 320, easeIn);
      const [a, b, c, e, f, g] = fold.matrix;
      const cx = a * pw / 2 + c * ph / 2 + f, cy = b * pw / 2 + e * ph / 2 + g;
      const box = pad.getBoundingClientRect(), pin = pile.getBoundingClientRect();
      const k = box.width / pw;
      const tx = (pin.left + pin.width / 2 - box.left) / k - cx;
      const ty = (pin.top + pin.height / 2 - box.top) / k - cy;
      const sx = 28 / pw, sy = 28 / ph;
      const at = (x, y, r, p) => ({ transform: `translate(${x}px, ${y}px) rotate(${r}deg) scale(${1 + (sx - 1) * p}, ${1 + (sy - 1) * p})`, easing: 'ease-in-out' });
      fly.style.transformOrigin = `${cx}px ${cy}px`;
      sfx('flutter');
      await fly.animate([
        at(0, 0, 0, 0),
        at(tx * 0.15 - 30, ty * 0.25 + 26, -18, 0.2),
        at(tx * 0.45 + 26, ty * 0.5 + 20, 14, 0.5),
        at(tx * 0.75 - 14, ty * 0.8 + 8, -8, 0.8),
        at(tx, ty, ((stack.length * 53) % 24) - 12, 1),
      ], { duration: 1100, fill: 'forwards' }).finished;
      sfx('land');
      if ((w.data.text ?? '').trim()) stack.push(w.data.text);
      if (stack.length > 50) stack.shift();
      w.data.text = w.data.sheets.pop() ?? '';
      widget()?.classList.remove('is-peeling');
      save(); rerender(w.id);
      layer.querySelector(`[data-id="${w.id}"] .sn-pile`)?.classList.add('is-bump');
    };

    pad.addEventListener('pointerenter', () => { if (!busy && !held && !editing) { prime(); tween(HINT, 220, easeOut); } });
    pad.addEventListener('pointerleave', () => { if (!busy && !held) settle(); });
    corner.addEventListener('pointerenter', () => { if (!busy && !editing) { prime(); tween(LIFT, 200, easeOut); } });
    corner.addEventListener('pointerleave', () => { if (!busy && !held) settle(pad.matches(':hover') ? HINT : REST); });
    corner.addEventListener('keydown', (e) => {
      if ((e.key !== 'Enter' && e.key !== ' ') || busy) return;
      e.preventDefault();
      prime();
      tween(LIFT, 160, easeOut).then(peel);
    });
    corner.addEventListener('pointerdown', (e) => {
      if (editing || busy || e.button !== 0) return;
      e.preventDefault();
      held = true;
      prime();
      anim++;
      const k = pad.getBoundingClientRect().width / pad.offsetWidth;
      const x0 = e.clientX, y0 = e.clientY, base = d;
      const move = (ev) => draw(inward([base[0] + (ev.clientX - x0) / k, base[1] + (ev.clientY - y0) / k]));
      const up = () => {
        removeEventListener('pointermove', move);
        removeEventListener('pointerup', up);
        removeEventListener('pointercancel', up);
        held = false;
        const [pw, ph] = size();
        if (Math.hypot(...d) > 0.4 * Math.min(pw, ph)) peel(); else settle(HINT);
      };
      addEventListener('pointermove', move);
      addEventListener('pointerup', up);
      addEventListener('pointercancel', up);
    });

    eraser.addEventListener('click', () => {
      if (busy || editing || !area.value.trim()) return;
      busy = true;
      area.readOnly = true;
      const box = sheet.getBoundingClientRect();
      const k = box.width / sheet.offsetWidth;
      const local = (r) => ({ top: (r.top - box.top) / k - area.scrollTop, bottom: (r.bottom - box.top) / k - area.scrollTop, left: (r.left - box.left) / k, right: (r.right - box.left) / k });

      const probe = el('div', { className: 'sn-measure', textContent: area.value });
      sheet.append(probe);
      const range = document.createRange();
      range.selectNodeContents(probe);
      const rows = new Map();
      for (const rect of range.getClientRects()) {
        if (rect.width < 1) continue;
        const r = local(rect), key = Math.round(r.top / 6);
        const row = rows.get(key);
        rows.set(key, row ? { ...row, left: Math.min(row.left, r.left), right: Math.max(row.right, r.right) } : r);
      }
      probe.remove();
      const floor = area.offsetTop + area.offsetHeight;
      const lines = [...rows.values()].filter((r) => r.bottom > area.offsetTop && r.top < floor).sort((a, b) => a.top - b.top);

      const W = sheet.offsetWidth, H = sheet.offsetHeight, dpr = devicePixelRatio || 1;
      const canvas = el('canvas', { className: 'sn-rubout', width: W * dpr, height: H * dpr });
      const ctx = canvas.getContext('2d');
      ctx.scale(dpr, dpr);
      const css = getComputedStyle(wrap), tone = (n) => css.getPropertyValue(n).trim();
      const paper = ctx.createLinearGradient(0, 0, 0, H);
      [[0, '--sn-p1'], [0.13, '--sn-p2'], [0.15, '--sn-p2'], [0.7, '--sn-p3'], [1, '--sn-p2']].forEach(([at, v]) => paper.addColorStop(at, tone(v)));
      Object.assign(ctx, { strokeStyle: paper, lineCap: 'round', lineJoin: 'round', globalAlpha: 0.42, filter: 'blur(1.2px)' });
      const rub = el('span', { className: 'sn-rubber' });
      sheet.append(canvas, rub);

      const icon = eraser.getBoundingClientRect();
      const start = { x: (icon.left + icon.width / 2 - box.left) / k, y: (icon.top + icon.height / 2 - box.top) / k };
      const plan = lines.map((r, i) => {
        const dir = i % 2 ? -1 : 1;
        const from = dir > 0 ? r.left - 4 : r.right + 4, to = dir > 0 ? r.right + 4 : r.left - 4;
        return { from, to, dir, y: (r.top + r.bottom) / 2, dur: 260 + Math.abs(to - from) * 2.4 };
      });
      const APPROACH = 240;
      let t0 = 0, last = null, lastSound = 0, lastCrumb = 0;
      const ease = (u) => 0.5 - Math.cos(Math.PI * Math.min(1, Math.max(0, u))) / 2;
      const place = (x, y, rot) => { rub.style.transform = `translate(${x - 29}px, ${y - 11}px) rotate(${rot}deg)`; };
      const crumb = (x, y, dir) => {
        const c = el('i', { className: 'sn-crumb' });
        c.style.translate = `${x - dir * 24}px ${y + 6}px`;
        sheet.append(c);
        c.animate([{ transform: 'none', opacity: 1 }, { transform: `translate(${-dir * (6 + Math.random() * 18)}px, ${30 + Math.random() * 34}px) rotate(${Math.random() * 220}deg)`, opacity: 0 }], { duration: 560 + Math.random() * 300, easing: 'cubic-bezier(.4,0,.9,.6)' }).onfinish = () => c.remove();
      };
      const finish = (x, y) => {
        rub.animate([{ transform: rub.style.transform, opacity: 1 }, { transform: `translate(${x + 4}px, ${y - 50}px) rotate(-28deg)`, opacity: 0 }], { duration: 280, easing: 'ease-in', fill: 'forwards' });
        area.value = '';
        canvas.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 260, delay: 120, fill: 'forwards' }).onfinish = () => {
          w.data.text = '';
          busy = false;
          save(); rerender(w.id);
        };
      };
      const frame = (now) => {
        t0 ||= now;
        let t = now - t0;
        if (t < APPROACH || !plan.length) {
          const first = plan[0] ?? { from: start.x, y: start.y };
          const u = ease(t / APPROACH);
          place(start.x + (first.from - start.x) * u, start.y + (first.y - start.y) * u, -30 + 18 * u);
          if (!plan.length && t >= APPROACH) return finish(start.x, start.y);
          return requestAnimationFrame(frame);
        }
        t -= APPROACH;
        let i = 0;
        while (i < plan.length && t > plan[i].dur) { t -= plan[i].dur; i++; }
        if (i >= plan.length) return finish(last.x, last.y);
        const seg = plan[i], next = plan[i + 1], u = t / seg.dur;
        const wob = Math.sin((now - t0) / 1000 * 2 * Math.PI * 7.2);
        let x = seg.from + (seg.to - seg.from) * ease(u) + wob * 9;
        let y = seg.y + Math.cos((now - t0) / 1000 * 2 * Math.PI * 7.2 + 0.6) * 3.2;
        if (next && u > 0.84) { const g = ease((u - 0.84) / 0.16); x += (next.from - seg.to) * g; y += (next.y - seg.y) * g; }
        const rot = -11 + wob * 7 + seg.dir * 3;
        place(x, y, rot);
        if (last) {
          ctx.lineWidth = 17 + Math.abs(wob) * 5;
          ctx.beginPath(); ctx.moveTo(last.x, last.y + 3); ctx.lineTo(x, y + 3); ctx.stroke();
        }
        last = { x, y };
        if (now - lastSound > 120) { lastSound = now; sfx('rub'); }
        if (now - lastCrumb > 90) { lastCrumb = now; crumb(x, y, seg.dir); }
        requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    });

    pile.addEventListener('click', () => {
      if (editing || busy || !stack.length) return;
      const from = pile.getBoundingClientRect();
      if ((w.data.text ?? '').trim()) w.data.sheets.push(w.data.text);
      w.data.text = stack.pop();
      save(); rerender(w.id);
      const node = layer.querySelector(`[data-id="${w.id}"] .sn-sheet`);
      if (!node) return;
      const to = node.getBoundingClientRect();
      const k = to.width / node.offsetWidth;
      const dx = (from.left + from.width / 2 - to.left - to.width / 2) / k;
      const dy = (from.top + from.height / 2 - to.top - to.height / 2) / k;
      node.animate([
        { transform: `translate(${dx}px, ${dy}px) scale(${28 / node.offsetWidth}, ${28 / node.offsetHeight}) rotate(12deg)` },
        { transform: 'translate(0, -6px) scale(1.02) rotate(-1deg)', offset: 0.7 },
        { transform: 'none' },
      ], { duration: 420, easing: 'cubic-bezier(.25,.8,.3,1)' });
      setTimeout(() => sfx('stick'), 380);
    });

    wrap.classList.add('sn');
    wrap.dataset.color = w.data.color;
    wrap.append(pad);
    requestAnimationFrame(() => { if (!d[0] && pad.isConnected) draw(REST); });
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
    const hour12 = getSettings().hour12;
    const rows = entries.map((entry) => {
      const del = el('button', { type: 'button', className: 'w-del', textContent: '×' });
      del.setAttribute('aria-label', `Remove ${entry.name}`);
      del.addEventListener('click', () => { w.data.zones = entries.filter((e) => e !== entry); save(); rerender(w.id); });
      const word = el('span', { className: 'sf-word', title: entry.name });
      word.setAttribute('aria-label', entry.name);
      const digit = () => flapTile('sf-digit');
      const clock = el('span', { className: 'sf-clock' }, digit(), digit(), el('span', { className: 'sf-colon', textContent: ':' }), digit(), digit(), hour12 ? flapTile('sf-ap') : null);
      const li = el('li', {}, word, el('span', { className: 'sf-diff' }), clock, del);
      li.dataset.zone = entry.zone;
      return li;
    });
    wrap.classList.add('sf');
    wrap.append(rows.length ? el('ul', { className: 'sf-rows' }, ...rows) : el('p', { className: 'w-empty', textContent: 'Click + to add a city.' }));
    requestAnimationFrame(() => rows.forEach((li, r) => {
      const word = li.querySelector('.sf-word');
      const name = word.title.toUpperCase();
      const fit = Math.max(3, Math.floor((word.clientWidth + 2) / 15));
      const tiles = [...name.slice(0, fit)].map(() => flapTile());
      word.append(...tiles);
      tiles.forEach((t, i) => setTimeout(() => flipTo(t, name[i], 3 + Math.floor(Math.random() * 5)), r * 120 + i * 45));
    }));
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
      slot.style.setProperty('--tilt', `${(hashOf(issue.id) % 13) - 6}deg`);
      const title = el('span', { className: 'lin-title', textContent: issue.title });
      const link = el(ws ? 'a' : 'span', { className: 'lin-link', ...(ws ? { href: `https://linear.app/${ws}/issue/${issue.id}`, title: `${issue.id} in ${ws}` } : {}) },
        el('span', { className: 'lin-id', textContent: issue.id }), title);
      const del = el('button', { type: 'button', className: 'w-del', textContent: '×' });
      del.setAttribute('aria-label', `Remove ${issue.id}`);
      del.addEventListener('click', () => {
        sfx('slide');
        li.animate([{ transform: 'none' }, { transform: 'translateX(60px) rotate(4deg)', opacity: 0 }], { duration: 280, easing: 'ease-in', fill: 'forwards' })
          .onfinish = () => { d.issues = d.issues.filter((i) => i !== issue); save(); rerender(w.id); };
      });
      const li = el('li', {}, link, slot, del);
      if (freshIssue.get(w.id) === issue.id) { li.classList.add('is-new'); freshIssue.delete(w.id); requestAnimationFrame(() => sfx('slide')); }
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
      li._fill = (key, data, stamped = false) => {
        if (data.title && data.title !== issue.title) { issue.title = data.title; title.textContent = data.title; saveSoon(); }
        const wasDone = li.classList.contains('done');
        li.classList.toggle('done', isClosed(data.state));
        const btn = el('button', { type: 'button', className: 'lin-status', textContent: data.state.name, title: `${data.state.name}. Click to change` });
        btn.style.color = data.state.color;
        btn.setAttribute('aria-label', `Status ${data.state.name}, change`);
        btn.addEventListener('click', () => openStateMenu(btn, key, issue, data, () => li._fill(key, data, true)));
        slot.replaceChildren(btn);
        if (stamped) {
          btn.animate([{ transform: 'scale(2.2)', opacity: 0 }, { transform: 'scale(0.92)', opacity: 1, offset: 0.7 }, { transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.5,0,.6,1)' });
          setTimeout(() => sfx('stamp'), 170);
          if (!wasDone && isClosed(data.state)) { li.classList.add('tearing'); setTimeout(() => sfx('tear'), 380); }
        }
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
      else { d.issues.unshift({ id: parsed.id, ws, title: parsed.title ?? '' }); freshIssue.set(w.id, parsed.id); }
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
    for (const li of layer.querySelectorAll('.sf-rows li')) {
      const zone = li.dataset.zone;
      const { digits, ap } = flapTime(zone, now, getSettings().hour12);
      li.querySelectorAll('.sf-digit').forEach((t, i) => flipTo(t, digits[i], t.dataset.target ? 0 : 4 + i * 2));
      const apTile = li.querySelector('.sf-ap');
      if (apTile && ap) flipTo(apTile, ap, apTile.dataset.target ? 0 : 6);
      const diff = zoneOffset(zone, now) - local;
      const there = now.toLocaleDateString('en-CA', { timeZone: zone });
      const here = now.toLocaleDateString('en-CA');
      li.querySelector('.sf-diff').textContent = offsetLabel(diff) + (there > here ? ', tomorrow' : there < here ? ', yesterday' : '');
    }
  }

  function focus(w, wrap) {
    const d = w.data;
    const style = d.style === 'candle' ? 'candle' : 'sand';
    const running = !!d.endsAt;
    const idle = !running && d.left == null;
    const fx = focusFx.get(w.id);
    focusFx.delete(w.id);
    const chips = el('div', { className: 'f-mins' }, ...FOCUS_MINS.map((m) => {
      const b = el('button', { type: 'button', textContent: m, title: `${m} minute focus`, disabled: !idle });
      b.setAttribute('aria-pressed', String((d.mins ?? 25) === m));
      b.addEventListener('click', () => { d.mins = m; save(); rerender(w.id); });
      return b;
    }));
    const ICONS = {
      sand: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 1.5h10M3 14.5h10M4.5 1.5c0 4 3 4.6 3 6.5s-3 2.5-3 6.5M11.5 1.5c0 4-3 4.6-3 6.5s3 2.5 3 6.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>',
      candle: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.2c1.6 1.8 1.6 3.6 0 4.6-1.6-1-1.6-2.8 0-4.6z" fill="currentColor"/><rect x="5.5" y="7" width="5" height="8" rx="1" fill="currentColor"/></svg>',
    };
    const toggle = el('div', { className: 'b-style f-style' }, ...['sand', 'candle'].map((v) => {
      const b = el('button', { type: 'button', title: v === 'sand' ? 'Hourglass' : 'Candle' });
      b.innerHTML = ICONS[v];
      b.setAttribute('aria-label', v === 'sand' ? 'Show as hourglass' : 'Show as candle');
      b.setAttribute('aria-pressed', String(v === style));
      b.addEventListener('click', () => {
        if (v === style) return;
        d.style = v;
        save();
        sfx('pick');
        wrap.closest('.widget')?.classList.replace(`${style}-theme`, `${v}-theme`);
        rerender(w.id);
      });
      return b;
    }));
    toggle.setAttribute('role', 'group');
    toggle.setAttribute('aria-label', 'Timer style');

    const scene = el('div', { className: `f-scene ${style}` });
    if (style === 'sand') {
      const id = `hg-${w.id}`;
      const glass = 'M8 6H52C52 32 34 42 31.4 48C34 54 52 64 52 90H8C8 64 26 54 28.6 48C26 42 8 32 8 6Z';
      scene.innerHTML = `<svg viewBox="0 0 60 96" aria-hidden="true">
        <defs><clipPath id="${id}"><path d="${glass}"/></clipPath></defs>
        <path d="${glass}" class="hg-glass"/>
        <g clip-path="url(#${id})">
          <rect class="hg-top" x="0" y="10" width="60" height="38"/>
          <rect class="hg-bottom" x="0" y="50" width="60" height="40"/>
          <line class="hg-stream" x1="30" y1="47" x2="30" y2="90"/>
        </g>
        <path d="M14 12C16 28 24 36 27 42" class="hg-shine"/>
        <rect x="3" y="0" width="54" height="7" rx="2.5" class="hg-cap"/>
        <rect x="3" y="89" width="54" height="7" rx="2.5" class="hg-cap"/>
      </svg>`;
    } else {
      scene.append(
        el('span', { className: 'c-glow' }),
        el('span', { className: 'c-stack' }, el('span', { className: 'c-flame' }), el('span', { className: 'c-wick' }),
          el('span', { className: 'c-wax' }, el('i', { className: 'c-drip' }), el('i', { className: 'c-drip two' }))),
        el('span', { className: 'c-dish' }),
        el('span', { className: 'c-smoke' }, el('i'), el('i'), el('i')));
    }
    scene.style.setProperty('--p', String(focusLeft(d, Date.now()) / focusTotal(d)));
    if (fx === 'start' && style === 'sand') {
      scene.animate([{ transform: 'rotate(-180deg)' }, { transform: 'rotate(8deg)', offset: 0.75 }, { transform: 'none' }], { duration: 700, easing: 'cubic-bezier(.5,0,.3,1)' });
      sfx('flip');
    }
    if ((fx === 'start' || fx === 'resume') && style === 'candle') { scene.classList.add('is-lighting'); sfx('match'); }
    if (fx === 'pause' && style === 'candle') { scene.classList.add('is-smoking'); sfx('blow'); }

    const time = el('span', { className: 'f-time' });
    time.setAttribute('role', 'timer');
    const face = el('div', { className: 'f-face' }, time,
      el('span', { className: 'f-phase', textContent: d.phase === 'break' ? 'Break' : `Round ${(d.count ?? 0) + 1}` }));
    const go = el('button', { type: 'button', className: 'f-go', textContent: running ? 'Pause' : idle ? (d.phase === 'break' ? 'Start break' : 'Start') : 'Resume' });
    go.addEventListener('click', () => {
      ensureAudio();
      const now = Date.now();
      focusFx.set(w.id, running ? 'pause' : idle ? 'start' : 'resume');
      if (running) Object.assign(d, { left: d.endsAt - now, endsAt: null });
      else Object.assign(d, { endsAt: now + focusLeft(d, now), left: null });
      save(); rerender(w.id);
    });
    const reset = el('button', { type: 'button', className: 'f-reset', textContent: '↺', title: 'Reset to a new focus round' });
    reset.setAttribute('aria-label', 'Reset timer');
    reset.addEventListener('click', () => { Object.assign(d, { phase: 'focus', endsAt: null, left: null }); save(); rerender(w.id); });
    wrap.classList.toggle('is-break', d.phase === 'break');
    wrap.classList.toggle('is-running', running);
    wrap.append(el('header', {}, toggle, chips), el('div', { className: 'f-body' }, scene, face), el('div', { className: 'f-controls' }, go, reset));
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
    node.querySelector('.f-scene')?.style.setProperty('--p', String(left / focusTotal(w.data)));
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
      const id = uid();
      d.items.push({ id, ...item });
      freshBookmark.set(w.id, id);
      save(); rerender(w.id);
      layer.querySelector(`[data-id="${w.id}"] .w-input`)?.focus();
    };
    name.addEventListener('keydown', submit);
    link.addEventListener('keydown', submit);

    const style = d.style === 'shelf' ? 'shelf' : 'cork';
    const shelf = style === 'shelf';
    const ICONS = {
      cork: '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="5.5" r="3.5" fill="currentColor"/><path d="M8 9v6" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>',
      shelf: '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="2" y="3" width="3" height="11" rx=".6" fill="currentColor"/><rect x="6" y="2" width="3" height="12" rx=".6" fill="currentColor"/><rect x="10.2" y="4" width="3" height="10" rx=".6" fill="currentColor" transform="rotate(-12 11.7 14)"/></svg>',
    };
    const toggle = el('div', { className: 'b-style' }, ...['cork', 'shelf'].map((v) => {
      const b = el('button', { type: 'button', title: v === 'cork' ? 'Pinboard' : 'Bookshelf' });
      b.innerHTML = ICONS[v];
      b.setAttribute('aria-label', v === 'cork' ? 'Show as pinboard' : 'Show as bookshelf');
      b.setAttribute('aria-pressed', String(v === style));
      b.addEventListener('click', () => {
        if (v === style) return;
        d.style = v;
        save();
        sfx('pick');
        wrap.closest('.widget')?.classList.replace(`${style}-theme`, `${v}-theme`);
        rerender(w.id);
      });
      return b;
    }));
    toggle.setAttribute('role', 'group');
    toggle.setAttribute('aria-label', 'Bookmark style');

    const fresh = freshBookmark.get(w.id);
    freshBookmark.delete(w.id);
    const plain = (e) => e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;
    const items = d.items.map((item) => {
      const h = hashOf(item.id + item.name);
      const icon = el('span', { className: 'b-icon' });
      icon.dataset.letter = (item.name[0] ?? '?').toUpperCase();
      const src = favicon?.(item.url);
      if (src) {
        const img = el('img', { alt: '', src, loading: 'lazy' });
        img.addEventListener('error', () => img.remove());
        icon.append(img);
      }
      const a = el('a', { className: shelf ? 'bs-book' : 'pb-card', href: item.url, title: `${item.name} · ${hostOf(item.url)}`, draggable: false },
        icon, el('span', { className: 'b-label', textContent: item.name }));
      const del = el('button', { type: 'button', className: 'w-del b-del', textContent: '×' });
      del.setAttribute('aria-label', `Remove ${item.name}`);
      const li = el('li', { className: 'b-item' }, a, del);
      if (shelf) {
        li.style.setProperty('--h', `${76 + (h % 5) * 6}%`);
        li.style.setProperty('--book', BOOK_COLORS[h % BOOK_COLORS.length]);
      } else {
        li.style.setProperty('--r', `${((h % 9) - 4) * 0.8}deg`);
        li.style.setProperty('--pin', PIN_COLORS[h % PIN_COLORS.length]);
      }
      if (item.id === fresh) {
        li.classList.add('is-new');
        requestAnimationFrame(() => setTimeout(() => sfx(shelf ? 'shelve' : 'pin'), shelf ? 200 : 260));
      }
      const remove = () => { d.items = d.items.filter((x) => x !== item); save(); rerender(w.id); };
      del.addEventListener('click', () => {
        if (li.classList.contains('is-leaving')) return;
        li.classList.add('is-leaving');
        sfx(shelf ? 'topple' : 'unpin');
        const frames = shelf
          ? [{ transform: 'none' }, { transform: 'translateY(-6px) rotate(-8deg)', offset: 0.3 }, { transform: 'translate(-14px, 8px) rotate(-88deg)', opacity: 0 }]
          : [{ transform: 'none' }, { transform: 'translateY(-6px) rotate(-4deg)', offset: 0.2 }, { transform: 'translate(10px, 70px) rotate(28deg)', opacity: 0 }];
        li.animate(frames, { duration: shelf ? 460 : 520, easing: 'cubic-bezier(.5,0,.9,.5)', fill: 'forwards' }).onfinish = remove;
      });
      if (shelf) a.addEventListener('click', (e) => {
        if (!plain(e)) return;
        e.preventDefault();
        sfx('slide');
        const pull = li.animate([{ transform: 'none' }, { transform: 'translateY(-38px)', opacity: 0 }], { duration: 240, easing: 'ease-in', fill: 'forwards' });
        pull.onfinish = () => { location.href = item.url; setTimeout(() => pull.cancel(), 800); };
      });
      return li;
    });
    const list = el('ul', { className: shelf ? 'bs-shelf' : 'pb-board' }, ...items);
    if (shelf) list.addEventListener('wheel', (e) => {
      if (list.scrollWidth <= list.clientWidth || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      e.preventDefault();
      list.scrollLeft += e.deltaY;
    }, { passive: false });

    wrap.classList.add('bk');
    wrap.append(
      el('header', {}, title, toggle, el('span', { className: 'w-meta b-count', textContent: d.items.length || '' })),
      items.length ? list : el('p', { className: 'w-empty', textContent: 'Add a title and a link, then press Enter.' }),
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
