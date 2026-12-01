# IGT CTF archipelago: landing hero, social card, landing flight

The landing renders the board's own world live (`assets/js/landing.js`): a low
perspective camera that sways and follows the pointer, over a still image that
shows until the first frame is drawn (and stays when WebGL is missing). "Open
the map" flies the camera up into the board's opening frame, saves that frame
to sessionStorage, and the board (`templates/challenges.html`) shows it before
first paint and fades it out once the map has drawn the same picture.

This folder holds the pages that render the stills and preview the flight,
straight from the theme's modules with made-up categories.

| Page | What it makes |
|---|---|
| `hero.html` | the landing still (`isles-2560.webp`, `isles-1280.webp`, `isles-1280.jpg`) and the social card (`isles-og.jpg`) |
| `fly.html` | one frame of the landing flight: `?p=0` landing … `?p=1` board, `?end=1` the hand-off frame |
| `keepers.html` | the first-blood keepers concept sheet (`out/keepers.png`) |
| `gramophone.html` | the gramophone deck with a painted picture disc (`out/gramophone.png`) |
| `mock.html` | the first archipelago mock (reference only) |

## Render (headless Chrome, from the repo root)

```
"C:/Program Files/Google/Chrome/Application/chrome.exe" --headless=new --allow-file-access-from-files --enable-unsafe-swiftshader --use-angle=swiftshader --hide-scrollbars --window-size=2560,1440 --virtual-time-budget=30000 --screenshot=design/vibrant/out/hero.png "file:///<repo>/design/vibrant/hero.html?w=2560&h=1440&left=0.34&zoom=1.55&dx=-40&dy=10"
```

- Social card: `--window-size=1200,630` and `?w=1200&h=630&left=0.36&zoom=1.35&dx=-30&dy=10&card=IGT%20CTF&sub=Capture%20the%20flag`
- Flight frames: `--window-size=1600,900` and `fly.html?p=0.5`
- Keepers sheet: `--window-size=1600,1810` and `keepers.html`
- Gramophone: `--window-size=1600,900` and `gramophone.html?zoom=1.25&p=0.35` (`plain=1` black vinyl, `arrow=1` marks the picture's top, `yaw`, `tilt`)

Then convert to WebP/JPEG (PIL) into `CTFd/themes/igt/assets/img/`. The files
carry the `isles-` name so browsers that cached the old dark hero (`hero-*`)
fetch the new one; rename again if the art ever changes.

## Decisions (dated)

- 2026-12-01: archipelago replaces the dark contour hero; the landing is the
  live world, the still is only the first paint and the no-WebGL fallback.
- 2026-12-01: the flight looks at one fixed point and shrinks the field of
  view toward zero as it lands, so its last perspective frame matches the
  board's orthographic frame (mean pixel difference about 1/255 at 1600x900);
  the swap of cameras doesn't show.
- 2026-12-01: the flight runs only on screens 900px and wider, with motion on
  and real challenge data; otherwise "Open the map" is a plain link.

- 2026-12-01: first blood gets a keeper: a small islander per team
  (`assets/js/map/keeper.js`), parts picked from a hash of the account id so
  every player sees the same character for a team. It stands on the flag's
  base gripping the pole, turns to face the camera, hops now and then, and
  drops in under a red-and-cream parachute when a first blood arrives live.
  In island view only the raised island's keepers show, and each label gets
  a "held by <team>" tag (yellow for your own team).
- 2026-12-01: captains choose their team's keeper (players choose their own
  in users mode) on the team page: hat, face, body, extra, outfit, accent,
  skin and pose, with a live preview. Saved by the `igt_keepers` plugin
  (`CTFd/plugins/igt_keepers`, table `igt_keepers`), which only accepts the
  parts and colours listed in both it and `keeper.js`; keep the two lists in
  step. Teams that never choose keep the automatic keeper. Boards pick up a
  change on their next load.

- 2026-12-01: a gramophone in the top bar (`assets/js/components/gramophone.js`,
  3D deck in `assets/js/gramophone/stage.js`, loaded only when opened). A box,
  a picture-disc record, a tonearm, a brass horn and a crank, all from code.
  The track's video plays on the record and stays upright for the viewer,
  while the grooves and the label (track colour and title) turn over it.
  The player can drag to turn the deck, scroll to zoom, click the record to
  play or pause, and drag the arm across the record to seek; the arm also
  walks in with the song. Music carries over between pages (localStorage
  `igt.gramo`); if the browser blocks that, the button says "Resume" and the
  first click anywhere resumes. Calm mode stops every spin and note; the
  music keeps playing.
- 2026-12-01: the music is deployment configuration, never in the repo: the
  `igt_gramophone` plugin serves only the files listed in `playlist.json` in
  the folder named by `IGT_MUSIC_DIR` (with range requests for seeking).
  With no folder, the deck plays the house record, "Lantern Harbour", an
  original tune in D dorian played live in WebAudio.
- 2026-12-01: fixed: a live first blood's keeper never showed its parachute.
  `World.syncKeepers` placed keepers with `stepKeepers(t, 0, still = true)`,
  and `still` lands every drop at once. It now places them with no time
  passing and `still = false`; calm mode still lands them on the next frame.
  Found while filming the promo (`design/promo/`).
- 2026-12-01: Vite `base: "./"` so lazy chunks preload next to the file that
  imports them (they were asking for `/assets/...` at the site root and
  getting 404s, though the import itself still loaded).

## Licences

All geometry, colour and motion made from code in the theme. Fonts: Barlow,
Barlow Condensed, Caveat (SIL OFL, via @fontsource). three.js (MIT).

Music: the event's playlist must be music the organisers have the rights to
play to the room and stream to players. The house record is original, made
in code for this theme. The test playlist on the organiser's PC (copies of
commercial anime and game tracks) is private, kept outside the repo, and
must not be deployed.
