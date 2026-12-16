// The gramophone, built from code like the rest of the world: a wooden box,
// a picture-disc record, a tonearm that swings on and walks in with the song,
// a brass horn that breathes with the music, and a crank.
//
// The record is a picture disc: the track's video plays on the vinyl and stays
// upright so it can be watched, while the grooves and the label (colour, title)
// turn over it. Tracks without pictures get plain black vinyl.
//
// It can be handled: drag to turn the machine, wheel to zoom, click the record
// to play or pause, drag the tonearm across the record to seek.
//
// Loaded on demand when the player opens the gramophone (see
// components/gramophone.js). Uses its own materials rather than World's so
// the island focus on the board never dims it.
import * as THREE from "three";
import { part, kit, TOON_GLSL, LIGHT, SHADE } from "../map/world3d.js";

const INK = "#1b1630";
const WOOD = "#c97b45";
const WOOD_DARK = "#8f4f2c";
const WOOD_LIGHT = "#e09a5c";
const BRASS = "#ffc93c";
const BRASS_DARK = "#e0a020";
const FELT = "#7a2a3a";

// Platter centre, record size and heights.
const PX = -2;
const PZ = 0.5;
const REC_R = 10.6;
const REC_Y = 11.85; // record centre; top face at 12.1
const REC_TOP = 12.1;
const PIVOT = new THREE.Vector3(11.8, 13.2, -6.6);
const ARM_L = 14.2;
// The needle runs from the outer groove to the label edge over the song.
const LABEL = 0.3; // label radius, as a fraction of the record's
const GROOVE_OUT = 9.9;
const GROOVE_IN = REC_R * LABEL + 0.7;

// The camera's default place, and the limits the player can drag it to.
const VIEW = { yaw: 0.42, tilt: 0.42, zoom: 1 };
const TILT_MIN = 0.12;
const TILT_MAX = 1.25;
const ZOOM_MIN = 0.8;
const ZOOM_MAX = 2.2;

function toonMaterial(side = THREE.FrontSide) {
  return new THREE.ShaderMaterial({
    vertexColors: true,
    side,
    uniforms: { uLight: { value: LIGHT }, uShade: { value: SHADE } },
    vertexShader: /* glsl */ `
      varying vec3 vC;
      varying vec3 vN;
      void main() {
        vN = normalize(mat3(modelMatrix) * normal);
        vC = color;
        gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vC;
      varying vec3 vN;
      ${TOON_GLSL}
      void main() { gl_FragColor = vec4(toon(vC, vN), 1.0); }`,
  });
}

function inkMaterial(shared) {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: shared,
    vertexShader: /* glsl */ `
      uniform float uPx;
      uniform vec2 uRes;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vec3 wn = normalize(mat3(modelMatrix) * normal);
        vec4 clip = projectionMatrix * viewMatrix * wp;
        vec2 cn = (projectionMatrix * viewMatrix * vec4(wn, 0.0)).xy;
        float len = length(cn);
        if (len > 1e-5) clip.xy += cn / len * uPx / uRes * 2.0 * clip.w;
        gl_Position = clip;
      }`,
    fragmentShader: /* glsl */ `
      void main() { gl_FragColor = vec4(${new THREE.Color(INK).toArray().map(v => v.toFixed(4)).join(", ")}, 1.0); }`,
  });
}

// The record's top: the picture (upright) under the grooves and label (turning).
function discMaterial(overTex, blank) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uOver: { value: overTex },
      uPic: { value: blank },
      uHasPic: { value: 0 },
      uAspect: { value: 16 / 9 },
      uSpin: { value: 0 },
      uView: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uOver;
      uniform sampler2D uPic;
      uniform float uHasPic;
      uniform float uAspect;
      uniform float uSpin;
      uniform float uView;
      varying vec2 vUv;
      vec2 turn(vec2 p, float a) {
        float c = cos(a), s = sin(a);
        return vec2(c * p.x - s * p.y, s * p.x + c * p.y);
      }
      void main() {
        vec2 p = vUv - 0.5;
        float r = length(p) * 2.0;
        vec3 col = vec3(${new THREE.Color(INK).toArray().map(v => v.toFixed(4)).join(", ")});
        if (uHasPic > 0.5) {
          // Upright for the viewer: undo the camera's turn around the record.
          vec2 v = turn(p, uView);
          // Cover the disc with the middle of the frame.
          vec2 st = vec2(v.x / max(uAspect, 1.0), v.y * min(uAspect, 1.0)) + 0.5;
          vec3 pic = texture2D(uPic, st).rgb;
          col = mix(col, pic, smoothstep(1.0, 0.95, r));
        }
        vec4 o = texture2D(uOver, turn(p, uSpin) + 0.5);
        gl_FragColor = vec4(mix(col, o.rgb, o.a), 1.0);
      }`,
  });
}

// Where the needle sits for a yaw `a` of the arm (the arm points along -x).
const needleAt = a => [PIVOT.x - ARM_L * Math.cos(a), PIVOT.z + ARM_L * Math.sin(a)];
// The yaw that puts the needle at radius r from the spindle.
function yawFor(r) {
  let lo = -0.4;
  let hi = Math.PI / 2;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    const [x, z] = needleAt(mid);
    // Distance grows with the yaw on this side of the platter.
    if (Math.hypot(x - PX, z - PZ) < r) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}
const YAW_REST = 1.42;
const YAW_OUT = yawFor(GROOVE_OUT);
const YAW_IN = yawFor(GROOVE_IN);

const isLatin = s => /^[\u0000-ɏ -⁯\s]*$/.test(s);

function fitFont(ctx, text, weight, size, family, maxW) {
  let px = size;
  do {
    ctx.font = `${weight} ${px}px ${family}`;
    if (ctx.measureText(text).width <= maxW) break;
    px -= 2;
  } while (px > 14);
  return px;
}

// Text along a circle, centred on the top (sign 1) or the bottom (sign -1).
function arcText(ctx, text, cx, cy, r, sign) {
  const widths = [...text].map(ch => ctx.measureText(ch).width);
  const total = widths.reduce((a, b) => a + b, 0) * 1.04;
  let ang = -Math.PI / 2 - (sign * total) / r / 2;
  if (sign < 0) ang = Math.PI / 2 + total / r / 2;
  [...text].forEach((ch, i) => {
    const w = widths[i] * 1.04;
    const mid = ang + (sign * w) / r / 2;
    ctx.save();
    ctx.translate(cx + r * Math.cos(mid), cy + r * Math.sin(mid));
    ctx.rotate(mid + (sign * Math.PI) / 2);
    ctx.fillText(ch, 0, 0);
    ctx.restore();
    ang += (sign * w) / r;
  });
}

const DISPLAY = '"Barlow Condensed", "Arial Narrow", sans-serif';
const SANS = '"Barlow", system-ui, sans-serif';

export async function fontsReady() {
  try {
    await Promise.all([
      document.fonts.load(`800 60px "Barlow Condensed"`),
      document.fonts.load(`600 30px "Barlow"`),
    ]);
  } catch (e) {
    /* fall back to system fonts */
  }
}

// What turns on the record: groove rings (see-through, so a picture shows
// under them) and the label with the title.
function paintRecord(canvas, track, picture) {
  const S = canvas.width;
  const c = S / 2;
  const R = S / 2 - 2;
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, S, S);
  const label = R * LABEL;
  // Grooves: faint over black vinyl, darker over a picture so they still read.
  let i = 0;
  for (let r = R * 0.965; r > label + 10; r -= 6, i++) {
    const gap = i % 23 === 11;
    ctx.strokeStyle = gap
      ? picture ? "rgba(27,22,48,0.55)" : "rgba(255,244,220,0.12)"
      : picture ? `rgba(27,22,48,${i % 2 ? 0.16 : 0.08})` : `rgba(255,244,220,${i % 2 ? 0.05 : 0.025})`;
    ctx.lineWidth = gap ? 4 : 2;
    ctx.beginPath();
    ctx.arc(c, c, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  // The outer lip and a spoke of light, so the turning shows over any picture.
  ctx.strokeStyle = INK;
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.arc(c, c, R - 4, 0, Math.PI * 2);
  ctx.stroke();

  // Label.
  const col = track.color || BRASS;
  ctx.fillStyle = col;
  ctx.beginPath();
  ctx.arc(c, c, label, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 7;
  ctx.stroke();
  ctx.strokeStyle = "rgba(27,22,48,0.55)";
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(c, c, label * 0.78, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = INK;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const title = (track.title || "").trim();
  const artist = (track.artist || "").trim();
  if (isLatin(title) && title.length <= 26) {
    fitFont(ctx, title.toUpperCase(), 800, 40, DISPLAY, label * 2.2);
    arcText(ctx, title.toUpperCase(), c, c, label * 0.6, 1);
  } else {
    // Joined scripts (Arabic, Japanese) stay on one straight line.
    fitFont(ctx, title, 800, 38, DISPLAY, label * 1.4);
    ctx.fillText(title, c, c - label * 0.48);
  }
  if (artist) {
    if (isLatin(artist) && artist.length <= 34) {
      fitFont(ctx, artist, 600, 22, SANS, label * 2.0);
      arcText(ctx, artist, c, c, label * 0.6, -1);
    } else {
      fitFont(ctx, artist, 600, 22, SANS, label * 1.3);
      ctx.fillText(artist, c, c + label * 0.5);
    }
  }
  ctx.font = `700 24px ${SANS}`;
  ctx.fillText("33⅓", c - label * 0.5, c);
  ctx.fillText("♪", c + label * 0.5, c + 2);
  // Spindle hole.
  ctx.fillStyle = "#fff4dc";
  ctx.beginPath();
  ctx.arc(c, c, 11, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 4;
  ctx.stroke();
}

export class GramophoneStage {
  // hooks: { toggle(), seek(progress 0..1), changed() }
  constructor(canvas, hooks = {}) {
    this.canvas = canvas;
    this.hooks = hooks;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.renderer.setClearColor(0x000000, 0);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(26, 1, 1, 1000);
    this.ink = { uPx: { value: 2 }, uRes: { value: new THREE.Vector2(1, 1) } };
    this.solid = toonMaterial();
    this.hull = inkMaterial(this.ink);
    this.view = { ...VIEW };
    this.build();
    this.spin = 0;
    this.yaw = YAW_REST;
    this.lift = 1;
    this.crank = 0;
    this.drag = null; // { mode: "orbit" | "arm" | "record", x, y, moved, progress }
    this.last = performance.now();
    this.listen();
  }

  add(group, k) {
    group.add(new THREE.Mesh(k.hull, this.hull), new THREE.Mesh(k.fill, this.solid));
    return group;
  }

  build() {
    const B = THREE;
    const root = new B.Group();
    this.scene.add(root);
    this.root = root;

    // Shadow under the box.
    const shadow = new B.Mesh(
      new B.CircleGeometry(1, 40),
      new B.MeshBasicMaterial({ color: INK, transparent: true, opacity: 0.18, depthWrite: false }),
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.scale.set(22, 17, 1);
    shadow.position.set(0, 0.02, 0.5);
    root.add(shadow);

    // The box.
    const feet = [-13, 13].flatMap(x => [-10.5, 10.5].map(z =>
      part(new B.CylinderGeometry(1.1, 1.4, 1.3, 8), WOOD_DARK, { x, y: 0.65, z })));
    this.add(root, kit([
      ...feet,
      part(new B.BoxGeometry(31, 1.3, 25), WOOD_DARK, { y: 1.95 }),
      part(new B.BoxGeometry(29.6, 7.8, 23.6), WOOD, { y: 6.5 }),
      part(new B.BoxGeometry(30.8, 0.9, 24.8), WOOD_LIGHT, { y: 10.85 }),
      // A front panel and a brass plate.
      part(new B.BoxGeometry(21, 4.6, 0.5), WOOD_DARK, { y: 6.4, z: 11.9 }),
      part(new B.BoxGeometry(7, 1.5, 0.4), BRASS, { y: 6.4, z: 12.25 }),
      // The platter on the deck.
      part(new B.CylinderGeometry(11.3, 11.3, 0.8, 48), FELT, { x: PX, y: 11.45, z: PZ }),
      part(new B.CylinderGeometry(11.9, 11.9, 0.3, 48), WOOD_DARK, { x: PX, y: 11.2, z: PZ }),
      // Speed knob, front left.
      part(new B.CylinderGeometry(1, 1.1, 0.9, 12), BRASS, { x: -12.4, y: 11.7, z: 10 }),
      // Tonearm post.
      part(new B.CylinderGeometry(1.5, 1.9, 2.4, 12), BRASS_DARK, { x: PIVOT.x, y: 12.2, z: PIVOT.z }),
      // Arm rest, where the arm parks.
      part(new B.CylinderGeometry(0.35, 0.35, 2.2, 6), INK, { x: 12.2, y: 12.2, z: 7.4 }),
      part(new B.BoxGeometry(1.6, 0.5, 1.2), INK, { x: 12.2, y: 13.2, z: 7.4 }),
    ]));

    // The record: picture-disc top, ink rim, ink outline. The mesh itself
    // never turns; the grooves and label turn inside the shader.
    this.recCanvas = document.createElement("canvas");
    this.recCanvas.width = this.recCanvas.height = 1024;
    this.recTex = new B.CanvasTexture(this.recCanvas);
    this.recTex.colorSpace = B.NoColorSpace;
    this.recTex.anisotropy = 4;
    this.blank = new B.DataTexture(new Uint8Array([27, 22, 48, 255]), 1, 1);
    this.blank.needsUpdate = true;
    this.disc = discMaterial(this.recTex, this.blank);
    const record = new B.Mesh(new B.CylinderGeometry(REC_R, REC_R, 0.5, 72), [
      new B.MeshBasicMaterial({ color: "#2a2342" }),
      this.disc,
      new B.MeshBasicMaterial({ color: INK }),
    ]);
    record.position.set(PX, REC_Y, PZ);
    const recHull = kit([part(new B.CylinderGeometry(REC_R, REC_R, 0.5, 72), INK, { x: PX, y: REC_Y, z: PZ })]).hull;
    root.add(new B.Mesh(recHull, this.hull), record);
    this.record = record;
    // A still glint across the vinyl: the record turns under it.
    const glint = new B.Mesh(
      new B.RingGeometry(REC_R * 0.36, REC_R * 0.95, 40, 1, -0.5, 0.34),
      new B.MeshBasicMaterial({ color: "#fff4dc", transparent: true, opacity: 0.12, depthWrite: false }),
    );
    glint.rotation.x = -Math.PI / 2;
    glint.position.set(PX, REC_TOP + 0.02, PZ);
    const glint2 = glint.clone();
    glint2.rotation.z = Math.PI;
    root.add(glint, glint2);
    this.add(root, kit([part(new B.CylinderGeometry(0.32, 0.32, 1.3, 10), "#e8eef5", { x: PX, y: 12.6, z: PZ })]));

    // Tonearm: yaw group at the post, lift group inside, arm along -x.
    this.armYaw = new B.Group();
    this.armYaw.position.copy(PIVOT);
    this.armLift = new B.Group();
    this.armYaw.add(this.armLift);
    root.add(this.armYaw);
    this.add(this.armLift, kit([
      part(new B.SphereGeometry(1.35, 12, 8), BRASS, { y: 0 }),
      part(new B.CylinderGeometry(0.45, 0.45, ARM_L - 1.2, 10), "#e8eef5", { x: -(ARM_L - 1.2) / 2 - 0.4, rz: Math.PI / 2 }),
      part(new B.CylinderGeometry(1.1, 1.1, 2.2, 12), INK, { x: 2.4, rz: Math.PI / 2 }),
      // Headshell (with a finger lift) and needle.
      part(new B.BoxGeometry(2.8, 0.7, 1.7), BRASS_DARK, { x: -ARM_L + 0.2, y: -0.2 }),
      part(new B.BoxGeometry(0.5, 0.3, 1.6), BRASS_DARK, { x: -ARM_L + 0.6, y: 0.1, z: 1.4 }),
      part(new B.ConeGeometry(0.28, 0.9, 6), INK, { x: -ARM_L + 0.2, y: -0.85, rx: Math.PI }),
    ]));
    // A fat invisible handle along the arm, so it's easy to grab.
    this.armGrip = new B.Mesh(
      new B.BoxGeometry(ARM_L + 2, 3.2, 3.6),
      new B.MeshBasicMaterial({ visible: false }),
    );
    this.armGrip.position.set(-ARM_L / 2, 0, 0);
    this.armLift.add(this.armGrip);

    // The horn: a flared brass bell on a curved neck, rising from behind the post.
    const prof = [];
    const HL = 19;
    for (let i = 0; i <= 20; i++) {
      const t = i / 20;
      prof.push(new B.Vector2(0.75 + 8.4 * Math.pow(t, 3.1), t * HL));
    }
    const lathe = new B.LatheGeometry(prof, 14);
    this.hornBase = new B.Vector3(13.6, 17.4, -11.4);
    const dir = new B.Vector3(-0.48, 0.52, 0.72).normalize();
    this.horn = new B.Group();
    this.horn.position.copy(this.hornBase);
    this.horn.quaternion.setFromUnitVectors(new B.Vector3(0, 1, 0), dir);
    root.add(this.horn);
    this.add(this.horn, kit([
      part(lathe.clone(), BRASS),
      part(new B.TorusGeometry(9.15, 0.42, 6, 28), BRASS_DARK, { y: HL, rx: Math.PI / 2 }),
    ]));
    // The inside of the bell: darker brass towards the throat. Drawn over the
    // outline's back faces (same depth), hence the polygon offset.
    const inner = lathe.clone();
    const n = inner.attributes.position.count;
    const ic = new Float32Array(n * 3);
    const deep = new B.Color("#6b3a12");
    const rim = new B.Color("#e7a62e");
    for (let i = 0; i < n; i++) {
      const t = inner.attributes.position.getY(i) / HL;
      const cc = deep.clone().lerp(rim, Math.pow(t, 1.6));
      ic.set([cc.r, cc.g, cc.b], i * 3);
    }
    inner.setAttribute("color", new B.BufferAttribute(ic, 3));
    this.horn.add(new B.Mesh(
      inner,
      new B.MeshBasicMaterial({ vertexColors: true, side: B.BackSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }),
    ));

    // Neck: from the top of the post, back and up into the horn's throat.
    const neckCurve = new B.CatmullRomCurve3([
      new B.Vector3(PIVOT.x + 0.6, 12.6, PIVOT.z - 1.2),
      new B.Vector3(PIVOT.x + 1.6, 13.2, PIVOT.z - 4.4),
      new B.Vector3(this.hornBase.x + 0.4, this.hornBase.y - 2.6, this.hornBase.z - 0.6),
      this.hornBase.clone().addScaledVector(dir, 0.6),
    ]);
    this.add(root, kit([part(new B.TubeGeometry(neckCurve, 24, 0.85, 10), BRASS_DARK)]));

    // Crank on the right side; it turns while the record plays.
    this.crankGroup = new B.Group();
    this.crankGroup.position.set(15, 6.6, 2);
    root.add(this.crankGroup);
    this.add(this.crankGroup, kit([
      part(new B.CylinderGeometry(1.3, 1.3, 0.9, 12), BRASS_DARK, { x: 0.45, rz: Math.PI / 2 }),
      part(new B.CylinderGeometry(0.3, 0.3, 2.4, 8), "#e8eef5", { x: 1.6, rz: Math.PI / 2 }),
      part(new B.BoxGeometry(0.6, 4.6, 0.8), "#e8eef5", { x: 2.8, y: 2.0 }),
      part(new B.CylinderGeometry(0.75, 0.75, 2.4, 10), INK, { x: 4.0, y: 4.0, rz: Math.PI / 2 }),
    ]));
  }

  // Paint the record for a track. `picture` is the <video> (or a canvas) to
  // show on the vinyl when the track has pictures.
  setTrack(track, picture) {
    if (this.picTex) {
      this.picTex.dispose();
      this.picTex = null;
    }
    const pics = picture && (track.video || picture instanceof HTMLCanvasElement);
    if (pics) {
      this.picTex = picture instanceof HTMLVideoElement ? new THREE.VideoTexture(picture) : new THREE.CanvasTexture(picture);
      this.picTex.colorSpace = THREE.NoColorSpace;
      this.picTex.minFilter = THREE.LinearFilter;
      this.picTex.generateMipmaps = false;
    }
    paintRecord(this.recCanvas, track, !!pics);
    this.recTex.needsUpdate = true;
    this.picture = pics ? picture : null;
    this.track = track;
  }

  // ----- handling -----

  listen() {
    const el = this.canvas;
    const ray = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -REC_TOP);
    const hitPoint = new THREE.Vector3();
    const pointer = e => {
      const r = el.getBoundingClientRect();
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, this.camera);
    };
    const pick = () => {
      if (ray.intersectObject(this.armGrip, false).length) return "arm";
      if (ray.intersectObject(this.record, false).length) return "record";
      return "orbit";
    };
    // The arm's progress for a pointer: its angle around the post.
    const armProgress = () => {
      if (!ray.ray.intersectPlane(plane, hitPoint)) return null;
      const a = Math.atan2(hitPoint.z - PIVOT.z, -(hitPoint.x - PIVOT.x));
      return Math.min(1, Math.max(0, (a - YAW_OUT) / (YAW_IN - YAW_OUT)));
    };

    el.addEventListener("pointerdown", e => {
      if (e.button !== 0) return;
      pointer(e);
      this.drag = { mode: pick(), x: e.clientX, y: e.clientY, moved: false, progress: null };
      el.setPointerCapture(e.pointerId);
      el.classList.add("is-dragging");
      this.changed();
    });
    el.addEventListener("pointermove", e => {
      pointer(e);
      const d = this.drag;
      if (!d) {
        const over = pick();
        el.style.cursor = over === "orbit" ? "grab" : over === "arm" ? "ew-resize" : "pointer";
        return;
      }
      const dx = e.clientX - d.x;
      const dy = e.clientY - d.y;
      if (Math.abs(dx) + Math.abs(dy) > 4) d.moved = true;
      if (d.mode === "arm") {
        const p = armProgress();
        if (p != null) d.progress = p;
      } else if (d.moved) {
        d.mode = "orbit";
        this.view.yaw -= dx * 0.008;
        this.view.tilt = Math.min(TILT_MAX, Math.max(TILT_MIN, this.view.tilt + dy * 0.006));
        d.x = e.clientX;
        d.y = e.clientY;
        this.resize();
      }
      this.changed();
    });
    const end = e => {
      const d = this.drag;
      if (!d) return;
      this.drag = null;
      el.classList.remove("is-dragging");
      if (d.mode === "record" && !d.moved && this.hooks.toggle) this.hooks.toggle();
      if (d.mode === "arm") {
        if (d.progress != null && this.hooks.seek) {
          this.hooks.seek(d.progress);
          // Hold the arm where it was dropped until the player catches up.
          this.settle = { progress: d.progress, until: performance.now() + 600 };
        } else if (!d.moved && this.hooks.toggle) this.hooks.toggle();
      }
      this.changed();
    };
    el.addEventListener("pointerup", end);
    el.addEventListener("pointercancel", end);
    el.addEventListener("wheel", e => {
      e.preventDefault();
      this.view.zoom = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, this.view.zoom * Math.exp(-e.deltaY * 0.0012)));
      this.resize();
      this.changed();
    }, { passive: false });
    el.addEventListener("dblclick", () => this.resetView());
  }

  resetView() {
    this.view = { ...VIEW };
    this.resize();
    this.changed();
  }

  changed() {
    if (this.hooks.changed) this.hooks.changed();
  }

  resize() {
    const r = this.canvas.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (r.width !== this.vw || r.height !== this.vh || dpr !== this.dpr) {
      this.vw = r.width;
      this.vh = r.height;
      this.dpr = dpr;
      this.renderer.setPixelRatio(dpr);
      this.renderer.setSize(r.width, r.height, false);
      this.ink.uRes.value.set(r.width * dpr, r.height * dpr);
      this.ink.uPx.value = (r.width > 500 ? 2.2 : 1.7) * dpr;
    }
    const cam = this.camera;
    cam.aspect = r.width / r.height;
    // The machine: about 40 wide and 38 tall. Zooming in looks at the record.
    const { yaw, tilt, zoom } = this.view;
    const z = (zoom - 1) / (ZOOM_MAX - 1);
    const look = new THREE.Vector3(2 + (PX - 2) * z, 15 + (REC_TOP - 15) * z, PZ * z);
    const fit = Math.max(42 / cam.aspect, 40) / zoom;
    const D = fit / 2 / Math.tan((cam.fov * Math.PI) / 360) * 1.02;
    cam.position.set(look.x + D * Math.cos(tilt) * Math.sin(yaw), look.y + D * Math.sin(tilt), look.z + D * Math.cos(tilt) * Math.cos(yaw));
    cam.lookAt(look);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    return true;
  }

  // Screen position (CSS px in the canvas) of the horn's mouth, for the notes.
  mouth() {
    const p = new THREE.Vector3(0, 19.5, 0).applyMatrix4(this.horn.matrixWorld).project(this.camera);
    return { x: (p.x * 0.5 + 0.5) * this.vw, y: (-p.y * 0.5 + 0.5) * this.vh };
  }

  // state: { playing, progress 0..1, level 0..1, still }
  // Returns true while something still moves on its own.
  render(state) {
    if (!this.vw && !this.resize()) return false;
    const now = performance.now();
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    const { playing, level = 0, still } = state;
    let { progress = 0 } = state;
    const d = this.drag;
    const held = d && d.mode === "arm" && d.progress != null;
    if (held) progress = d.progress;
    else if (this.settle && now < this.settle.until) progress = this.settle.progress;
    else this.settle = null;

    // The arm swings on when playing and walks in with the song.
    const onRecord = held || playing || progress > 0.002;
    const want = onRecord ? YAW_OUT + (YAW_IN - YAW_OUT) * Math.min(1, progress) : YAW_REST;
    const wantLift = held ? 0.6 : playing ? 0 : 1;
    const k = still || held ? 1 : 1 - Math.exp(-dt * 4);
    this.yaw += (want - this.yaw) * k;
    // Lift while swinging far, set down once over the groove.
    const swinging = Math.abs(want - this.yaw) > 0.02;
    this.lift += ((swinging ? 1 : wantLift) - this.lift) * (still ? 1 : 1 - Math.exp(-dt * 6));
    this.armYaw.rotation.y = this.yaw;
    this.armLift.rotation.z = -0.07 * this.lift;

    const turning = playing && !still;
    if (turning) {
      this.spin += dt * 3.49; // 33⅓ rpm
      this.crank += dt * 1.1;
    }
    const u = this.disc.uniforms;
    u.uSpin.value = this.spin;
    // Keep the picture upright from wherever the camera looks.
    u.uView.value = -Math.PI / 2 - this.view.yaw;
    const pic = this.picTex && this.picture &&
      (this.picture instanceof HTMLCanvasElement || (this.picture.readyState >= 2 && this.picture.videoWidth > 0));
    u.uHasPic.value = pic ? 1 : 0;
    if (pic) {
      u.uPic.value = this.picTex;
      const w = this.picture.videoWidth || this.picture.width;
      const h = this.picture.videoHeight || this.picture.height;
      u.uAspect.value = w / h;
    }
    this.crankGroup.rotation.x = this.crank;
    const s = 1 + (still ? 0 : level) * 0.07;
    this.horn.scale.set(s, 1 + (s - 1) * 0.4, s);

    this.renderer.render(this.scene, this.camera);
    return turning || swinging || !!d || Math.abs(this.lift - wantLift) > 0.01;
  }

  dispose() {
    if (this.picTex) this.picTex.dispose();
    this.renderer.dispose();
  }
}
