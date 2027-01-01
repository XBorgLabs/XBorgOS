// Chomp's art and animation data, from the Dino Runner character kit.
// dino-runner.png and dino-runner.atlas.json beside this file are the kit's
// game/Dino-Runner.png and game/atlas.json, copied unchanged; a test checks
// that the numbers here still match the JSON.
//
// The atlas is 8 x 4 cells of 32 x 32 pixels, frame 0 at the top left. Every
// frame shares one pivot, (16, 30): the point on the ground between the feet.
// Draw a cell at (x - 16, ground - 30), then lift it by the jump height.
// Never centre a pose on its visible pixels, or the feet slide.

export const CELL = 32
const COLUMNS = 8
export const PIVOT = { x: 16, y: 30 } as const

export type Rect = { x: number; y: number; w: number; h: number }

// Where Chomp can be hit, in cell pixels. The kit's forgiving boxes: they
// leave out the spines and the tail.
export const COLLIDERS = {
  standing: { x: 10, y: 11, w: 14, h: 19 },
  air: { x: 10, y: 10, w: 14, h: 17 },
  low: { x: 10, y: 17, w: 16, h: 13 },
} as const satisfies Record<string, Rect>

export type Clip = { readonly frames: readonly number[]; readonly ms: readonly number[]; readonly loop: boolean }

const eight = (first: number) => Array.from({ length: 8 }, (_, i) => first + i)
const every = (ms: number) => Array.from({ length: 8 }, () => ms)

// The kit's clips, frame ids in playback order and how long each one shows.
export const CLIPS = {
  idle: { frames: [0, 1, 0, 3, 2, 0], ms: [420, 300, 340, 260, 90, 310], loop: true },
  run: { frames: eight(8), ms: every(60), loop: true },
  jump: { frames: [4, 5, 6], ms: [200, 100, 200], loop: false },
  land: { frames: [7], ms: [70], loop: false },
  duck_run: { frames: eight(16), ms: every(60), loop: true },
  slide: { frames: [24, 25], ms: [110, 110], loop: true },
  hit: { frames: [26, 27], ms: [80, 100], loop: false },
  lose: { frames: [28, 29, 30, 31], ms: [105, 80, 85, 500], loop: false },
} as const satisfies Record<string, Clip>

// Single frames the game picks itself. In play the jump frame follows the
// upward speed rather than the clip's preview timings.
export const FRAME = { blink: 2, rise: 4, apex: 5, fall: 6, land: 7, gameOver: 31 } as const

// A crash plays hit straight into lose and holds the last frame (X eyes,
// tongue out) until the next run. The last frame starts 450 ms in.
export const DEFEAT: Clip = {
  frames: [...CLIPS.hit.frames, ...CLIPS.lose.frames],
  ms: [...CLIPS.hit.ms, ...CLIPS.lose.ms],
  loop: false,
}
// Until here Chomp is still being knocked back (the hit frames): a crash in
// the air drops to the ground in this time, before the seated pose.
export const HIT_MS = CLIPS.hit.ms.reduce((a, b) => a + b, 0)

// The frame a clip shows `ms` after it started. Loops wrap; the others hold
// their last frame.
export function frameAt(clip: Clip, ms: number): number {
  const total = clip.ms.reduce((a, b) => a + b, 0)
  let t = clip.loop ? ((ms % total) + total) % total : Math.max(0, ms)
  for (let i = 0; i < clip.frames.length; i++) {
    if (t < clip.ms[i]) return clip.frames[i]
    t -= clip.ms[i]
  }
  return clip.frames[clip.frames.length - 1]
}

export const cellOrigin = (id: number) => ({ x: (id % COLUMNS) * CELL, y: Math.floor(id / COLUMNS) * CELL })
