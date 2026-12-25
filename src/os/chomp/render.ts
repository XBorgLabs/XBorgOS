// Chomp Run: the picture. Draws a World (game.ts) onto the 360 x 150 canvas.
// Chomp comes from the kit's atlas (kit.ts); the candles and drones are drawn
// here in the kit's palette with its dark navy outline, so the world matches
// the character.

import atlasUrl from './dino-runner.png'
import { CHOMP_X, DRONE_W, GROUND, START_SPEED, VIEW_H, VIEW_W, airborne, type Candle, type World } from './game'
import { CELL, CLIPS, DEFEAT, FRAME, HIT_MS, PIVOT, cellOrigin, frameAt } from './kit'

// The kit's palette, plus one deeper red for the candles' shaded side.
const K = '#17172e'
const PAL: Record<string, string> = {
  K,
  I: '#100f1c',
  S: '#566397',
  L: '#96a8db',
  P: '#c4c5ff',
  W: '#f2f1ff',
  H: '#ffffff',
  R: '#ff525f',
  C: '#ff99af',
  r: '#c7354d',
}
const SKY = '#0b0b10'
const ACCENT = '#8572fc'

// The drone faces left, into Chomp's path: a white camera drone with a dark
// visor and a coral lens, like Chomp's eye. Two frames of spinning rotors.
const DRONE_A = [
  '.LLLLL.......LLLLL.',
  '...S...........S...',
  '...SSS.......SSS...',
  '.....SKKKKKKKS.....',
  '....KWWWHWWWWWK....',
  '...KIIIIWWWWWWPK...',
  '...KIRHIWWWWWPPK...',
  '...KIIIIWWWWPPSK...',
  '....KSSPPPPPSSK....',
  '.....KKKKKKKKK.....',
]
const DRONE_B = ['..PPP.........PPP..', ...DRONE_A.slice(1)]

// In a jump, Chomp shows the apex frame while the upward speed is this small.
const APEX_VY = 1

function bake(grid: readonly string[]): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = grid[0].length
  c.height = grid.length
  const ctx = c.getContext('2d')!
  grid.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      if (row[x] === '.') continue
      ctx.fillStyle = PAL[row[x]]
      ctx.fillRect(x, y, 1, 1)
    }
  })
  return c
}

// Cheap repeatable noise for the scenery, from an index.
function hash(n: number): number {
  let h = (n | 0) * 374761393
  h = (h ^ (h >>> 13)) * 1274126177
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

// A tiny z for the nap when the game is paused.
const ZED = ['####', '..#.', '.#..', '####']

export type DrawOptions = {
  time: number
  // Milliseconds since the crash, in the 'over' phase.
  overAge: number
  paused: boolean
  still: boolean
  shake: number
}

// Which atlas frame Chomp shows, and how high.
function chompPose(w: World, o: DrawOptions): { id: number; h: number } {
  if (w.phase === 'over') {
    // Hit, then lose. A crash in the air falls to the ground during the hit
    // frames, so the seated pose always lands on the ground.
    const t = Math.min(1, o.overAge / HIT_MS)
    return { id: frameAt(DEFEAT, o.overAge), h: w.h * (1 - t * t) }
  }
  if (o.paused) return { id: FRAME.blink, h: w.h }
  if (w.phase === 'ready') return { id: o.still ? CLIPS.idle.frames[0] : frameAt(CLIPS.idle, o.time), h: 0 }
  if (airborne(w)) return { id: w.vy > APEX_VY ? FRAME.rise : w.vy < -APEX_VY ? FRAME.fall : FRAME.apex, h: w.h }
  if (w.ducking) return { id: frameAt(CLIPS.duck_run, w.anim), h: 0 }
  if (w.land > 0) return { id: FRAME.land, h: 0 }
  return { id: frameAt(CLIPS.run, w.anim), h: 0 }
}

export function createRenderer(ctx: CanvasRenderingContext2D) {
  ctx.imageSmoothingEnabled = false
  const atlas = new Image()
  atlas.src = atlasUrl
  const drones = [bake(DRONE_A), bake(DRONE_B)]
  const stars = Array.from({ length: 48 }, (_, i) => ({
    x: hash(i * 3 + 1) * VIEW_W,
    y: 5 + hash(i * 3 + 2) * 90,
    a: 0.14 + hash(i * 3 + 3) * 0.5,
  }))

  // The far chart: a faint candlestick line drifting at a fifth of the pace.
  const price = (i: number) => 75 + 15 * Math.sin(i * 0.15) + 9 * Math.sin(i * 0.043 + 1.3) + 7.5 * (hash(i + 900) - 0.5)
  function chart(dist: number) {
    const shift = dist * 0.2
    const first = Math.floor(shift / 8)
    ctx.fillStyle = ACCENT
    for (let i = first; i < first + VIEW_W / 8 + 2; i++) {
      const x = Math.round(i * 8 - shift)
      const open = price(i - 1)
      const close = price(i)
      const top = Math.round(Math.min(open, close))
      const bottom = Math.round(Math.max(open, close))
      ctx.globalAlpha = close < open ? 0.12 : 0.055
      ctx.fillRect(x + 2, top - 2 - Math.round(hash(i) * 4), 1, bottom - top + 4 + Math.round(hash(i + 7) * 4))
      ctx.fillRect(x + 1, top, 3, Math.max(1, bottom - top))
    }
    ctx.globalAlpha = 1
  }

  function ground(dist: number, speed: number) {
    // A soft glow over the horizon, in three bands.
    ctx.fillStyle = ACCENT
    for (const [h, a] of [[14, 0.025], [8, 0.03], [3, 0.04]] as const) {
      ctx.globalAlpha = a
      ctx.fillRect(0, GROUND - h, VIEW_W, h)
    }
    ctx.globalAlpha = 1
    ctx.fillRect(0, GROUND, VIEW_W, 1)
    // Dashes below the line: the near layer at the pace, the far one at half.
    // They stretch as the pace climbs.
    const stretch = 1 + (speed - START_SPEED) / 4.5
    const layers: [number, number, number, number][] = [
      [0.5, 2, 5, 0.18],
      [1, 7, 14, 0.4],
    ]
    for (const [rate, y0, spread, alpha] of layers) {
      const shift = dist * rate
      const first = Math.floor(shift / 11)
      ctx.globalAlpha = alpha
      for (let i = first; i < first + VIEW_W / 11 + 2; i++) {
        const n = hash(i * 7 + rate * 100)
        if (n < 0.3) continue
        const x = Math.round(i * 11 - shift + n * 6)
        ctx.fillRect(x, GROUND + y0 + Math.floor(hash(i + 31) * spread), Math.round((1 + n * 5) * stretch * rate), 1)
      }
    }
    ctx.globalAlpha = 1
  }

  function shadow(cx: number, width: number, alpha: number) {
    ctx.fillStyle = '#000'
    ctx.globalAlpha = alpha
    const w = Math.max(4, Math.round(width))
    const x = Math.round(cx - w / 2)
    ctx.fillRect(x + 2, GROUND + 1, w - 4, 1)
    ctx.fillRect(x, GROUND + 2, w, 1)
    ctx.fillRect(x + 2, GROUND + 3, w - 4, 1)
    ctx.globalAlpha = 1
  }

  // A red candle: dark outline, a light edge on the left, a shaded right.
  function candle(o: Candle) {
    const x = Math.round(o.x)
    const bottom = GROUND - o.wickBottom
    const top = bottom - o.body
    const mid = x + (o.w >> 1)
    ctx.fillStyle = PAL.r
    ctx.fillRect(mid, top - o.wickTop, 1, o.wickTop)
    ctx.fillRect(mid, bottom, 1, o.wickBottom)
    ctx.fillStyle = K
    ctx.fillRect(x, top, o.w, o.body)
    ctx.fillStyle = PAL.R
    ctx.fillRect(x + 1, top + 1, o.w - 2, o.body - 2)
    ctx.fillStyle = PAL.C
    ctx.fillRect(x + 1, top + 1, 1, o.body - 2)
    ctx.fillStyle = PAL.r
    ctx.fillRect(x + o.w - 2, top + 1, 1, o.body - 2)
  }

  function drawChomp(id: number, h: number) {
    if (!atlas.complete || !atlas.naturalWidth) return
    const c = cellOrigin(id)
    ctx.drawImage(atlas, c.x, c.y, CELL, CELL, CHOMP_X - PIVOT.x, GROUND - PIVOT.y - Math.round(h), CELL, CELL)
  }

  function dim(alpha: number) {
    ctx.fillStyle = SKY
    ctx.globalAlpha = alpha
    ctx.fillRect(-8, -8, VIEW_W + 16, VIEW_H + 16)
    ctx.globalAlpha = 1
  }

  function draw(w: World, o: DrawOptions) {
    ctx.save()
    if (o.shake) ctx.translate(Math.round((hash(o.time | 0) - 0.5) * o.shake * 2), Math.round((hash((o.time | 0) + 5) - 0.5) * o.shake * 2))
    ctx.fillStyle = SKY
    ctx.fillRect(-8, -8, VIEW_W + 16, VIEW_H + 16)
    const starShift = w.dist * 0.04
    ctx.fillStyle = '#ffffff'
    for (const [i, s] of stars.entries()) {
      const twinkle = o.still ? 1 : 0.7 + 0.3 * Math.sin(o.time / 650 + i * 1.7)
      ctx.globalAlpha = s.a * twinkle
      ctx.fillRect(Math.round((((s.x - starShift) % VIEW_W) + VIEW_W) % VIEW_W), Math.round(s.y), 1, 1)
    }
    ctx.globalAlpha = 1
    chart(w.dist)
    ground(w.dist, w.speed)

    const pose = chompPose(w, o)
    // Shadows first, so they sit under everything: they say how high things are.
    const lift = Math.min(1, pose.h / 60)
    shadow(CHOMP_X + 1, 18 * (1 - lift * 0.55), 0.4 * (1 - lift * 0.6))
    for (const ob of w.obstacles) {
      if (ob.kind !== 'drone') continue
      const up = (GROUND - ob.y) / 60
      shadow(ob.x + DRONE_W / 2, 13 * (1 - up * 0.5), 0.32 * (1 - up * 0.6))
    }
    for (const ob of w.obstacles) {
      if (ob.kind === 'candle') candle(ob)
      else ctx.drawImage(drones[Math.floor(w.ticks / 2) % 2], Math.round(ob.x), ob.y + (Math.floor(w.ticks / 12) % 2))
    }

    ctx.fillStyle = PAL.P
    for (const p of w.puffs) {
      ctx.globalAlpha = Math.min(1, p.life / 10) * 0.7
      const r = p.life > 6 ? 1 : 2
      ctx.fillRect(Math.round(p.x), Math.round(p.y - (14 - p.life) * 0.25), r, r)
    }
    ctx.globalAlpha = 1

    // Paused, or the run over: the scene steps back and Chomp stays bright.
    if (o.paused) dim(0.45)
    else if (w.phase === 'over') {
      const t = o.still ? 1 : Math.min(1, Math.max(0, (o.overAge - 450) / 220))
      if (t > 0) dim(0.5 * t)
    }
    drawChomp(pose.id, pose.h)

    if (o.paused) {
      // Chomp naps until you come back: three z's drifting up.
      ctx.fillStyle = '#ffffff'
      const head = GROUND - Math.round(pose.h) - 24
      for (let i = 0; i < 3; i++) {
        const t = ((o.time / 1400 + i / 3) % 1 + 1) % 1
        ctx.globalAlpha = o.still ? 0.7 : Math.sin(t * Math.PI) * 0.85
        const zx = CHOMP_X + 10 + Math.round(t * 10) + i * 2
        const zy = head - 4 - Math.round(t * 18)
        ZED.forEach((row, y) => [...row].forEach((c, x) => c === '#' && ctx.fillRect(zx + x, zy + y, 1, 1)))
      }
      ctx.globalAlpha = 1
    }
    ctx.restore()
  }

  return { draw }
}
