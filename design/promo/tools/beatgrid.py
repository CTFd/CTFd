# Run in Blender: beat grid and section map of a track, for cutting picture to music.
#   blender -b --disable-autoexec -P beatgrid.py -- <audio/video file> <out.json> [seconds=150]
# Finds the tempo (onset autocorrelation), the beat phase, the downbeat (strongest
# of the four bar positions in low-band onsets) and per-bar loudness, brightness
# and low-end energy, so sections (intro, verse, chorus, breaks) can be read off.
import aud, numpy as np, json, sys

a = sys.argv[sys.argv.index("--") + 1:]
SRC, OUT = a[0], a[1]
SECS = float(a[2]) if len(a) > 2 else 150.0
SR, HOP, WIN = 22050, 256, 2048
x = aud.Sound(SRC).rechannel(1).resample(SR, True).limit(0, SECS).data()[:, 0].astype(np.float32)
n = (len(x) - WIN) // HOP
fr = np.lib.stride_tricks.sliding_window_view(x, WIN)[::HOP][:n] * np.hanning(WIN)
spec = np.abs(np.fft.rfft(fr, axis=1))
freqs = np.fft.rfftfreq(WIN, 1 / SR)
ls = np.log1p(spec * 10)
flux = np.maximum(ls[1:] - ls[:-1], 0)
on = flux.sum(1)
low = flux[:, freqs[:-0 or None][: flux.shape[1]] < 150].sum(1) if False else flux[:, freqs < 150].sum(1)
fps = SR / HOP
t_on = (np.arange(len(on)) + 1) * HOP / SR

def detrend(v):
    v = v - np.convolve(v, np.ones(32) / 32, "same")
    return np.maximum(v, 0)

on, low = detrend(on), detrend(low)
# tempo: fine search 100..150 BPM by comb energy
best = None
for bpm in np.arange(100, 150.01, 0.05):
    period = 60 / bpm * fps
    idx = np.arange(0, len(on) - 1, period)
    # best phase for this tempo
    for ph in np.linspace(0, period, 24, endpoint=False):
        k = (idx + ph).astype(int)
        k = k[k < len(on)]
        s = on[k].mean()
        if best is None or s > best[0]:
            best = (s, bpm, ph)
_, BPM, PH = best
period = 60 / BPM * fps
# refine phase finely
phs = np.linspace(PH - period / 6, PH + period / 6, 80)
sc = [on[(np.arange(0, len(on) - period, period) + p).astype(int).clip(0, len(on) - 1)].mean() for p in phs]
PH = phs[int(np.argmax(sc))]
beats = [(PH + i * period) / fps + HOP / SR for i in range(int((len(on) - PH) / period))]
# downbeat: which of 4 positions has the most low-band onset energy
bidx = [min(len(low) - 1, int(b * fps)) for b in beats]
pos = [np.mean([low[max(0, j - 2): j + 3].max() for j in bidx[p::4]]) for p in range(4)]
D = int(np.argmax(pos))
bars = []
rms = np.sqrt((fr ** 2).mean(1)) + 1e-9
cent = (spec * freqs).sum(1) / (spec.sum(1) + 1e-9)
lowE = spec[:, freqs < 200].sum(1) / (spec.sum(1) + 1e-9)
for i in range(D, len(beats) - 4, 4):
    s, e = beats[i], beats[i + 4]
    k0, k1 = int(s * fps), int(e * fps)
    bars.append({
        "bar": len(bars) + 1, "t": round(s, 3), "len": round(e - s, 3),
        "db": round(float(20 * np.log10(rms[k0:k1].mean())), 1),
        "bright": int(np.median(cent[k0:k1])),
        "low": round(float(lowE[k0:k1].mean()), 3),
        "onsets": round(float(on[k0:k1].mean()), 2),
    })
json.dump({"bpm": round(float(BPM), 2), "beat": round(60 / BPM, 4), "first_downbeat": bars[0]["t"],
           "beats": [round(b, 3) for b in beats], "bars": bars}, open(OUT, "w"), indent=1)
print("bpm", round(BPM, 2), "first downbeat", bars[0]["t"], "bars", len(bars))
for b in bars:
    print("%3d %7.2f  %6.1f dB  %5d Hz  low %.3f  on %.2f %s" % (b["bar"], b["t"], b["db"], b["bright"], b["low"], b["onsets"], "#" * max(0, int((b["db"] + 30) / 1.2))))
