import { useEffect, useRef, useState } from 'react'
import { createPack, type Mode, type Pack, type Stage } from './scene'
import { setSoundEnabled, useSoundEnabled } from '../vault/forgeSound'
import { PICKS, RARITIES, draw, tier, type Rarity, type Reward, type Who } from './rewards'
import { createPackSound, type PackSound } from './sound'
import './pack.css'

// Opening a season pack: the scene, and the few words around it. `quiet` sits
// inside the Vault window; the other two take the whole screen.

const HOW: Record<Mode, string> = {
  tear: 'Drag across the top to tear it open.',
  heat: 'Press and hold until it splits.',
  chomp: 'Chomp is hungry. Press the pack.',
  pull: 'Drag the two halves of the X apart.',
  burn: 'Prometheus packs do not tear. Press it to light it.',
  quiet: 'You held and pledged all season, so it is yours.',
}

// What you are asked once all three are face up, by how many you keep.
const ASK = [
  { title: 'Pick one to keep', note: 'The other two go back.' },
  { title: 'Pick two to keep', note: 'Your Chestplate gives you a second pick.' },
  { title: 'All three are yours', note: 'With a Prometheus you never have to choose.' },
]
const ODDS = RARITIES.map((r) => `${r.name} ${r.odds}%`).join(', ')

type Props = { mode: Mode; season: number; who?: Who; best?: Rarity | null; preview?: boolean; onClose: () => void }

// A fresh scene and a fresh draw each time.
export default function PackOpening(props: Props) {
  const [round, setRound] = useState(0)
  return <Opening key={round} {...props} onAgain={() => setRound(round + 1)} />
}

function Opening({ mode, season, who = 'holder', best = null, preview, onClose, onAgain }: Props & { onAgain: () => void }) {
  const root = useRef<HTMLElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const tags = useRef<HTMLDivElement>(null)
  const pack = useRef<Pack | null>(null)
  const sound = useRef<PackSound | null>(null)
  const loud = useSoundEnabled()
  const primary = useRef<HTMLButtonElement>(null)
  const [stage, setStage] = useState<Stage>('loading')
  const [hand] = useState<Reward[]>(() => draw(best))
  const [picked, setPicked] = useState<number[]>([])
  const [looking, setLooking] = useState(-1)
  const picks = PICKS[who]
  const all = picks >= hand.length
  const left = picks - picked.length
  const inline = mode === 'quiet'

  function tap(i: number) {
    if (all) return
    const on = !picked.includes(i)
    // With one to keep, a second press simply changes your mind.
    const next = !on ? picked.filter((n) => n !== i) : picks === 1 ? [i] : left > 0 ? [...picked, i].sort() : picked
    if (next === picked) return
    setPicked(next)
    pack.current?.choose(next)
    sound.current?.pick(on)
  }
  const press = useRef(tap)
  press.current = tap

  useEffect(() => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const s = createPackSound({ heat: mode === 'heat', hand })
    sound.current = s
    pack.current = createPack(canvas.current!, {
      mode,
      hand,
      picks,
      season,
      reduce,
      onStage: setStage,
      onPull: s?.pull,
      onRun: s?.run,
      onSkip: s?.skip,
      onKeep: s?.keep,
      onTap: (i) => press.current(i),
      onLook: setLooking,
      onPlace: (at) =>
        at.forEach((p, i) => {
          const tag = tags.current?.children[i] as HTMLElement | undefined
          if (tag) Object.assign(tag.style, { left: `${p.x}px`, top: `${p.y}px`, width: `${p.w}px` })
        }),
    })
    return () => {
      pack.current?.dispose()
      sound.current?.dispose()
    }
  }, [mode, hand, picks, season])

  useEffect(() => sound.current?.set(loud), [loud])

  // Take the keyboard from the desktop behind.
  useEffect(() => {
    if (!inline) root.current?.focus({ preventScroll: true })
  }, [inline])

  useEffect(() => {
    if (stage === 'ready') sound.current?.ready()
    if (stage === 'done') primary.current?.focus({ preventScroll: true })
    // Nothing to choose, so a moment to take them in and then it goes on.
    if (stage !== 'choose' || !all) return
    const t = window.setTimeout(() => pack.current?.keep(hand.map((_, i) => i)), 1500)
    return () => window.clearTimeout(t)
  }, [stage, all, hand])

  // Enter or Space opens it (held, for the case). Escape skips, then closes. The
  // full screen ones keep Escape from reaching the window behind them.
  useEffect(() => {
    if (inline) return
    const key = (e: KeyboardEvent) => {
      sound.current?.wake()
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        // Letting go of the key is not a second press.
        if (e.type === 'keyup') return
        if (stage === 'opening' || stage === 'keeping') pack.current?.skip()
        else onClose()
      }
      if ((e.key === 'Enter' || e.key === ' ') && stage === 'ready' && !(e.target as HTMLElement).closest?.('.pk button')) {
        e.preventDefault()
        if (mode === 'heat') pack.current?.hold(e.type === 'keydown')
        else if (e.type === 'keydown') pack.current?.open()
      }
    }
    window.addEventListener('keydown', key, true)
    window.addEventListener('keyup', key, true)
    return () => {
      window.removeEventListener('keydown', key, true)
      window.removeEventListener('keyup', key, true)
    }
  }, [inline, mode, stage, onClose])

  const shown = stage === 'opening' || stage === 'choose' || stage === 'keeping' || stage === 'done'
  const ask = ASK[Math.min(picks, hand.length) - 1]
  // The card under the pointer, or the last one picked, says what it does.
  const about = hand[looking] ?? hand[picked[picked.length - 1]]
  const mine = all ? hand : picked.map((i) => hand[i])

  return (
    <section
      ref={root}
      tabIndex={-1}
      className={`pk is-${stage}${inline ? ' pk-inline' : ''}`}
      {...(inline ? {} : { role: 'dialog', 'aria-modal': true })}
      aria-label={`Your Season ${season} pack`}
      onPointerDownCapture={() => sound.current?.wake()}
    >
      <canvas ref={canvas} className="pk-canvas" data-mode={mode} role="img" aria-label={shown ? `Three cards: ${hand.map((r) => r.name).join(', ')}` : 'A sealed pack'} />

      <div ref={tags} className="pk-tags" role="group" aria-label={ask.title} hidden={stage !== 'choose'}>
        {hand.map((r, i) => (
          <button
            key={r.id}
            type="button"
            className="pk-tag"
            style={{ ['--tier' as string]: tier(r.rarity).glow }}
            aria-pressed={all || picked.includes(i)}
            disabled={all || (left <= 0 && picks > 1 && !picked.includes(i))}
            onClick={() => tap(i)}
            onPointerEnter={() => pack.current?.look(i)}
            onPointerLeave={() => pack.current?.look(-1)}
            onFocus={() => pack.current?.look(i)}
            onBlur={() => pack.current?.look(-1)}
          >
            <span className="pk-tag-tier">{tier(r.rarity).name}</span>
            <span className="pk-tag-name">{r.name}</span>
          </button>
        ))}
      </div>

      {inline ? null : (
        <button type="button" className="pk-sound" aria-pressed={loud} onClick={() => setSoundEnabled(!loud)}>
          {loud ? 'Sound on' : 'Sound off'}
        </button>
      )}

      {preview ? <p className="pk-preview">Preview. The rewards and odds are samples.</p> : null}

      <div className="pk-words" aria-live="polite">
        {stage === 'ready' ? (
          <div className="pk-say">
            <h2 className="pk-title">Your Season {season} pack</h2>
            <p className="pk-note">{HOW[mode]}</p>
            <div className="pk-acts">
              <button type="button" className={inline ? 'vv-primary' : 'vv-ghost'} onClick={() => pack.current?.open()}>
                {inline ? 'Open it' : 'Open it for me'}
              </button>
            </div>
            <p className="pk-odds">Each card: {ODDS}</p>
          </div>
        ) : null}
        {stage === 'choose' ? (
          <div className="pk-say">
            <h2 className="pk-title">{ask.title}</h2>
            <p className="pk-note">{about && !all ? `${about.name}. ${about.note}.` : ask.note}</p>
            {all ? null : (
              <div className="pk-acts">
                <button type="button" className="vv-primary" disabled={left > 0} onClick={() => pack.current?.keep(picked)}>
                  {left > 0 ? (picks === 1 ? 'Pick a card' : left === 1 && picked.length ? 'Pick one more' : 'Pick two cards') : picks === 1 ? 'Keep this one' : 'Keep these two'}
                </button>
              </div>
            )}
            {picks === 1 ? <p className="pk-odds">Chestplate holders keep two. Prometheus holders keep all three.</p> : null}
          </div>
        ) : null}
        {stage === 'done' ? (
          <div className="pk-say">
            <h2 className="pk-title">{mine.length === 1 ? `${mine[0].name} is yours` : mine.length === 2 ? 'Both are yours' : 'All three are yours'}</h2>
            <p className="pk-note">{mine.length === 1 ? mine[0].after : mine.map((r) => r.name).join(', ')}</p>
            <div className="pk-acts">
              {preview ? (
                <button type="button" className="vv-ghost pk-tall" onClick={onAgain}>
                  Open another
                </button>
              ) : null}
              <button ref={primary} type="button" className="vv-primary" onClick={onClose}>
                Done
              </button>
            </div>
          </div>
        ) : null}
      </div>

      {stage === 'opening' ? (
        <button type="button" className="pk-skip" onClick={() => pack.current?.skip()}>
          Skip
        </button>
      ) : null}
    </section>
  )
}
