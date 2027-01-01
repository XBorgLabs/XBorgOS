"""The season pack's sound, made from scratch: no samples, no recordings.

Every cue is built here from noise, decaying resonances and sine sweeps, put in
a small synthetic room, mastered, and laid end to end in one file. Needs numpy,
scipy and ffmpeg.

    python3 scripts/pack-sound.py            writes src/os/pack/pack.mp3 and cues.ts
    python3 scripts/pack-sound.py <folder>   also writes each cue there as a .wav
"""
import subprocess
import sys
from pathlib import Path

import numpy as np
import scipy.signal as ss

SR = 48000
OUT = Path(__file__).resolve().parent.parent / 'src/os/pack'
rng = np.random.default_rng(22)


# ---------- Tools ----------
def secs(d):
    return np.arange(int(d * SR)) / SR


def decay(d, tau, attack=0.001):
    t = secs(d)
    return np.minimum(1, t / attack) * np.exp(-t / tau)


def band(x, lo=None, hi=None, order=2):
    if lo:
        x = ss.sosfilt(ss.butter(order, lo, 'high', fs=SR, output='sos'), x, axis=0)
    if hi:
        x = ss.sosfilt(ss.butter(order, hi, 'low', fs=SR, output='sos'), x, axis=0)
    return x


def place(x, pan=0.0):
    """Mono to stereo, equal power. `pan` is a number or a curve."""
    a = (np.clip(pan, -1, 1) + 1) * np.pi / 4
    return np.stack([x * np.cos(a), x * np.sin(a)], axis=1) * 1.2


class Mix:
    def __init__(self, d):
        self.x = np.zeros((int(d * SR), 2))

    def add(self, x, at=0.0, gain=1.0, pan=0.0):
        if x.ndim == 1:
            x = place(x, pan)
        i = int(at * SR)
        n = min(len(x), len(self.x) - i)
        if n > 0:
            self.x[i : i + n] += x[:n] * gain
        return self


def air(d, centre, width, env, wide=0.7):
    """Moving air: noise through a band that glides. `centre` in Hz and `env`
    are curves over 0..1 of the length, `width` is in octaves."""
    n = int(d * SR)
    size, hop = 1024, 256
    both = rng.standard_normal(n + size)
    out = []
    for _ in range(2):
        w = both * (1 - wide) + rng.standard_normal(n + size) * wide
        f, tt, z = ss.stft(w, SR, nperseg=size, noverlap=size - hop)
        u = np.clip(tt / d, 0, 1)
        away = (np.log2(np.maximum(f, 20))[:, None] - np.log2(centre(u))[None]) / width
        _, x = ss.istft(z * np.exp(-0.5 * away**2), SR, nperseg=size, noverlap=size - hop)
        out.append(x[:n])
    x = np.stack(out, axis=1)
    return x / (np.abs(x).max() + 1e-9) * env(np.linspace(0, 1, n))[:, None]


def rings(d, freqs, taus, amps):
    """A struck object: partials that each die at their own rate."""
    t = secs(d)
    x = np.zeros(len(t))
    for f, tau, a in zip(freqs, taus, amps):
        if f < SR * 0.45:
            x += a * np.sin(2 * np.pi * f * t + rng.uniform(0, 6.28)) * np.exp(-t / tau)
    # Let go before the end, or the cut is a click.
    return x * np.minimum(1, t / 0.0004) * np.minimum(1, (d - t) / (d * 0.3)) ** 2


def drop(d, top, bottom, fall, tau, drive=1.6):
    """Weight: a sine that falls to its note, driven enough to be heard on a
    laptop, which plays nothing under about 150 Hz."""
    t = secs(d)
    f = bottom + (top - bottom) * np.exp(-t / fall)
    x = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.minimum(1, t / 0.0015)
    x = np.tanh(drive * x * np.exp(-t / (tau * 1.5))) * np.exp(-t / tau)
    return x


def click(d=0.006, tau=0.0011, lo=1800):
    return band(rng.standard_normal(int(d * SR)) * decay(d, tau, 0.0001), lo)


def crackle(d, rate, lo, hi, tau=0.0022, env=None, hard=1.6):
    """Foil: thousands of tiny snaps, a few loud and most of them faint, which
    is what crumpling metal film really is. `rate` is snaps a second."""
    n = int(d * SR)
    x = np.zeros(n + 2000)
    for _ in range(int(rate * d)):
        i = rng.integers(0, n)
        e = env(i / n) if env else 1
        if e <= 0.001 or rng.random() > e:
            continue
        m = int(SR * tau * 7)
        t = np.arange(m) / SR
        k = tau * rng.uniform(0.4, 1.7)
        g = np.zeros(m)
        for _ in range(3):
            f = np.exp(rng.uniform(np.log(lo), np.log(hi)))
            g += np.sin(2 * np.pi * f * t + rng.uniform(0, 6.28)) * np.exp(-t / k)
        m = min(m, n + 2000 - i)
        x[i : i + m] += g[:m] * (rng.pareto(hard) + 0.15) * e
    return np.tanh(x[:n] / (np.percentile(np.abs(x), 99.7) + 1e-9) * 1.1)


def crack(size=1.0):
    """One hairline crack in ceramic: an edge, a short bright ring, and the two
    or three smaller ones that follow it."""
    d = 0.32
    m = Mix(d)
    n = 9
    f = np.exp(rng.uniform(np.log(1500), np.log(9500), n)) / size
    m.add(rings(d, f, rng.uniform(0.006, 0.045, n) * size, rng.uniform(0.2, 1, n) * (2200 / f) ** 0.35), 0, 0.5)
    m.add(click(0.005, 0.0007, 2500), 0, 1.1)
    m.add(rings(0.12, [310 / size, 520 / size], [0.018, 0.012], [1, 0.7]), 0, 0.55)
    for _ in range(3):
        at = rng.uniform(0.008, 0.07)
        m.add(rings(0.08, np.exp(rng.uniform(np.log(3000), np.log(11000), 4)), rng.uniform(0.003, 0.014, 4), [0.5] * 4), at, rng.uniform(0.1, 0.35), rng.uniform(-0.5, 0.5))
    return m.x


def glass(d, notes, tau, bright=1.0):
    """A clean struck glass chord, slightly different on each side."""
    sides = []
    for side in (-1, 1):
        x = np.zeros(int(d * SR))
        for i, n in enumerate(notes):
            f = n * 2 ** (side * (1.5 + i % 3) / 1200)
            k = (220 / n) ** 0.25
            x += rings(d, [f, f * 2.0, f * 3.01, f * 5.43], [tau * k, tau * k * 0.5, tau * k * 0.24, tau * k * 0.07], [1, 0.32 * bright, 0.13 * bright, 0.1 * bright]) * (200 / n) ** 0.3
        sides.append(x)
    return np.stack(sides, axis=1) / len(notes)


def room(x, seconds, tau, wet, dark=0.55, pre=0.012, lo=220):
    """A clean room: noise that dies away, its top end first."""
    n = int(seconds * SR)
    f, tt, _ = ss.stft(np.zeros(n), SR, nperseg=1024)
    fall = np.exp(-tt[None] / (tau * (1 - dark * np.clip(np.log2(np.maximum(f, 200) / 200) / 7, 0, 1))[:, None]))
    out = np.zeros((len(x) + n, 2))
    out[: len(x)] = x
    send = band(x, lo)
    for c in range(2):
        _, _, z = ss.stft(rng.standard_normal(n), SR, nperseg=1024)
        _, ir = ss.istft(z * fall[:, : z.shape[1]], SR, nperseg=1024)
        ir = np.concatenate([np.zeros(int(pre * SR)), ir[:n]])
        ir /= np.sqrt((ir**2).sum())
        out[:, c] += ss.fftconvolve(send[:, c] * 0.8 + send[:, 1 - c] * 0.2, ir)[: len(out)] * wet
    return out


def master(x, peak, glue=1.15, edge=0.0):
    """Trim the rumble, hold the peaks, set the level in dB below full. `edge`
    lifts everything above the weight, which is all a laptop can play."""
    x = band(x, 28)
    x = x + band(x, 700, order=1) * edge
    x = x / (np.abs(x).max() + 1e-9)
    need = np.abs(x).max(axis=1) * glue * 1.1
    w = int(0.004 * SR)
    hold = ss.fftconvolve(np.max(np.lib.stride_tricks.sliding_window_view(np.pad(need, w), 2 * w + 1), axis=1), np.hanning(w) / np.hanning(w).sum(), 'same')
    x = x * glue * 1.1 / np.maximum(1, hold)[:, None]
    end = int(min(0.25, len(x) / SR * 0.2) * SR)
    x[-end:] *= (np.cos(np.linspace(0, np.pi, end)) * 0.5 + 0.5)[:, None]
    x = x / np.abs(x).max()
    # Drop the silence after the last of it.
    heard = np.nonzero(np.abs(x).max(axis=1) > 10 ** (-66 / 20))[0][-1]
    return x[: min(len(x), heard + int(0.02 * SR))] * 10 ** (peak / 20)


def bell(c, w):
    return lambda u: np.exp(-0.5 * ((u - c) / w) ** 2)


def glide(a, b, p=1.0):
    return lambda u: a * (b / a) ** (u**p)


def seamless(x, d):
    """Cross the end of a take back over its start so it can repeat."""
    n, k = int(d * SR), len(x) - int(d * SR)
    u = np.linspace(0, np.pi / 2, k)[:, None]
    y = x[:n].copy()
    y[:k] = x[:k] * np.sin(u) + x[n : n + k] * np.cos(u)
    return y


A, E, B = 55.0, 82.41, 123.47


# ---------- The cues ----------
def arrive_foil():
    m = Mix(0.7)
    m.add(drop(0.6, 120, A, 0.03, 0.11), 0.03, 0.55)
    m.add(air(0.45, glide(900, 3200), 1.0, bell(0.35, 0.17)), 0, 0.16)
    m.add(crackle(0.28, 900, 2500, 11000, env=lambda u: (1 - u) ** 2), 0.03, 0.2, -0.15)
    return master(room(m.x, 0.9, 0.22, 0.3), -12, 1.2, 1.0)


def arrive_case():
    m = Mix(0.8)
    m.add(drop(0.7, 130, A, 0.03, 0.14), 0.03, 0.8)
    m.add(rings(0.3, [212, 388, 640, 1130], [0.05, 0.035, 0.022, 0.012], [1, 0.7, 0.5, 0.3]), 0.03, 0.3)
    m.add(click(), 0.03, 0.25)
    m.add(air(0.4, glide(500, 1400), 0.9, bell(0.3, 0.15)), 0, 0.12)
    return master(room(m.x, 1.0, 0.25, 0.3), -10, 1.2, 1.0)


def rip():
    """The tear itself, looped. Speed and place come from the hand."""
    d, over = 2.0, 0.2
    n = int((d + over) * SR)
    teeth = np.zeros(n)
    at = 0.0
    while at < n - 400:
        k = int(rng.uniform(60, 220))
        t = np.arange(k) / SR
        f = np.exp(rng.uniform(np.log(1800), np.log(7500)))
        teeth[int(at) : int(at) + k] += np.sin(2 * np.pi * f * t) * np.exp(-t / 0.0007) * rng.uniform(0.3, 1)
        at += SR / 260 * rng.uniform(0.55, 1.5)
    rough = np.interp(np.arange(n), np.arange(0, n, 480), rng.uniform(0.35, 1, len(np.arange(0, n, 480))))
    left = crackle(d + over, 5200, 2200, 13000)
    right = crackle(d + over, 5200, 2200, 13000)
    hiss = air(d + over, lambda u: 5200 + 0 * u, 0.9, lambda u: 1 + 0 * u, 0.6)
    body = air(d + over, lambda u: 620 + 0 * u, 0.55, lambda u: 1 + 0 * u, 0.3)
    x = np.stack([left, right], axis=1) * 0.5 + (teeth * 0.5)[:, None] + hiss * rough[:, None] * 0.5 + body * rough[:, None] * 0.34
    return master_loop(seamless(x, d), -9)


def master_loop(x, peak):
    x = np.tanh(x / np.percentile(np.abs(x), 99.5) * 0.9)
    return x / np.abs(x).max() * 10 ** (peak / 20)


def light():
    """What is inside, getting out: a still, bright chord."""
    d, over = 4.0, 0.4
    t = secs(d)
    x = np.zeros((len(t), 2))
    for i, n in enumerate([A * 4, E * 4, B * 4, A * 8, E * 8, B * 8]):
        for c in (0, 1):
            f = round((n + (c - 0.5) * 0.5) * d) / d
            slow = 0.72 + 0.28 * np.sin(2 * np.pi * (1 + i % 3) / d * t + i * 1.3 + c)
            x[:, c] += np.sin(2 * np.pi * f * t + i) * slow * (260 / n) ** 0.5
            x[:, c] += 0.16 * np.sin(2 * np.pi * f * 2 * t + i * 2) * slow
    x /= np.abs(x).max()
    shine = seamless(air(d + over, lambda u: 9000 + 0 * u, 0.5, lambda u: 1 + 0 * u, 1.0), d)
    return master_loop(x + shine * 0.12, -12)


def power():
    """The case under pressure. Starts as weight; the filter lets its edge out."""
    d, over = 4.0, 0.4
    t = secs(d)
    x = np.zeros((len(t), 2))
    for c in (0, 1):
        for base, g in ((A, 1), (A * 2, 0.6), (E * 2, 0.45)):
            for spread in (-0.5, 0.25):
                f = round((base + spread * (1 if c else -1)) * d) / d
                for h in range(1, 30):
                    if f * h < 7000:
                        x[:, c] += g * np.sin(2 * np.pi * f * h * t + h * 1.7 + c * h) / h**0.95
    x /= np.abs(x).max()
    beat = 0.78 + 0.22 * np.sin(2 * np.pi * 6 * t)
    grit = seamless(air(d + over, lambda u: 2600 + 0 * u, 1.2, lambda u: 1 + 0 * u, 0.8), d)
    return master_loop(x * beat[:, None] + grit * 0.16, -9)


def burst_foil():
    m = Mix(1.9)
    m.add(crackle(0.09, 9000, 2500, 14000, env=lambda u: 1 - u * 0.6), 0, 0.5)
    m.add(click(0.008, 0.0016, 1500), 0, 0.55)
    m.add(drop(1.0, 190, A, 0.035, 0.24, 2.4), 0.004, 1.0)
    m.add(rings(0.2, [172, 268, 410], [0.06, 0.04, 0.025], [1, 0.7, 0.45]), 0.004, 0.42)
    m.add(air(0.7, glide(7000, 900, 0.6), 1.3, lambda u: np.minimum(1, u / 0.006) * np.exp(-u * 7)), 0, 0.8)
    m.add(glass(1.8, [A * 4, E * 4, B * 4, E * 8], 0.5, 0.7), 0.01, 0.34)
    # The empty wrapper falls away.
    m.add(air(0.95, glide(2600, 420, 0.8), 0.8, bell(0.42, 0.18)), 0.1, 0.36)
    flutter = crackle(0.85, 2600, 2000, 9000, env=lambda u: np.sin(np.pi * u) ** 2 * (0.5 + 0.5 * np.sin(u * 62)))
    m.add(place(flutter, np.linspace(-0.1, 0.45, len(flutter))), 0.12, 0.2)
    # Rounded off, so the weight comes up to meet the snap.
    return master(room(np.tanh(m.x * 1.7), 1.6, 0.36, 0.34), -1.0, 2.0, 1.1)


def burst_case():
    m = Mix(2.4)
    for i in range(6):
        m.add(crack(rng.uniform(0.9, 1.6)), i * 0.0035, 1.0, rng.uniform(-0.7, 0.7))
    m.add(click(0.01, 0.002, 900), 0, 1.2)
    m.add(drop(1.6, 230, 41.2, 0.045, 0.42, 3.0), 0.003, 1.25)
    m.add(drop(0.5, 420, 110, 0.03, 0.09, 2.5), 0.003, 0.6)
    m.add(band(rng.standard_normal(int(0.4 * SR)) * decay(0.4, 0.05), 140, 1400), 0.002, 0.85)
    m.add(air(0.95, glide(8500, 420, 0.5), 1.5, lambda u: np.minimum(1, u / 0.004) * np.exp(-u * 5.5)), 0, 0.95)
    # Every plate that flies past: near ones early and heavy, far ones late and small.
    for _ in range(64):
        at = 0.03 + rng.exponential(0.26)
        if at > 1.5:
            continue
        size = rng.uniform(0.5, 1.5) * np.exp(-at * 0.6)
        k = 5
        f = np.exp(rng.uniform(np.log(1900), np.log(8800), k)) / max(0.45, size)
        ring = rings(0.3, f, rng.uniform(0.012, 0.07, k), rng.uniform(0.3, 1, k))
        side = rng.choice([-1, 1]) * rng.uniform(0.25, 1)
        m.add(ring, at, 0.26 * np.exp(-at * 1.3) * rng.uniform(0.4, 1), side)
    left, right = air(0.9, glide(1500, 500), 0.8, bell(0.3, 0.16)), air(0.9, glide(1500, 500), 0.8, bell(0.34, 0.17))
    m.add(place(left[:, 0], np.linspace(-0.1, -1, len(left))), 0.03, 0.34)
    m.add(place(right[:, 1], np.linspace(0.1, 1, len(right))), 0.03, 0.34)
    m.add(glass(2.2, [A * 2, E * 2, A * 4], 0.55, 0.4), 0.02, 0.26)
    return master(room(m.x, 2.2, 0.5, 0.36), -1.0, 1.9, 1.3)


def spread():
    """Three cards slide off one another."""
    m = Mix(0.75)
    for i, pan in enumerate((0.0, -0.7, 0.7)):
        at = 0.02 + i * 0.045
        m.add(air(0.34, glide(2400, 6200), 0.8, bell(0.28, 0.13), 0.3), at, 0.0)
        s = air(0.34, glide(2200, 6400), 0.8, bell(0.26, 0.12), 0.0)[:, 0]
        m.add(place(s, np.linspace(0, pan, len(s))), at, 0.34)
        m.add(rings(0.06, [840 + i * 90, 1720, 3100], [0.008, 0.005, 0.003], [1, 0.6, 0.4]), at + 0.1, 0.32, pan * 0.5)
        m.add(click(0.004, 0.0006, 3000), at + 0.1, 0.3, pan * 0.5)
    m.add(drop(0.4, 110, A, 0.02, 0.07), 0.05, 0.4)
    return master(room(m.x, 0.8, 0.2, 0.28), -7, 1.3, 0.7)


def turn(notes, pan, peak):
    """A card turns: air, a crisp edge as it passes, and its colour as a note.
    The edge lands 0.3 seconds in."""
    m = Mix(1.1)
    m.add(air(0.55, lambda u: 900 * (5200 / 900) ** np.sin(np.pi * np.clip(u, 0, 1)), 0.75, bell(0.52, 0.15)), 0.02, 0.3)
    m.add(click(0.005, 0.0007, 2600), 0.3, 0.6)
    m.add(rings(0.09, [620, 1260, 2380, 4100], [0.014, 0.009, 0.005, 0.003], [1, 0.7, 0.5, 0.3]), 0.3, 0.4)
    m.add(drop(0.35, 150, A * 2, 0.015, 0.06), 0.3, 0.42)
    m.add(glass(0.8, notes, 0.2, 0.6), 0.302, 0.5)
    x = m.x * np.array([1 - max(0, pan) * 0.55, 1 + min(0, pan) * 0.55])
    return master(room(x, 1.1, 0.28, 0.32), peak + 2, 1.3)


def horn(d, notes, swell, fade, bright=7.0):
    """Brass, near enough: every harmonic there, and more of the high ones the
    harder it is blown."""
    t = secs(d)
    blow = np.minimum(1, t / swell) ** 1.5 * np.exp(-np.maximum(0, t - swell) / fade)
    sides = []
    for side in (-1, 1):
        x = np.zeros(len(t))
        for n in notes:
            for spread in (-3.5, 2.5):
                f = n * 2 ** ((spread + side * 2) / 1200)
                turn = 2 * np.pi * f * t + rng.uniform(0, 6.28)
                for h in range(1, 16):
                    if f * h < 9000:
                        x += np.sin(h * turn) / h**0.9 * np.exp(-(h - 1) / (0.6 + bright * blow)) * (200 / n) ** 0.3
        sides.append(x * blow)
    x = np.stack(sides, axis=1)
    return x / np.abs(x).max()


def draw_in(m, hit, notes, top, gain=0.5):
    """Everything is pulled towards the moment, and stops just short of it."""
    m.add(air(hit, glide(400, top, 1.4), 0.9, lambda u: u**3.2), 0, gain)
    m.add(glass(hit, notes, 0.2, 0.9)[::-1], 0, gain)
    a = int((hit - 0.022) * SR)
    m.x[a : int(hit * SR)] *= np.linspace(1, 0, int(hit * SR) - a)[:, None]
    m.x[int(hit * SR) :] *= 0


def epic():
    """An Epic card. It draws in, lands, and three glass notes climb away from
    it. The hit lands 0.45 seconds in."""
    hit = 0.45
    m = Mix(2.9)
    draw_in(m, hit, [A * 4, E * 4], 6500, 0.42)
    m.add(click(0.006, 0.001, 1900), hit, 0.75)
    m.add(drop(1.1, 165, A, 0.035, 0.26, 2.2), hit, 0.95)
    m.add(rings(0.2, [172, 262, 405], [0.05, 0.035, 0.02], [1, 0.7, 0.4]), hit, 0.36)
    m.add(air(0.7, glide(7600, 2200, 0.5), 1.0, lambda u: np.minimum(1, u / 0.008) * np.exp(-u * 7)), hit, 0.4)
    # Open fifths, and a low sixth that gives it its shade.
    m.add(glass(2.3, [A * 2, E * 2, 185.0, A * 4, E * 4], 0.75, 0.5), hit + 0.004, 1.15)
    for i, (n, pan) in enumerate(((A * 8, -0.55), (739.99, 0.0), (E * 16, 0.55))):
        x = glass(1.5, [n, n * 2], 0.5, 0.9) * np.array([1 - max(0, pan) * 0.7, 1 + min(0, pan) * 0.7])
        m.add(x, hit + 0.1 + i * 0.11, 0.62 + i * 0.1)
    return master(room(m.x, 2.1, 0.6, 0.4, 0.5), -3.5, 1.5, 1.2)


def legend():
    """A Legendary card, the biggest moment there is. It draws in, lands with
    real weight, a low brass chord opens under it, and light falls from the top.
    The hit lands 0.6 seconds in."""
    hit = 0.6
    m = Mix(4.9)
    draw_in(m, hit, [A * 4, E * 4, A * 8], 9500, 0.55)
    m.add(click(0.007, 0.0013, 1600), hit, 0.9)
    m.add(drop(2.0, 200, 41.2, 0.05, 0.55, 2.6), hit, 1.05)
    m.add(drop(0.6, 360, A * 2, 0.03, 0.12, 2.2), hit, 0.45)
    m.add(rings(0.25, [165, 247, 392], [0.07, 0.05, 0.03], [1, 0.7, 0.4]), hit, 0.4)
    m.add(air(1.3, glide(10500, 2400, 0.5), 1.2, lambda u: np.minimum(1, u / 0.006) * np.exp(-u * 5.5)), hit, 0.55)
    # A major, with its ninth: the brass opens over a quarter of a second.
    m.add(horn(3.2, [A * 2, E * 2, A * 4, 277.18, E * 4], 0.26, 0.75), hit + 0.01, 0.66)
    m.add(glass(3.9, [A * 2, E * 2, A * 4, E * 4, 415.3, 554.37, B * 4, E * 8], 1.3, 0.75), hit + 0.004, 1.5)
    # Light coming down: bells, high and apart, slowing as they go.
    at = hit + 0.34
    for i, n in enumerate((2637.02, 2217.46, 1975.53, 1760.0, 1318.51, 1108.73, 987.77, 880.0)):
        pan = (-1) ** i * (0.75 - i * 0.07)
        x = glass(1.9, [n, n * 1.5], 0.62, 0.5) * np.array([1 - max(0, pan) * 0.8, 1 + min(0, pan) * 0.8])
        m.add(x, at, 0.5 - i * 0.02)
        at += 0.085 + i * 0.014
    m.add(air(2.6, glide(11500, 8500), 0.5, lambda u: np.sin(np.pi * np.minimum(1, u * 1.15)) ** 2 * (0.7 + 0.3 * np.sin(u * 90))), hit + 0.25, 0.07)
    return master(room(m.x, 3.2, 1.0, 0.44, 0.45), -1.5, 1.6, 1.1)


def pick():
    """Choosing a card: a small, sure magnet."""
    m = Mix(0.5)
    m.add(click(0.004, 0.0006, 2400), 0, 0.5)
    m.add(rings(0.08, [520, 1180, 2460], [0.014, 0.008, 0.004], [1, 0.6, 0.35]), 0, 0.5)
    m.add(drop(0.2, 170, A * 2, 0.012, 0.035), 0, 0.5)
    m.add(glass(0.4, [A * 8, E * 8], 0.11, 0.5), 0.002, 0.5)
    return master(room(m.x, 0.6, 0.16, 0.26), -12, 1.2, 1.0)


def seal():
    """The case closes on it. Both halves arrive 0.55 seconds in: glass, weight, latch."""
    hit = 0.55
    m = Mix(2.6)
    for side in (-1, 1):
        s = air(hit, glide(500, 4200, 1.5), 0.8, lambda u: u**2.6, 0)[:, 0]
        m.add(place(s, np.linspace(side * 0.9, side * 0.1, len(s))), 0, 0.36)
    m.x[int((hit - 0.014) * SR) :] *= 0
    m.add(click(0.005, 0.0008, 2200), hit, 1.0)
    m.add(rings(0.3, [2140, 3390, 5230, 7910], [0.05, 0.034, 0.022, 0.012], [1, 0.8, 0.5, 0.35]), hit, 0.24)
    m.add(rings(0.5, [98, 176, 304, 523], [0.11, 0.075, 0.045, 0.026], [1, 0.85, 0.6, 0.4]), hit, 0.72)
    m.add(drop(1.0, 150, A, 0.025, 0.2, 2.2), hit, 1.0)
    m.add(click(0.004, 0.0006, 3000), hit + 0.072, 0.5)
    m.add(rings(0.12, [1480, 2960, 4700], [0.014, 0.009, 0.005], [1, 0.6, 0.4]), hit + 0.072, 0.3)
    m.add(rings(0.2, [150, 262], [0.03, 0.02], [1, 0.6]), hit + 0.072, 0.3)
    m.add(air(0.4, glide(7800, 5200), 0.7, lambda u: np.minimum(1, u / 0.05) * np.exp(-u * 5)), hit + 0.08, 0.13)
    m.add(glass(2.0, [A * 2, E * 2, A * 4, E * 4], 0.6, 0.35), hit + 0.004, 0.34)
    return master(room(m.x, 1.8, 0.42, 0.34), -2.5, 1.6, 1.0)


def main():
    cues = {
        'arriveFoil': (arrive_foil(), 0),
        'arriveCase': (arrive_case(), 0),
        'rip': (rip(), 1),
        'light': (light(), 1),
        'power': (power(), 1),
        **{f'crack{i + 1}': (master(room(crack(s), 0.6, 0.13, 0.26), -4, 1.5), 0) for i, s in enumerate((1.7, 1.35, 1.1, 0.95, 0.8))},
        'burstFoil': (burst_foil(), 0),
        'burstCase': (burst_case(), 0),
        'spread': (spread(), 0),
        'turnLeft': (turn([A * 8, E * 8], -0.8, -9), 0),
        'turnMid': (turn([B * 4, 739.99], 0.0, -9), 0),
        'turnRight': (turn([E * 8, 880.0], 0.8, -8), 0),
        'epic': (epic(), 0),
        'legend': (legend(), 0),
        'seal': (seal(), 0),
        'pick': (pick(), 0),
    }
    # A single spike first. Browsers disagree about how much silence a decoded
    # file starts with, so the player finds the spike and counts from there.
    parts, at, table = [], 0.0, []
    lead = np.zeros((int(0.25 * SR), 2))
    lead[int(0.1 * SR) : int(0.1 * SR) + 24] = 0.9
    parts.append(lead)
    at = len(lead) / SR
    for name, (x, loop) in cues.items():
        if loop:
            # Extra on both ends, so the loop points never touch an edge.
            k = int(0.12 * SR)
            table.append((name, at + 0.12, len(x) / SR, True))
            x = np.concatenate([x[-k:], x, x[:k]])
        else:
            table.append((name, at, len(x) / SR, False))
        gap = np.zeros((int(0.12 * SR), 2))
        parts += [x, gap]
        at += (len(x) + len(gap)) / SR
    full = np.concatenate(parts)
    if len(sys.argv) > 1:
        folder = Path(sys.argv[1])
        folder.mkdir(parents=True, exist_ok=True)
        from scipy.io import wavfile

        for name, (x, _) in cues.items():
            wavfile.write(folder / f'{name}.wav', SR, (x * 32767).astype(np.int16))
    pcm = (np.clip(full, -1, 1) * 32767).astype('<i2').tobytes()
    subprocess.run(
        ['ffmpeg', '-v', 'error', '-y', '-f', 's16le', '-ar', str(SR), '-ac', '2', '-i', '-', '-c:a', 'libmp3lame', '-q:a', '3', '-map_metadata', '-1', str(OUT / 'pack.mp3')],
        input=pcm,
        check=True,
    )
    rows = '\n'.join(f'  {n}: [{a:.4f}, {d:.4f}],' for n, a, d, _ in table)
    (OUT / 'cues.ts').write_text(
        '// Written by scripts/pack-sound.py: where each cue starts in pack.mp3 and how\n// long it lasts, in seconds, counted from the start of the original.\n'
        f'export const SPIKE = 0.1\nexport const CUES = {{\n{rows}\n}} as const satisfies Record<string, readonly [number, number]>\n'
    )
    print(f'{at:.1f} seconds, {(OUT / "pack.mp3").stat().st_size // 1024} KB')


main()
