import type { CSSProperties } from 'react'
import ScrollArea from '../ScrollArea'
import { finish, lookInfo, standing, useHolderState, type FinishId } from './holder'
import { LADDER, NO_ACTIVITY, TRACKS, stretch, type Look, type Track } from './ladder'

// Every activity as one line, filling towards the card looks it unlocks. The
// name goes to the activity; a look goes to the Card tab and is tried on.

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

export default function UnlocksContent({ onTry, onGo }: { onTry: (id: Look) => void; onGo: (go: Track['go']) => void }) {
  const s = useHolderState()
  const st = standing(s)
  const facts = { ...(s.activity ?? NO_ACTIVITY), holder: st.holder, days: st.days, xbg: st.xbg, gate: st.gate }
  const last = st.looks.obsidian

  const node = (id: Look) => (
    <button key={id} type="button" className={`vu-look${st.looks[id].owned ? ' is-owned' : ''}`} aria-label={`${lookInfo(id).label}. ${st.looks[id].how}. ${st.looks[id].owned ? 'Unlocked' : st.looks[id].said}. See it on your card`} onClick={() => onTry(id)}>
      <Swatch id={id} />
      <span className="vu-look-text">
        <span className="vu-look-name">{lookInfo(id).name}</span>
        <span className="vu-look-tag">{st.looks[id].owned ? 'Unlocked' : LADDER[id]!.tag}</span>
      </span>
    </button>
  )

  return (
    <ScrollArea className="vu" role="region" aria-label="Unlocks">
      <div className="vu-top">
        <div className="vu-top-text">
          <h2 className="vq-title">{last.owned ? 'Obsidian unlocked' : `${last.have} of ${last.need} looks to Obsidian`}</h2>
          <p className="vq-blurb">Everything you do here fills a line. Each look at the end is yours to wear.</p>
        </div>
        <div className="vu-top-looks">
          {node('obsidian')}
          {node('horizon')}
        </div>
      </div>
      {TRACKS.map((g) => (
        <section key={g.name} className="vu-group" aria-label={g.name}>
          <p className="vv-k">{g.name}</p>
          {g.tracks.map((t) => (
            <div key={t.id} className="vu-track">
              <button type="button" className="vu-track-name" onClick={() => onGo(t.go)}>
                <span>{t.name}</span>
                <span className="vu-track-now">{t.now(facts)}</span>
              </button>
              <div className="vu-line" style={{ '--n': t.looks.length } as CSSProperties}>
                {t.looks.map((id, i) => (
                  <div key={id} className="vu-stop">
                    <span className="vq-bar" aria-hidden="true">
                      <span style={{ width: `${stretch(t, i, st.looks) * 100}%` }} />
                    </span>
                    {node(id)}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </section>
      ))}
    </ScrollArea>
  )
}
