import { useEffect, useRef } from 'react'
import type { Material } from './CardWallpaper'

// What the top tiers give off past the frame. A plain 2D canvas larger than
// the card, behind it: Gold leaf sheds embers off its top edge into the
// desktop; Obsidian keeps a few slow stars in orbit round the card. The card
// occupies the middle of the canvas, so anything inside it is hidden.

type Mote = { x: number; y: number; vx: number; vy: number; life: number; age: number; size: number; ph: number }

function reduced() {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
}

export default function MaterialAura({ material }: { material: Material }) {
  const canvas = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const cv = canvas.current
    const ctx = cv?.getContext('2d')
    if (!cv || !ctx || reduced()) return
    let handle = 0
    let alive = true
    let last = performance.now()
    let seed = 0x51ed27
    const rnd = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0
      return seed / 4294967296
    }
    const motes: Mote[] = []
    const sprite = document.createElement('canvas')
    sprite.width = sprite.height = 32
    const sg = sprite.getContext('2d')!
    const grad = sg.createRadialGradient(16, 16, 0, 16, 16, 16)
    if (material === 'gold') {
      grad.addColorStop(0, 'rgba(255,246,220,1)')
      grad.addColorStop(0.18, 'rgba(236,201,106,0.9)')
      grad.addColorStop(0.5, 'rgba(200,120,40,0.25)')
    } else {
      grad.addColorStop(0, 'rgba(255,255,255,1)')
      grad.addColorStop(0.2, 'rgba(201,194,255,0.85)')
      grad.addColorStop(0.55, 'rgba(133,114,252,0.2)')
    }
    grad.addColorStop(1, 'rgba(0,0,0,0)')
    sg.fillStyle = grad
    sg.fillRect(0, 0, 32, 32)

    // The card's box inside the canvas, as fractions (see .hc-aura in vault.css).
    const box = { l: 0.25, r: 0.75, t: 0.267, b: 0.933 }

    const spawn = (w: number, h: number): Mote => {
      if (material === 'gold') {
        const fromSide = rnd() < 0.3
        const x = fromSide ? (rnd() < 0.5 ? box.l : box.r) * w : (box.l + 0.04 + rnd() * (box.r - box.l - 0.08)) * w
        const y = fromSide ? (box.t + rnd() * 0.3) * h : box.t * h + 6
        return { x, y, vx: (rnd() - 0.5) * 8, vy: -(10 + rnd() * 22), life: 3 + rnd() * 4, age: 0, size: 3 + rnd() * 4, ph: rnd() * 6.28 }
      }
      return { x: 0, y: 0, vx: 0, vy: 0, life: 9 + rnd() * 8, age: rnd() * 6, size: 3 + rnd() * 5, ph: rnd() * 6.28 }
    }

    const draw = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      const w = Math.round(cv.clientWidth * dpr)
      const h = Math.round(cv.clientHeight * dpr)
      if (cv.width !== w || cv.height !== h) {
        cv.width = w
        cv.height = h
      }
      ctx.clearRect(0, 0, w, h)
      ctx.globalCompositeOperation = 'lighter'
      const want = material === 'gold' ? 34 : 22
      while (motes.length < want) motes.push(spawn(w, h))
      const t = now / 1000
      for (let i = motes.length - 1; i >= 0; i--) {
        const m = motes[i]
        m.age += dt
        if (m.age > m.life) {
          motes[i] = spawn(w, h)
          continue
        }
        let a: number
        let x: number
        let y: number
        if (material === 'gold') {
          m.vx += Math.sin(t * 1.3 + m.ph) * 6 * dt
          m.x += m.vx * dt * dpr
          m.y += m.vy * dt * dpr
          x = m.x
          y = m.y
          const k = m.age / m.life
          a = Math.min(1, m.age * 2) * (1 - k) * (0.55 + 0.45 * Math.sin(t * 7 + m.ph * 9))
        } else {
          // A loose ring round the card, turning slowly, each star breathing.
          const ang = m.ph + t * 0.05 * (i % 2 ? 1 : -0.7)
          // Close to the card: a frame's width or two outside its edge.
          const rx = 0.285 + (i % 5) * 0.012
          const ry = 0.365 + (i % 3) * 0.012
          x = (0.5 + Math.cos(ang) * rx) * w
          y = (0.6 + Math.sin(ang) * ry) * h
          const k = m.age / m.life
          a = Math.sin(Math.PI * k) * (0.5 + 0.5 * Math.sin(t * 0.9 + m.ph * 7))
        }
        const s = m.size * dpr
        ctx.globalAlpha = Math.max(0, a)
        ctx.drawImage(sprite, x - s, y - s, s * 2, s * 2)
      }
      ctx.globalAlpha = 1
    }

    const loop = () => {
      if (!alive) return
      if (!document.hidden) draw(performance.now())
      handle = requestAnimationFrame(loop)
    }
    loop()
    return () => {
      alive = false
      cancelAnimationFrame(handle)
    }
  }, [material])

  return <canvas ref={canvas} className={`hc-aura hc-aura-${material}`} aria-hidden="true" />
}
