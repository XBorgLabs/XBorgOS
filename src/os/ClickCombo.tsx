import { useEffect, useRef } from 'react'
import { useReducedMotion } from 'motion/react'
import './clickCombo.css'

// Clicking fast on nothing in particular earns a call beside the cursor, as in
// an arena game: Double kill, Triple kill and up. Each step glows a little
// more and throws a few more sparks. Quiet until the fifth quick click, silent
// always, and it never counts clicks that were meant for something.

const STEPS = [
  { at: 5, say: 'Double kill' },
  { at: 9, say: 'Triple kill' },
  { at: 14, say: 'Quadra kill' },
  { at: 20, say: 'Penta kill' },
  { at: 30, say: 'Unstoppable' },
  { at: 45, say: 'Godlike' },
]
// Clicks further apart than this start again.
const GAP_MS = 380
const LINGER_MS = 900
const MEANT = 'a, button, input, textarea, select, label, canvas, iframe, [role="button"], [role="option"], [role="application"], [role="slider"], .vforge'

export default function ClickCombo() {
  const root = useRef<HTMLDivElement>(null)
  const word = useRef<HTMLSpanElement>(null)
  const reduce = useReducedMotion()

  useEffect(() => {
    const el = root.current!
    const text = word.current!
    let count = 0
    let last = 0
    let step = -1
    let hide = 0

    const place = (e: PointerEvent) => {
      if (step < 0) return
      // Right of the cursor's body, or left of it near the screen's edge.
      el.style.transform = `translate3d(${e.clientX}px, ${e.clientY}px, 0)`
      el.classList.toggle('is-left', e.clientX > window.innerWidth - 220)
    }
    const end = () => {
      count = 0
      step = -1
      el.classList.remove('is-on')
    }
    const sparks = (power: number) => {
      const many = 2 + power * 2
      for (let i = 0; i < many; i++) {
        const s = document.createElement('span')
        s.className = 'combo-spark'
        const a = Math.random() * Math.PI * 2
        const far = 22 + power * 7 + Math.random() * 16
        el.append(s)
        const x = Math.cos(a) * far
        const y = Math.sin(a) * far
        s.animate(
          [
            { transform: `translate(${x * 0.3}px, ${y * 0.3}px) scale(1)`, opacity: 0.9 },
            { transform: `translate(${x}px, ${y + 8}px) scale(0)`, opacity: 0 },
          ],
          { duration: 380 + power * 40, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' },
        ).onfinish = () => s.remove()
      }
    }
    const onDown = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || e.button !== 0) return
      if (e.target instanceof Element && e.target.closest(MEANT)) return end()
      count = e.timeStamp - last < GAP_MS ? count + 1 : 1
      last = e.timeStamp
      const now = STEPS.filter((s) => count >= s.at).length - 1
      if (now < 0) {
        step = -1
        el.classList.remove('is-on')
        return
      }
      const up = now !== step
      step = now
      place(e)
      window.clearTimeout(hide)
      hide = window.setTimeout(end, LINGER_MS)
      el.dataset.step = String(step)
      text.textContent = STEPS[step].say
      el.classList.add('is-on')
      if (reduce) return
      sparks(step + 1)
      text.getAnimations().forEach((a) => a.cancel())
      text.animate([{ scale: up ? 1.35 + step * 0.05 : 1.05 + step * 0.012 }, { scale: 1 }], { duration: up ? 420 : 180, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' })
    }
    window.addEventListener('pointerdown', onDown, { passive: true })
    window.addEventListener('pointermove', place, { passive: true })
    return () => {
      window.clearTimeout(hide)
      window.removeEventListener('pointerdown', onDown)
      window.removeEventListener('pointermove', place)
    }
  }, [reduce])

  return (
    <div ref={root} className="combo" aria-hidden="true">
      <span ref={word} className="combo-word" />
    </div>
  )
}
