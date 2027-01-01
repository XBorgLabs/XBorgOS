import { useEffect, useId, useRef, type ReactElement, type RefObject } from 'react'
import type { EffectId } from './holder'

// Effects that change the card body. Each one has a driver that runs while
// it is chosen; some also have an SVG filter, the standard way to distort
// live HTML.
//
// Glitch: one scan line runs down the picture and slices of it slip as the line
//   passes. An SVG filter on .hc-glass (--fxs), so the card itself stays solid
//   and keeps its depth, and on only while it runs, so an idle card costs nothing.
// Hologram: a holographic foil in CSS (.fx-holo), after the React Bits
//   ProfileCard foil (MIT + Commons Clause): a rainbow, diagonal light bars and
//   a falloff blended together and colour dodged onto the card, moved by the
//   pointer through a spring, drifting on its own when no one is pointing.
// CRT: an overlay on the glass (.fx-crt: scan lines, grille, vignette,
//   roll, flicker) with a light phosphor glow (an SVG filter on .hc-glass
//   via --fxs).

export type Fx = Exclude<EffectId, 'still'>

type Driver = (svg: SVGSVGElement, host: HTMLElement, url: string) => () => void

const rand = (a: number, b: number) => a + Math.random() * (b - a)
const q = (svg: SVGSVGElement, k: string) => svg.querySelector(`[data-k="${k}"]`) as SVGElement
const attr = (el: SVGElement, name: string, v: number | string) => el.setAttribute(name, typeof v === 'number' ? String(Math.round(v * 100) / 100) : v)

function loop(step: (t: number, dt: number) => void) {
  let raf = 0
  const t0 = performance.now()
  let last = t0
  const tick = (now: number) => {
    step((now - t0) / 1000, Math.min(0.05, (now - last) / 1000))
    last = now
    raf = requestAnimationFrame(tick)
  }
  raf = requestAnimationFrame(tick)
  return () => cancelAnimationFrame(raf)
}

// How the slices fall, by hand so that each run looks meant: where down the
// picture, how tall, how far across (all as parts of the card) and for how long.
type Slice = [y: number, h: number, dx: number, ms: number]
const RUNS: Slice[][] = [
  [[0.1, 0.055, 0.03, 190], [0.175, 0.012, -0.055, 130], [0.43, 0.085, -0.022, 230], [0.535, 0.016, 0.05, 140], [0.8, 0.04, 0.028, 190]],
  [[0.06, 0.014, 0.05, 130], [0.27, 0.07, -0.026, 220], [0.36, 0.02, 0.045, 150], [0.62, 0.1, 0.02, 240], [0.9, 0.014, -0.05, 130]],
  [[0.18, 0.09, 0.022, 230], [0.3, 0.014, -0.05, 140], [0.52, 0.03, 0.036, 180], [0.7, 0.014, -0.055, 130], [0.76, 0.07, -0.024, 210]],
]
const SWEEP_MS = 560
const RUN_MS = 820
// Parked out of sight, which is how a slice is switched off.
const AWAY = 3

const RGB_SPLIT = (from: string, r: string, b: string) => (
  <>
    <feColorMatrix in={from} type="matrix" values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0" result="ch-r" />
    <feOffset data-k={r} in="ch-r" dx="0" dy="0" result="ch-r2" />
    <feColorMatrix in={from} type="matrix" values="0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0" result="ch-g" />
    <feColorMatrix in={from} type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0" result="ch-b" />
    <feOffset data-k={b} in="ch-b" dx="0" dy="0" result="ch-b2" />
    <feBlend in="ch-r2" in2="ch-g" mode="screen" result="ch-rg" />
    <feBlend in="ch-rg" in2="ch-b2" mode="screen" result="split" />
  </>
)

const FILTERS: Record<Fx, ((id: string) => ReactElement) | null> = {
  // Sized as parts of the card, so it is the same at every scale. The slices lie
  // over the picture rather than cut it, so nothing shows through behind them.
  glitch: (id) => (
    <filter id={id} x="0" y="0" width="1" height="1" primitiveUnits="objectBoundingBox" colorInterpolationFilters="sRGB">
      {RGB_SPLIT('SourceGraphic', 'r', 'b')}
      {RUNS[0].map((_, i) => (
        <feOffset key={i} data-k={`s${i}`} in="split" x="0" y={AWAY} width="1" height="0.01" dx="0" dy="0" result={`s${i}`} />
      ))}
      <feFlood data-k="line" x="0" y={AWAY} width="1" height="0.005" floodColor="#c9bfff" floodOpacity="0.9" result="line" />
      <feMerge>
        <feMergeNode in="SourceGraphic" />
        {RUNS[0].map((_, i) => (
          <feMergeNode key={i} in={`s${i}`} />
        ))}
        <feMergeNode in="line" />
      </feMerge>
    </filter>
  ),

  hologram: null,

  // The guns sit a hair out of register and the phosphor glows round
  // anything bright. The glass stays flat.
  crt: (id) => (
    <filter id={id} x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
      {RGB_SPLIT('SourceGraphic', 'r', 'b')}
      <feGaussianBlur in="split" stdDeviation="2.4" result="glow" />
      <feComponentTransfer in="glow" result="glow2">
        <feFuncA type="linear" slope="0.55" />
      </feComponentTransfer>
      <feBlend in="glow2" in2="split" mode="screen" />
    </filter>
  ),
}

const DRIVERS: Record<Fx, Driver> = {
  glitch(svg, host, url) {
    const put = (el: SVGElement, name: string, v: number) => el.setAttribute(name, v.toFixed(4))
    const slices = RUNS[0].map((_, i) => q(svg, `s${i}`))
    const line = q(svg, 'line')
    const [r, b] = [q(svg, 'r'), q(svg, 'b')]
    let run: Slice[] | null = null
    let side = 1
    let began = 0
    let last = -1
    // Soon after it is chosen, so it shows straight away.
    let next = performance.now() + 350
    const enter = () => {
      if (!run && performance.now() - began > RUN_MS + 500) next = 0
    }
    host.addEventListener('pointerenter', enter)
    const stop = loop(() => {
      const now = performance.now()
      if (!run) {
        if (now < next) return
        last = (last + 1 + Math.floor(Math.random() * (RUNS.length - 1))) % RUNS.length
        run = RUNS[last]
        side = Math.random() < 0.5 ? -1 : 1
        began = now
        host.style.setProperty('--fxs', url)
      }
      const t = now - began
      if (t >= RUN_MS) {
        run = null
        next = now + rand(5500, 8500)
        host.style.setProperty('--fxs', 'none')
        return
      }
      const k = t / SWEEP_MS
      put(line, 'y', k < 1 ? k * 1.02 - 0.01 : AWAY)
      // The colours part as it starts and close again by the end.
      const apart = 0.007 * Math.min(1, t / 60) * Math.max(0, 1 - t / RUN_MS) ** 0.6
      put(r, 'dx', -apart)
      put(b, 'dx', apart)
      run.forEach(([y, h, dx, ms], i) => {
        // Knocked out as the line reaches it, held, then pulled back in.
        const u = (t - y * SWEEP_MS) / ms
        const on = u >= 0 && u < 1
        put(slices[i], 'y', on ? y : AWAY)
        if (!on) return
        put(slices[i], 'height', h)
        put(slices[i], 'dx', side * dx * (u < 0.45 ? 1 : (1 - (u - 0.45) / 0.55) ** 3))
      })
    })
    return () => {
      stop()
      host.removeEventListener('pointerenter', enter)
      host.style.removeProperty('--fxs')
    }
  },

  // The foil follows the pointer on a spring (stiffness 120, damping 16, the
  // ProfileCard's numbers). With no pointer it drifts on a slow figure of
  // eight at lower strength; it opens with one swing in from the top right.
  hologram(_svg, host) {
    const aim = { x: 0, y: 0, on: false }
    const pos = { x: 0.62, y: -0.55, vx: 0, vy: 0 }
    let light = 1
    const move = (e: PointerEvent) => {
      const r = host.getBoundingClientRect()
      aim.x = Math.max(-1, Math.min(1, ((e.clientX - r.left) / r.width) * 2 - 1))
      aim.y = Math.max(-1, Math.min(1, ((e.clientY - r.top) / r.height) * 2 - 1))
      aim.on = true
    }
    const leave = () => {
      aim.on = false
    }
    host.addEventListener('pointermove', move)
    host.addEventListener('pointerleave', leave)
    const set = (k: string, v: string) => host.style.setProperty(k, v)
    const stop = loop((t, dt) => {
      const tx = aim.on ? aim.x : 0.7 * Math.sin(t * 0.42)
      const ty = aim.on ? aim.y : 0.55 * Math.sin(t * 0.31 + 1.1)
      for (let s = dt; s > 0; s -= 1 / 120) {
        const h = Math.min(s, 1 / 120)
        pos.vx += (120 * (tx - pos.x) - 16 * pos.vx) * h
        pos.vy += (120 * (ty - pos.y) - 16 * pos.vy) * h
        pos.x += pos.vx * h
        pos.y += pos.vy * h
      }
      const target = aim.on ? 1 : 0.6
      light += (target - light) * (1 - Math.exp(-dt / (target > light ? 0.18 : 0.45)))
      set('--hx', `${(50 + pos.x * 15).toFixed(2)}%`)
      set('--hy', `${(50 + pos.y * 15).toFixed(2)}%`)
      set('--lx', `${((pos.x + 1) * 50).toFixed(2)}%`)
      set('--ly', `${((pos.y + 1) * 50).toFixed(2)}%`)
      set('--ha', light.toFixed(3))
    })
    return () => {
      stop()
      host.removeEventListener('pointermove', move)
      host.removeEventListener('pointerleave', leave)
      for (const k of ['--hx', '--hy', '--lx', '--ly', '--ha']) host.style.removeProperty(k)
    }
  },

  crt(svg, host, url) {
    attr(q(svg, 'r'), 'dx', -0.6)
    attr(q(svg, 'b'), 'dx', 0.6)
    host.style.setProperty('--fxs', url)
    return () => host.style.removeProperty('--fxs')
  },
}

export default function CardEffect({ effect, host }: { effect: Fx; host: RefObject<HTMLElement | null> }) {
  const id = `fx${useId().replace(/[^a-zA-Z0-9]/g, '')}`
  const svg = useRef<SVGSVGElement>(null)
  const filter = FILTERS[effect]

  useEffect(() => {
    const s = svg.current
    const h = host.current
    if (!s || !h) return
    const stop = DRIVERS[effect](s, h, `url(#${id})`)
    return stop
  }, [effect, id, host])

  return (
    <svg ref={svg} className="fx-defs" width="0" height="0" aria-hidden="true" focusable="false">
      {/* Keyed so a new effect starts from fresh nodes, not ones the last loop moved. */}
      <defs key={effect}>{filter ? filter(id) : null}</defs>
    </svg>
  )
}
