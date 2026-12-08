import Alpine from "alpinejs";
import { motionOk } from "./motion";

// First-blood broadcasts from the igt_firstblood plugin.
//
// CTFd keeps one /events connection per browser: the "master" tab listens and
// relays to the other tabs through localStorage. We hook into that same relay,
// then re-emit everything as a window event, `igt:firstblood`, in every tab.

function emit(data) {
  window.dispatchEvent(new CustomEvent("igt:firstblood", { detail: data }));
}

export function startLive(CTFd) {
  const ev = CTFd.events;
  if (!ev || !ev.controller) return;

  const attach = () => {
    const src = ev.source;
    if (!src || src._igt) return;
    src._igt = true;
    src.addEventListener("igt-firstblood", e => {
      let data;
      try {
        data = JSON.parse(e.data);
      } catch (err) {
        return;
      }
      ev.controller.broadcast("igtFirstBlood", { payload: data });
      emit(data);
    });
  };

  const connect = ev.connect;
  ev.connect = (...args) => {
    connect.apply(ev, args);
    attach();
  };
  if (ev.controller.isMaster) attach();
  ev.controller.igtFirstBlood = msg => emit(msg.payload);
}

export async function fetchFirstBloods(CTFd, asPlayer = false) {
  try {
    const url = "/api/v1/igt/firstbloods" + (asPlayer ? "?public=1" : "");
    const r = await CTFd.fetch(url, { method: "GET" });
    if (!r.ok) return [];
    const body = await r.json();
    return body.success ? body.data : [];
  } catch (e) {
    return [];
  }
}

// The banner shown on every page when a first blood lands.
Alpine.data("FirstBloodBanner", () => ({
  queue: [],
  current: null,
  timer: null,

  init() {
    window.addEventListener("igt:firstblood", e => this.push(e.detail));
  },

  push(data) {
    this.queue.push(data);
    if (!this.current) this.next();
  },

  motion: false,

  next() {
    clearTimeout(this.timer);
    this.motion = motionOk();
    this.current = this.queue.shift() || null;
    if (this.current) this.timer = setTimeout(() => this.next(), 7000);
  },

  mine() {
    const me = window.init.userMode === "teams" ? window.init.teamId : window.init.userId;
    return this.current && me != null && Number(this.current.account_id) === Number(me);
  },
}));
