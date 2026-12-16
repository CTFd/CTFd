import Alpine from "alpinejs";

import CTFd from "./index";

import { Modal, Tab, Tooltip } from "bootstrap";
import highlight from "./theme/highlight";
import { intl } from "./theme/times";
import { TerrainMap, glyphSvg, coordLabel } from "./map/terrain-map";
import { buildLayout } from "./map/layout";
import { loadOverrides, loadKeeperLooks } from "./map/view";
import { fetchFirstBloods } from "./components/live";
import { motionOk } from "./components/motion";

function addTargetBlank(html) {
  let dom = new DOMParser();
  let view = dom.parseFromString(html, "text/html");
  let links = view.querySelectorAll('a[href*="://"]');
  links.forEach(link => {
    link.setAttribute("target", "_blank");
    link.setAttribute("rel", "noopener noreferrer");
  });
  return view.documentElement.outerHTML;
}

const rgb = t => `rgb(${t.map(v => Math.round(v * 255)).join(",")})`;

window.Alpine = Alpine;

Alpine.store("challenge", {
  data: {
    view: "",
  },
});

Alpine.data("Hint", () => ({
  id: null,
  html: null,

  async showHint(event) {
    if (event.target.open) {
      let response = await CTFd.pages.challenge.loadHint(this.id);

      // Hint has some kind of prerequisite or access prevention
      if (response.errors) {
        event.target.open = false;
        CTFd._functions.challenge.displayUnlockError(response);
        return;
      }
      let hint = response.data;
      if (hint.content) {
        this.html = addTargetBlank(hint.html);
      } else {
        let answer = await CTFd.pages.challenge.displayUnlock(this.id);
        if (answer) {
          let unlock = await CTFd.pages.challenge.loadUnlock(this.id);

          if (unlock.success) {
            let response = await CTFd.pages.challenge.loadHint(this.id);
            let hint = response.data;
            this.html = addTargetBlank(hint.html);
          } else {
            event.target.open = false;
            CTFd._functions.challenge.displayUnlockError(unlock);
          }
        } else {
          event.target.open = false;
        }
      }
    }
  },
}));

Alpine.data("Challenge", () => ({
  id: null,
  next_id: null,
  submission: "",
  tab: null,
  solves: [],
  submissions: [],
  solution: null,
  response: null,
  share_url: null,
  max_attempts: 0,
  attempts: 0,
  ratingValue: 0,
  selectedRating: 0,
  ratingReview: "",
  ratingSubmitted: false,
  solved_by_me: false,
  // Set only by a correct flag in this drawer, so the benchmark animates on
  // the solve itself and shows as a still when you reopen a solved site.
  justSolved: false,
  submitting: false,
  shake: 0,
  copied: false,

  async init() {
    highlight();
  },

  getStyles() {
    return { "modal-dialog": true };
  },

  async showChallenge() {
    new Tab(this.$el).show();
  },

  async showSolves() {
    this.solves = await CTFd.pages.challenge.loadSolves(this.id);
    this.solves.forEach(solve => {
      solve.date = intl.format(new Date(solve.date));
      return solve;
    });
    new Tab(this.$el).show();
  },

  async showSubmissions() {
    let response = await CTFd.pages.users.userSubmissions("me", this.id);
    this.submissions = response.data;
    this.submissions.forEach(s => {
      s.date = intl.format(new Date(s.date));
      return s;
    });
    new Tab(this.$el).show();
  },

  getSolutionId() {
    let data = Alpine.store("challenge").data;
    return data.solution_id;
  },

  getSolutionState() {
    let data = Alpine.store("challenge").data;
    return data.solution_state;
  },

  setSolutionId(solutionId) {
    Alpine.store("challenge").data.solution_id = solutionId;
  },

  async showSolution() {
    let solution_id = this.getSolutionId();
    CTFd._functions.challenge.displaySolution = solution => {
      this.solution = solution.html;
      new Tab(this.$el).show();
      this.$nextTick(() => highlight());
    };
    await CTFd.pages.challenge.displaySolution(solution_id);
  },

  getNextId() {
    let data = Alpine.store("challenge").data;
    return data.next_id;
  },

  async nextChallenge() {
    let modal = Modal.getOrCreateInstance("[x-ref='challengeWindow']");

    // TODO: Get rid of this private attribute access
    // See https://github.com/twbs/bootstrap/issues/31266
    modal._element.addEventListener(
      "hidden.bs.modal",
      event => {
        // Dispatch load-challenge event to call loadChallenge in the ChallengeBoard
        Alpine.nextTick(() => {
          this.$dispatch("load-challenge", this.getNextId());
        });
      },
      { once: true },
    );
    modal.hide();
  },

  async getShareUrl() {
    let body = {
      type: "solve",
      challenge_id: this.id,
    };
    const response = await CTFd.fetch("/api/v1/shares", {
      method: "POST",
      body: JSON.stringify(body),
    });
    const data = await response.json();
    const url = data["data"]["url"];
    this.share_url = url;
  },

  copyShareUrl() {
    navigator.clipboard.writeText(this.share_url);
    let t = Tooltip.getOrCreateInstance(this.$el);
    t.enable();
    t.show();
    setTimeout(() => {
      t.hide();
      t.disable();
    }, 2000);
  },

  async copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      this.copied = true;
      setTimeout(() => (this.copied = false), 1600);
    } catch (e) {
      // Clipboard can be blocked on plain http; the text stays selectable.
    }
  },

  async submitChallenge() {
    if (this.submitting || !this.submission.trim()) return;
    this.submitting = true;
    try {
      this.response = await CTFd.pages.challenge.submitChallenge(this.id, this.submission);
    } finally {
      this.submitting = false;
    }

    // Challenges page might be visible to anonymous users, redirect to login on submit
    if (this.response.data.status === "authentication_required") {
      window.location = `${CTFd.config.urlRoot}/login?next=${CTFd.config.urlRoot}${window.location.pathname}${window.location.hash}`;
      return;
    }

    await this.renderSubmissionResponse();
  },

  async renderSubmissionResponse() {
    const status = this.response.data.status;

    if (status === "correct") {
      this.submission = "";
      this.justSolved = motionOk();
      this.solved_by_me = true;
      this.$dispatch("challenge-solved", this.id);
    } else if (status === "already_solved") {
      this.solved_by_me = true;
    } else if (status === "incorrect") {
      this.shake += 1;
      this.$nextTick(() => {
        const input = this.$root.querySelector(".challenge-input");
        if (input) input.select();
      });
    }

    // Decide whether to check for the solution
    if (this.getSolutionId() == null) {
      if (
        CTFd.pages.challenge.checkSolution(
          this.getSolutionState(),
          Alpine.store("challenge").data,
          this.response.data.status,
        )
      ) {
        let data = await CTFd.pages.challenge.getSolution(this.id);
        this.setSolutionId(data.id);
      }
    }

    // Increment attempts counter
    if (
      this.max_attempts > 0 &&
      this.response.data.status != "already_solved" &&
      this.response.data.status != "ratelimited"
    ) {
      this.attempts += 1;
    }

    // Dispatch load-challenges event to call loadChallenges in the ChallengeBoard
    this.$dispatch("load-challenges");
  },

  async submitRating() {
    const response = await CTFd.pages.challenge.submitRating(
      this.id,
      this.selectedRating,
      this.ratingReview,
    );
    if (response.value) {
      this.ratingValue = this.selectedRating;
      this.ratingSubmitted = true;
    } else {
      alert("Error submitting rating");
    }
  },
}));

// The map instance and layout live outside Alpine so they are never wrapped in
// reactive proxies (that would make every frame slow).
let map = null;
let layout = null;
let overrides = {};
let bloods = new Map();

// The landing's hand-off frame: fade it once the board has drawn underneath.
function dropSwoopStill() {
  const still = document.querySelector(".swoop-still");
  if (!still) return;
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      still.classList.add("is-gone");
      document.documentElement.classList.remove("swoop-arrive");
      setTimeout(() => {
        still.remove();
        document.documentElement.classList.remove("swoop-hud");
      }, 900);
    }),
  );
}

function isTyping(e) {
  const t = e.target;
  return (
    t &&
    (t.isContentEditable ||
      t.tagName === "INPUT" ||
      t.tagName === "TEXTAREA" ||
      t.tagName === "SELECT")
  );
}

Alpine.data("ChallengeBoard", () => ({
  loaded: false,
  challenges: [],
  view: "map",
  query: "",
  regions: [],
  groups: [],
  stats: { sites: 0, solved: 0, open: 0 },
  crew: { name: "", place: null, score: null },
  island: null,

  async init() {
    const saved = localStorage.getItem("igt.view");
    this.view = saved || (window.matchMedia("(max-width: 760px)").matches ? "list" : "map");

    const [challenges, ov] = await Promise.all([
      CTFd.pages.challenges.getChallenges(),
      loadOverrides(CTFd),
    ]);
    overrides = ov || {};
    this.challenges = challenges;
    this.mountMap();
    this.refresh();
    this.loaded = true;
    this.loadCrew();
    dropSwoopStill();

    fetchFirstBloods(CTFd).then(list => {
      bloods = new Map(list.map(b => [Number(b.challenge_id), b]));
      if (map) map.setFirstBloods(list);
      this.buildGroups();
    });
    loadKeeperLooks(CTFd).then(looks => map && map.setKeeperLooks(looks));
    window.addEventListener("igt:firstblood", e => {
      const b = e.detail;
      bloods.set(Number(b.challenge_id), b);
      if (map) map.addFirstBlood(b);
      this.loadChallenges();
    });

    if (window.location.hash) {
      let chalHash = decodeURIComponent(window.location.hash.substring(1));
      let idx = chalHash.lastIndexOf("-");
      if (idx >= 0) {
        let pieces = [chalHash.slice(0, idx), chalHash.slice(idx + 1)];
        let id = pieces[1];
        await this.loadChallenge(id);
      }
    }
  },

  // Name, rank and score for the crew card. Anonymous visitors just see the CTF name.
  async loadCrew() {
    const teams = window.init.userMode === "teams";
    const id = teams ? window.init.teamId : window.init.userId;
    if (!id) return;
    try {
      const r = await CTFd.fetch(`/api/v1/${teams ? "teams" : "users"}/me`, { method: "GET" });
      const j = await r.json();
      if (j && j.success && j.data) {
        this.crew = { name: j.data.name, place: j.data.place, score: j.data.score };
      }
    } catch (e) {
      this.crew = { name: teams ? window.init.teamName : window.init.userName, place: null, score: null };
    }
  },

  mountMap() {
    if (map) return;
    try {
      map = new TerrainMap(this.$refs.map, {
        onOpen: id => this.loadChallenge(id),
        onIsland: r => (this.island = r ? r.name : null),
        skipIntro: !!window.IGT_SWOOP,
      });
    } catch (e) {
      console.error("[map] failed to start, falling back to the list", e);
      map = null;
      this.view = "list";
    }
  },

  refresh() {
    layout = map
      ? map.setChallenges(this.challenges, overrides)
      : buildLayout(this.challenges, overrides);
    this.regions = layout.regions.map(r => ({
      name: r.name,
      title: r.title || r.name,
      biome: r.biomeLabel,
      solved: r.solved,
      total: r.total,
      svg: glyphSvg(r.glyph, false),
      color: r.ui,
    }));
    const open = layout.sites.filter(s => !s.locked && !s.anon);
    this.stats = {
      sites: layout.sites.length,
      open: open.length,
      solved: open.filter(s => s.solved).length,
    };
    this.buildGroups();
  },

  buildGroups() {
    if (!layout) return;
    const q = this.query.trim().toLowerCase();
    const match = s =>
      !q ||
      (!s.anon &&
        (s.name.toLowerCase().includes(q) ||
          (s.category || "").toLowerCase().includes(q) ||
          s.tags.some(t => String(t.value || t).toLowerCase().includes(q))));
    const groups = layout.regions.map(r => ({
      name: r.title || r.name,
      svg: glyphSvg(r.glyph, false),
      color: r.ui,
      solved: r.solved,
      total: r.total,
      items: [],
    }));
    const uncharted = {
      name: "Uncharted",
      svg: glyphSvg("unknown", false),
      color: "#8a93a8",
      solved: 0,
      total: 0,
      items: [],
    };
    for (const s of layout.sites) {
      if (!match(s)) continue;
      const g = s.region ? groups[s.region.index] : uncharted;
      g.items.push({
        id: s.id,
        name: s.name,
        value: s.value,
        solves: s.solves,
        solved: s.solved,
        locked: s.locked,
        anon: s.anon,
        blood: bloods.has(s.id) ? bloods.get(s.id).name : null,
        island: s.region ? s.region.title || s.region.name : "",
        svg: glyphSvg(s.anon ? "unknown" : s.region.glyph, s.solved),
      });
    }
    for (const g of groups) g.items.sort((a, b) => a.value - b.value || a.name.localeCompare(b.name));
    if (uncharted.items.length) {
      uncharted.total = uncharted.items.length;
      groups.push(uncharted);
    }
    this.groups = groups.filter(g => g.items.length);
  },

  applyQuery() {
    if (map) map.setQuery(this.query);
    this.buildGroups();
  },

  clearQuery() {
    this.query = "";
    this.applyQuery();
    this.$refs.search.blur();
  },

  openFirstMatch() {
    const first = this.groups.flatMap(g => g.items).find(c => !c.locked && !c.anon);
    if (!first) return;
    if (map && this.view === "map") map.flyToSite(first.id);
    this.loadChallenge(first.id);
  },

  setView(v) {
    this.view = v;
    localStorage.setItem("igt.view", v);
    if (v === "map" && map) this.$nextTick(() => map.resize());
  },

  hotkey(e) {
    if (e.ctrlKey || e.metaKey || e.altKey || isTyping(e)) return;
    if (document.body.classList.contains("modal-open")) return;
    if (e.key === "/") {
      e.preventDefault();
      this.$refs.search.focus();
    } else if (e.key === "l" || e.key === "L") {
      this.setView(this.view === "map" ? "list" : "map");
    }
  },

  flyToRegion(name) {
    if (map) map.flyToRegion(name);
  },

  zoom(f) {
    if (map) map.zoomBy(f);
  },

  fit() {
    if (map) map.fit();
  },

  openSite(id) {
    this.loadChallenge(id);
  },

  onSolved(id) {
    // The map ripples when loadChallenges sees the new solve.
  },

  async loadChallenges() {
    this.challenges = await CTFd.pages.challenges.getChallenges();
    this.refresh();
    this.applyQuery();
    this.loadCrew();
  },

  async loadChallenge(challengeId) {
    await CTFd.pages.challenge.displayChallenge(challengeId, challenge => {
      challenge.data.view = addTargetBlank(challenge.data.view);
      Alpine.store("challenge").data = challenge.data;

      // The drawer wears the colour of the challenge's island.
      const region = layout && layout.regions.find(r => r.name === challenge.data.category);
      const win = document.getElementById("challenge-window");
      if (win) win.style.setProperty("--isl", region ? region.ui : "#62d3d0");

      if (map && this.view === "map") {
        const drawer = Math.min(600, window.innerWidth);
        map.revealBeside(Number(challengeId), drawer);
      }

      // nextTick is required here because we're working in a callback
      Alpine.nextTick(() => {
        let modal = Modal.getOrCreateInstance("[x-ref='challengeWindow']");
        // TODO: Get rid of this private attribute access
        // See https://github.com/twbs/bootstrap/issues/31266
        modal._element.addEventListener("hide.bs.modal", () => map && map.releaseBeside(), { once: true });
        modal._element.addEventListener(
          "hidden.bs.modal",
          event => {
            // Remove location hash
            history.replaceState(null, null, " ");
          },
          { once: true },
        );
        modal.show();
        history.replaceState(null, null, `#${challenge.data.name}-${challengeId}`);
      });
    });
  },
}));

Alpine.start();
