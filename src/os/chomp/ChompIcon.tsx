import { useEffect, useRef } from 'react'

// The black folder is lost against a window's dark title bar, so that shows
// Chomp's face.
export function ChompFace({ size, className }: { size: number; className?: string }) {
  return <img src="/os/chomp-face.webp" alt="" width={size} height={size} className={className} draggable={false} />
}

// chomp_run.exe's icon, from the Chomp folder kit. Get Info shows him mid peek.
export default function ChompIcon({ size, className }: { size: number; className?: string }) {
  return <img src="/os/chomp-peek.webp" alt="" width={size} height={size} className={className} draggable={false} />
}

// On the desktop the folder is shut. Chomp looks out while the pointer or focus
// is on it, blinking until it leaves, and now and then on his own.
const OPEN = 27 // eyes and paws up, the first of two holds
const HOLD = 32 // the second hold, after the blink; closing starts here
const LAST = 54
// The frame to show at each step: the kit plays them in order, but shows the
// open pose again after the blink.
const frameAt = (step: number) => (step < HOLD ? step : step === HOLD ? OPEN : step === LAST ? 0 : step - 1)
const holdFor = (step: number) => (step === 11 ? 160 : step === OPEN || step === HOLD ? 600 : step === 29 ? 80 : 40)

export function ChompFolder() {
  const ref = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    const el = ref.current
    const icon = el?.closest<HTMLElement>('.os-icon')
    if (!el || !icon) return
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let step = 0
    let timer = 0
    let idle = 0
    let over = false
    let focused = false
    const wanted = () => over || focused
    const show = (f: number) => {
      el.style.backgroundPosition = `${((f % 8) / 7) * 100}% ${(Math.floor(f / 8) / 6) * 100}%`
    }
    const rest = (ms: number) => {
      window.clearTimeout(idle)
      if (!still) idle = window.setTimeout(() => (document.hidden ? rest(ms) : play()), ms)
    }
    const next = () => {
      show(frameAt(step))
      if (step === LAST) {
        step = 0
        timer = 0
        if (wanted()) play()
        else rest(24000)
        return
      }
      // Still being looked at: blink again rather than close.
      const stay = step === HOLD && wanted()
      timer = window.setTimeout(next, stay ? 1500 : holdFor(step))
      step = stay ? OPEN + 1 : step + 1
    }
    function play() {
      if (timer) return
      window.clearTimeout(idle)
      step = 1
      next()
    }
    const change = () => {
      if (still) show(wanted() ? OPEN : 0)
      else if (wanted()) play()
    }
    const enter = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return
      over = true
      change()
    }
    const leave = () => {
      over = false
      change()
    }
    const focus = () => {
      focused = icon.matches(':focus-visible')
      change()
    }
    const blur = () => {
      focused = false
      change()
    }
    icon.addEventListener('pointerenter', enter)
    icon.addEventListener('pointerleave', leave)
    icon.addEventListener('focus', focus)
    icon.addEventListener('blur', blur)
    rest(3500)
    return () => {
      window.clearTimeout(timer)
      window.clearTimeout(idle)
      icon.removeEventListener('pointerenter', enter)
      icon.removeEventListener('pointerleave', leave)
      icon.removeEventListener('focus', focus)
      icon.removeEventListener('blur', blur)
    }
  }, [])
  return <span ref={ref} className="os-chomp-frames" />
}
