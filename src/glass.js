const NS = 'http://www.w3.org/2000/svg';
const defs = document.createElementNS(NS, 'svg');
defs.setAttribute('width', '0');
defs.setAttribute('height', '0');
defs.setAttribute('aria-hidden', 'true');
defs.style.position = 'absolute';
document.body.append(defs);

const filters = new Map();
const PRESETS = {
  pill: { bezel: 0.45, scale: 70, blur: 0.3 },
  panel: { bezel: 30, scale: 95, blur: 2 },
};

function roundedBoxDistance(x, y, w, h, r) {
  const qx = Math.abs(x - w / 2) - (w / 2 - r);
  const qy = Math.abs(y - h / 2) - (h / 2 - r);
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}

export function refractionMap(w, h, r, bezel) {
  const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h });
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(w, h);
  const px = img.data;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const cx = x + 0.5;
      const cy = y + 0.5;
      const depth = -roundedBoxDistance(cx, cy, w, h, r);
      let dx = 0;
      let dy = 0;
      if (depth > 0 && depth < bezel) {
        const nx = roundedBoxDistance(cx + 1, cy, w, h, r) - roundedBoxDistance(cx - 1, cy, w, h, r);
        const ny = roundedBoxDistance(cx, cy + 1, w, h, r) - roundedBoxDistance(cx, cy - 1, w, h, r);
        const len = Math.hypot(nx, ny) || 1;
        const t = 1 - depth / bezel;
        const strength = t * t * (3 - 2 * t);
        dx = (-nx / len) * strength;
        dy = (-ny / len) * strength;
      }
      const i = (y * w + x) * 4;
      px[i] = 128 + dx * 127;
      px[i + 1] = 128 + dy * 127;
      px[i + 2] = 128;
      px[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas.toDataURL();
}

function filterFor(w, h, r, preset) {
  const p = PRESETS[preset] ?? PRESETS.pill;
  const bezel = Math.max(6, p.bezel < 1 ? Math.min(w, h) * p.bezel : Math.min(p.bezel, Math.min(w, h) / 2));
  const key = `${preset}-${w}x${h}-${r}`;
  if (filters.has(key)) return filters.get(key);
  const id = 'lg' + filters.size;
  const map = refractionMap(w, h, r, bezel);
  const channel = (c, scale) => `
    <feDisplacementMap in="src" in2="map" scale="${scale}" xChannelSelector="R" yChannelSelector="G" result="d${c}"/>
    <feColorMatrix in="d${c}" type="matrix" values="${c === 'r' ? '1 0 0 0 0' : '0 0 0 0 0'} ${c === 'g' ? '0 1 0 0 0' : '0 0 0 0 0'} ${c === 'b' ? '0 0 1 0 0' : '0 0 0 0 0'} 0 0 0 1 0" result="c${c}"/>`;
  const f = document.createElementNS(NS, 'filter');
  f.id = id;
  for (const [k, v] of Object.entries({ x: 0, y: 0, width: w, height: h, filterUnits: 'userSpaceOnUse', primitiveUnits: 'userSpaceOnUse', 'color-interpolation-filters': 'sRGB' })) f.setAttribute(k, v);
  f.innerHTML = `
    <feImage href="${map}" x="0" y="0" width="${w}" height="${h}" preserveAspectRatio="none" result="map"/>
    <feGaussianBlur in="SourceGraphic" stdDeviation="${p.blur}" result="src"/>
    ${channel('r', p.scale)}${channel('g', p.scale * 0.94)}${channel('b', p.scale * 0.88)}
    <feComposite in="cr" in2="cg" operator="arithmetic" k2="1" k3="1" result="rg"/>
    <feComposite in="rg" in2="cb" operator="arithmetic" k2="1" k3="1"/>`;
  defs.append(f);
  filters.set(key, id);
  return id;
}

function apply(el) {
  if (el.classList.contains('is-resizing')) return;
  const w = Math.round(el.offsetWidth);
  const h = Math.round(el.offsetHeight);
  if (!w || !h) return;
  const radius = Math.min(parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0, w / 2, h / 2);
  const preset = el.dataset.glass || (el.classList.contains('widget') || el.tagName === 'DIALOG' ? 'panel' : 'pill');
  el.style.backdropFilter = `url(#${filterFor(w, h, Math.round(radius), preset)}) saturate(160%)`;
}

let queued = new Set();
let frame = 0;
const schedule = (el) => {
  queued.add(el);
  frame ||= requestAnimationFrame(() => {
    frame = 0;
    const batch = queued;
    queued = new Set();
    batch.forEach(apply);
  });
};

const sizes = new ResizeObserver((entries) => entries.forEach((e) => schedule(e.target)));
const watch = (root) => {
  if (root.nodeType !== 1) return;
  const els = root.matches('.glass') ? [root] : [];
  els.push(...root.querySelectorAll('.glass'));
  els.forEach((el) => sizes.observe(el));
};

export function startGlass() {
  if (!CSS.supports('backdrop-filter', 'url(#x)')) return;
  document.documentElement.dataset.liquid = 'true';
  watch(document.body);
  document.addEventListener('glass:refresh', (e) => schedule(e.target));
  new MutationObserver((muts) => muts.forEach((m) => m.addedNodes.forEach(watch))).observe(document.body, { childList: true, subtree: true });
}
