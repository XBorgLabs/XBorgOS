import { useEffect, useRef, useState } from 'react'
import { createPack, type Contents, type Mode, type Pack, type Stage } from './scene'
import { setSoundEnabled, useSoundEnabled } from '../vault/forgeSound'
import { createPackSound, type PackSound } from './sound'
import './pack.css'

// Opening a season pack: the scene, and the few words around it. `quiet` sits
// inside the Vault window; the other two take the whole screen.

const HOW: Record<Mode, string> = {
  tear: 'Drag across the top to tear it open.',
  heat: 'Press and hold until it splits.',
  quiet: 'You held and pledged all season, so it is yours.',
}

export default function PackOpening({ mode, contents, season, preview, onClose }: { mode: Mode; contents: Contents; season: number; preview?: boolean; onClose: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const pack = useRef<Pack | null>(null)
  const sound = useRef<PackSound | null>(null)
  const loud = useSoundEnabled()
  const primary = useRef<HTMLButtonElement>(null)
  const [stage, setStage] = useState<Stage>('loading')
  const [posting, setPosting] = useState(false)
  const inline = mode === 'quiet'
  const real = contents === 'real'

  useEffect(() => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const s = createPackSound({ heat: mode === 'heat', real: contents === 'real' })
    sound.current = s
    pack.current = createPack(canvas.current!, { onPull: s?.pull, onRun: s?.run, onSkip: s?.skip, mode, contents, season, reduce, onStage: setStage })
    return () => {
      pack.current?.dispose()
      sound.current?.dispose()
    }
  }, [mode, contents, season])

  useEffect(() => sound.current?.set(loud), [loud])

  useEffect(() => {
    if (stage === 'ready') sound.current?.ready()
    if (stage === 'done') primary.current?.focus({ preventScroll: true })
  }, [stage])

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
        if (stage === 'opening') pack.current?.skip()
        else onClose()
      }
      if ((e.key === 'Enter' || e.key === ' ') && stage === 'ready' && !(e.target as HTMLElement).closest?.('button')) {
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

  return (
    <section
      className={`pk is-${stage}${inline ? ' pk-inline' : ''}`}
      {...(inline ? {} : { role: 'dialog', 'aria-modal': true })}
      aria-label={`Your Season ${season} pack`}
      onPointerDownCapture={() => sound.current?.wake()}
    >
      <canvas ref={canvas} className="pk-canvas" data-mode={mode} role="img" aria-label={stage === 'done' ? 'Three open cards' : 'A sealed pack'} />

      {inline ? null : (
        <button type="button" className="pk-sound" aria-pressed={loud} onClick={() => setSoundEnabled(!loud)}>
          {loud ? 'Sound on' : 'Sound off'}
        </button>
      )}

      {preview ? <p className="pk-preview">Preview. The rewards are samples.</p> : null}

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
            <p className="pk-odds">About 1 in 12 packs holds a real card (sample odds)</p>
          </div>
        ) : null}
        {stage === 'done' ? (
          <div className="pk-say">
            <h2 className="pk-title">{real ? 'You pulled a real card' : 'All three are yours'}</h2>
            <p className="pk-note">
              {posting ? 'Next we would ask for your address. This preview stops here.' : real ? 'We keep it safe for you until you want it in your hands.' : `The boost starts with Season ${season + 1}.`}
            </p>
            <div className="pk-acts">
              {real && !posting ? (
                <button type="button" className="vv-ghost pk-tall" onClick={() => setPosting(true)}>
                  Post it to me
                </button>
              ) : null}
              <button ref={primary} type="button" className="vv-primary" onClick={onClose}>
                {real && !posting ? 'Keep it stored' : 'Done'}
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
