# Motion marks (EffectCraft)

`marks.jsx` builds two comps from code. Both are 200x200 with alpha and play once:

| Comp | Length | Used in |
|---|---|---|
| `surveyed` | 1.4 s | challenge drawer: the sun "captured" badge beside the "Captured!" stamp, when you solve it |
| `firstblood` | 1.6 s | the first-blood toast: red flag over a sun burst (large on the projector) |

Rebuild and render (run from this folder):

```
effectcraft-cli script marks.jsx
effectcraft-cli render --project marks.ecproj --comp surveyed --out surveyed.webm --format webm --webm-codec vp9 --channels rgba --bitrate 150
effectcraft-cli render --project marks.ecproj --comp firstblood --out firstblood.webm --format webm --webm-codec vp9 --channels rgba --bitrate 150
effectcraft-cli render-frame --project marks.ecproj --comp surveyed --time 1.36 --out surveyed-end.png --transparent
effectcraft-cli render-frame --project marks.ecproj --comp firstblood --time 1.56 --out firstblood-end.png --transparent
```

Then copy the four files to `CTFd/themes/igt/assets/img/`.

The end-frame PNGs are what calm mode, reduced motion and browsers without VP9 alpha (Safari) show.
Keys sit on whole frames at 30 fps: two keys on one frame make a fade start early.
