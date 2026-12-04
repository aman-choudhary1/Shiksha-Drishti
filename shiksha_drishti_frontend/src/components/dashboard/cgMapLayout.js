// Geometry helpers for the Chhattisgarh district map: projection, SVG paths,
// a label point inside every district, and label placement without overlaps.

// Bounding box for Chhattisgarh state geometry projection
const MIN_LON = 80.0;
const MAX_LON = 84.8;
const MIN_LAT = 17.7;
const MAX_LAT = 24.2;

export function projectCoord([lon, lat], width = 560, height = 650, padding = 12) {
  const x = padding + ((lon - MIN_LON) / (MAX_LON - MIN_LON)) * (width - 2 * padding);
  const y = height - padding - ((lat - MIN_LAT) / (MAX_LAT - MIN_LAT)) * (height - 2 * padding);
  return [x, y];
}

const ringD = (ring) =>
  ring.map(([x, y], i) => `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`).join(' ') + ' Z';

function ringArea(r) {
  let a = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += (r[j][0] + r[i][0]) * (r[j][1] - r[i][1]);
  return Math.abs(a / 2);
}

function pointInRing(x, y, r) {
  let inside = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, yi] = r[i];
    const [xj, yj] = r[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function edgeDist(x, y, rings) {
  let m = Infinity;
  for (const r of rings) {
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const [ax, ay] = r[j];
      const dx = r[i][0] - ax;
      const dy = r[i][1] - ay;
      const len = dx * dx + dy * dy;
      let t = len ? ((x - ax) * dx + (y - ay) * dy) / len : 0;
      t = Math.max(0, Math.min(1, t));
      const ex = ax + t * dx - x;
      const ey = ay + t * dy - y;
      const d = ex * ex + ey * ey;
      if (d < m) m = d;
    }
  }
  return Math.sqrt(m);
}

// The point inside the polygon that is farthest from its border (the idea
// behind "polylabel"). An average of the vertices can land on a border or
// even outside a curved district, which is what pushed names onto the
// neighbours. A label is wider than tall, so horizontal room counts double.
function labelPoint(rings) {
  const outer = rings[0];
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const [x, y] of outer) {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  const inside = (x, y) => pointInRing(x, y, outer) && !rings.slice(1).some((r) => pointInRing(x, y, r));
  const score = (x, y) => {
    const d = edgeDist(x, y, rings);
    // reward room to the left and right of the point
    const side = Math.min(edgeDist(x - d * 0.9, y, rings), edgeDist(x + d * 0.9, y, rings));
    return d + side * 0.6;
  };
  let best = null;
  let bestS = -1;
  let cx = (minX + maxX) / 2;
  let cy = (minY + maxY) / 2;
  let span = Math.max(maxX - minX, maxY - minY) / 2;
  let step = span / 10;
  for (let pass = 0; pass < 4; pass++) {
    for (let x = cx - span; x <= cx + span; x += step) {
      for (let y = cy - span; y <= cy + span; y += step) {
        if (!inside(x, y)) continue;
        const s = score(x, y);
        if (s > bestS) { bestS = s; best = [x, y]; }
      }
    }
    if (!best) break;
    [cx, cy] = best;
    span = step * 1.5;
    step /= 4;
  }
  if (!best) return { x: (minX + maxX) / 2, y: (minY + maxY) / 2, room: 0 };
  return { x: best[0], y: best[1], room: edgeDist(best[0], best[1], rings) };
}

// Drop points closer than `min` px to the last kept one. The source file has
// ~120k points, far more detail than a 560px-wide map can show.
function thin(ring, min) {
  if (ring.length < 4) return ring;
  const out = [ring[0]];
  const m2 = min * min;
  for (let i = 1; i < ring.length - 1; i++) {
    const [x, y] = out[out.length - 1];
    const dx = ring[i][0] - x;
    const dy = ring[i][1] - y;
    if (dx * dx + dy * dy >= m2) out.push(ring[i]);
  }
  out.push(ring[ring.length - 1]);
  return out;
}

// Per-feature path, area and label anchor. Pure geometry: computed once.
export function buildShapes(features, width, height) {
  return features.map((feat) => {
    const g = feat.geometry || {};
    const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
    const px = polys.map((poly) => poly.map((ring) => thin(ring.map((p) => projectCoord(p, width, height)), 0.7)));
    let main = px[0] || [[]];
    let mainArea = -1;
    let area = 0;
    for (const poly of px) {
      const a = ringArea(poly[0] || []);
      area += a;
      if (a > mainArea) { mainArea = a; main = poly; }
    }
    // a coarser outline is plenty for finding the label point, and much faster
    const coarse = main.map((r) => thin(r, 2.5));
    const lp = coarse[0] && coarse[0].length > 2 ? labelPoint(coarse) : { x: width / 2, y: height / 2, room: 0 };
    return {
      d: px.flatMap((poly) => poly.map(ringD)).join(' '),
      area,
      ax: lp.x,
      ay: lp.y,
      room: lp.room,
    };
  });
}

// Font size from how much open space the district has around its label point.
export const labelFontSize = (room) => (room >= 26 ? 11.5 : room >= 17 ? 10.5 : 9.5);

// Estimated text box (bold, sans) for a label.
const boxOf = (name, fs) => ({ w: name.length * fs * 0.6 + 6, h: fs + 4 });

// Nudge labels apart until no two boxes overlap, keeping each as close to its
// own district as possible. Returns [{ x, y, ax, ay, moved }].
export function placeLabels(items, width, height) {
  const L = items.map((it) => ({ ...it, ...boxOf(it.name, it.fs), x: it.ax, y: it.ay }));
  for (let iter = 0; iter < 200; iter++) {
    let overlaps = 0;
    for (let i = 0; i < L.length; i++) {
      for (let j = i + 1; j < L.length; j++) {
        const a = L[i];
        const b = L[j];
        const ox = (a.w + b.w) / 2 + 1 - Math.abs(a.x - b.x);
        const oy = (a.h + b.h) / 2 + 1 - Math.abs(a.y - b.y);
        if (ox <= 0 || oy <= 0) continue;
        overlaps++;
        // move along the axis that needs the smaller push (usually vertical)
        if (oy * 1.6 < ox) {
          const s = (a.y < b.y || (a.y === b.y && i < j) ? -1 : 1) * (oy / 2);
          a.y += s;
          b.y -= s;
        } else {
          const s = (a.x < b.x || (a.x === b.x && i < j) ? -1 : 1) * (ox / 2);
          a.x += s;
          b.x -= s;
        }
      }
    }
    if (!overlaps) break;
    // pull gently back toward the anchor so labels don't drift away
    for (const l of L) {
      l.x += (l.ax - l.x) * 0.04;
      l.y += (l.ay - l.y) * 0.04;
    }
  }
  for (const l of L) {
    l.x = Math.max(l.w / 2 + 2, Math.min(width - l.w / 2 - 2, l.x));
    l.y = Math.max(l.h / 2 + 2, Math.min(height - l.h / 2 - 2, l.y));
    l.moved = Math.hypot(l.x - l.ax, l.y - l.ay) > 7;
  }
  return L;
}

// ── Colour scales ───────────────────────────────────────────────────────────
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const toHex = (rgb) => '#' + rgb.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');

export function mix(a, b, t) {
  const A = hex(a);
  const B = hex(b);
  return toHex(A.map((v, i) => v + (B[i] - v) * t));
}

// stops: [[value, '#hex'], ...] sorted by value
export function scaleColor(stops, v) {
  if (v <= stops[0][0]) return stops[0][1];
  for (let i = 1; i < stops.length; i++) {
    if (v <= stops[i][0]) {
      const [v0, c0] = stops[i - 1];
      const [v1, c1] = stops[i];
      return mix(c0, c1, (v - v0) / (v1 - v0));
    }
  }
  return stops[stops.length - 1][1];
}

// Red → orange → amber → lime → green → teal, for score-like percentages.
export const SCORE_STOPS = [
  [35, '#f87171'],
  [45, '#fb923c'],
  [55, '#fcd34d'],
  [63, '#bef264'],
  [72, '#4ade80'],
  [85, '#2dd4bf'],
];
export const PASS_STOPS = [
  [55, '#f87171'],
  [68, '#fb923c'],
  [76, '#fcd34d'],
  [84, '#bef264'],
  [90, '#4ade80'],
  [97, '#2dd4bf'],
];
// relative scales (0..1 of the state maximum)
export const ACHIEVER_STOPS = [[0, '#e0e7ff'], [0.35, '#a5b4fc'], [0.7, '#818cf8'], [1, '#a78bfa']];
export const REMEDIAL_STOPS = [[0, '#fef9c3'], [0.35, '#fde68a'], [0.7, '#fdba74'], [1, '#fb7185']];

// ── Class-based palettes (5 classes) ───────────────────────────────────────
// District values sit close together (e.g. 62–80%), so a fixed 0–100 scale
// paints most districts one colour. Quintile classes spread the 33 districts
// evenly over the palette.
// The KPI cards' own colour pairs: [color, gradientTo].
// Low to high in the portal's own colours: rose and coral for weak results,
// the portal gold in the middle, sea-green and the portal teal for strong
// ones. Each class is a [deep, light] pair for the district gradient.
const RED_TO_GREEN = [
  ['#d9485f', '#f28b9b'], // rose
  ['#e2733a', '#f5a877'], // coral
  ['#d49a2a', '#f1c96a'], // portal gold
  ['#3c9f78', '#82cfaa'], // sea green
  ['#0d7f74', '#4cbfb0'], // portal teal
];
const LOW_TO_HIGH = RED_TO_GREEN;

export const PALETTES = {
  good: LOW_TO_HIGH, // low → high score / pass rate
  achievers: LOW_TO_HIGH, // few → many
  remedial: [...LOW_TO_HIGH].reverse(), // many remedial students = red
};

// Four cut points splitting the values into five equal-count groups.
export function quintileBreaks(values) {
  const v = values.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (!v.length) return [];
  return [0.2, 0.4, 0.6, 0.8].map((q) => v[Math.min(v.length - 1, Math.floor(q * v.length))]);
}

export const classOf = (value, breaks) => {
  let i = 0;
  while (i < breaks.length && value >= breaks[i]) i++;
  return i;
};
