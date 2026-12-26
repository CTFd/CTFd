# IGT CTF landing hero (still)

> Superseded on 2026-12-01: the landing is now the live archipelago (see `design/vibrant/README.md`). This dark contour still is no longer used by the theme.

Brief: the first thing a player sees at the event URL before and during the CTF. Audience: university CTF players, on laptops and on the venue projector. Feeling: a quiet, unexplored survey sheet at night, waiting to be charted. The one thing to remember: "the challenges are a map you survey". Delivery: web hero image behind the countdown, plus a social preview card.

## Status
| Stage | State | Deliverable | Notes |
|---|---|---|---|
| 0 Brief | done | this file | |
| 3 Look | done | palette below | Matches the theme tokens: ink ground, paper contours, brass markers, one crimson first-blood pennant |
| 5 Build | done | hero.py | Whole scene from code: numpy heightfield, slope-correct contour shader, graticule, distance fade |
| 7 Render | done | out/hero.png | Cycles OptiX, 2560x1440, 96 spp + denoise, about 1.5 min. Preview 1 made the slope read as one mass; preview 3 passed (distinct sites, raking light) |
| 9 Finish | done | theme assets/img/hero-2560.webp (66 KB), hero-1280.webp (31 KB), og.jpg 1200x630 (58 KB) | Left fade and mobile crop done in CSS (_landing.scss), not in the render |

## Look
- Ground ink `#0c0d0b`, relief `#34352b`, contours paper `#e8e2d0`, index contours every 5th, markers brass `#c9a55a`, one crimson `#b23a2c` pennant (first blood).
- No glow, no neon. Raking low sun for hillshade, depth fade into ink instead of volume fog.
- Peaks sit in the right half, so the left half stays calm for the title and countdown.
- View transform Standard, so the theme's hex colours come out as written.

## Rebuild
```
"C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" -b --disable-autoexec -P design/landing/hero.py -- out=design/landing/out/hero.png
```
Options: `res=2560x1440`, `samples=96`, `seed=7`, `preview=1` (960x540, 24 samples).

## Decisions (dated)
- 2026-12-01: still image, not video, for the landing hero: loads fast on venue wifi and works in calm mode.

## Licences
- All geometry and shading made from code in hero.py. No external assets.
