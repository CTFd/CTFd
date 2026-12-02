# The promo's sound: music edit + synthesised effects, mastered to -14 LUFS.
# Runs in Blender (aud decodes the music):
#   blender -b --disable-autoexec -P mix.py -- music=<file> out=<mix.wav> [lufs=-14] [stems=<dir>]
# Timings mirror shots/film.html (same bar grid). All effects are made here from
# noise and sine waves: no samples, no licences.
import aud, numpy as np, sys, os

A = dict(a.split("=", 1) for a in sys.argv[sys.argv.index("--") + 1:] if "=" in a)
SR = 48000
# The film opens on the gramophone: the needle meets the record at D and the song
# starts there, so film time = song time + D (as in shots/film.html).
D = 1.9
END = 64.0 + D
N = int(END * SR)
BAR, BEAT, B1 = 240 / 123, 60 / 123, 1.921
bar = lambda n, beat=0: D + B1 + (n - 1) * BAR + beat * BEAT  # film time of song bar n
rng = np.random.default_rng(7)
S = lambda t: int(round(t * SR))


def biquad(x, kind, f, q=0.707, gain_db=0):
    w = 2 * np.pi * f / SR
    c, s = np.cos(w), np.sin(w)
    al = s / (2 * q)
    if kind == "lp":
        b = [(1 - c) / 2, 1 - c, (1 - c) / 2]; a = [1 + al, -2 * c, 1 - al]
    elif kind == "hp":
        b = [(1 + c) / 2, -(1 + c), (1 + c) / 2]; a = [1 + al, -2 * c, 1 - al]
    elif kind == "bp":
        b = [al, 0, -al]; a = [1 + al, -2 * c, 1 - al]
    elif kind == "shelf":  # high shelf
        Ag = 10 ** (gain_db / 40)
        sq = 2 * np.sqrt(Ag) * al
        b = [Ag * ((Ag + 1) + (Ag - 1) * c + sq), -2 * Ag * ((Ag - 1) + (Ag + 1) * c), Ag * ((Ag + 1) + (Ag - 1) * c - sq)]
        a = [(Ag + 1) - (Ag - 1) * c + sq, 2 * ((Ag - 1) - (Ag + 1) * c), (Ag + 1) - (Ag - 1) * c - sq]
    b = np.array(b) / a[0]; a = np.array(a) / a[0]
    # Apply as a frequency response (no scipy in Blender): exact steady state,
    # which is all the loudness measurement and these filters need.
    n = len(x)
    nf = 1 << int(np.ceil(np.log2(n + SR)))
    z = np.exp(-1j * 2 * np.pi * np.fft.rfftfreq(nf))
    Hf = (b[0] + b[1] * z + b[2] * z * z) / (a[0] + a[1] * z + a[2] * z * z)
    X = np.fft.rfft(x, nf, axis=0)
    Y = X * (Hf[:, None] if x.ndim > 1 else Hf)
    return np.fft.irfft(Y, nf, axis=0)[:n]


def fir_lp(x, f, taps=255):
    # Fast low-pass via FFT convolution (used for long noise beds).
    h = np.sinc(2 * f / SR * (np.arange(taps) - taps // 2)) * np.hamming(taps)
    h /= h.sum()
    return np.convolve(x, h, "same")


def band(x, lo, hi):
    return fir_lp(x, hi) - fir_lp(x, lo)


def env(n, a, d, curve=4.0):
    t = np.arange(n) / SR
    e = np.minimum(1, t / max(a, 1e-4)) * np.exp(-np.maximum(0, t - a) * curve / max(d, 1e-4))
    return e


mix = np.zeros((N, 2))
stems = {}


def add(name, t, sig, gain_db=0.0, pan=0.0):
    sig = np.asarray(sig, dtype=np.float64)
    if sig.ndim == 1:
        l, r = np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4)
        sig = np.stack([sig * l * 1.414, sig * r * 1.414], 1)
    i = S(t)
    j = min(N, i + len(sig))
    if j <= i or i < 0:
        return
    g = 10 ** (gain_db / 20)
    mix[i:j] += sig[: j - i] * g
    st = stems.setdefault(name, np.zeros((N, 2)))
    st[i:j] += sig[: j - i] * g


# ---------------- music ----------------
song = aud.Sound(A["music"]).resample(SR, True).rechannel(2).limit(0, 66).data().astype(np.float64)
song = np.pad(song, ((0, max(0, N + SR * 2 - len(song))), (0, 0)))

m = np.zeros((N, 2))
m[S(D):] = song[: N - S(D)]

# The opening (needle drop to bar 3): the song through the horn, mono and crackly.
h0, h1 = S(D), S(bar(3))
seg = m[h0:h1].mean(1)
seg = band(seg, 380, 3400)
seg = np.tanh(seg * 2.2) / 2.2 * 1.25
seg *= np.minimum(1, np.arange(len(seg)) / S(0.03))
m[h0:h1] = np.stack([seg, seg], 1)
# Needle scratch into bar 3: the last 0.42 s of the horn rubbed back and forth,
# then the full, clean song lands with the keeper.
sc0 = S(bar(3) - 0.42)
L = S(0.42)
tt = np.arange(L) / SR
pos = (sc0 - S(D) - S(0.35)) + (np.sin(tt / 0.42 * 2 * np.pi * 2.5) * 0.09 + tt * 0.6) * SR
scr = np.interp(pos, np.arange(len(song)), song[:, 0])
scr = band(scr, 250, 5000) * np.hanning(L) * 1.6
m[sc0:sc0 + L] = np.stack([scr, scr], 1)

# Tape stop at the end: from 62.0 s the record winds down over 0.95 s.
ts0, tsL = S(62.0 + D), S(0.95)
rate = np.linspace(1, 0, tsL) ** 1.6
p = ts0 - S(D) + np.cumsum(rate)
wind = np.stack([np.interp(p, np.arange(len(song)), song[:, c]) for c in (0, 1)], 1)
wind *= np.linspace(1, 0.2, tsL)[:, None]
for c in (0, 1):
    wind[:, c] = fir_lp(wind[:, c], 2400)
m[ts0:ts0 + tsL] = wind
m[ts0 + tsL:] = 0
add("music", 0, m, -1.0)

# ---------------- effects ----------------
noise = lambda sec: rng.standard_normal(S(sec))

def click():
    t = np.arange(S(0.05)) / SR
    return band(noise(0.05), 1500, 6000) * np.exp(-t * 160) + np.sin(2 * np.pi * 1600 * t) * np.exp(-t * 120) * 0.4


def whoosh(dur, lo=200, hi=3000, up=True):
    n = S(dur)
    x = noise(dur)
    t = np.linspace(0, 1, n)
    out = np.zeros(n)
    steps = 24
    for k in range(steps):
        a, b = k * n // steps, (k + 1) * n // steps
        u = t[a] if up else 1 - t[a]
        f = lo * (hi / lo) ** u
        out[a:b] = band(x[max(0, a - 300):b], f * 0.6, f * 1.6)[-(b - a):]
    return out * np.sin(np.pi * t) ** 1.4


# Opening: the platter's low rumble from the first frame, the arm lifted off its
# rest (a tick), its swing (a soft creak of air), the needle meeting the record.
rum = band(noise(bar(3)), 35, 140) * np.minimum(1, np.arange(S(bar(3))) / S(0.6))
add("fx", 0, rum * 0.12, -10)
add("fx", 0.47, click() * 0.8, -12, 0.3)
sw = whoosh(0.9, 300, 1400)
add("fx", 0.75, sw * 0.35, -16, 0.2)
nd = band(noise(0.25), 60, 900) * env(S(0.25), 0.002, 0.08, 6)
add("fx", D, nd * 1.5, -6)
add("fx", D, click() * 0.6, -14, 0.1)
cr_len = bar(3) - D
imp = np.zeros(S(cr_len))
idx = rng.integers(0, len(imp), int(67 * cr_len))
imp[idx] = rng.uniform(-1, 1, len(idx)) ** 3
crk = band(imp, 1500, 9000) * 4 + band(noise(cr_len), 2000, 8000) * 0.02
add("fx", D, crk, -8)

# Hook (cut in at bar 3 - 0.9): wind swelling, a parachute flutter, the landing hit on bar 3.
HK = bar(3) - 0.9
w = band(noise(1.5), 120, 1400) * np.linspace(0.3, 1, S(1.5)) ** 1.5
w[S(0.98):] *= np.linspace(1, 0, len(w) - S(0.98))
add("fx", HK, np.stack([w, np.roll(w, 900)], 1) * 0.35, -6)
fl = band(noise(0.95), 600, 2600) * (0.5 + 0.5 * np.sin(np.arange(S(0.95)) / SR * 2 * np.pi * 11)) * np.linspace(0.5, 1, S(0.95))
add("fx", HK, fl * 0.25, -8, 0.15)


def kick(f0=130, f1=42, dur=0.45):
    t = np.arange(S(dur)) / SR
    f = f1 + (f0 - f1) * np.exp(-t * 18)
    ph = 2 * np.pi * np.cumsum(f) / SR
    return np.sin(ph) * np.exp(-t * 7) + 0.3 * band(noise(dur), 2000, 7000) * np.exp(-t * 60)


def snap(dur=0.18):
    t = np.arange(S(dur)) / SR
    return band(noise(dur), 900, 5000) * np.exp(-t * 35)


add("fx", bar(3), kick() * 0.9, -2)
add("fx", bar(3), snap() * 0.8, -4, -0.2)
add("fx", bar(3) + 0.01, band(noise(1.2), 40, 160) * env(S(1.2), 0.005, 1.0, 5) * 1.5, -4)


wh = whoosh(1.1, 150, 2600)
add("fx", bar(3) + 0.33, np.stack([wh * 0.8, np.roll(wh, 600)], 1), -3)

# Plate thumps (titles): a dull wooden knock as each plate lands.
def thump():
    t = np.arange(S(0.14)) / SR
    return (np.sin(2 * np.pi * 190 * t) * np.exp(-t * 38) + 0.35 * band(noise(0.14), 1200, 4000) * np.exp(-t * 90))


TITLE_TIMES = [bar(3), bar(4), bar(8), bar(9), bar(10), bar(10, 2), bar(16), bar(17), bar(18, 1),
               bar(23), bar(23, 1), bar(23, 2), bar(24), bar(25), bar(26), bar(27), bar(28), bar(30), bar(30, 2), bar(31)]
for i, t in enumerate(TITLE_TIMES):
    add("fx", t, thump(), -7, [-0.2, 0.2][i % 2])

# UI: clicks, typing, the Captured! ting, first-blood drum.
L0, BT0 = bar(5) - 4.05, bar(8)  # film time of each take's local 0
for t in [L0 + 6.76, BT0 + 7.8, BT0 + 9.95, BT0 + 11.3] + [bar(18) + i * BEAT for i in range(12)]:
    add("fx", t, click(), -8, 0.25)
for i in range(19):  # typing IGT{the_tide_turns} at 17 chars/s
    add("fx", BT0 + 11.45 + i / 17 + rng.uniform(-0.008, 0.008), click() * rng.uniform(0.4, 0.7), -12, 0.3)
add("fx", BT0 + 13.6, click() * 1.2, -6, 0.3)


def ting(f=1318.5, dur=1.6):
    t = np.arange(S(dur)) / SR
    parts = [(1, 1.0, 3), (2.76, 0.5, 5), (5.4, 0.25, 8), (8.93, 0.12, 12)]
    return sum(a * np.sin(2 * np.pi * f * r * t) * np.exp(-t * d) for r, a, d in parts) * np.minimum(1, t / 0.002)


add("fx", bar(15), ting(), -10, 0.1)
add("fx", bar(15), kick(110, 45, 0.5) * 0.7, -6)

# Flight whoosh into the board (landing click to bar 8), and a tick of air on the cutaway.
fw = whoosh(3.0, 120, 3500)
add("fx", L0 + 6.8, np.stack([fw, np.roll(fw, 1200)], 1) * 0.7, -6)

# Second parachute in the chorus: a smaller hit on its landing.
add("fx", bar(26) + 1.59, snap() * 0.6, -10)

# Into the chorus: a riser over bar 23 (no gramophone break any more).
ri = whoosh(BAR, 200, 4500)
add("fx", bar(23), np.stack([ri, np.roll(ri, 800)], 1) * 0.6, -9)
end_cr = band(noise(2.2), 2500, 9000) * 0.02
add("fx", 62.0 + D, end_cr * np.linspace(1, 0, len(end_cr)), -12)

# End: sea and wind under the card, a gull, one flag flap.
sea = band(noise(6.0), 80, 900) * (0.6 + 0.4 * np.sin(np.arange(S(6.0)) / SR * 2 * np.pi * 0.18))
sea *= np.minimum(1, np.arange(len(sea)) / S(1.5)) * np.minimum(1, (len(sea) - np.arange(len(sea))) / S(1.0))
add("fx", 58.0 + D, np.stack([sea, np.roll(sea, 3000)], 1) * 0.25, -10)


def gull(t0):
    t = np.arange(S(0.5)) / SR
    f = 1900 - 700 * t / 0.5 + 120 * np.sin(2 * np.pi * 14 * t)
    g = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.sin(np.pi * t / 0.5) ** 2
    return band(g + 0.05 * noise(0.5), 900, 4000)


add("fx", 62.95 + D, gull(0) * 0.5, -18, 0.6)
flap = band(noise(0.35), 300, 3000) * (np.abs(np.sin(np.arange(S(0.35)) / SR * 2 * np.pi * 9)) ** 3)
add("fx", 63.2 + D, flap, -16, -0.3)

# ---------------- master ----------------
def lufs(x):
    # ITU-R BS.1770: K-weighting, 400 ms blocks, absolute and relative gates.
    k = biquad(x, "shelf", 1681.97, 0.707, 4.0)
    k = biquad(k, "hp", 38.13, 0.5)
    n, h = S(0.4), S(0.1)
    ms = np.array([np.mean(k[i:i + n] ** 2, 0).sum() for i in range(0, len(k) - n, h)])
    l = -0.691 + 10 * np.log10(ms + 1e-12)
    g = ms[l > -70]
    g2 = g[(-0.691 + 10 * np.log10(g + 1e-12)) > (-0.691 + 10 * np.log10(g.mean())) - 10]
    return -0.691 + 10 * np.log10(g2.mean())


target = float(A.get("lufs", -14))
L1 = lufs(mix)
mix *= 10 ** ((target - L1) / 20)
# Peak limiter: gain follows the 4x-oversampled peak, 5 ms look-ahead, 80 ms release.
over = np.abs(np.stack([np.interp(np.arange(len(mix) * 4) / 4, np.arange(len(mix)), mix[:, c]) for c in (0, 1)], 1)).max(1)
over = over.reshape(-1, 4).max(1)
ceil = 10 ** (-1.2 / 20)
need = np.minimum(1, ceil / np.maximum(over, 1e-9))
la = S(0.005)
need = np.minimum.accumulate(np.concatenate([need[la:], np.ones(la)])[::-1])[::-1] if False else need
lookmin = np.minimum.reduce([np.roll(need, -k) for k in range(0, la, 24)])
# Control signal at 1/16 rate: instant attack (look-ahead covers it), 80 ms release.
DS = 16
ctl = lookmin[: len(lookmin) // DS * DS].reshape(-1, DS).min(1)
rel = np.exp(-DS / (0.08 * SR))
gc = np.empty(len(ctl)); g = 1.0
for i, v in enumerate(ctl.tolist()):
    g = v if v < g else 1 - (1 - g) * rel
    gc[i] = g
gain = np.interp(np.arange(len(mix)), np.arange(len(gc)) * DS, gc)
mix *= gain[:, None]
L2 = lufs(mix)
peak = 20 * np.log10(np.abs(mix).max())
print(f"loudness {L1:.1f} -> {L2:.1f} LUFS, sample peak {peak:.1f} dBFS, limiter min gain {20*np.log10(gain.min()):.1f} dB")

def write_wav(path, x):
    import wave
    pcm = (np.clip(x, -1, 1) * 32767).astype("<i2")
    with wave.open(path + ".tmp", "wb") as f:
        f.setnchannels(2); f.setsampwidth(2); f.setframerate(SR)
        f.writeframes(pcm.tobytes())
    os.replace(path + ".tmp", path)


out = A["out"]
write_wav(out, mix)
print("wrote", out)
if A.get("stems"):
    os.makedirs(A["stems"], exist_ok=True)
    for k, v in stems.items():
        write_wav(os.path.join(A["stems"], k + ".wav"), v * 10 ** ((target - L1) / 20))
