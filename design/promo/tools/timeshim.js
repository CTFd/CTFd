// Virtual time for frame-by-frame capture. Injected before any page script.
// Until __vt.freeze() the page runs in real time (so it can load). After it,
// performance.now, Date, requestAnimationFrame, setTimeout/setInterval and every
// CSS/Web animation advance only when __vt.step(ms) is called, so each captured
// frame is exactly 1/fps later than the last, however long it took to draw.
(() => {
  if (window.__vt) return;
  const realRAF = window.requestAnimationFrame.bind(window);
  const realCAF = window.cancelAnimationFrame.bind(window);
  const realST = window.setTimeout.bind(window);
  const realCT = window.clearTimeout.bind(window);
  const realSI = window.setInterval.bind(window);
  const realCI = window.clearInterval.bind(window);
  const realNow = performance.now.bind(performance);
  const RealDate = Date;

  const vt = {
    frozen: false,
    now: 0,
    wallOffset: RealDate.now() - realNow(), // Date.now() = wallOffset + now
    rafs: new Map(),
    timers: new Map(),
    id: 1,
    seen: new WeakSet(),
  };
  window.__vt = vt;

  const nowMs = () => (vt.frozen ? vt.now : realNow());
  performance.now = nowMs;

  function VDate(...a) {
    if (!new.target) return new RealDate(vt.wallOffset + nowMs()).toString();
    return a.length ? new RealDate(...a) : new RealDate(vt.wallOffset + nowMs());
  }
  VDate.prototype = RealDate.prototype;
  VDate.now = () => Math.floor(vt.wallOffset + nowMs());
  VDate.parse = RealDate.parse;
  VDate.UTC = RealDate.UTC;
  window.Date = VDate;

  // rAF and timers: real handles until frozen, then a virtual queue.
  window.requestAnimationFrame = (cb) => {
    const id = vt.id++;
    if (vt.frozen) vt.rafs.set(id, cb);
    else vt.rafs.set(id, { cb, real: realRAF((t) => { vt.rafs.delete(id); cb(t); }) });
    return id;
  };
  window.cancelAnimationFrame = (id) => {
    const r = vt.rafs.get(id);
    if (r && r.real !== undefined) realCAF(r.real);
    vt.rafs.delete(id);
  };
  function addTimer(fn, ms, args, every) {
    const id = vt.id++;
    const delay = Math.max(0, Number(ms) || 0);
    const t = { fn, args, every: every ? Math.max(1, delay) : 0, at: nowMs() + delay };
    if (!vt.frozen) {
      const run = () => {
        if (!every) vt.timers.delete(id);
        else t.at = nowMs() + t.every;
        typeof fn === "function" ? fn(...args) : 0;
      };
      t.real = every ? realSI(run, delay) : realST(run, delay);
    }
    vt.timers.set(id, t);
    return id;
  }
  function clearTimer(id) {
    const t = vt.timers.get(id);
    if (t && t.real !== undefined) (t.every ? realCI : realCT)(t.real);
    vt.timers.delete(id);
  }
  window.setTimeout = (fn, ms, ...args) => addTimer(fn, ms, args, false);
  window.setInterval = (fn, ms, ...args) => addTimer(fn, ms, args, true);
  window.clearTimeout = clearTimer;
  window.clearInterval = clearTimer;

  const yieldReal = () => new Promise((r) => realST(r, 0));

  function sweepAnimations(dt) {
    for (const a of document.getAnimations()) {
      if (!vt.seen.has(a)) {
        vt.seen.add(a);
        try { a.pause(); } catch (e) {}
        continue;
      }
      if (a.playState === "finished") continue;
      try { a.currentTime = (a.currentTime || 0) + dt; } catch (e) {}
    }
  }

  // Switch to virtual time: move pending real timers and rAFs onto the queue.
  vt.freeze = (wallMs) => {
    if (vt.frozen) return;
    vt.now = realNow();
    if (wallMs) vt.wallOffset = wallMs - vt.now;
    vt.frozen = true;
    // Pending real frames move onto the virtual queue (dropping them would
    // stop any render loop that only re-arms itself from inside its callback).
    for (const [id, r] of [...vt.rafs]) {
      if (r && r.real !== undefined) { realCAF(r.real); vt.rafs.set(id, r.cb); }
    }
    for (const t of vt.timers.values()) {
      if (t.real !== undefined) { (t.every ? realCI : realCT)(t.real); delete t.real; }
    }
    sweepAnimations(0);
  };

  // Advance virtual time by dt ms: fire due timers in order, then one frame of
  // rAF callbacks, then move every animation on by dt.
  vt.step = async (dt) => {
    if (!vt.frozen) vt.freeze();
    const target = vt.now + dt;
    for (let guard = 0; guard < 500; guard++) {
      let next = null, nid = 0;
      for (const [id, t] of vt.timers) if (t.at <= target && (!next || t.at < next.at)) { next = t; nid = id; }
      if (!next) break;
      vt.now = Math.max(vt.now, next.at);
      if (next.every) next.at += next.every; else vt.timers.delete(nid);
      try { typeof next.fn === "function" ? next.fn(...next.args) : 0; } catch (e) { console.error(e); }
      await yieldReal();
    }
    vt.now = target;
    const rafs = [...vt.rafs.values()];
    vt.rafs.clear();
    for (const cb of rafs) {
      try { typeof cb === "function" && cb(vt.now); } catch (e) { console.error(e); }
    }
    sweepAnimations(dt);
    await yieldReal();
    return vt.now;
  };
})();
