import { useEffect, useRef } from 'react'
import { useReducedMotion } from 'motion/react'
import { useAccount } from './fanbase/account'
import { track } from './vault/quests'
import './clickCombo.css'

// Clicking fast anywhere on the screen earns a call beside the cursor, as in an
// arena game: Double kill, Triple kill and up. Each step glows a little more and
// throws a few more sparks. Quiet until the fifth quick click, and always silent.

// Close together at first, so the next is always worth a few more clicks, then
// each about half as far again. `power` sets the sparks and the shake; clickCombo.css gives each its colour.
// Past the top it gives up on the arena voice, and each line is further off.
// `hit` is the size a click knocks it to, for the ones that give way instead of
// jumping; how each of those moves is in clickCombo.css.
const STEPS: { at: number; say: string; power: number; hit?: number }[] = [
  { at: 5, say: 'Double kill', power: 1 },
  { at: 8, say: 'Triple kill', power: 2 },
  { at: 12, say: 'Quadra kill', power: 3 },
  { at: 18, say: 'Penta kill', power: 4 },
  { at: 27, say: 'Unstoppable', power: 5 },
  { at: 40, say: 'Godlike', power: 6 },
  { at: 60, say: 'Beyond godlike', power: 8 },
  { at: 90, say: '...ok', power: 1, hit: 0.9 },
  { at: 135, say: 'this isn\'t even a button', power: 1, hit: 0.88 },
  { at: 200, say: 'the mouse has a family', power: 2 },
  { at: 290, say: 'HR would like a word', power: 1 },
  { at: 400, say: 'we ran out of words at 60', power: 1 },
  { at: 550, say: 'fine. you win. go outside.', power: 9 },
  // The last one hands over the Touch grass background, to anyone signed in.
  { at: 750, say: 'ok. we brought outside to you.', power: 10 },
]
// Each single click counts as one, at an easy pace. Clicks further apart than
// this start again.
const GAP_MS = 700
const LINGER_MS = 1000
// Typing, the game and making a card are left alone. Everywhere else counts.
const LEAVE = 'input, textarea, select, [contenteditable="true"], .chomp-canvas, [role="application"], .vforge'

export default function ClickCombo() {
  const root = useRef<HTMLDivElement>(null)
  const word = useRef<HTMLSpanElement>(null)
  const reduce = useReducedMotion()
  const signedIn = useRef(false)
  signedIn.current = Boolean(useAccount().me)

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
      el.classList.toggle('is-left', e.clientX > window.innerWidth - 480)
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
      if (e.target instanceof Element && e.target.closest(LEAVE)) return end()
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
      const final = step === STEPS.length - 1
      text.textContent = final && !signedIn.current ? 'outside is ready. sign in to get it.' : STEPS[step].say
      if (final && up) track('clicks:all')
      el.classList.add('is-on')
      if (reduce) return
      const { power, hit } = STEPS[step]
      if (power) sparks(power)
      text.getAnimations().forEach((a) => a instanceof CSSAnimation || a.cancel())
      const from = up ? 1.5 + power * 0.05 : (hit ?? 1 + power * 0.02)
      // Each click knocks it about, harder the higher it gets.
      const knock = Array.from({ length: 5 }, (_, i) => {
        const left = power * 1.3 * (1 - i / 5)
        return { translate: `${(Math.random() * 2 - 1) * left}px ${(Math.random() * 2 - 1) * left}px`, rotate: `${(Math.random() * 2 - 1) * left * 0.7}deg` }
      })
      text.animate([{ scale: from }, { scale: 1 }], { duration: up ? 420 : 180, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' })
      if (power) text.animate([...knock, { translate: '0px 0px', rotate: '0deg' }], { duration: 160 + power * 25 })
    }
    window.addEventListener('pointerdown', onDown, { passive: true, capture: true })
    window.addEventListener('pointermove', place, { passive: true })
    return () => {
      window.clearTimeout(hide)
      window.removeEventListener('pointerdown', onDown, true)
      window.removeEventListener('pointermove', place)
    }
  }, [reduce])

  return (
    <div ref={root} className="combo" aria-hidden="true">
      <span ref={word} className="combo-word" />
    </div>
  )
}
