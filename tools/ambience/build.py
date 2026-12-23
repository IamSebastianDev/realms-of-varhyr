"""Makes the background sound of the battlefields out of noise: the hearth, the wind over the ice, the waves, the trees.

    /Applications/Blender.app/Contents/Resources/4.1/python/bin/python3.11 tools/ambience/build.py [names...]

Any Python with numpy will do; Blender brings one along. Needs macOS's afconvert to pack the result into
assets/ambience/<battlefield>.m4a. To use a recording instead, put it there under the same name.

Everything is computed on a circle of LOOP seconds, so the end runs into the beginning without a seam. The file holds a
little more than one round: the game loops LOOP seconds from its middle, whatever the encoder adds at the front.
LOOP and LEAD must match `ambienceLoop` in apps/web/src/features/audio/catalog.ts.
"""

import os
import subprocess
import sys
import tempfile
import wave

import numpy as np

RATE, LOOP, LEAD = 44100, 40, 1.0
N = RATE * LOOP
T = np.arange(N) / RATE
F = np.fft.rfftfreq(N, 1 / RATE)
OUT = os.path.join(os.path.dirname(__file__), "../../assets/ambience")
rng = np.random.default_rng(5)


def unit(x):
    return x / (np.sqrt(np.mean(np.abs(x) ** 2)) + 1e-12)


def noise(low, high, slope=0.0, soft=0.35):
    """Noise between two frequencies, falling by `slope` (0 white, 1 brown-ish), with soft edges (in octaves)."""
    f = np.maximum(F, 1e-3)
    gain = f**-slope / (1 + (low / f) ** (2 / soft)) / (1 + (f / high) ** (2 / soft))
    gain[0] = 0
    return unit(np.fft.irfft(gain * (rng.normal(size=F.size) + 1j * rng.normal(size=F.size)), N))


def drift(rate, power=1.0):
    """A slow random curve from 0 to 1 that changes about `rate` times a second."""
    x = noise(0.02, rate, 0.3, 0.6)
    lo, hi = np.percentile(x, [2, 98])
    return np.clip((x - lo) / (hi - lo), 0, 1) ** power


def add(track, at, sound):
    """Lays a sound on the circle."""
    i = (int(at * RATE) + np.arange(sound.size)) % N
    np.add.at(track, i, sound)


def room(x, seconds, low=150, high=4000):
    """The echo of a space, without the dry sound."""
    n = int(seconds * 2 * RATE)
    tail = np.zeros(N)
    tail[:n] = rng.normal(size=n) * np.exp(-np.arange(n) / RATE * 6.9 / seconds)
    f = np.maximum(F, 1)
    H = np.fft.rfft(tail) / (1 + (low / f) ** 2) / (1 + (f / high) ** 2)
    wet = np.fft.irfft(np.fft.rfft(x) * H, N)
    return wet * (np.sqrt(np.mean(x**2)) + 1e-12) / (np.sqrt(np.mean(wet**2)) + 1e-12)


def crackle(per_second, brightness=1.0):
    """Burning wood: many tiny snaps that come in flurries, and now and then a log that pops."""
    track = np.zeros(N)
    busy = drift(0.5, 2.2)
    for at in rng.uniform(0, LOOP, int(per_second * LOOP * 2.4)):
        if rng.random() > busy[int(at * RATE) % N] + 0.06:
            continue
        length = rng.uniform(0.002, 0.009)
        n = int(length * 6 * RATE)
        t = np.arange(n) / RATE
        tone = np.exp(rng.uniform(np.log(900), np.log(6500 * brightness)))
        snap = rng.normal(size=n) * 0.6 + np.sin(2 * np.pi * tone * t + rng.uniform(0, 6)) * 0.8
        add(track, at, snap * np.exp(-t / length) * rng.lognormal(-1.9, 0.85))
    for at in rng.uniform(0, LOOP, max(2, int(per_second * LOOP / 45))):
        n = int(0.16 * RATE)
        t = np.arange(n) / RATE
        body = np.sin(2 * np.pi * rng.uniform(260, 520) * t * np.exp(-t * 6)) * np.exp(-t / 0.018)
        add(track, at, (body + rng.normal(size=n) * np.exp(-t / 0.006)) * rng.uniform(0.5, 0.95))
        for _ in range(rng.integers(4, 12)):
            m = int(0.012 * RATE)
            add(track, at + rng.exponential(0.09), rng.normal(size=m) * np.exp(-np.arange(m) / RATE / 0.002) * rng.uniform(0.08, 0.3))
    return track


def side(x, pan):
    """Places a sound between left (-1) and right (1)."""
    a = (pan + 1) * np.pi / 4
    return np.stack([x * np.cos(a), x * np.sin(a)]) * 1.2


def wide(make):
    """Two independent sides with a common middle, as from something large."""
    mid, left, right = make(), make(), make()
    return np.stack([mid * 0.6 + left * 0.8, mid * 0.6 + right * 0.8])


def wind(gust, bands):
    """Wind has more treble the harder it blows."""
    return sum(
        wide(lambda lo=lo, hi=hi: noise(lo, hi, 0.4)) * gust ** (0.7 + 0.75 * k) * level
        for k, (lo, hi, level) in enumerate(bands)
    )


def embers(level):
    """The small fire at the eastern edge that every battlefield has."""
    return side(crackle(7, 0.8), 0.55) * level


def hall():
    fire = crackle(17)
    flames = noise(70, 260, 0.8) * (0.35 + 0.65 * drift(2.5)) * 0.05 + noise(500, 2200, 0.6) * drift(3.5, 1.6) * 0.012
    dry = side(fire * 0.5 + flames, 0.45)
    echo = np.stack([room(fire, 0.7), room(fire, 0.7)]) * 0.12
    draught = wide(lambda: noise(90, 420, 0.7)) * (0.3 + 0.7 * drift(0.12)) * 0.022
    return dry + echo + draught, -31


def lake():
    gust = 0.18 + 0.82 * drift(0.16, 1.3)
    air = wind(gust, [(70, 190, 0.5), (190, 420, 0.42), (420, 900, 0.24), (900, 2100, 0.1), (2600, 7000, 0.035)])
    # The wind sings on an edge: a thin tone that slides with the gusts. A whole number of turns closes the circle.
    whistle = 0
    for base, reach, level in ((390, 150, 0.075), (610, 210, 0.04)):
        turns = np.cumsum(base + reach * drift(0.2)) / RATE
        turns *= round(turns[-1]) / turns[-1]
        breath = np.fft.irfft(np.fft.rfft(rng.normal(size=N)) * (F < 9), N)
        breath2 = np.fft.irfft(np.fft.rfft(rng.normal(size=N)) * (F < 9), N)
        tone = unit(breath * np.cos(2 * np.pi * turns) + breath2 * np.sin(2 * np.pi * turns))
        whistle = whistle + side(tone * gust**2.6 * level, rng.uniform(-0.5, 0.5))
    # Now and then the ice speaks, far away: high notes travel faster through it than low ones.
    ice = np.zeros(N)
    for at in (6.5, 19.0, 21.2, 33.5):
        t = np.arange(int(1.6 * RATE)) / RATE
        pitch = 95 + 1500 * np.exp(-t * 11)
        add(ice, at, np.sin(2 * np.pi * np.cumsum(pitch) / RATE) * np.exp(-t * 4.2) * np.minimum(1, t / 0.004) * rng.uniform(0.5, 1))
    far = np.stack([room(ice, 2.6, 60, 1500), room(ice, 2.6, 60, 1500)]) * 0.55
    return air + whistle + side(ice, -0.3) * 0.05 + far + embers(0.1), -29


def shore():
    sea = wide(lambda: noise(45, 330, 0.9)) * (0.5 + 0.5 * drift(0.15)) * 0.16
    low, mid = wide(lambda: noise(90, 520, 0.7)), wide(lambda: noise(300, 2400, 0.55))
    wash, foam = wide(lambda: noise(1500, 6500, 0.35)), wide(lambda: noise(3500, 11000, 0.1))
    bubbles = 0.5 + 0.5 * drift(22, 2)
    out = sea
    at = 1.5
    while at < LOOP - 3:
        big = rng.uniform(0.55, 1.0)
        for ear, late in enumerate((0.0, rng.uniform(-0.45, 0.45))):
            t = (T - at - late + LOOP / 2) % LOOP - LOOP / 2  # seconds since the wave breaks

            def swell(rise, fall, start=0.0):
                s = t - start
                return np.where(s < 0, np.exp(np.minimum(0, s) / rise), np.exp(-np.maximum(0, s) / fall))

            out[ear] += big * (
                low[ear] * swell(1.3, 1.1) * 0.24
                + mid[ear] * swell(0.32, 0.95, 0.15) * 0.2
                + wash[ear] * swell(0.5, 1.7, 0.75) * 0.085
                + foam[ear] * swell(0.8, 2.3, 1.6) * bubbles * 0.035
            )
        at += rng.uniform(5.2, 8.6)
    return out + embers(0.09), -28


def road():
    gust = 0.2 + 0.8 * drift(0.14, 1.2)
    air = wind(gust, [(80, 220, 0.34), (220, 520, 0.24), (520, 1200, 0.1)])
    # Leaves: thousands of small brushes, so the hiss flutters.
    leaves = np.stack([noise(2200, 8200, 0.45) * (0.35 + 0.65 * drift(13, 1.5)) for _ in range(2)]) * gust**1.9 * 0.13
    needles = np.stack([noise(900, 3200, 0.5) * (0.4 + 0.6 * drift(7)) for _ in range(2)]) * gust**1.5 * 0.1
    return air + leaves + needles + embers(0.16), -30


def save(name, sound, level):
    sound = sound * 10 ** (level / 20) / np.sqrt(np.mean(sound**2))
    sound = np.tanh(sound / 0.34) * 0.34  # a loud snap must not startle
    lead = int(LEAD * RATE)
    whole = np.concatenate([sound[:, -lead:], sound, sound[:, :lead]], axis=1)
    os.makedirs(OUT, exist_ok=True)
    with tempfile.TemporaryDirectory() as work:
        raw = os.path.join(work, "a.wav")
        with wave.open(raw, "wb") as w:
            w.setnchannels(2), w.setsampwidth(2), w.setframerate(RATE)
            w.writeframes((whole.T * 32767).astype("<i2").tobytes())
        packed = os.path.join(OUT, f"{name}.m4a")
        subprocess.run(["afconvert", "-f", "m4af", "-d", "aac", "-b", "80000", "-q", "127", raw, packed], check=True)
    second = np.sqrt(np.mean(sound.reshape(2, LOOP, RATE) ** 2, axis=(0, 2)))
    print(f"{name}: {os.path.getsize(packed) // 1024} kB, peak {np.abs(sound).max():.2f}, "
          f"loudness by second {20 * np.log10(second.min()):.0f} to {20 * np.log10(second.max()):.0f} dB")
    return sound


SCENES = {"hall": hall, "lake": lake, "shore": shore, "road": road}
if __name__ == "__main__":
    for scene in sys.argv[1:] or SCENES:
        rng = np.random.default_rng(5)
        save(scene, *SCENES[scene]())
