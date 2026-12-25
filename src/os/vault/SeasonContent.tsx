import { useReducedMotion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { SEASON, equip, finish, skipAhead, standing, useBattlepassProgress, useHolderState } from './holder'

// Season 20: thirty gates that fill from days held. Nothing to press, nothing
// to keep up with; the strip moves on its own. Drawn with the same Bayer
// dither as the card so the two read as one system. In the SDK this is a
// battlepass whose tiers are check level quests.

const GATE_W = 6
const GAP = 2
const CW = SEASON.gates * (GATE_W + GAP) - GAP
const CH = 34
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5]
const MARKS = new Set(SEASON.marks.map((m) => m.gate))

function GateStrip({ value, lit, onHover }: { value: number; lit: string; onHover: (gate: number | null) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const reduce = useReducedMotion()
  const shown = useRef(reduce ? value : 0)
  const target = useRef(value)
  target.current = value

  useEffect(() => {
    const ctx = canvas.current?.getContext('2d')
    if (!ctx) return
    const img = ctx.createImageData(CW, CH)
    const d = img.data
    const R0 = parseInt(lit.slice(1, 3), 16)
    const G0 = parseInt(lit.slice(3, 5), 16)
    const B0 = parseInt(lit.slice(5, 7), 16)
    let raf = 0
    let last = performance.now()
    const draw = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      const goal = target.current
      if (reduce) shown.current = goal
      else {
        const step = Math.max(0.6, Math.abs(goal - shown.current) * 2.2) * dt
        shown.current = goal > shown.current ? Math.min(goal, shown.current + step) : Math.max(goal, shown.current - step)
      }
      const v = shown.current
      const full = Math.floor(v)
      const part = v - full
      for (let y = 0; y < CH; y++)
        for (let x = 0; x < CW; x++) {
          const g = Math.floor(x / (GATE_W + GAP))
          const inGap = x % (GATE_W + GAP) >= GATE_W
          const top = y < 4
          let lvl = 0
          if (!inGap) {
            if (top) lvl = MARKS.has(g + 1) ? (g < full ? 1.6 : 0.5) : 0
            else if (g < full) lvl = 1
            else if (g === full && part > 0) {
              const fillY = CH - part * (CH - 5)
              lvl = Math.max(0.05, Math.min(1, (y - fillY) / 5 + 0.5))
            } else lvl = 0.05
          }
          const th = (BAYER[(y & 3) * 4 + (x & 3)] + 0.5) / 16
          const o = (y * CW + x) * 4
          if (lvl > 1.25 + th) {
            d[o] = 245
            d[o + 1] = 244
            d[o + 2] = 255
            d[o + 3] = 255
          } else if (lvl > th) {
            d[o] = R0
            d[o + 1] = G0
            d[o + 2] = B0
            d[o + 3] = 255
          } else d[o + 3] = 0
        }
      ctx.putImageData(img, 0, 0)
      if (Math.abs(shown.current - target.current) > 1e-4) raf = requestAnimationFrame(draw)
      else raf = 0
    }
    raf = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(raf)
  }, [value, lit, reduce])

  return (
    <canvas
      ref={canvas}
      className="vs-strip"
      width={CW}
      height={CH}
      aria-hidden="true"
      onPointerMove={(e) => {
        const r = e.currentTarget.getBoundingClientRect()
        const g = Math.floor(((e.clientX - r.left) / r.width) * SEASON.gates)
        onHover(Math.min(SEASON.gates, Math.max(1, g + 1)))
      }}
      onPointerLeave={() => onHover(null)}
    />
  )
}

export default function SeasonContent({ onVault }: { onVault: () => void }) {
  const s = useHolderState()
  const st = standing(s)
  const { data } = useBattlepassProgress()
  const [hover, setHover] = useState<number | null>(null)
  const lit = finish('season20').lit
  const value = data.active ? data.gate + data.progress : 0
  const done = data.gate >= SEASON.gates
  const mark = hover ? SEASON.marks.find((m) => m.gate === hover) : null

  return (
    <div className="vs">
      <div className="vs-top">
        <div>
          <p className="vv-k">{SEASON.name}</p>
          <p className="vs-big">
            Gate {data.gate} <span>of {SEASON.gates}</span>
          </p>
        </div>
        <p className="vs-next">
          {!data.active
            ? 'Starts when you hold XBG'
            : done
              ? 'Season complete'
              : `Next gate in ${data.daysToGate} ${data.daysToGate === 1 ? 'day' : 'days'}`}
          <span>Fills from days held</span>
        </p>
      </div>

      <div className="vs-strip-wrap">
        <GateStrip value={value} lit={lit} onHover={setHover} />
        <p className="vs-readout" aria-hidden="true">
          {hover ? (
            <>
              <span>Gate {hover}</span>
              {mark ? <span className="vs-readout-mark">{mark.label}</span> : null}
              <span className="vs-readout-state">{hover <= data.gate ? 'Reached' : hover === data.gate + 1 && data.active ? `${Math.round(data.progress * 100)}%` : ''}</span>
            </>
          ) : (
            <span className="vs-scale">
              {[1, 10, 20, 30].map((g) => (
                <span key={g} style={{ left: `${((g - 0.5) / SEASON.gates) * 100}%` }}>
                  {g}
                </span>
              ))}
            </span>
          )}
        </p>
      </div>

      <ol className="vs-marks">
        {SEASON.marks.map((m) => {
          const got = data.gate >= m.gate
          return (
            <li key={m.gate} className={got ? 'is-got' : undefined}>
              <span className="vs-mark-gate">Gate {m.gate}</span>
              <span className="vs-mark-label">{m.label}</span>
              <span className="vs-mark-state">{got ? 'Received' : ''}</span>
            </li>
          )
        })}
      </ol>

      {done && st.looks.season20.owned ? (
        <div className="vs-unlock">
          <span>Season 20 finish unlocked</span>
          <button
            type="button"
            className="vv-primary vv-primary-sm"
            onClick={() => {
              equip('season20')
              onVault()
            }}
          >
            {s.equipped === 'season20' ? 'Open the Vault' : 'Wear it'}
          </button>
        </div>
      ) : null}

      {data.active && !done ? (
        <div className="vs-demo">
          <span className="vs-demo-tag">Demo</span>
          <button type="button" className="vv-ghost" onClick={() => skipAhead(SEASON.daysPerGate)}>
            Let {SEASON.daysPerGate} days pass
          </button>
        </div>
      ) : null}
    </div>
  )
}
