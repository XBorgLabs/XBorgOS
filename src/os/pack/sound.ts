import { soundEnabled } from '../vault/forgeSound'
import { CUES, SPIKE } from './cues'
import file from './pack.mp3'

// Plays the pack's sound in step with the scene. The scene says where it is on
// every frame: how far the pack is torn or heated, then how long since it
// opened. The tear and the pressure follow the hand; the rest are cues on the
// scene's own clock, so a slow frame never pulls them apart.
// Shares the site's sound switch. Every cue is made by scripts/pack-sound.py.

type Cue = keyof typeof CUES
type Beat = { at: number; cue: Cue; level?: number }

// When each sound starts, in seconds after opening. The turns land as a card
// passes its edge, the reveal as the real one shows its face, and the seal as
// the case shuts.
const CARDS: Beat[] = [
  { at: 0.68, cue: 'spread' },
  { at: 1.625, cue: 'turnLeft' },
  { at: 2.125, cue: 'turnMid' },
]
const REAL: Beat[] = [...CARDS, { at: 2.825, cue: 'reveal' }, { at: 4.75, cue: 'seal' }]
const USUAL: Beat[] = [...CARDS, { at: 2.625, cue: 'turnRight' }]
// Where the two halves meet inside the seal.
const SHUT = 0.54

// How far along the heat is when each crack runs through the case.
const CRACKS = [0.1, 0.22, 0.33, 0.43, 0.52, 0.6, 0.67, 0.73, 0.78, 0.83, 0.87, 0.9, 0.93]

let sprite: Promise<ArrayBuffer> | null = null
const clamp = (v: number) => Math.min(1, Math.max(0, v))

export function createPackSound(o: { heat: boolean; real: boolean }) {
  const AC = typeof window === 'undefined' ? undefined : (window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext)
  if (!AC) return null
  const c = new AC({ latencyHint: 'interactive' })
  const out = c.createGain()
  out.gain.value = soundEnabled() ? 0.85 : 0
  // Only catches the moments where two big sounds overlap.
  const limit = c.createDynamicsCompressor()
  limit.threshold.value = -3
  limit.knee.value = 0
  limit.ratio.value = 20
  limit.attack.value = 0.002
  limit.release.value = 0.09
  out.connect(limit).connect(c.destination)

  let buffer: AudioBuffer | null = null
  let shift = 0
  let gone = false
  sprite ??= fetch(file).then((r) => r.arrayBuffer())
  sprite
    .then((b) => c.decodeAudioData(b.slice(0)))
    .then((b) => {
      if (gone) return
      const d = b.getChannelData(0)
      const found = d.subarray(0, Math.floor(b.sampleRate * 0.24)).findIndex((v) => Math.abs(v) > 0.3)
      shift = found < 0 ? 0 : found / b.sampleRate - SPIKE
      buffer = b
      if (greet) play(o.heat ? 'arriveCase' : 'arriveFoil')
      greet = false
    })
    .catch(() => {
      // No sound is fine; the pack still opens.
      sprite = null
    })

  const live = new Set<{ s: AudioBufferSourceNode; g: GainNode }>()
  function play(cue: Cue, p: { wait?: number; level?: number; rate?: number; pan?: number; from?: number } = {}) {
    // Nothing may queue up behind a browser that has not allowed sound yet.
    if (!buffer || c.state !== 'running') return
    const [start, length] = CUES[cue]
    const from = p.from ?? 0
    const s = c.createBufferSource()
    const g = c.createGain()
    s.buffer = buffer
    s.playbackRate.value = p.rate ?? 1
    g.gain.value = p.level ?? 1
    let end: AudioNode = s.connect(g)
    if (p.pan && c.createStereoPanner) {
      const side = c.createStereoPanner()
      side.pan.value = p.pan
      end = end.connect(side)
    }
    end.connect(out)
    s.start(c.currentTime + Math.max(0, p.wait ?? 0), start + shift + from, length - from)
    const voice = { s, g }
    live.add(voice)
    s.onended = () => live.delete(voice)
  }

  // The three that follow the hand. They start on first use and wait at nothing.
  type Loop = { s: AudioBufferSourceNode; g: GainNode; f: BiquadFilterNode; pan: StereoPannerNode | null }
  const loops: Partial<Record<Cue, Loop>> = {}
  function loop(cue: 'rip' | 'light' | 'power', level: number, rate: number, open: number, pan = 0, ease = 0.03) {
    let l = loops[cue]
    if (!l) {
      if (!buffer || c.state !== 'running' || level < 0.001) return
      const s = c.createBufferSource()
      const g = c.createGain()
      const f = c.createBiquadFilter()
      const side = c.createStereoPanner?.() ?? null
      const [start, length] = CUES[cue]
      s.buffer = buffer
      s.loop = true
      s.loopStart = start + shift
      s.loopEnd = start + shift + length
      g.gain.value = 0
      f.type = 'lowpass'
      f.frequency.value = open
      const last = s.connect(f).connect(g)
      ;(side ? last.connect(side) : last).connect(out)
      s.start(0, s.loopStart + Math.random() * length)
      l = loops[cue] = { s, g, f, pan: side }
    }
    const t = c.currentTime
    l.g.gain.setTargetAtTime(level, t, ease)
    l.s.playbackRate.setTargetAtTime(rate, t, 0.05)
    l.f.frequency.setTargetAtTime(Math.min(open, c.sampleRate * 0.45), t, 0.04)
    l.pan?.pan.setTargetAtTime(pan, t, 0.04)
  }
  const hush = (ease: number) => {
    for (const l of Object.values(loops)) l.g.gain.setTargetAtTime(0, c.currentTime, ease)
  }

  let greet = false
  let was = 0
  let speed = 0
  let cracked = 0
  let opened = false
  let next = 0
  const beats = o.real ? REAL : USUAL

  return {
    // A press lets the browser start sound, which some hold back until then.
    wake() {
      if (c.state === 'suspended') c.resume().catch(() => {})
    },
    set(on: boolean) {
      out.gain.setTargetAtTime(on ? 0.85 : 0, c.currentTime, 0.02)
    },
    ready() {
      if (buffer) play(o.heat ? 'arriveCase' : 'arriveFoil')
      else greet = true
    },
    // Before it opens: `k` is how far along, `side` which way a tear runs.
    pull(k: number, dt: number, side: number) {
      const v = dt > 0 ? Math.max(0, (k - was) / dt) : 0
      if (o.heat) {
        // The moment before it goes, everything stops.
        const held = k > 0.965 ? 0 : 1
        const rising = k >= was
        loop('power', held * clamp(k * 5) * (0.3 + k * 0.62), 1 + k * k * 1.0, 90 * 90 ** k, 0, held ? 0.03 : 0.008)
        loop('light', held * k * k * 0.5, 0.75 + k * 0.75, 1200 + k * 14000, 0, held ? 0.05 : 0.008)
        while (cracked < CRACKS.length && k >= CRACKS[cracked]) {
          const i = cracked++
          play(`crack${1 + ((i * 2) % 5)}` as Cue, { level: 0.4 + k * 0.6, rate: 0.85 + k * 0.4 + Math.random() * 0.1, pan: (i % 2 ? 1 : -1) * (0.25 + Math.random() * 0.5) })
        }
        if (!rising) while (cracked && k < CRACKS[cracked - 1] - 0.06) cracked--
      } else {
        speed += (v - speed) * Math.min(1, dt * 22)
        const going = clamp(speed / 1.1)
        // The last of it lets go in silence, so the burst has room.
        const held = k > 0.9 ? 0 : 1
        loop('rip', held * going ** 0.6 * (0.34 + k * 0.28), 0.82 + clamp(speed / 2.4) * 0.5, 5000 + going * 15000, side * (k * 2 - 1) * 0.7, held ? 0.014 : 0.006)
        loop('light', held * k ** 1.4 * 0.6, 0.9 + k * 0.35, 900 + k * 15000, 0, held ? 0.06 : 0.008)
      }
      was = k
    },
    // After it opens, `t` seconds in.
    run(t: number) {
      if (!opened) {
        opened = true
        hush(0.012)
        play(o.heat ? 'burstCase' : 'burstFoil')
      }
      while (next < beats.length && t >= beats[next].at - 0.06) {
        const b = beats[next++]
        play(b.cue, { wait: b.at - t, level: b.level })
      }
    },
    // Straight to the end: what was playing lets go, and the last beat lands.
    skip() {
      hush(0.02)
      for (const v of live) {
        v.g.gain.setTargetAtTime(0, c.currentTime, 0.03)
        v.s.stop(c.currentTime + 0.2)
      }
      opened = true
      next = beats.length
      if (o.real) play('seal', { from: SHUT })
      else play('turnRight', { from: 0.29 })
    },
    dispose() {
      gone = true
      out.gain.setTargetAtTime(0, c.currentTime, 0.06)
      window.setTimeout(() => void c.close().catch(() => {}), 400)
    },
  }
}

export type PackSound = NonNullable<ReturnType<typeof createPackSound>>
