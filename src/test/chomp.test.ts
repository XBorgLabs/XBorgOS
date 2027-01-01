import { describe, expect, it } from 'vitest'
import atlas from '../os/chomp/dino-runner.atlas.json'
import { CHOMP_X, DRONE_Y, GROUND, chompBox, newWorld, obstacleBox, scoreOf, speedAt, start, step, type Drone, type DroneHeight, type Input, type World } from '../os/chomp/game'
import { CELL, CLIPS, COLLIDERS, DEFEAT, PIVOT, cellOrigin, frameAt } from '../os/chomp/kit'

const NONE: Input = { pressed: false, held: false, down: false }

function peak(hold: boolean) {
  const w = newWorld(1)
  start(w)
  w.gap = 1e9
  let top = 0
  step(w, { pressed: true, held: hold, down: false })
  for (let i = 0; i < 80; i++) {
    step(w, { pressed: false, held: hold, down: false })
    top = Math.max(top, w.h)
  }
  return top
}

// A drone right over Chomp.
const droneAt = (height: DroneHeight): Drone => ({ kind: 'drone', x: CHOMP_X - 10, y: DRONE_Y[height], height })
const hits = (w: World, d: Drone) => {
  const a = chompBox(w)
  const b = obstacleBox(d)
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
}

// Jumps what it can jump, ducks under drones at head height, stays down
// under high ones.
function bot(w: World): Input {
  const front = CHOMP_X - PIVOT.x + COLLIDERS.standing.x + COLLIDERS.standing.w
  const ahead = w.obstacles
    .map((o) => ({ o, box: obstacleBox(o) }))
    .filter(({ box }) => box.x + box.w > CHOMP_X - 6)
    .sort((a, b) => a.box.x - b.box.x)[0]
  if (!ahead || (ahead.o.kind === 'drone' && ahead.o.height === 'high')) return NONE
  const gap = ahead.box.x - front
  if (ahead.o.kind === 'drone' && ahead.o.height === 'mid') return { ...NONE, down: gap < w.speed * 6 }
  const tall = ahead.box.y < GROUND - 12
  const go = gap < w.speed * (tall ? 7 : 5) && gap > -6
  return { pressed: go && w.h === 0, held: go || (w.vy > 0 && tall), down: false }
}

describe('Chomp Run', () => {
  it('uses the kit as supplied: clips, timings, colliders and pivot', () => {
    expect(atlas.grid).toMatchObject({ columns: 8, rows: 4, cellWidth: CELL, cellHeight: CELL })
    expect({ x: atlas.pivot.x, y: atlas.pivot.y }).toEqual(PIVOT)
    expect(atlas.suggestedColliders).toEqual({ standing: COLLIDERS.standing, air: COLLIDERS.air, low: COLLIDERS.low })
    for (const [name, clip] of Object.entries(atlas.clips)) {
      const mine = CLIPS[name as keyof typeof CLIPS]
      expect(mine, name).toBeDefined()
      expect([...mine.frames], name).toEqual(clip.frames)
      expect([...mine.ms], name).toEqual(clip.durationMs)
      expect(mine.loop, name).toBe(clip.loop)
    }
    for (const f of atlas.frames) expect(cellOrigin(f.id)).toEqual({ x: f.rect.x, y: f.rect.y })
  })

  it('plays a crash through to X eyes at 450 ms and holds it', () => {
    expect(frameAt(DEFEAT, 0)).toBe(26)
    expect(frameAt(DEFEAT, 179)).toBe(27)
    expect(frameAt(DEFEAT, 180)).toBe(28)
    expect(frameAt(DEFEAT, 449)).toBe(30)
    expect(frameAt(DEFEAT, 450)).toBe(31)
    expect(frameAt(DEFEAT, 60_000)).toBe(31)
    // The idle loop wraps after 1720 ms.
    expect(frameAt(CLIPS.idle, 1720)).toBe(0)
    expect(frameAt(CLIPS.idle, 1720 + 420)).toBe(1)
  })

  it('a tap is a hop about Chomp’s height and a hold floats higher', () => {
    const tap = peak(false)
    const hold = peak(true)
    expect(tap).toBeGreaterThan(20)
    expect(tap).toBeLessThan(30)
    expect(hold).toBeGreaterThan(tap * 1.8)
    // Chomp stays inside the sky, under the score, at the top of a held jump.
    expect(GROUND - 25 - hold).toBeGreaterThan(14)
  })

  it('keeps getting faster the further the run goes', () => {
    expect(speedAt(20000)).toBeGreaterThan(speedAt(0) * 1.4)
    expect(speedAt(60000)).toBeGreaterThan(speedAt(20000))
    expect(speedAt(1e9)).toBeLessThan(10)
  })

  it('sets each drone height against the kit’s boxes', () => {
    const w = newWorld(1)
    start(w)
    // Low: hits standing and ducking, a small jump clears it.
    expect(hits(w, droneAt('low'))).toBe(true)
    w.ducking = true
    expect(hits(w, droneAt('low'))).toBe(true)
    // Mid: hits standing, passes over a duck.
    w.ducking = false
    expect(hits(w, droneAt('mid'))).toBe(true)
    w.ducking = true
    expect(hits(w, droneAt('mid'))).toBe(false)
    // High: passes over a standing Chomp, a jump flies into it.
    w.ducking = false
    expect(hits(w, droneAt('high'))).toBe(false)
    w.h = 8
    w.vy = 1
    expect(hits(w, droneAt('high'))).toBe(true)
    expect(hits(w, droneAt('low'))).toBe(false)
  })

  it('stays down under a drone after Down is let go, then stands', () => {
    const w = newWorld(3)
    start(w)
    w.gap = 1e9
    w.obstacles.push({ kind: 'drone', x: CHOMP_X + 40, y: DRONE_Y.mid, height: 'mid' })
    let i = 0
    // Duck as it arrives, let go while it is overhead.
    while (obstacleBox(w.obstacles[0]).x > CHOMP_X) {
      expect(step(w, { ...NONE, down: true })).toBe(false)
      i++
    }
    expect(w.ducking).toBe(true)
    for (;;) {
      expect(step(w, NONE)).toBe(false)
      const box = w.obstacles.length ? obstacleBox(w.obstacles[0]) : null
      if (!box || box.x + box.w <= CHOMP_X - 6) break
      expect(w.ducking).toBe(true)
      i++
    }
    expect(w.ducking).toBe(false)
    expect(w.phase).toBe('run')
    expect(i).toBeGreaterThan(5)
  })

  it('ends the run on the first candle when nobody jumps', () => {
    const w = newWorld(7)
    start(w)
    let ticks = 0
    while (w.phase === 'run' && ticks < 2000) {
      step(w, NONE)
      ticks++
    }
    expect(w.phase).toBe('over')
    expect(scoreOf(w)).toBeGreaterThan(0)
    expect(scoreOf(w)).toBeLessThan(40)
  })

  it('loses once on the ground and once in the air, scores nothing after, and restarts clean', () => {
    // On the ground, into a candle.
    const ground = newWorld(7)
    start(ground)
    let hit = false
    while (!hit) hit = step(ground, NONE)
    const score = scoreOf(ground)
    for (let i = 0; i < 120; i++) expect(step(ground, { pressed: true, held: true, down: false })).toBe(false)
    expect(ground.phase).toBe('over')
    expect(scoreOf(ground)).toBe(score)

    // In the air, up into a high drone.
    const air = newWorld(9)
    start(air)
    air.gap = 1e9
    air.obstacles.push({ kind: 'drone', x: CHOMP_X + 14, y: DRONE_Y.high, height: 'high' })
    let losses = 0
    step(air, { pressed: true, held: true, down: false })
    for (let i = 0; i < 120; i++) if (step(air, { pressed: false, held: true, down: false })) losses++
    expect(losses).toBe(1)
    expect(air.phase).toBe('over')
    expect(air.h).toBeGreaterThan(0)

    // A restart clears it all.
    start(air)
    expect(air).toMatchObject({ phase: 'run', h: 0, vy: 0, ducking: false, land: 0, dist: 0, obstacles: [] })
    expect(scoreOf(air)).toBe(0)
  })

  it('leaves room to clear everything, drones included, at every pace', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const w = newWorld(seed)
      start(w)
      const seen = new Set<string>()
      for (let i = 0; i < 60 * 120 && w.phase === 'run'; i++) {
        step(w, bot(w))
        for (const o of w.obstacles) if (o.kind === 'drone') seen.add(o.height)
      }
      expect(w.phase, `seed ${seed} crashed at ${scoreOf(w)}`).toBe('run')
      expect(scoreOf(w)).toBeGreaterThan(1000)
      expect(seen.size).toBeGreaterThan(1)
    }
  })
})
