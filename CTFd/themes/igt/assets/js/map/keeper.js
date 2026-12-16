// Keepers: the little islander who holds a challenge's flag for the team that
// took its first blood. Every team gets one character, put together from parts
// chosen by a hash of its account id, so every player sees the same keeper
// for the same team on every page. All geometry and colour is code.
//
// Units match the world: a flag pole is 34 to 54 tall, a keeper about 25.
// Feet stand at y = 0, the keeper faces +z (towards the camera) and its left
// hand grips a pole standing at x = POLE_X.
import * as THREE from "three";
import { hash01 } from "./layout.js";

export const POLE_X = 5.4;

// Must match CTFd/plugins/igt_keepers, which checks what captains save.
export const OUTFITS = ["#ff3b4e", "#62d3d0", "#ffc93c", "#86d45c", "#8c7bff", "#ff8a3d", "#4aa3ff", "#ff7eb6", "#2ec4a6", "#c45bd9"];
export const SKINS = ["#ffe3cc", "#f5c9a2", "#dfa377", "#b9784f", "#8a5235", "#61402c"];
export const ODD_SKINS = ["#b9ecc9", "#d7c8ff", "#9fe3f0"];
const INK = "#2a2230";
const CREAM = "#fff4dc";

export const HATS = ["cap", "beanie", "straw", "bandana", "ears", "crown", "antenna", "horns", "sprout", "bare"];
export const EYES = ["dots", "goggles", "visor", "happy"];
export const BODIES = ["bean", "barrel", "round"];
export const EXTRAS = ["scarf", "backpack", "cape", "none"];

// The parts a team's keeper wears; pure data, so the page can describe it.
// `saved` is the captain's choice (from /api/v1/igt/keepers), if any.
export function keeperLook(accountId, saved) {
  const auto = autoLook(accountId);
  if (!saved || typeof saved !== "object") return auto;
  const ok = (v, list) => (typeof v === "string" && list.includes(v.toLowerCase()) ? v.toLowerCase() : null);
  const look = {
    body: ok(saved.body, BODIES) || auto.body,
    hat: ok(saved.hat, HATS) || auto.hat,
    eyes: ok(saved.eyes, EYES) || auto.eyes,
    extra: ok(saved.extra, EXTRAS) || auto.extra,
    outfit: ok(saved.outfit, OUTFITS) || auto.outfit,
    accent: ok(saved.accent, OUTFITS) || auto.accent,
    skin: ok(saved.skin, [...SKINS, ...ODD_SKINS]) || auto.skin,
    wave: typeof saved.wave === "boolean" ? saved.wave : auto.wave,
  };
  if (look.accent === look.outfit) look.accent = OUTFITS[(OUTFITS.indexOf(look.outfit) + 3) % OUTFITS.length];
  return look;
}

export function autoLook(accountId) {
  let k = 0;
  const seed = Number(accountId) || 0;
  const r = () => hash01(Math.imul(seed + 1, 7919) + Math.imul(++k, 104729));
  const pick = arr => arr[Math.floor(r() * arr.length) % arr.length];
  const outfit = pick(OUTFITS);
  let accent = pick(OUTFITS);
  if (accent === outfit) accent = OUTFITS[(OUTFITS.indexOf(outfit) + 3) % OUTFITS.length];
  return {
    body: pick(BODIES),
    hat: pick(HATS),
    eyes: pick(EYES),
    extra: pick(EXTRAS),
    outfit,
    accent,
    skin: r() < 0.16 ? pick(ODD_SKINS) : pick(SKINS),
    wave: r() < 0.5,
  };
}

// A cylinder from point a to point b.
function limb(part, color, a, b, r) {
  const A = new THREE.Vector3(...a);
  const B = new THREE.Vector3(...b);
  const d = B.clone().sub(A);
  const len = d.length();
  const g = new THREE.CylinderGeometry(r, r * 0.92, len, 7);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  const e = new THREE.Euler().setFromQuaternion(q);
  const m = A.clone().add(B).multiplyScalar(0.5);
  return part(g, color, { x: m.x, y: m.y, z: m.z, rx: e.x, ry: e.y, rz: e.z });
}

const darker = (hexStr, k) => {
  const c = new THREE.Color(hexStr);
  return "#" + c.multiplyScalar(k).getHexString();
};

// Geometry parts for a look; `part` and `kit` come from world3d.js.
export function keeperKit(look, { part, kit }) {
  const P = [];
  const S = (r, w = 12, h = 10) => new THREE.SphereGeometry(r, w, h);
  const cap = r => new THREE.SphereGeometry(r, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2);
  const pants = darker(look.outfit, 0.55);
  const HY = 17.4; // head centre
  const HR = 5.2;

  // Legs and boots.
  for (const sx of [-1, 1]) {
    P.push(part(new THREE.CylinderGeometry(1.15, 1.25, 4.2, 7), pants, { x: sx * 1.6, y: 2.4 }));
    P.push(part(S(1.5, 8, 6), INK, { x: sx * 1.6, y: 0.75, z: 0.5, sy: 0.6, sz: 1.3 }));
  }

  // Body.
  if (look.body === "barrel") P.push(part(new THREE.CylinderGeometry(3.5, 4.3, 7.6, 10), look.outfit, { y: 8.2 }));
  else if (look.body === "round") P.push(part(S(4.6), look.outfit, { y: 8.3, sy: 0.95 }));
  else P.push(part(S(4.1), look.outfit, { y: 8.6, sy: 1.22 }));
  // A belly patch in cream reads at a distance.
  P.push(part(S(2.4, 10, 8), CREAM, { y: 8, z: 2.6, sz: 0.55, sy: 1.1 }));

  // Arms: the left (screen right) grips the pole, the right waves or rests.
  const hand = [POLE_X - 0.9, 15.2, 0.4];
  P.push(limb(part, look.outfit, [3.2, 11.2, 0.2], hand, 1.05));
  P.push(part(S(1.35, 8, 6), look.skin, { x: hand[0], y: hand[1], z: hand[2] }));
  const free = look.wave ? [-6.4, 17.2, 1.2] : [-5.2, 6.2, 1.2];
  P.push(limb(part, look.outfit, [-3.2, 11.2, 0.2], free, 1.05));
  P.push(part(S(1.35, 8, 6), look.skin, { x: free[0], y: free[1], z: free[2] }));

  // Head and face.
  P.push(part(S(HR, 16, 12), look.skin, { y: HY }));
  const face = (x, y) => {
    const v = new THREE.Vector3(x, y, 1).normalize().multiplyScalar(HR * 0.97);
    return { x: v.x, y: HY + v.y, z: v.z };
  };
  const L = face(-0.34, 0.08);
  const R = face(0.34, 0.08);
  if (look.eyes === "goggles") {
    P.push(part(new THREE.TorusGeometry(HR * 1.01, 0.55, 5, 18), look.accent, { y: HY + 0.4, rx: Math.PI / 2 }));
    for (const e of [L, R]) {
      P.push(part(new THREE.CylinderGeometry(1.55, 1.55, 1.2, 10), "#ffd27a", { ...e, z: e.z + 0.4, rx: Math.PI / 2 }));
      P.push(part(S(1.05, 8, 6), "#bfefff", { ...e, z: e.z + 1.0, sz: 0.5 }));
    }
  } else if (look.eyes === "visor") {
    P.push(part(new THREE.BoxGeometry(7.4, 1.9, 1.6), "#203a5c", { y: L.y, z: L.z - 0.1 }));
    P.push(part(new THREE.BoxGeometry(2.2, 0.45, 0.3), "#9fe3f0", { x: -1.6, y: L.y + 0.4, z: L.z + 0.75 }));
  } else if (look.eyes === "happy") {
    for (const e of [L, R]) P.push(part(new THREE.TorusGeometry(0.75, 0.28, 4, 8, Math.PI), INK, { ...e, z: e.z + 0.1 }));
  } else {
    for (const e of [L, R]) P.push(part(S(0.8, 8, 6), INK, { ...e, sy: 1.3 }));
  }
  for (const sx of [-1, 1]) {
    const c = face(sx * 0.56, -0.2);
    P.push(part(S(0.85, 8, 6), "#ff8fa3", { ...c, sz: 0.35 }));
  }
  const m = face(0, -0.3);
  P.push(part(new THREE.TorusGeometry(0.7, 0.24, 4, 8, Math.PI), INK, { ...m, rz: Math.PI }));

  // Headgear.
  const top = HY + HR;
  switch (look.hat) {
    case "cap":
      P.push(part(cap(HR * 1.04), look.accent, { y: HY + 0.6 }));
      P.push(part(new THREE.BoxGeometry(6, 0.6, 4), look.accent, { y: HY + 1.2, z: HR * 0.95, rx: -0.12 }));
      P.push(part(S(0.7, 6, 4), CREAM, { y: top + 0.6 }));
      break;
    case "beanie":
      P.push(part(cap(HR * 1.06), look.accent, { y: HY + 0.4, sy: 1.1 }));
      P.push(part(new THREE.TorusGeometry(HR * 1.02, 0.75, 5, 18), CREAM, { y: HY + 0.9, rx: Math.PI / 2 }));
      P.push(part(S(1.5, 8, 6), CREAM, { y: top + 1.4 }));
      break;
    case "straw":
      P.push(part(new THREE.CylinderGeometry(8.2, 8.4, 0.6, 18), "#f2cf6b", { y: top - 0.9 }));
      P.push(part(new THREE.CylinderGeometry(3.8, 4.4, 3, 14), "#f2cf6b", { y: top + 0.6 }));
      P.push(part(new THREE.CylinderGeometry(4.45, 4.45, 0.9, 14), look.accent, { y: top - 0.3 }));
      break;
    case "bandana":
      P.push(part(cap(HR * 1.04), look.accent, { y: HY + 0.9 }));
      P.push(part(S(1.1, 6, 5), look.accent, { x: 1.2, y: HY + 2.2, z: -HR }));
      P.push(part(new THREE.BoxGeometry(1, 3, 0.6), look.accent, { x: 2.4, y: HY + 0.4, z: -HR, rz: 0.5 }));
      break;
    case "ears":
      for (const sx of [-1, 1]) {
        P.push(part(new THREE.ConeGeometry(2, 4.2, 4), look.accent, { x: sx * 3.1, y: top + 0.2, rz: -sx * 0.32 }));
        P.push(part(new THREE.ConeGeometry(1, 2.4, 4), "#ff8fa3", { x: sx * 3.05, y: top - 0.1, z: 0.6, rz: -sx * 0.32 }));
      }
      break;
    case "crown":
      P.push(part(new THREE.CylinderGeometry(3.6, 3.4, 2.4, 10, 1, true), "#ffc93c", { y: top + 0.2 }));
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        P.push(part(new THREE.ConeGeometry(0.9, 2.2, 4), "#ffc93c", { x: Math.sin(a) * 3.4, y: top + 2.4, z: Math.cos(a) * 3.4 }));
      }
      P.push(part(S(0.8, 6, 4), look.accent, { y: top + 0.4, z: 3.6 }));
      break;
    case "antenna":
      P.push(part(new THREE.CylinderGeometry(0.3, 0.3, 4.6, 5), INK, { y: top + 2, rz: 0.15 }));
      P.push(part(S(1.4, 8, 6), look.accent, { x: -0.35, y: top + 4.6 }));
      break;
    case "horns":
      for (const sx of [-1, 1]) {
        P.push(part(new THREE.ConeGeometry(1.2, 4.4, 6), CREAM, { x: sx * 4, y: top - 0.6, rz: -sx * 0.75 }));
      }
      break;
    case "sprout":
      P.push(part(new THREE.CylinderGeometry(0.3, 0.3, 3, 5), "#3e8f4f", { y: top + 1.2 }));
      P.push(part(S(1.6, 8, 5), "#86d45c", { x: -1.4, y: top + 2.8, sy: 0.4, rz: 0.4 }));
      P.push(part(S(1.6, 8, 5), "#86d45c", { x: 1.4, y: top + 2.9, sy: 0.4, rz: -0.4 }));
      break;
    default:
      // A tuft of hair.
      P.push(part(cap(HR * 1.03), darker(look.skin, 0.45), { y: HY + 1.5, sy: 0.8 }));
  }

  // Extras.
  if (look.extra === "scarf") {
    P.push(part(new THREE.TorusGeometry(3.3, 1.05, 6, 14), look.accent, { y: 12.4, rx: Math.PI / 2 }));
    P.push(part(new THREE.BoxGeometry(1.8, 4.2, 0.8), look.accent, { x: -1.8, y: 10.4, z: 3.3, rz: 0.2 }));
  } else if (look.extra === "backpack") {
    P.push(part(new THREE.BoxGeometry(5.4, 6, 2.8), look.accent, { y: 9.4, z: -4.2 }));
    P.push(part(new THREE.CylinderGeometry(1.2, 1.2, 5.8, 8), CREAM, { y: 13, z: -4.2, rz: Math.PI / 2 }));
  } else if (look.extra === "cape") {
    P.push(part(new THREE.BoxGeometry(7.6, 9.4, 0.6), look.accent, { y: 8.4, z: -4.3, rx: 0.16 }));
  }

  return kit(P);
}

export const lookKey = look =>
  [look.body, look.hat, look.eyes, look.extra, look.outfit, look.accent, look.skin, look.wave ? 1 : 0].join("|");

// Ready-made meshes for a look: flags held by one team share them.
const cache = new Map();
export function keeperGeometry(look, tools) {
  const key = lookKey(look);
  if (!cache.has(key)) cache.set(key, keeperKit(look, tools));
  return cache.get(key);
}

// The parachute a keeper drops in under when a first blood happens live:
// first-blood red and cream panels, strings down to the keeper's shoulders.
let chute = null;
export function chuteGeometry({ part, kit }) {
  if (chute) return chute;
  const P = [];
  const N = 8;
  for (let i = 0; i < N; i++) {
    const g = new THREE.SphereGeometry(11, 3, 5, (i / N) * Math.PI * 2, (Math.PI * 2) / N, 0, Math.PI / 2.3);
    P.push(part(g, i % 2 ? CREAM : "#ff3b4e", { y: 30, sy: 0.62 }));
  }
  for (const [x, z] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) {
    P.push(limb(part, INK, [x * 7.6, 31, z * 7.6], [x * 2.6, 12.5, z * 1.2], 0.22));
  }
  chute = kit(P);
  return chute;
}
