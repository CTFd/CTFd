# IGT CTF promo: "Chart the archipelago"

> **In production (2026-12-01).** Capture tools built and tested; first test take done. Items marked **(to confirm)** still need the organisers' answer.

## Brief

| | |
|---|---|
| Audience | University students who could play: some have done CTFs before, most haven't. Also the organising club and its sponsors. |
| Where it plays | (1) The venue projector before the opening and in breaks. (2) YouTube / LinkedIn in 16:9. (3) Instagram Reels / TikTok in 9:16. (4) A 15 s teaser for stories. |
| Length | Hero cut **60 s** (16:9). Vertical cut **30–40 s**. Teaser **15 s**. All three come from the same shots. |
| Feeling | "This isn't a scoreboard, it's a world." Playful, bright and confident, like the opening of a game rather than a corporate ad. |
| The one thing to remember | **Every challenge is an island, and your team plants the flag.** |
| Call to action | Register your team · date · place · URL **(to confirm)** |
| Language | On-screen text in English, with no voice-over (it plays in noisy rooms and on muted phones). A French subtitle or text version is possible **(to confirm)**. |
| Deadline | **(to confirm)** Plan for about 2–3 weeks of part-time work (schedule below). |

**Gate 0:** a stranger can say "a promo that makes students want to join the IGT CTF by showing that its board is a playable toon world". ✔ once the CTA and date are filled in.

## Approach in one paragraph

Film the **real site**, not mock-ups, and do it **frame by frame from code** instead of screen recording. The theme's three.js world and its UI then come out perfectly smooth at any resolution (4K, vertical), with exact, repeatable timing that can be cut to the beat. The motion-graphics layer (titles, callouts, transitions, the "plates" UI language) is built in the site's own look rules: cream plates, a 3px ink outline, hard offset shadows, Barlow Condensed, no glow and no glass. Film and site then read as one product. Sound is half of the film: an original score plus synthesised UI, world and vinyl effects, mixed to −14 LUFS.

## How each kind of shot gets made

| Kind | What it is | Tool | Why |
|---|---|---|---|
| **A. World shots** | 3D archipelago, landing flight, island rise, keepers, gramophone deck | **Shot pages** in `design/promo/shots/` that import the theme's own modules (like `fly.html`, `keepers.html`, `gramophone.html` today) and expose `setTime(t)`. A Node script (Node 24 has WebSocket built in, so nothing to download) drives Chrome over the DevTools protocol: set the time → render → `Page.captureScreenshot` → next frame. | Perfect motion with no dropped frames. Camera paths are keyframed in code, so a move can be re-timed to the music in seconds. 4K or 9:16 is just a different window size. |
| **B. UI shots** | The challenge drawer, typing a flag, "Captured!", the first-blood toast, the keeper editor on the team page, the scoreboard | The same capture script on the **real pages** of a local CTFd seeded with demo data, with the page clock frozen and stepped (a small time shim injected before page scripts: `performance.now`, `requestAnimationFrame`, `Date`, CSS animations via `document.getAnimations()`). Clicks and typing are scripted, and a drawn cursor is added in the comp. | The real product. It's deterministic, so a retake comes out identical. |
| **C. Fallback** | Anything the shim can't freeze (a video element, a WebAudio-timed bit) | OBS at 60 fps (installed), a 2560×1440 browser window, a hidden system cursor | Only where frame stepping fails. Flag these shots during the capture test. |
| **D. Motion graphics** | Title plates, island-name callouts, kinetic type, transitions, end card, the "IGT CTF" mark | **EffectCraft** (scripted comps, like `design/motion/marks.jsx`) for 2D type and plates. **Blender 5.3** only for the one 3D "UI cards floating in the world" shot (D4 in beats). Resolve **Fusion** for tracking callouts onto moving islands. | Scripted means rebuildable and re-timeable. Blender is used once, where it pays off. |
| **E. Edit, grade, sound** | Cut, colour, mix, deliver | **DaVinci Resolve** (installed, free) for edit, Fusion and Fairlight. The **numpy sound engine** (from BÂTIMENT B) for synthesised effects. `encode.py` for the final encodes. | Same chain as the last film. |

Demo data rules: made-up category, challenge and team names only (no real teams or players without their OK). Seed a **separate local CTFd database** for filming so the real event data is never touched. Players and teams are invented, and the keepers are dressed by hand so the shots look varied.

## Look and sound bible (stage 3, to build)

- **Palette:** the theme's tokens as they are: sea, sand, sun yellow (= solved / "yours"), blood red (= first blood only), cream plates, ink. Red appears **only** for first blood, so it stays a signal.
- **Type:** Barlow Condensed 800 for titles and callouts, Barlow 600 for lines, the mono for data (points, timers), Caveat sparingly for one hand-written aside. All SIL OFL, already in the theme.
- **Motion language:** plates slam in with **overshoot then settle** (4–6 frames); hard shadows *slide* rather than fade. Holds of 8–12 frames before every reveal. Camera moves always ease in and out; one **whip pan** per act at most. Speed ramps only on the flight.
- **Transitions that belong to this world:** (1) **cloud wipe**: the board's lock clouds drift across the frame; (2) **flag-pole cut**: match-cut on a flag rising; (3) **record spin**: the gramophone label turns into the next shot's title plate.
- **Finish:** light grain in Resolve (last step), no halation (it would read as glow). Clean 4K masters, down to 1080p.
- **Sound palette:** sea and wind bed, gulls (synthesised), wooden **plate thumps** for UI, paper rustle for the drawer, a cloth flap for flags, parachute whoosh, brass "ting" for Captured!, a low drum hit for first blood, and vinyl crackle, needle drop and needle scratch for the gramophone act. UI sounds are dry and close; world sounds get space.
- **3 key frames to make first** (gate 3): (1) the hook: a keeper landing on a red flag; (2) the board with three island callouts on plates; (3) the end card over the archipelago.

## Music (decision needed)

The private gramophone playlist (commercial tracks) **cannot** be in a public promo, and neither can those videos on the record. Options:

1. **Original score made in code**, built on the house record's "Lantern Harbour" motif (D dorian 6/8), re-arranged at ~120 BPM in 4/4 with drums for the edit. Free, no licence questions, and the site's own tune becomes the event's theme. **Recommended.**
2. **ElevenLabs Music** (paid Starter plan, ~$5–6/mo, commercial use allowed). Faster, but generic. Needs your OK for the account and the cost.
3. **A club member composes or performs it.** Best if someone can, with their written OK and credit.

In the promo, the gramophone plays the house record, and the **picture on the disc is the promo's own footage** (the archipelago from above). It's self-referential and clean.

## Status

| Stage | State | Deliverable | Notes |
|---|---|---|---|
| 0 Brief | draft | this file | CTA, date, deadline, language to confirm |
| 1 Script / beats | done (v2) | `beats.md` → "Cut v2" | Retimed to the music's grid: 123 BPM, bar 1.951 s; v2 opens on the gramophone, 65.9 s |
| 2 Board / previs | — | `animatic_v001.mp4` | Built from the existing stills (`hero.html`, `fly.html?p=`, `keepers.png`, `gramophone.png`) plus screenshots, cut on a temp click track in Resolve. Gate: plays at 60 s and the story works with no polish |
| 3 Look & sound bible | — | 3 key frames + sound palette | See above |
| 4 Capture | test passed | `tools/capture.mjs`, `tools/timeshim.js`, `tools/film_server.py`, `shots/solve.json` | GPU headless capture at about 0.3 s/frame (1080p). Real-page test: island rise, drawer, typed flag, real "Flag captured!" and first blood; 12 s captured in 108 s |
| 5 Build | done (v2) | `shots/world.html` (9 world shots, `orbit` new in v2), `shots/gramo.html` (`mode=open` for the opening), `shots/film.html` (compositor), `tools/film_server.py` | Motion graphics built in HTML/CSS inside the compositor instead of EffectCraft: same look rules, frame-exact, one file |
| 6 Animate | done (v1) | camera paths in `world.html`/`gramo.html`, cursor scripts `shots/*.json` | |
| 7 Render | done (v2) | `<work>/shots/*/#####.png`, `<work>/film/v2/#####.jpg` | About 3,300 frames captured; all resumable |
| 8 Sound | done (v2, private) | `<work>/music/mix-v2.wav` + `stems-v2`, `tools/mix.py` | −14.0 LUFS integrated, peak −1.2 dBFS. Effects all synthesised in `mix.py` |
| 9 Edit · grade · finish | — | Resolve project, master ProRes or PNG sequence | |
| 10 Deliver | — | 16:9 1080p/4K, 9:16 1080×1920, 15 s teaser, projector file | Projector file: test it on the real projector before the event |

## Schedule (part-time, about 2–3 weeks)

| Days | Work |
|---|---|
| 1–2 | Confirm the brief, lock `beats.md`, temp music, **animatic v001** → review |
| 3 | Capture test: script + time shim on `fly.html` and the challenge drawer. Measure seconds per frame at 1080p and 4K |
| 4–5 | Demo-data seed, shot pages for the A shots, 3 key frames → review (gate 3) |
| 6–9 | Capture all shots, EffectCraft comps, the Blender card shot |
| 10–11 | Score + sound design, then picture lock |
| 12–13 | Grade, finish, mix, vertical reframe, teaser |
| 14 | Deliver, phone and projector check, licences recorded |

## Risks and how they're handled

- **The time shim misses an animation** (Alpine transitions, CSS keyframes, video). Day 3's test finds this; fallback is OBS for that shot.
- **Headless Chrome on SwiftShader is slow at 4K.** Try GPU capture first (`--use-angle=d3d11` with a visible window). If it's too slow, capture at 1440p and finish at 4K only for the projector version.
- **The site changes while we film** (it's still being built). Freeze a copy of the theme build for filming (`static/` snapshot), and record which one in this file.
- **Shared PC.** Captures are long CPU/GPU jobs: announce each with its ETA, run in the background, make it resumable.

## Decisions (dated)

- 2026-12-01: **music for the first cut: "Last Surprise" (Persona 5), private version only.** The user asked for one of the gramophone test tracks. Picked because it has the steadiest strong beat of the set (123 BPM, beat confidence 0.68 against 0.17–0.72 for the others), sits next to the planned 120 BPM grid, and its heist mood fits capture-the-flag. It is copyrighted: this cut can't be posted, streamed or played at the event. A public version needs licensed or original music (see Music).
- 2026-12-01: filming runs on a second CTFd (`tools/film_server.py`, port 4001) on a copy of the dev database, with made-up crew and challenge names and its own cache folder. The dev server and `CTFd/ctfd.db` are never touched. The film player's test login and the on-camera flag live in `film-login.txt` in the private work folder; `--reset` undoes the on-camera solve for a retake.
- 2026-12-01: heavy and private files (frames, music cuts, renders, the film database) live outside the repo in `~/Videos/IGT CTF promo (private)/` (override with `PROMO_WORK`). The repo holds only the tools, shot scripts and these notes.
- 2026-12-01: theme bug found while filming, fixed in `assets/js/map/world3d.js` (`syncKeepers`): it placed keepers with `still = true`, which landed a live first blood's keeper at once, so the parachute drop never played on the real board. Now it places them without finishing the drop; calm mode still lands them on the next frame. Theme rebuilt.
- 2026-12-01: motion graphics are drawn in the compositor page (`shots/film.html`) in HTML/CSS rather than EffectCraft, so titles use the site's own fonts and plate style and sit frame-exact on the beat grid.
- 2026-12-01: capture-tool lesson: when time freezes, pending animation frames must move onto the virtual queue. Dropping them silently stopped the board's render loop, which only re-arms itself from inside its own callback.

- 2026-12-01: **cut v2 (user's change): the film opens on the gramophone, and the mid-film break is gone.** The tonearm parks, lifts, swings onto the record and lowers; the song starts from its first note at the needle drop (1.9 s), heard through the horn (mono, 380–3400 Hz, crackle), and a needle scratch turns it into the clean track on bar 3, where the hook's keeper lands. Bars 22–23 now hold an island orbit with "Ready. Set. Sail!" in place of "Music while you hack". Everything after the opening moved by 1.9 s (film time = song time + 1.9). The arm is animated in `gramo.html` (the stage's own arm only walks with the song), filmed from the arm's side because the horn hides the swing from the front.
- 2026-12-02: **a solo cut for an individual event**, alongside the team cut (the format isn't decided). The film server seeds it with `--seed --mode users`: the CTF in users mode, every player under a made-up handle, first bloods and keepers per player, and "mira" as a mid-table player. Titles switch with `film.html?cut=solo` ("Dress your keeper", "Your flags. Your keeper.", "Capture the flag · solo", "Register to play"), and the keeper editor is filmed on the player page. Same edit and music timing as v2. Its frames live in the work folder's `solo/` subfolder (`PROMO_WORK`), so the team cut's files stay as they are. The site's landing copy now says "race the other players" in users mode (it said crews in both).
- 2026-12-01: film the real site frame by frame from code (shot pages + a DevTools capture script), not by screen recording; OBS only as the fallback.
- 2026-12-01: motion graphics follow the theme's look rules (plates, ink lines, hard shadows), so film and site look like one product.
- 2026-12-01: no voice-over; on-screen text carries the message (noisy venue, muted phones).
- 2026-12-01: the private test playlist and its videos stay out of every version of the promo.

## Licences

- Site, world, characters, marks: made in code for this theme (see `design/vibrant/README.md`, `design/motion/README.md`).
- Fonts: Barlow, Barlow Condensed, Caveat: SIL OFL (@fontsource).
- Music: **to decide** (see Music).
- SFX: synthesised in the numpy engine (no licence needed). If a library is used: Sonniss GDC (royalty-free), with each file recorded here.

## Rebuild (from the repo root; work folder = `~/Videos/IGT CTF promo (private)` or `$PROMO_WORK`)

1. `python design/promo/tools/film_server.py --work "<work>/server" --seed`, then run it: `... --port 4001` (background), then `... --export` for `board.json`.
2. World shots: `bash design/promo/tools/capture_world.sh hook:5.9 sweep:2.2 board:2.2 lift:2.2 keepers:2.2 drop2:2.4 rise:2.4 orbit:4.3 end:6.5`; the opening deck: `node design/promo/tools/capture.mjs url="<file url of shots/gramo.html>?mode=open&pic=<file url of <work>/shots/board/00040.png>" out=<work>/shots/gramo-open dur=7.3 fps=30 gpu=1 settle=500 ready="document.title==='ready'" actions=<work>/shots-go.json`.
3. Real takes: `bash design/promo/tools/real_takes.sh` (resets the on-camera solve itself).
4. Sound: `blender -b --disable-autoexec -P design/promo/tools/mix.py -- music=<track> out=<work>/music/mix-v2.wav stems=<work>/music/stems-v2`.
5. Picture + encode: `bash design/promo/tools/render_film.sh v2 <work>/music/mix-v2.wav 65.9`.
6. Solo cut: same steps with `PROMO_WORK=<work>/solo CUT=solo`, the server seeded with `--seed --mode users` into `<work>/solo/server`, and `render_film.sh v2-solo <work>/music/mix-v2.wav 65.9` (same music).
Framing stills: `bash design/promo/tools/stills.sh <shot> <dir> <t> ...`.

## Next

1. Review cut v2 and the solo cut (private, music not cleared); pick one when the event format is set.
2. End card: date, place and registration URL from the organisers.
3. Public version: licensed or original music, then remix with `mix.py` (the effects stay).
4. Vertical cut (1080×1920) and the 15 s teaser.
