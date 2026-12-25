import type { CSSProperties } from 'react'
import ScrollArea from '../ScrollArea'
import { finish, fmt, lookInfo, standing, useHolderState, type FinishId } from './holder'
import { TRACKS, type Look, type Track } from './ladder'

// Every look there is to unlock, by how it is earned. A picture goes to the Card
// tab and is tried on; the words under it go to the activity.

// The backgrounds and effects in miniature. Finishes use their own frame.
const PAINT: Partial<Record<Look, string>> = {
  chrome: 'linear-gradient(120deg, #2a2c31, #e9edf2 38%, #5d636c 52%, #f5f7fa 72%, #3a3e45)',
  warp: 'radial-gradient(circle at 50% 50%, #fff, #8572fc 22%, #1a1240 70%)',
  swirl: 'conic-gradient(from 40deg, #0b0b12, #8572fc, #0b0b12 45%, #d6cfff 70%, #0b0b12)',
  eclipse: 'radial-gradient(circle at 50% 50%, #060608 0 30%, #ffe9b0 36%, #9c7a2a 48%, #0d0a04 78%)',
  plume: 'radial-gradient(90% 70% at 50% 110%, #ff9468, #5a2413 55%, #0c0706)',
  aurora: 'linear-gradient(180deg, #07110f, #2fae8d 45%, #7c6cf0 68%, #07070c)',
  rays: 'conic-gradient(from 160deg at 50% 0%, #0a0a10, #c9c2ff 8%, #0a0a10 14%, #9d90ff 20%, #0a0a10 30%)',
  horizon: 'radial-gradient(60% 9% at 50% 52%, #fff, rgba(255, 190, 130, 0.5) 50%, transparent), radial-gradient(circle at 50% 50%, #000 0 24%, #e9ebff 28%, #29234d 42%, #050507 66%)',
  glitch: 'linear-gradient(180deg, #17171d 0 30%, #ff3d68 30% 36%, #17171d 36% 56%, #38e0ff 56% 63%, #17171d 63%)',
  hologram: 'linear-gradient(135deg, #8ff0e0, #a99bff 35%, #ffb3dc 60%, #fff0a8)',
  crt: 'repeating-linear-gradient(180deg, #1c4a3a 0 2px, #0a1712 2px 4px)',
}

function Swatch({ id }: { id: Look }) {
  const kind = lookInfo(id).kind
  return <span className="vu-swatch" data-kind={kind} style={{ '--paint': kind === 'Finish' ? finish(id as FinishId).frame : PAINT[id] } as CSSProperties} aria-hidden="true" />
}

// The looks earned by unlocking others come last.
const GROUPS: { name: string; items: { look: Look; go: Track['go'] | null }[] }[] = [
  ...TRACKS.map((g) => ({ name: g.name, items: g.tracks.flatMap((t) => t.looks.map((look) => ({ look, go: t.go }))) })),
  { name: 'Collect them all', items: [{ look: 'obsidian', go: null }, { look: 'horizon', go: null }] },
]
const ALL = GROUPS.flatMap((g) => g.items)

export default function UnlocksContent({ onTry, onGo }: { onTry: (id: Look) => void; onGo: (go: Track['go']) => void }) {
  const s = useHolderState()
  const st = standing(s)
  return (
    <ScrollArea className="vu" role="region" aria-label="Unlocks">
      <div className="vu-top">
        <h2 className="vq-title">Unlocks</h2>
        <span className="vu-count">
          {ALL.filter((i) => st.looks[i.look].owned).length} of {ALL.length}
        </span>
      </div>
      {GROUPS.map((g) => (
        <section key={g.name} aria-label={g.name}>
          <h3 className="vu-group">{g.name}</h3>
          <ul className="vu-grid">
            {g.items.map(({ look, go }) => {
              const r = st.looks[look]
              const { label } = lookInfo(look)
              const text = (
                <>
                  <span className="vu-name">{label}</span>
                  <span className="vu-how">{r.owned ? 'Unlocked' : r.how}</span>
                </>
              )
              return (
                <li key={look} className={`vu-item${r.owned ? ' is-owned' : ''}`}>
                  <button type="button" className="vu-try" aria-label={`${r.owned ? 'Wear' : 'Try'} ${label} on your card`} onClick={() => onTry(look)}>
                    <Swatch id={look} />
                  </button>
                  {go && !r.owned ? (
                    <button type="button" className="vu-text" onClick={() => onGo(go)}>
                      {text}
                    </button>
                  ) : (
                    <span className="vu-text">{text}</span>
                  )}
                  {r.owned || !r.have ? null : (
                    <span className="vq-bar" role="img" aria-label={`${fmt(r.have)} of ${fmt(r.need)}`}>
                      <span style={{ width: `${Math.min(1, r.have / r.need) * 100}%` }} />
                    </span>
                  )}
                </li>
              )
            })}
          </ul>
        </section>
      ))}
    </ScrollArea>
  )
}
