import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { TICK_MS, VIEW_H, VIEW_W, newWorld, scoreOf, start, step, type World } from './chomp/game'
import { createRenderer } from './chomp/render'
import { chompBest, chompScore, track } from './vault/quests'
import { useAccount } from './fanbase/account'
import { LADDER } from './vault/ladder'
import { lookInfo } from './vault/holder'
import './chomp/chomp.css'

// chomp_run.exe: a pixel runner starring Chomp, XBorg's mascot, opened from
// the desktop. Jump the red candles and the low drones, duck under the ones
// at head height, stay down under the high ones. The canvas is the game
// (chomp/game.ts for the rules, chomp/render.ts for the picture); the score
// and the prompts are plain text on top of it. The best score is kept on
// the account (in this browser when signed out). No sound: sounds live in the forge and the quests only.

// After a crash, a beat before a press can start the next run: the kit's
// defeat frames reach their last pose at 450 ms. The prompt follows.
const REST_MS = 450
const PROMPT_MS = 560

type Ui = { phase: World['phase']; paused: boolean; focused: boolean; settled: boolean; best: number; newBest: boolean }

// The card looks a good run unlocks, easiest first.
const GOALS = (['crt', 'warp'] as const).map((id) => ({ need: LADDER[id]!.need, label: lookInfo(id).label }))

const pad = (n: number) => String(Math.min(n, 99999)).padStart(5, '0')

export default function ChompRun({ active }: { active: boolean }) {
  const stage = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const scoreEl = useRef<HTMLSpanElement>(null)
  const world = useRef<World>(newWorld())
  const input = useRef({ pressed: false, held: false, down: false })
  const shakeUntil = useRef(0)
  const crashedAt = useRef(0)
  const [ui, setUi] = useState<Ui>(() => ({ phase: 'ready', paused: false, focused: false, settled: false, best: chompBest(), newBest: false }))
  const uiRef = useRef(ui)
  uiRef.current = ui
  const [coarse] = useState(() => window.matchMedia('(pointer: coarse)').matches)

  // The loop: fixed steps, drawn every frame. It idles while the tab is hidden.
  useEffect(() => {
    const ctx = canvas.current?.getContext('2d')
    if (!ctx) return
    const renderer = createRenderer(ctx)
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let raf = 0
    let last = performance.now()
    let acc = 0
    let shown = -1
    let passed100 = false
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame)
      const w = world.current
      const u = uiRef.current
      acc += Math.min(100, now - last)
      last = now
      if (w.phase === 'run' && !u.paused) {
        while (acc >= TICK_MS) {
          acc -= TICK_MS
          const hit = step(w, input.current)
          input.current.pressed = false
          if (hit) {
            crash(w)
            break
          }
        }
      } else acc = 0
      const score = scoreOf(w)
      if (score !== shown && scoreEl.current) {
        // Every hundred, the score blinks, as on the old runners.
        if (Math.floor(score / 100) > Math.floor(Math.max(shown, 0) / 100) && w.phase === 'run') {
          scoreEl.current.classList.remove('is-milestone')
          void scoreEl.current.offsetWidth
          scoreEl.current.classList.add('is-milestone')
        }
        scoreEl.current.textContent = pad(score)
        shown = score
        if (score >= 100 && !passed100) {
          passed100 = true
          track('chomp:100')
        }
      }
      const shake = !still && now < shakeUntil.current ? 2 : 0
      const overAge = w.phase === 'over' ? now - crashedAt.current : 0
      renderer.draw(w, { time: now, overAge, paused: u.paused, still, shake })
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, [])

  function crash(w: World) {
    crashedAt.current = performance.now()
    shakeUntil.current = crashedAt.current + 220
    const score = scoreOf(w)
    const prev = uiRef.current.best
    chompScore(score)
    const newBest = score > prev && score >= 50
    setUi((u) => ({ ...u, phase: 'over', settled: false, best: Math.max(prev, score), newBest }))
    // Chomp tumbles first (the canvas plays it); the words come after.
    const at = crashedAt.current
    window.setTimeout(() => {
      if (world.current.phase !== 'over' || crashedAt.current !== at) return
      setUi((u) => ({ ...u, settled: true }))
    }, PROMPT_MS)
  }

  function press() {
    const w = world.current
    const u = uiRef.current
    if (u.paused) {
      setUi((s) => ({ ...s, paused: false }))
      return
    }
    if (w.phase === 'ready') {
      start(w)
      input.current = { pressed: true, held: true, down: false }
      setUi((s) => ({ ...s, phase: 'run', settled: false, newBest: false }))
      return
    }
    if (w.phase === 'over') {
      if (performance.now() - crashedAt.current < REST_MS) return
      start(w)
      setUi((s) => ({ ...s, phase: 'run', settled: false, newBest: false }))
      return
    }
    input.current.pressed = true
    input.current.held = true
  }
  const release = () => {
    input.current.held = false
    input.current.down = false
  }

  // Pause when the tab hides, the window loses the front, or focus leaves.
  const pause = () => {
    if (world.current.phase === 'run') setUi((s) => (s.paused ? s : { ...s, paused: true }))
  }
  useEffect(() => {
    const onVis = () => document.hidden && pause()
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [])
  useEffect(() => {
    if (!active) {
      pause()
      return
    }
    // The window focuses its close button when it comes to the front; take
    // focus after that so Space plays instead of closing.
    const id = requestAnimationFrame(() => stage.current?.focus({ preventScroll: true }))
    return () => cancelAnimationFrame(id)
  }, [active])

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === 'ArrowDown' || e.key === 's') {
      e.preventDefault()
      e.stopPropagation()
      if (world.current.phase === 'run' && !uiRef.current.paused) input.current.down = true
      return
    }
    if (e.key !== ' ' && e.key !== 'ArrowUp' && e.key !== 'w' && e.key !== 'Enter') return
    e.preventDefault()
    e.stopPropagation()
    if (e.repeat) return
    press()
  }
  function onKeyUp(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === 'ArrowDown' || e.key === 's') {
      e.preventDefault()
      input.current.down = false
      return
    }
    if (e.key === ' ' || e.key === 'ArrowUp' || e.key === 'w' || e.key === 'Enter') {
      e.preventDefault()
      release()
    }
  }
  function onPointerDown(e: PointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return
    e.preventDefault()
    stage.current?.focus({ preventScroll: true })
    // On touch, holding the left side ducks; anywhere else jumps.
    const r = e.currentTarget.getBoundingClientRect()
    if (coarse && world.current.phase === 'run' && !uiRef.current.paused && e.clientX - r.left < r.width * 0.4) {
      input.current.down = true
      return
    }
    press()
  }

  const signedIn = useAccount().status === 'in'
  // Signing in can bring a better run from another device.
  useEffect(() => setUi((u) => ({ ...u, best: chompBest() })), [signedIn])
  const goal = GOALS.find((g) => g.need > ui.best)
  const verb = coarse ? 'Tap' : ui.focused ? 'Press Space' : 'Click'
  let title = ''
  let sub = ''
  if (ui.paused) {
    title = 'Paused'
    sub = `${verb} to carry on`
  } else if (ui.phase === 'ready') {
    title = `${verb} to run`
    sub = coarse ? 'Tap to jump. Hold the left side to duck' : 'Space or ↑ to jump, hold to go higher. ↓ to duck'
  } else if (ui.phase === 'over' && ui.settled) {
    title = ui.newBest ? 'New best' : 'Game over'
    sub = `${verb} to run again`
  }

  return (
    <div className="chomp">
      <div
        ref={stage}
        className={`chomp-stage is-${ui.phase}${ui.paused ? ' is-paused' : ''}`}
        tabIndex={0}
        role="application"
        aria-label="Chomp Run. Space or Up to jump, hold to jump higher, Down to duck."
        onKeyDown={onKeyDown}
        onKeyUp={onKeyUp}
        onPointerDown={onPointerDown}
        onPointerUp={release}
        onPointerCancel={release}
        onPointerLeave={release}
        onFocus={() => setUi((s) => ({ ...s, focused: true }))}
        onBlur={() => {
          release()
          pause()
          setUi((s) => ({ ...s, focused: false }))
        }}
        onContextMenu={(e) => e.preventDefault()}
      >
        <canvas ref={canvas} width={VIEW_W} height={VIEW_H} className="chomp-canvas" aria-hidden="true" />
        <div className="chomp-hud" aria-hidden="true">
          {ui.best > 0 ? (
            <span className="chomp-best">
              <span className="chomp-hud-k">HI</span> {pad(ui.best)}
            </span>
          ) : null}
          <span ref={scoreEl} className="chomp-score">
            00000
          </span>
        </div>
        {title || sub ? (
          <div className="chomp-prompt" aria-live="polite">
            {title ? <span className="chomp-prompt-title">{title}</span> : null}
            {sub ? <span className="chomp-prompt-sub">{sub}</span> : null}
            {goal && !ui.paused ? (
              <span className="chomp-prompt-sub">
                {goal.need.toLocaleString('en-GB')} unlocks the {goal.label}
                {signedIn ? '' : ' once you sign in'}
              </span>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  )
}
