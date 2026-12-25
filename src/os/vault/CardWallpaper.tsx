import { useReducedMotion } from 'motion/react'
import { useEffect, useRef, type CSSProperties, type MutableRefObject, type ReactElement } from 'react'
import {
  GemSmoke,
  GodRays,
  LiquidMetal,
  MeshGradient,
  NeuroNoise,
  PulsingBorder,
  Swirl,
  Warp,
  gemSmokePresets,
  godRaysPresets,
  liquidMetalPresets,
  meshGradientPresets,
  neuroNoisePresets,
  pulsingBorderPresets,
  swirlPresets,
  warpPresets,
} from '@paper-design/shaders-react'
import BlackHole from './BlackHole'
import Grass from './Grass'
import type { BackgroundId } from './holder'

// The card's glass: one full-bleed animated wallpaper, made with Paper Shaders
// (Apache 2.0, https://shaders.paper.design). Each look starts from one of
// Paper's own presets and swaps in the finish's colours, so what ships is
// their tuned motion.
//
// In the forge the wallpaper fills from the bottom as the card is made
// (live.reveal), a band of light climbs it (live.wash) and the seal flashes
// (live.flash). Outside the forge live is unset and the glass is full.

export type FieldLive = { reveal: number; wash: number; flash: number }

// Gold leaf and Obsidian wear a sky of their own instead of a background.
export type Material = 'gold' | 'obsidian'
export function materialFor(finishId: string): Material | null {
  return finishId === 'gold' || finishId === 'obsidian' ? finishId : null
}

let gl2: boolean | null = null
export function webgl2Available() {
  if (gl2 === null) {
    try {
      gl2 = Boolean(document.createElement('canvas').getContext('webgl2'))
    } catch {
      gl2 = false
    }
  }
  return gl2
}

export type LookId = BackgroundId | 'eclipse' | 'horizon'

const INK = '#060608'

function rgb(hex: string) {
  const h = hex.replace('#', '')
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16))
}
function mix(a: string, b: string, t: number, alpha?: number) {
  const x = rgb(a)
  const y = rgb(b)
  const c = x.map((v, i) => Math.round(v + (y[i] - v) * t))
  const out = `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`
  return alpha === undefined ? out : `${out}${Math.round(alpha * 255).toString(16).padStart(2, '0')}`
}
// The finish's light, sunk towards the glass or lifted towards white.
const deep = (lit: string, k: number) => mix(INK, lit, k)
const pale = (lit: string, k: number) => mix(lit, '#ffffff', k)
const clear = (lit: string, a: number) => mix(lit, lit, 0, a)

function preset<T extends { name: string; params: object }>(list: readonly T[], name: string): T['params'] {
  return (list.find((p) => p.name === name) ?? list[0]).params
}

// hot is the staked share of the holder's weeks: it runs the highlights pale.
// finish is the finish wearing it, for looks that treat one finish as home.
type Paint = { lit: string; hot: number; speed: number; finish?: string }

const LOOKS: Record<LookId, (p: Paint) => ReactElement> = {
  mist: ({ lit, hot, speed }) => (
    <MeshGradient
      {...preset(meshGradientPresets, 'Purple')}
      colors={[deep(lit, 0.08), deep(lit, 0.42), lit, pale(lit, 0.25 + 0.4 * hot)]}
      distortion={0.9}
      swirl={0.55}
      speed={0.35 * speed}
    />
  ),
  chrome: ({ lit, speed }) => (
    <LiquidMetal
      {...preset(liquidMetalPresets, 'Backdrop')}
      colorBack={deep(lit, 0.3)}
      colorTint={pale(lit, 0.2)}
      repetition={4}
      shiftRed={0.1}
      shiftBlue={0.1}
      softness={0.45}
      distortion={0.2}
      contour={0.2}
      angle={70}
      speed={0.4 * speed}
    />
  ),
  warp: ({ lit, hot, speed }) => (
    <Warp {...preset(warpPresets, 'Default')} colors={[INK, lit, deep(lit, 0.12), pale(lit, 0.2 + 0.4 * hot)]} speed={0.5 * speed} />
  ),
  neural: ({ lit, hot, speed }) => (
    <NeuroNoise {...preset(neuroNoisePresets, 'Default')} colorFront={pale(lit, 0.55 + 0.35 * hot)} colorMid={lit} colorBack={INK} speed={0.7 * speed} />
  ),
  swirl: ({ lit, hot, speed }) => (
    <Swirl {...preset(swirlPresets, 'Candy')} colorBack={deep(lit, 0.1)} colors={[deep(lit, 0.45), lit, pale(lit, 0.35 + 0.35 * hot)]} speed={0.2 * speed} />
  ),
  plume: ({ lit, hot, speed }) => (
    <GemSmoke {...preset(gemSmokePresets, 'Fire')} colorBack={INK} colorInner={INK} colors={[lit, pale(lit, 0.5), pale(lit, 0.8 + 0.2 * hot)]} speed={0.6 * speed} />
  ),
  aurora: ({ lit, hot, speed }) => (
    <PulsingBorder
      {...preset(pulsingBorderPresets, 'Northern lights')}
      colors={[deep(lit, 0.45), deep(lit, 0.7), deep(lit, 0.35), lit, pale(lit, 0.2 + 0.4 * hot)]}
      colorBack={INK}
      intensity={0.22}
      bloom={0.35}
      smoke={0.45}
      speed={0.3 * speed}
    />
  ),
  rays: ({ lit, hot, speed }) => (
    <GodRays
      {...preset(godRaysPresets, 'Default')}
      colorBack={INK}
      colorBloom={deep(lit, 0.6)}
      colors={[clear(lit, 0.45), clear(lit, 0.9), pale(lit, 0.6 + 0.3 * hot), pale(lit, 0.25)]}
      speed={0.5 * speed}
    />
  ),
  // Gold leaf: a ring of light round the number, like the sun behind the moon.
  eclipse: ({ lit, hot, speed }) => (
    <PulsingBorder
      {...preset(pulsingBorderPresets, 'Circle')}
      colors={[lit, pale(lit, 0.4 + 0.4 * hot), deep(lit, 0.6)]}
      colorBack={INK}
      scale={0.74}
      intensity={0.45}
      bloom={0.75}
      speed={0.5 * speed}
    />
  ),
  // Obsidian: a black hole, ray traced (BlackHole.tsx). On Obsidian its light
  // is the true colour of the disk; other finishes tint it to their own.
  horizon: ({ lit, speed, finish }) => <BlackHole tint={lit} tintK={finish === 'obsidian' ? 0 : 0.62} still={speed === 0} />,
  grass: ({ speed }) => <Grass still={speed === 0} />,
}

export default function CardWallpaper({
  look,
  lit,
  finish,
  count,
  staked,
  live,
}: {
  look: LookId
  lit: string
  finish?: string
  count: number
  staked: number
  live?: MutableRefObject<FieldLive>
}) {
  const reduce = useReducedMotion()
  const root = useRef<HTMLDivElement>(null)

  // The forge writes live every frame; mirror it into CSS variables.
  useEffect(() => {
    const el = root.current
    if (!el || !live) return
    let handle = 0
    const tick = () => {
      const lv = live.current
      el.style.setProperty('--fill', lv.reveal.toFixed(3))
      el.style.setProperty('--wash', lv.wash.toFixed(3))
      el.style.setProperty('--flash', lv.flash.toFixed(3))
      handle = requestAnimationFrame(tick)
    }
    tick()
    return () => cancelAnimationFrame(handle)
  }, [live])

  const hot = count > 0 ? Math.min(1, staked / count) : 0
  // Without WebGL2 the glass is a still wash of the finish's light.
  const paint = webgl2Available() ? (LOOKS[look] ?? LOOKS.mist)({ lit, hot, speed: reduce ? 0 : 1, finish }) : null

  return (
    <div
      ref={root}
      className="cw"
      style={{ '--cw-lit': lit } as CSSProperties}
      data-live={live ? '' : undefined}
      aria-hidden="true"
    >
      {/* Keyed so a new look gets a fresh canvas rather than the last one's. */}
      <div key={look} className={`cw-paint${paint ? '' : ' cw-still'}`}>
        {paint}
      </div>
      {live ? (
        <>
          <span className="cw-band" />
          <span className="cw-flash" />
        </>
      ) : null}
    </div>
  )
}
