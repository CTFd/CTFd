// The gramophone in the top bar: plays the event's playlist (served by the
// igt_gramophone plugin from a folder the organisers configure) or, with no
// playlist, the house record, a short original tune made here in WebAudio.
//
// Music carries over between pages: the track, position and volume are kept
// in localStorage and playback resumes on the next page. If the browser
// blocks that, the button offers "Resume" and the first click anywhere does it.
// Calm mode stops every spin and note; the music itself keeps playing.
import Alpine from "alpinejs";

const KEY = "igt.gramo";
const calm = () =>
  document.documentElement.dataset.calm === "1" || window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const HOUSE = {
  id: "house",
  title: "Lantern Harbour",
  artist: "House record · made in code",
  color: "#ffc93c",
  video: false,
  house: true,
};

// ---------- the house record ----------
// D dorian in 6/8: eight bars of melody over a rocking bass, with crackle.
const E = 0.278; // one eighth note, in seconds
const HELD = -1;
const MELODY = [
  [62, 65, 69, 67, 65, 64],
  [62, 64, 65, 64, 60, 57],
  [62, 65, 69, 72, 69, 67],
  [65, 64, 62, 62, HELD, HELD],
  [69, 69, 67, 65, 67, 69],
  [70, 69, 67, 65, 64, 62],
  [64, 65, 67, 69, 65, 64],
  [62, 60, 62, 62, HELD, HELD],
];
const ROOTS = [38, 36, 38, 33, 41, 43, 40, 38];
const LOOP = MELODY.length * 6 * E;
const hz = m => 440 * Math.pow(2, (m - 69) / 12);

class HouseRecord {
  constructor(ctx, out) {
    this.ctx = ctx;
    this.out = out;
    this.timer = null;
    this.origin = 0; // ctx time of the record's t = 0
    this.next = 0; // next eighth to schedule (absolute count)
    this.voices = new Set();
  }

  note(midi, at, dur, kind) {
    const ctx = this.ctx;
    const g = ctx.createGain();
    g.connect(this.out);
    const oscs = [];
    const add = (type, f, gain) => {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = f;
      const og = ctx.createGain();
      og.gain.value = gain;
      o.connect(og).connect(g);
      oscs.push(o);
    };
    if (kind === "lead") {
      // A reedy music-box voice: triangle plus a quiet octave.
      add("triangle", hz(midi), 0.5);
      add("sine", hz(midi + 12), 0.16);
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime(0.34, at + 0.012);
      g.gain.exponentialRampToValueAtTime(0.12, at + Math.min(dur, 0.2));
      g.gain.exponentialRampToValueAtTime(0.0008, at + dur + 0.25);
    } else {
      add("sine", hz(midi), 0.7);
      add("triangle", hz(midi + 12), 0.08);
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime(0.42, at + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0008, at + dur + 0.1);
    }
    const end = at + dur + 0.3;
    for (const o of oscs) {
      o.start(at);
      o.stop(end);
    }
    const v = { oscs, g };
    this.voices.add(v);
    oscs[0].onended = () => {
      g.disconnect();
      this.voices.delete(v);
    };
  }

  crackle() {
    const ctx = this.ctx;
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const pop = Math.random() < 0.0009 ? (Math.random() - 0.5) * 0.9 : 0;
      d[i] = (Math.random() - 0.5) * 0.012 + pop;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const hp = ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = 900;
    const g = ctx.createGain();
    g.gain.value = 0.5;
    src.connect(hp).connect(g).connect(this.out);
    src.start();
    this.noise = src;
  }

  schedule() {
    const horizon = this.ctx.currentTime + 0.45;
    while (this.origin + this.next * E < horizon) {
      const n = this.next++;
      const at = this.origin + n * E;
      const bar = Math.floor(n / 6) % MELODY.length;
      const step = n % 6;
      const m = MELODY[bar][step];
      if (m !== HELD) {
        let len = 1;
        while (step + len < 6 && MELODY[bar][step + len] === HELD) len++;
        this.note(m, at, len * E * 0.92, "lead");
      }
      // Bass: the root on beat one, its fifth on beat two.
      if (step === 0) this.note(ROOTS[bar], at, E * 2.8, "bass");
      if (step === 3) this.note(ROOTS[bar] + 7, at, E * 2.5, "bass");
    }
  }

  start(offset = 0) {
    this.stop();
    const o = ((offset % LOOP) + LOOP) % LOOP;
    this.origin = this.ctx.currentTime + 0.05 - o;
    this.next = Math.ceil(o / E);
    this.crackle();
    this.schedule();
    this.timer = setInterval(() => this.schedule(), 120);
  }

  stop() {
    clearInterval(this.timer);
    this.timer = null;
    const now = this.ctx.currentTime;
    for (const v of this.voices) {
      v.g.gain.cancelScheduledValues(now);
      v.g.gain.setTargetAtTime(0, now, 0.03);
      for (const o of v.oscs) {
        try {
          o.stop(now + 0.15);
        } catch (e) {
          /* not started yet */
        }
      }
    }
    if (this.noise) {
      this.noise.stop();
      this.noise = null;
    }
  }

  get time() {
    return Math.max(0, this.ctx.currentTime - this.origin);
  }
}

// ---------- helpers ----------

function clock(sec) {
  if (!isFinite(sec) || sec < 0) return "–:––";
  sec = Math.floor(sec);
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = String(sec % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}

function readSaved() {
  try {
    return JSON.parse(localStorage.getItem(KEY)) || {};
  } catch (e) {
    return {};
  }
}

Alpine.data("Gramophone", () => {
  // Outside Alpine's reactive state: media, audio graph and three.js.
  const eng = { el: null, ctx: null, analyser: null, gain: null, connected: false, house: null, houseOn: false, data: null, level: 0 };
  let stage = null;
  let stageLoading = null;
  let running = false;
  let lastNote = 0;
  let saveTimer = null;

  return {
    open: false,
    ready: false,
    tracks: [],
    index: 0,
    playing: false,
    blocked: false,
    time: 0,
    duration: 0,
    vol: 0.7,
    listOpen: false,
    big: false,
    error: "",

    get track() {
      return this.tracks[this.index] || HOUSE;
    },
    get isHouse() {
      return !!this.track.house;
    },
    get progress() {
      return this.duration > 0 ? Math.min(1, this.time / this.duration) : 0;
    },
    get timeLabel() {
      return this.isHouse ? clock(this.time) : `${clock(this.time)} / ${clock(this.duration)}`;
    },

    async init() {
      const saved = readSaved();
      if (typeof saved.vol === "number") this.vol = Math.min(1, Math.max(0, saved.vol));
      try {
        const r = await fetch("/api/v1/igt/gramophone", { credentials: "same-origin" });
        const j = await r.json();
        this.tracks = (j.success && j.data && j.data.tracks) || [];
      } catch (e) {
        this.tracks = [];
      }
      // Pick the saved record back up, if it's still in the playlist.
      if (saved.title && this.tracks.length) {
        const i = this.tracks.findIndex(t => t.title === saved.title);
        if (i >= 0) this.index = i;
      }
      this.ready = true;
      new MutationObserver(() => this.kick()).observe(document.documentElement, { attributes: true, attributeFilter: ["data-calm"] });
      document.addEventListener("visibilitychange", () => this.kick());
      window.addEventListener("pagehide", () => this.save());
      if ("mediaSession" in navigator) {
        const ms = navigator.mediaSession;
        ms.setActionHandler("play", () => this.play());
        ms.setActionHandler("pause", () => this.pause());
        ms.setActionHandler("nexttrack", () => this.step(1));
        ms.setActionHandler("previoustrack", () => this.step(-1));
      }
      if (saved.playing && saved.title === this.track.title) {
        // Carry on from where the last page stopped, counting the page load.
        const gap = saved.at ? Math.min(30, (Date.now() - saved.at) / 1000) : 0;
        this.load(this.index, (saved.t || 0) + gap);
        this.play(true);
      } else if (saved.title === this.track.title && saved.t) {
        this.load(this.index, saved.t);
      }
    },

    // ----- audio plumbing -----

    media() {
      if (eng.el) return eng.el;
      const el = document.createElement("video");
      el.playsInline = true;
      el.preload = "metadata";
      el.setAttribute("aria-hidden", "true");
      el.className = "gramo-media";
      document.body.appendChild(el);
      el.addEventListener("timeupdate", () => {
        this.time = el.currentTime;
        this.duration = el.duration || 0;
      });
      el.addEventListener("loadedmetadata", () => {
        this.duration = el.duration || 0;
        if (this.pendingSeek) {
          el.currentTime = Math.min(this.pendingSeek, Math.max(0, (el.duration || 0) - 1));
          this.pendingSeek = 0;
        }
      });
      el.addEventListener("ended", () => this.step(1, true));
      el.addEventListener("play", () => {
        this.playing = true;
        this.kick();
      });
      el.addEventListener("pause", () => {
        this.playing = false;
        this.save();
        this.kick();
      });
      el.addEventListener("error", () => {
        this.error = "This record won't play. Skipping it.";
        if (this.tracks.length > 1) setTimeout(() => this.step(1, true), 1200);
      });
      eng.el = el;
      return el;
    },

    // WebAudio for the horn's pulse (and the house record). Only route the
    // media through it once the context is running, or it would go silent.
    audio() {
      if (!eng.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        eng.ctx = new AC();
        eng.analyser = eng.ctx.createAnalyser();
        eng.analyser.fftSize = 256;
        eng.analyser.smoothingTimeConstant = 0.7;
        eng.data = new Uint8Array(eng.analyser.frequencyBinCount);
        eng.gain = eng.ctx.createGain();
        eng.gain.gain.value = this.vol;
        eng.gain.connect(eng.analyser);
        eng.analyser.connect(eng.ctx.destination);
      }
      if (eng.ctx.state === "suspended") eng.ctx.resume().catch(() => {});
      return eng.ctx;
    },

    connectMedia() {
      if (eng.connected || !eng.el || !eng.ctx || eng.ctx.state !== "running") return;
      try {
        // The gain node does the volume once the media goes through WebAudio.
        eng.ctx.createMediaElementSource(eng.el).connect(eng.analyser);
        eng.el.volume = 1;
        eng.connected = true;
      } catch (e) {
        eng.connected = true; // already routed
      }
    },

    load(i, at = 0) {
      this.index = i;
      this.error = "";
      this.time = at || 0;
      const t = this.track;
      if (t.house) {
        this.duration = 0;
        eng.houseAt = at || 0;
      } else {
        const el = this.media();
        this.pendingSeek = at > 1 ? at : 0;
        el.src = t.src;
        el.volume = eng.connected ? 1 : this.vol;
        this.duration = 0;
      }
      if (stage) stage.setTrack(t, eng.el);
      this.metadata();
      this.kick();
    },

    metadata() {
      if (!("mediaSession" in navigator) || !window.MediaMetadata) return;
      navigator.mediaSession.metadata = new MediaMetadata({ title: this.track.title, artist: this.track.artist, album: "IGT gramophone" });
    },

    async play(auto = false) {
      const t = this.track;
      if (t.house) {
        const ctx = this.audio();
        if (!ctx) return;
        if (ctx.state !== "running") {
          try {
            await ctx.resume();
          } catch (e) {
            /* blocked below */
          }
        }
        if (ctx.state !== "running") {
          this.blocked = true;
          this.armResume();
          return;
        }
        if (!eng.house) eng.house = new HouseRecord(ctx, eng.gain);
        eng.house.start(eng.houseAt || 0);
        eng.houseOn = true;
        this.playing = true;
        this.blocked = false;
        this.tickHouse();
      } else {
        const el = this.media();
        if (!el.src) this.load(this.index, 0);
        // A click lets the audio graph start; a page-load resume may not.
        if (!auto) this.audio();
        else if (window.AudioContext) {
          try {
            this.audio();
          } catch (e) {
            /* no graph, no pulse */
          }
        }
        try {
          await el.play();
          this.blocked = false;
          this.connectMedia();
          if (eng.ctx && eng.ctx.state !== "running") eng.ctx.resume().then(() => this.connectMedia()).catch(() => {});
        } catch (e) {
          this.blocked = true;
          this.armResume();
          return;
        }
      }
      this.save();
      this.kick();
    },

    // When the browser refused to start the music on page load, the first
    // click or key anywhere starts it.
    armResume() {
      if (this.armed) return;
      this.armed = true;
      const go = () => {
        window.removeEventListener("pointerdown", go, true);
        window.removeEventListener("keydown", go, true);
        this.armed = false;
        if (this.blocked) this.play();
      };
      window.addEventListener("pointerdown", go, true);
      window.addEventListener("keydown", go, true);
    },

    tickHouse() {
      clearInterval(eng.houseTick);
      eng.houseTick = setInterval(() => {
        if (!eng.houseOn) return clearInterval(eng.houseTick);
        this.time = eng.house.time;
      }, 250);
    },

    pause() {
      if (this.isHouse) {
        if (eng.house) {
          eng.houseAt = eng.house.time;
          eng.house.stop();
        }
        eng.houseOn = false;
        this.playing = false;
        this.save();
        this.kick();
      } else if (eng.el) {
        eng.el.pause();
      }
    },

    toggle() {
      if (this.playing) this.pause();
      else this.play();
    },

    step(d, auto = false) {
      if (!this.tracks.length) return;
      const was = this.playing || auto;
      if (eng.el) eng.el.pause();
      const n = this.tracks.length;
      // "Previous" restarts the record first, like a real deck.
      if (d < 0 && this.time > 4) this.load(this.index, 0);
      else this.load((this.index + d + n) % n, 0);
      if (was) this.play();
      else this.save();
    },

    pick(i) {
      if (i === this.index) return this.toggle();
      if (eng.el) eng.el.pause();
      this.load(i, 0);
      this.play();
    },

    seek(ev) {
      if (this.isHouse || !eng.el || !this.duration) return;
      const r = ev.currentTarget.getBoundingClientRect();
      const x = ev.type === "keydown" ? null : (ev.clientX - r.left) / r.width;
      let t = x == null ? this.time : x * this.duration;
      if (ev.key === "ArrowRight") t += 10;
      if (ev.key === "ArrowLeft") t -= 10;
      eng.el.currentTime = Math.min(this.duration - 0.5, Math.max(0, t));
      this.time = eng.el.currentTime;
      this.save();
    },

    // From the tonearm: dropped at a fraction of the way across the record.
    seekTo(p) {
      p = Math.min(1, Math.max(0, p));
      if (this.isHouse) {
        const at = p * LOOP * 4;
        eng.houseAt = at;
        this.time = at;
        if (eng.houseOn && eng.house) eng.house.start(at);
        else this.play();
      } else if (eng.el && this.duration) {
        eng.el.currentTime = Math.min(this.duration - 0.5, p * this.duration);
        this.time = eng.el.currentTime;
        if (!this.playing) this.play();
      } else {
        this.play();
      }
      this.save();
    },

    grow() {
      this.big = !this.big;
      this.$nextTick(() => stage && stage.resize() && this.kick());
    },

    resetView() {
      if (stage) stage.resetView();
    },

    setVol(v) {
      this.vol = Math.min(1, Math.max(0, Number(v)));
      if (eng.gain) eng.gain.gain.setTargetAtTime(this.vol, eng.ctx.currentTime, 0.02);
      if (eng.el && !eng.connected) eng.el.volume = this.vol;
      clearTimeout(saveTimer);
      saveTimer = setTimeout(() => this.save(), 300);
    },

    save() {
      const t = this.isHouse ? (eng.house && eng.houseOn ? eng.house.time : eng.houseAt || 0) : eng.el ? eng.el.currentTime : this.time;
      try {
        localStorage.setItem(KEY, JSON.stringify({ title: this.track.title, t, playing: this.playing, vol: this.vol, at: Date.now() }));
      } catch (e) {
        /* private mode */
      }
    },

    // ----- the panel and the 3D stage -----

    async toggleOpen() {
      if (this.blocked) return this.play();
      this.open = !this.open;
      if (!this.open) return;
      await this.$nextTick();
      this.$refs.panel && this.$refs.panel.focus({ preventScroll: true });
      if (!stage && !stageLoading) {
        stageLoading = import("../gramophone/stage.js")
          .then(async m => {
            await m.fontsReady();
            stage = new m.GramophoneStage(this.$refs.canvas, {
              toggle: () => this.toggle(),
              seek: p => this.seekTo(p),
              changed: () => this.kick(),
            });
            stage.setTrack(this.track, eng.el);
            new ResizeObserver(() => {
              if (stage.resize()) this.kick();
            }).observe(this.$refs.canvas);
          })
          .catch(e => {
            console.warn("[gramophone] 3D stage unavailable", e);
            this.$refs.stage && this.$refs.stage.classList.add("no-gl");
          });
      }
      await stageLoading;
      this.kick();
    },

    close() {
      this.open = false;
      this.listOpen = false;
    },

    level() {
      if (!this.playing) return 0;
      if (eng.analyser && (eng.connected || eng.houseOn)) {
        eng.analyser.getByteFrequencyData(eng.data);
        let s = 0;
        for (let i = 1; i < 24; i++) s += eng.data[i];
        const v = s / 23 / 255;
        eng.level += (v - eng.level) * 0.35;
        return Math.min(1, eng.level * 1.6);
      }
      // No audio graph (yet): a gentle breath instead.
      return 0.25 + 0.2 * Math.abs(Math.sin(performance.now() / 380));
    },

    note() {
      const layer = this.$refs.notes;
      if (!layer || !stage) return;
      const p = stage.mouth();
      const n = document.createElement("span");
      n.className = "gramo-note";
      n.textContent = Math.random() < 0.5 ? "♪" : "♫";
      n.style.left = `${p.x}px`;
      n.style.top = `${p.y}px`;
      n.style.setProperty("--dx", `${(Math.random() * 2 - 1) * 26 - 18}px`);
      n.style.setProperty("--rot", `${(Math.random() * 2 - 1) * 24}deg`);
      n.style.color = this.track.color;
      n.addEventListener("animationend", () => n.remove());
      layer.appendChild(n);
    },

    kick() {
      if (running || !stage || !this.open) return;
      running = true;
      const frame = () => {
        if (!stage || !this.open || document.hidden) {
          running = false;
          return;
        }
        const still = calm();
        const now = performance.now();
        if (this.isHouse && eng.house && eng.houseOn) this.time = eng.house.time;
        // The house record has no end: the arm walks in over four turns of the tune.
        const progress = this.isHouse ? (this.time % (LOOP * 4)) / (LOOP * 4) : this.progress;
        const busy = stage.render({ playing: this.playing, progress, level: this.level(), still });
        if (this.playing && !still && now - lastNote > 650) {
          lastNote = now;
          this.note();
        }
        if (busy || (this.playing && !still)) requestAnimationFrame(frame);
        else running = false;
      };
      requestAnimationFrame(frame);
    },
  };
});
