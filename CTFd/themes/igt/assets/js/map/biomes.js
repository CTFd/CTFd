// Every category becomes an island with its own biome. Named categories get a
// fitting one (Pwn is a volcano, Crypto a glacier); anything else takes the
// first biome nobody is using. map.json can pick one per region:
//   { "regions": { "Web": { "biome": "harbour", "title": "Web Harbour" } } }

const hex = h => {
  const n = parseInt(h.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};

// low / mid / high land colours, the prop that grows there, and how the
// ground is shaped.
export const BIOMES = {
  harbour: { label: "Harbour", low: "#86d45c", mid: "#46a85a", high: "#2f8052", prop: "town", shape: "hills", ui: "#3fae6a" },
  volcano: { label: "Volcano", low: "#d39a64", mid: "#9a5a40", high: "#5b3536", prop: "rock", shape: "volcano", ui: "#e2553a" },
  glacier: { label: "Glacier", low: "#e3f5ff", mid: "#b5ddf5", high: "#ffffff", prop: "spire", shape: "peaks", ui: "#4fa3d9" },
  mesa: { label: "Mesa", low: "#f3c05a", mid: "#e08f3e", high: "#bd6630", prop: "cactus", shape: "mesa", ui: "#e7943c" },
  jungle: { label: "Jungle", low: "#a3dc6c", mid: "#5fbd6c", high: "#3a9260", prop: "forest", shape: "hills", ui: "#4bab5e" },
  sunset: { label: "Isle", low: "#ffd877", mid: "#f9a35f", high: "#ea735f", prop: "palm", shape: "dunes", ui: "#f08a5d" },
  meadow: { label: "Meadow", low: "#c3e66e", mid: "#8acb5b", high: "#5fa957", prop: "tree", shape: "hills", ui: "#86c34f" },
  marsh: { label: "Marsh", low: "#b5c97a", mid: "#86a868", high: "#5d8460", prop: "reed", shape: "flats", ui: "#7d9f5e" },
  autumn: { label: "Woods", low: "#f2c96b", mid: "#e0904a", high: "#b9583f", prop: "autumn", shape: "hills", ui: "#d9733f" },
};

const RULES = [
  [/web/i, "harbour"],
  [/pwn|binary|exploit/i, "volcano"],
  [/crypt/i, "glacier"],
  [/rev/i, "mesa"],
  [/forens|dfir|stego/i, "jungle"],
  [/misc|osint|recon|trivia/i, "sunset"],
  [/hardware|iot|radio|sdr/i, "marsh"],
  [/block|web3|chain|blockchain/i, "autumn"],
];
const FALLBACK = ["meadow", "autumn", "marsh", "jungle", "sunset", "harbour", "mesa", "glacier", "volcano"];

export function assignBiomes(regions, overrides = {}) {
  const used = new Set();
  const out = new Array(regions.length).fill(null);
  regions.forEach((r, i) => {
    const o = overrides.regions && overrides.regions[r.name];
    if (o && o.biome && BIOMES[o.biome]) {
      out[i] = o.biome;
      used.add(o.biome);
    }
  });
  regions.forEach((r, i) => {
    if (out[i]) return;
    for (const [re, b] of RULES) {
      if (re.test(r.name) && !used.has(b)) {
        out[i] = b;
        used.add(b);
        return;
      }
    }
  });
  regions.forEach((r, i) => {
    if (out[i]) return;
    out[i] = FALLBACK.find(b => !used.has(b)) || FALLBACK[i % FALLBACK.length];
    used.add(out[i]);
  });
  regions.forEach((r, i) => {
    const b = BIOMES[out[i]];
    const o = overrides.regions && overrides.regions[r.name];
    r.biome = out[i];
    r.biomeLabel = b.label;
    r.title = (o && o.title) || r.name;
    r.colors = { low: hex(b.low), mid: hex(b.mid), high: hex(b.high) };
    r.ui = b.ui;
    r.prop = b.prop;
    r.shape = b.shape;
  });
}

export const PALETTE = {
  deep: hex("#1d5e8c"),
  sea: hex("#2b86b3"),
  shallow: hex("#5fd0cf"),
  foam: hex("#f2fbf6"),
  sand: hex("#f6d58e"),
  ink: hex("#1b1630"),
  lava: hex("#ff7a2f"),
};

export { hex };
