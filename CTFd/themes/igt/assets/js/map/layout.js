// Turns the challenge list CTFd sends into a territory:
// categories become regions, challenges become sites.
//
// Placement is deterministic and stable: sites are placed in id order and an
// earlier site never moves when a later one is added, so challenges released
// mid-event appear without reshuffling anyone's map.
//
// Organizers can hand-place anything through map.json:
//   { "sites": { "12": [640, 410] },
//     "regions": { "Web": [500, 300] } or { "Web": { "at": [500, 300], "biome": "harbour", "title": "Web Harbour" } },
//     "roads": [[12, 15], [15, 19]] }
// Roads only come from map.json: CTFd never sends unlock requirements to players.

import { assignBiomes, hex, BIOMES } from "./biomes.js";

export const WORLD_W = 1600;
export const WORLD_H = 1000;

export function hash01(n) {
  let x = (n | 0) ^ 0x9e3779b9;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
}

function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

// Cartographic symbols, 16x16 box. Categories are told apart by shape, not only colour.
export const GLYPHS = {
  triangle: "M8 2.6 13.6 12.8H2.4Z",
  cross: "M3.4 3.4 12.6 12.6M12.6 3.4 3.4 12.6",
  diamond: "M8 1.8 14.2 8 8 14.2 1.8 8Z",
  ring: "M8 2.4A5.6 5.6 0 1 1 8 13.6 5.6 5.6 0 1 1 8 2.4ZM8 6.8A1.2 1.2 0 1 0 8 9.2 1.2 1.2 0 1 0 8 6.8Z",
  square: "M3 3H13V13H3Z",
  star: "M8 1.8V14.2M2.6 4.9 13.4 11.1M13.4 4.9 2.6 11.1",
  hex: "M8 1.8 13.4 4.9V11.1L8 14.2 2.6 11.1V4.9Z",
  bar: "M2.4 5.6H13.6V10.4H2.4Z",
  unknown: "M5.6 5.8C5.6 4.2 6.8 3.2 8.2 3.2 9.7 3.2 10.6 4.2 10.6 5.4 10.6 7.4 8 7.6 8 9.8M8 12.2V12.9",
};
export const OPEN_GLYPHS = new Set(["cross", "star", "unknown"]);

const GLYPH_RULES = [
  [/web/i, "triangle"],
  [/pwn|binary|exploit/i, "cross"],
  [/crypt/i, "diamond"],
  [/rev/i, "ring"],
  [/forens|dfir/i, "square"],
  [/misc|osint|recon/i, "star"],
  [/stego|hardware|iot|block|web3|chain/i, "hex"],
];
const GLYPH_FALLBACK = ["hex", "bar", "square", "diamond", "triangle", "ring", "cross", "star"];

// Low-chroma inks; they tint contour lines, never fill areas.
export const TINTS = [
  [0.62, 0.66, 0.46], // olive
  [0.48, 0.6, 0.7], // slate
  [0.74, 0.5, 0.4], // rust
  [0.46, 0.64, 0.54], // moss
  [0.76, 0.66, 0.48], // sand
  [0.64, 0.52, 0.66], // heather
  [0.42, 0.62, 0.66], // tide
  [0.7, 0.58, 0.38], // ochre
];

// Every region gets its own symbol: named categories first, the rest take
// whatever is still free.
function assignGlyphs(names) {
  const used = new Set();
  const out = new Array(names.length).fill(null);
  names.forEach((n, i) => {
    for (const [re, g] of GLYPH_RULES) {
      if (re.test(n) && !used.has(g)) {
        out[i] = g;
        used.add(g);
        break;
      }
    }
  });
  names.forEach((n, i) => {
    if (out[i]) return;
    const free = GLYPH_FALLBACK.find(g => !used.has(g));
    out[i] = free || GLYPH_FALLBACK[i % GLYPH_FALLBACK.length];
    used.add(out[i]);
  });
  return out;
}

function regionCenters(k) {
  const W = WORLD_W;
  const H = WORLD_H;
  if (k <= 1) return [[W / 2, H / 2]];
  const out = [];
  const ring = k <= 6;
  for (let i = 0; i < k; i++) {
    let r;
    let a;
    if (ring) {
      r = k === 2 ? 0.55 : 0.62;
      a = (i / k) * Math.PI * 2 - Math.PI / 2 + 0.35;
    } else {
      r = Math.sqrt((i + 0.5) / k) * 0.86;
      a = i * 2.399963 + 0.6;
    }
    out.push([W / 2 + Math.cos(a) * r * W * 0.4, H / 2 + Math.sin(a) * r * H * 0.4]);
  }
  return out;
}

// Rough "is this point on the island" test; the terrain uses the same shape.
export function islandDistance(x, y) {
  const dx = (x - WORLD_W / 2) / (WORLD_W * 0.47);
  const dy = (y - WORLD_H / 2) / (WORLD_H * 0.45);
  return Math.sqrt(dx * dx + dy * dy);
}

export function buildLayout(challenges, overrides = {}) {
  const sorted = [...challenges].sort((a, b) => a.id - b.id);
  const known = sorted.filter(c => c.category !== "???");

  // Region order: by the lowest challenge id in each category, so a category
  // created later is appended rather than inserted.
  const firstSeen = new Map();
  for (const c of known) if (!firstSeen.has(c.category)) firstSeen.set(c.category, c.id);
  let names = [...firstSeen.keys()];
  if (Array.isArray(overrides.order)) {
    const pos = n => {
      const i = overrides.order.indexOf(n);
      return i < 0 ? 1e6 + firstSeen.get(n) : i;
    };
    names = names.sort((a, b) => pos(a) - pos(b));
  }

  const centers = regionCenters(names.length);
  const glyphs = assignGlyphs(names);
  const regions = names.map((name, i) => {
    const o = overrides.regions && overrides.regions[name];
    const at = Array.isArray(o) ? o : o && Array.isArray(o.at) ? o.at : null;
    return {
      name,
      index: i,
      x: at ? at[0] : centers[i][0],
      y: at ? at[1] : centers[i][1],
      glyph: glyphs[i],
      tint: TINTS[i % TINTS.length],
      total: 0,
      solved: 0,
    };
  });
  const byName = new Map(regions.map(r => [r.name, r]));
  assignBiomes(regions, overrides);
  for (const r of regions) r.tint = hex(BIOMES[r.biome].ui);

  // Each region's reach: a bit less than half the distance to its nearest neighbour.
  for (const r of regions) {
    let nearest = 520;
    for (const o of regions) {
      if (o === r) continue;
      nearest = Math.min(nearest, Math.hypot(o.x - r.x, o.y - r.y));
    }
    r.reach = Math.max(120, nearest * 0.52);
  }

  const values = known.map(c => c.value || 0);
  const vMin = Math.min(...values, 0);
  const vMax = Math.max(...values, 1);
  const norm = v => (vMax === vMin ? 0.5 : (v - vMin) / (vMax - vMin));

  const nearestRegion = (x, y) => {
    let best = null;
    let bd = Infinity;
    for (const r of regions) {
      const d = Math.hypot(r.x - x, r.y - y);
      if (d < bd) {
        bd = d;
        best = r;
      }
    }
    return best;
  };

  const MIN_GAP = 58;
  const sites = [];
  const clear = (x, y, gap) => sites.every(s => Math.hypot(s.x - x, s.y - y) >= gap);

  for (const c of sorted) {
    const anon = c.category === "???";
    const locked = c.type === "hidden";
    const region = anon ? null : byName.get(c.category);
    const v = anon ? 0.2 : norm(c.value || 0);
    const site = {
      id: c.id,
      name: c.name,
      value: c.value,
      solves: c.solves,
      solved: !!c.solved_by_me,
      locked,
      anon,
      tags: c.tags || [],
      category: c.category,
      region,
      v,
      x: 0,
      y: 0,
    };

    const o = overrides.sites && overrides.sites[String(c.id)];
    if (o) {
      site.x = o[0];
      site.y = o[1];
    } else if (anon) {
      // Uncharted: out on the rim, half in the sea fog.
      let a = hash01(c.id) * Math.PI * 2;
      for (let t = 0; t < 60; t++) {
        const x = WORLD_W / 2 + Math.cos(a) * WORLD_W * 0.47 * 0.9;
        const y = WORLD_H / 2 + Math.sin(a) * WORLD_H * 0.45 * 0.9;
        if (clear(x, y, MIN_GAP) || t === 59) {
          site.x = x;
          site.y = y;
          break;
        }
        a += 0.37;
      }
    } else {
      // Position depends only on the id, never on the value: dynamic scoring
      // lowers values during the event and the map must not move. Value shows
      // as the height of the site's hill instead.
      let d = region.reach * (0.14 + 0.62 * hash01(c.id * 13 + 5));
      let a = hash01(c.id * 7 + 3) * Math.PI * 2;
      let placed = false;
      for (let t = 0; t < 90 && !placed; t++) {
        const x = region.x + Math.cos(a) * d;
        const y = region.y + Math.sin(a) * d;
        if (
          clear(x, y, MIN_GAP) &&
          nearestRegion(x, y) === region &&
          islandDistance(x, y) < 0.86
        ) {
          site.x = x;
          site.y = y;
          placed = true;
        }
        a += 2.399963;
        if (t % 7 === 6) d = Math.min(region.reach * 0.95, d * 1.12 + 10);
      }
      if (!placed) {
        site.x = region.x + Math.cos(a) * d;
        site.y = region.y + Math.sin(a) * d;
      }
    }

    if (region && !locked) {
      region.total += 1;
      if (site.solved) region.solved += 1;
    }
    sites.push(site);
  }

  // Bounds: each region's label sits above its highest site; the camera fits
  // the sites, not the empty world around them.
  const bounds = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (const r of regions) r.bounds = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity, sx: 0, n: 0 };
  for (const s of sites) {
    if (s.anon) continue; // uncharted sites sit on the coast; don't fit the camera to them
    for (const b of s.region ? [bounds, s.region.bounds] : [bounds]) {
      b.minX = Math.min(b.minX, s.x);
      b.minY = Math.min(b.minY, s.y);
      b.maxX = Math.max(b.maxX, s.x);
      b.maxY = Math.max(b.maxY, s.y);
    }
    if (s.region) {
      s.region.bounds.sx += s.x;
      s.region.bounds.n += 1;
    }
  }
  for (const r of regions) {
    const b = r.bounds;
    r.labelX = b.n ? b.sx / b.n : r.x;
    r.labelY = b.n ? b.minY : r.y;
  }
  if (!Number.isFinite(bounds.minX)) Object.assign(bounds, { minX: 0, minY: 0, maxX: WORLD_W, maxY: WORLD_H });

  const byId = new Map(sites.map(s => [s.id, s]));
  const roads = (overrides.roads || [])
    .map(([a, b]) => [byId.get(a), byId.get(b)])
    .filter(([a, b]) => a && b);

  return { regions, sites, roads, byId, bounds };
}

// Survey coordinates shown in the UI, e.g. "E 0712 · N 0384".
export function coordLabel(x, y) {
  const e = String(Math.round(x)).padStart(4, "0");
  const n = String(Math.round(WORLD_H - y)).padStart(4, "0");
  return `E ${e} · N ${n}`;
}

export function regionSeed(regions) {
  return hashStr(regions.map(r => r.name).join("|"));
}
