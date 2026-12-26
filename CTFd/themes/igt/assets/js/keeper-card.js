// The keeper card on team and player pages: a live preview of the account's
// first-blood keeper and, for the captain (or the player in users mode), the
// parts to pick from. Saves to /api/v1/igt/keepers/me (CTFd/plugins/igt_keepers).
import * as THREE from "three";
import { World, part, kit } from "./map/world3d.js";
import {
  keeperLook,
  autoLook,
  keeperGeometry,
  lookKey,
  POLE_X,
  BODIES,
  HATS,
  EYES,
  EXTRAS,
  OUTFITS,
  SKINS,
  ODD_SKINS,
} from "./map/keeper.js";

const calm = () =>
  document.documentElement.dataset.calm === "1" || window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const NAMES = {
  bean: "Bean", barrel: "Barrel", round: "Round",
  cap: "Cap", beanie: "Beanie", straw: "Straw hat", bandana: "Bandana", ears: "Ears", crown: "Crown",
  antenna: "Antenna", horns: "Horns", sprout: "Sprout", bare: "Hair",
  dots: "Dots", goggles: "Goggles", visor: "Visor", happy: "Happy",
  scarf: "Scarf", backpack: "Backpack", cape: "Cape", none: "Nothing",
};
const COLOURS = {
  "#ff3b4e": "Red", "#62d3d0": "Lagoon", "#ffc93c": "Sun", "#86d45c": "Leaf", "#8c7bff": "Violet",
  "#ff8a3d": "Orange", "#4aa3ff": "Sky", "#ff7eb6": "Pink", "#2ec4a6": "Jade", "#c45bd9": "Orchid",
  "#ffe3cc": "Light", "#f5c9a2": "Fair", "#dfa377": "Tan", "#b9784f": "Brown", "#8a5235": "Deep brown",
  "#61402c": "Dark", "#b9ecc9": "Mint", "#d7c8ff": "Lilac", "#9fe3f0": "Ice",
};
const named = list => list.map(value => ({ value, label: NAMES[value] || COLOURS[value] || value }));

const GROUPS = [
  { key: "hat", label: "Hat", options: named(HATS) },
  { key: "eyes", label: "Face", options: named(EYES) },
  { key: "body", label: "Body", options: named(BODIES) },
  { key: "extra", label: "Extra", options: named(EXTRAS) },
  { key: "outfit", label: "Outfit", swatch: true, options: named(OUTFITS) },
  { key: "accent", label: "Accent", swatch: true, options: named(OUTFITS) },
  { key: "skin", label: "Skin", swatch: true, options: named([...SKINS, ...ODD_SKINS]) },
  { key: "wave", label: "Pose", options: [{ value: true, label: "Waving" }, { value: false, label: "At ease" }] },
];

// The keeper on a little sand disc beside its pole, turning slowly.
class KeeperStage {
  constructor(canvas) {
    this.canvas = canvas;
    this.world = new World(canvas);
    this.world.renderer.setClearColor(new THREE.Color("#fbe9c4"), 1);
    this.scene = new THREE.Scene();
    this.turn = new THREE.Group();
    this.scene.add(this.turn);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(13, 32), new THREE.MeshBasicMaterial({ color: "#f2dcaa" }));
    disc.rotation.x = -Math.PI / 2;
    disc.position.set(POLE_X / 2, 0.02, 0);
    this.turn.add(disc);
    const pole = kit([
      part(new THREE.CylinderGeometry(0.7, 0.7, 30, 6), "#3b2a35", { x: POLE_X, y: 15 }),
      part(new THREE.IcosahedronGeometry(1.4, 0), "#ffc93c", { x: POLE_X, y: 30.6 }),
      part(new THREE.ConeGeometry(2.6, 7, 3), "#ff3b4e", { x: POLE_X + 3.6, y: 25.5, rz: -Math.PI / 2, sz: 0.25 }),
    ]);
    this.turn.add(new THREE.Mesh(pole.hull, this.world.flagHull), new THREE.Mesh(pole.fill, this.world.flagSolid));
    this.body = new THREE.Group();
    this.turn.add(this.body);
    this.t0 = performance.now();
    this.visible = true;
    new ResizeObserver(() => this.resize()).observe(canvas);
    new IntersectionObserver(es => {
      this.visible = es[0].isIntersecting;
      this.kick();
    }).observe(canvas);
    this.resize();
  }

  show(look) {
    const key = lookKey(look);
    if (key === this.key) return;
    this.key = key;
    this.body.clear();
    const geo = keeperGeometry(look, { part, kit });
    this.body.add(new THREE.Mesh(geo.hull, this.world.flagHull), new THREE.Mesh(geo.fill, this.world.flagSolid));
    this.hop = 0;
    this.render();
    this.kick();
  }

  resize() {
    const r = this.canvas.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return;
    this.vw = r.width;
    this.vh = r.height;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.world.setSize(this.vw, this.vh, this.dpr);
    // The keeper and pole are about 31 tall and 26 wide (turning).
    const scale = Math.min(this.vw / 30, this.vh / 40);
    this.world.setOrbit({ cx: POLE_X / 2, cz: 0, scale, tilt: 0.22, yaw: 0, fov: 20, ox: 0, oy: 15.5 * scale - 6 }, this.vw, this.vh, this.dpr);
    this.render();
  }

  render() {
    if (!this.vw) return;
    const t = (performance.now() - this.t0) / 1000;
    const still = calm();
    this.turn.rotation.y = still ? 0.2 : 0.2 + Math.sin(t * 0.6) * 0.45;
    // A little hop when the look changes, then a breath.
    this.hop = Math.min(1, (this.hop || 0) + 1 / 30);
    const h = still ? 0 : Math.sin(Math.min(1, this.hop * 2.5) * Math.PI) * 3;
    this.body.position.y = h;
    this.body.scale.set(1, 1 + (still ? 0 : 0.02 * Math.sin(t * 2.4)), 1);
    this.world.renderer.render(this.scene, this.world.view);
  }

  kick() {
    if (this.running || calm()) return;
    this.running = true;
    const loop = () => {
      if (!this.visible || document.hidden || calm()) {
        this.running = false;
        return;
      }
      this.render();
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }
}

export function registerKeeperCard(Alpine, CTFd) {
  Alpine.data("KeeperCard", account => {
    // Outside Alpine's reactive state: three.js objects break inside proxies.
    let stage = null;
    return {
    ready: false,
    canEdit: false,
    saved: false,
    dirty: false,
    saving: false,
    status: "",
    error: false,
    accountId: null,
    look: {},
    groups: GROUPS,

    async init() {
      let savedLook = null;
      try {
        if (account === "me") {
          const r = await CTFd.fetch("/api/v1/igt/keepers/me", { method: "GET" });
          const j = await r.json();
          if (!j.success || j.data.account_id == null) return;
          this.accountId = j.data.account_id;
          this.canEdit = !!j.data.can_edit;
          savedLook = j.data.look;
        } else {
          this.accountId = Number(account);
          const r = await CTFd.fetch("/api/v1/igt/keepers", { method: "GET" });
          const j = await r.json();
          savedLook = j.success && j.data ? j.data[String(this.accountId)] || null : null;
        }
      } catch (e) {
        if (account === "me") return;
        this.accountId = Number(account);
      }
      this.saved = !!savedLook;
      this.look = keeperLook(this.accountId, savedLook);
      this.ready = true;
      await this.$nextTick();
      try {
        stage = new KeeperStage(this.$refs.canvas);
        stage.show(this.look);
      } catch (e) {
        // No WebGL: the card still lets the captain pick, without a preview.
        console.warn("[keeper] preview unavailable", e);
      }
    },

    describe() {
      const l = this.look;
      if (!l.hat) return "";
      const n = v => (NAMES[v] || COLOURS[v] || v || "").toLowerCase();
      return `Keeper: ${n(l.body)} body in ${n(l.outfit)} with ${n(l.accent)}, ${n(l.hat)}, ${n(l.eyes)} face, ${n(l.extra)}, ${l.wave ? "waving" : "at ease"}`;
    },

    update(look) {
      this.look = look;
      this.dirty = true;
      this.status = "";
      this.error = false;
      if (stage) stage.show(look);
    },

    pick(key, value) {
      const look = { ...this.look, [key]: value };
      // Accent and outfit stay different colours.
      if (key === "outfit" && look.accent === value) look.accent = this.look.outfit;
      this.update(look);
    },

    shuffle() {
      const any = list => list[Math.floor(Math.random() * list.length)];
      const outfit = any(OUTFITS);
      this.update({
        body: any(BODIES),
        hat: any(HATS),
        eyes: any(EYES),
        extra: any(EXTRAS),
        outfit,
        accent: any(OUTFITS.filter(c => c !== outfit)),
        skin: any([...SKINS, ...ODD_SKINS]),
        wave: Math.random() < 0.5,
      });
    },

    automatic() {
      this.update(autoLook(this.accountId));
      this.resetting = true;
      this.save();
    },

    async save() {
      this.saving = true;
      this.status = "";
      this.error = false;
      const body = { look: this.resetting ? null : this.look };
      try {
        const r = await CTFd.fetch("/api/v1/igt/keepers/me", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        const j = await r.json().catch(() => ({}));
        if (r.ok && j.success) {
          this.saved = !!j.data.look;
          this.dirty = false;
          this.status = this.saved ? "Saved. Every board shows it from now on." : "Back to the automatic keeper.";
        } else {
          const errs = (j && j.errors) || {};
          const first = Object.values(errs)[0];
          this.status = (Array.isArray(first) ? first[0] : first) || "Couldn't save the keeper.";
          this.error = true;
        }
      } catch (e) {
        this.status = "Couldn't reach the server.";
        this.error = true;
      }
      this.resetting = false;
      this.saving = false;
    },
    };
  });
}
