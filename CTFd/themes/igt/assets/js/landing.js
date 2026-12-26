// The landing's live archipelago: the board's own renderer seen through a low
// perspective camera that drifts and follows the pointer. "Open the map"
// flies the camera up into the exact frame the board opens on, hands that
// frame to the next page (sessionStorage), and the board fades it away once
// its own first frame is up, so the cut never shows.
import { World } from "./map/world3d.js";
import { buildLayout } from "./map/layout.js";
import { loadOverrides, loadKeeperLooks } from "./map/view.js";
import { TILT0, restingView, boardView, flightView, orbit, easeInOut } from "./map/flight.js";

const SWOOP_KEY = "igt.swoop";
const FLY_MS = 1500;

const calm = () =>
  document.documentElement.dataset.calm === "1" || window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// Seven made-up categories for visitors who can't see the board yet.
function demoChallenges() {
  const cats = ["Web", "Pwn", "Crypto", "Reverse", "Forensics", "Misc", "Hardware"];
  const out = [];
  let id = 1;
  cats.forEach((cat, ci) => {
    for (let k = 0; k < 5 + (ci % 2); k++) {
      out.push({
        id,
        name: `${cat} ${k + 1}`,
        category: cat,
        value: 100 + ((id * 37) % 5) * 100,
        solves: 3 + (id % 9),
        solved_by_me: false,
        type: id === 9 || id === 26 ? "hidden" : "standard",
        tags: [],
      });
      id++;
    }
  });
  return out;
}

async function loadBoard(CTFd) {
  try {
    const list = await CTFd.pages.challenges.getChallenges();
    if (Array.isArray(list) && list.length) return { challenges: list, real: true };
  } catch (e) {
    // Not logged in, or the CTF hasn't started: show the demo islands.
  }
  return { challenges: demoChallenges(), real: false };
}

async function loadBloods(CTFd) {
  try {
    const r = await CTFd.fetch("/api/v1/igt/firstbloods", { method: "GET" });
    if (!r.ok) return new Map();
    const body = await r.json();
    return new Map((body.success ? body.data : []).map(b => [Number(b.challenge_id), b]));
  } catch (e) {
    return new Map();
  }
}

class Landing {
  constructor(root, CTFd) {
    this.root = root;
    this.art = root.querySelector(".landing-art");
    this.canvas = root.querySelector(".landing-world");
    this.CTFd = CTFd;
    this.pointer = { x: 0, y: 0, sx: 0, sy: 0 };
    this.visible = true;
    this.flying = null;
  }

  async start() {
    const [{ challenges, real }, overrides] = await Promise.all([loadBoard(this.CTFd), loadOverrides(this.CTFd)]);
    this.real = real;
    this.layout = buildLayout(challenges, real ? overrides : {});
    try {
      this.world = new World(this.canvas);
    } catch (e) {
      console.warn("[landing] WebGL unavailable, keeping the still", e);
      return;
    }
    this.world.build(this.layout);
    const [bloods, looks] = real
      ? await Promise.all([loadBloods(this.CTFd), loadKeeperLooks(this.CTFd)])
      : [new Map(), new Map()];
    this.world.setLooks(looks);
    const me = real ? (window.init.userMode === "teams" ? window.init.teamId : window.init.userId) : null;
    this.world.setSites(this.layout.sites, { bloods, me, dim: new Set() });

    this.resize();
    new ResizeObserver(() => this.resize()).observe(this.art);
    new IntersectionObserver(es => {
      this.visible = es[0].isIntersecting;
      this.kick();
    }).observe(this.art);
    document.addEventListener("visibilitychange", () => this.kick());
    window.addEventListener("pointermove", e => {
      this.pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
      this.pointer.y = (e.clientY / window.innerHeight) * 2 - 1;
      this.kick();
    });

    this.t0 = performance.now();
    this.render(0, true);
    this.root.classList.add("is-live");
    this.bindSwoop();
    this.kick();
  }

  resize() {
    if (this.flying) return;
    const r = this.art.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return;
    this.vw = r.width;
    this.vh = r.height;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (this.vw * this.vh * dpr * dpr > 4.2e6) dpr = Math.sqrt(4.2e6 / (this.vw * this.vh));
    this.dpr = dpr;
    this.world.setSize(this.vw, this.vh, dpr);
    this.frame0 = restingView(this.layout.bounds, this.vw, this.vh);
    this.render(this.now(), true);
  }

  now() {
    return (performance.now() - (this.t0 || 0)) / 1000;
  }

  // The resting camera, alive: a slow sway plus a little pointer parallax.
  liveView(t) {
    const v = { ...this.frame0 };
    if (calm()) return v;
    const p = this.pointer;
    p.sx += (p.x - p.sx) * 0.06;
    p.sy += (p.y - p.sy) * 0.06;
    v.yaw = Math.sin(t * 0.09) * 0.14 + p.sx * 0.08;
    v.tilt = TILT0 + Math.sin(t * 0.13) * 0.025 - p.sy * 0.035;
    return v;
  }

  apply(v) {
    this.world.setOrbit(orbit(v), this.vw, this.vh, this.dpr);
  }

  render(t, still) {
    if (!this.world || !this.frame0) return;
    this.apply(this.flying ? this.flying.view : this.liveView(t));
    this.world.render(t, 1 / 30, still);
  }

  kick() {
    if (this.running) return;
    this.running = true;
    requestAnimationFrame(ts => this.loop(ts));
  }

  loop(ts) {
    const shown = this.visible && !document.hidden;
    if (!shown || (calm() && !this.flying)) {
      this.running = false;
      if (shown) this.render(this.now(), true);
      return;
    }
    // Ambient frames at ~30 fps; the fly-in gets every frame.
    if (this.flying || !this.last || ts - this.last > 31) {
      if (this.flying) this.stepFly(ts);
      this.render(this.now(), false);
      this.last = ts;
    }
    if (this.flying && this.flying.done) return;
    requestAnimationFrame(t2 => this.loop(t2));
  }

  bindSwoop() {
    if (!this.real) return;
    for (const a of this.root.querySelectorAll("[data-swoop]")) {
      a.addEventListener("click", e => {
        if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        if (calm() || window.innerWidth < 900 || this.flying) return;
        e.preventDefault();
        this.fly(a.href);
      });
    }
  }

  fly(href) {
    // Become a full-screen overlay at the top of the page, scrollbar gone,
    // so the last frame has exactly the board's size.
    window.scrollTo(0, 0);
    document.documentElement.classList.add("is-swooping");
    this.root.classList.add("is-flying");
    const from = this.liveView(this.now());
    this.flying = { from, view: from, t0: null, href };
    this.vw = window.innerWidth;
    this.vh = window.innerHeight;
    this.world.setSize(this.vw, this.vh, this.dpr);
    // Re-express the current frame for the new size (same look-at point).
    this.flying.to = boardView(this.layout.bounds, this.vw, this.vh);
    this.kick();
    // Frames stop in a background tab; don't leave the player stranded.
    setTimeout(() => {
      if (!this.flying.done) {
        this.flying.done = true;
        window.location.href = href;
      }
    }, FLY_MS + 1500);
  }

  stepFly(ts) {
    const f = this.flying;
    if (f.t0 == null) f.t0 = ts;
    const p = Math.min(1, (ts - f.t0) / FLY_MS);
    f.view = flightView(f.from, f.to, easeInOut(p));
    if (p >= 1 && !f.done) {
      f.done = true;
      this.handOff();
    }
  }

  // Last frame with the board's own orthographic camera, then go.
  handOff() {
    const f = this.flying;
    const fit = f.to.fit;
    this.world.setView(fit.cx, fit.cy, fit.scale, this.vw, this.vh, this.dpr);
    this.world.render(this.now(), 1 / 30, true);
    try {
      const img = this.canvas.toDataURL("image/jpeg", 0.86);
      sessionStorage.setItem(SWOOP_KEY, JSON.stringify({ img, w: this.vw, h: this.vh, t: Date.now() }));
    } catch (e) {
      // Storage full or blocked: the board just opens the normal way.
    }
    window.location.href = f.href;
  }
}

export function startLanding(CTFd) {
  const root = document.querySelector(".landing");
  if (!root || !root.querySelector(".landing-world")) return;
  // Coming back with the back button: the page may be restored mid-flight.
  window.addEventListener("pageshow", e => {
    if (e.persisted) window.location.reload();
  });
  new Landing(root, CTFd).start();
}

startLanding(window.CTFd);
