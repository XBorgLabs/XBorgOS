// The forge's sound, designed for XBorg and synthesised live with Web Audio
// (own work: no samples, no files). Clean and precise: every mechanical beat
// is built from one short tap (a few milliseconds of band limited noise with
// a falling glint), the readout speaks in pure sine dots, and the big
// gestures keep their weight in air and sub. Everything plays in a small
// bright room with stereo width, and nothing counts out loud.
//   boot   a low swell and one wake tap
//   tick   a UI tap
//   open   the iris: air opening on both sides
//   cut    a scan crossing the stereo field, ticking as it settles
//   flood  the whoom: a detuned pad opening up
//   weeks  a shimmer under the pad as the weeks arrive, too dense to count
//   slam   the planes close: a sub hit with a sharp edge
//   latch  each digit locks with a precise tap, left to right; the last
//          confirms with two dots
//   seal   sub drop, a tap, and a glassy open chord in A ringing out
//   land   the card drops into the Vault: a falling breath and a soft thud
// Silent until the visitor's first gesture and when switched off (remembered).

import { useSyncExternalStore } from 'react'

const KEY = 'xborg-os-sound'
let ctx: AudioContext | null = null
let master: GainNode | null = null
let room: GainNode | null = null
let noiseBuf: AudioBuffer | null = null
// Seconds added to every voice while a score is being laid down.
let base = 0
const live = new Set<AudioScheduledSourceNode>()

// On or off, shared by the menu bar's volume button and the forge's switch.
let enabled = (() => {
  try {
    return typeof window === 'undefined' || window.localStorage.getItem(KEY) !== 'off'
  } catch {
    return true
  }
})()
const soundListeners = new Set<() => void>()

export function soundEnabled() {
  return enabled
}

export function setSoundEnabled(on: boolean) {
  enabled = on
  try {
    window.localStorage.setItem(KEY, on ? 'on' : 'off')
  } catch {
    // Not remembered, still applied.
  }
  if (!on) stopForgeSound()
  soundListeners.forEach((l) => l())
}

export function useSoundEnabled() {
  return useSyncExternalStore(
    (l) => {
      soundListeners.add(l)
      return () => soundListeners.delete(l)
    },
    soundEnabled,
    soundEnabled,
  )
}

// A small bright room: stereo noise with a short pre delay, decaying and
// darkening as it goes.
function impulse(c: BaseAudioContext, seconds: number, tau: number) {
  const len = Math.floor(c.sampleRate * seconds)
  const pre = Math.floor(c.sampleRate * 0.012)
  const buf = c.createBuffer(2, len, c.sampleRate)
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch)
    let y = 0
    for (let i = pre; i < len; i++) {
      const t = (i - pre) / c.sampleRate
      const k = 0.85 - 0.7 * (i / len)
      y += k * (Math.random() * 2 - 1 - y)
      d[i] = y * Math.exp(-t / tau)
    }
  }
  return buf
}

function ac(): AudioContext | null {
  if (typeof window === 'undefined' || !soundEnabled()) return null
  if (!ctx) {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!AC) return null
    ctx = new AC()
    const comp = ctx.createDynamicsCompressor()
    comp.threshold.value = -16
    comp.knee.value = 10
    comp.ratio.value = 3
    comp.attack.value = 0.002
    comp.release.value = 0.12
    master = ctx.createGain()
    master.gain.value = 0.25
    master.connect(comp).connect(ctx.destination)
    // The room takes sends only; its low end is cut so the sub stays dry.
    const conv = ctx.createConvolver()
    conv.buffer = impulse(ctx, 1.6, 0.3)
    const hp = ctx.createBiquadFilter()
    hp.type = 'highpass'
    hp.frequency.value = 300
    room = ctx.createGain()
    room.connect(hp).connect(conv).connect(master)
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate)
    const n = noiseBuf.getChannelData(0)
    for (let i = 0; i < n.length; i++) n[i] = Math.random() * 2 - 1
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {})
  return ctx
}

// One voice's envelope and placement: when, attack, decay, gain, where it
// sits (and moves to) in stereo, and how much of it goes to the room.
type Voice = { at?: number; a?: number; d: number; g: number; pan?: number; pan2?: number; room?: number }

function shape(c: AudioContext, v: Voice) {
  const g = c.createGain()
  const t = c.currentTime + base + (v.at ?? 0)
  const a = v.a ?? 0.004
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(v.g, t + a)
  g.gain.exponentialRampToValueAtTime(0.0001, t + a + v.d)
  let node: AudioNode = g
  if ((v.pan || v.pan2 !== undefined) && typeof c.createStereoPanner === 'function') {
    const p = c.createStereoPanner()
    p.pan.setValueAtTime(v.pan ?? 0, t)
    if (v.pan2 !== undefined) p.pan.linearRampToValueAtTime(v.pan2, t + a + v.d)
    node = g.connect(p)
  }
  node.connect(master!)
  if (v.room) {
    const s = c.createGain()
    s.gain.value = v.room
    node.connect(s).connect(room!)
  }
  return { g, t, end: t + a + v.d + 0.05 }
}

function track(s: AudioScheduledSourceNode, end: number) {
  live.add(s)
  s.onended = () => live.delete(s)
  s.stop(end)
}

// f2 glides over `glide` seconds, or over the whole voice.
function tone(type: OscillatorType, f: number, v: Voice, f2?: number, glide?: number) {
  const c = ac()
  if (!c || !master) return
  const { g, t, end } = shape(c, v)
  const o = c.createOscillator()
  o.type = type
  o.frequency.setValueAtTime(f, t)
  if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + (glide ?? end - 0.05 - t))
  o.connect(g)
  o.start(t)
  track(o, end)
}

function noise(v: Voice, filter: BiquadFilterType, f: number, f2?: number, q = 1) {
  const c = ac()
  if (!c || !master || !noiseBuf) return
  const { g, t, end } = shape(c, v)
  const s = c.createBufferSource()
  s.buffer = noiseBuf
  s.loop = true
  const b = c.createBiquadFilter()
  b.type = filter
  b.Q.value = q
  b.frequency.setValueAtTime(f, t)
  if (f2) b.frequency.exponentialRampToValueAtTime(f2, end - 0.05)
  s.connect(b).connect(g)
  // A different stretch of the noise each time, so no two taps match.
  s.start(t, Math.random() * 0.9)
  track(s, end)
}

// A glass tone: a sine with a sine modulator at a whole ratio, so it stays
// harmonic and clean; the brightness falls away as it rings.
function glass(f: number, v: Voice, depth = 0.5) {
  const c = ac()
  if (!c || !master) return
  const { g, t, end } = shape(c, v)
  const car = c.createOscillator()
  const mod = c.createOscillator()
  const mg = c.createGain()
  car.frequency.value = f
  mod.frequency.value = f * 2
  mg.gain.setValueAtTime(f * depth, t)
  mg.gain.exponentialRampToValueAtTime(f * 0.01, end)
  mod.connect(mg).connect(car.frequency)
  car.connect(g)
  car.start(t)
  mod.start(t)
  track(car, end)
  track(mod, end)
}

type Place = { at?: number; pan?: number; room?: number }

// The tap: the palette's one transient. A click of band limited noise, a
// glint that falls an octave and a half, and, for heavier beats, a body.
function tap(f: number, g: number, { at, pan, room: r = 0.08, body = 0 }: Place & { body?: number } = {}) {
  noise({ at, a: 0.0006, d: 0.012, g, pan, room: r }, 'bandpass', f, undefined, 1.8)
  tone('sine', f * 0.5, { at, a: 0.0008, d: 0.028, g: g * 0.3, pan, room: r }, f * 0.18, 0.02)
  if (body) tone('sine', 150, { at, a: 0.001, d: 0.06, g: body, pan }, 80)
}

// A dot: a pure sine pip with a soft edge and a breath of second harmonic.
function dot(f: number, g: number, { at, pan, room: r = 0.25 }: Place = {}) {
  tone('sine', f, { at, a: 0.003, d: 0.14, g, pan, room: r })
  tone('sine', f * 2, { at, a: 0.002, d: 0.035, g: g * 0.18, pan, room: r })
}

const A = 110
const rand = (a: number, b: number) => a + Math.random() * (b - a)

// The forge's beats, in milliseconds from the press.
export type Score = { cut: number; flood: number; slam: number; latches: readonly number[]; seal: number }

function later(ms: number, beat: () => void) {
  base = ms / 1000
  try {
    beat()
  } finally {
    base = 0
  }
}

export const forgeSound = {
  boot() {
    tone('sine', 41, { a: 0.6, d: 1.1, g: 0.16 }, 55)
    tap(3000, 0.08, { room: 0.25 })
  },
  tick() {
    tap(4200, 0.12, { body: 0.03 })
  },
  open() {
    noise({ a: 0.35, d: 0.6, g: 0.024, pan: -0.55, room: 0.25 }, 'bandpass', 280, 4600, 0.9)
    noise({ a: 0.38, d: 0.6, g: 0.024, pan: 0.55, room: 0.25 }, 'bandpass', 340, 5600, 0.9)
  },
  // The frame is drawn on an out cubic, so the ticks start close together
  // and spread out as the scan settles, travelling left to right.
  cut() {
    noise({ a: 0.04, d: 1.0, g: 0.026, pan: -0.7, pan2: 0.7, room: 0.18 }, 'bandpass', 2200, 8800, 14)
    for (let i = 1; i <= 10; i++) {
      const p = i / 11
      tap(rand(5000, 6400), 0.05 * (1 - p * 0.5), { at: (1 - (1 - p) ** (1 / 3)) * 1.1, pan: -0.7 + 1.4 * p, room: 0.1 })
    }
  },
  flood() {
    const voices = [[A, -6, -0.4], [A * 1.5, 5, 0.4], [A * 2, -3, -0.25], [A * 3, 4, 0.25]] as const
    for (const [f, det, pan] of voices) {
      const c = ac()
      if (!c || !master) return
      const { g, t, end } = shape(c, { a: 0.9, d: 1.1, g: 0.03, pan, room: 0.15 })
      const o = c.createOscillator()
      o.type = 'sawtooth'
      o.frequency.value = f
      o.detune.value = det
      const lp = c.createBiquadFilter()
      lp.type = 'lowpass'
      lp.frequency.setValueAtTime(260, t)
      lp.frequency.exponentialRampToValueAtTime(3200, t + 1.6)
      o.connect(lp).connect(g)
      o.start(t)
      track(o, end)
    }
  },
  // Not a count: grains too close together to hear one by one, so they fuse
  // into a shimmer that swells and thins across the stereo field.
  weeks() {
    for (let i = 0; i < 56; i++) {
      const x = Math.random()
      const g = 0.016 * Math.sin(Math.PI * x) + 0.003
      noise({ at: x * 1.5, a: 0.0006, d: 0.008, g, pan: rand(-0.85, 0.85), room: 0.35 }, 'bandpass', rand(7000, 11000), undefined, 2.2)
    }
  },
  latch(i: number, last: boolean) {
    tap(3600, 0.14, { pan: -0.45 + 0.3 * i, body: 0.05, room: 0.12 })
    if (last) {
      dot(A * 12, 0.05, { at: 0.07 })
      dot(A * 16, 0.045, { at: 0.14 })
    }
  },
  // The planes slam back into one card.
  slam() {
    tone('sine', 74, { d: 0.38, g: 0.22 }, 34)
    tap(2600, 0.12, { body: 0.06, room: 0.25 })
    noise({ d: 0.05, g: 0.06 }, 'lowpass', 900)
  },
  seal() {
    tone('sine', 62, { a: 0.01, d: 0.9, g: 0.24 }, 31)
    tap(2200, 0.1, { body: 0.05, room: 0.3 })
    ;[A * 4, A * 6, A * 9, A * 12].forEach((f, i) =>
      glass(f, { at: 0.02 + i * 0.03, a: 0.02, d: 1.8, g: 0.024, pan: (i % 2 ? 0.3 : -0.3) * (i / 3), room: 0.45 }),
    )
  },
  // The whole forge is laid on the audio clock the moment it starts, so every
  // tap lands on its beat even when the screen drops a frame. Skipping stops
  // whatever has not played yet.
  score(s: Score, holder: boolean) {
    later(s.cut, forgeSound.cut)
    later(s.flood, forgeSound.flood)
    if (holder) later(s.flood, forgeSound.weeks)
    later(s.slam, forgeSound.slam)
    s.latches.forEach((ms, i) => later(ms, () => forgeSound.latch(i, i === s.latches.length - 1)))
    later(s.seal, forgeSound.seal)
  },
  land() {
    noise({ at: 0.1, a: 0.12, d: 0.32, g: 0.012, room: 0.2 }, 'bandpass', 3200, 600, 1.2)
    tone('sine', 120, { at: 0.42, d: 0.22, g: 0.1 }, 60)
    tap(1800, 0.045, { at: 0.42, body: 0.03 })
  },
}

// The rest of the OS borrows the forge's palette, so a quest sounds like the
// card it feeds: the same tap, and the same two dots that confirm a latch.
export const questSound = {
  // The notch opening or closing: one tap, lower when it closes.
  notch(open: boolean) {
    tap(open ? 4200 : 3400, 0.07, { body: 0.02 })
  },
  // A quest done: a latch and its confirmation, smaller than the forge's.
  done() {
    tap(3600, 0.09, { body: 0.03, room: 0.12 })
    dot(A * 12, 0.04, { at: 0.07 })
    dot(A * 16, 0.036, { at: 0.14 })
  },
  // A secret found: the confirmation climbs one more step.
  secret() {
    tap(3600, 0.09, { body: 0.03, room: 0.12 })
    dot(A * 12, 0.04, { at: 0.07 })
    dot(A * 16, 0.036, { at: 0.14 })
    dot(A * 18, 0.03, { at: 0.21, room: 0.4 })
  },
}

export function stopForgeSound() {
  live.forEach((s) => {
    try {
      s.stop()
    } catch {
      // Already stopped.
    }
  })
  live.clear()
}
