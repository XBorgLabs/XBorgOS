// Chomp Run: the rules, kept apart from the picture (render.ts) and from
// React (ChompRun.tsx) so they can be tested without a browser.
//
// The world is 360 x 150 pixels, shown at 2 CSS pixels each, so the kit's
// art stays crisp on any screen. It steps at a fixed 60 per second whatever
// the screen's refresh rate. Chomp stays put on the left; everything else
// slides past, faster the further the run goes. Red candles stand on the
// ground. Drones fly at three heights: low (jump it), at head height (duck
// under it) and high (stay down, a jump flies into it). A good run unlocks
// two card looks (vault/ladder.ts) and nothing of any value.

import { COLLIDERS, PIVOT, type Rect } from './kit'

export const VIEW_W = 360
export const VIEW_H = 150
export const GROUND = 128
// Chomp's pivot: the point on the ground between the feet.
export const CHOMP_X = 44
export const TICK_MS = 1000 / 60

// Pace in pixels per tick: it keeps climbing with distance, easing toward the
// top speed so a long run gets properly fast without turning unfair.
export const START_SPEED = 3.6
const TOP_SPEED = 9.75
const SPEED_DIST = 27000
// Jump: a tap is a hop about Chomp's height; holding floats about twice as
// high, for a while. Down in the air drops fast.
const JUMP_V = 5.9
const GRAVITY = 0.7
const GRAVITY_HELD = 0.31
const GRAVITY_DROP = 2.05
const HOLD_TICKS = 18
// A press this many ticks before landing still jumps on landing.
const BUFFER_TICKS = 7
// The kit's landing frame shows for 70 ms.
const LAND_TICKS = 4
const SCORE_PER_PX = 0.035 / 0.75
// When each drone height joins in, by score.
const LOW_FROM = 150
const MID_FROM = 220
const HIGH_FROM = 320

export type Candle = { kind: 'candle'; x: number; w: number; body: number; wickTop: number; wickBottom: number }
export type DroneHeight = 'low' | 'mid' | 'high'
export type Drone = { kind: 'drone'; x: number; y: number; height: DroneHeight }
export type Obstacle = Candle | Drone
type Puff = { x: number; y: number; life: number; dx: number }

export type Phase = 'ready' | 'run' | 'over'

export type World = {
  phase: Phase
  ticks: number
  dist: number
  speed: number
  // Height of Chomp's feet above the ground, and upward speed.
  h: number
  vy: number
  ducking: boolean
  // Ticks left of the landing squash.
  land: number
  holdTicks: number
  buffer: number
  obstacles: Obstacle[]
  gap: number
  puffs: Puff[]
  rng: number
  // Distance run on the ground since the last landing (for the dust).
  stride: number
  // Milliseconds into the run cycle; it turns over faster at speed.
  anim: number
}

export type Input = { pressed: boolean; held: boolean; down: boolean }

export type Box = Rect

// Small seeded generator (mulberry32), so a run can be replayed in a test.
function next(w: World): number {
  w.rng = (w.rng + 0x6d2b79f5) | 0
  let t = w.rng
  t = Math.imul(t ^ (t >>> 15), t | 1)
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
const pick = (w: World, lo: number, hi: number) => lo + Math.floor(next(w) * (hi - lo + 1))

export function newWorld(seed = Date.now()): World {
  return {
    phase: 'ready',
    ticks: 0,
    dist: 0,
    speed: START_SPEED,
    h: 0,
    vy: 0,
    ducking: false,
    land: 0,
    holdTicks: 0,
    buffer: 0,
    obstacles: [],
    gap: 225,
    puffs: [],
    rng: seed | 0,
    stride: 0,
    anim: 0,
  }
}

export const scoreOf = (w: World) => Math.floor(w.dist * SCORE_PER_PX)
export const speedAt = (dist: number) => START_SPEED + (TOP_SPEED - START_SPEED) * (1 - Math.exp(-dist / SPEED_DIST))

// A fresh run, on from where the random sequence left off.
export function start(w: World) {
  const seed = w.rng
  Object.assign(w, newWorld(seed), { phase: 'run' as Phase })
}

export const airborne = (w: World) => w.h > 0 || w.vy > 0

function place(c: Rect, h: number): Box {
  return { x: CHOMP_X - PIVOT.x + c.x, y: GROUND - PIVOT.y + c.y - Math.round(h), w: c.w, h: c.h }
}

// Where Chomp can be hit right now: the kit's air box in a jump, its low box
// while ducking or landing, its standing box otherwise.
export function chompBox(w: World): Box {
  if (airborne(w)) return place(COLLIDERS.air, w.h)
  return place(w.ducking || w.land > 0 ? COLLIDERS.low : COLLIDERS.standing, 0)
}

// Drones: `y` is the top of the sprite (render.ts), rotors included. The box
// is the body only. Mid sits so that it clips the standing box by two pixels
// and clears the low box by four; high clears the top spike of a standing
// Chomp; low skims the ground under the belly.
export const DRONE_W = 19
export const DRONE_Y: Record<DroneHeight, number> = { low: GROUND - 14, mid: GROUND - 26, high: GROUND - 34 }

export function obstacleBox(o: Obstacle): Box {
  if (o.kind === 'candle') {
    // The body inside its dark outline, which hardly shows against the sky.
    const bottom = GROUND - o.wickBottom
    return { x: o.x + 1, y: bottom - o.body + 1, w: o.w - 2, h: o.body - 2 }
  }
  return { x: o.x + 5, y: o.y + 4, w: 10, h: 5 }
}

const overlaps = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h

// Is a drone over Chomp's head, so standing up now would hit it?
function noHeadroom(w: World): boolean {
  const standing = place(COLLIDERS.standing, 0)
  return w.obstacles.some((o) => o.kind === 'drone' && overlaps(standing, obstacleBox(o)))
}

function spawn(w: World) {
  const score = scoreOf(w)
  const heights: DroneHeight[] = []
  if (score >= LOW_FROM) heights.push('low')
  if (score >= MID_FROM) heights.push('mid', 'mid')
  if (score >= HIGH_FROM) heights.push('high')
  let width: number
  if (heights.length && next(w) < 0.32) {
    const height = heights[pick(w, 0, heights.length - 1)]
    w.obstacles.push({ kind: 'drone', x: VIEW_W + 4, y: DRONE_Y[height], height })
    width = DRONE_W
  } else {
    // A cluster of one to three red candles; taller and wider as it goes on.
    const most = score < 80 ? 1 : score < 300 ? 2 : 3
    const count = pick(w, 1, most)
    const tall = score < 120 ? 12 : score < 400 ? 16 : 20
    let x = VIEW_W + 4
    for (let i = 0; i < count; i++) {
      const cw = [5, 7, 7, 9][pick(w, 0, 3)]
      w.obstacles.push({ kind: 'candle', x, w: cw, body: pick(w, 6, tall), wickTop: pick(w, 2, 5), wickBottom: pick(w, 1, 3) })
      x += cw + 3
    }
    width = x - (VIEW_W + 4)
  }
  // Room to land and react before the next one, more at speed.
  const min = 69 + w.speed * 24
  w.gap = width + min + next(w) * min * 0.8
}

// One fixed step. Returns true on the step Chomp hits something; the run is
// then over and further steps do nothing until start().
export function step(w: World, input: Input): boolean {
  if (w.phase !== 'run') return false
  w.ticks++
  w.speed = speedAt(w.dist)
  w.dist += w.speed
  const wasLow = w.ducking || w.land > 0

  if (input.pressed) w.buffer = BUFFER_TICKS
  else if (w.buffer > 0) w.buffer--
  if (!airborne(w) && w.buffer > 0) {
    w.vy = JUMP_V
    w.holdTicks = 0
    w.buffer = 0
    w.land = 0
  }
  if (airborne(w)) {
    w.h += w.vy
    const floating = input.held && !input.down && w.vy > 0 && w.holdTicks < HOLD_TICKS
    w.vy -= input.down ? GRAVITY_DROP : floating ? GRAVITY_HELD : GRAVITY
    w.holdTicks++
    if (w.h <= 0) {
      w.h = 0
      w.vy = 0
      w.land = LAND_TICKS
      w.stride = 0
      w.anim = 0
      for (const dx of [-1.2, -0.6, 0.7, 1.3]) w.puffs.push({ x: CHOMP_X + dx * 3, y: GROUND - 1, life: 14, dx })
    }
  } else {
    if (w.land > 0) w.land--
    w.anim += TICK_MS * Math.sqrt(w.speed / START_SPEED)
    const before = Math.floor(w.stride / 18)
    w.stride += w.speed
    // A little kick of dust every other step.
    if (Math.floor(w.stride / 18) !== before) w.puffs.push({ x: CHOMP_X - 6, y: GROUND - 1, life: 10, dx: -0.6 })
  }

  for (const o of w.obstacles) o.x -= w.speed
  w.obstacles = w.obstacles.filter((o) => o.x > -30)
  for (const p of w.puffs) {
    p.life--
    p.x += p.dx - w.speed * 0.35
  }
  w.puffs = w.puffs.filter((p) => p.life > 0)

  w.gap -= w.speed
  if (w.gap <= 0) spawn(w)

  // Down ducks. Letting go under a drone keeps Chomp down until it has
  // passed, rather than standing up into it.
  w.ducking = !airborne(w) && (input.down || (wasLow && noHeadroom(w)))

  const mine = chompBox(w)
  if (w.obstacles.some((o) => overlaps(mine, obstacleBox(o)))) {
    w.phase = 'over'
    return true
  }
  return false
}
