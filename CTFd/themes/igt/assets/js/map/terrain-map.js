// The challenge map: a three.js archipelago with real HTML on top for flags'
// hit areas, labels and island names, so text stays crisp and every site is a
// button that works with Tab and screen readers.
//
// Camera: orthographic, fixed tilt. A ground point (x, z) at height h lands on
// screen at  sx = (x - cx) * s + vw/2,  sy = (z - cz) * s * K - h * s * HK + vh/2.

import { buildLayout, coordLabel, GLYPHS, OPEN_GLYPHS, WORLD_W, WORLD_H, hash01 } from "./layout.js";
import { World, K, HK, TILT } from "./world3d.js";
import * as view from "./view.js";
import { easeInOut, orbit } from "./flight.js";

// The island view: a low perspective camera on one island, its heights
// raised, its challenges numbered as checkpoints along a trail.
const ISLAND_TILT = (37 * Math.PI) / 180;
const ISLAND_TAN = Math.tan((17 * Math.PI) / 180);
const ISLAND_YAW = -0.32;
const ISLAND_LIFT = 1.7;
const ISLAND_MS = 1150;
const TINY_TAN = Math.tan((0.15 * Math.PI) / 180);

const mix = (a, b, t) => a + (b - a) * t;

// Blend two camera views, look-at point included (for hops between islands).
function blendView(a, b, e) {
  return {
    cx: mix(a.cx, b.cx, e),
    cz: mix(a.cz, b.cz, e),
    scale: Math.exp(mix(Math.log(a.scale), Math.log(b.scale), e)),
    tilt: mix(a.tilt, b.tilt, e),
    yaw: mix(a.yaw, b.yaw, e),
    tan: mix(a.tan, b.tan, Math.pow(e, a.tan < b.tan ? 0.35 : 1.6)),
    ox: mix(a.ox, b.ox, e),
    oy: mix(a.oy, b.oy, e),
  };
}

const reduceMotion = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
  document.documentElement.dataset.calm === "1";

function el(tag, cls, parent) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (parent) parent.appendChild(e);
  return e;
}

function glyphSvg(name, filled) {
  const d = GLYPHS[name] || GLYPHS.bar;
  const open = OPEN_GLYPHS.has(name);
  return `<svg class="glyph" viewBox="0 0 16 16" aria-hidden="true"><path d="${d}" class="${
    open ? "g-open" : filled ? "g-fill" : "g-line"
  }"/></svg>`;
}
export { glyphSvg };

const flagHeight = s => 34 + (s.v || 0.4) * 20 + 6;

// An island's checkpoints as an uncrossed walk: start at the lowest value,
// go to the nearest unvisited flag, then untangle crossings (2-opt).
function tour(sites) {
  const pts = [...sites].sort((a, b) => (a.value || 0) - (b.value || 0) || a.id - b.id);
  if (pts.length < 3) return pts;
  const path = [pts.shift()];
  while (pts.length) {
    const last = path[path.length - 1];
    let bi = 0;
    let bd = Infinity;
    pts.forEach((p, i) => {
      const d = Math.hypot(p.x - last.x, p.y - last.y);
      if (d < bd) {
        bd = d;
        bi = i;
      }
    });
    path.push(pts.splice(bi, 1)[0]);
  }
  const d = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  for (let pass = 0, better = true; better && pass < 20; pass++) {
    better = false;
    for (let i = 1; i < path.length - 1; i++) {
      for (let j = i + 1; j < path.length; j++) {
        const a = path[i - 1];
        const b = path[i];
        const c = path[j];
        const e = path[j + 1];
        const before = d(a, b) + (e ? d(c, e) : 0);
        const after = d(a, c) + (e ? d(b, e) : 0);
        if (after < before - 1e-6) {
          path.splice(i, j - i + 1, ...path.slice(i, j + 1).reverse());
          better = true;
        }
      }
    }
  }
  return path;
}

export class TerrainMap {
  constructor(root, opts = {}) {
    this.root = root;
    this.onOpen = opts.onOpen || (() => {});
    this.onChange = opts.onChange || (() => {});
    // Arriving from the landing's fly-in: open on the fitted frame, no intro.
    this.skipIntro = !!opts.skipIntro;
    this.layout = null;
    this.signature = "";
    this.query = "";
    this.cam = { cx: WORLD_W / 2, cy: WORLD_H / 2, scale: 0.5 };
    this.target = { ...this.cam };
    this.running = false;
    this.dirty = true;
    this.vw = 0;
    this.vh = 0;
    this.dpr = 1;
    this.t0 = performance.now();
    this.lastT = this.t0;
    this.lastRender = 0;

    this.stage = el("div", "map-stage", root);
    this.stage.tabIndex = 0;
    this.stage.setAttribute("aria-label", "Challenge map. Drag to pan, scroll to zoom, Tab through flags.");
    this.canvas = el("canvas", "map-canvas", this.stage);
    this.roadsSvg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    this.roadsSvg.setAttribute("class", "map-roads");
    this.roadsSvg.setAttribute("aria-hidden", "true");
    this.stage.appendChild(this.roadsSvg);
    this.regionLayer = el("div", "map-regions", this.stage);
    this.regionLayer.setAttribute("aria-hidden", "true");
    this.siteLayer = el("div", "map-sites", this.stage);
    this.siteLayer.setAttribute("role", "list");
    this.island = null;
    this.onIsland = opts.onIsland || (() => {});
    this.islandCard = el("div", "island-card", this.stage);
    this.islandCard.innerHTML =
      '<span class="ic-kicker"></span><span class="ic-name"></span><span class="ic-meta"></span>' +
      '<button type="button" class="ic-back"><span aria-hidden="true">&larr;</span> Back to map</button>';
    this.islandCard.querySelector(".ic-back").addEventListener("click", () => this.leaveIsland());

    try {
      this.world = new World(this.canvas);
      if (this.looks) this.world.setLooks(this.looks);
    } catch (e) {
      console.warn("[map] WebGL unavailable, using flat map", e);
      this.world = null;
      this.stage.classList.add("no-gl");
    }

    this.bind();
    this.escHandler = e => {
      if (e.key !== "Escape" || !this.island || document.body.classList.contains("modal-open")) return;
      if (e.target.closest && e.target.closest("input, textarea")) return;
      this.leaveIsland();
    };
    document.addEventListener("keydown", this.escHandler);
    this.resize();
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(this.stage);
    this.visHandler = () => {
      if (!document.hidden) this.kick();
    };
    document.addEventListener("visibilitychange", this.visHandler);
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => {
        if (this.regionEls) for (const e of this.regionEls.values()) e._w = 0;
        this.kick();
      });
    }
  }

  // ---------- data ----------

  setChallenges(challenges, overrides = {}) {
    const sig = challenges
      .map(c => `${c.id}:${c.category}:${c.type === "hidden" ? 1 : 0}`)
      .sort()
      .join(",");
    const first = !this.layout;
    if (sig !== this.signature) {
      const before = this.layout ? new Map(this.layout.sites.map(s => [s.id, s.solved])) : null;
      this.signature = sig;
      this.layout = buildLayout(challenges, overrides);
      if (this.world) {
        const t = performance.now();
        this.world.build(this.layout);
        this.buildMs = Math.round(performance.now() - t);
      } else {
        for (const r of this.layout.regions) r.R = r.reach;
      }
      this.buildDom();
      if (before) for (const s of this.layout.sites) if (before.get(s.id) === false && s.solved) this.ripple(s.id, 1);
    } else {
      const fresh = new Map(challenges.map(c => [c.id, c]));
      for (const r of this.layout.regions) r.solved = 0;
      for (const s of this.layout.sites) {
        const c = fresh.get(s.id);
        if (!c) continue;
        const was = s.solved;
        s.solved = !!c.solved_by_me;
        s.solves = c.solves;
        s.value = c.value;
        s.name = c.name;
        if (s.region && !s.locked && s.solved) s.region.solved += 1;
        if (!was && s.solved) this.ripple(s.id, 1);
      }
      this.updateDom();
    }
    if (first && this.vw > 2) {
      this.fit(true);
      this.fitted = true;
    }
    this.onChange(this.layout);
    this.kick();
    return this.layout;
  }

  buildDom() {
    this.siteLayer.textContent = "";
    this.regionLayer.textContent = "";
    this.siteEls = new Map();
    this.regionEls = new Map();

    for (const r of this.layout.regions) {
      const e = el("div", "region-label", this.regionLayer);
      e.style.setProperty("--tint", r.ui);
      e.innerHTML = `<span class="rl-kicker"></span><span class="rl-name"></span><span class="rl-meta"></span>`;
      e.querySelector(".rl-name").textContent = r.title || r.name;
      e.querySelector(".rl-kicker").textContent = r.title && r.title !== r.name ? r.name : r.biomeLabel || "";
      this.regionEls.set(r.name, e);
    }

    // Checkpoint numbers: a tidy walk over each island from its easiest flag.
    for (const r of this.layout.regions) {
      tour(this.layout.sites.filter(s => s.region === r)).forEach((s, i) => (s.step = i + 1));
    }
    const order = [...this.layout.sites].sort((a, b) => {
      const ra = a.region ? a.region.index : 99;
      const rb = b.region ? b.region.index : 99;
      return ra - rb || (a.step || 0) - (b.step || 0) || a.id - b.id;
    });
    for (const s of order) {
      const b = el("button", "site", this.siteLayer);
      b.type = "button";
      b.setAttribute("role", "listitem");
      b.dataset.id = s.id;
      b.innerHTML = `<span class="site-hit"><span class="site-mark"></span></span><span class="site-label"><span class="site-step"></span><span class="site-name"></span><span class="site-pts"></span><span class="site-holder"></span></span>`;
      b.addEventListener("click", e => {
        e.stopPropagation();
        if (s.locked || s.anon) {
          this.flash(b);
          return;
        }
        this.onOpen(s.id);
      });
      b.addEventListener("pointerenter", () => this.setHover(s));
      b.addEventListener("pointerleave", () => this.setHover(null));
      b.addEventListener("focus", () => {
        this.setHover(s);
        this.ensureVisible(s);
      });
      b.addEventListener("blur", () => this.setHover(null));
      b.addEventListener("keydown", e => this.siteKey(e, s));
      this.siteEls.set(s.id, b);
    }
    this.updateDom();
  }

  updateDom() {
    const q = this.query.trim().toLowerCase();
    for (const s of this.layout.sites) {
      const b = this.siteEls.get(s.id);
      if (!b) continue;
      b.querySelector(".site-name").textContent = s.anon ? "Uncharted" : s.name;
      b.querySelector(".site-step").textContent = String(s.step || "");
      b.querySelector(".site-pts").textContent = s.anon ? "" : String(s.value);
      b.classList.toggle("is-solved", s.solved);
      b.classList.toggle("is-locked", s.locked && !s.anon);
      b.classList.toggle("is-anon", s.anon);
      const hit =
        !q ||
        (!s.anon &&
          (s.name.toLowerCase().includes(q) ||
            (s.category || "").toLowerCase().includes(q) ||
            s.tags.some(t => String(t.value || t).toLowerCase().includes(q))));
      b.classList.toggle("is-dim", !hit);
      s.match = hit;
      const state = s.anon
        ? "uncharted, locked"
        : `${s.category}, ${s.value} points, ${s.solved ? "captured" : s.locked ? "locked" : "open"}${
            s.solves != null ? `, ${s.solves} solves` : ""
          }`;
      b._label = `${s.anon ? "Uncharted site" : s.name}, ${state}`;
      b.setAttribute("aria-label", b._label);
      if (s.region) b.style.setProperty("--tint", s.region.ui);
    }
    for (const r of this.layout.regions) {
      const e = this.regionEls.get(r.name);
      e.querySelector(".rl-meta").textContent = `${r.solved}/${r.total}`;
      e.classList.toggle("is-complete", r.total > 0 && r.solved === r.total);
    }
    this.paintBloods();
    this.updateIslandCard();
    this.place();
  }

  // Flags in the 3D world follow the same state as the buttons.
  syncWorld() {
    if (!this.world || !this.layout) return;
    const me = window.init.userMode === "teams" ? window.init.teamId : window.init.userId;
    const dim = new Set(this.layout.sites.filter(s => s.match === false).map(s => s.id));
    this.world.setSites(this.layout.sites, { bloods: this.bloods, me, dim });
    this.kick();
  }

  // ---------- first blood ----------

  // Captains' keeper choices (Map of account id to look).
  setKeeperLooks(looks) {
    this.looks = looks;
    if (this.world) {
      this.world.setLooks(looks);
      this.kick();
    }
  }

  setFirstBloods(list) {
    this.bloods = new Map((list || []).map(b => [Number(b.challenge_id), b]));
    this.paintBloods();
  }

  addFirstBlood(b) {
    if (!this.bloods) this.bloods = new Map();
    const id = Number(b.challenge_id);
    if (this.bloods.has(id)) return;
    this.bloods.set(id, b);
    this.paintBloods();
    this.ripple(id, 2);
  }

  paintBloods() {
    if (!this.siteEls) return;
    const me = window.init.userMode === "teams" ? window.init.teamId : window.init.userId;
    for (const [id, b] of this.siteEls) {
      const blood = this.bloods && this.bloods.get(id);
      b.classList.toggle("has-blood", !!blood);
      b.classList.toggle("blood-mine", !!blood && me != null && Number(blood.account_id) === Number(me));
      b.setAttribute("aria-label", blood ? `${b._label}, first blood by ${blood.name}` : b._label || "");
      const holder = b.querySelector(".site-holder");
      if (holder) holder.textContent = blood ? blood.name : "";
    }
    this.syncWorld();
  }

  setQuery(q) {
    this.query = q || "";
    if (!this.layout) return [];
    this.updateDom();
    return this.layout.sites.filter(s => s.match && !s.anon);
  }

  // ---------- effects ----------

  ripple(id, kind = 1) {
    const s = this.layout && this.layout.byId.get(id);
    if (!s || reduceMotion() || !this.world) return;
    this.world.burst(s, kind);
    this.kick();
  }

  flash(b) {
    b.classList.remove("is-denied");
    void b.offsetWidth;
    b.classList.add("is-denied");
  }

  setHover(s) {
    this.hoverSite = s;
    if (this.world) this.world.setHover(s ? s.id : null);
    this.kick();
  }

  // ---------- camera ----------

  // Framing lives in view.js so the landing can fly into the same frame.
  insets() {
    return view.insets(this.vw);
  }

  fitBox() {
    return view.fitBox(this.layout && this.layout.bounds);
  }

  fitScale() {
    return view.fitScale(this.layout && this.layout.bounds, this.vw, this.vh);
  }

  clampTarget() {
    const fs = this.fitScale();
    this.target.scale = Math.min(Math.max(this.target.scale, fs * 0.8), Math.max(fs * 6, 2.6));
    const mx = WORLD_W * 0.12;
    const my = WORLD_H * 0.12;
    this.target.cx = Math.min(Math.max(this.target.cx, -mx), WORLD_W + mx);
    this.target.cy = Math.min(Math.max(this.target.cy, -my), WORLD_H + my);
  }

  fit(intro) {
    if (this.island && !intro) return this.leaveIsland();
    if (intro && this.skipIntro) {
      intro = false;
      this.skipIntro = false;
      this.cam = { ...view.fitView(this.layout && this.layout.bounds, this.vw, this.vh) };
    }
    this.target = view.fitView(this.layout && this.layout.bounds, this.vw, this.vh);
    // Until the player moves, a resize fits again for the new size.
    this.userMoved = false;
    if (intro && !reduceMotion()) {
      const t = this.target;
      this.cam = { cx: t.cx + 60, cy: t.cy + 160, scale: t.scale * 0.62 };
    } else if (intro) {
      this.cam = { ...this.target };
    }
    this.kick();
  }

  flyTo(x, y, scale) {
    this.userMoved = true;
    this.target = { cx: x, cy: y, scale: scale || this.target.scale };
    this.clampTarget();
    if (reduceMotion()) this.cam = { ...this.target };
    this.kick();
  }

  flyToRegion(name) {
    const r = this.layout && this.layout.regions.find(r => r.name === name);
    if (!r) return;
    if (this.world) return this.enterIsland(r);
    const R = r.R || r.reach;
    const s = Math.min(this.vw / (R * 2.7), this.vh / (R * 2.7 * K + 80 * HK));
    this.flyTo(r.x, r.y - 20, Math.max(s, this.fitScale() * 1.4));
  }

  flyToSite(id) {
    const s = this.layout && this.layout.byId.get(id);
    if (!s) return;
    if (this.island) {
      if (s.region && s.region !== this.island.r) this.enterIsland(s.region);
      const b = this.siteEls.get(id);
      if (b) b.focus({ preventScroll: true });
      return;
    }
    this.flyTo(s.x, s.y - 18, Math.max(this.target.scale, this.fitScale() * 2.2));
    const b = this.siteEls.get(id);
    if (b) b.focus({ preventScroll: true });
  }

  toWorld(px, py, c = this.target) {
    return [(px - this.vw / 2) / c.scale + c.cx, (py - this.vh / 2) / (c.scale * K) + c.cy];
  }

  zoomBy(f, sx, sy) {
    const px = sx == null ? this.vw / 2 : sx;
    const py = sy == null ? this.vh / 2 : sy;
    if (this.island) {
      const u = this.island.user;
      u.zoom = Math.min(2.6, Math.max(0.6, u.zoom * f));
      this.kick();
      return;
    }
    const [wx, wy] = this.toWorld(px, py);
    this.userMoved = true;
    this.target.scale *= f;
    this.clampTarget();
    this.target.cx = wx - (px - this.vw / 2) / this.target.scale;
    this.target.cy = wy - (py - this.vh / 2) / (this.target.scale * K);
    this.clampTarget();
    this.kick();
  }

  ensureVisible(s) {
    if (this.island) return;
    const [x, y] = this.project(s.x, s.y, this.target, s.h);
    const m = 90;
    if (x < m || y < m || x > this.vw - m || y > this.vh - m) this.flyTo(s.x, s.y);
  }

  // h: ground height; top: a rigid height above the ground (a flag's top).
  project(wx, wy, c = this.cam, h = 0, top = 0) {
    // In the island view everything goes through the perspective camera.
    if (this.island && this.world && c === this.cam) return this.world.screen(wx, h || 0, wy, this.vw, this.vh, top);
    return [
      (wx - c.cx) * c.scale + this.vw / 2,
      (wy - c.cy) * c.scale * K - ((h || 0) + top) * c.scale * HK + this.vh / 2,
    ];
  }

  // ---------- input ----------

  bind() {
    const st = this.stage;
    const pointers = new Map();
    let last = null;
    let pinch = null;
    let travel = 0;

    st.addEventListener("pointerdown", e => {
      if (e.target.closest(".site")) return;
      if (e.target.closest(".island-card")) return;
      st.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, [e.clientX, e.clientY]);
      last = [e.clientX, e.clientY];
      travel = 0;
      st.classList.add("is-dragging");
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        pinch = Math.hypot(a[0] - b[0], a[1] - b[1]);
      }
    });
    st.addEventListener("pointermove", e => {
      const rect = st.getBoundingClientRect();
      if (this.onPointer) this.onPointer(coordLabel(...this.toWorld(e.clientX - rect.left, e.clientY - rect.top, this.cam)));
      if (!pointers.has(e.pointerId)) return;
      pointers.set(e.pointerId, [e.clientX, e.clientY]);
      if (pointers.size === 2 && pinch) {
        const [a, b] = [...pointers.values()];
        const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
        this.zoomBy(d / pinch, (a[0] + b[0]) / 2 - rect.left, (a[1] + b[1]) / 2 - rect.top);
        pinch = d;
        return;
      }
      const dx = e.clientX - last[0];
      const dy = e.clientY - last[1];
      last = [e.clientX, e.clientY];
      travel += Math.abs(dx) + Math.abs(dy);
      if (this.island) {
        // Drag turns the island and tips the camera.
        const u = this.island.user;
        u.yaw -= dx * 0.006;
        u.tilt = Math.min(0.42, Math.max(-0.3, u.tilt + dy * 0.004));
        u.shift = 0;
        this.kick();
        return;
      }
      if (dx || dy) this.userMoved = true;
      this.target.cx -= dx / this.target.scale;
      this.target.cy -= dy / (this.target.scale * K);
      this.cam.cx -= dx / this.cam.scale;
      this.cam.cy -= dy / (this.cam.scale * K);
      this.clampTarget();
      this.kick();
    });
    const up = e => {
      const wasDown = pointers.has(e.pointerId);
      if (wasDown && pointers.size === 1 && travel < 6 && e.type === "pointerup") {
        const rect = st.getBoundingClientRect();
        this.clickAt(e.clientX - rect.left, e.clientY - rect.top);
      }
      pointers.delete(e.pointerId);
      if (pointers.size < 2) pinch = null;
      if (pointers.size === 0) st.classList.remove("is-dragging");
    };
    st.addEventListener("pointerup", up);
    st.addEventListener("pointercancel", up);
    st.addEventListener(
      "wheel",
      e => {
        e.preventDefault();
        const rect = st.getBoundingClientRect();
        const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
        this.zoomBy(Math.exp(-dy * 0.0016), e.clientX - rect.left, e.clientY - rect.top);
      },
      { passive: false },
    );
    st.addEventListener("dblclick", e => {
      if (e.target.closest(".site") || this.island) return;
      const rect = st.getBoundingClientRect();
      this.zoomBy(1.8, e.clientX - rect.left, e.clientY - rect.top);
    });
    st.addEventListener("keydown", e => {
      if (e.target !== st) return;
      const step = 80 / this.target.scale;
      const k = e.key;
      if (this.island) {
        const u = this.island.user;
        if (k === "Escape" || k === "0") this.leaveIsland();
        else if (k === "ArrowLeft" || k === "a" || k === "A") u.yaw += 0.25;
        else if (k === "ArrowRight" || k === "d" || k === "D") u.yaw -= 0.25;
        else if (k === "+" || k === "=") return this.zoomBy(1.25);
        else if (k === "-" || k === "_") return this.zoomBy(1 / 1.25);
        else return;
        e.preventDefault();
        this.kick();
        return;
      }
      this.userMoved = true;
      if (k === "ArrowLeft" || k === "a" || k === "A") this.target.cx -= step;
      else if (k === "ArrowRight" || k === "d" || k === "D") this.target.cx += step;
      else if (k === "ArrowUp" || k === "w" || k === "W") this.target.cy -= step / K;
      else if (k === "ArrowDown" || k === "s" || k === "S") this.target.cy += step / K;
      else if (k === "+" || k === "=") return this.zoomBy(1.4);
      else if (k === "-" || k === "_") return this.zoomBy(1 / 1.4);
      else if (k === "0") return this.fit();
      else return;
      e.preventDefault();
      this.clampTarget();
      this.kick();
    });
  }

  // Arrow keys on a site jump to the nearest site in that direction.
  siteKey(e, s) {
    const dirs = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const d = dirs[e.key];
    if (!d) return;
    e.preventDefault();
    let best = null;
    let bestScore = Infinity;
    for (const o of this.layout.sites) {
      if (o === s) continue;
      const vx = o.x - s.x;
      const vy = o.y - s.y;
      const along = vx * d[0] + vy * d[1];
      if (along <= 4) continue;
      const across = Math.abs(vx * d[1] - vy * d[0]);
      const score = along + across * 2.2;
      if (score < bestScore) {
        bestScore = score;
        best = o;
      }
    }
    if (best) this.siteEls.get(best.id).focus({ preventScroll: true });
  }

  // ---------- frame ----------

  resize() {
    const r = this.stage.getBoundingClientRect();
    // Hidden (list view): keep the last real size.
    if (r.width < 2 || r.height < 2) return;
    this.vw = r.width;
    this.vh = r.height;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (this.vw * this.vh * dpr * dpr > 4.2e6) dpr = Math.sqrt(4.2e6 / (this.vw * this.vh));
    this.dpr = dpr;
    if (this.world) this.world.setSize(this.vw, this.vh, dpr);
    if (this.layout && !this.fitted) {
      this.fit(true);
      this.fitted = true;
    } else if (this.layout) {
      // Untouched since the last fit (a rotated phone, a window snapped to
      // half screen, the HUD settling): fit again for the new size.
      if (!this.userMoved) this.fit();
      else this.clampTarget();
    }
    this.kick();
  }

  // Keep the opened site visible to the left of the challenge drawer.
  revealBeside(id, inset) {
    const s = this.layout && this.layout.byId.get(id);
    if (!s || this.vw - inset < 240) return;
    if (this.island) {
      // Slide the island left of the drawer.
      this.island.user.shift = -inset / 2;
      this.kick();
      return;
    }
    const [x, y] = this.project(s.x, s.y, this.target, s.h);
    const room = this.vw - inset;
    if (x > 70 && x < room - 70 && y > 90 && y < this.vh - 60) return;
    this.flyTo(s.x + (this.vw / 2 - room / 2) / this.target.scale, s.y - 18);
  }

  // The drawer closed: an island slides back to the middle.
  releaseBeside() {
    if (this.island && this.island.user.shift) {
      this.island.user.shift = 0;
      this.kick();
    }
  }

  now() {
    return (performance.now() - this.t0) / 1000;
  }

  visible() {
    return this.vw > 2 && this.stage.offsetParent !== null && !document.hidden;
  }

  kick() {
    this.dirty = true;
    if (this.running || document.hidden) return;
    this.running = true;
    this.lastT = performance.now();
    requestAnimationFrame(t => this.frame(t));
  }

  frame(t) {
    if (this.destroyed) return;
    const dt = Math.min(0.05, (t - this.lastT) / 1000);
    this.lastT = t;
    let active = false;

    const still = reduceMotion();
    const k = still ? 1 : 1 - Math.exp(-dt * 8);
    for (const key of ["cx", "cy", "scale"]) {
      const diff = this.target[key] - this.cam[key];
      const eps = key === "scale" ? 1e-4 : 0.05;
      if (Math.abs(diff) > eps) {
        this.cam[key] += diff * k;
        active = true;
      } else this.cam[key] = this.target[key];
    }

    if (this.island && this.stepIsland(t, dt, still)) active = true;

    const shown = this.visible();
    // The sea and flags move on their own; idle frames run at about 30 fps.
    const ambient = shown && !!this.world && !still;
    let busy = false;
    if (shown && (active || this.dirty || this.busy || (ambient && t - this.lastRender > 31))) {
      // Camera first: the overlay projects through it.
      if (this.world && this.layout) {
        if (this.island) {
          const I = this.island;
          const f = I.focusR || I.r;
          this.world.setOrbit(orbit(I.view), this.vw, this.vh, this.dpr);
          this.world.setFocus(f.x, f.y, f.R || f.reach, ISLAND_LIFT, I.k);
        } else {
          const c = this.cam;
          this.world.setView(c.cx, c.cy, c.scale, this.vw, this.vh, this.dpr);
          this.world.setFocus(0, 0, 1, 1, 0);
        }
      }
      this.place();
      if (this.world && this.layout) {
        busy = this.world.render(still ? 0 : this.now(), Math.max(dt, t - this.lastRender > 200 ? 0.05 : dt), still);
      }
      this.lastRender = t;
      this.dirty = false;
    }
    this.busy = busy;

    if ((active || busy || ambient || this.dirty) && shown) requestAnimationFrame(t2 => this.frame(t2));
    else this.running = false;
  }

  place() {
    if (!this.layout || !this.siteEls) return;
    const c = this.cam;
    const fs = this.fitScale();
    const zoom = c.scale / fs;
    const isl = this.island;
    const level = isl ? "near" : zoom < 1.3 ? "far" : zoom < 2.4 ? "mid" : "near";
    if (this.stage.dataset.zoom !== level) this.stage.dataset.zoom = level;

    const placed = [];
    const order = [...this.layout.sites].sort(
      (a, b) =>
        (b === this.hoverSite) - (a === this.hoverSite) ||
        (a.solved - b.solved) ||
        (b.value || 0) - (a.value || 0),
    );
    const hs = c.scale * HK;
    for (const s of order) {
      const b = this.siteEls.get(s.id);
      const [x, y] = this.project(s.x, s.y, c, s.h);
      const fh = isl ? Math.max(14, y - this.project(s.x, s.y, c, s.h, flagHeight(s))[1]) : Math.max(14, flagHeight(s) * hs);
      const off =
        (isl && s.region !== isl.r) || x < -80 || y < -80 || x > this.vw + 80 || y > this.vh + 120;
      b.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
      if (Math.abs((b._fh || 0) - fh) > 0.5) {
        b.style.setProperty("--fh", `${fh.toFixed(1)}px`);
        b._fh = fh;
      }
      b.classList.toggle("is-off", off);
      let showLabel = false;
      // On an island every checkpoint keeps its label.
      if (isl) showLabel = !off;
      else if (!off && level !== "far" && !s.anon && !s.locked) {
        const w = 34 + (s.name.length + String(s.value).length) * 8;
        const rect = [x + 6, y - fh - 16, x + 6 + w, y - fh + 16];
        showLabel = placed.every(p => rect[2] < p[0] || rect[0] > p[2] || rect[3] < p[1] || rect[1] > p[3]);
        if (showLabel) placed.push(rect);
      }
      b.classList.toggle("label-on", showLabel || s === this.hoverSite);
    }

    if (isl) this.drawTrail(isl.r);
    else {
      this.placeRegionLabels();
      this.drawRoads();
    }
  }

  // Island names try the shore below, the shore above, then the sides, and
  // keep the spot that covers the fewest flags and no other island's name.
  placeRegionLabels() {
    const c = this.cam;
    const pts = this.layout.sites.map(s => {
      const [x, y] = this.project(s.x, s.y, c, s.h);
      return [x, y - flagHeight(s) * c.scale * HK * 0.6];
    });
    const taken = [];
    for (const r of this.layout.regions) {
      const e = this.regionEls.get(r.name);
      if (!e._w) {
        e._w = e.offsetWidth || 160;
        e._h = e.offsetHeight || 40;
      }
      const w = e._w;
      const h = e._h;
      const R = r.R || r.reach;
      // Spots on the island itself come first, so a name never reads as
      // belonging to the neighbour; the shores are the fallback.
      const at = (dz, lift = 0) => {
        const [x, y] = this.project(r.x, r.y + R * dz, c, 0);
        return [x - w / 2, y - h / 2 - lift];
      };
      const peakPx = (r.peak || 30) * c.scale * HK;
      const candidates = [
        at(0.5, peakPx * 0.1),
        at(0.15, peakPx * 0.45),
        at(0.8),
        at(-0.4, peakPx * 0.6),
        at(1.02),
        at(-0.95, peakPx * 0.4),
      ];
      let best = candidates[0];
      let bestScore = Infinity;
      candidates.forEach(([x, y], i) => {
        let score = i * 1.2;
        for (const [px, py] of pts) {
          if (px > x - 14 && px < x + w + 14 && py > y - 14 && py < y + h + 14) score += 4;
        }
        for (const t of taken) {
          if (!(x + w < t[0] || x > t[2] || y + h < t[1] || y > t[3])) score += 20;
        }
        if (x < 0 || y < 60 || x + w > this.vw || y + h > this.vh) score += 3;
        if (score < bestScore) {
          bestScore = score;
          best = [x, y];
        }
      });
      taken.push([best[0], best[1], best[0] + w, best[1] + h]);
      e._box = [best[0], best[1], best[0] + w, best[1] + h];
      e.style.transform = `translate3d(${best[0].toFixed(1)}px, ${best[1].toFixed(1)}px, 0) rotate(-2deg)`;
    }
  }

  // ---------- island view ----------

  // The overview camera said as a (near-orthographic) orbit around (cx, cz).
  orthoOrbit(cx, cz) {
    const c = this.cam;
    return { cx, cz, scale: c.scale, tilt: TILT, yaw: 0, tan: TINY_TAN, ox: (cx - c.cx) * c.scale, oy: (cz - c.cy) * c.scale * K };
  }

  // Where the camera rests on an island: low, turned a little, the island
  // filling the space the HUD leaves.
  islandView(r) {
    const R = r.R || r.reach;
    const peak = (r.peak || 30) * ISLAND_LIFT;
    const wide = this.vw >= 900;
    const top = wide ? 150 : 180;
    const bottom = wide ? 120 : 140;
    const w = this.vw * (wide ? 0.56 : 0.92);
    const h = this.vh - top - bottom;
    // Perspective makes the near shore bigger than the fit: leave it room.
    const scale = 0.92 * Math.min(w / (2.3 * R), h / (2.3 * R * Math.sin(ISLAND_TILT) + peak * Math.cos(ISLAND_TILT)));
    return {
      cx: r.x,
      cz: r.y,
      scale,
      tilt: ISLAND_TILT,
      yaw: ISLAND_YAW,
      tan: ISLAND_TAN,
      ox: wide && this.vw > 1300 ? 100 : 0,
      oy: (top - bottom) / 2 + peak * scale * Math.cos(ISLAND_TILT) * 0.35,
    };
  }

  enterIsland(r) {
    if (!this.world || !r) return;
    if (this.island && this.island.r === r && !this.island.leaving) return;
    const now = performance.now();
    const prev = this.island;
    const from = prev ? { ...prev.view } : this.orthoOrbit(r.x, r.y);
    this.island = {
      r,
      view: from,
      k: prev ? prev.k : 0,
      focusR: prev ? prev.focusR : r,
      user: { yaw: 0, tilt: 0, zoom: 1, shift: 0 },
      // A hop sinks the old island while the camera travels, then raises the new one.
      anim: { from, to: this.islandView(r), k0: prev ? prev.k : 0, k1: 1, prevR: prev ? prev.focusR : null, t0: now, ms: reduceMotion() ? 0 : ISLAND_MS },
    };
    this.stage.classList.add("is-island");
    this.updateIslandCard();
    this.onIsland(r);
    this.dirty = true;
    this.kick();
  }

  leaveIsland() {
    const I = this.island;
    if (!I || I.leaving) return;
    I.leaving = true;
    this.stage.classList.remove("is-island");
    I.anim = {
      from: { ...I.view },
      to: this.orthoOrbit(I.view.cx, I.view.cz),
      k0: I.k,
      k1: 0,
      prevR: null,
      t0: performance.now(),
      ms: reduceMotion() ? 0 : ISLAND_MS * 0.85,
      done: () => {
        this.island = null;
        this.onIsland(null);
        this.dirty = true;
        this.kick();
      },
    };
    this.onIsland(null);
    this.kick();
  }

  // Advance the island camera; true while it is still moving.
  stepIsland(t, dt, still) {
    const I = this.island;
    if (I.anim) {
      const a = I.anim;
      const p = a.ms ? Math.min(1, (performance.now() - a.t0) / a.ms) : 1;
      const e = easeInOut(p);
      I.view = blendView(a.from, a.to, e);
      if (a.prevR && a.prevR !== I.r) {
        I.focusR = e < 0.5 ? a.prevR : I.r;
        I.k = e < 0.5 ? a.k0 * (1 - e * 2) : (e - 0.5) * 2;
      } else {
        I.focusR = I.r;
        I.k = mix(a.k0, a.k1, e);
      }
      if (p >= 1) {
        I.anim = null;
        if (a.done) a.done();
      }
      return true;
    }
    const base = this.islandView(I.r);
    const u = I.user;
    const sway = still ? 0 : Math.sin(this.now() * 0.22) * 0.03;
    const goal = {
      ...base,
      yaw: base.yaw + u.yaw + sway,
      tilt: base.tilt + u.tilt,
      scale: base.scale * u.zoom,
      ox: base.ox + u.shift,
    };
    const k = still ? 1 : 1 - Math.exp(-dt * 9);
    let moving = false;
    for (const key of ["cx", "cz", "scale", "tilt", "yaw", "tan", "ox", "oy"]) {
      const d = goal[key] - I.view[key];
      if (Math.abs(d) > (key === "scale" ? 1e-5 : 1e-3)) {
        I.view[key] += d * k;
        moving = true;
      } else I.view[key] = goal[key];
    }
    return moving || !still;
  }

  // The island whose shore contains a sea-level point, if any.
  regionAt(x, z) {
    let best = null;
    let bestD = Infinity;
    for (const r of this.layout.regions) {
      const R = r.R || r.reach;
      const d = Math.hypot(x - r.x, z - r.y) / R;
      if (d < 1.02 && d < bestD) {
        best = r;
        bestD = d;
      }
    }
    return best;
  }

  // A click (no drag) on the stage: an island ribbon or an island dives in;
  // in the island view another island hops there and open sea goes back.
  clickAt(px, py) {
    if (!this.layout || !this.world) return;
    if (!this.island) {
      for (const [name, e] of this.regionEls || []) {
        const b = e._box;
        if (b && px >= b[0] && px <= b[2] && py >= b[1] && py <= b[3]) {
          return this.enterIsland(this.layout.regions.find(r => r.name === name));
        }
      }
      const [x, z] = this.toWorld(px, py, this.cam);
      const r = this.regionAt(x, z);
      if (r) this.enterIsland(r);
      return;
    }
    if (this.island.anim) return;
    const hit = this.world.pick(px, py, this.vw, this.vh);
    const r = hit && this.regionAt(hit[0], hit[1]);
    if (!r) this.leaveIsland();
    else if (r !== this.island.r) this.enterIsland(r);
  }

  updateIslandCard() {
    const I = this.island;
    if (!I) return;
    const r = I.r;
    const sites = this.layout.sites.filter(s => s.region === r);
    const solved = sites.filter(s => s.solved).length;
    const c = this.islandCard;
    c.style.setProperty("--tint", r.ui);
    c.querySelector(".ic-kicker").textContent = r.title && r.title !== r.name ? r.name : r.biomeLabel || "";
    c.querySelector(".ic-name").textContent = r.title || r.name;
    c.querySelector(".ic-meta").textContent = `${solved} / ${sites.length} captured`;
  }

  // The island's checkpoints in order (as numbered), joined by a trail that
  // follows the ground; legs up to a captured checkpoint are drawn done.
  drawTrail(r) {
    const sites = this.layout.sites.filter(s => s.region === r).sort((a, b) => (a.step || 0) - (b.step || 0));
    let todo = "";
    let done = "";
    const N = 22;
    for (let i = 0; i + 1 < sites.length; i++) {
      const a = sites[i];
      const b = sites[i + 1];
      const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      const bend = (hash01(a.id * 31 + b.id) - 0.5) * 0.5 * len;
      const mx = (a.x + b.x) / 2 + (-(b.y - a.y) / len) * bend;
      const mz = (a.y + b.y) / 2 + ((b.x - a.x) / len) * bend;
      let d = "";
      for (let j = 0; j <= N; j++) {
        const t = j / N;
        const x = (1 - t) * (1 - t) * a.x + 2 * (1 - t) * t * mx + t * t * b.x;
        const z = (1 - t) * (1 - t) * a.y + 2 * (1 - t) * t * mz + t * t * b.y;
        const [sx, sy] = this.project(x, z, this.cam, this.world.heightAt(x, z), 1.5);
        d += `${j ? "L" : "M"}${sx.toFixed(1)} ${sy.toFixed(1)}`;
      }
      if (b.solved) done += d;
      else todo += d;
    }
    this.roadsSvg.innerHTML =
      `<path class="trail-ink" d="${todo}${done}"/><path class="trail" d="${todo}"/><path class="trail-done" d="${done}"/>`;
  }

  // Sea routes between linked sites (from map.json).
  drawRoads() {
    const roads = this.layout.roads;
    if (!roads.length) {
      if (this.roadsSvg.innerHTML) this.roadsSvg.innerHTML = "";
      return;
    }
    let d = "";
    for (const [a, b] of roads) {
      const [x1, y1] = this.project(a.x, a.y, this.cam, a.h);
      const [x2, y2] = this.project(b.x, b.y, this.cam, b.h);
      const mx = (x1 + x2) / 2;
      const my = (y1 + y2) / 2;
      const len = Math.hypot(x2 - x1, y2 - y1) || 1;
      const bend = (hash01(a.id * 31 + b.id) - 0.5) * 0.35 * len;
      const cx = mx + (-(y2 - y1) / len) * bend;
      const cy = my + ((x2 - x1) / len) * bend;
      d += `M${x1.toFixed(1)} ${y1.toFixed(1)}Q${cx.toFixed(1)} ${cy.toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}`;
    }
    this.roadsSvg.innerHTML = `<path d="${d}"/>`;
  }

  destroy() {
    this.destroyed = true;
    this.ro.disconnect();
    document.removeEventListener("visibilitychange", this.visHandler);
    document.removeEventListener("keydown", this.escHandler);
    if (this.world) this.world.dispose();
    this.root.textContent = "";
  }
}

export { coordLabel };
