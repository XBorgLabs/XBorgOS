import type { CSSProperties } from 'react'
import { assertPublicCopy } from '../../copyGuard'
import Fire from '../apex/Fire'
import Plates from '../apex/Plates'
import { useLit } from '../apex/lit'
import ScrollArea from '../ScrollArea'
import { finish, fmt, lookInfo, standing, useHolderState, type FinishId } from './holder'
import { PERKS } from './perks'
import { useQuestBoard } from './quests'
import { HIDDEN, TRACKS, byRarity, type Look, type Relic, type Track } from './ladder'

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
  grass: 'linear-gradient(180deg, #23385c, #7d6a78 52%, #4f8f3a 54%, #24511f)',
  hologram: 'linear-gradient(135deg, #8ff0e0, #a99bff 35%, #ffb3dc 60%, #fff0a8)',
  crt: 'repeating-linear-gradient(180deg, #1c4a3a 0 2px, #0a1712 2px 4px)',
}

function Swatch({ id }: { id: Look }) {
  const kind = lookInfo(id).kind
  return <span className="vu-swatch" data-kind={kind} style={{ '--paint': kind === 'Finish' ? finish(id as FinishId).frame : PAINT[id] } as CSSProperties} aria-hidden="true" />
}

// The looks earned by unlocking others come last.
const GROUPS: { name: string; items: { look: Look; go: Track['go'] | null }[] }[] = [
  ...TRACKS.map((g) => ({ name: g.name, items: g.tracks.flatMap((t) => t.looks.map((look) => ({ look, go: t.go }))).sort((a, b) => byRarity(a.look, b.look)) })),
  { name: 'Rarest', items: [{ look: 'obsidian', go: null }, { look: 'horizon', go: null }, { look: 'grass', go: null }] },
]
const ALL: Look[] = [...GROUPS.flatMap((g) => g.items.map((i) => i.look)), 'chestplate', 'prometheus']

// The two nobody can earn: they come with an NFT. Both are lit for everyone, so
// they can see what they are missing, and anyone can try them on.
const RELICS: Record<Relic, { name: string; gives: string[]; href: string }> = {
  chestplate: {
    name: 'Chestplate',
    gives: ['A card in black armour', 'Your mark on the leaderboard', 'Burns with a Prometheus'],
    href: 'https://opensea.io/collection/prometheus-chestplate-3',
  },
  prometheus: {
    name: 'Prometheus',
    gives: ['A card made of fire', 'Your desktop burning', 'An ember cursor'],
    href: 'https://opensea.io/collection/xborg-prometheus',
  },
}
for (const r of Object.values(RELICS)) [r.name, ...r.gives].forEach(assertPublicCopy)

function RelicPanel({ id, owned, onTry }: { id: Relic; owned: boolean; onTry: () => void }) {
  const r = RELICS[id]
  const forged = useLit()
  return (
    <section className={`vu-relic is-${id}${owned ? ' is-owned' : ''}`} aria-label={r.name}>
      {id === 'prometheus' ? <Fire height={0.5} calm className="vu-relic-bg" /> : <span className="vu-relic-bg" aria-hidden="true" />}
      <span className="vu-relic-card" aria-hidden="true">
        {id === 'prometheus' ? <Fire height={0.72} calm /> : forged ? <Fire height={1.1} calm /> : null}
        {id === 'chestplate' ? <Plates forged={forged} /> : null}
        {owned ? null : (
          <svg width="18" height="22" viewBox="0 0 9 11">
            <path d="M2.4 5V3.3a2.1 2.1 0 0 1 4.2 0V5" fill="none" stroke="currentColor" strokeWidth="1.1" />
            <rect x="0.9" y="4.8" width="7.2" height="5.4" rx="1.4" fill="currentColor" />
          </svg>
        )}
      </span>
      <div className="vu-relic-text">
        <h3>{r.name}</h3>
        <p>{owned ? 'Yours while the NFT is in your wallet' : `Locked until your wallet holds a ${r.name} NFT`}</p>
        <ul>
          {r.gives.map((x) => (
            <li key={x}>{x}</li>
          ))}
        </ul>
      </div>
      <div className="vu-relic-go">
        <button type="button" className="vu-relic-try" aria-label={`${owned ? 'Wear' : 'Try on'} the ${r.name} card`} onClick={onTry}>
          {owned ? 'Wear it' : 'Try it on'}
        </button>
        {owned ? null : (
          <a href={r.href} target="_blank" rel="noreferrer">
            See the NFTs
          </a>
        )}
      </div>
    </section>
  )
}

export default function UnlocksContent({ onTry, onGo }: { onTry: (id: Look) => void; onGo: (go: Track['go']) => void }) {
  const s = useHolderState()
  const st = standing(s)
  const { level } = useQuestBoard().level
  return (
    <ScrollArea className="vu" role="region" aria-label="Unlocks">
      <h2 className="vq-title">Perks</h2>
      <ul className="vu-perks">
        {PERKS.map((p) => (
          <li key={p.level} className={level >= p.level ? 'is-owned' : undefined}>
            <span className="vu-perk-level">Level {p.level}</span>
            <span className="vu-name">{p.name}</span>
            <span className="vu-how">{level >= p.level ? 'Yours' : p.note}</span>
          </li>
        ))}
      </ul>
      <div className="vu-top">
        <h2 className="vq-title">Card looks</h2>
        <span className="vu-count">
          {ALL.filter((id) => st.looks[id].owned).length} of {ALL.length}
        </span>
      </div>
      {GROUPS.map((g) => (
        <section key={g.name} aria-label={g.name}>
          <h3 className="vu-group">{g.name}</h3>
          <ul className="vu-grid">
            {g.items.map(({ look, go }) => {
              const r = st.looks[look]
              const secret = HIDDEN.includes(look) && !r.owned
              const label = secret ? '???' : lookInfo(look).label
              const text = (
                <>
                  <span className="vu-name">{label.replace(/ (background|finish|effect)$/i, '')}</span>
                  <span className="vu-how">{r.owned ? 'Unlocked' : r.how}</span>
                  {r.owned || !r.have ? null : (
                    <span className="vu-have">
                      {fmt(r.have)}/{fmt(r.need)}
                    </span>
                  )}
                </>
              )
              return (
                <li key={look} className={`vu-item${r.owned ? ' is-owned' : ''}`}>
                  {secret ? (
                    <span className="vu-swatch vu-secret" aria-hidden="true">
                      ?
                    </span>
                  ) : (
                  <button type="button" className="vu-try" aria-label={`${r.owned ? 'Wear' : 'Try'} ${label} on your card`} onClick={() => onTry(look)}>
                    <Swatch id={look} />
                  </button>
                  )}
                  {go && !r.owned ? (
                    <button type="button" className="vu-text" onClick={() => onGo(go)}>
                      {text}
                    </button>
                  ) : (
                    <span className="vu-text">{text}</span>
                  )}
                </li>
              )
            })}
          </ul>
        </section>
      ))}
      <RelicPanel id="chestplate" owned={st.looks.chestplate.owned} onTry={() => onTry('chestplate')} />
      <RelicPanel id="prometheus" owned={st.looks.prometheus.owned} onTry={() => onTry('prometheus')} />
    </ScrollArea>
  )
}
