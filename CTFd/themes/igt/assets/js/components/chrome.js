import Alpine from "alpinejs";

// Calm mode: stops every animation, including the map's camera and ripples.
const CALM_KEY = "igt.calm";
if (localStorage.getItem(CALM_KEY) === "1") {
  document.documentElement.dataset.calm = "1";
}

Alpine.data("CalmToggle", () => ({
  on: document.documentElement.dataset.calm === "1",
  toggle() {
    this.on = !this.on;
    document.documentElement.dataset.calm = this.on ? "1" : "0";
    localStorage.setItem(CALM_KEY, this.on ? "1" : "0");
  },
}));

function two(n) {
  return String(n).padStart(2, "0");
}

export function formatSpan(sec) {
  sec = Math.max(0, Math.floor(sec));
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return `${d > 0 ? `${d}d ` : ""}${two(h)}:${two(m)}:${two(s)}`;
}

// Event clock in the top bar, from the CTF's configured start and end.
Alpine.data("Clock", () => ({
  prefix: "",
  label: "",
  state: "",
  init() {
    const start = Number(window.init && window.init.start) || 0;
    const end = Number(window.init && window.init.end) || 0;
    if (!start && !end) return;
    const tick = () => {
      const now = Date.now() / 1000;
      if (start && now < start) {
        this.state = "before";
        this.prefix = "Starts in";
        this.label = formatSpan(start - now);
      } else if (end && now < end) {
        this.state = "live";
        this.prefix = "Ends in";
        this.label = formatSpan(end - now);
      } else if (end) {
        this.state = "over";
        this.prefix = "";
        this.label = "Ended";
      } else {
        this.state = "live";
        this.prefix = "";
        this.label = "Live";
      }
    };
    tick();
    setInterval(tick, 1000);
  },
}));
