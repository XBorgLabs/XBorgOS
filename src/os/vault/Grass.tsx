import { useEffect, useRef } from 'react'

// Touch grass: what someone gets for clicking 750 times without a break. A
// small lawn at dusk on the card, with a sign. The blades lean in the wind and
// bend out of the cursor's way. Still, it is one frame of the same lawn.

type Blade = { x: number; h: number; lean: number; w: number; row: number; shade: number; flower: boolean }

const ROWS = 3

function lawn(): Blade[] {
  // The same lawn every time: a card should not change when it is reopened.
  let seed = 7
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  return Array.from({ length: 210 }, (_, i) => {
    const row = Math.floor((i / 210) * ROWS)
    return { x: rnd() * 1.08 - 0.04, h: 0.17 + rnd() * 0.12 - row * 0.03, lean: (rnd() - 0.5) * 0.06, w: 0.011 + rnd() * 0.01, row, shade: rnd(), flower: row > 0 && rnd() > 0.955 }
  })
}

export default function Grass({ still }: { still: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current
    const g = canvas?.getContext('2d')
    if (!canvas || !g) return
    const blades = lawn()
    const bend = new Float32Array(blades.length)
    let mx = -9
    let my = -9
    let raf = 0
    let last = 0
    let W = 0
    let H = 0

    const sign = () => {
      const w = W * 0.31
      const h = W * 0.15
      g.save()
      g.translate(W * 0.76, H * 0.7)
      g.rotate(-0.07)
      g.fillStyle = '#4a3323'
      g.fillRect(-W * 0.013, 0, W * 0.026, H * 0.2)
      g.fillStyle = '#8a6240'
      g.beginPath()
      g.roundRect(-w / 2, -h / 2, w, h, W * 0.012)
      g.fill()
      g.fillStyle = '#fff3dc'
      g.font = `700 ${W * 0.047}px ui-rounded, system-ui, sans-serif`
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.fillText('PLEASE', 0, -h * 0.2)
      g.fillText('TOUCH', 0, h * 0.22)
      g.restore()
    }

    const draw = (t: number) => {
      const sky = g.createLinearGradient(0, 0, 0, H)
      sky.addColorStop(0, '#0b1226')
      sky.addColorStop(0.5, '#23385c')
      sky.addColorStop(0.78, '#7d6a78')
      sky.addColorStop(1, '#10240f')
      g.fillStyle = sky
      g.fillRect(0, 0, W, H)
      g.lineCap = 'round'
      let row = -1
      blades.forEach((b, i) => {
        if (b.row !== row) {
          row = b.row
          if (row === 1) sign()
        }
        const x = b.x * W
        const base = H * (0.94 + b.row * 0.045)
        // Mown short in front of the sign, so it can be read.
        const tall = b.h * H * (b.row > 0 && Math.abs(b.x - 0.76) < 0.19 ? 0.72 : 1)
        // Out of the cursor's way, and slowly back up again.
        const near = Math.max(0, 1 - Math.abs(mx - x) / (W * 0.2)) * (my > base - tall * 1.25 && my < H ? 1 : 0)
        const push = near * (x < mx ? -1 : 1) * W * 0.17
        bend[i] += (push - bend[i]) * (near ? 0.3 : 0.06)
        const wind = still ? 0 : (Math.sin(t / 900 + b.x * 5) + Math.sin(t / 370 + b.x * 13 + b.row) * 0.35) * W * 0.018
        const tipX = x + b.lean * W + wind + bend[i]
        const tipY = base - tall + Math.abs(bend[i]) * 0.55
        const light = 24 + b.row * 7 + b.shade * 10
        g.strokeStyle = `hsl(${98 + b.shade * 24} 48% ${light}%)`
        g.lineWidth = b.w * W
        g.beginPath()
        g.moveTo(x, base)
        g.quadraticCurveTo(x + b.lean * W * 0.2, base - tall * 0.6, tipX, tipY)
        g.stroke()
        if (b.flower) {
          g.fillStyle = '#fff'
          for (let p = 0; p < 5; p++) {
            const a = (p / 5) * Math.PI * 2
            g.beginPath()
            g.arc(tipX + Math.cos(a) * W * 0.013, tipY + Math.sin(a) * W * 0.013, W * 0.01, 0, 7)
            g.fill()
          }
          g.fillStyle = '#ffd24a'
          g.beginPath()
          g.arc(tipX, tipY, W * 0.009, 0, 7)
          g.fill()
        }
      })
    }

    const size = () => {
      const k = Math.min(2, window.devicePixelRatio || 1)
      W = canvas.width = Math.max(1, Math.round(canvas.clientWidth * k))
      H = canvas.height = Math.max(1, Math.round(canvas.clientHeight * k))
      draw(0)
    }
    const move = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect()
      mx = ((e.clientX - r.left) / r.width) * W
      my = ((e.clientY - r.top) / r.height) * H
    }
    const tick = (t: number) => {
      raf = requestAnimationFrame(tick)
      if (t - last < 30) return
      last = t
      draw(t)
    }
    const seen = new ResizeObserver(size)
    seen.observe(canvas)
    if (!still) {
      window.addEventListener('pointermove', move, { passive: true })
      raf = requestAnimationFrame(tick)
    }
    return () => {
      cancelAnimationFrame(raf)
      seen.disconnect()
      window.removeEventListener('pointermove', move)
    }
  }, [still])
  return <canvas ref={ref} style={{ display: 'block', width: '100%', height: '100%' }} />
}
