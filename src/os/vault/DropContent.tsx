import { useAccount } from '../fanbase/account'
import SignIn from '../fanbase/SignIn'
import { useReducedMotion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { StampMark } from './HolderCard'
import { finish, useClaimLootbox, useHolderState, useLootboxes } from './holder'

// The Propr launch drop. One item, known before it opens: the window says
// what is inside first, checks eligibility, then the seal dissolves cell by
// cell (an 8 x 8 Bayer order) and the stamp goes onto the card. In the SDK it
// is a lootbox with a single item at 10,000 bps, so there is no chance in it.

const N = 40
// 8 x 8 Bayer matrix, so the seal falls away in an even ordered pattern.
const BAYER8 = (() => {
  const m = [0, 32, 8, 40, 2, 34, 10, 42, 48, 16, 56, 24, 50, 18, 58, 26, 12, 44, 4, 36, 14, 46, 6, 38, 60, 28, 52, 20, 62, 30, 54, 22, 3, 35, 11, 43, 1, 33, 9, 41, 51, 19, 59, 27, 49, 17, 57, 25, 15, 47, 7, 39, 13, 45, 5, 37, 63, 31, 55, 23, 61, 29, 53, 21]
  return m.map((v) => (v + 0.5) / 64)
})()

function Seal({ open, lit, onOpened }: { open: boolean; lit: string; onOpened: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const reduce = useReducedMotion()
  const done = useRef(onOpened)
  done.current = onOpened

  useEffect(() => {
    const ctx = canvas.current?.getContext('2d')
    if (!ctx) return
    const img = ctx.createImageData(N, N)
    const d = img.data
    const R0 = parseInt(lit.slice(1, 3), 16)
    const G0 = parseInt(lit.slice(3, 5), 16)
    const B0 = parseInt(lit.slice(5, 7), 16)
    const paint = (k: number, t: number) => {
      for (let y = 0; y < N; y++)
        for (let x = 0; x < N; x++) {
          const o = (y * N + x) * 4
          const th = BAYER8[(y & 7) * 8 + (x & 7)]
          // A slow shimmer on the closed seal; the dissolve takes cells out in Bayer order.
          const shimmer = 0.55 + 0.25 * Math.sin(x * 0.35 + y * 0.2 + t * 1.6)
          const keep = th >= k
          const bright = keep && shimmer > th + 0.35
          d[o] = bright ? 245 : R0
          d[o + 1] = bright ? 244 : G0
          d[o + 2] = bright ? 255 : B0
          d[o + 3] = keep ? 255 : 0
        }
      ctx.putImageData(img, 0, 0)
    }
    let raf = 0
    const start = performance.now()
    if (!open) {
      const idle = () => {
        paint(0, reduce ? 0 : (performance.now() - start) / 1000)
        if (!reduce) raf = requestAnimationFrame(idle)
      }
      idle()
      return () => cancelAnimationFrame(raf)
    }
    if (reduce) {
      paint(1.01, 0)
      done.current()
      return
    }
    const DUR = 1400
    const step = () => {
      const e = (performance.now() - start) / DUR
      const k = e >= 1 ? 1.01 : 1 - (1 - e) ** 2
      paint(k, (performance.now() - start) / 1000)
      if (e < 1) raf = requestAnimationFrame(step)
      else done.current()
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [open, lit, reduce])

  return <canvas ref={canvas} className="vd-seal" width={N} height={N} aria-hidden="true" />
}

export default function DropContent({ onStamp, onVault }: { onStamp: () => void; onVault: () => void }) {
  const signedIn = useAccount().status === 'in'
  const s = useHolderState()
  const { data } = useLootboxes()
  const { mutate: claim } = useClaimLootbox()
  const [stage, setStage] = useState<'closed' | 'opening' | 'open'>(data.claimed ? 'open' : 'closed')
  const lit = finish(s.equipped).lit

  return (
    <div className="vd">
      <p className="vv-k">Propr launch</p>
      <p className="vd-outcome">
        One item inside: <strong>the {data.item}.</strong>
      </p>

      <div className={`vd-box is-${stage}${signedIn || data.claimed ? '' : ' is-small'}`} style={{ color: lit }}>
        <span className="vd-stamp" aria-hidden="true">
          <StampMark id="propr" />
        </span>
        {data.claimed ? null : <Seal open={stage !== 'closed'} lit={lit} onOpened={() => setStage('open')} />}
      </div>

      {data.claimed ? (
        <div className="vd-foot">
          <p className="vd-state">On your card</p>
          <button type="button" className="vv-primary" onClick={onVault}>
            Open the Vault
          </button>
        </div>
      ) : !signedIn ? (
        <div className="vd-foot is-signin">
          <p className="vd-state">Claim it with your account</p>
          <SignIn to="desktop" />
        </div>
      ) : stage === 'closed' ? (
        <>
          <ul className="vd-checks" aria-label="Eligibility">
            {data.eligibility.map((e) => (
              <li key={e.label} className={e.ok ? 'is-ok' : undefined}>
                <span className="vd-tick" aria-hidden="true">
                  {e.ok ? (
                    <svg width="12" height="12" viewBox="0 0 12 12">
                      <path d="M2.5 6.2 5 8.6l4.5-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  ) : null}
                </span>
                <span>{e.label}</span>
                <span className="sr-only">{e.ok ? 'done' : 'not yet'}</span>
              </li>
            ))}
          </ul>
          <div className="vd-foot">
            <button type="button" className="vv-primary" disabled={!data.eligible} onClick={() => setStage('opening')}>
              Open the drop
            </button>
          </div>
        </>
      ) : (
        <div className="vd-foot">
          <p className="vd-state">{stage === 'open' ? data.item : 'Opening'}</p>
          <button
            type="button"
            className="vv-primary"
            disabled={stage !== 'open'}
            onClick={() => {
              claim()
              onStamp()
            }}
          >
            Put it on your card
          </button>
        </div>
      )}
    </div>
  )
}
