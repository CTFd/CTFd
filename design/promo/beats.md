# Beats and shot list: hero cut (60 s, 16:9)

Tempo 120 BPM, 4/4: **one bar = 2 s = 60 frames at 30 fps** (capture at 60 fps and conform, so slow motion stays available). Cuts land on the downbeats; big moments land on bar 1 of a phrase.
Shot kinds: **A** world (shot page), **B** real UI page, **D** motion graphics (see `production.md`).

## Act 1: the hook (0:00–0:08)

| # | Time | Shot | Kind | Picture | On screen | Sound |
|---|---|---|---|---|---|---|
| 1 | 0:00–0:02 | Hook | A | Tight on an empty flag pole on a small island. A red-and-cream parachute drops into frame and a keeper lands, grips the pole, and the flag snaps red. Hard cut on the landing. | — | Silence → wind gust → **drum hit + cloth snap** on the landing |
| 2 | 0:02–0:04 | Whip out | A | The camera rips up and back (speed ramp) through a cloud to reveal the whole archipelago from the landing's low camera | **FIRST BLOOD.** plate slams in, then slides off on the whip | Whoosh up, the music's first bar starts under it |
| 3 | 0:04–0:08 | Title | A + D | Landing view, the slow sway of `landing.js`. Plates build the title on the beats | **IGT CTF** · then *"the board is a world"* in Caveat | Music: the motif (Lantern Harbour, re-arranged), sea bed |

## Act 2: the world (0:08–0:32)

| # | Time | Shot | Kind | Picture | On screen | Sound |
|---|---|---|---|---|---|---|
| 4 | 0:08–0:12 | Open the map | B → A | The drawn cursor clicks "Open the map". The **real landing flight** (`fly.html` p 0→1) climbs and lands on the board's top-down frame exactly on the bar | — | Click (wooden), a rising swell, then the **drop** lands with the board |
| 5 | 0:12–0:16 | Islands = categories | A + D | Board from above, slow push. Island names pop as plates, one per beat, tracked to their islands | WEB · CRYPTO · PWN · FORENSICS · (made-up mix) | A plate thump per name, pitched up the scale |
| 6 | 0:16–0:18 | Clouds | A | Lock clouds over unsolved challenges drift; one cloud parts and a flag shows. **Cloud wipe** to the next shot | *locked? clouds.* | Air, a soft "reveal" chime |
| 7 | 0:18–0:22 | Island dive | A | Click on an island: it **rises in 3D** with its numbered checkpoints; the camera orbits a quarter turn | — | Earth rumble under the rise, checkpoint ticks 1-2-3 |
| 8 | 0:22–0:26 | Solve | B | The challenge drawer slides in (paper rustle), a flag is typed `IGT{...}`, Enter → **"Captured!"** stamp + the `surveyed` sun mark | **Every challenge is an island.** | Keys typed on the beat, Enter = **brass ting** + stamp thud |
| 9 | 0:26–0:28 | Flag rises | A | Match-cut on the flag: the solved flag rises on the island in sun yellow | — | Cloth flap, small crowd-free "yes" synth stab |
| 10 | 0:28–0:32 | First blood live | B + A | The real **first-blood toast** (the red `firstblood` mark) on a projector-sized frame → cut to the keeper dropping in live under its parachute on the board | **…and your team plants the flag.** | Low drum hit, whoosh down, landing thump |

## Act 3: your team, your keeper (0:32–0:44)

| # | Time | Shot | Kind | Picture | On screen | Sound |
|---|---|---|---|---|---|---|
| 11 | 0:32–0:38 | Dress your keeper | B | The team page keeper editor: hat, face, body, outfit, accent and pose change **on every beat, on 2s** (stop-motion feel). Three different finished keepers, side by side | **Captains choose the keeper.** | A pop per change, a quick drum pattern |
| 12 | 0:38–0:42 | Keepers on the board | A | Low camera sweeps past three islands, each held by a different keeper, with "held by <team>" tags; one tag is yellow ("yours") | — | Music builds, each keeper hop gets a tiny boing |
| 13 | 0:42–0:44 | Scoreboard | B | The scoreboard race (made-up teams): lines climbing, one overtakes at the bar line | — | Riser into the break |

## Act 4: the break (0:44–0:52)

| # | Time | Shot | Kind | Picture | On screen | Sound |
|---|---|---|---|---|---|---|
| 14 | 0:44–0:46 | Needle drop | A | **The music cuts.** Macro on the gramophone: the tonearm lowers onto the record | — | Silence for 4 frames → needle drop, crackle |
| 15 | 0:46–0:50 | The deck | A | The deck orbits slowly; on the record, the picture disc shows **the archipelago from above** (the promo's own footage), the label turning over it; notes float from the horn | **Music while you hack.** | The motif returns, filtered as if from the horn (band-passed, mono), and opens up to full width at the end of the bar |
| 16 | 0:50–0:52 | Record spin → title | A + D | The label spins up and becomes the end-card plate (**record spin** transition) | — | Needle scratch → the full drop returns |

## Act 5: the call (0:52–1:00)

| # | Time | Shot | Kind | Picture | On screen | Sound |
|---|---|---|---|---|---|---|
| 17 | 0:52–0:58 | End card | A + D | The archipelago at its calmest, the camera settling. The plates stack up | **IGT CTF** · **date** · **place** · **Register your team → URL** | Last chord, sea bed |
| 18 | 0:58–1:00 | Hold | D | Hold the end card for the full 2 s; the flag on the title flutters once | — | The chord rings out, gulls, one last flag flap |

The story check (gate 1): hook in 2 s (a parachute landing on a red flag is motion plus a question), the idea stated by 0:22 ("every challenge is an island"), the payoff at 0:32 ("your team plants the flag"), a quiet beat before the end so the CTA lands.

## Vertical cut (30–40 s, 1080×1920)

Shots 1, 2, 4, 5, 7, 8, 10, 11, 15, 17. World shots are **re-captured** at 1080×1920 (a new window size on the same shot page and camera path, re-framed so the subject is in the middle third), not cropped from 16:9. Text stays out of the top ~250 px and the bottom ~350 px (platform buttons and captions).

## Teaser (15 s)

Shots 1 → 2 → 7 → 10 → 17 (short end card: title + date). Works with the sound off: every line is on screen.

## Shots to capture (the list that drives the build)

| Shot page / page | Used in | Notes |
|---|---|---|
| `shots/keeper-landing.html` | 1, 10 | Close-up camera on one flag, keeper drop, chute colours fixed |
| `shots/whip.html` | 2 | Speed-ramped camera from the hook to the landing view |
| `landing` (real page) | 3, 4 | With the time shim; title plates are added in the comp |
| `fly.html` (exists) | 4 | p from 0 to 1 mapped to the music's swell |
| `shots/board.html` | 5, 6, 12, 17 | Push, cloud drift, the low sweep past keepers, the end settle |
| `shots/rise.html` | 7, 9 | Island rise + quarter orbit, flag rise |
| challenges page + drawer (real) | 8 | Scripted typing, demo seed |
| first-blood toast (real) | 10 | Triggered by a demo solve on the seeded server |
| team page keeper editor (real) | 11 | Scripted part changes, one per beat |
| scoreboard (real) | 13 | Demo solves spread over time so the lines cross |
| `gramophone.html` (exists, extended) | 14, 15, 16 | Camera path, arm drop, picture = a render of shot 5 |

---

# Cut v1 (2026-12-01): what was actually built

Cut to the private music (123 BPM, bar = 1.951 s, bar 1 at 1.921 s), so the plan above moved to that grid. The source of truth is `EDIT`, `TITLES` and `FLASHES` in `shots/film.html` (picture) and `tools/mix.py` (sound); this table mirrors them.

| Film time | Bars | Shot (kind) | On screen | Sound |
|---|---|---|---|---|
| 0:00–5.8 | pickup–2 | `hook` (world): keeper parachutes onto Handshake Inlet, lands on bar 1, camera rips back to the archipelago | FIRST BLOOD. → IGT CTF · *capture the flag* | wind, flutter, kick + cloth snap + boom on bar 1, whoosh |
| 5.8–15.6 | 3–7 | `landing` (real page): hero card, cursor to "Open the map", the real flight at half speed | — (the page's own title) | click, rising flight whoosh |
| 15.6–19.5 | 8–9 | `board-take` (real): the board, slow push | Every category / is an island. | bass enters on bar 8, flash |
| 19.5–21.4 | 10 | `sweep` (world): low past keepers | Every challenge / is a flag. | |
| 21.4–35.1 | 11–17 | `board-take` (real): Networking rises, Handshake Inlet, typed flag (punch-in), **Flag captured!** on bar 15, drawer closes, keeper parachutes in, real FIRST BLOOD toast | Plant it first / and your keeper holds it. | clicks, typing, ting + drum on bar 15 |
| 35.1–41.0 | 18–20 | `keepers-take` (real): captain's keeper editor, one change per beat | Captains dress the keeper | a click per beat |
| 41.0–42.9 | 21 | `keepers` (world): dolly along keepers | — | |
| 42.9–46.8 | 22–23 | `gramo` (deck): needle drops, the archipelago plays on the record, dive in | Music while you hack | music through the horn, crackle, needle drop, scratch |
| 46.8–58.5 | 24–29 | chorus montage: `board`, `lift`, `drop2`, `scoreboard-take`, `sweep`, `rise` | Web · Crypto · Pwn / Forensics · Reversing / First bloods drop in / Live scoreboard / Your crew. Your keeper. | full chorus, flash on bar 24 |
| 58.5–64.0 | 30–31 + tail | `end` (world): the archipelago at rest | IGT CTF · Capture the flag · teams · Register your crew · *date & place coming soon* | tape stop at 62.0, sea, gull, flag flap |

Cut v1 is superseded by cut v2 below.

Open: the end card's date, place and URL (placeholders until the organisers give them). Not built yet: the vertical cut and the 15 s teaser (same shots, re-captured at 1080×1920 for world shots).

---

# Cut v2 (2026-12-01): the gramophone opens the film

Film time = song time + 1.9 s: the needle meets the record at 1.9 s and the song plays from its start. Bars below are song bars (film time of bar n = 1.9 + 1.921 + (n − 1) × 1.951 s).

| Film time | Bars | Shot | On screen | Sound |
|---|---|---|---|---|
| 0:00–6.8 | (needle) pickup–2 | `gramo-open` (deck): fade up from black, the arm parks, lifts, swings onto the record and lowers at 1.9 s; the camera pulls back to the deck and swoops over the "IGT CTF" label | the label | platter rumble, arm tick, swing, needle drop; the song from its first note through the horn (mono, band-passed, crackle) |
| 6.8–11.6 | 3–4 | `hook` (world), cut in mid-descent: the keeper lands on bar 3, the camera rips back | First blood. → IGT CTF · *capture the flag* | wind, flutter; needle scratch into **the clean song on bar 3** + kick, snap, boom, whoosh |
| 11.6–17.5 | 5–7 | `landing` (real page): cursor to "Open the map", the flight | *the board is a world* | click, flight whoosh |
| 17.5–44.8 | 8–21 | as v1 (board take, sweep, solve, first blood, keeper editor, keepers) | as v1 | as v1 |
| 44.8–48.7 | 22–23 | `orbit` (world): the busiest island rises, the camera circles it | Ready. · Set. · Sail! (on the beats of bar 23) | the song's pre-chorus, a riser into bar 24 |
| 48.7–65.9 | 24–31 + tail | chorus montage and end card, as v1 | as v1 | full chorus; tape stop at 63.9, sea, gull, flag flap |

## Solo cut (2026-12-02)

The same edit for an individual event (`film.html?cut=solo`): players with handles instead of crews, the keeper editor on the player page, and these titles changed: "Captains dress the keeper" → **Dress your keeper**, "Your crew. Your keeper." → **Your flags. Your keeper.**, "Capture the flag · teams" → **Capture the flag · solo**, "Register your crew" → **Register to play**.
