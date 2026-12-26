// The board's framing, shared by the map and the landing (which flies into
// exactly the frame the map opens on).
import { K, HK } from "./world3d.js";
import { WORLD_W, WORLD_H } from "./layout.js";

// Screen space the board's HUD leaves free.
export function insets(vw) {
  // Crew card and tools on top, legend bottom-left, zoom bottom-right.
  if (vw < 900) return { top: 170, bottom: 60, left: 10, right: 10 };
  return { top: 150, bottom: 50, left: vw > 1300 ? 250 : 40, right: 70 };
}

export function fitBox(bounds) {
  const b = bounds || { minX: 0, minY: 0, maxX: WORLD_W, maxY: WORLD_H };
  const pad = 90;
  return { x0: b.minX - pad, y0: b.minY - pad, x1: b.maxX + pad, y1: b.maxY + pad };
}

export function fitScale(bounds, vw, vh, ins = insets(vw)) {
  const box = fitBox(bounds);
  const w = Math.max(120, vw - ins.left - ins.right);
  const h = Math.max(120, vh - ins.top - ins.bottom);
  return Math.min(w / (box.x1 - box.x0), h / ((box.y1 - box.y0) * K + 50 * HK));
}

// Camera centre and scale that fit the islands into the free space.
export function fitView(bounds, vw, vh, ins = insets(vw)) {
  const s = fitScale(bounds, vw, vh, ins);
  const box = fitBox(bounds);
  const sx = (ins.left + vw - ins.right) / 2;
  const sy = (ins.top + vh - ins.bottom) / 2;
  const cx = (box.x0 + box.x1) / 2 - (sx - vw / 2) / s;
  const cy = (box.y0 + box.y1) / 2 - (sy - vh / 2 + 20 * HK * s) / (s * K);
  return { cx, cy, scale: s };
}

// Region placement / biome overrides: theme settings first, then map.json.
export async function loadOverrides(CTFd) {
  const fromSettings = CTFd.config.themeSettings && CTFd.config.themeSettings.map;
  if (fromSettings && typeof fromSettings === "object") return fromSettings;
  try {
    const r = await fetch(`${CTFd.config.urlRoot}/themes/igt/static/map.json`, {
      credentials: "same-origin",
    });
    if (r.ok) return await r.json();
  } catch (e) {
    // No map.json: everything is placed automatically.
  }
  return {};
}

// Keepers whose captain picked a look, by account id (the rest are automatic).
export async function loadKeeperLooks(CTFd) {
  try {
    const r = await CTFd.fetch("/api/v1/igt/keepers", { method: "GET" });
    if (!r.ok) return new Map();
    const body = await r.json();
    const data = body && body.success && body.data ? body.data : {};
    return new Map(Object.entries(data).map(([id, look]) => [Number(id), look]));
  } catch (e) {
    return new Map();
  }
}
