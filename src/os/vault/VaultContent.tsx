import { useEffect, useRef, useState, type CSSProperties, type FocusEvent, type KeyboardEvent, type PointerEvent } from 'react'
import HolderCard from './HolderCard'
import {
  chooseBackground,
  chooseEffect,
  lookInfo,
  standing,
  useEquipPersonalization,
  useHolderState,
  usePersonalizations,
  type BackgroundId,
  type EffectId,
  type FinishId,
  type StampId,
} from './holder'
import { nextUp, type Look, type Rung } from './ladder'
import { track } from './quests'

// The Vault: the holder card, the finishes it can wear, the background behind
// its glass, the effect over it, and what unlocks each. Pressing a locked look
// tries it on: only the card here changes, nothing is worn or saved. Before a card is made it shows the graphite blank. The quest
// log is the Vault's first tab, the card its second.

export type VaultTab = 'quests' | 'unlocks' | 'season' | 'drops' | 'card'
// Quests first: the Vault opens on them. Season 20 and the launch drops live
// here too, so nothing about holding opens a window of its own.
const TABS: { id: VaultTab; label: string }[] = [
  { id: 'quests', label: 'Quests' },
  { id: 'unlocks', label: 'Unlocks' },
  { id: 'season', label: 'Season 20' },
  { id: 'drops', label: 'Drops' },
  { id: 'card', label: 'Card' },
]

// The switch in the Vault's title bar.
export function VaultTabs({ tab, onTab }: { tab: VaultTab; onTab: (t: VaultTab) => void }) {
  const refs = useRef<(HTMLButtonElement | null)[]>([])
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
    e.preventDefault()
    const i = (TABS.findIndex((t) => t.id === tab) + (e.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length
    onTab(TABS[i].id)
    refs.current[i]?.focus()
  }
  return (
    <div className="vt" role="tablist" aria-label="Vault" onKeyDown={onKey}>
      {TABS.map((t, i) => (
        <button
          key={t.id}
          ref={(el) => {
            refs.current[i] = el
          }}
          type="button"
          role="tab"
          id={`vault-tab-${t.id}`}
          aria-selected={tab === t.id}
          aria-controls="vault-panel"
          tabIndex={tab === t.id ? 0 : -1}
          className={`vt-tab${tab === t.id ? ' is-on' : ''}`}
          onClick={() => onTab(t.id)}
        >
          {t.label}
        </button>
      ))}
    </div>
  )
}
export default function VaultContent({
  arrive,
  showBack,
  pressed,
  onForge,
  onUnlocks,
  tryOn,
}: {
  arrive: boolean
  showBack: boolean
  pressed: StampId | null
  onForge: () => void
  onUnlocks: () => void
  // A look sent over from the Unlocks tab, to show on the card.
  tryOn: Look | null
}) {
  const s = useHolderState()
  const st = standing(s)
  const { data } = usePersonalizations()
  const { mutate: equip } = useEquipPersonalization()
  const [flipped, setFlipped] = useState(showBack)
  // The look under the mouse, and the locked one being tried on.
  const [peek, setPeek] = useState<Look | null>(null)
  const [trying, setTrying] = useState<Look | null>(tryOn)
  const flip = () => {
    if (!flipped) track('flip')
    setFlipped(!flipped)
  }

  useEffect(() => {
    if (showBack) setFlipped(true)
  }, [showBack, pressed])

  if (!s.card) {
    return (
      <div className="vv vv-blank">
        <div className="vv-stage">
          <HolderCard finishId="graphite" background="neural" standing={st} handle="" holder={false} stamps={[]} label="A blank graphite holder card" />
        </div>
        <div className="vv-panel vv-panel-blank">
          <p className="vv-title">Your holder card</p>
          <p className="vv-lead">The weeks you have held become the card.</p>
          <button type="button" className="vv-primary" onClick={onForge}>
            Make your card
          </button>
        </div>
      </div>
    )
  }

  const card = s.card
  const next = nextUp(st.looks)
  const tried = trying && !st.looks[trying].owned ? trying : null
  const shown = peek ?? tried ?? next
  const info = shown ? lookInfo(shown) : null
  const rung = shown ? st.looks[shown] : null
  const wear = (id: Look) => {
    const kind = lookInfo(id).kind
    if (kind === 'Finish') equip(id as FinishId)
    else if (kind === 'Background') chooseBackground(id as BackgroundId)
    else chooseEffect(id as EffectId)
  }
  const look = (x: { id: Look; owned: boolean }) => ({
    onPointerEnter: (e: PointerEvent) => e.pointerType === 'mouse' && setPeek(x.id),
    onPointerLeave: () => setPeek(null),
    onFocus: (e: FocusEvent) => e.currentTarget.matches(':focus-visible') && setPeek(x.id),
    onBlur: () => setPeek(null),
    onClick: () => {
      if (x.owned) wear(x.id)
      else setFlipped(false)
      setTrying(x.owned || tried === x.id ? null : x.id)
    },
  })
  const say = (x: Rung & { name: string }) => `${x.name}, ${x.owned ? 'unlocked' : `locked. ${x.how}. ${x.said}. Press to try it on`}`
  const pill = (x: { id: Look; owned: boolean; equipped: boolean }) => `vv-pill${tried === x.id ? ' is-trying' : ''}${x.equipped ? ' is-on' : ''}${x.owned ? '' : ' is-locked'}`
  const triedKind = tried ? lookInfo(tried).kind : null

  return (
    <div className="vv">
      <div className="vv-stage">
        <HolderCard
          className={arrive ? 'is-arriving' : undefined}
          finishId={triedKind === 'Finish' ? (tried as FinishId) : s.equipped}
          background={triedKind === 'Background' ? (tried as BackgroundId) : card.background}
          effect={triedKind === 'Effect' ? (tried as EffectId) : card.effect}
          standing={st}
          handle={card.handle}
          holder={card.holder}
          stamps={s.stamps}
          forgedAt={card.forgedAt}
          flipped={flipped}
          onFlip={() => flip()}
          pressed={pressed}
        />
        <div className="vv-actions">
          <button type="button" className="vv-ghost" onClick={() => flip()}>
            {flipped ? 'Front' : 'Turn over'}
          </button>
          <button type="button" className="vv-ghost" onClick={onForge}>
            Replay the forge
          </button>
        </div>
      </div>

      <div className="vv-panel">
        <section className="vv-section" aria-label="Finish">
          <p className="vv-k">Finish</p>
          {/* Eight small cards. A dot under the one worn, as in the dock. */}
          <div className="vv-finishes" role="radiogroup" aria-label="Finish">
            {data.finishes.map((f) => (
              <button
                key={f.id}
                type="button"
                role="radio"
                aria-checked={f.equipped}
                aria-label={say(f)}
                className={`vv-chip${f.owned ? '' : ' is-locked'}${f.equipped ? ' is-on' : ''}${shown === f.id ? ' is-picked' : ''}`}
                data-finish={f.id}
                style={{ '--chip': f.frame, '--chip-lit': f.lit } as CSSProperties}
                {...look(f)}
              >
                <span className="vv-chip-swatch" aria-hidden="true" />
              </button>
            ))}
          </div>
        </section>

        <section className="vv-section" aria-label="Background">
          <p className="vv-k">Background</p>
          <div className="vv-pills" role="radiogroup" aria-label="Background">
            {data.backgrounds.map((b) => (
              <button key={b.id} type="button" role="radio" aria-checked={b.equipped} aria-label={say(b)} className={pill(b)} {...look(b)}>
                {b.owned ? null : <Lock />}
                {b.name}
              </button>
            ))}
          </div>
        </section>

        <section className="vv-section" aria-label="Effect">
          <p className="vv-k">Effect</p>
          <div className="vv-pills" role="radiogroup" aria-label="Effect">
            {data.effects.map((e) => (
              <button key={e.id} type="button" role="radio" aria-checked={e.equipped} aria-label={say(e)} className={pill(e)} data-fx={e.id} {...look(e)}>
                {e.owned ? null : <Lock />}
                {e.name}
              </button>
            ))}
          </div>
        </section>

        {/* One readout for the whole wardrobe: the look under the mouse or
            being tried on, else the one closest to unlocking. */}
        {shown ? (
          <section className="vv-next" aria-label="Unlocks">
            <div className="vv-next-top">
              <span className="vv-next-name">{info!.name}</span>
              <span className="vv-next-kind">{tried === shown ? `Trying on this ${info!.kind.toLowerCase()}` : shown === next && !peek ? `Next ${info!.kind.toLowerCase()} to unlock` : info!.kind}</span>
              {tried === shown ? (
                <button type="button" className="vv-ghost vv-next-back" onClick={() => setTrying(null)}>
                  Put back
                </button>
              ) : (
                <button type="button" className="vv-ghost vv-next-back" onClick={onUnlocks}>
                  All unlocks
                </button>
              )}
            </div>
            <span className="vq-bar" aria-hidden="true">
              <span style={{ width: `${rung!.owned ? 100 : (rung!.have / rung!.need) * 100}%` }} />
            </span>
            <div className="vv-next-foot">
              <span>{rung!.how}</span>
              <span>{rung!.owned ? 'Unlocked' : rung!.said}</span>
            </div>
          </section>
        ) : null}
      </div>
    </div>
  )
}

function Lock() {
  return (
    <svg className="vv-lock" width="9" height="11" viewBox="0 0 9 11" aria-hidden="true">
      <path d="M2.4 5V3.3a2.1 2.1 0 0 1 4.2 0V5" fill="none" stroke="currentColor" strokeWidth="1.2" />
      <rect x="0.9" y="4.8" width="7.2" height="5.4" rx="1.4" fill="currentColor" />
    </svg>
  )
}
