import { useEffect, useId, useRef, type ReactElement, type RefObject } from 'react'
import type { EffectId } from './holder'

// Effects that change the card body. Each one has a driver that runs while
// it is chosen; some also have an SVG filter, the standard way to distort
// live HTML.
//
// Glitch: an SVG filter on the whole card (--fx on .hc-tilt), on only during
//   its bursts, so an idle card costs nothing.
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
const pick = <T,>(xs: T[]) => xs[Math.floor(Math.random() * xs.length)]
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

type Step = { ms: number; apply: () => void }

// Quiet, then a short run of steps, then quiet again. The first burst comes
// soon after the effect is chosen so it shows straight away.
function bursts(host: HTMLElement, url: string, idle: [number, number], make: () => Step[], rest: () => void) {
  let next = performance.now() + 500
  let steps: Step[] = []
  let i = 0
  let until = 0
  host.style.setProperty('--fx', 'none')
  return loop(() => {
    const now = performance.now()
    if (steps.length) {
      if (now < until) return
      i += 1
      if (i < steps.length) {
        steps[i].apply()
        until = now + steps[i].ms
        return
      }
      steps = []
      rest()
      host.style.setProperty('--fx', 'none')
      next = now + rand(idle[0], idle[1])
    } else if (now >= next) {
      steps = make()
      i = 0
      steps[0].apply()
      until = now + steps[0].ms
      host.style.setProperty('--fx', url)
    }
  })
}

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
  // Now and then a brief slip of signal: a few rows shift a hair sideways and
  // the colour channels part by a pixel, then it is clean again.
  glitch: (id) => (
    <filter id={id} x="-14%" y="-4%" width="128%" height="108%" colorInterpolationFilters="sRGB">
      <feOffset data-k="jolt" in="SourceGraphic" dx="0" dy="0" result="s" />
      <feTurbulence data-k="bands" type="fractalNoise" baseFrequency="0 0.05" numOctaves={1} seed={1} result="n" />
      <feComponentTransfer in="n" result="cut">
        <feFuncR data-k="table" type="discrete" tableValues="0.5" />
        <feFuncG type="discrete" tableValues="0.5" />
        <feFuncA type="discrete" tableValues="1" />
      </feComponentTransfer>
      <feDisplacementMap data-k="tear" in="s" in2="cut" scale="0" xChannelSelector="R" yChannelSelector="G" result="torn" />
      {RGB_SPLIT('torn', 'r', 'b')}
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
    const jolt = q(svg, 'jolt')
    const bands = q(svg, 'bands')
    const table = q(svg, 'table')
    const tear = q(svg, 'tear')
    const r = q(svg, 'r')
    const b = q(svg, 'b')
    // Mostly 0.5 (no shift); a few rows slip a little either way. Kept
    // small on purpose: a flicker of signal, not a breakdown.
    const cuts = () =>
      Array.from({ length: 14 }, () => (Math.random() < 0.84 ? 0.5 : pick([0.32, 0.42, 0.58, 0.68]))).join(' ')
    const step = (big: boolean): Step => ({
      ms: rand(40, 85),
      apply() {
        attr(bands, 'seed', Math.floor(rand(1, 900)))
        attr(bands, 'baseFrequency', `0 ${rand(0.02, 0.06).toFixed(3)}`)
        attr(table, 'tableValues', cuts())
        attr(tear, 'scale', big ? rand(10, 16) : rand(3, 8))
        const s = rand(0.5, big ? 1.6 : 1.1)
        attr(r, 'dx', -s)
        attr(b, 'dx', s)
        attr(jolt, 'dx', Math.random() < 0.1 ? rand(-1, 1) : 0)
      },
    })
    return bursts(
      host,
      url,
      [5200, 11000],
      () => Array.from({ length: Math.floor(rand(1, 3.6)) }, (_, i) => step(i === 1 && Math.random() < 0.2)),
      () => {
        attr(tear, 'scale', 0)
        attr(r, 'dx', 0)
        attr(b, 'dx', 0)
        attr(jolt, 'dx', 0)
      },
    )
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
    return () => {
      stop()
      h.style.removeProperty('--fx')
    }
  }, [effect, id, host])

  return (
    <svg ref={svg} className="fx-defs" width="0" height="0" aria-hidden="true" focusable="false">
      {/* Keyed so a new effect starts from fresh nodes, not ones the last loop moved. */}
      <defs key={effect}>{filter ? filter(id) : null}</defs>
    </svg>
  )
}
