// Camera views for the landing: where its perspective camera rests, the
// board's opening frame expressed the same way, and the flight between them.
// A view looks at a fixed ground point (cx, cz) and places it at screen centre
// + (ox, oy); `tan` is tan(fov / 2), which shrinks towards zero as the camera
// lands on the board's orthographic frame.
import { TILT, K } from "./world3d.js";
import { fitBox, fitView } from "./view.js";

export const TILT0 = (31 * Math.PI) / 180;
export const FOV0 = 30;

// Islands on the right with open sea under the copy; on phones the art sits
// above the copy instead.
export function restingView(bounds, vw, vh) {
  const box = fitBox(bounds);
  const wide = vw >= 760;
  const nav = 76;
  const ins = wide
    ? { left: vw * 0.44, right: vw * 0.02, top: nav + 10, bottom: vh * 0.04 }
    : { left: 8, right: 8, top: nav, bottom: 8 };
  const w = vw - ins.left - ins.right;
  const h = vh - ins.top - ins.bottom;
  const fit = Math.min(w / (box.x1 - box.x0), h / ((box.y1 - box.y0) * Math.sin(TILT0) + 40));
  return {
    cx: (box.x0 + box.x1) / 2,
    cz: (box.y0 + box.y1) / 2,
    scale: fit * (wide ? 1.4 : 1.15),
    tilt: TILT0,
    yaw: 0,
    tan: Math.tan((FOV0 * Math.PI) / 360),
    ox: (ins.left + vw - ins.right) / 2 - vw / 2,
    oy: (ins.top + vh - ins.bottom) / 2 - vh / 2 + (wide ? 40 : 10),
  };
}

// The board's opening frame, looking at the same point as restingView.
export function boardView(bounds, vw, vh) {
  const box = fitBox(bounds);
  const f = fitView(bounds, vw, vh);
  const cx = (box.x0 + box.x1) / 2;
  const cz = (box.y0 + box.y1) / 2;
  return {
    cx,
    cz,
    scale: f.scale,
    tilt: TILT,
    yaw: 0,
    tan: Math.tan((0.3 * Math.PI) / 360),
    ox: (cx - f.cx) * f.scale,
    oy: (cz - f.cy) * f.scale * K,
    fit: f,
  };
}

const lerp = (a, b, t) => a + (b - a) * t;

export const easeInOut = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

// e: eased progress 0..1.
export function flightView(a, b, e) {
  return {
    cx: a.cx,
    cz: a.cz,
    scale: Math.exp(lerp(Math.log(a.scale), Math.log(b.scale), e)),
    tilt: lerp(a.tilt, b.tilt, e),
    yaw: lerp(a.yaw, b.yaw, e),
    tan: lerp(a.tan, b.tan, Math.pow(e, 0.8)),
    ox: lerp(a.ox, b.ox, e),
    oy: lerp(a.oy, b.oy, e),
  };
}

// World.setOrbit's arguments for a view.
export function orbit(v) {
  return { cx: v.cx, cz: v.cz, scale: v.scale, tilt: v.tilt, yaw: v.yaw, fov: (Math.atan(v.tan) * 360) / Math.PI, ox: v.ox, oy: v.oy };
}
