import Alpine from "alpinejs";
import CTFd from "./index";
import { getOption } from "./utils/graphs/echarts/scoreboard";
import { embed } from "./utils/graphs/echarts";
import { fetchFirstBloods } from "./components/live";

window.Alpine = Alpine;
window.CTFd = CTFd;

// /scoreboard?projector=1 hides the chrome for the venue screen.
const projector = new URLSearchParams(window.location.search).has("projector");
if (projector) {
  const root = document.documentElement;
  root.classList.add("projector");
  // Esc leaves projector mode; the pointer hides when nobody touches it.
  window.addEventListener("keydown", e => {
    if (e.key === "Escape") window.location.search = "";
  });
  let idle;
  const wake = () => {
    root.classList.remove("idle");
    clearTimeout(idle);
    idle = setTimeout(() => root.classList.add("idle"), 3000);
  };
  window.addEventListener("pointermove", wake);
  wake();
}

// CTFd caches the scoreboard server-side, so one request a minute per open
// tab is cheap. Hidden tabs skip their refresh entirely.
const scoreboardUpdateInterval = window.scoreboardUpdateInterval || (projector ? 30000 : 60000);

function every(ms, fn) {
  setInterval(() => {
    if (!document.hidden) fn();
  }, ms);
}

Alpine.data("ScoreboardDetail", () => ({
  data: {},
  show: true,
  activeBracket: null,

  async update() {
    this.data = await CTFd.pages.scoreboard.getScoreboardDetail(10, this.activeBracket);

    let optionMerge = window.scoreboardChartOptions;
    let option = getOption(CTFd.config.userMode, this.data, optionMerge);
    if (projector) {
      // Nobody drives the venue screen, so drop the zoom slider.
      option.dataZoom = [];
      option.grid = { ...option.grid, top: 24 };
    }

    embed(this.$refs.scoregraph, option);
    this.show = Object.keys(this.data).length > 0;
  },

  async init() {
    this.update();
    every(scoreboardUpdateInterval, () => this.update());
  },
}));

// On the venue screen, show as many rows as fit above the bottom edge
// instead of a fixed count, so nothing scrolls on any screen size.
function fitRows(list, fallback) {
  if (!projector || !list) return fallback;
  if (!list.offsetParent) return fallback;
  const row = list.querySelector("li");
  const rowH = row ? row.getBoundingClientRect().height : 0;
  if (!rowH) return fallback;
  const top = list.getBoundingClientRect().top + window.scrollY;
  return Math.max(3, Math.floor((window.innerHeight - top - 24) / rowH));
}

// Refit whenever the list gets laid out or the screen changes size. A
// ResizeObserver fires once the list is actually visible, which a timer can't
// promise.
function fitToScreen(list, set) {
  if (!projector || !list) return;
  const fit = () => {
    const n = fitRows(list, null);
    if (n) set(n);
  };
  new ResizeObserver(fit).observe(list);
  window.addEventListener("resize", fit);
}

function myAccount() {
  return CTFd.config.userMode === "teams" ? window.init.teamId : window.init.userId;
}

Alpine.data("ScoreboardList", () => ({
  limit: projector ? 12 : Infinity,
  standings: [],
  brackets: [],
  activeBracket: null,

  isMe(standing) {
    const mine = myAccount();
    return mine != null && Number(standing.account_id) === Number(mine);
  },

  async update() {
    this.brackets = await CTFd.pages.scoreboard.getBrackets(CTFd.config.userMode);
    this.standings = await CTFd.pages.scoreboard.getScoreboard();
  },

  async init() {
    this.$watch("activeBracket", value => {
      this.$dispatch("bracket-change", value);
    });

    this.update();
    every(scoreboardUpdateInterval, () => this.update());
    // A first blood means the scores just moved.
    window.addEventListener("igt:firstblood", () => setTimeout(() => this.update(), 1500));
    fitToScreen(this.$el.querySelector(".standings"), n => (this.limit = n));
  },
}));

// The running log of first bloods, newest first. Live events arrive over
// /events; the poll catches up a screen that is not logged in (no /events)
// or that missed a message while reconnecting.
Alpine.data("FieldLog", () => ({
  entries: [],
  total: 0,
  loaded: false,
  limit: projector ? 14 : 20,
  seen: new Set(),

  async load(announce) {
    const list = await fetchFirstBloods(CTFd, projector);
    for (const b of list) {
      if (this.seen.has(b.challenge_id)) continue;
      if (announce) {
        // Shows the banner too; the listener below adds it to the log.
        window.dispatchEvent(new CustomEvent("igt:firstblood", { detail: b }));
      } else {
        this.add(b, false);
      }
    }
    this.loaded = true;
  },

  add(b, isNew) {
    if (this.seen.has(b.challenge_id)) return;
    this.seen.add(b.challenge_id);
    this.entries = [{ ...b, _new: isNew }, ...this.entries].sort((a, c) =>
      a.date < c.date ? 1 : -1,
    );
    if (isNew) {
      setTimeout(() => {
        const e = this.entries.find(x => x.challenge_id === b.challenge_id);
        if (e) e._new = false;
      }, 8000);
    }
  },

  async init() {
    const r = await CTFd.fetch("/api/v1/challenges", { method: "GET" }).catch(() => null);
    if (r && r.ok) {
      const body = await r.json();
      if (body.success) this.total = body.data.length;
    }
    window.addEventListener("igt:firstblood", e => this.add(e.detail, true));
    await this.load(false);
    fitToScreen(this.$el.querySelector("ol"), n => (this.limit = n));
    every(scoreboardUpdateInterval, () => this.load(true));
  },

  isMe(e) {
    const mine = myAccount();
    return mine != null && Number(e.account_id) === Number(mine);
  },

  time(iso) {
    if (!iso) return "";
    const d = new Date(iso);
    return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  },
}));

Alpine.start();
