import { useEffect, useRef, useState } from 'react'
import { assertPublicCopy } from '../../copyGuard'
import { light } from './apex'
import Fire from './Fire'
import { still } from './gl'
import './apex.css'

// The moment a Prometheus arrives. Its name on black, in the site's own type, with
// a line of heat passing through it once. Then the fire climbs over it and falls
// away from a desktop made of it. About six seconds; a click or a key skips it.

const NAME = 'Prometheus'
// How many there are.
const COUNT = 'One of 1,111'
;[NAME, COUNT].forEach(assertPublicCopy)
const T = { name: 450, lit: 2000, climb: 3500, full: 4600, hold: 4800, fall: 6200 } as const
const ease = (x: number) => (x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2)
const part = (t: number, a: number, b: number) => ease(Math.min(1, Math.max(0, (t - a) / (b - a))))

export default function Ignition({ onDone }: { onDone: () => void }) {
  const height = useRef(0)
  const [step, setStep] = useState<'dark' | 'name' | 'fall'>('dark')
  const done = useRef(onDone)
  done.current = onDone
  useEffect(() => {
    const start = performance.now()
    let raf = 0
    let end = false
    const finish = () => {
      if (end) return
      end = true
      cancelAnimationFrame(raf)
      done.current()
    }
    const loop = () => {
      const t = performance.now() - start
      height.current = 0.16 * part(t, T.name, T.lit) + 1.6 * part(t, T.climb, T.full) - 1.76 * part(t, T.hold, T.fall)
      // The desktop changes while the fire hides it.
      if (t > T.full) light()
      setStep(t > T.full ? 'fall' : t > T.name ? 'name' : 'dark')
      if (t >= T.fall) finish()
      else raf = requestAnimationFrame(loop)
    }
    let timer = 0
    if (still()) {
      height.current = 0.16
      setStep('name')
      light()
      timer = window.setTimeout(finish, 2600)
    } else raf = requestAnimationFrame(loop)
    const skip = (e: Event) => {
      e.preventDefault()
      e.stopPropagation()
      finish()
    }
    window.addEventListener('keydown', skip, true)
    window.addEventListener('pointerdown', skip, true)
    return () => {
      cancelAnimationFrame(raf)
      window.clearTimeout(timer)
      window.removeEventListener('keydown', skip, true)
      window.removeEventListener('pointerdown', skip, true)
    }
  }, [])
  return (
    <div className={`apex is-${step}`} role="status">
      <span className="apex-dark" />
      {step === 'fall' ? null : (
        <p className="apex-title">
          <span className="apex-name">{NAME}</span>
          <span className="apex-count">{COUNT}</span>
        </p>
      )}
      <Fire height={height} className="apex-fire" />
    </div>
  )
}

export const Flame = () => (
  <svg className="apex-flame" width="14" height="14" viewBox="0 0 24 24" fill="#ff8a3d" role="img" aria-label="Prometheus holder">
    <path d="M12.6 1.5c.8 3.6-.7 5.3-2.5 7.3C8.2 11 6 13 6 16.2 6 19.9 8.8 22.5 12.2 22.5S18.5 19.9 18.5 16c0-2.7-1.3-4.8-2.6-6.3-.1 1.5-.7 2.7-1.8 3.4.6-4-.1-8.6-1.5-11.6Z" />
  </svg>
)
