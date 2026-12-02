// The archipelago: a toon-shaded three.js world built from the map layout.
// Every category is an island, every challenge a flag, locked challenges sit
// under cloud. The camera is orthographic at a fixed tilt so the page can
// place crisp HTML labels and buttons over the scene with simple maths
// (see project() in terrain-map.js).
//
// Nothing here is loaded from disk: geometry, colours and shaders are code.

import * as THREE from "three";
import { mergeGeometries, mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import { hash01, WORLD_W, WORLD_H } from "./layout.js";
import { PALETTE, hex } from "./biomes.js";
import { keeperGeometry, keeperLook, lookKey, chuteGeometry, POLE_X } from "./keeper.js";

// Hex colours go to the screen exactly as written: no colour management.
THREE.ColorManagement.enabled = false;

export const TILT = (54 * Math.PI) / 180;
export const K = Math.sin(TILT); // ground depth to screen
export const HK = Math.cos(TILT); // height to screen

const CELL = 6;
const X0 = -380;
const Z0 = -340;
const NX = Math.round(2360 / CELL) + 1;
const NZ = Math.round(1680 / CELL) + 1;
const DEPTH = 40;
const SLOTS = 16;
const ISLET = SLOTS - 1;

const KEEPER_SCALE = 1.3;
const PEAKS = { hills: 34, volcano: 64, peaks: 72, mesa: 42, dunes: 17, flats: 9, islet: 9 };

// ---------- noise ----------

const hash2 = (ix, iy) => hash01(Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263));
function vnoise(x, y) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy);
  const b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1);
  const d = hash2(ix + 1, iy + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbm(x, y, oct = 3) {
  let s = 0;
  let a = 0.5;
  let f = 1;
  for (let i = 0; i < oct; i++) {
    s += a * vnoise(x * f, y * f);
    f *= 2.03;
    a *= 0.5;
  }
  return s / (1 - Math.pow(0.5, oct));
}
const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// ---------- shaders ----------

const NOISE_GLSL = /* glsl */ `
float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2(1.0, 0.0)), u.x),
             mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), u.x), u.y);
}
`;

// Three flat light bands; shadows lean cool instead of grey.
const TOON_GLSL = /* glsl */ `
uniform vec3 uLight;
uniform vec3 uShade;
vec3 toon(vec3 col, vec3 n) {
  float d = dot(normalize(n), uLight);
  float w = fwidth(d) + 1e-4;
  float hi = smoothstep(0.42 - w, 0.42 + w, d);
  float mid = smoothstep(0.04 - w, 0.04 + w, d);
  float k = 0.6 + 0.2 * mid + 0.2 * hi;
  return col * mix(uShade, vec3(1.0), k);
}
`;

const LIGHT = new THREE.Vector3(-0.55, 0.78, -0.32).normalize();
const SHADE = new THREE.Vector3(0.5, 0.52, 0.8);
const v3 = a => new THREE.Vector3(a[0], a[1], a[2]);

// The island view's focus, shared by every material: one island (centre x/z,
// radius) rises by a factor while the rest of the world is muted.
// uFocus = (x, z, radius, lift), uFocusK = 0 (off) .. 1 (on).
const FOCUS = { uFocus: { value: new THREE.Vector4(0, 0, 1, 1) }, uFocusK: { value: 0 } };
const FOCUS_GLSL = /* glsl */ `
  uniform vec4 uFocus;
  uniform float uFocusK;
  float focusMask(vec2 p) {
    float d = length(p - uFocus.xy) / max(uFocus.z, 1.0);
    return 1.0 - smoothstep(0.92, 1.18, d);
  }
  float focusScale(vec2 p) { return 1.0 + (uFocus.w - 1.0) * focusMask(p) * uFocusK; }
  vec3 focusDim(vec3 col, vec2 p, float amt) {
    float o = (1.0 - focusMask(p)) * uFocusK * amt;
    vec3 grey = vec3(dot(col, vec3(0.3, 0.55, 0.15)));
    return mix(col, mix(grey, vec3(0.12, 0.3, 0.46), 0.5), o);
  }`;

function landMaterial() {
  const blank = () => Array.from({ length: SLOTS }, () => new THREE.Vector3(0.5, 0.7, 0.4));
  return new THREE.ShaderMaterial({
    uniforms: {
      uLow: { value: blank() },
      uMid: { value: blank() },
      uHigh: { value: blank() },
      uPeak: { value: new Array(SLOTS).fill(30) },
      uSand: { value: v3(PALETTE.sand) },
      uInk: { value: v3(PALETTE.ink) },
      uLava: { value: v3(PALETTE.lava) },
      uLight: { value: LIGHT },
      uShade: { value: SHADE },
      uLinePx: { value: 1.6 },
      uTime: { value: 0 },
      ...FOCUS,
    },
    vertexShader: /* glsl */ `
      attribute float aSlot;
      attribute float aMark;
      varying vec3 vPos;
      varying vec3 vN;
      varying float vSlot;
      varying float vMark;
      ${FOCUS_GLSL}
      void main() {
        vPos = position;
        vN = normal;
        vSlot = aSlot;
        vMark = aMark;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        wp.y *= focusScale(wp.xz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uLow[${SLOTS}];
      uniform vec3 uMid[${SLOTS}];
      uniform vec3 uHigh[${SLOTS}];
      uniform float uPeak[${SLOTS}];
      uniform vec3 uSand;
      uniform vec3 uInk;
      uniform vec3 uLava;
      uniform float uLinePx;
      uniform float uTime;
      varying vec3 vPos;
      varying vec3 vN;
      varying float vSlot;
      varying float vMark;
      ${NOISE_GLSL}
      ${TOON_GLSL}
      ${FOCUS_GLSL}
      void main() {
        int s = int(vSlot + 0.5);
        float h = vPos.y;
        float n = vnoise(vPos.xz * 0.06) - 0.5;
        float t = h / max(uPeak[s], 1.0) + n * 0.09;
        vec3 col = uHigh[s];
        if (t < 0.72) col = uMid[s];
        if (t < 0.36) col = uLow[s];
        if (h < 2.4 + n * 2.0) col = uSand;
        vec3 nrm = normalize(vN);
        if (nrm.y < 0.62 && h > 2.4) col *= 0.84;
        col = toon(col, nrm);

        // Contour every 10 units: the survey-sheet heritage, kept faint.
        float fw = fwidth(h) + 1e-4;
        float c = abs(fract(h / 10.0 + 0.5) - 0.5) * 10.0;
        col = mix(col, col * 0.84, (1.0 - smoothstep(0.0, fw * 1.1, c)) * step(4.0, h));

        if (vMark > 0.05) {
          float pulse = 0.88 + 0.12 * sin(uTime * 2.2 + vPos.x * 0.2);
          col = mix(col, uLava * pulse, smoothstep(0.1, 0.6, vMark));
        }

        col = focusDim(col, vPos.xz, 0.62);

        // Ink coastline: a constant pixel width where the land meets the sea.
        float coast = 1.0 - smoothstep(fw * uLinePx * 0.55, fw * uLinePx, h);
        col = mix(col, uInk, coast);
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
}

function waterMaterial(tex) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uDepth: { value: tex },
      uDomain: { value: new THREE.Vector4(X0 - CELL / 2, Z0 - CELL / 2, CELL * NX, CELL * NZ) },
      uTime: { value: 0 },
      uDeep: { value: v3(PALETTE.deep) },
      uSea: { value: v3(PALETTE.sea) },
      uShallow: { value: v3(PALETTE.shallow) },
      uFoam: { value: v3(PALETTE.foam) },
      ...FOCUS,
    },
    vertexShader: /* glsl */ `
      varying vec3 vPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uDepth;
      uniform vec4 uDomain;
      uniform float uTime;
      uniform vec3 uDeep;
      uniform vec3 uSea;
      uniform vec3 uShallow;
      uniform vec3 uFoam;
      varying vec3 vPos;
      ${FOCUS_GLSL}
      ${NOISE_GLSL}
      void main() {
        vec2 uv = (vPos.xz - uDomain.xy) / uDomain.zw;
        float d = texture2D(uDepth, clamp(uv, 0.0, 1.0)).r * ${DEPTH.toFixed(1)};
        float n = vnoise(vPos.xz * 0.025 + uTime * 0.05) - 0.5;
        float dn = d + n * 3.0;
        float fw = fwidth(dn) + 1e-4;

        vec3 col = uShallow;
        col = mix(col, uSea, smoothstep(6.0 - fw, 6.0 + fw, dn));
        col = mix(col, uDeep, smoothstep(21.0 - fw, 21.0 + fw, dn + n * 4.0));
        // A lighter rim where the shelf drops off.
        float rim = 1.0 - smoothstep(0.0, fw * 2.0, abs(dn - 6.0));
        col = mix(col, uFoam, rim * 0.35);

        // Foam rings rolling in towards the shore.
        float ring = sin(d * 0.62 - uTime * 1.5 + n * 2.0);
        float zone = 1.0 - smoothstep(2.0, 11.0, d);
        float rw = fwidth(ring) + 1e-4;
        float foam = smoothstep(0.86 - rw, 0.86 + rw, ring) * zone;
        foam = max(foam, 1.0 - smoothstep(1.5 - fw, 1.5 + fw, d + n * 1.6));
        col = mix(col, uFoam, foam * 0.92);

        // Wave ticks out at sea: short strokes that come and go.
        vec2 g = vPos.xz / vec2(70.0, 46.0);
        vec2 cell = floor(g);
        float r = hash12(cell);
        vec2 l = fract(g) - vec2(0.3 + 0.4 * hash12(cell + 7.0), 0.5);
        l.y += l.x * l.x * 1.6;
        float tick = (1.0 - smoothstep(0.0, 0.04, abs(l.y))) * (1.0 - smoothstep(0.08, 0.13, abs(l.x)));
        float life = smoothstep(0.55, 0.9, sin(uTime * 0.7 + r * 6.283));
        col = mix(col, uFoam, tick * life * smoothstep(9.0, 14.0, d) * 0.75);

        col = focusDim(col, vPos.xz, 0.45);
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
}

// Instanced toon solids: vertex colour times instance colour.
// lift: rise with the focused island by the instance's ground height (props,
// clouds, boats); flags pass false and are placed lifted from JS instead.
function solidMaterial(lift = true) {
  return new THREE.ShaderMaterial({
    vertexColors: true,
    defines: lift ? { FOCUS_LIFT: "" } : {},
    uniforms: { uLight: { value: LIGHT }, uShade: { value: SHADE }, ...FOCUS },
    vertexShader: /* glsl */ `
      varying vec3 vC;
      varying vec3 vN;
      varying vec2 vW;
      ${FOCUS_GLSL}
      void main() {
        mat4 m = modelMatrix;
        #ifdef USE_INSTANCING
          m = modelMatrix * instanceMatrix;
        #endif
        vN = normalize(mat3(m) * normal);
        vC = color;
        #ifdef USE_INSTANCING_COLOR
          vC *= instanceColor;
        #endif
        vec4 o = m * vec4(0.0, 0.0, 0.0, 1.0);
        vW = o.xz;
        vec4 wp = m * vec4(position, 1.0);
        #ifdef FOCUS_LIFT
          wp.y += o.y * (focusScale(o.xz) - 1.0);
        #endif
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vC;
      varying vec3 vN;
      varying vec2 vW;
      ${TOON_GLSL}
      ${FOCUS_GLSL}
      void main() { gl_FragColor = vec4(focusDim(toon(vC, vN), vW, 0.62), 1.0); }`,
  });
}

// Ink outline: the back faces pushed out a fixed number of screen pixels.
function hullMaterial(shared, lift = true) {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    defines: lift ? { FOCUS_LIFT: "" } : {},
    uniforms: { ...shared, ...FOCUS },
    vertexShader: /* glsl */ `
      uniform float uPx;
      uniform vec2 uRes;
      ${FOCUS_GLSL}
      void main() {
        mat4 m = modelMatrix;
        #ifdef USE_INSTANCING
          m = modelMatrix * instanceMatrix;
        #endif
        vec4 wp = m * vec4(position, 1.0);
        #ifdef FOCUS_LIFT
          vec4 o = m * vec4(0.0, 0.0, 0.0, 1.0);
          wp.y += o.y * (focusScale(o.xz) - 1.0);
        #endif
        vec3 wn = normalize(mat3(m) * normal);
        vec4 clip = projectionMatrix * viewMatrix * wp;
        vec2 cn = (projectionMatrix * viewMatrix * vec4(wn, 0.0)).xy;
        float len = length(cn);
        if (len > 1e-5) clip.xy += cn / len * uPx / uRes * 2.0 * clip.w;
        gl_Position = clip;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uInk;
      void main() { gl_FragColor = vec4(uInk, 1.0); }`,
  });
}

// Flags and pennants: a waving cloth with an inked edge.
function clothMaterial(shape, w, h, time) {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: {
      uTime: time,
      uInk: { value: v3(PALETTE.ink) },
      uSize: { value: new THREE.Vector2(w, h) },
      uShape: { value: shape },
      ...FOCUS,
    },
    vertexShader: /* glsl */ `
      attribute float aPhase;
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vC;
      varying float vFold;
      varying vec2 vW;
      void main() {
        vUv = uv;
        vW = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xz;
        vec3 p = position;
        float ph = uv.x * 4.6 - uTime * 4.2 + aPhase;
        p.z += sin(ph) * uv.x * 2.2;
        p.y += sin(ph * 0.8) * uv.x * 0.8;
        vFold = cos(ph);
        vC = vec3(1.0);
        #ifdef USE_INSTANCING_COLOR
          vC = instanceColor;
        #endif
        gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uInk;
      uniform vec2 uSize;
      uniform float uShape;
      varying vec2 vUv;
      varying vec3 vC;
      varying float vFold;
      varying vec2 vW;
      ${FOCUS_GLSL}
      void main() {
        float x = vUv.x * uSize.x;
        float y = (vUv.y - 0.5) * uSize.y;
        float hh = uSize.y * 0.5;
        float edge;
        if (uShape < 0.5) {
          // Swallowtail flag.
          float nd = uSize.x * 0.26;
          float notch = (uSize.x - nd * (1.0 - abs(y) / hh)) - x;
          if (notch < 0.0) discard;
          edge = min(min(x, hh - abs(y)), notch * 0.7);
        } else {
          // Pennant.
          float lim = hh * (1.0 - vUv.x);
          if (abs(y) > lim) discard;
          edge = min(x, (lim - abs(y)) * 0.85);
        }
        vec3 col = focusDim(vC * (0.9 + 0.1 * vFold), vW, 0.62);
        col = mix(uInk, col, smoothstep(1.05, 1.35, edge));
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
}

// ---------- geometry kits ----------

function part(geo, color, { x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1 } = {}) {
  let g = geo.index ? geo.toNonIndexed() : geo;
  g.deleteAttribute("uv");
  g.deleteAttribute("normal");
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
    new THREE.Vector3(sx, sy, sz),
  );
  g.applyMatrix4(m);
  const n = g.attributes.position.count;
  const c = new Float32Array(n * 3);
  const rgb = typeof color === "string" ? hex(color) : color;
  for (let i = 0; i < n; i++) c.set(rgb, i * 3);
  g.setAttribute("color", new THREE.BufferAttribute(c, 3));
  return g;
}

// A solid (flat-shaded, coloured) and its outline hull (smooth normals).
function kit(parts) {
  const fill = mergeGeometries(parts);
  fill.computeVertexNormals();
  const bare = new THREE.BufferGeometry();
  bare.setAttribute("position", fill.attributes.position.clone());
  const hull = mergeVertices(bare, 1e-3);
  hull.computeVertexNormals();
  return { fill, hull };
}

const shade = (rgb, k) => rgb.map(v => Math.min(1, v * k));

function propKit(kind, colors) {
  const trunk = "#7a4a35";
  const leaf = shade(colors.mid, 0.92);
  const leaf2 = shade(colors.high, 1.0);
  switch (kind) {
    case "town":
      return kit([
        part(new THREE.BoxGeometry(7, 5.5, 6), "#fff4dc", { y: 2.75 }),
        part(new THREE.ConeGeometry(5.6, 4.6, 4), "#e2553a", { y: 7.8, ry: Math.PI / 4 }),
        part(new THREE.BoxGeometry(1.6, 3, 1.6), "#e2553a", { x: 2, y: 9 }),
      ]);
    case "rock":
      return kit([
        part(new THREE.DodecahedronGeometry(4.2, 0), "#6d5a5e", { y: 2.2, sy: 0.75 }),
        part(new THREE.DodecahedronGeometry(2.4, 0), "#85706f", { x: 3.8, y: 1.2, z: 1.5, sy: 0.7 }),
      ]);
    case "spire":
      return kit([
        part(new THREE.ConeGeometry(3.4, 17, 5), "#d6f0ff", { y: 8.5 }),
        part(new THREE.ConeGeometry(2.2, 10, 5), "#a9d8f5", { x: 3.6, y: 5, z: 1, rz: -0.12 }),
      ]);
    case "cactus":
      return kit([
        part(new THREE.CylinderGeometry(1.4, 1.5, 11, 7), "#4ea862", { y: 5.5 }),
        part(new THREE.CylinderGeometry(1, 1, 4.5, 6), "#4ea862", { x: 2.6, y: 6.5, rz: 0.0 }),
        part(new THREE.CylinderGeometry(1, 1, 2.6, 6), "#4ea862", { x: 1.7, y: 4.6, rz: Math.PI / 2 }),
        part(new THREE.CylinderGeometry(0.9, 0.9, 3.4, 6), "#4ea862", { x: -2.4, y: 7.8 }),
        part(new THREE.CylinderGeometry(0.9, 0.9, 2.2, 6), "#4ea862", { x: -1.5, y: 6.2, rz: Math.PI / 2 }),
      ]);
    case "palm":
      return kit([
        part(new THREE.CylinderGeometry(0.55, 0.9, 11, 5), trunk, { x: 1, y: 5.4, rz: -0.18 }),
        part(new THREE.ConeGeometry(6.4, 2.6, 6), shade(colors.high, 0.8), { x: 2, y: 11.4 }),
        part(new THREE.ConeGeometry(4.4, 2.2, 6), "#4ea862", { x: 2, y: 12.6, ry: 0.5 }),
      ]);
    case "reed":
      return kit([
        part(new THREE.ConeGeometry(0.7, 8, 4), leaf, { y: 4 }),
        part(new THREE.ConeGeometry(0.6, 6, 4), leaf2, { x: 1.6, y: 3, z: 0.8, rz: -0.15 }),
        part(new THREE.ConeGeometry(0.6, 6.5, 4), leaf, { x: -1.4, y: 3.2, z: -0.6, rz: 0.15 }),
      ]);
    case "autumn":
      return kit([
        part(new THREE.CylinderGeometry(0.9, 1.1, 5, 6), trunk, { y: 2.5 }),
        part(new THREE.IcosahedronGeometry(5.2, 0), "#ffffff", { y: 8.6 }),
      ]);
    case "forest":
    case "tree":
    default:
      return kit([
        part(new THREE.CylinderGeometry(0.9, 1.1, 4, 6), trunk, { y: 2 }),
        part(new THREE.ConeGeometry(5.4, 9, 7), leaf, { y: 7.8 }),
        part(new THREE.ConeGeometry(3.8, 7, 7), leaf2, { y: 12.2, ry: 0.4 }),
      ]);
  }
}

function cloudKit() {
  const puffs = [
    [0, 4, 0, 13],
    [-14, 0, 3, 9.5],
    [14, 1, -2, 10.5],
    [-6, 2, -9, 8.5],
    [7, 0, 9, 8.5],
    [-22, -3, -4, 6],
    [23, -3, 4, 6.5],
  ];
  return kit(
    puffs.map(([x, y, z, r], i) =>
      part(new THREE.IcosahedronGeometry(r, 1), i === 0 ? "#ffffff" : i % 2 ? "#f4f7ff" : "#ffffff", {
        x,
        y,
        z,
        sy: 0.78,
      }),
    ),
  );
}

function boatKit() {
  return kit([
    part(new THREE.CylinderGeometry(3.2, 2.2, 13, 3), "#e2553a", { y: 1.2, rx: Math.PI / 2, rz: Math.PI, sy: 1, sx: 1.1 }),
    part(new THREE.BoxGeometry(5.6, 1, 10), "#fff4dc", { y: 2.6 }),
    part(new THREE.CylinderGeometry(0.35, 0.35, 12, 4), "#3b2a35", { y: 8.5 }),
    part(new THREE.ConeGeometry(4.6, 10, 3), "#fffaf0", { y: 9.5, z: 0.4, sx: 0.18 }),
  ]);
}

// ---------- the world ----------

export class World {
  constructor(canvas) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.renderer.setClearColor(new THREE.Color(...PALETTE.deep), 1);
    this.scene = new THREE.Scene();
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 10, 6000);
    // The landing flies a perspective camera; the board uses the orthographic one.
    this.persp = new THREE.PerspectiveCamera(30, 1, 10, 6000);
    this.view = this.camera;
    this.time = { value: 0 };
    this.hull = {
      uPx: { value: 1.6 },
      uRes: { value: new THREE.Vector2(1, 1) },
      uInk: { value: v3(PALETTE.ink) },
    };
    this.solid = solidMaterial();
    this.hullMat = hullMaterial(this.hull);
    this.flagSolid = solidMaterial(false);
    this.flagHull = hullMaterial(this.hull, false);
    this.land = null;
    this.terrainKey = "";
    this.props = new THREE.Group();
    this.flags = new THREE.Group();
    this.fx = new THREE.Group();
    // First-blood keepers, one per held challenge (see keeper.js).
    this.keepers = new THREE.Group();
    this.keeperBy = new Map();
    this.keeperShadow = new THREE.MeshBasicMaterial({ color: new THREE.Color(...PALETTE.ink), transparent: true, opacity: 0.28, depthWrite: false });
    this.keeperDisc = new THREE.CircleGeometry(1, 20);
    this.viewYaw = 0;
    this.scene.add(this.props, this.flags, this.keepers, this.fx);
    this.siteIndex = new Map();
    this.cloudSpots = new Map();
    this.hoverId = null;
    this.anims = [];
    this.boats = [];
    this.buildClouds();
    this.buildFx();
  }

  // ----- terrain -----

  build(layout) {
    const regions = layout.regions;
    const key = regions.map(r => `${r.name}@${Math.round(r.x)},${Math.round(r.y)}:${r.biome}`).join("|") +
      "#" + layout.sites.map(s => `${s.id}:${Math.round(s.x)},${Math.round(s.y)}`).join(",");
    for (const r of regions) {
      let far = 0;
      for (const s of layout.sites) if (s.region === r) far = Math.max(far, Math.hypot(s.x - r.x, s.y - r.y));
      r.R = Math.max(110, far + 56);
      r.peak = PEAKS[r.shape] * Math.min(1.25, Math.max(0.75, r.R / 210));
    }
    if (key === this.terrainKey) {
      for (const s of layout.sites) s.h = Math.max(4.5, Math.min(sample(this.hgt, s.x, s.y), 60));
      return;
    }
    this.terrainKey = key;

    const islands = regions.map(r => ({
      x: r.x,
      z: r.y,
      R: r.R,
      peak: r.peak,
      shape: r.shape,
      slot: r.index % ISLET,
      seed: hash01(r.index * 97 + 11) * 500,
    }));
    // Uncharted sites get a rocky islet each, out on the rim.
    for (const s of layout.sites) {
      if (!s.anon) continue;
      islands.push({ x: s.x, z: s.y, R: 34, peak: 8, shape: "islet", slot: ISLET, seed: s.id * 3.1 });
    }
    // A few empty islets for scale and rhythm.
    this.islets = [];
    for (let i = 0; i < 40 && this.islets.length < 9; i++) {
      const x = -160 + hash01(i * 31 + 7) * (WORLD_W + 320);
      const z = -140 + hash01(i * 17 + 3) * (WORLD_H + 280);
      const R = 22 + hash01(i * 13 + 1) * 20;
      const clear = islands.every(o => Math.hypot(o.x - x, o.z - z) > o.R + R + 70);
      if (!clear) continue;
      const isl = { x, z, R, peak: 8 + R * 0.25, shape: "islet", slot: ISLET, seed: i * 7.7 };
      islands.push(isl);
      this.islets.push(isl);
    }
    this.islands = islands;

    const hgt = new Float32Array(NX * NZ).fill(-DEPTH);
    const slot = new Float32Array(NX * NZ).fill(ISLET);
    const mark = new Float32Array(NX * NZ);
    for (const isl of islands) {
      const reach = isl.R * 1.3 + DEPTH / 0.3;
      const ix0 = Math.max(0, Math.floor((isl.x - reach - X0) / CELL));
      const ix1 = Math.min(NX - 1, Math.ceil((isl.x + reach - X0) / CELL));
      const iz0 = Math.max(0, Math.floor((isl.z - reach - Z0) / CELL));
      const iz1 = Math.min(NZ - 1, Math.ceil((isl.z + reach - Z0) / CELL));
      for (let iz = iz0; iz <= iz1; iz++) {
        const z = Z0 + iz * CELL;
        for (let ix = ix0; ix <= ix1; ix++) {
          const x = X0 + ix * CELL;
          const i = iz * NX + ix;
          const h = this.islandHeight(isl, x, z);
          if (h > hgt[i]) {
            hgt[i] = h;
            slot[i] = isl.slot;
            mark[i] = this._lava;
          }
        }
      }
    }
    // Straits: two islands never fuse; the sea runs along the line halfway
    // between their centres (wobbled so it doesn't look ruled).
    const regs = islands.filter(i => i.shape !== "islet");
    if (regs.length > 1) {
      for (let iz = 0; iz < NZ; iz++) {
        const z = Z0 + iz * CELL;
        for (let ix = 0; ix < NX; ix++) {
          const i = iz * NX + ix;
          if (hgt[i] <= -6 || slot[i] === ISLET) continue;
          const x = X0 + ix * CELL;
          let d1 = Infinity;
          let d2 = Infinity;
          for (const r of regs) {
            const d = Math.hypot(x - r.x, z - r.z) / r.R;
            if (d < d1) {
              d2 = d1;
              d1 = d;
            } else if (d < d2) d2 = d;
          }
          const gap = ((d2 - d1) / 2) * 150 + (vnoise(x * 0.03, z * 0.03) - 0.5) * 22;
          const f = smooth(8, 30, gap);
          if (f < 1) {
            hgt[i] = hgt[i] * f - 7 * (1 - f);
            mark[i] *= f;
          }
        }
      }
    }
    // Every site stands on a small flat camp, even on a crater rim or a pond.
    for (const s of layout.sites) {
      const raw = sample(hgt, s.x, s.y);
      const hs = Math.max(4.5, Math.min(raw, 60));
      s.h = hs;
      const r = 30;
      const ix0 = Math.max(0, Math.floor((s.x - r - X0) / CELL));
      const ix1 = Math.min(NX - 1, Math.ceil((s.x + r - X0) / CELL));
      const iz0 = Math.max(0, Math.floor((s.y - r - Z0) / CELL));
      const iz1 = Math.min(NZ - 1, Math.ceil((s.y + r - Z0) / CELL));
      for (let iz = iz0; iz <= iz1; iz++) {
        for (let ix = ix0; ix <= ix1; ix++) {
          const d = Math.hypot(X0 + ix * CELL - s.x, Z0 + iz * CELL - s.y);
          const w = 1 - smooth(11, r, d);
          if (w <= 0) continue;
          const i = iz * NX + ix;
          hgt[i] = hgt[i] * (1 - w) + hs * w;
          mark[i] *= 1 - w;
        }
      }
    }
    this.hgt = hgt;

    // Mesh: skip cells that are entirely deep under water.
    const pos = new Float32Array(NX * NZ * 3);
    for (let iz = 0; iz < NZ; iz++) {
      for (let ix = 0; ix < NX; ix++) {
        const i = iz * NX + ix;
        pos[i * 3] = X0 + ix * CELL;
        pos[i * 3 + 1] = hgt[i];
        pos[i * 3 + 2] = Z0 + iz * CELL;
      }
    }
    const idx = [];
    for (let iz = 0; iz < NZ - 1; iz++) {
      for (let ix = 0; ix < NX - 1; ix++) {
        const a = iz * NX + ix;
        const b = a + 1;
        const c = a + NX;
        const d = c + 1;
        if (Math.max(hgt[a], hgt[b], hgt[c], hgt[d]) < -5) continue;
        idx.push(a, c, b, b, c, d);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("aSlot", new THREE.BufferAttribute(slot, 1));
    geo.setAttribute("aMark", new THREE.BufferAttribute(mark, 1));
    geo.setIndex(idx.length > 65535 ? new THREE.Uint32BufferAttribute(idx, 1) : new THREE.Uint16BufferAttribute(idx, 1));
    geo.computeVertexNormals();

    const depth = new Uint8Array(NX * NZ);
    for (let i = 0; i < NX * NZ; i++) depth[i] = Math.round(Math.min(1, Math.max(0, -hgt[i] / DEPTH)) * 255);

    if (this.land) {
      this.land.geometry.dispose();
      this.water.material.uniforms.uDepth.value.dispose();
    } else {
      this.landMat = landMaterial();
      this.land = new THREE.Mesh(geo, this.landMat);
      this.land.frustumCulled = false;
      this.scene.add(this.land);
    }
    this.land.geometry = geo;
    const tex = new THREE.DataTexture(depth, NX, NZ, THREE.RedFormat, THREE.UnsignedByteType);
    tex.unpackAlignment = 1;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearFilter;
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.needsUpdate = true;
    if (!this.water) {
      this.water = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000), waterMaterial(tex));
      this.water.rotation.x = -Math.PI / 2;
      this.water.position.set(WORLD_W / 2, 0, WORLD_H / 2);
      this.water.frustumCulled = false;
      this.scene.add(this.water);
    } else this.water.material.uniforms.uDepth.value = tex;

    const u = this.landMat.uniforms;
    for (const r of regions) {
      const sl = r.index % ISLET;
      u.uLow.value[sl].set(...r.colors.low);
      u.uMid.value[sl].set(...r.colors.mid);
      u.uHigh.value[sl].set(...r.colors.high);
      u.uPeak.value[sl] = r.peak;
    }
    u.uLow.value[ISLET].set(...hex("#a8dc6a"));
    u.uMid.value[ISLET].set(...hex("#62b968"));
    u.uHigh.value[ISLET].set(...hex("#8f8a7c"));
    u.uPeak.value[ISLET] = 14;

    this.buildProps(layout);
    this.buildBoats();
  }

  islandHeight(isl, x, z) {
    this._lava = 0;
    const dx = x - isl.x;
    const dz = z - isl.z;
    const warp = 1 + (fbm((x + isl.seed) * 0.007, (z - isl.seed) * 0.007, 3) - 0.5) * 0.44;
    const q = Math.hypot(dx, dz) / (isl.R * warp);
    if (q >= 1) return -Math.min(DEPTH, 0.5 + (q - 1) * isl.R * 0.3);
    const s = 1 - q;
    const shore = smooth(0, 0.14, s);
    const n = fbm((x + isl.seed) * 0.012, (z - isl.seed) * 0.012, 3);
    const P = isl.peak;
    let h;
    switch (isl.shape) {
      case "volcano":
        h = P * Math.pow(s, 1.3) * (0.86 + 0.28 * n);
        if (q < 0.17) h -= P * 0.3 * Math.pow(1 - q / 0.17, 1.5);
        if (q < 0.11) this._lava = 1;
        break;
      case "peaks": {
        const r = 1 - Math.abs(2 * vnoise((x + isl.seed) * 0.022, (z - isl.seed) * 0.022) - 1);
        h = P * Math.pow(s, 1.05) * (0.28 + 0.9 * r * r);
        break;
      }
      case "mesa": {
        const raw = P * Math.pow(s, 0.75) * (0.5 + 0.65 * n);
        const step = 11;
        const k = raw / step;
        const f = k - Math.floor(k);
        h = (Math.floor(k) + smooth(0.74, 1, f)) * step;
        break;
      }
      case "dunes":
        h = P * Math.pow(s, 0.7) * (0.55 + 0.45 * Math.sin(x * 0.05 + z * 0.014 + n * 4));
        break;
      case "flats":
        h = P * Math.pow(s, 0.6) * (0.6 + 0.5 * n);
        if (q < 0.8) {
          // Soft-edged ponds; the sea fills anything that dips below zero.
          const pond = smooth(0.66, 0.8, fbm((x + isl.seed) * 0.016, z * 0.016, 2));
          if (pond > 0) return shore * (2.2 + Math.max(0, h)) * (1 - pond) - 3 * pond;
        }
        break;
      case "islet":
        h = P * Math.pow(s, 1.4) * (0.6 + 0.6 * n);
        break;
      default:
        h = P * Math.pow(s, 1.15) * (0.42 + 0.78 * n);
    }
    return shore * (2.2 + Math.max(0, h));
  }

  heightAt(x, z) {
    return this.hgt ? Math.max(0, sample(this.hgt, x, z)) : 0;
  }

  // ----- props -----

  buildProps(layout) {
    for (const m of this.props.children) m.geometry.dispose();
    this.props.clear();
    const avoid = layout.sites.map(s => [s.x, s.y]);
    const DENS = { forest: 0.0024, tree: 0.0014, palm: 0.0008, rock: 0.0009, spire: 0.001, cactus: 0.0007, town: 0.0009, reed: 0.0012, autumn: 0.0016 };
    const occupied = new Set();
    const cellKey = (x, z) => `${Math.floor(x / 9)},${Math.floor(z / 9)}`;
    const ok = (x, z, minH, maxT, peak) => {
      const h = sample(this.hgt, x, z);
      if (h < minH) return false;
      if (peak && h / peak > maxT) return false;
      if (occupied.has(cellKey(x, z))) return false;
      const sl = Math.abs(sample(this.hgt, x + 4, z) - sample(this.hgt, x - 4, z)) + Math.abs(sample(this.hgt, x, z + 4) - sample(this.hgt, x, z - 4));
      if (sl > 9) return false;
      if (sample(this.mark, x, z) > 0.05) return false;
      for (const [sx, sz] of avoid) if (Math.abs(sx - x) < 30 && Math.abs(sz - z) < 30 && Math.hypot(sx - x, sz - z) < 30) return false;
      return true;
    };
    this.mark = this.land.geometry.attributes.aMark.array;

    const groups = [];
    for (const r of layout.regions) {
      const want = Math.round(Math.PI * r.R * r.R * (DENS[r.prop] || 0.002));
      const list = [];
      for (let k = 0; k < want * 4 && list.length < want; k++) {
        const a = hash01(r.index * 7919 + k * 2 + 1) * Math.PI * 2;
        const d = Math.sqrt(hash01(r.index * 104729 + k * 3 + 2)) * r.R * 1.05;
        const x = r.x + Math.cos(a) * d;
        const z = r.y + Math.sin(a) * d;
        const minH = r.prop === "reed" || r.prop === "palm" ? 2.6 : 3.4;
        const maxT = r.prop === "town" ? 0.45 : r.shape === "volcano" ? 0.7 : 0.95;
        if (!ok(x, z, minH, maxT, r.peak)) continue;
        occupied.add(cellKey(x, z));
        list.push([x, z, hash01(k * 13 + r.index)]);
      }
      if (list.length) groups.push({ kit: propKit(r.prop, r.colors), list, autumn: r.prop === "autumn" });
    }
    const palms = [];
    for (const isl of this.islets) {
      const n = isl.R > 32 ? 2 : 1;
      for (let k = 0; k < n; k++) {
        const x = isl.x + (k ? 9 : -4);
        const z = isl.z + (k ? 5 : -2);
        if (sample(this.hgt, x, z) > 2.6) palms.push([x, z, hash01(k + isl.x)]);
      }
    }
    if (palms.length) groups.push({ kit: propKit("palm", { mid: hex("#62b968"), high: hex("#62b968") }), list: palms });

    const AUT = ["#f0913c", "#e2553a", "#ffc93c", "#f4a64a"].map(hex);
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const c = new THREE.Color();
    for (const g of groups) {
      const fill = new THREE.InstancedMesh(g.kit.fill, this.solid, g.list.length);
      const hull = new THREE.InstancedMesh(g.kit.hull, this.hullMat, g.list.length);
      g.list.forEach(([x, z, r], i) => {
        const s = 0.78 + r * 0.5;
        q.setFromEuler(e.set(0, r * 6.283, 0));
        m4.compose(new THREE.Vector3(x, sample(this.hgt, x, z) - 0.6, z), q, new THREE.Vector3(s, s, s));
        fill.setMatrixAt(i, m4);
        if (g.autumn) c.setRGB(...AUT[Math.floor(r * 4) % 4]);
        else c.setScalar(0.9 + r * 0.18);
        fill.setColorAt(i, c);
      });
      hull.instanceMatrix = fill.instanceMatrix;
      fill.frustumCulled = hull.frustumCulled = false;
      this.props.add(hull, fill);
    }
  }

  buildBoats() {
    if (this.boatMesh) {
      this.scene.remove(this.boatMesh, this.boatHull);
    }
    this.boats = [];
    // Sea lanes: rings around the map centre that stay in deep water.
    const cx = WORLD_W / 2;
    const cz = WORLD_H / 2;
    const lanes = [];
    for (let r = 1.18; r > 0.2 && lanes.length < 3; r -= 0.06) {
      let clear = true;
      for (let a = 0; a < Math.PI * 2 && clear; a += 0.05) {
        const x = cx + Math.cos(a) * r * WORLD_W * 0.5;
        const z = cz + Math.sin(a) * r * WORLD_H * 0.5;
        if (sample(this.hgt, x, z) > -12) clear = false;
      }
      if (clear) {
        lanes.push(r);
        r -= 0.12;
      }
    }
    if (!lanes.length) lanes.push(1.25);
    const n = Math.min(4, lanes.length + 1);
    for (let i = 0; i < n; i++) {
      this.boats.push({
        r: lanes[i % lanes.length],
        a: hash01(i * 71 + 5) * Math.PI * 2,
        speed: (0.012 + hash01(i * 3) * 0.01) * (i % 2 ? -1 : 1),
      });
    }
    const k = boatKit();
    this.boatMesh = new THREE.InstancedMesh(k.fill, this.solid, n);
    this.boatHull = new THREE.InstancedMesh(k.hull, this.hullMat, n);
    this.boatHull.instanceMatrix = this.boatMesh.instanceMatrix;
    this.boatMesh.frustumCulled = this.boatHull.frustumCulled = false;
    const c = new THREE.Color(1, 1, 1);
    for (let i = 0; i < n; i++) this.boatMesh.setColorAt(i, c);
    this.scene.add(this.boatHull, this.boatMesh);
    this.stepBoats(0);
  }

  stepBoats(t) {
    if (!this.boatMesh) return;
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    this.boats.forEach((b, i) => {
      const a = b.a + t * b.speed;
      const x = WORLD_W / 2 + Math.cos(a) * b.r * WORLD_W * 0.5;
      const z = WORLD_H / 2 + Math.sin(a) * b.r * WORLD_H * 0.5;
      const tx = -Math.sin(a) * WORLD_W * Math.sign(b.speed);
      const tz = Math.cos(a) * WORLD_H * Math.sign(b.speed);
      q.setFromAxisAngle(up, Math.atan2(tx, tz));
      const roll = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.sin(t * 1.7 + i) * 0.06);
      q.multiply(roll);
      m4.compose(new THREE.Vector3(x, 0.4 + Math.sin(t * 2 + i) * 0.4, z), q, new THREE.Vector3(1.5, 1.5, 1.5));
      this.boatMesh.setMatrixAt(i, m4);
    });
    this.boatMesh.instanceMatrix.needsUpdate = true;
  }

  // ----- flags -----

  // sites: layout sites; state: { bloods: Map, me, dim: Set }
  setSites(sites, state) {
    const visible = sites.filter(s => !s.locked && !s.anon);
    const n = Math.max(1, visible.length);
    if (!this.flagMeshes || this.flagCap < n) this.makeFlagMeshes(Math.max(n, 48));
    const prev = this.siteIndex;
    this.siteIndex = new Map();
    visible.forEach((s, i) => {
      const old = prev.get(s.id);
      const rec = {
        i,
        s,
        solved: s.solved,
        blood: state.bloods && state.bloods.get(s.id),
        dim: state.dim && state.dim.has(s.id),
        raise: old ? old.raise : 1,
        hover: old ? old.hover : 0,
      };
      if (old && !old.solved && s.solved) rec.raise = 0;
      rec.mine = !!rec.blood && state.me != null && Number(rec.blood.account_id) === Number(state.me);
      this.siteIndex.set(s.id, rec);
    });
    for (const m of Object.values(this.flagMeshes)) m.count = visible.length;
    for (const rec of this.siteIndex.values()) this.writeFlag(rec);
    this.touchFlags();
    this.setClouds(sites);
    this.syncKeepers(prev);
  }

  // One keeper per first blood, in the colours of the team that took it.
  // A blood that is new since the last call (live) drops in from the sky.
  syncKeepers(prev) {
    const seen = new Set();
    for (const rec of this.siteIndex.values()) {
      if (!rec.blood) continue;
      const id = rec.s.id;
      const acct = Number(rec.blood.account_id);
      const look = keeperLook(acct, this.looks && this.looks.get(acct));
      const key = lookKey(look);
      seen.add(id);
      let k = this.keeperBy.get(id);
      if (k && k.acct === acct && k.key === key) continue;
      if (k) this.keepers.remove(k.group, k.shadow);
      const geo = keeperGeometry(look, { part, kit });
      const group = new THREE.Group();
      const hull = new THREE.Mesh(geo.hull, this.flagHull);
      const fill = new THREE.Mesh(geo.fill, this.flagSolid);
      hull.frustumCulled = fill.frustumCulled = false;
      group.add(hull, fill);
      const cg = chuteGeometry({ part, kit });
      const chute = new THREE.Group();
      chute.add(new THREE.Mesh(cg.hull, this.flagHull), new THREE.Mesh(cg.fill, this.flagSolid));
      for (const m of chute.children) m.frustumCulled = false;
      chute.visible = false;
      group.add(chute);
      const old = prev.get(id);
      const shadow = new THREE.Mesh(this.keeperDisc, this.keeperShadow);
      shadow.rotation.x = -Math.PI / 2;
      shadow.renderOrder = 1;
      k = { group, shadow, chute, acct, key, phase: hash01(id * 31 + 7), drop: old && !old.blood ? 0 : 1 };
      this.keeperBy.set(id, k);
      this.keepers.add(group, shadow);
    }
    for (const [id, k] of this.keeperBy) {
      if (seen.has(id)) continue;
      this.keepers.remove(k.group, k.shadow);
      this.keeperBy.delete(id);
    }
    // Place them now, but with still = false and no time passing, so a new
    // keeper's drop stays at its start: `still` would land it at once and the
    // parachute would never show. Calm mode still lands it on its next frame.
    this.stepKeepers(this.time.value, 0, false);
  }

  // Saved keeper looks by account id (Map); the rest are automatic.
  setLooks(looks) {
    this.looks = looks;
    if (this.siteIndex.size) this.syncKeepers(this.siteIndex);
  }

  // Stand each keeper on its flag's base, hand on the pole, turned towards
  // the camera; idle hops and the landing squash. True while one is landing.
  stepKeepers(t, dt, still) {
    let busy = false;
    const yaw = this.viewYaw;
    const sy = Math.sin(yaw);
    const cy = Math.cos(yaw);
    for (const [id, k] of this.keeperBy) {
      const rec = this.siteIndex.get(id);
      if (!rec) {
        k.group.visible = k.shadow.visible = false;
        continue;
      }
      const s = rec.s;
      // On an island, keepers elsewhere step out of the way.
      const r = s.region;
      const near = r ? this.focusOn(r.x, r.y) : this.focusAt(s.x, s.y);
      if (near < 0.03) {
        k.group.visible = k.shadow.visible = false;
        continue;
      }
      const hs = (1 + rec.hover * 0.28) * KEEPER_SCALE * near;
      const y = (s.h || 0) * this.liftAt(s.x, s.y) + 2.5 * (hs / KEEPER_SCALE);
      if (k.drop < 1) {
        k.drop = still ? 1 : Math.min(1, k.drop + dt / 2.2);
        busy = true;
      }
      let off = 0;
      let sq = 1;
      let canopy = 0;
      let tip = 0;
      if (k.drop < 0.7) {
        // Floating down under the parachute, swaying.
        const p = k.drop / 0.7;
        off = 150 * (1 - p) * (1 - p * 0.35);
        canopy = 1;
        tip = Math.sin(p * 9) * 0.12 * (1 - p);
      } else if (k.drop < 1) {
        const q = (k.drop - 0.7) / 0.3;
        const w = Math.sin(q * Math.PI) * (1 - q * 0.4);
        sq = 1 - 0.3 * w;
        canopy = Math.max(0, 1 - q * 2.4);
      } else if (!still) {
        const u = (t * 0.17 + k.phase) % 1;
        if (u < 0.09) off = Math.sin((u / 0.09) * Math.PI) * 3.2;
        sq = 1 + 0.025 * Math.sin(t * 2.4 + k.phase * 6.28);
      }
      // The keeper stands POLE_X to the left of the pole, as seen from the camera.
      const d = POLE_X * hs;
      k.group.position.set(s.x - d * cy, y + off, s.y + d * sy);
      k.group.rotation.set(0, yaw, 0);
      k.group.rotateZ(tip);
      k.chute.visible = canopy > 0;
      if (canopy > 0) k.chute.scale.set(1 + (1 - canopy) * 0.3, canopy, 1 + (1 - canopy) * 0.3);
      k.group.scale.set(hs * (2 - sq), hs * sq, hs * (2 - sq));
      k.group.visible = true;
      // A shadow on the base, smaller and fainter the higher the keeper is.
      const f = 1 - Math.min(1, off / 140);
      k.shadow.position.set(k.group.position.x + 0.6 * hs, y + 0.15, k.group.position.z + 0.6 * hs);
      k.shadow.scale.setScalar(hs * (2.2 + 2.6 * f));
      k.shadow.visible = true;
    }
    return busy;
  }

  makeFlagMeshes(cap) {
    if (this.flagMeshes) {
      this.flags.clear();
    }
    this.flagCap = cap;
    const W = 26;
    const H = 16;
    const cloth = new THREE.PlaneGeometry(W, H, 12, 3);
    cloth.translate(W / 2, -H / 2, 0);
    const phase = new Float32Array(cap);
    for (let i = 0; i < cap; i++) phase[i] = hash01(i * 19 + 3) * 6.28;
    cloth.setAttribute("aPhase", new THREE.InstancedBufferAttribute(phase, 1));
    const pen = new THREE.PlaneGeometry(13, 8, 8, 2);
    pen.translate(6.5, -4, 0);
    pen.setAttribute("aPhase", new THREE.InstancedBufferAttribute(phase.slice(), 1));

    const base = kit([
      part(new THREE.CylinderGeometry(6.2, 7.4, 2.6, 16), "#ffffff", { y: 1.3 }),
    ]);
    const pole = kit([part(new THREE.CylinderGeometry(0.85, 0.85, 1, 6), "#3b2a35", { y: 0.5 })]);
    const knob = kit([part(new THREE.IcosahedronGeometry(1.9, 0), "#ffc93c", {})]);

    const mk = (geo, mat) => {
      const m = new THREE.InstancedMesh(geo, mat, cap);
      m.frustumCulled = false;
      m.count = 0;
      return m;
    };
    this.flagMeshes = {
      baseHull: mk(base.hull, this.flagHull),
      base: mk(base.fill, this.flagSolid),
      pole: mk(pole.fill, this.flagSolid),
      knob: mk(knob.fill, this.flagSolid),
      cloth: mk(cloth, clothMaterial(0, W, H, this.time)),
      pennant: mk(pen, clothMaterial(1, 13, 8, this.time)),
    };
    this.flagMeshes.baseHull.instanceMatrix = this.flagMeshes.base.instanceMatrix;
    const white = new THREE.Color(1, 1, 1);
    for (let i = 0; i < cap; i++) {
      for (const k of ["base", "pole", "knob", "cloth", "pennant"]) this.flagMeshes[k].setColorAt(i, white);
    }
    this.flags.add(...Object.values(this.flagMeshes));
  }

  writeFlag(rec) {
    const M = this.flagMeshes;
    const { s, i } = rec;
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const hs = 1 + rec.hover * 0.28;
    const poleH = (34 + (s.v || 0.4) * 20) * hs;
    const y = (s.h || 0) * this.liftAt(s.x, s.y);
    const P = (x, yy, z) => new THREE.Vector3(x, yy, z);

    m4.compose(P(s.x, y - 0.4, s.y), q, P(hs, hs, hs));
    M.base.setMatrixAt(i, m4);
    m4.compose(P(s.x, y, s.y), q, P(hs, poleH, hs));
    M.pole.setMatrixAt(i, m4);
    m4.compose(P(s.x, y + poleH + 1, s.y), q, P(hs, hs, hs));
    M.knob.setMatrixAt(i, m4);
    const r = easeOutBack(rec.raise);
    const top = y + poleH - 1 - (1 - Math.min(1, rec.raise)) * poleH * 0.6;
    m4.compose(P(s.x + 0.6, top, s.y), q, P(hs * Math.max(0.001, r), hs * Math.max(0.001, r), hs));
    M.cloth.setMatrixAt(i, m4);
    const pv = rec.blood ? hs : 0.0001;
    m4.compose(P(s.x + 0.6, y + poleH * 0.52, s.y), q, P(pv, pv, pv));
    M.pennant.setMatrixAt(i, m4);

    const c = new THREE.Color();
    const tint = arr => c.setRGB(...arr);
    if (rec.solved) tint(hex("#ffc93c"));
    else tint(hex("#fffaf0"));
    if (rec.dim) c.lerp(new THREE.Color(...hex("#8a93a8")), 0.75);
    M.cloth.setColorAt(i, c);
    tint(rec.mine ? hex("#ffc93c") : hex("#fff4dc"));
    if (rec.dim) c.lerp(new THREE.Color(...hex("#8a93a8")), 0.6);
    M.base.setColorAt(i, c);
    tint(hex("#ff3b4e"));
    M.pennant.setColorAt(i, c);
  }

  touchFlags() {
    for (const m of Object.values(this.flagMeshes)) {
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
  }

  setHover(id) {
    this.hoverId = id;
  }

  // ----- clouds: locked and uncharted sites stay under them -----

  buildClouds() {
    const k = cloudKit();
    this.cloudCap = 200;
    this.cloudMesh = new THREE.InstancedMesh(k.fill, this.solid, this.cloudCap);
    this.cloudHull = new THREE.InstancedMesh(k.hull, this.hullMat, this.cloudCap);
    this.cloudHull.instanceMatrix = this.cloudMesh.instanceMatrix;
    this.cloudMesh.frustumCulled = this.cloudHull.frustumCulled = false;
    this.cloudMesh.count = this.cloudHull.count = 0;
    const c = new THREE.Color(1, 1, 1);
    for (let i = 0; i < this.cloudCap; i++) this.cloudMesh.setColorAt(i, c);
    this.scene.add(this.cloudHull, this.cloudMesh);
    // A frame of clouds around the edge of the world.
    this.frameClouds = [];
    for (let i = 0; i < 22; i++) {
      const a = (i / 22) * Math.PI * 2 + hash01(i) * 0.2;
      const rr = 1.08 + hash01(i * 5 + 1) * 0.22;
      this.frameClouds.push({
        x: WORLD_W / 2 + Math.cos(a) * WORLD_W * 0.56 * rr,
        y: 70 + hash01(i * 3) * 30,
        z: WORLD_H / 2 + Math.sin(a) * WORLD_H * 0.6 * rr,
        s: 1.6 + hash01(i * 7 + 2) * 1.2,
        ph: hash01(i * 11) * 6.28,
      });
    }
  }

  setClouds(sites) {
    const need = new Set();
    for (const s of sites) {
      if (!s.locked && !s.anon) continue;
      need.add(s.id);
      const cur = this.cloudSpots.get(s.id);
      if (!cur) {
        this.cloudSpots.set(s.id, { x: s.x, y: (s.h || 8) + 22, z: s.y, s: 1.15 + hash01(s.id) * 0.3, a: 1, leaving: false, ph: hash01(s.id * 3) * 6.28 });
      } else {
        cur.x = s.x;
        cur.z = s.y;
        cur.leaving = false;
        cur.a = 1;
      }
    }
    for (const [id, c] of this.cloudSpots) {
      if (!need.has(id) && !c.leaving) {
        c.leaving = true;
        c.t0 = this.time.value;
        c.dir = hash01(id * 5) > 0.5 ? 1 : -1;
      }
    }
  }

  stepClouds(t, still) {
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    let i = 0;
    let moving = false;
    const put = (x, y, z, s) => {
      if (i >= this.cloudCap) return;
      m4.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(s, s, s));
      this.cloudMesh.setMatrixAt(i++, m4);
    };
    for (const c of this.frameClouds) {
      const bob = still ? 0 : Math.sin(t * 0.25 + c.ph) * 6;
      put(c.x + bob, c.y, c.z, c.s);
    }
    for (const [id, c] of this.cloudSpots) {
      const bob = still ? 0 : Math.sin(t * 0.6 + c.ph) * 1.5;
      if (c.leaving) {
        const e = still ? 1 : Math.min(1, (t - c.t0) / 1.8);
        if (e >= 1) {
          this.cloudSpots.delete(id);
          continue;
        }
        moving = true;
        const k = e * e;
        put(c.x + c.dir * k * 60, c.y + k * 40, c.z - k * 20, c.s * (1 - k));
      } else put(c.x, c.y + bob, c.z, c.s);
    }
    this.cloudMesh.count = this.cloudHull.count = i;
    this.cloudMesh.instanceMatrix.needsUpdate = true;
    return moving;
  }

  // ----- effects -----

  buildFx() {
    this.rings = [];
    for (let i = 0; i < 6; i++) {
      const mat = new THREE.ShaderMaterial({
        transparent: true,
        depthTest: false,
        depthWrite: false,
        uniforms: { uColor: { value: new THREE.Vector3(1, 1, 1) }, uA: { value: 0 }, uInk: { value: v3(PALETTE.ink) } },
        vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
        fragmentShader: `uniform vec3 uColor; uniform vec3 uInk; uniform float uA; varying vec2 vUv;
          void main(){ float r = length(vUv - 0.5) * 2.0; float band = smoothstep(0.78, 0.8, r) * (1.0 - smoothstep(0.96, 0.98, r));
            float ink = smoothstep(0.72, 0.74, r) * (1.0 - smoothstep(0.78, 0.8, r)) + smoothstep(0.96, 0.98, r) * (1.0 - smoothstep(1.0, 1.02, r));
            vec3 c = mix(uColor, uInk, ink / max(band + ink, 1e-3));
            float a = clamp(band + ink, 0.0, 1.0) * uA; if (a < 0.01) discard; gl_FragColor = vec4(c, a); }`,
      });
      const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
      m.rotation.x = -Math.PI / 2;
      m.visible = false;
      m.renderOrder = 10;
      this.fx.add(m);
      this.rings.push({ m, t0: -10, dur: 1.4, max: 60 });
    }
    // Confetti: one burst at a time per slot.
    const N = 70;
    this.bursts = [];
    for (let b = 0; b < 3; b++) {
      const g = new THREE.BufferGeometry();
      const vel = new Float32Array(N * 3);
      const col = new Float32Array(N * 3);
      const pal = ["#ffc93c", "#ff3b4e", "#62d3d0", "#fffaf0", "#86d45c"].map(hex);
      for (let i = 0; i < N; i++) {
        const a = hash01(i * 7 + b * 131) * Math.PI * 2;
        const sp = 30 + hash01(i * 13 + b) * 60;
        vel.set([Math.cos(a) * sp, 70 + hash01(i * 3 + b * 7) * 80, Math.sin(a) * sp], i * 3);
        col.set(pal[i % pal.length], i * 3);
      }
      g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(N * 3), 3));
      g.setAttribute("aVel", new THREE.BufferAttribute(vel, 3));
      g.setAttribute("aCol", new THREE.BufferAttribute(col, 3));
      const mat = new THREE.ShaderMaterial({
        transparent: true,
        depthTest: false,
        uniforms: { uO: { value: new THREE.Vector3() }, uT: { value: 0 }, uPx: { value: 8 }, uInk: { value: v3(PALETTE.ink) } },
        vertexShader: `attribute vec3 aVel; attribute vec3 aCol; uniform vec3 uO; uniform float uT; uniform float uPx; varying vec3 vC; varying float vA;
          void main(){ vec3 p = uO + aVel * uT + vec3(0.0, -150.0, 0.0) * uT * uT; vC = aCol; vA = 1.0 - smoothstep(1.0, 1.6, uT);
            gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); gl_PointSize = uPx; }`,
        fragmentShader: `uniform vec3 uInk; varying vec3 vC; varying float vA;
          void main(){ vec2 d = abs(gl_PointCoord - 0.5); float e = max(d.x, d.y); vec3 c = e > 0.32 ? uInk : vC; gl_FragColor = vec4(c, vA); }`,
      });
      const p = new THREE.Points(g, mat);
      p.visible = false;
      p.frustumCulled = false;
      p.renderOrder = 11;
      this.fx.add(p);
      this.bursts.push({ p, t0: -10 });
    }
  }

  burst(site, kind) {
    const t = this.time.value;
    const y = (site.h || 0) + 1;
    const ringFree = () => this.rings.reduce((a, b) => (a.t0 < b.t0 ? a : b));
    const add = (delay, color, max) => {
      const r = ringFree();
      r.t0 = t + delay;
      r.max = max;
      r.m.position.set(site.x, y, site.y);
      r.m.material.uniforms.uColor.value.set(...hex(color));
    };
    if (kind === 2) {
      add(0, "#ff3b4e", 90);
      add(0.25, "#ffc93c", 70);
    } else {
      add(0, "#ffc93c", 70);
      add(0.2, "#fffaf0", 50);
    }
    const b = this.bursts.reduce((a, c) => (a.t0 < c.t0 ? a : c));
    b.t0 = t;
    b.p.material.uniforms.uO.value.set(site.x, y + 30, site.y);
  }

  stepFx(t) {
    let active = false;
    for (const r of this.rings) {
      const e = (t - r.t0) / r.dur;
      if (e < 0 || e > 1) {
        r.m.visible = false;
        if (e < 0) active = true;
        continue;
      }
      active = true;
      r.m.visible = true;
      const s = 6 + (r.max - 6) * (1 - Math.pow(1 - e, 3));
      r.m.scale.set(s, s, s);
      r.m.material.uniforms.uA.value = 1 - e * e;
    }
    for (const b of this.bursts) {
      const e = t - b.t0;
      b.p.visible = e >= 0 && e < 1.6;
      if (b.p.visible) {
        active = true;
        b.p.material.uniforms.uT.value = e;
      }
    }
    return active;
  }

  // ----- per frame -----

  setView(cx, cz, scale, vw, vh, dpr) {
    const cam = this.camera;
    cam.left = -vw / (2 * scale);
    cam.right = vw / (2 * scale);
    cam.top = vh / (2 * scale);
    cam.bottom = -vh / (2 * scale);
    const D = 2400;
    cam.position.set(cx, D * Math.sin(TILT), cz + D * Math.cos(TILT));
    cam.lookAt(cx, 0, cz);
    this.viewYaw = 0;
    cam.updateProjectionMatrix();
    this.view = cam;
    this.setLines(scale, vw, vh, dpr);
  }

  // A perspective view that lands on setView's picture as fov goes to zero:
  // `scale` is px per world unit at the look-at point, tilt is the camera's
  // elevation, yaw turns it around the look-at point, and (ox, oy) moves the
  // look-at point off the centre of the screen.
  setOrbit({ cx, cz, scale, tilt = TILT, yaw = 0, fov = 30, ox = 0, oy = 0 }, vw, vh, dpr) {
    const cam = this.persp;
    const half = (fov * Math.PI) / 360;
    const D = vh / 2 / scale / Math.tan(half);
    const ce = Math.cos(tilt);
    cam.fov = fov;
    cam.aspect = vw / vh;
    cam.near = Math.max(5, D - 2600);
    cam.far = D + 7000;
    cam.position.set(cx + D * ce * Math.sin(yaw), D * Math.sin(tilt), cz + D * ce * Math.cos(yaw));
    cam.up.set(0, 1, 0);
    cam.lookAt(cx, 0, cz);
    this.viewYaw = yaw;
    if (ox || oy) cam.setViewOffset(vw, vh, -ox, -oy, vw, vh);
    else cam.clearViewOffset();
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    this.view = cam;
    this.setLines(scale, vw, vh, dpr);
  }

  // Raise one island (centre x/z, radius R) by `lift`, muting the rest;
  // k blends it in (0 = off).
  setFocus(x, z, R, lift, k) {
    const u = FOCUS.uFocus.value;
    if (u.x === x && u.y === z && u.z === R && u.w === lift && FOCUS.uFocusK.value === k) return;
    u.set(x, z, R, lift);
    FOCUS.uFocusK.value = k;
    // Flags are placed from JS at the raised ground height.
    if (this.flagMeshes) {
      for (const rec of this.siteIndex.values()) this.writeFlag(rec);
      this.touchFlags();
    }
  }

  // The height factor at a ground point (same falloff as the shaders).
  // 1 for the focused island's centre (or with no focus), else fades with k.
  focusOn(x, z) {
    const u = FOCUS.uFocus.value;
    const k = FOCUS.uFocusK.value;
    if (!k || (Math.abs(u.x - x) < 1e-3 && Math.abs(u.y - z) < 1e-3)) return 1;
    return 1 - k;
  }

  // 1 inside the focused island (or with no focus), 0 well outside it.
  focusAt(x, z) {
    const u = FOCUS.uFocus.value;
    const k = FOCUS.uFocusK.value;
    if (!k) return 1;
    const d = Math.hypot(x - u.x, z - u.y) / Math.max(u.z, 1);
    const t = Math.min(1, Math.max(0, (d - 0.92) / (1.18 - 0.92)));
    return 1 - k * t * t * (3 - 2 * t);
  }

  liftAt(x, z) {
    const u = FOCUS.uFocus.value;
    const k = FOCUS.uFocusK.value;
    if (!k || u.w === 1) return 1;
    const d = Math.hypot(x - u.x, z - u.y) / Math.max(u.z, 1);
    const t = Math.min(1, Math.max(0, (d - 0.92) / (1.18 - 0.92)));
    return 1 + (u.w - 1) * (1 - t * t * (3 - 2 * t)) * k;
  }

  // Screen position (CSS px) of a world point, through the current camera.
  // h: ground height (raised with the focus); top: a rigid height above it.
  screen(x, h, z, vw, vh, top = 0) {
    const v = this._v || (this._v = new THREE.Vector3());
    v.set(x, h * this.liftAt(x, z) + top, z);
    this.view.updateMatrixWorld();
    v.project(this.view);
    return [((v.x + 1) / 2) * vw, ((1 - v.y) / 2) * vh, v.z];
  }

  // The sea-level point under a screen position, through the current camera.
  pick(px, py, vw, vh) {
    const rc = this._rc || (this._rc = new THREE.Raycaster());
    const ndc = new THREE.Vector2((px / vw) * 2 - 1, 1 - (py / vh) * 2);
    rc.setFromCamera(ndc, this.view);
    const o = rc.ray.origin;
    const d = rc.ray.direction;
    if (Math.abs(d.y) < 1e-6) return null;
    const t = -o.y / d.y;
    if (t < 0) return null;
    return [o.x + d.x * t, o.z + d.z * t];
  }

  setLines(scale, vw, vh, dpr) {
    const px = Math.min(2.2, Math.max(0.35, (scale - 0.35) * 1.5)) * dpr;
    this.hull.uPx.value = px;
    this.hull.uRes.value.set(vw * dpr, vh * dpr);
    if (this.landMat) this.landMat.uniforms.uLinePx.value = Math.min(2.6, Math.max(1.2, scale * 1.8)) * dpr;
    for (const b of this.bursts) b.p.material.uniforms.uPx.value = Math.max(4, 7 * Math.min(1.6, scale)) * dpr;
  }

  setSize(vw, vh, dpr) {
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(vw, vh, false);
  }

  // Returns true while something is still animating on its own.
  render(t, dt, still) {
    this.time.value = t;
    if (this.landMat) this.landMat.uniforms.uTime.value = t;
    if (this.water) this.water.material.uniforms.uTime.value = t;
    let busy = this.stepClouds(t, still);
    if (!still) this.stepBoats(t);
    if (this.flagMeshes) {
      let touched = false;
      for (const rec of this.siteIndex.values()) {
        const target = rec.s.id === this.hoverId ? 1 : 0;
        let changed = false;
        if (Math.abs(rec.hover - target) > 0.002) {
          rec.hover += (target - rec.hover) * (1 - Math.exp(-dt * 14));
          changed = true;
        } else if (rec.hover !== target) {
          rec.hover = target;
          changed = true;
        }
        if (rec.raise < 1) {
          rec.raise = still ? 1 : Math.min(1, rec.raise + dt / 0.9);
          changed = true;
        }
        if (changed) {
          this.writeFlag(rec);
          touched = true;
          busy = true;
        }
      }
      if (touched) this.touchFlags();
    }
    if (this.stepFx(t)) busy = true;
    if (this.keeperBy.size && this.stepKeepers(t, dt, still)) busy = true;
    this.renderer.render(this.scene, this.view);
    return busy;
  }

  dispose() {
    this.renderer.dispose();
  }
}

function sample(arr, x, z) {
  const fx = Math.min(NX - 1.001, Math.max(0, (x - X0) / CELL));
  const fz = Math.min(NZ - 1.001, Math.max(0, (z - Z0) / CELL));
  const ix = Math.floor(fx);
  const iz = Math.floor(fz);
  const tx = fx - ix;
  const tz = fz - iz;
  const i = iz * NX + ix;
  const a = arr[i];
  const b = arr[i + 1];
  const c = arr[i + NX];
  const d = arr[i + NX + 1];
  return (a * (1 - tx) + b * tx) * (1 - tz) + (c * (1 - tx) + d * tx) * tz;
}

function easeOutBack(x) {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  const t = Math.min(1, Math.max(0, x));
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}
export { part, kit, TOON_GLSL, LIGHT, SHADE };
