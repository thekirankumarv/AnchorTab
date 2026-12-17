export const DEFAULT_ENGINES = [
  { key: 'g', name: 'Google', url: 'https://www.google.com/search?q=%s' },
  { key: 'yt', name: 'YouTube', url: 'https://www.youtube.com/results?search_query=%s' },
  { key: 'gh', name: 'GitHub', url: 'https://github.com/search?q=%s' },
  { key: 'c', name: 'Claude', url: 'https://claude.ai/new?q=%s' },
  { key: 'gpt', name: 'ChatGPT', url: 'https://chatgpt.com/?q=%s' },
  { key: 'gm', name: 'Gemini', url: 'https://gemini.google.com/app?q=%s', copy: true },
];

export const DEFAULTS = {
  v: 4,
  hour12: true,
  scene: 'ridges',
  plainColor: '#1d3347',
  showSeconds: false,
  mode: 'auto',
  override: null,
  workStart: '09:00',
  workEnd: '18:00',
  workDays: [1, 2, 3, 4, 5],
  animate: true,
  watchShow: 'both',
  engines: DEFAULT_ENGINES,
  widgets: [
    { id: 'todo', type: 'todo', x: 0.02, y: 0.2, size: 'l', show: 'work', data: { items: [] } },
    { id: 'notes', type: 'notes', x: 0.02, y: 0.2, size: 'l', show: 'chill', data: { text: '' } },
    { id: 'clocks', type: 'clocks', x: 0.98, y: 0.2, size: 'm', show: 'both', data: { zones: ['America/New_York', 'Europe/London', 'Asia/Tokyo'] } },
    { id: 'weather', type: 'weather', x: 0.98, y: 0.68, size: 's', show: 'both', data: { city: '', unit: 'c' } },
  ],
  links: {
    work: [
      { name: 'Gmail', url: 'https://mail.google.com' },
      { name: 'Slack', url: 'https://app.slack.com' },
      { name: 'Linear', url: 'https://linear.app' },
      { name: 'GitHub', url: 'https://github.com' },
      { name: 'Vercel', url: 'https://vercel.com/dashboard' },
      { name: 'Claude', url: 'https://claude.ai' },
      { name: 'ChatGPT', url: 'https://chatgpt.com' },
      { name: 'Gemini', url: 'https://gemini.google.com' },
    ],
    chill: [
      { name: 'YouTube', url: 'https://www.youtube.com' },
      { name: 'Spotify', url: 'https://open.spotify.com' },
      { name: 'Discord', url: 'https://discord.com/app' },
      { name: 'Claude', url: 'https://claude.ai' },
    ],
  },
};

export const MODES = ['work', 'chill'];
export const SCENE_NAMES = ['ridges', 'dunes', 'coast', 'video', 'photo', 'plain'];
export const WIDGET_TYPES = ['todo', 'notes', 'clocks', 'weather', 'linear', 'focus', 'bookmarks'];

const clamp01 = (n) => (Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0.5);

export function widgetVisible(widget, mode) {
  return widget.show === 'both' || widget.show === mode;
}

const WEATHER = [
  [[0], 'Clear', '☀️'],
  [[1], 'Mostly clear', '🌤️'],
  [[2], 'Partly cloudy', '⛅'],
  [[3], 'Overcast', '☁️'],
  [[45, 48], 'Fog', '🌫️'],
  [[51, 53, 55, 56, 57], 'Drizzle', '🌦️'],
  [[61, 63, 65, 66, 67], 'Rain', '🌧️'],
  [[71, 73, 75, 77], 'Snow', '🌨️'],
  [[80, 81, 82], 'Showers', '🌦️'],
  [[85, 86], 'Snow showers', '🌨️'],
  [[95, 96, 99], 'Thunderstorm', '⛈️'],
];

const NIGHT_ICONS = { 0: '🌙', 1: '🌙', 2: '☁️' };

export function weatherInfo(code, isDay = true) {
  const hit = WEATHER.find(([codes]) => codes.includes(code));
  if (!hit) return { label: 'Unknown', icon: '🌡️' };
  return { label: hit[1], icon: (!isDay && NIGHT_ICONS[code]) || hit[2] };
}

export function zoneLabel(zone) {
  return zone.split('/').at(-1).replaceAll('_', ' ');
}

export function zoneOffset(zone, date) {
  const part = new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'longOffset' })
    .formatToParts(date).find((p) => p.type === 'timeZoneName')?.value ?? 'GMT';
  const m = part.match(/GMT([+-])(\d{2}):(\d{2})/);
  return m ? (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3])) : 0;
}

export function offsetLabel(minutes) {
  if (!minutes) return 'Same time';
  const sign = minutes > 0 ? '+' : '−';
  const abs = Math.abs(minutes);
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  return `${sign}${h ? h + 'h' : ''}${h && m ? ' ' : ''}${m ? m + 'm' : ''}`;
}

const OLD_DEFAULT_LINKS = {
  work: ['https://mail.google.com', 'https://calendar.google.com', 'https://docs.google.com', 'https://github.com'],
  chill: ['https://www.youtube.com', 'https://www.netflix.com', 'https://open.spotify.com', 'https://www.reddit.com'],
};


export function engineError(engine, engines = []) {
  if (!/^[a-z0-9]{1,8}$/i.test(engine.key ?? '')) return 'Use 1 to 8 letters or numbers for the shortcut, like yt.';
  if (engines.some((e) => e.key.toLowerCase() === engine.key.toLowerCase())) return `!${engine.key} is already used.`;
  if (!engine.name?.trim()) return 'Give the shortcut a name.';
  if (!/^https?:\/\/\S+$/.test(engine.url ?? '') || !engine.url.includes('%s')) return 'Use a web address with %s where the search goes, like https://example.com/search?q=%s';
  return '';
}

export function parseSettings(raw) {
  try {
    const saved = JSON.parse(raw);
    if (!saved || typeof saved !== 'object') return structuredClone(DEFAULTS);
    const merged = { ...structuredClone(DEFAULTS), ...saved };
    const links = Array.isArray(saved.links) ? { work: saved.links } : saved.links ?? {};
    merged.links = Object.fromEntries(MODES.map((m) => [m, Array.isArray(links[m]) ? links[m] : structuredClone(DEFAULTS.links[m])]));
    if (!['auto', ...MODES].includes(merged.mode)) merged.mode = 'auto';
    if (!SCENE_NAMES.includes(merged.scene)) merged.scene = DEFAULTS.scene;
    merged.engines = Array.isArray(saved.engines)
      ? saved.engines.filter((e, i, all) => !engineError(e, all.slice(0, i)))
      : structuredClone(DEFAULT_ENGINES);
    if (!Array.isArray(merged.widgets)) merged.widgets = structuredClone(DEFAULTS.widgets);
    merged.widgets = merged.widgets.filter((w) => w && WIDGET_TYPES.includes(w.type)).map((w) => ({
      ...w,
      x: clamp01(w.x),
      y: clamp01(w.y),
      size: ['s', 'm', 'l'].includes(w.size) ? w.size : 'm',
      w: Number.isFinite(w.w) ? Math.min(WIDGET_MAX[0], Math.max(WIDGET_MIN[0], w.w)) : undefined,
      h: Number.isFinite(w.h) ? Math.min(WIDGET_MAX[1], Math.max(WIDGET_MIN[1], w.h)) : undefined,
      show: ['both', ...MODES].includes(w.show) ? w.show : 'both',
      data: w.data && typeof w.data === 'object' ? w.data : {},
    }));
    for (const w of merged.widgets) {
      if (w.type === 'linear' && w.data.workspace && !isWorkspaceSlug(w.data.workspace)) delete w.data.workspace;
    }
    if (saved.v !== DEFAULTS.v) {
      if ((saved.v ?? 0) < 2) merged.hour12 = DEFAULTS.hour12;
      if ((saved.v ?? 0) < 4 && merged.watchShow === 'chill') merged.watchShow = 'both';
      for (const m of MODES) {
        if (merged.links[m].map((l) => l.url).join() === OLD_DEFAULT_LINKS[m].join()) merged.links[m] = structuredClone(DEFAULTS.links[m]);
      }
      merged.v = DEFAULTS.v;
    }
    return merged;
  } catch {
    return structuredClone(DEFAULTS);
  }
}

const toMinutes = (hhmm) => {
  const [h, m] = String(hhmm).split(':').map(Number);
  return h * 60 + (m || 0);
};

export function scheduledMode(settings, date) {
  const m = date.getHours() * 60 + date.getMinutes();
  const start = toMinutes(settings.workStart);
  const end = toMinutes(settings.workEnd);
  const inHours = start <= end ? m >= start && m < end : m >= start || m < end;
  return settings.workDays.includes(date.getDay()) && inHours ? 'work' : 'chill';
}

export function nextSwitch(settings, date) {
  const scheduled = scheduledMode(settings, date);
  const t = new Date(date);
  t.setSeconds(0, 0);
  for (let i = 0; i < 8 * 1440; i++) {
    t.setMinutes(t.getMinutes() + 1);
    if (scheduledMode(settings, t) !== scheduled) return t.getTime();
  }
  return Infinity;
}

export function activeMode(settings, date) {
  if (settings.mode !== 'auto') return settings.mode;
  const o = settings.override;
  return o && date.getTime() < (o.until ?? Infinity) ? o.mode : scheduledMode(settings, date);
}

export function chooseMode(settings, mode, date) {
  if (settings.mode !== 'auto') return { ...settings, mode };
  if (mode === scheduledMode(settings, date)) return { ...settings, override: null };
  const until = nextSwitch(settings, date);
  return { ...settings, override: { mode, until: Number.isFinite(until) ? until : null } };
}

export function normalizeUrl(text) {
  const t = text.trim();
  if (!t || /\s/.test(t)) return null;
  if (/^[a-z][a-z\d+.-]*:\/\//i.test(t)) return t;
  if (/^(localhost|\d{1,3}(\.\d{1,3}){3})(:\d+)?(\/.*)?$/i.test(t)) return 'http://' + t;
  if (/^[\w-]+(\.[\w-]+)*\.[a-z]{2,}(:\d+)?([/?#].*)?$/i.test(t)) return 'https://' + t;
  return null;
}

export function resolveQuery(text, engines = DEFAULT_ENGINES, searchWith = '') {
  const t = text.trim();
  if (!t) return null;
  const lead = t.match(/^!(\w+)(?:\s+(.*))?$/);
  const trail = t.match(/^(.+?)\s+!(\w+)$/);
  const [key, query] = lead ? [lead[1], lead[2]] : trail ? [trail[2], trail[1]] : [];
  const engine = key && engines.find((e) => e.key.toLowerCase() === key.toLowerCase());
  if (engine) {
    const q = (query ?? '').trim();
    const url = q ? engine.url.replace('%s', encodeURIComponent(q)) : new URL(engine.url).origin;
    return { kind: 'engine', engine: engine.name, url, ...(engine.copy && q ? { copy: q } : {}) };
  }
  const url = normalizeUrl(t);
  if (url) return { kind: 'url', url };
  const chosen = searchWith && engines.find((e) => e.key === searchWith);
  if (chosen) return { kind: 'engine', engine: chosen.name, url: chosen.url.replace('%s', encodeURIComponent(t)), ...(chosen.copy ? { copy: t } : {}) };
  return { kind: 'search', text: t };
}

export function matchLinks(links, text) {
  const q = text.trim().toLowerCase();
  if (!q || q.startsWith('!')) return [];
  return links.filter((l) => l.name.toLowerCase().split(/\s+/).some((w) => w.startsWith(q)) || hostOf(l.url).startsWith(q));
}

export function siteName(title, url) {
  const parts = String(title || '').split(/\s+[-|–—·:]\s+/).map((p) => p.replace(/\(\d+\)/g, '').trim()).filter(Boolean);
  const last = parts.at(-1);
  if (last && last.length <= 20) return last;
  const host = hostOf(url).split('.');
  const label = host.length > 2 ? host.at(-2) : host[0];
  return label ? label.charAt(0).toUpperCase() + label.slice(1) : 'Link';
}

export function hostOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

export function dayKey(date) {
  return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
}

export function anchorFor(stored, date) {
  return stored && stored.day === dayKey(date) && stored.text ? stored : null;
}

// Sky keyframes by minute of day. Colors: sky top, horizon glow, sea.
const KEYS = [
  [0, '#070d18', '#14243a', '#050a12'],
  [330, '#0b1424', '#1e2a44', '#070d18'],
  [390, '#2e2f5e', '#d98a6e', '#1f2642'],
  [480, '#2f5878', '#6a8899', '#1f4860'],
  [1020, '#2d5677', '#6e8a96', '#1c445d'],
  [1110, '#2b2357', '#e0805a', '#231f3d'],
  [1185, '#10182c', '#3a3250', '#0a1020'],
  [1440, '#070d18', '#14243a', '#050a12'],
];

const SUNRISE = 380;
const SUNSET = 1125;

export function mix(a, b, t) {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  let out = 0;
  for (const shift of [16, 8, 0]) {
    const ca = (pa >> shift) & 255;
    const cb = (pb >> shift) & 255;
    out |= Math.round(ca + (cb - ca) * t) << shift;
  }
  return '#' + out.toString(16).padStart(6, '0');
}

export function skyAt(minute) {
  const m = ((minute % 1440) + 1440) % 1440;
  let i = 0;
  while (KEYS[i + 1][0] <= m && i < KEYS.length - 2) i++;
  const [m0, ...c0] = KEYS[i];
  const [m1, ...c1] = KEYS[i + 1];
  const t = (m - m0) / (m1 - m0);
  const [top, glow, sea] = c0.map((c, k) => mix(c, c1[k], t));

  const isDay = m >= SUNRISE && m <= SUNSET;
  const span = isDay ? SUNSET - SUNRISE : 1440 - (SUNSET - SUNRISE);
  const since = isDay ? m - SUNRISE : (m - SUNSET + 1440) % 1440;
  const p = since / span;
  const stars = isDay ? 0 : Math.min(1, since / 60, (span - since) / 60);
  return { top, glow, sea, body: isDay ? 'sun' : 'moon', x: p, y: Math.sin(p * Math.PI), stars };
}

export function ridgePath(seed, { base = 0.3, amp = 0.4, rough = 0.55, smooth = false, w = 2400, h = 800 } = {}) {
  let s = seed * 9301 + 49297;
  const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const n = 129;
  const v = new Array(n);
  if (smooth) {
    const waves = [1, 2.3, 4.1].map((f, i) => ({ f, a: [0.55, 0.3, 0.15][i], p: rand() * Math.PI * 2 }));
    for (let i = 0; i < n; i++) {
      const x = i / (n - 1);
      v[i] = 0.5 + waves.reduce((sum, wv) => sum + wv.a * Math.sin(2 * Math.PI * wv.f * x + wv.p), 0) / 2;
    }
  } else {
    v[0] = rand();
    v[n - 1] = rand();
    for (let step = n - 1, spread = 1; step > 1; step /= 2, spread *= rough) {
      for (let i = step / 2; i < n; i += step) v[i] = (v[i - step / 2] + v[i + step / 2]) / 2 + (rand() - 0.5) * spread;
    }
  }
  const lo = Math.min(...v);
  const hi = Math.max(...v);
  const pts = v.map((y, i) => `${Math.round((i / (n - 1)) * w)},${Math.round(h - (base + ((y - lo) / (hi - lo || 1)) * amp) * h)}`);
  return `M0,${h} L${pts.join(' L')} L${w},${h} Z`;
}

export function placeOptions(results = []) {
  const seen = new Set();
  return results.flatMap((r) => {
    const name = r.name.normalize('NFD').replace(/[̀-ͯ]/g, '');
    const region = [r.admin1, r.country].filter(Boolean).join(', ');
    const key = `${name}|${region}`.toLowerCase();
    if (seen.has(key)) return [];
    seen.add(key);
    return [{ name: r.name, region, lat: r.latitude, lon: r.longitude, timezone: r.timezone }];
  });
}

const KEEP_DATA = ['todo', 'notes'];

export function applyPreset(settings, preset) {
  if (!preset?.id || settings.presetApplied === preset.id) return null;
  const next = { ...settings, ...preset.settings, presetApplied: preset.id };
  if (Array.isArray(preset.settings?.widgets)) {
    next.widgets = preset.settings.widgets.map((w) => {
      const old = settings.widgets.find((o) => o.type === w.type && KEEP_DATA.includes(w.type));
      return old ? { ...w, data: old.data } : w;
    });
  }
  return next;
}

export function clockEntries(zones = []) {
  return zones.map((z) => (typeof z === 'string' ? { zone: z, name: zoneLabel(z) } : z)).filter((z) => z?.zone);
}

export function hourLabel(iso, hour12) {
  const h = Number(iso.slice(11, 13));
  if (!hour12) return `${String(h).padStart(2, '0')}:00`;
  return `${h % 12 || 12}${h < 12 ? 'am' : 'pm'}`;
}

export function nextHours(data, count) {
  const hourly = data?.hourly;
  if (!hourly?.time || !data.current?.time) return [];
  const start = hourly.time.findIndex((t) => t > data.current.time);
  if (start < 0) return [];
  return hourly.time.slice(start, start + count).map((time, i) => ({
    time,
    temp: hourly.temperature_2m[start + i],
    code: hourly.weather_code[start + i],
    isDay: hourly.is_day?.[start + i] !== 0,
  }));
}

export const WIDGET_SIZES = { s: [184, 232], m: [344, 232], l: [344, 400] };
export const WIDGET_MIN = [170, 150];
export const WIDGET_MAX = [760, 640];

export const FOCUS_SIZE = 184;

export function widgetDims(w) {
  if (w.type === 'focus') return [FOCUS_SIZE, FOCUS_SIZE];
  const [pw, ph] = WIDGET_SIZES[w.size] ?? WIDGET_SIZES.m;
  return [w.w ?? pw, w.h ?? ph];
}

export function sizeClass(width, height) {
  if (width < 260) return 's';
  return height >= 340 ? 'l' : 'm';
}

export function resizeWidget(w, width, height, areaW, areaH) {
  const [oldW, oldH] = widgetDims(w);
  const left = (areaW - oldW) * w.x;
  const top = (areaH - oldH) * w.y;
  const nw = Math.round(Math.min(WIDGET_MAX[0], areaW, Math.max(WIDGET_MIN[0], width)));
  const nh = Math.round(Math.min(WIDGET_MAX[1], areaH, Math.max(WIDGET_MIN[1], height)));
  const frac = (pos, span) => (span > 0 ? Math.min(1, Math.max(0, pos / span)) : 0);
  const x = frac(Math.min(left, areaW - nw), areaW - nw);
  const y = frac(Math.min(top, areaH - nh), areaH - nh);
  return { ...w, w: nw, h: nh, x, y, size: sizeClass(nw, nh) };
}

const NOT_WORKSPACES = ['http', 'https', 'www', 'linear', 'app', 'issue'];

export function isWorkspaceSlug(slug) {
  return /^[a-z0-9][a-z0-9-]*$/i.test(slug) && !NOT_WORKSPACES.includes(slug.toLowerCase());
}

export function parseIssue(text) {
  const t = String(text).trim();
  const link = t.match(/linear\.app\/([\w-]+)\/issue\/([a-z][a-z0-9]*-\d+)(?:\/([^/?#\s]+))?/i);
  if (link && isWorkspaceSlug(link[1])) {
    const slug = link[3] ? decodeURIComponent(link[3]).replace(/-/g, ' ').trim() : '';
    const title = slug ? slug.charAt(0).toUpperCase() + slug.slice(1) : '';
    return { workspace: link[1], id: link[2].toUpperCase(), title };
  }
  const id = t.match(/^([a-z][a-z0-9]*-\d+)$/i);
  return id ? { id: id[1].toUpperCase() } : null;
}

const STATE_ORDER = ['triage', 'backlog', 'unstarted', 'started', 'completed', 'canceled'];

export function sortStates(states = []) {
  return [...states].sort((a, b) => STATE_ORDER.indexOf(a.type) - STATE_ORDER.indexOf(b.type) || a.position - b.position);
}

export const isClosed = (state) => state?.type === 'completed' || state?.type === 'canceled';

export function watchLeft(time, duration) {
  const left = Math.max(0, Math.round((duration - time) / 60));
  if (left < 1) return 'Almost done';
  if (left < 60) return `${left}m left`;
  return `${Math.floor(left / 60)}h ${left % 60}m left`;
}

export function keepWatching(items = [], limit = 8) {
  return items
    .filter((v) => v?.id && v.duration > 60 && v.time >= 5 && v.time / v.duration < 0.95)
    .sort((a, b) => b.at - a.at)
    .slice(0, limit);
}

export const FOCUS_MINS = [15, 25, 50];
const breakMins = (mins) => (mins >= 50 ? 10 : 5);

export function focusTotal(d) {
  const mins = FOCUS_MINS.includes(d.mins) ? d.mins : 25;
  return (d.phase === 'break' ? breakMins(mins) : mins) * 60000;
}

export function focusLeft(d, now) {
  if (d.endsAt) return Math.max(0, d.endsAt - now);
  return d.left ?? focusTotal(d);
}

export function focusAdvance(d, now, today) {
  const next = d.day === today ? { ...d } : { ...d, day: today, count: 0 };
  if (!d.endsAt || now < d.endsAt) return next;
  if (d.phase !== 'break') next.count = (next.count ?? 0) + 1;
  next.phase = d.phase === 'break' ? 'focus' : 'break';
  next.endsAt = null;
  next.left = null;
  return next;
}

export function focusClock(ms) {
  const s = Math.ceil(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function bookmarkFrom(link, name) {
  const url = normalizeUrl(link ?? '');
  if (!url || !/^https?:/i.test(url)) return null;
  return { name: name?.trim() || siteName('', url), url };
}

export function peelFold(w, h, dx, dy) {
  const len = Math.hypot(dx, dy);
  if (len < 0.5) return null;
  const nx = -dx / len, ny = -dy / len;
  const mx = dx / 2, my = h + dy / 2;
  const side = ([x, y]) => (x - mx) * nx + (y - my) * ny;
  const rect = [[0, 0], [w, 0], [w, h], [0, h]];
  const clip = (sign) => rect.flatMap((a, i) => {
    const b = rect[(i + 1) % 4];
    const sa = side(a) * sign, sb = side(b) * sign;
    const out = sa <= 0 ? [a] : [];
    if (sa * sb < 0) out.push([a[0] + (b[0] - a[0]) * (sa / (sa - sb)), a[1] + (b[1] - a[1]) * (sa / (sa - sb))]);
    return out;
  });
  const k = 2 * (mx * nx + my * ny);
  const line = Math.abs(w * nx) + Math.abs(h * ny);
  return {
    keep: clip(1),
    flap: clip(-1),
    matrix: [1 - 2 * nx * nx, -2 * nx * ny, -2 * nx * ny, 1 - 2 * ny * ny, k * nx, k * ny],
    angle: Math.atan2(nx, -ny) * 180 / Math.PI,
    at: (mx - w / 2) * nx + (my - h / 2) * ny + line / 2,
  };
}

export function peelEnd(w, h, dx, dy) {
  const len = Math.hypot(dx, dy);
  const [ux, uy] = len ? [dx / len, dy / len] : [Math.SQRT1_2, -Math.SQRT1_2];
  const reach = Math.max(...[[0, 0], [w, 0], [w, h], [0, h]].map(([x, y]) => x * ux + (y - h) * uy));
  return [ux * (2 * reach + 6), uy * (2 * reach + 6)];
}

export function flapTime(zone, date, hour12) {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: zone, hour: 'numeric', minute: '2-digit', hourCycle: 'h23' }).formatToParts(date);
  const h = Number(parts.find((p) => p.type === 'hour').value) % 24;
  const m = parts.find((p) => p.type === 'minute').value;
  const hh = hour12 ? String(h % 12 || 12).padStart(2, ' ') : String(h).padStart(2, '0');
  return { digits: [hh[0], hh[1], m[0], m[1]], ap: hour12 ? (h < 12 ? 'AM' : 'PM') : null };
}
